import * as THREE from 'three';
import { clearFrame, composite, createFrame, createFx } from '@pixelfx/core/index.js';
import * as frostNova from '@pixelfx/fx/ice/frost-nova.js';
import * as freeze from '@pixelfx/fx/ice/freeze.js';
import * as iceShatter from '@pixelfx/fx/ice/ice-shatter.js';
import * as iceLance from '@pixelfx/fx/ice/ice-lance.js';
import * as blizzardVortex from '@pixelfx/fx/ice/blizzard-vortex.js';
import * as snowflakeBurst from '@pixelfx/fx/ice/snowflake-burst.js';
import * as frozen from '@pixelfx/fx/status/frozen.js';
import * as hitSpark from '@pixelfx/fx/impacts/hit-spark.js';
import * as hitFlash from '@pixelfx/fx/impacts/hit-flash.js';
import * as shatterDeath from '@pixelfx/fx/spawn/shatter-death.js';
import * as poof from '@pixelfx/fx/spawn/poof.js';
import * as torch from '@pixelfx/fx/fire/torch.js';
import * as levelUp from '@pixelfx/fx/ui/level-up.js';
import * as bulletTracer from '@pixelfx/fx/projectiles/bullet-tracer.js';
import * as arrow from '@pixelfx/fx/projectiles/arrow.js';
import * as muzzlePistol from '@pixelfx/fx/projectiles/muzzle-pistol.js';
import * as fireball from '@pixelfx/fx/fire/fireball.js';
import * as burning from '@pixelfx/fx/status/burning.js';
import * as poisoned from '@pixelfx/fx/status/poisoned.js';
import * as electrified from '@pixelfx/fx/lightning/electrified.js';
import * as zapHit from '@pixelfx/fx/lightning/zap-hit.js';
import * as swordSlash from '@pixelfx/fx/melee/sword-slash.js';
import * as spinSlash from '@pixelfx/fx/melee/spin-slash.js';
import * as hammerSmash from '@pixelfx/fx/melee/hammer-smash.js';
import * as soulRise from '@pixelfx/fx/spawn/soul-rise.js';
import * as summonRise from '@pixelfx/fx/spawn/summon-rise.js';

/** pixelfx pixels per world unit: its stock actor (~40 px) stands about as tall as a mannequin. */
export const PX_PER_UNIT = 24;

interface FxModule { meta: { size: [number, number]; origin: [number, number]; duration?: number; loop?: boolean } }
interface FxEntry { mod: FxModule; scale?: number; options?: Record<string, unknown> }

const ICE_SPARK = ['#ffffff', '#dcfbff', '#a6ecff', '#62c8f4', '#3a8bd8', '#2c58aa'];

/** Every effect the game plays, by id. */
export const FX = {
  nova: { mod: frostNova, scale: 0.6, options: { reach: 80 } },
  freeze: { mod: freeze, scale: 0.8 },
  frozen: { mod: frozen, scale: 0.9 },
  shatter: { mod: iceShatter, scale: 0.9 },
  shatterDeath: { mod: shatterDeath, scale: 1 },
  lance: { mod: iceLance, scale: 0.7 },
  blizzard: { mod: blizzardVortex, scale: 1.0 },
  chill: { mod: snowflakeBurst, scale: 0.6 },
  hit: { mod: hitSpark, scale: 0.9 },
  coldHit: { mod: hitSpark, scale: 0.9, options: { palette: ICE_SPARK } },
  flash: { mod: hitFlash, scale: 1 },
  poof: { mod: poof, scale: 1 },
  torch: { mod: torch, scale: 0.55 },
  level: { mod: levelUp, scale: 0.9 },
  bullet: { mod: bulletTracer, scale: 0.5 },
  arrow: { mod: arrow, scale: 0.6 },
  muzzle: { mod: muzzlePistol, scale: 0.5 },
  fireball: { mod: fireball, scale: 0.55 },
  burn: { mod: burning, scale: 0.7 },
  poison: { mod: poisoned, scale: 0.7 },
  shock: { mod: electrified, scale: 0.7 },
  zap: { mod: zapHit, scale: 0.8 },
  slash: { mod: swordSlash, scale: 0.7 },
  spin: { mod: spinSlash, scale: 0.8 },
  smash: { mod: hammerSmash, scale: 0.9 },
  soul: { mod: soulRise, scale: 1 },
  summon: { mod: summonRise, scale: 0.8 },
} satisfies Record<string, FxEntry>;
export type FxId = keyof typeof FX;

interface Live {
  id: FxId;
  fx: { update(dt: number): void; draw(frame: unknown, layer?: string): void; stop(): void; done(): boolean };
  frame: { w: number; h: number; color: Uint32Array; light: Uint32Array };
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  img: ImageData;
  tex: THREE.CanvasTexture;
  sprite: THREE.Sprite;
  delay: number;
  light: number;
  lightColor: THREE.Color;
}

export interface FxHandle { stop(): void; move(p: THREE.Vector3): void; setAngle(a: number): void; readonly alive: boolean }

/**
 * pixelfx drawn live: each effect paints its own small canvas every frame, and that canvas is the texture of a
 * camera-facing sprite. The effect's light channel feeds a small pool of real point lights.
 */
export class PixelFxLayer {
  readonly group = new THREE.Group();
  private readonly live: Live[] = [];
  private readonly lights: THREE.PointLight[] = [];
  /** extra multiplier on every effect's size (`?fx=` in the url) */
  constructor(private readonly sizeK = 1, private readonly glow = 0.6, lightPool = 5) {
    for (let i = 0; i < lightPool; i++) {
      const l = new THREE.PointLight('#88ccff', 0, 9, 2);
      this.lights.push(l);
      this.group.add(l);
    }
  }

  get count(): number { return this.live.length; }

  play(id: FxId, at: THREE.Vector3, o: { delay?: number; flip?: boolean; angle?: number; seed?: number; scale?: number } = {}): FxHandle {
    const e: FxEntry = FX[id];
    const [w, h] = e.mod.meta.size, [ox, oy] = e.mod.meta.origin;
    const frame = createFrame(w, h);
    const fx = createFx(e.mod, { light: this.glow, ...e.options, x: ox, y: oy, flip: !!o.flip, angle: o.angle ?? 0, seed: o.seed ?? Math.floor(Math.random() * 1e6) });
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    const tex = new THREE.CanvasTexture(canvas);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.generateMipmaps = false;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false });
    const sprite = new THREE.Sprite(mat);
    const k = ((e.scale ?? 1) * (o.scale ?? 1) * this.sizeK) / PX_PER_UNIT;
    sprite.scale.set(w * k, h * k, 1);
    sprite.center.set(ox / w, 1 - oy / h);
    sprite.position.copy(at);
    sprite.renderOrder = 10;
    sprite.visible = false;
    this.group.add(sprite);
    const item: Live = { id, fx, frame, canvas, ctx, img: ctx.createImageData(w, h), tex, sprite, delay: o.delay ?? 0, light: 0, lightColor: new THREE.Color() };
    this.live.push(item);
    return {
      stop: () => fx.stop(),
      move: (p) => sprite.position.copy(p),
      setAngle: (a) => { (fx as unknown as { options: { angle: number } }).options.angle = a; },
      get alive() { return !fx.done(); },
    };
  }

  update(dt: number): void {
    for (let i = this.live.length - 1; i >= 0; i--) {
      const it = this.live[i]!;
      if (it.delay > 0) { it.delay -= dt; continue; }
      it.sprite.visible = true;
      it.fx.update(dt);
      clearFrame(it.frame);
      it.fx.draw(it.frame);
      composite(it.frame, it.img.data, null);
      it.ctx.putImageData(it.img, 0, 0);
      it.tex.needsUpdate = true;
      this.measureLight(it);
      if (it.fx.done()) {
        this.group.remove(it.sprite);
        it.tex.dispose();
        it.sprite.material.dispose();
        this.live.splice(i, 1);
      }
    }
    this.assignLights();
  }

  /** the effect's glow: summed light pixels, and their average colour */
  private measureLight(it: Live): void {
    const L = it.frame.light;
    let r = 0, g = 0, b = 0;
    for (let i = 0; i < L.length; i += 3) {
      const c = L[i]!;
      if (!c) continue;
      r += c & 255; g += (c >>> 8) & 255; b += (c >>> 16) & 255;
    }
    const sum = r + g + b;
    it.light = sum / (255 * 3 * 260);
    if (sum > 0) it.lightColor.setRGB(r / sum * 3, g / sum * 3, b / sum * 3).multiplyScalar(0.34);
  }

  private assignLights(): void {
    const glowing = this.live.filter((l) => l.sprite.visible && l.light > 0.02).sort((a, b) => b.light - a.light);
    this.lights.forEach((l, i) => {
      const src = glowing[i];
      if (!src) { l.intensity = 0; return; }
      l.position.copy(src.sprite.position).y += 1.2;
      l.color.copy(src.lightColor);
      l.intensity = Math.min(16, src.light * 12);
    });
  }
}
