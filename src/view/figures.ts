import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { UnitKind } from '../sim/types';

/** The Quaternius UAL mannequin and its clips, loaded once. */
export class FigureLibrary {
  private constructor(private readonly scene: THREE.Group, readonly clips: Map<string, THREE.AnimationClip>, readonly unit: number) {}

  static async load(base: string): Promise<FigureLibrary> {
    const g = await new GLTFLoader().loadAsync(`${base}assets/models/ual/ual.glb`);
    // root motion off: figures stay on their cell, the tween moves them
    for (const a of g.animations) for (const t of a.tracks) {
      if (t.name !== 'root.position') continue;
      for (let i = 0; i < t.values.length; i += 3) { t.values[i] = 0; t.values[i + 2] = 0; }
    }
    const h = new THREE.Box3().setFromObject(g.scene).getSize(new THREE.Vector3()).y;
    return new FigureLibrary(g.scene, new Map(g.animations.map((a) => [a.name, a])), 1 / Math.max(0.01, h));
  }

  spawn(): THREE.Object3D { return cloneSkinned(this.scene); }
}

interface Look { body: string; height: number; girth: number; idle: string; walk: string; attack: string; emissive?: string }

/** Dummy foes are the mannequin made small or big. */
const LOOKS: Record<UnitKind, Look> = {
  player: { body: '#8e9bb0', height: 1.75, girth: 1.2, idle: 'Spell_Simple_Idle_Loop', walk: 'Jog_Fwd_Loop', attack: 'Punch_Jab', emissive: '#0c1622' },
  imp: { body: '#8a3b2a', height: 1.15, girth: 1.25, idle: 'Zombie_Idle_Loop', walk: 'Zombie_Walk_Fwd_Loop', attack: 'Zombie_Scratch' },
  brute: { body: '#4b5243', height: 2.45, girth: 1.75, idle: 'Zombie_Idle_Loop', walk: 'Zombie_Walk_Fwd_Loop', attack: 'Melee_Hook' },
};

const ICE = new THREE.Color('#7fd4ff');
const STEP_TIME = 0.16;

/** One animated figure on the grid. */
export class Figure {
  readonly root = new THREE.Group();
  private readonly mixer: THREE.AnimationMixer;
  private readonly mats: THREE.MeshStandardMaterial[] = [];
  private readonly look: Look;
  private current: THREE.AnimationAction | null = null;
  private loopName = '';
  private moveFrom = new THREE.Vector3();
  private moveTo = new THREE.Vector3();
  private moveT = 1;
  private oneShotLeft = 0;
  private flash = 0;
  private frozen = false;
  private dead = false;
  private deadFade = 0;
  readonly height: number;

  constructor(private readonly lib: FigureLibrary, kind: UnitKind) {
    this.look = LOOKS[kind];
    this.height = this.look.height;
    const model = lib.spawn();
    const k = lib.unit * this.look.height;
    model.scale.set(k * this.look.girth, k, k * this.look.girth);
    model.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.castShadow = true;
      m.frustumCulled = false;
      const mat = new THREE.MeshStandardMaterial({ color: this.look.body, roughness: 0.7, metalness: 0.05, emissive: this.look.emissive ?? '#000000' });
      this.mats.push(mat);
      m.material = mat;
    });
    this.root.add(model);
    this.mixer = new THREE.AnimationMixer(model);
    this.playLoop(this.look.idle);
  }

  private action(name: string): THREE.AnimationAction | null {
    const clip = this.lib.clips.get(name);
    return clip ? this.mixer.clipAction(clip) : null;
  }

  private playLoop(name: string): void {
    if (this.loopName === name && this.oneShotLeft <= 0) return;
    const a = this.action(name);
    if (!a) return;
    a.reset().setLoop(THREE.LoopRepeat, Infinity).play();
    if (this.current && this.current !== a) this.current.crossFadeTo(a, 0.15, false);
    this.current = a;
    this.loopName = name;
  }

  private playOnce(name: string, speed = 1.4): void {
    const a = this.action(name);
    if (!a) return;
    a.reset().setLoop(THREE.LoopOnce, 1).play();
    a.clampWhenFinished = true;
    a.timeScale = speed;
    if (this.current && this.current !== a) this.current.crossFadeTo(a, 0.08, false);
    this.current = a;
    this.loopName = '';
    this.oneShotLeft = a.getClip().duration / speed;
  }

  place(p: THREE.Vector3): void { this.root.position.copy(p); this.moveTo.copy(p); this.moveT = 1; }

  moveTo3(p: THREE.Vector3): void {
    this.moveFrom.copy(this.root.position);
    this.moveTo.copy(p);
    this.moveT = 0;
    this.face(p);
  }

  face(p: THREE.Vector3): void {
    const dx = p.x - this.root.position.x, dz = p.z - this.root.position.z;
    if (Math.abs(dx) + Math.abs(dz) > 1e-3) this.root.rotation.y = Math.atan2(dx, dz);
  }

  attack(): void { this.playOnce(this.look.attack, 1.6); }
  cast(): void { this.playOnce('Spell_Simple_Shoot', 1.5); }
  hurt(): void {
    this.flash = 0.18;
    if (!this.frozen && !this.dead) this.playOnce('Hit_Chest', 1.8);
  }
  setFrozen(v: boolean): void { this.frozen = v; }
  die(): void {
    this.dead = true;
    this.frozen = false;
    this.playOnce('Death01', 1.3);
  }
  get gone(): boolean { return this.dead && this.deadFade >= 1; }

  update(dt: number): void {
    if (this.moveT < 1) {
      this.moveT = Math.min(1, this.moveT + dt / STEP_TIME);
      this.root.position.lerpVectors(this.moveFrom, this.moveTo, this.moveT);
    }
    if (this.oneShotLeft > 0) this.oneShotLeft -= dt;
    if (!this.dead && this.oneShotLeft <= 0) this.playLoop(this.moveT < 1 ? this.look.walk : this.look.idle);
    this.mixer.update(this.frozen ? 0 : dt);
    if (this.dead && this.oneShotLeft <= 0) this.deadFade = Math.min(1, this.deadFade + dt * 1.2);
    this.flash = Math.max(0, this.flash - dt);
    for (const m of this.mats) {
      m.color.set(this.look.body);
      if (this.frozen) m.color.lerp(ICE, 0.65);
      m.emissive.set(this.flash > 0 ? '#ffffff' : this.frozen ? '#0b3550' : (this.look.emissive ?? '#000000'));
      m.emissiveIntensity = this.flash > 0 ? 0.9 : 1;
      if (this.dead) { m.transparent = true; m.opacity = 1 - this.deadFade; }
    }
  }
}
