import { makeOffer } from './cards';
import { BLIZZARD, CHAIN_CAP, FOES, LEAP_RANGE, SHARD, xpToNext } from './defs';
import { chebyshev, isFloor, STEPS } from './floor';
import type { Beat, Blizzard, Game, Pos, Unit } from './types';

export type HitSource = 'bolt' | 'leap' | 'nova' | 'blizzard' | 'shard' | 'melee';

/** What one action sets off. Handled breadth-first, so a chain spreads in rings of depth. */
export type ChainEvent =
  | { e: 'hit'; src: HitSource; target: Unit; dmg: number; chill: number; depth: number; from?: Pos; leaps?: number; hitIds?: number[] }
  | { e: 'freeze'; target: Unit; depth: number }
  | { e: 'kill'; target: Unit; wasFrozen: boolean; src: HitSource; depth: number };

type Emit = (b: Beat) => void;

export const foesAlive = (g: Game): Unit[] => g.units.filter((u) => !u.dead && u.kind !== 'player');
export const unitAt = (g: Game, x: number, y: number): Unit | undefined => g.units.find((u) => !u.dead && u.x === x && u.y === y);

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

const boltLike = (src: HitSource) => src === 'bolt' || src === 'leap';

function onHit(g: Game, ev: Extract<ChainEvent, { e: 'hit' }>, q: ChainEvent[], phase: number, emit: Emit): void {
  const t = ev.target;
  if (t.dead) return;
  let dmg = ev.dmg;
  const conduct = g.cards.conduction > 0 && boltLike(ev.src) && t.frozen;
  if (conduct) dmg *= 2;
  if (t.frozen && g.cards.bitter > 0) dmg = Math.round(dmg * (1 + 0.3 * g.cards.bitter));
  t.hp -= dmg;
  emit({ k: 'hit', unit: t.id, dmg, cold: ev.chill > 0, hp: Math.max(0, t.hp), phase, depth: ev.depth });
  const wasFrozen = t.frozen;
  if (t.hp <= 0) {
    q.push({ e: 'kill', target: t, wasFrozen, src: ev.src, depth: ev.depth + 1 });
  } else if (ev.chill > 0 && !t.frozen) {
    t.chill += ev.chill;
    if (t.chill >= t.freezeAt) {
      t.chill = 0;
      t.frozen = true;
      q.push({ e: 'freeze', target: t, depth: ev.depth + 1 });
    }
  }
  const leaps = ev.leaps ?? 0;
  if (conduct && leaps > 0) {
    const hitIds = [...(ev.hitIds ?? []), t.id];
    const next = foesAlive(g)
      .filter((u) => !hitIds.includes(u.id) && chebyshev(u, t) <= LEAP_RANGE)
      .sort((a, b) => chebyshev(a, t) - chebyshev(b, t) || a.id - b.id)[0];
    if (next) {
      emit({ k: 'leap', from: { x: t.x, y: t.y }, to: { x: next.x, y: next.y }, phase, depth: ev.depth + 1 });
      q.push({ e: 'hit', src: 'leap', target: next, dmg: ev.dmg, chill: ev.chill, depth: ev.depth + 1, leaps: leaps - 1, hitIds });
    }
  }
}

function onFreeze(g: Game, ev: Extract<ChainEvent, { e: 'freeze' }>, phase: number, emit: Emit): void {
  emit({ k: 'freeze', unit: ev.target.id, phase, depth: ev.depth });
  if (ev.target.kind !== 'player') g.log.push(`${FOES[ev.target.kind].name} 빙결`);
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
  const rank = g.cards.shatter;
  const shatter = rank > 0 && (ev.wasFrozen || (rank >= 3 && ev.src === 'shard'));
  emit({ k: 'die', unit: t.id, shatter, phase, depth: ev.depth });
  if (t.kind !== 'player') g.log.push(`${FOES[t.kind].name} 처치${shatter ? ' · 파쇄' : ''}`);
  if (t.kind !== 'player') gainXp(g, FOES[t.kind].xp, phase, ev.depth, emit);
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
      if (u && u.kind !== 'player') { victim = u; break; }
    }
    if (end.x === t.x && end.y === t.y) continue;
    emit({ k: 'shard', from: { x: t.x, y: t.y }, to: end, phase, depth: ev.depth + 1 });
    if (victim) q.push({ e: 'hit', src: 'shard', target: victim, dmg: SHARD.dmg, chill: SHARD.chill, depth: ev.depth + 1 });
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
  g.offer = offer.length ? offer : null;
  emit({ k: 'level', level: g.level, phase, depth });
  g.log.push(`레벨 ${g.level}`);
}
