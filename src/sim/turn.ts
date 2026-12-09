import { pickCard } from './cards';
import { checkLevel, foesAlive, inBlizzard, runChain, unitAt, type ChainEvent } from './chain';
import { BLIZZARD, BOLT, FOES, NOVA, SKILLS } from './defs';
import { canStep, chebyshev, distanceMap, isFloor, ray, sees, STEPS } from './floor';
import { canSee, updateSight } from './game';
import type { Action, Beat, Game, Pos, SkillId, Unit } from './types';

/** Phases of one turn, in play order. */
export const PHASE = { player: 0, foes: 1, round: 2 } as const;

/**
 * Apply the player's action and, if it took the turn, the foes' turn and the round's end.
 * Returns the beats to show, or null when the action was refused (nothing changed).
 */
export function act(g: Game, action: Action): Beat[] | null {
  if (g.over) return null;
  const beats: Beat[] = [];
  const emit = (b: Beat) => { beats.push(b); };
  if (action.a === 'pick') {
    if (!pickCard(g, action.card)) return null;
    // xp that came in while the offer was open may bring another level
    checkLevel(g, PHASE.player, 0, emit);
    return beats;
  }
  if (g.offer) return null;
  const took = playerAction(g, action, emit);
  if (!took) return null;
  finishTurn(g, emit);
  return beats;
}

function playerAction(g: Game, action: Exclude<Action, { a: 'pick' }>, emit: (b: Beat) => void): boolean {
  const p = g.player;
  if (action.a === 'wait') return true;
  if (action.a === 'step') {
    const tx = p.x + action.dx, ty = p.y + action.dy;
    const foe = unitAt(g, tx, ty);
    if (foe && foe.kind !== 'player') {
      emit({ k: 'attack', unit: p.id, target: foe.id, phase: PHASE.player, depth: 0 });
      runChain(g, [{ e: 'hit', src: 'melee', target: foe, dmg: p.melee, chill: 0, depth: 0 }], PHASE.player, emit);
      return true;
    }
    if (!canStep(g.floor, p.x, p.y, action.dx, action.dy)) return false;
    emit({ k: 'move', unit: p.id, from: { x: p.x, y: p.y }, to: { x: tx, y: ty }, phase: PHASE.player, depth: 0 });
    p.x = tx; p.y = ty;
    updateSight(g);
    return true;
  }
  return cast(g, action.skill, action.at, emit);
}

/** Can the player cast this skill at this cell now? */
export function castable(g: Game, skill: SkillId, at: Pos): boolean {
  const d = SKILLS[skill], p = g.player;
  if (g.cooldowns[skill] > 0) return false;
  if (!d.aimed) return true;
  if (chebyshev(p, at) > d.range || (at.x === p.x && at.y === p.y)) return false;
  if (!isFloor(g.floor, at.x, at.y) || !canSee(g, at.x, at.y)) return false;
  return sees(g.floor, p, at);
}

function cast(g: Game, skill: SkillId, at: Pos, emit: (b: Beat) => void): boolean {
  if (!castable(g, skill, at)) return false;
  const p = g.player, phase = PHASE.player;
  g.cooldowns[skill] = SKILLS[skill].cooldown;
  emit({ k: 'cast', unit: p.id, skill, at, phase, depth: 0 });
  if (skill === 'bolt') {
    const { end, target } = traceBolt(g, p, at);
    emit({ k: 'bolt', from: { x: p.x, y: p.y }, to: end, phase, depth: 0 });
    if (target) runChain(g, [{ e: 'hit', src: 'bolt', target, dmg: BOLT.dmg, chill: BOLT.chill, depth: 0, leaps: g.cards.conduction }], phase, emit);
  } else if (skill === 'nova') {
    const start: ChainEvent[] = foesAlive(g).filter((u) => chebyshev(u, p) === 1)
      .map((target) => ({ e: 'hit', src: 'nova', target, dmg: NOVA.dmg, chill: NOVA.chill, depth: 0 }));
    runChain(g, start, phase, emit);
  } else {
    const b = { id: g.nextId++, x: at.x, y: at.y, rounds: BLIZZARD.rounds };
    g.blizzards.push(b);
    emit({ k: 'blizzard', id: b.id, at: { x: b.x, y: b.y }, rounds: b.rounds, phase, depth: 0 });
  }
  return true;
}

/** A bolt flies along the line toward `at` and on past it to its range: the first foe it meets takes it. */
export function traceBolt(g: Game, from: Pos, at: Pos): { end: Pos; target?: Unit } {
  const range = SKILLS.bolt.range;
  const far = { x: from.x + (at.x - from.x) * 8, y: from.y + (at.y - from.y) * 8 };
  let end: Pos = { x: from.x, y: from.y };
  for (const c of ray(from, far)) {
    if (chebyshev(from, c) > range || !isFloor(g.floor, c.x, c.y)) break;
    end = c;
    const u = unitAt(g, c.x, c.y);
    if (u && u.kind !== 'player') return { end, target: u };
  }
  return { end };
}

function finishTurn(g: Game, emit: (b: Beat) => void): void {
  foesTurn(g, emit);
  roundEnd(g, emit);
  g.round += 1;
  if (g.player.hp <= 0) { g.player.dead = true; g.over = 'dead'; }
  else if (foesAlive(g).length === 0) g.over = 'cleared';
}

function foesTurn(g: Game, emit: (b: Beat) => void): void {
  const p = g.player, phase = PHASE.foes;
  let dist: Int16Array | null = null;
  for (const u of foesAlive(g)) {
    if (p.hp <= 0) return;
    if (u.frozen) {
      u.frozen = false;
      emit({ k: 'thaw', unit: u.id, phase, depth: 0 });
      continue;
    }
    if (!u.awake && canSee(g, u.x, u.y)) u.awake = true;
    if (!u.awake) continue;
    const dx = p.x - u.x, dy = p.y - u.y;
    if (chebyshev(u, p) === 1 && canStep(g.floor, u.x, u.y, dx, dy)) {
      emit({ k: 'attack', unit: u.id, target: p.id, phase, depth: 0 });
      p.hp -= u.melee;
      emit({ k: 'hit', unit: p.id, dmg: u.melee, cold: false, hp: Math.max(0, p.hp), phase, depth: 0 });
      g.log.push(`${FOES[u.kind as keyof typeof FOES].name} 공격 ${u.melee}`);
      continue;
    }
    dist ??= distanceMap(g.floor, p);
    const here = dist[u.y * g.floor.w + u.x]!;
    let best: Pos | null = null, bestD = here < 0 ? Infinity : here;
    for (const [sx, sy] of STEPS) {
      const nx = u.x + sx, ny = u.y + sy;
      if (!canStep(g.floor, u.x, u.y, sx, sy) || unitAt(g, nx, ny)) continue;
      const d = dist[ny * g.floor.w + nx]!;
      if (d >= 0 && d < bestD) { bestD = d; best = { x: nx, y: ny }; }
    }
    if (!best) continue;
    emit({ k: 'move', unit: u.id, from: { x: u.x, y: u.y }, to: best, phase, depth: 0 });
    u.x = best.x; u.y = best.y;
  }
}

function roundEnd(g: Game, emit: (b: Beat) => void): void {
  const phase = PHASE.round;
  const p = g.player;
  for (const b of [...g.blizzards]) {
    if (g.cards.winter >= 3 && (b.x !== p.x || b.y !== p.y)) {
      b.x = p.x; b.y = p.y;
      emit({ k: 'blizzard', id: b.id, at: { x: b.x, y: b.y }, rounds: b.rounds, phase, depth: 0 });
    }
    emit({ k: 'blizzardTick', id: b.id, at: { x: b.x, y: b.y }, phase, depth: 0 });
    const dmg = BLIZZARD.dmg + (g.cards.winter >= 2 ? 1 : 0);
    const start: ChainEvent[] = foesAlive(g).filter((u) => inBlizzard(b, u))
      .map((target) => ({ e: 'hit', src: 'blizzard', target, dmg, chill: BLIZZARD.chill, depth: 0 }));
    runChain(g, start, phase, emit);
    b.rounds -= 1;
    if (b.rounds <= 0) {
      g.blizzards = g.blizzards.filter((o) => o !== b);
      emit({ k: 'blizzardEnd', id: b.id, phase, depth: 0 });
    }
  }
  for (const s of Object.keys(g.cooldowns) as SkillId[]) g.cooldowns[s] = Math.max(0, g.cooldowns[s] - 1);
}
