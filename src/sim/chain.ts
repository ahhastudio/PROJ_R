import { makeOffer } from './cards';
import { ARC_DMG, BLIZZARD, BURN, CHAIN_CAP, FOES, LEAP_RANGE, LEVEL_HP, POISON_CAP, RAGE_MAX, SHARD, xpToNext } from './defs';
import { resistMult } from './elements';
import { chebyshev, isFloor, STEPS } from './floor';
import type { Beat, Blizzard, Element, Game, Pos, Unit } from './types';

export type HitSource =
  | 'melee' | 'heavy' | 'whirl' | 'slam' | 'shot' | 'arrow' | 'firebolt'
  | 'bolt' | 'conduct' | 'nova' | 'blizzard' | 'shard' | 'arc' | 'burn' | 'poison';

/** What one action sets off. Handled breadth-first, so a chain spreads in rings of depth. */
export type ChainEvent =
  | {
    e: 'hit'; src: HitSource; attacker?: Unit; target: Unit; dmg: number; element: Element; chill: number; depth: number;
    crit?: boolean; poison?: number; leaps?: number; hitIds?: number[];
  }
  | { e: 'freeze'; target: Unit; depth: number }
  | { e: 'kill'; target: Unit; wasFrozen: boolean; src: HitSource; depth: number };

type Emit = (b: Beat) => void;

export const isFoe = (u: Unit): boolean => u.kind !== 'player';
export const foesAlive = (g: Game): Unit[] => g.units.filter((u) => !u.dead && isFoe(u));
export const unitAt = (g: Game, x: number, y: number): Unit | undefined => g.units.find((u) => !u.dead && u.x === x && u.y === y);
export const nameOf = (u: Unit): string => (u.kind === 'player' ? '클론' : FOES[u.kind].name);

export function inBlizzard(b: Blizzard, p: Pos): boolean {
  return Math.abs(p.x - b.x) <= BLIZZARD.radius && Math.abs(p.y - b.y) <= BLIZZARD.radius;
}

/** Run a chain to the end (or the cap). Returns how many events were handled. */
export function runChain(g: Game, start: ChainEvent[], phase: number, emit: Emit): number {
  const q = [...start];
  let n = 0;
  while (q.length) {
    const ev = q.shift()!;
    if (n >= CHAIN_CAP) break;
    n++;
    if (ev.e === 'hit') onHit(g, ev, q, phase, emit);
    else if (ev.e === 'freeze') onFreeze(g, ev, phase, emit);
    else onKill(g, ev, q, phase, emit);
  }
  return n;
}

const boltLike = (src: HitSource) => src === 'bolt' || src === 'conduct';
const MELEE: HitSource[] = ['melee', 'heavy', 'whirl', 'slam'];

/** Damage after armour (physical) or resistance (elements). */
export function mitigate(t: Unit, dmg: number, el: Element): number {
  if (el === 'phys') return Math.max(1, Math.round(dmg - t.armor));
  return Math.round(dmg * resistMult(t.resist, el));
}

function onHit(g: Game, ev: Extract<ChainEvent, { e: 'hit' }>, q: ChainEvent[], phase: number, emit: Emit): void {
  const t = ev.target;
  if (t.dead) return;
  let base = ev.dmg;
  const conduct = g.cards.conduction > 0 && boltLike(ev.src) && t.frozen;
  if (conduct) base *= 2;
  if (t.frozen && isFoe(t) && g.cards.bitter > 0) base *= 1 + 0.3 * g.cards.bitter;
  const dmg = mitigate(t, base, ev.element);
  t.hp -= dmg;
  emit({ k: 'hit', unit: t.id, dmg, element: ev.element, crit: !!ev.crit, hp: Math.max(0, t.hp), phase, depth: ev.depth });
  if (g.form === 'warrior') {
    if (t.kind === 'player' && dmg > 0) g.rage = Math.min(RAGE_MAX, g.rage + 2);
    if (ev.attacker?.kind === 'player' && MELEE.includes(ev.src)) g.rage = Math.min(RAGE_MAX, g.rage + 1);
  }
  const wasFrozen = t.frozen;
  // a shocked body passes the next hit on to a neighbour
  if (t.shocked && ev.src !== 'arc' && ev.element !== 'shock') {
    t.shocked = false;
    const next = g.units.filter((u) => !u.dead && u !== t && isFoe(u) === isFoe(t) && chebyshev(u, t) === 1)
      .sort((a, b) => a.id - b.id)[0];
    if (next) {
      emit({ k: 'arc', from: { x: t.x, y: t.y }, to: { x: next.x, y: next.y }, phase, depth: ev.depth + 1 });
      q.push({ e: 'hit', src: 'arc', target: next, dmg: ARC_DMG, element: 'shock', chill: 0, depth: ev.depth + 1 });
    }
  }
  if (t.hp <= 0) q.push({ e: 'kill', target: t, wasFrozen, src: ev.src, depth: ev.depth + 1 });
  else applyStatus(g, ev, q, phase, emit);
  const leaps = ev.leaps ?? 0;
  if (conduct && leaps > 0) {
    const hitIds = [...(ev.hitIds ?? []), t.id];
    const next = foesAlive(g)
      .filter((u) => !hitIds.includes(u.id) && chebyshev(u, t) <= LEAP_RANGE)
      .sort((a, b) => chebyshev(a, t) - chebyshev(b, t) || a.id - b.id)[0];
    if (next) {
      emit({ k: 'jump', from: { x: t.x, y: t.y }, to: { x: next.x, y: next.y }, phase, depth: ev.depth + 1 });
      q.push({ e: 'hit', src: 'conduct', target: next, dmg: ev.dmg, element: ev.element, chill: ev.chill, depth: ev.depth + 1, leaps: leaps - 1, hitIds });
    }
  }
}

/** The element's lasting mark: chill toward a freeze, a burn, poison stacks, a shock. Resistance thins each. */
function applyStatus(g: Game, ev: Extract<ChainEvent, { e: 'hit' }>, q: ChainEvent[], phase: number, emit: Emit): void {
  const t = ev.target, k = resistMult(t.resist, ev.element);
  if (k <= 0) return;
  if (ev.chill > 0 && !t.frozen) {
    t.chill += ev.chill * k;
    if (t.chill >= t.freezeAt - 1e-6) {
      t.chill = 0;
      t.frozen = true;
      q.push({ e: 'freeze', target: t, depth: ev.depth + 1 });
    }
  }
  if (ev.element === 'fire' && ev.src !== 'burn') {
    if (t.burn <= 0) emit({ k: 'status', unit: t.id, status: 'burn', phase, depth: ev.depth });
    t.burn = Math.max(t.burn, BURN.turns);
  }
  if (ev.element === 'poison' && ev.src !== 'poison' && ev.poison) {
    t.poison = Math.min(POISON_CAP, t.poison + Math.max(1, Math.round(ev.poison * k)));
    emit({ k: 'status', unit: t.id, status: 'poison', phase, depth: ev.depth });
  }
  if (ev.element === 'shock' && ev.src !== 'arc' && !t.shocked) {
    t.shocked = true;
    emit({ k: 'status', unit: t.id, status: 'shock', phase, depth: ev.depth });
  }
}

function onFreeze(g: Game, ev: Extract<ChainEvent, { e: 'freeze' }>, phase: number, emit: Emit): void {
  emit({ k: 'freeze', unit: ev.target.id, phase, depth: ev.depth });
  g.log.push(`${nameOf(ev.target)} 빙결`);
  if (g.cards.winter < 1) return;
  for (const b of g.blizzards) {
    if (!inBlizzard(b, ev.target)) continue;
    b.rounds += 1;
    emit({ k: 'extend', id: b.id, rounds: b.rounds, phase, depth: ev.depth });
  }
}

function onKill(g: Game, ev: Extract<ChainEvent, { e: 'kill' }>, q: ChainEvent[], phase: number, emit: Emit): void {
  const t = ev.target;
  if (t.dead) return;
  t.dead = true;
  t.frozen = false;
  if (t.kind === 'player') { emit({ k: 'die', unit: t.id, shatter: false, phase, depth: ev.depth }); return; }
  const rank = g.cards.shatter;
  const shatter = rank > 0 && (ev.wasFrozen || (rank >= 3 && ev.src === 'shard'));
  emit({ k: 'die', unit: t.id, shatter, phase, depth: ev.depth });
  g.log.push(`${nameOf(t)} 처치${shatter ? ' · 파쇄' : ''}`);
  gainXp(g, FOES[t.kind].xp, phase, ev.depth, emit);
  if (!shatter) return;
  const dirs = rank >= 2 ? STEPS : STEPS.slice(0, 4);
  for (const [dx, dy] of dirs) {
    let end: Pos = { x: t.x, y: t.y };
    let victim: Unit | undefined;
    for (let s = 1; s <= SHARD.reach; s++) {
      const x = t.x + dx * s, y = t.y + dy * s;
      if (!isFloor(g.floor, x, y)) break;
      end = { x, y };
      const u = unitAt(g, x, y);
      if (u && isFoe(u)) { victim = u; break; }
    }
    if (end.x === t.x && end.y === t.y) continue;
    emit({ k: 'shard', from: { x: t.x, y: t.y }, to: end, phase, depth: ev.depth + 1 });
    if (victim) q.push({ e: 'hit', src: 'shard', target: victim, dmg: SHARD.dmg, element: 'cold', chill: SHARD.chill, depth: ev.depth + 1 });
  }
}

export function gainXp(g: Game, xp: number, phase: number, depth: number, emit: Emit): void {
  g.xp += xp;
  // level-ups queue as one offer at a time; leftover xp waits for the pick
  if (g.offer) return;
  checkLevel(g, phase, depth, emit);
}

export function checkLevel(g: Game, phase: number, depth: number, emit: Emit): void {
  const need = xpToNext(g.level);
  if (g.xp < need) return;
  g.xp -= need;
  g.level += 1;
  g.player.hp = Math.min(g.player.maxHp, g.player.hp + 8);
  const offer = makeOffer(g);
  if (offer.length) g.offer = offer;
  else { g.player.maxHp += LEVEL_HP; g.player.hp += LEVEL_HP; }
  emit({ k: 'level', level: g.level, phase, depth });
  g.log.push(`레벨 ${g.level}`);
}
