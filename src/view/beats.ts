import * as THREE from 'three';
import type { Beat, Pos } from '../sim/types';
import { STEP_TIME, type Figure } from './figures';
import type { GroundFx } from './groundFx';
import type { FxHandle, PixelFxLayer } from './pixelFx';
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
  floatText(at: THREE.Vector3, text: string, kind: 'dmg' | 'cold' | 'info' | 'hurt'): void;
  shake(amount: number): void;
}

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
      const bolt = list.find((b) => b.k === 'bolt');
      if (cast) lead = CAST_LEAD;
      if (bolt && bolt.k === 'bolt') lead += flightTime(bolt.from, bolt.to);
      if (list.some((b) => b.k === 'attack')) lead = Math.max(lead, 0.14);
      let last = start, other = false;
      for (const b of list) {
        let at: number;
        if (b.k === 'move') { at = moveAt; end = Math.max(end, at + STEP_TIME); }
        else {
          const early = b.k === 'cast' || b.k === 'attack' || b.k === 'thaw';
          at = start + (b.k === 'bolt' ? CAST_LEAD : early ? 0 : lead + b.depth * CHAIN_STEP);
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
      case 'move': {
        h.figure(b.unit)?.moveTo3(cellToWorld(b.to.x, b.to.y));
        break;
      }
      case 'attack': {
        const a = h.figure(b.unit), t = h.figure(b.target);
        if (a && t) { a.face(t.root.position); a.attack(); }
        break;
      }
      case 'cast': {
        const f = h.figure(b.unit);
        if (!f) break;
        if (b.skill !== 'nova') f.face(cellToWorld(b.at.x, b.at.y));
        f.cast();
        if (b.skill === 'nova') {
          h.ground.nova(f.root.position.clone(), 0.12);
          fx.play('chill', f.root.position.clone().setY(0.3), { delay: 0.12, scale: 0.8 });
          h.shake(0.12);
        }
        break;
      }
      case 'bolt': this.fly(b.from, b.to, 1); break;
      case 'shard': this.fly(b.from, b.to, 0.55); break;
      case 'leap': this.fly(b.from, b.to, 0.8); break;
      case 'hit': {
        const f = h.figure(b.unit);
        if (!f) break;
        f.hurt();
        const p = f.root.position.clone();
        fx.play(b.cold ? 'coldHit' : 'hit', p.clone().setY(0.6 * f.height), { flip: Math.random() < 0.5 });
        h.floatText(p.setY(f.height + 0.4), `${b.dmg}`, b.unit === 0 ? 'hurt' : b.cold ? 'cold' : 'dmg');
        if (b.unit === 0) h.shake(0.25);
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

  private fly(from: Pos, to: Pos, scale: number): void {
    const a = cellToWorld(from.x, from.y).setY(1.1), b = cellToWorld(to.x, to.y).setY(1.0);
    const fx = this.host.fx.play('lance', a, { scale, angle: screenAngle(this.host.camera, a, b) });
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
