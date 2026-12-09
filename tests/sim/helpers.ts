import { addFoe, newGame, updateSight } from '../../src/sim/game';
import type { CardId, FoeKind, Game, Unit } from '../../src/sim/types';

/** An open 20×20 room with the player at (10, 10) and no foes. */
export function arena(cards: Partial<Record<CardId, number>> = {}): Game {
  const g = newGame({ seed: 7, foes: 0 });
  const w = 20, h = 20, cells = new Uint8Array(w * h);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) cells[y * w + x] = 1;
  g.floor = { w, h, cells, rooms: [{ x: 1, y: 1, w: 18, h: 18 }], torches: [] };
  g.seen = new Uint8Array(w * h);
  g.visible = new Uint8Array(w * h);
  g.player.x = 10; g.player.y = 10;
  g.units = [g.player];
  Object.assign(g.cards, cards);
  updateSight(g);
  return g;
}

export function foe(g: Game, kind: FoeKind, x: number, y: number, patch: Partial<Unit> = {}): Unit {
  const u = addFoe(g, kind, x, y);
  Object.assign(u, patch);
  return u;
}
