import * as THREE from 'three';
import type { PixelFxLayer } from './pixelFx';

/** Jupiter Hell–style light: near darkness, a warm light carried by the clone, wall torches in pockets. */
export class DungeonLights {
  readonly group = new THREE.Group();
  private readonly carry: THREE.PointLight;
  private readonly pool: THREE.PointLight[] = [];
  private readonly lit = new Set<number>();
  private t = 0;

  constructor(private readonly torches: { pos: THREE.Vector3; cell: number }[], private readonly fx: PixelFxLayer) {
    this.group.add(new THREE.HemisphereLight('#2a3350', '#0a0705', 0.55));
    this.carry = new THREE.PointLight('#ffc48a', 16, 18, 1.6);
    this.carry.castShadow = true;
    this.carry.shadow.mapSize.set(1024, 1024);
    this.carry.shadow.bias = -0.004;
    this.group.add(this.carry);
    for (let i = 0; i < 6; i++) {
      const l = new THREE.PointLight('#ff9a52', 0, 10, 1.8);
      this.pool.push(l);
      this.group.add(l);
    }
  }

  /** torches light up once their wall has been seen; the closest few get a real light */
  update(dt: number, player: THREE.Vector3, seen: Uint8Array): void {
    this.t += dt;
    const flick = 1 + Math.sin(this.t * 9.3) * 0.04 + Math.sin(this.t * 23.1) * 0.03;
    this.carry.position.set(player.x - 0.8, 3.6, player.z - 0.8);
    this.carry.intensity = 16 * flick;
    this.torches.forEach((t, i) => {
      if (this.lit.has(i) || !seen[t.cell]) return;
      this.lit.add(i);
      this.fx.play('torch', t.pos.clone().setY(1.25), { seed: i });
    });
    const near = [...this.lit].map((i) => this.torches[i]!).sort((a, b) => a.pos.distanceToSquared(player) - b.pos.distanceToSquared(player));
    this.pool.forEach((l, i) => {
      const t = near[i];
      if (!t) { l.intensity = 0; return; }
      l.position.copy(t.pos).y = 1.8;
      l.intensity = 9 * (1 + Math.sin(this.t * 11 + i * 1.7) * 0.08);
    });
  }
}
