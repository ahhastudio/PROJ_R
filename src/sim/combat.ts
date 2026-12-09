import type { HitSource, ChainEvent } from './chain';
import type { AttackSpec } from './defs';
import { FOES, FORMS } from './defs';
import { chebyshev, isClear, isCover, inside } from './floor';
import type { Game, Pos, Unit } from './types';

export const COVER_PENALTY = 40;
const BASE_HIT = 75;
const FAR_FROM = 4;
const FAR_STEP = 3;

/** Is the target tucked beside a wall or cover on the shooter's side? Point-blank ignores it. */
export function behindCover(g: Game, shooter: Pos, target: Pos): boolean {
  if (chebyshev(shooter, target) <= 1) return false;
  const dx = Math.sign(shooter.x - target.x), dy = Math.sign(shooter.y - target.y);
  const sides: Pos[] = [];
  if (dx) sides.push({ x: target.x + dx, y: target.y });
  if (dy) sides.push({ x: target.x, y: target.y + dy });
  if (dx && dy) sides.push({ x: target.x + dx, y: target.y + dy });
  return sides.some((c) => inside(g.floor, c.x, c.y) && (!isClear(g.floor, c.x, c.y) || isCover(g.floor, c.x, c.y)));
}

export interface HitMods { acc?: number; ignoreCover?: boolean }

/** Chance in percent that a weapon attack lands (spells do not roll). */
export function hitChance(g: Game, a: Unit, t: Unit, ranged: boolean, mods: HitMods = {}): number {
  let p = BASE_HIT + a.acc + (mods.acc ?? 0) - t.dodge;
  if (ranged) {
    if (!mods.ignoreCover && behindCover(g, a, t)) p -= COVER_PENALTY;
    p -= Math.max(0, chebyshev(a, t) - FAR_FROM) * FAR_STEP;
  }
  return Math.max(5, Math.min(95, Math.round(p)));
}

export function roll(g: Game, [lo, hi]: [number, number]): number {
  if (g.luck?.roll === 'max') return hi;
  if (g.luck?.roll === 'min') return lo;
  return g.rng.int(lo, hi);
}

export const attackOf = (g: Game, u: Unit): AttackSpec => (u.kind === 'player' ? FORMS[g.form].bump : FOES[u.kind].attack);

export interface Strike { spec: AttackSpec; src: HitSource; mult?: number; mods?: HitMods; chill?: number }

/**
 * One weapon attack: roll to hit, roll the damage and a crit. A hit becomes the chain's first event; a miss is
 * returned as null for the caller to show.
 */
export function strike(g: Game, a: Unit, t: Unit, s: Strike, depth = 0): ChainEvent | null {
  const sure = g.luck?.hit === true;
  if (!sure && g.rng.next() * 100 >= hitChance(g, a, t, s.spec.ranged, s.mods)) return null;
  const crit = !g.luck?.noCrit && g.rng.next() < a.crit;
  const dmg = roll(g, s.spec.dmg) * (s.mult ?? 1) * (crit ? 1.5 : 1);
  return { e: 'hit', src: s.src, attacker: a, target: t, dmg, element: s.spec.element, chill: s.chill ?? 0, crit, depth };
}
