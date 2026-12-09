import type { Rng } from '../core/rng';
import type { Floor, Pos, Torch } from './types';

export const idx = (f: Floor, x: number, y: number): number => y * f.w + x;
export const inside = (f: Floor, x: number, y: number): boolean => x >= 0 && y >= 0 && x < f.w && y < f.h;
/** walkable: open floor */
export const isFloor = (f: Floor, x: number, y: number): boolean => inside(f, x, y) && f.cells[idx(f, x, y)] === 1;
/** sight passes: floor or cover */
export const isClear = (f: Floor, x: number, y: number): boolean => inside(f, x, y) && f.cells[idx(f, x, y)] !== 0;
export const isCover = (f: Floor, x: number, y: number): boolean => inside(f, x, y) && f.cells[idx(f, x, y)] === 2;

/** Rooms joined in order by L-shaped corridors, so every room reaches every other. */
export function makeFloor(rng: Rng, w = 48, h = 36, tries = 60, maxRooms = 10): Floor {
  const cells = new Uint8Array(w * h);
  const rooms: Floor['rooms'] = [];
  for (let t = 0; t < tries && rooms.length < maxRooms; t++) {
    const rw = rng.int(4, 9), rh = rng.int(4, 7);
    const x = rng.int(1, w - rw - 2), y = rng.int(1, h - rh - 2);
    const clash = rooms.some((r) => x - 1 < r.x + r.w && x + rw + 1 > r.x && y - 1 < r.y + r.h && y + rh + 1 > r.y);
    if (clash) continue;
    rooms.push({ x, y, w: rw, h: rh });
  }
  const f: Floor = { w, h, cells, rooms, torches: [] };
  const dig = (x: number, y: number) => { if (inside(f, x, y)) cells[idx(f, x, y)] = 1; };
  for (const r of rooms) for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) dig(x, y);
  for (let i = 1; i < rooms.length; i++) {
    const a = center(rooms[i - 1]!), b = center(rooms[i]!);
    const horizontalFirst = rng.next() < 0.5;
    const corner = horizontalFirst ? { x: b.x, y: a.y } : { x: a.x, y: b.y };
    line(a, corner, dig);
    line(corner, b, dig);
  }
  f.torches = placeTorches(f, rng);
  placeCover(f, rng);
  return f;
}

/** Cover objects inside rooms (not the first), never on a room's edge so doorways stay open. */
function placeCover(f: Floor, rng: Rng): void {
  for (const r of f.rooms.slice(1)) {
    if (r.w < 5 || r.h < 5) continue;
    const n = rng.int(1, 3);
    for (let i = 0; i < n; i++) {
      const x = rng.int(r.x + 1, r.x + r.w - 2), y = rng.int(r.y + 1, r.y + r.h - 2);
      // keep a free cell all round so cover never walls off a path
      let crowded = false;
      for (const [dx, dy] of STEPS) if (f.cells[idx(f, x + dx, y + dy)] === 2) crowded = true;
      const c = center(r);
      if (!crowded && (x !== c.x || y !== c.y)) f.cells[idx(f, x, y)] = 2;
    }
  }
}

export const center = (r: { x: number; y: number; w: number; h: number }): Pos => ({ x: r.x + Math.floor(r.w / 2), y: r.y + Math.floor(r.h / 2) });

function line(a: Pos, b: Pos, dig: (x: number, y: number) => void): void {
  const dx = Math.sign(b.x - a.x), dy = Math.sign(b.y - a.y);
  let x = a.x, y = a.y;
  dig(x, y);
  while (x !== b.x || y !== b.y) {
    if (x !== b.x) x += dx; else y += dy;
    dig(x, y);
  }
}

/** Torches on room walls: a wall cell with floor on one side, spaced apart. */
function placeTorches(f: Floor, rng: Rng): Torch[] {
  const out: Torch[] = [];
  const dirs = [[0, 1], [0, -1], [1, 0], [-1, 0]] as const;
  for (const r of f.rooms) {
    const wants = rng.int(1, 2);
    const spots: Torch[] = [];
    for (let x = r.x; x < r.x + r.w; x++) {
      spots.push({ x, y: r.y - 1, dx: 0, dy: 1 }, { x, y: r.y + r.h, dx: 0, dy: -1 });
    }
    for (let y = r.y; y < r.y + r.h; y++) {
      spots.push({ x: r.x - 1, y, dx: 1, dy: 0 }, { x: r.x + r.w, y, dx: -1, dy: 0 });
    }
    const ok = spots.filter((s) => inside(f, s.x, s.y) && !isFloor(f, s.x, s.y) && isFloor(f, s.x + s.dx, s.y + s.dy)
      && dirs.filter(([dx, dy]) => isFloor(f, s.x + dx, s.y + dy)).length === 1);
    rng.shuffle(ok);
    let placed = 0;
    for (const s of ok) {
      if (placed >= wants) break;
      if (out.some((o) => Math.abs(o.x - s.x) + Math.abs(o.y - s.y) < 5)) continue;
      out.push(s);
      placed++;
    }
  }
  return out;
}

/** The cells on the straight line from a to b (Bresenham), a excluded, b included. */
export function ray(a: Pos, b: Pos): Pos[] {
  const out: Pos[] = [];
  let x = a.x, y = a.y;
  const dx = Math.abs(b.x - a.x), dy = -Math.abs(b.y - a.y), sx = a.x < b.x ? 1 : -1, sy = a.y < b.y ? 1 : -1;
  let err = dx + dy;
  while (x !== b.x || y !== b.y) {
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x += sx; }
    if (e2 <= dx) { err += dx; y += sy; }
    out.push({ x, y });
  }
  return out;
}

/** Can a see b? Walls block, but the end cell itself may be a wall. */
export function sees(f: Floor, a: Pos, b: Pos): boolean {
  const path = ray(a, b);
  for (let i = 0; i < path.length - 1; i++) if (!isClear(f, path[i]!.x, path[i]!.y)) return false;
  return true;
}

export const chebyshev = (a: Pos, b: Pos): number => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

/** Cells in sight within radius r of p. */
export function fieldOfView(f: Floor, p: Pos, r: number, out: Uint8Array): void {
  out.fill(0);
  for (let y = Math.max(0, p.y - r); y <= Math.min(f.h - 1, p.y + r); y++) {
    for (let x = Math.max(0, p.x - r); x <= Math.min(f.w - 1, p.x + r); x++) {
      const dx = x - p.x, dy = y - p.y;
      if (dx * dx + dy * dy > r * r + r) continue;
      if (sees(f, p, { x, y })) out[idx(f, x, y)] = 1;
    }
  }
}

/** Steps from every floor cell to `to` (8-way, no corner cutting); -1 where unreachable. */
export function distanceMap(f: Floor, to: Pos): Int16Array {
  const d = new Int16Array(f.w * f.h).fill(-1);
  const q: number[] = [idx(f, to.x, to.y)];
  d[q[0]!] = 0;
  for (let h = 0; h < q.length; h++) {
    const i = q[h]!, x = i % f.w, y = Math.floor(i / f.w);
    for (const [dx, dy] of STEPS) {
      const nx = x + dx, ny = y + dy;
      if (!canStep(f, x, y, dx, dy)) continue;
      const j = idx(f, nx, ny);
      if (d[j] !== -1) continue;
      d[j] = d[i]! + 1;
      q.push(j);
    }
  }
  return d;
}

export const STEPS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const;

/** A step is allowed onto floor; a diagonal may not cut a wall corner. */
export function canStep(f: Floor, x: number, y: number, dx: number, dy: number): boolean {
  if (!isFloor(f, x + dx, y + dy)) return false;
  if (dx !== 0 && dy !== 0 && (!isFloor(f, x + dx, y) || !isFloor(f, x, y + dy))) return false;
  return true;
}
