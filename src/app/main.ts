import * as THREE from 'three';
import '../ui/hud.css';
import { SKILL_ORDER, SKILLS } from '../sim/defs';
import { foesAlive } from '../sim/chain';
import { newGame } from '../sim/game';
import { act, castable } from '../sim/turn';
import type { Game, Pos, SkillId } from '../sim/types';
import { FloatTexts, Hud } from '../ui/hud';
import { BeatPlayer } from '../view/beats';
import { DungeonView, loadDungeonKit, type DungeonKit } from '../view/dungeon';
import { Figure, FigureLibrary } from '../view/figures';
import { GroundFx } from '../view/groundFx';
import { DungeonLights } from '../view/lights';
import { TargetMarks } from '../view/marks';
import { PixelFxLayer } from '../view/pixelFx';
import { CELL, cellToWorld, makeStage } from '../view/scene';
import { fxDemo } from './fxDemo';
import { bindInput } from './input';

const params = new URLSearchParams(location.search);
const BASE = import.meta.env.BASE_URL;
const host = document.getElementById('app')!;
const stage = makeStage(host, Number(params.get('px') ?? 1));
const hud = new Hud(document.body);
const floats = new FloatTexts(document.body);

interface Run {
  g: Game;
  world: THREE.Group;
  fx: PixelFxLayer;
  ground: GroundFx;
  figures: Map<number, Figure>;
  dungeon: DungeonView;
  lights: DungeonLights;
  beats: BeatPlayer;
  aim: { skill: SkillId; at: Pos } | null;
}

let run: Run | null = null;
let demo: ((dt: number) => void) | null = null;
let heldStep: () => [number, number] | null = () => null;
let shake = 0;
const marks = new TargetMarks();
stage.scene.add(marks.group);

function startRun(kit: DungeonKit, lib: FigureLibrary): void {
  if (run) stage.scene.remove(run.world);
  const g = newGame({ seed: Number(params.get('seed') ?? Math.floor(Math.random() * 1e9)), allCards: params.get('cards') === 'all', pack: params.has('pack') });
  const world = new THREE.Group();
  const fx = new PixelFxLayer(Number(params.get('fx') ?? 1), Number(params.get('glow') ?? 0.6));
  const ground = new GroundFx();
  const dungeon = new DungeonView(g.floor, kit);
  const lights = new DungeonLights(dungeon.torchSpots, fx);
  world.add(dungeon.group, fx.group, ground.group, lights.group);
  const figures = new Map<number, Figure>();
  for (const u of g.units) {
    const f = new Figure(lib, u.kind);
    f.place(cellToWorld(u.x, u.y));
    if (u.kind !== 'player') f.setYaw(Math.random() * Math.PI * 2);
    figures.set(u.id, f);
    world.add(f.root);
  }
  stage.scene.add(world);
  const beats = new BeatPlayer({
    fx, ground, scene: world, camera: stage.camera,
    figure: (id) => figures.get(id),
    floatText: (p, text, kind) => floats.add(p.x, p.y, p.z, text, kind),
    shake: (a) => { shake = Math.max(shake, a); },
  });
  run = { g, world, fx, ground, figures, dungeon, lights, beats, aim: null };
  dungeon.updateFog(g.seen, g.visible);
  hud.render(g, null);
  if (params.get('demo') === 'fx') demo = fxDemo(fx, cellToWorld(g.player.x, g.player.y));
}

/** Send an action to the sim; play what it returns. */
let pending: Parameters<typeof act>[1] | null = null;
function send(action: Parameters<typeof act>[1]): boolean {
  if (!run) return false;
  // a key pressed while the last turn still plays waits for it (one action deep)
  if (run.beats.busy) { pending = action; return true; }
  const beats = act(run.g, action);
  if (!beats) return false;
  run.aim = null;
  marks.hide();
  run.beats.play(beats);
  run.dungeon.updateFog(run.g.seen, run.g.visible);
  hud.render(run.g, null);
  return true;
}

/** Aim a skill: the nearest visible foe first, or the cell ahead. */
function beginAim(skill: SkillId): void {
  if (!run || run.g.offer || run.g.over) return;
  const g = run.g;
  if (!SKILLS[skill].aimed) { send({ a: 'cast', skill, at: { x: g.player.x, y: g.player.y } }); return; }
  if (run.aim?.skill === skill) { send({ a: 'cast', skill, at: run.aim.at }); return; }
  const targets = aimTargets(g, skill);
  run.aim = { skill, at: targets[0] ?? { x: g.player.x + 1, y: g.player.y } };
  showAim();
}

function aimTargets(g: Game, skill: SkillId): Pos[] {
  return foesAlive(g)
    .filter((u) => g.visible[u.y * g.floor.w + u.x] && castable(g, skill, u))
    .sort((a, b) => Math.hypot(a.x - g.player.x, a.y - g.player.y) - Math.hypot(b.x - g.player.x, b.y - g.player.y))
    .map((u) => ({ x: u.x, y: u.y }));
}

function showAim(): void {
  if (!run?.aim) { marks.hide(); return; }
  const { skill, at } = run.aim;
  marks.show(at, castable(run.g, skill, at), skill === 'blizzard');
  hud.render(run.g, skill);
}

const raycaster = new THREE.Raycaster();
const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
function cellUnderMouse(e: MouseEvent): Pos | null {
  const r = stage.renderer.domElement.getBoundingClientRect();
  raycaster.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), stage.camera);
  const hit = raycaster.ray.intersectPlane(ground, new THREE.Vector3());
  return hit ? { x: Math.round(hit.x / CELL), y: Math.round(hit.z / CELL) } : null;
}

async function boot(): Promise<void> {
  const [kit, lib] = await Promise.all([loadDungeonKit(BASE), FigureLibrary.load(BASE)]);
  startRun(kit, lib);
  heldStep = bindInput({
    step: (dx, dy) => { if (run?.aim) return; send({ a: 'step', dx, dy }); },
    wait: () => { if (!run?.aim) send({ a: 'wait' }); },
    number: (n) => {
      if (!run) return;
      if (run.g.offer) { const card = run.g.offer[n - 1]; if (card) send({ a: 'pick', card }); return; }
      const skill = SKILL_ORDER[n - 1];
      if (skill) beginAim(skill);
    },
    cycle: () => {
      if (!run?.aim) return;
      const list = aimTargets(run.g, run.aim.skill);
      if (!list.length) return;
      const i = list.findIndex((p) => p.x === run!.aim!.at.x && p.y === run!.aim!.at.y);
      run.aim.at = list[(i + 1) % list.length]!;
      showAim();
    },
    confirm: () => { if (run?.aim) send({ a: 'cast', skill: run.aim.skill, at: run.aim.at }); },
    cancel: () => { if (run) { run.aim = null; marks.hide(); hud.render(run.g, null); } },
    restart: () => { if (run?.g.over) startRun(kit, lib); },
    hover: (e) => { if (!run?.aim) return; const c = cellUnderMouse(e); if (c) { run.aim.at = c; showAim(); } },
    click: (e) => { if (!run?.aim) return; const c = cellUnderMouse(e); if (c) { run.aim.at = c; send({ a: 'cast', skill: run.aim.skill, at: c }); } },
    wheel: (d) => stage.zoom(d),
  });
  let last = performance.now();
  const frame = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (run) tick(run, dt);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

const tmp = new THREE.Vector3();
function tick(r: Run, dt: number): void {
  r.beats.update(dt);
  if (pending && !r.beats.busy) { const a = pending; pending = null; send(a); }
  // a held step key keeps walking, one cell as soon as the last turn has played
  const hold = heldStep();
  if (hold && !pending && !r.beats.busy && !r.aim && !r.g.offer && !r.g.over) send({ a: 'step', dx: hold[0], dy: hold[1] });
  demo?.(dt);
  for (const [id, f] of r.figures) {
    f.update(dt);
    if (f.gone) { r.world.remove(f.root); r.figures.delete(id); }
  }
  r.fx.update(dt);
  r.ground.update(dt);
  const pf = r.figures.get(0);
  if (pf) {
    r.lights.update(dt, pf.root.position, r.g.seen);
    tmp.copy(pf.root.position);
    if (shake > 0) { tmp.x += (Math.random() - 0.5) * shake; tmp.z += (Math.random() - 0.5) * shake; shake = Math.max(0, shake - dt * 1.5); }
    stage.follow(tmp, dt);
  }
  // foes out of sight are not drawn (the dead play out where they fell)
  for (const u of r.g.units) {
    const f = r.figures.get(u.id);
    if (f && u.kind !== 'player' && !u.dead) f.root.visible = r.g.visible[u.y * r.g.floor.w + u.x] === 1 || r.beats.busy;
  }
  floats.update(dt, (x, y, z) => {
    const v = tmp.set(x, y, z).project(stage.camera);
    return { sx: (v.x * 0.5 + 0.5) * innerWidth, sy: (-v.y * 0.5 + 0.5) * innerHeight };
  });
  stage.render();
}

boot().catch((e) => { document.body.insertAdjacentHTML('beforeend', `<pre style="color:#f66">${String(e)}</pre>`); throw e; });
