import * as THREE from 'three';
import type { Pos } from '../sim/types';
import { CELL, cellToWorld } from './scene';

/** Target marks on the floor: the aimed cell, and the 3×3 area for a blizzard. */
export class TargetMarks {
  readonly group = new THREE.Group();
  private readonly cell: THREE.Mesh;
  private readonly area: THREE.Mesh;
  private readonly ok = new THREE.Color('#5ad1ff');
  private readonly bad = new THREE.Color('#ff4a3a');

  constructor() {
    const ring = new THREE.RingGeometry(CELL * 0.36, CELL * 0.47, 4, 1, Math.PI / 4);
    ring.rotateX(-Math.PI / 2);
    this.cell = new THREE.Mesh(ring, new THREE.MeshBasicMaterial({ color: this.ok, transparent: true, opacity: 0.9, depthWrite: false }));
    const sq = new THREE.PlaneGeometry(CELL * 3, CELL * 3);
    sq.rotateX(-Math.PI / 2);
    this.area = new THREE.Mesh(sq, new THREE.MeshBasicMaterial({ color: this.ok, transparent: true, opacity: 0.16, depthWrite: false }));
    this.cell.renderOrder = 5;
    this.area.renderOrder = 4;
    this.group.add(this.cell, this.area);
    this.hide();
  }

  show(at: Pos, valid: boolean, area: boolean): void {
    const p = cellToWorld(at.x, at.y);
    this.cell.position.set(p.x, 0.05, p.z);
    this.area.position.set(p.x, 0.04, p.z);
    const c = valid ? this.ok : this.bad;
    (this.cell.material as THREE.MeshBasicMaterial).color.copy(c);
    (this.area.material as THREE.MeshBasicMaterial).color.copy(c);
    this.cell.visible = true;
    this.area.visible = area;
  }

  hide(): void { this.cell.visible = false; this.area.visible = false; }
}
