import { addFoe, newGame, setForm, updateSight } from '../../src/sim/game';
import type { CardId, FoeKind, FormId, Game, Unit } from '../../src/sim/types';

/** An open 20×20 room with the player at (10, 10), no foes, and pinned dice (hits land, rolls max, no crits). */
export function arena(form: FormId = 'mage', cards: Partial<Record<CardId, number>> = {}): Game {
  const g = newGame({ seed: 7, foes: 0, noSouls: true });
  const w = 20, h = 20, cells = new Uint8Array(w * h);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) cells[y * w + x] = 1;
  g.floor = { w, h, cells, rooms: [{ x: 1, y: 1, w: 18, h: 18 }], torches: [] };
  g.seen = new Uint8Array(w * h);
  g.visible = new Uint8Array(w * h);
  g.player.x = 10; g.player.y = 10;
  g.units = [g.player];
  setForm(g, form, true);
  Object.assign(g.cards, cards);
  g.luck = { hit: true, roll: 'max', noCrit: true };
  updateSight(g);
  return g;
}

/** A foe, awake unless the patch says otherwise. */
export function foe(g: Game, kind: FoeKind, x: number, y: number, patch: Partial<Unit> = {}): Unit {
  const u = addFoe(g, kind, x, y);
  u.awake = true;
  Object.assign(u, patch);
  return u;
}

/** An unhurtable punching bag that never acts. */
export const bag = { hp: 999, maxHp: 999, frozen: false, awake: false, freezeAt: 999 } as const;
