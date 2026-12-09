import * as THREE from 'three';
import { FORMS } from '../sim/defs';
import type { Beat, Element, FormId, Pos } from '../sim/types';
import { STEP_TIME, type Figure } from './figures';
import type { GroundFx } from './groundFx';
import type { FxHandle, FxId, PixelFxLayer } from './pixelFx';
import { CELL, cellToWorld } from './scene';

/** seconds between rings of a chain */
export const CHAIN_STEP = 0.09;
const CAST_LEAD = 0.22;
const BOLT_SPEED = 26;

export interface BeatHost {
  fx: PixelFxLayer;
  ground: GroundFx;
  scene: THREE.Object3D;
  camera: THREE.Camera;
  figure(id: number): Figure | undefined;
  floatText(at: THREE.Vector3, text: string, kind: FloatKind): void;
  shake(amount: number): void;
  /** a figure for a unit that appeared mid-turn (a summon) */
  spawn(id: number, at: Pos): void;
  /** the player took a soul */
  soul(form: FormId): void;
}

export type FloatKind = 'dmg' | 'cold' | 'fire' | 'shock' | 'poison' | 'info' | 'hurt' | 'miss';
const ELEMENT_FLOAT: Record<Element, FloatKind> = { phys: 'dmg', cold: 'cold', fire: 'fire', shock: 'shock', poison: 'poison' };
const SHOT_FX = { bullet: 'bullet', arrow: 'arrow', fire: 'fireball', frost: 'lance' } as const;

interface Timed { at: number; run: () => void }

/** Plays a turn's beats as a cascade: phases one after another, chain rings `CHAIN_STEP` apart inside a phase. */
export class BeatPlayer {
  private queue: Timed[] = [];
  private t = 0;
  private end = 0;
  private readonly frozenFx = new Map<number, FxHandle>();
  private readonly storms = new Map<number, { fx: FxHandle; area: THREE.Mesh }>();
  private readonly flights: { fx: FxHandle; from: THREE.Vector3; to: THREE.Vector3; t: number; dur: number }[] = [];

  constructor(private readonly host: BeatHost) {}

  get busy(): boolean { return this.t < this.end || this.flights.length > 0; }

  play(beats: Beat[]): void {
    this.queue = [];
    this.t = 0;
    let start = 0, prevStart = 0, prevOnlyMoves = false, end = 0;
    const phases = [...new Set(beats.map((b) => b.phase))].sort((a, b) => a - b);
    for (const ph of phases) {
      const list = beats.filter((b) => b.phase === ph);
      const onlyMoves = list.every((b) => b.k === 'move');
      // foes walk at the same time as the player's step; their blows wait for it to land
      const moveAt = prevOnlyMoves ? prevStart : start;
      let lead = 0;
      const cast = list.find((b) => b.k === 'cast');
      const shot = list.find((b) => b.k === 'shot');
      if (cast) lead = CAST_LEAD;
      if (shot && shot.k === 'shot') lead = Math.max(lead, CAST_LEAD) + flightTime(shot.from, shot.to);
      if (list.some((b) => b.k === 'leap')) lead = Math.max(lead, CAST_LEAD + STEP_TIME * 1.4);
      if (list.some((b) => b.k === 'attack')) lead = Math.max(lead, 0.14);
      let last = start, other = false;
      for (const b of list) {
        let at: number;
        if (b.k === 'move') { at = moveAt; end = Math.max(end, at + STEP_TIME); }
        else {
          const early = b.k === 'cast' || b.k === 'attack' || b.k === 'thaw' || b.k === 'wake';
          at = start + (b.k === 'shot' || b.k === 'leap' ? (cast ? CAST_LEAD : 0.14) : early ? 0 : lead + b.depth * CHAIN_STEP);
          last = Math.max(last, at);
          other = true;
        }
        this.queue.push({ at, run: () => this.apply(b) });
      }
      prevStart = start;
      prevOnlyMoves = onlyMoves;
      start = onlyMoves ? start + STEP_TIME * 0.8 : last + 0.12;
      if (other) end = Math.max(end, last + 0.12);
    }
    this.queue.sort((a, b) => a.at - b.at);
    this.end = end;
  }

  update(dt: number): void {
    this.t += dt;
    while (this.queue.length && this.queue[0]!.at <= this.t) this.queue.shift()!.run();
    for (let i = this.flights.length - 1; i >= 0; i--) {
      const f = this.flights[i]!;
      f.t += dt;
      const k = Math.min(1, f.t / f.dur);
      f.fx.move(new THREE.Vector3().lerpVectors(f.from, f.to, k));
      if (k >= 1) { f.fx.stop(); this.flights.splice(i, 1); }
    }
  }

  private at(id: number): THREE.Vector3 {
    return this.host.figure(id)?.root.position.clone() ?? new THREE.Vector3();
  }

  private apply(b: Beat): void {
    const h = this.host, fx = h.fx;
    switch (b.k) {
      case 'move': h.figure(b.unit)?.moveTo3(cellToWorld(b.to.x, b.to.y)); break;
      case 'attack': {
        const a = h.figure(b.unit), t = h.figure(b.target);
        if (!a || !t) break;
        a.face(t.root.position);
        a.attack();
        if (!b.ranged && b.unit === 0) fx.play('slash', t.root.position.clone().setY(0.9), { scale: 0.6, flip: Math.random() < 0.5 });
        break;
      }
      case 'cast': this.cast(b); break;
      case 'shot': {
        if (b.kind === 'bullet') fx.play('muzzle', cellToWorld(b.from.x, b.from.y).setY(1.1), { scale: 0.45, angle: screenAngle(h.camera, cellToWorld(b.from.x, b.from.y), cellToWorld(b.to.x, b.to.y)) });
        this.fly(b.from, b.to, b.kind === 'bullet' ? 0.5 : 0.9, SHOT_FX[b.kind]);
        break;
      }
      case 'shard': this.fly(b.from, b.to, 0.55); break;
      case 'jump': this.fly(b.from, b.to, 0.8); break;
      case 'arc': fx.play('zap', cellToWorld(b.to.x, b.to.y).setY(0.9)); break;
      case 'leap': {
        const f = h.figure(b.unit);
        if (!f) break;
        f.cast('NinjaJump_Start');
        f.moveTo3(cellToWorld(b.to.x, b.to.y));
        const at = cellToWorld(b.to.x, b.to.y);
        setTimeout(() => { fx.play('smash', at.clone().setY(0.2)); h.ground.shock(at); h.shake(0.3); }, STEP_TIME * 1000);
        break;
      }
      case 'hit': {
        const f = h.figure(b.unit);
        if (!f) break;
        f.hurt();
        const p = f.root.position.clone();
        const spark: FxId = b.element === 'cold' ? 'coldHit' : b.element === 'shock' ? 'zap' : 'hit';
        fx.play(spark, p.clone().setY(0.6 * f.height), { flip: Math.random() < 0.5 });
        const kind = b.unit === 0 ? 'hurt' : ELEMENT_FLOAT[b.element];
        h.floatText(p.setY(f.height + 0.4), b.crit ? `${b.dmg}!` : `${b.dmg}`, kind);
        if (b.unit === 0) h.shake(0.25);
        else if (b.crit) h.shake(0.15);
        break;
      }
      case 'miss': {
        const f = h.figure(b.unit);
        if (f) h.floatText(f.root.position.clone().setY(f.height + 0.4), '빗나감', 'miss');
        break;
      }
      case 'status': {
        const f = h.figure(b.unit);
        if (!f) break;
        const s = fx.play(b.status, f.root.position.clone(), { scale: f.height / 1.6 });
        setTimeout(() => s.stop(), 1400);
        break;
      }
      case 'freeze': {
        const f = h.figure(b.unit);
        if (!f) break;
        f.setFrozen(true);
        fx.play('freeze', f.root.position.clone(), { scale: f.height / 1.6 });
        this.frozenFx.get(b.unit)?.stop();
        this.frozenFx.set(b.unit, fx.play('frozen', f.root.position.clone(), { delay: 0.5, scale: f.height / 1.6 }));
        break;
      }
      case 'thaw': {
        h.figure(b.unit)?.setFrozen(false);
        this.frozenFx.get(b.unit)?.stop();
        this.frozenFx.delete(b.unit);
        break;
      }
      case 'die': {
        const f = h.figure(b.unit);
        if (!f) break;
        this.frozenFx.get(b.unit)?.stop();
        this.frozenFx.delete(b.unit);
        const p = f.root.position.clone();
        if (b.shatter) { fx.play('shatterDeath', p); fx.play('shatter', p, { flip: Math.random() < 0.5 }); h.shake(0.18); }
        else fx.play('poof', p);
        f.die();
        break;
      }
      case 'spawn': {
        h.spawn(b.unit, b.at);
        fx.play('summon', cellToWorld(b.at.x, b.at.y));
        break;
      }
      case 'wake': {
        const f = h.figure(b.unit);
        if (f) h.floatText(f.root.position.clone().setY(f.height + 0.5), '!', 'hurt');
        break;
      }
      case 'reload': {
        const p = this.at(b.unit);
        h.floatText(p.setY(2.3), '장전', 'info');
        break;
      }
      case 'soul': {
        const p = cellToWorld(b.at.x, b.at.y);
        fx.play('soul', p);
        fx.play('level', p, { delay: 0.2 });
        h.soul(b.form);
        h.floatText(p.setY(2.6), FORMS[b.form].name, 'info');
        h.shake(0.2);
        break;
      }
      case 'blizzard': {
        const p = cellToWorld(b.at.x, b.at.y);
        const old = this.storms.get(b.id);
        if (old) { old.fx.move(p); old.area.position.set(p.x, 0.03, p.z); break; }
        const area = new THREE.Mesh(new THREE.PlaneGeometry(CELL * 3, CELL * 3), new THREE.MeshBasicMaterial({ color: '#4aa8ff', transparent: true, opacity: 0.12, depthWrite: false }));
        area.rotation.x = -Math.PI / 2;
        area.position.set(p.x, 0.03, p.z);
        h.scene.add(area);
        this.storms.set(b.id, { fx: fx.play('blizzard', p), area });
        break;
      }
      case 'blizzardTick': {
        const s = this.storms.get(b.id);
        fx.play('chill', cellToWorld(b.at.x, b.at.y), { seed: b.id });
        if (s) (s.area.material as THREE.MeshBasicMaterial).opacity = 0.28;
        setTimeout(() => { if (s) (s.area.material as THREE.MeshBasicMaterial).opacity = 0.12; }, 160);
        break;
      }
      case 'blizzardEnd': {
        const s = this.storms.get(b.id);
        if (!s) break;
        s.fx.stop();
        h.scene.remove(s.area);
        this.storms.delete(b.id);
        break;
      }
      case 'extend': {
        const s = this.storms.get(b.id);
        if (s) h.floatText(s.area.position.clone().setY(2.4), `+1`, 'info');
        break;
      }
      case 'level': {
        const p = this.at(0);
        fx.play('level', p);
        h.floatText(p.setY(2.6), `LV ${b.level}`, 'info');
        break;
      }
    }
  }

  private cast(b: Extract<Beat, { k: 'cast' }>): void {
    const h = this.host, fx = h.fx, f = h.figure(b.unit);
    if (!f) return;
    const self = b.skill === 'nova' || b.skill === 'whirl' || b.skill === 'reload';
    if (!self) f.face(cellToWorld(b.at.x, b.at.y));
    const p = f.root.position.clone();
    switch (b.skill) {
      case 'reload': f.cast('Pistol_Reload'); break;
      case 'heavy': {
        f.attack();
        const t = cellToWorld(b.at.x, b.at.y).setY(0.9);
        fx.play('slash', t, { scale: 0.9, flip: Math.random() < 0.5 });
        h.shake(0.15);
        break;
      }
      case 'whirl':
        f.cast('Sword_Regular_Combo');
        fx.play('spin', p.clone().setY(0.6), { scale: 1.1 });
        h.ground.shock(p, 0.05);
        h.shake(0.2);
        break;
      case 'leap': break;
      case 'nova':
        f.cast();
        h.ground.nova(p, 0.12);
        fx.play('chill', p.setY(0.3), { delay: 0.12, scale: 0.8 });
        h.shake(0.12);
        break;
      case 'summon': f.cast('Spell_Simple_Shoot'); break;
      default: f.cast();
    }
  }

  private fly(from: Pos, to: Pos, scale: number, id: FxId = 'lance'): void {
    const a = cellToWorld(from.x, from.y).setY(1.1), b = cellToWorld(to.x, to.y).setY(1.0);
    const fx = this.host.fx.play(id, a, { scale, angle: screenAngle(this.host.camera, a, b) });
    this.flights.push({ fx, from: a, to: b, t: 0, dur: Math.max(0.05, a.distanceTo(b) / BOLT_SPEED) });
  }
}

const flightTime = (a: Pos, b: Pos) => Math.hypot(a.x - b.x, a.y - b.y) * CELL / BOLT_SPEED;

/** the direction a→b on screen, in pixel space (y down), for effects drawn pointing right */
function screenAngle(cam: THREE.Camera, a: THREE.Vector3, b: THREE.Vector3): number {
  const pa = a.clone().project(cam), pb = b.clone().project(cam);
  const aspect = (cam as THREE.PerspectiveCamera).aspect ?? 1;
  return Math.atan2(-(pb.y - pa.y), (pb.x - pa.x) * aspect);
}
