import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { idx, isClear, isCover } from '../sim/floor';
import type { Floor } from '../sim/types';
import { CELL, cellToWorld } from './scene';

/** Quaternius Modular Dungeon pieces used for the floor. */
export interface DungeonKit { floor: THREE.Mesh; wall: THREE.Mesh; column: THREE.Mesh; torch: THREE.Object3D; crate: THREE.Mesh; barrel: THREE.Mesh }

const BRIGHTEN = 1.7;
/** height of a cut-away wall on the camera side */
const LOW_H = 0.45;

export async function loadDungeonKit(base: string): Promise<DungeonKit> {
  const g = await new GLTFLoader().loadAsync(`${base}assets/models/qpack/dungeon.glb`);
  const find = (name: string) => {
    const o = g.scene.getObjectByName(name);
    if (!o) throw new Error(`dungeon piece missing: ${name}`);
    return o;
  };
  const mesh = (name: string) => {
    const o = find(name);
    const m = (o as THREE.Mesh).isMesh ? (o as THREE.Mesh) : (o.children.find((c) => (c as THREE.Mesh).isMesh) as THREE.Mesh);
    const mats = (Array.isArray(m.material) ? m.material : [m.material]) as THREE.MeshStandardMaterial[];
    for (const mat of mats) { mat.color.multiplyScalar(BRIGHTEN); mat.roughness = 0.9; mat.metalness = 0; }
    return m;
  };
  return { floor: mesh('Floor_Modular'), wall: mesh('Wall_Modular'), column: mesh('Column'), torch: find('Torch'), crate: mesh('Crate'), barrel: mesh('Barrel') };
}

type Fog = 0 | 1 | 2; // unseen, remembered, in sight
const SEEN_DIM = new THREE.Color(0.16, 0.16, 0.2);
const LIT = new THREE.Color(1, 1, 1);

interface Piece { mesh: THREE.InstancedMesh; cell: number[]; matrix: THREE.Matrix4[] }

/** The floor's meshes, instanced, with per-cell fog of war. */
export class DungeonView {
  readonly group = new THREE.Group();
  private readonly pieces: Piece[] = [];
  private readonly fog: Uint8Array;
  readonly torchSpots: { pos: THREE.Vector3; cell: number }[] = [];

  constructor(private readonly f: Floor, kit: DungeonKit) {
    this.fog = new Uint8Array(f.w * f.h);
    const floors: [number, THREE.Matrix4][] = [];
    const walls: [number, THREE.Matrix4][] = [];
    const caps: [number, THREE.Matrix4][] = [];
    const crates: [number, THREE.Matrix4][] = [];
    const barrels: [number, THREE.Matrix4][] = [];
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) {
      const i = idx(f, x, y);
      if (isClear(f, x, y)) {
        cellToWorld(x, y, p).y = -0.13;
        floors.push([i, m.compose(p, q.identity(), s).clone()]);
        if (isCover(f, x, y)) {
          // waist-high cover: a crate or a barrel, turned a little
          cellToWorld(x, y, p).y = 0;
          q.setFromAxisAngle(up, ((x * 7 + y * 13) % 8) * 0.4);
          ((x + y) % 2 ? crates : barrels).push([i, m.compose(p, q, new THREE.Vector3(1.4, 1.4, 1.4)).clone()]);
        }
        continue;
      }
      // a wall cell gets a panel on each side that faces floor, and a dark cap if it touches floor at all
      let touches = false;
      for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]] as const) {
        if (!isClear(f, x + dx, y + dy)) continue;
        touches = true;
        cellToWorld(x, y, p);
        p.x += dx * (CELL / 2 - 0.22);
        p.z += dy * (CELL / 2 - 0.22);
        // walls on the camera side of a room are cut low so they never hide the floor
        const low = dy === -1;
        p.y = low ? LOW_H - 1 : 1;
        q.setFromAxisAngle(up, dx !== 0 ? Math.PI / 2 : 0);
        walls.push([idx(f, x + dx, y + dy), m.compose(p, q, s).clone()]);
      }
      if (!touches) for (const [dx, dy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) if (isClear(f, x + dx, y + dy)) touches = true;
      if (touches) {
        // a thin dark lid over the panels: from above, wall mass reads as solid black
        cellToWorld(x, y, p).y = isClear(f, x, y - 1) ? LOW_H + 0.04 : 2.04;
        caps.push([i, m.compose(p, q.identity(), new THREE.Vector3(CELL, 0.08, CELL)).clone()]);
      }
    }
    this.add(kit.floor.geometry, kit.floor.material, floors, true);
    this.add(kit.wall.geometry, kit.wall.material, walls, false);
    const capMat = new THREE.MeshStandardMaterial({ color: '#0b0a0d', roughness: 1 });
    this.add(new THREE.BoxGeometry(1, 1, 1), capMat, caps, false);
    this.add(kit.crate.geometry, kit.crate.material, crates, false);
    this.add(kit.barrel.geometry, kit.barrel.material, barrels, false);
    for (const t of f.torches) {
      const pos = cellToWorld(t.x, t.y).add(new THREE.Vector3(t.dx * (CELL / 2 - 0.05), 1.5, t.dy * (CELL / 2 - 0.05)));
      this.torchSpots.push({ pos, cell: idx(f, t.x + t.dx, t.y + t.dy) });
    }
  }

  private add(geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], items: [number, THREE.Matrix4][], receive: boolean): void {
    const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, items.length));
    mesh.count = items.length;
    mesh.receiveShadow = true;
    mesh.castShadow = !receive;
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    items.forEach(([, mat4], i) => { mesh.setMatrixAt(i, zero); mesh.setColorAt(i, LIT); void mat4; });
    this.group.add(mesh);
    this.pieces.push({ mesh, cell: items.map(([c]) => c), matrix: items.map(([, mm]) => mm) });
  }

  /** Show what the player has seen: lit in sight, dim when remembered, nothing when never seen. */
  updateFog(seen: Uint8Array, visible: Uint8Array): void {
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (const pc of this.pieces) {
      let dirty = false;
      pc.cell.forEach((c, i) => {
        const want: Fog = visible[c] ? 2 : seen[c] ? 1 : 0;
        const had = this.stateOf(pc, i);
        if (want === had) return;
        this.setState(pc, i, want);
        pc.mesh.setMatrixAt(i, want === 0 ? zero : pc.matrix[i]!);
        pc.mesh.setColorAt(i, want === 2 ? LIT : SEEN_DIM);
        dirty = true;
      });
      if (dirty) {
        pc.mesh.instanceMatrix.needsUpdate = true;
        if (pc.mesh.instanceColor) pc.mesh.instanceColor.needsUpdate = true;
      }
    }
    this.fog.set(visible);
  }

  private readonly states = new Map<Piece, Uint8Array>();
  private stateOf(pc: Piece, i: number): Fog {
    let s = this.states.get(pc);
    if (!s) this.states.set(pc, (s = new Uint8Array(pc.cell.length)));
    return s[i] as Fog;
  }
  private setState(pc: Piece, i: number, v: Fog): void {
    this.states.get(pc)![i] = v;
  }
}
