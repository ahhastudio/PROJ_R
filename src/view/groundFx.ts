import * as THREE from 'three';
import { CELL } from './scene';

interface Anim { t: number; dur: number; step(t: number): void; done(): void }

const SPIKE_GEO = new THREE.ConeGeometry(1, 1, 5, 1);
SPIKE_GEO.translate(0, 0.5, 0);
const RING_GEO = new THREE.RingGeometry(0.86, 1, 48, 1);
RING_GEO.rotateX(-Math.PI / 2);
const DISK_GEO = new THREE.CircleGeometry(1, 40);
DISK_GEO.rotateX(-Math.PI / 2);

/** a frost wave's floor texture: clear in the middle, brightest just inside the rim */
function frostTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(120,200,255,0.10)');
  grad.addColorStop(0.6, 'rgba(120,200,255,0.30)');
  grad.addColorStop(0.88, 'rgba(200,240,255,0.95)');
  grad.addColorStop(1, 'rgba(200,240,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
let frost: THREE.Texture | null = null;

/** 3D effects that lie on or rise from the floor, where a billboard reads badly from above. */
export class GroundFx {
  readonly group = new THREE.Group();
  private readonly anims: Anim[] = [];
  private readonly spikeMat = new THREE.MeshStandardMaterial({
    color: '#cdf1ff', emissive: '#2f86d6', emissiveIntensity: 0.9, roughness: 0.15, metalness: 0, transparent: true, flatShading: true,
  });

  update(dt: number): void {
    for (let i = this.anims.length - 1; i >= 0; i--) {
      const a = this.anims[i]!;
      a.t += dt;
      a.step(Math.max(0, a.t));
      if (a.t >= a.dur) { a.done(); this.anims.splice(i, 1); }
    }
  }

  private add(obj: THREE.Object3D, dur: number, step: (t: number) => void, delay = 0): void {
    this.group.add(obj);
    step(0);
    this.anims.push({ t: -delay, dur, step, done: () => this.group.remove(obj) });
  }

  /** Frost nova: a cold wave across the floor, a ring of ice spikes on the eight cells round the caster, a flash. */
  nova(at: THREE.Vector3, delay = 0): void {
    const reach = CELL * 1.5;
    // the wave: a thin bright ring racing out, and a pale frost disk that lingers
    const ringMat = new THREE.MeshBasicMaterial({ color: '#bff0ff', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    const ring = new THREE.Mesh(RING_GEO, ringMat);
    ring.position.set(at.x, 0.06, at.z);
    this.add(ring, 0.5, (t) => {
      const k = Math.min(1, t / 0.28);
      ring.scale.setScalar(0.3 + (reach - 0.3) * (1 - (1 - k) ** 3));
      ringMat.opacity = t < 0.28 ? 1 : Math.max(0, 1 - (t - 0.28) / 0.22);
    }, delay);
    frost ??= frostTexture();
    const diskMat = new THREE.MeshBasicMaterial({ map: frost, color: '#9fd6ff', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    const disk = new THREE.Mesh(DISK_GEO, diskMat);
    disk.position.set(at.x, 0.04, at.z);
    this.add(disk, 1.3, (t) => {
      disk.scale.setScalar(reach * Math.min(1, 0.3 + t / 0.28));
      diskMat.opacity = 0.7 * (t < 0.5 ? 1 : Math.max(0, 1 - (t - 0.5) / 0.8));
    }, delay);
    // spikes: a cluster on each neighbouring cell, rising as the wave reaches it, then sinking
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const far = dx && dy ? 1.41 : 1;
      for (let n = 0; n < 3; n++) {
        const s = new THREE.Mesh(SPIKE_GEO, this.spikeMat);
        const out = new THREE.Vector3(dx, 0, dy).normalize();
        const jitter = new THREE.Vector3((Math.random() - 0.5) * 0.9, 0, (Math.random() - 0.5) * 0.9);
        s.position.set(at.x + dx * CELL * 0.85 + jitter.x, 0, at.z + dy * CELL * 0.85 + jitter.z);
        const h = 0.7 + Math.random() * 0.8, r = 0.13 + Math.random() * 0.12;
        // lean outward, away from the caster
        s.rotation.set(out.z * 0.35, Math.random() * Math.PI, -out.x * 0.35);
        s.castShadow = true;
        this.add(s, 0.95, (t) => {
          const up = Math.min(1, t / 0.09);
          const sink = t > 0.6 ? Math.min(1, (t - 0.6) / 0.35) : 0;
          s.scale.set(r, h * (1 - (1 - up) ** 2) * (1 - sink), r);
        }, delay + 0.05 + far * 0.07 + n * 0.02);
      }
    }
    const flash = new THREE.PointLight('#8fd8ff', 0, 10, 1.8);
    flash.position.set(at.x, 1.4, at.z);
    this.add(flash, 0.6, (t) => { flash.intensity = 30 * Math.max(0, 1 - t / 0.6) * Math.min(1, t / 0.05); }, delay);
  }

  /** A plain shockwave: a ring racing out over the floor and a flash in `color` (slams, whirlwinds). */
  shock(at: THREE.Vector3, delay = 0, color = '#ffb070'): void {
    const reach = CELL * 1.5;
    const ringMat = new THREE.MeshBasicMaterial({ color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    const ring = new THREE.Mesh(RING_GEO, ringMat);
    ring.position.set(at.x, 0.06, at.z);
    this.add(ring, 0.4, (t) => {
      const k = Math.min(1, t / 0.22);
      ring.scale.setScalar(0.3 + (reach - 0.3) * (1 - (1 - k) ** 3));
      ringMat.opacity = t < 0.22 ? 1 : Math.max(0, 1 - (t - 0.22) / 0.18);
    }, delay);
    const flash = new THREE.PointLight(color, 0, 10, 1.8);
    flash.position.set(at.x, 1.2, at.z);
    this.add(flash, 0.4, (t) => { flash.intensity = 24 * Math.max(0, 1 - t / 0.4); }, delay);
  }
}
