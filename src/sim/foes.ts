import { foesAlive, nameOf, runChain, unitAt } from './chain';
import { strike } from './combat';
import { FOES, SIGHT, SUMMON_CD } from './defs';
import { canStep, chebyshev, distanceMap, isFloor, sees, STEPS } from './floor';
import { addFoe, canSee } from './game';
import type { Beat, Game, Pos, Unit } from './types';

type Emit = (b: Beat) => void;
const PHASE = 1;
/** chance a sleeper that sees the player wakes, by distance: beside 50%, two cells 35%, farther 25% */
const SIGHT_WAKE = [1, 0.5, 0.35, 0.25];
const LOUD = 6;

export function wake(g: Game, u: Unit, emit?: Emit): void {
  if (u.awake || u.dead) return;
  for (const f of foesAlive(g)) {
    if (f.awake || (f !== u && (f.group !== u.group || u.group === 99))) continue;
    f.awake = true;
    emit?.({ k: 'wake', unit: f.id, phase: PHASE, depth: 0 });
  }
}

/** A noise of radius r: loud ones wake every sleeper in reach, quiet ones each with a chance by distance. */
export function noise(g: Game, at: Pos, r: number): void {
  for (const f of foesAlive(g)) {
    const d = chebyshev(f, at);
    if (f.awake || d > r) continue;
    if (r >= LOUD || g.rng.chance((r + 1 - d) / (r + 2))) wake(g, f);
  }
}

/** Sleepers in sight may notice the player; the closer, the likelier. */
function notice(g: Game, emit: Emit): void {
  const p = g.player;
  for (const f of foesAlive(g)) {
    if (f.awake || !canSee(g, f.x, f.y)) continue;
    const d = chebyshev(f, p);
    if (d > SIGHT) continue;
    if (g.rng.chance(SIGHT_WAKE[Math.min(3, d)]!)) wake(g, f, emit);
  }
}

export function foesTurn(g: Game, emit: Emit): void {
  notice(g, emit);
  const p = g.player;
  const ctx = { dist: null as Int16Array | null };
  for (const u of foesAlive(g)) {
    if (p.dead) return;
    u.cd = Math.max(0, u.cd - 1);
    if (u.frozen) {
      u.frozen = false;
      emit({ k: 'thaw', unit: u.id, phase: PHASE, depth: 0 });
      continue;
    }
    if (!u.awake) continue;
    const role = FOES[u.kind as keyof typeof FOES].role;
    if (role === 'ranged' || role === 'caster') shooterTurn(g, u, emit, ctx);
    else meleeTurn(g, u, emit, ctx);
  }
}

function attack(g: Game, u: Unit, emit: Emit): void {
  const p = g.player, spec = FOES[u.kind as keyof typeof FOES].attack;
  emit({ k: 'attack', unit: u.id, target: p.id, ranged: spec.ranged, phase: PHASE, depth: 0 });
  if (spec.ranged) {
    const kind = spec.element === 'fire' ? 'fire' : 'arrow';
    emit({ k: 'shot', from: { x: u.x, y: u.y }, to: { x: p.x, y: p.y }, kind, phase: PHASE, depth: 0 });
  }
  const ev = strike(g, u, p, { spec, src: spec.element === 'fire' ? 'firebolt' : spec.ranged ? 'arrow' : 'melee' });
  if (ev) {
    runChain(g, [ev], PHASE, emit);
    g.log.push(`${nameOf(u)} ${spec.ranged ? '사격' : '공격'}`);
  } else {
    emit({ k: 'miss', unit: p.id, phase: PHASE, depth: 0 });
  }
}

function meleeTurn(g: Game, u: Unit, emit: Emit, ctx: { dist: Int16Array | null }): void {
  const p = g.player;
  if (chebyshev(u, p) === 1 && canStep(g.floor, u.x, u.y, p.x - u.x, p.y - u.y)) { attack(g, u, emit); return; }
  approach(g, u, emit, ctx, 1);
}

/** Archers and shamans keep 3+ cells off and shoot on sight; a shaman calls an imp when it can. */
function shooterTurn(g: Game, u: Unit, emit: Emit, ctx: { dist: Int16Array | null }): void {
  const p = g.player, spec = FOES[u.kind as keyof typeof FOES].attack, d = chebyshev(u, p);
  const inSight = sees(g.floor, u, p) && d <= SIGHT;
  if (inSight && u.kind === 'shaman' && u.cd === 0) {
    const spot = STEPS.map(([dx, dy]) => ({ x: u.x + dx, y: u.y + dy }))
      .find((c) => isFloor(g.floor, c.x, c.y) && !unitAt(g, c.x, c.y));
    if (spot) {
      emit({ k: 'cast', unit: u.id, skill: 'summon', at: spot, phase: PHASE, depth: 0 });
      const imp = addFoe(g, 'imp', spot.x, spot.y, u.group);
      imp.awake = true;
      emit({ k: 'spawn', unit: imp.id, at: spot, phase: PHASE, depth: 0 });
      g.log.push(`${nameOf(u)} 소환`);
      u.cd = SUMMON_CD;
      return;
    }
  }
  if (inSight && d <= 2 && retreat(g, u, emit)) return;
  if (inSight && d <= spec.range!) {
    attack(g, u, emit);
    return;
  }
  approach(g, u, emit, ctx, inSight ? 3 : 1);
}

function retreat(g: Game, u: Unit, emit: Emit): boolean {
  const p = g.player;
  let best: Pos | null = null, bestD = chebyshev(u, p);
  for (const [sx, sy] of STEPS) {
    const nx = u.x + sx, ny = u.y + sy;
    if (!canStep(g.floor, u.x, u.y, sx, sy) || unitAt(g, nx, ny)) continue;
    const d = chebyshev({ x: nx, y: ny }, p);
    if (d > bestD && sees(g.floor, { x: nx, y: ny }, p)) { bestD = d; best = { x: nx, y: ny }; }
  }
  if (!best) return false;
  move(u, best, emit);
  return true;
}

function approach(g: Game, u: Unit, emit: Emit, ctx: { dist: Int16Array | null }, stopAt: number): void {
  const p = g.player;
  ctx.dist ??= distanceMap(g.floor, p);
  const dist = ctx.dist;
  const here = dist[u.y * g.floor.w + u.x]!;
  if (here >= 0 && here <= stopAt && stopAt > 1) return;
  let best: Pos | null = null, bestD = here < 0 ? Infinity : here;
  for (const [sx, sy] of STEPS) {
    const nx = u.x + sx, ny = u.y + sy;
    if (!canStep(g.floor, u.x, u.y, sx, sy) || unitAt(g, nx, ny)) continue;
    const d = dist[ny * g.floor.w + nx]!;
    if (d >= 0 && d < bestD) { bestD = d; best = { x: nx, y: ny }; }
  }
  if (best) move(u, best, emit);
}

function move(u: Unit, to: Pos, emit: Emit): void {
  emit({ k: 'move', unit: u.id, from: { x: u.x, y: u.y }, to, phase: PHASE, depth: 0 });
  u.x = to.x; u.y = to.y;
}
