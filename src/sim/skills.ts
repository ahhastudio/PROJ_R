import { foesAlive, isFoe, runChain, unitAt, type ChainEvent } from './chain';
import { strike } from './combat';
import { AIMED, BLIZZARD, BOLT, FORMS, HEAVY_MULT, LEAP_HIT, MAG, NOVA, PISTOL, SKILLS } from './defs';
import { chebyshev, isFloor, ray, sees } from './floor';
import { canSee, updateSight } from './game';
import { noise } from './foes';
import type { Beat, Game, Pos, SkillId, Unit } from './types';

type Emit = (b: Beat) => void;
const PHASE = 0;
const LOUD = 7;

/** Why a skill cannot be used now (ignoring the target), or null if it can. */
export function blocked(g: Game, skill: SkillId): string | null {
  const d = SKILLS[skill];
  if (!FORMS[g.form].skills.includes(skill)) return 'form';
  if ((g.cooldowns[skill] ?? 0) > 0) return 'cooldown';
  if (d.cost?.ammo && g.ammo < d.cost.ammo) return 'ammo';
  if (d.cost?.mana && g.mana < d.cost.mana) return 'mana';
  if (d.cost?.rage && g.rage < d.cost.rage) return 'rage';
  if (skill === 'reload' && g.ammo >= MAG) return 'full';
  return null;
}

/** Can the player use this skill at this cell now? */
export function castable(g: Game, skill: SkillId, at: Pos): boolean {
  if (blocked(g, skill)) return false;
  const d = SKILLS[skill], p = g.player;
  if (d.aim === 'self') return true;
  if (at.x === p.x && at.y === p.y) return false;
  if (d.aim === 'adjacent') {
    const u = unitAt(g, at.x, at.y);
    return chebyshev(p, at) === 1 && !!u && isFoe(u);
  }
  if (chebyshev(p, at) > d.range || !isFloor(g.floor, at.x, at.y) || !canSee(g, at.x, at.y)) return false;
  if (!sees(g.floor, p, at)) return false;
  if (skill === 'leap') return !unitAt(g, at.x, at.y);
  return true;
}

/** A missile flies along the line toward `at` and on to its range: the first foe it meets takes it. */
export function traceShot(g: Game, from: Pos, at: Pos, range: number): { end: Pos; target?: Unit } {
  const far = { x: from.x + (at.x - from.x) * 8, y: from.y + (at.y - from.y) * 8 };
  let end: Pos = { x: from.x, y: from.y };
  for (const c of ray(from, far)) {
    if (c.x === from.x && c.y === from.y) continue;
    if (chebyshev(from, c) > range || !isFloor(g.floor, c.x, c.y)) break;
    end = c;
    const u = unitAt(g, c.x, c.y);
    if (u && isFoe(u)) return { end, target: u };
  }
  return { end };
}

function pay(g: Game, skill: SkillId): void {
  const d = SKILLS[skill];
  g.cooldowns[skill] = d.cooldown;
  g.ammo -= d.cost?.ammo ?? 0;
  g.mana -= d.cost?.mana ?? 0;
  g.rage -= d.cost?.rage ?? 0;
}

/** One blow or shot that may miss: a hit runs its chain, a miss is shown. */
export function blow(g: Game, a: Unit, t: Unit, ev: ChainEvent | null, phase: number, emit: Emit): void {
  if (ev) runChain(g, [ev], phase, emit);
  else { emit({ k: 'miss', unit: t.id, phase, depth: 0 }); g.log.push('빗나감'); }
  void a;
}

export function cast(g: Game, skill: SkillId, at: Pos, emit: Emit): boolean {
  if (!castable(g, skill, at)) return false;
  const p = g.player;
  pay(g, skill);
  emit({ k: 'cast', unit: p.id, skill, at, phase: PHASE, depth: 0 });
  const bump = FORMS[g.form].bump;
  switch (skill) {
    case 'reload':
      g.ammo = MAG;
      emit({ k: 'reload', unit: p.id, phase: PHASE, depth: 0 });
      break;
    case 'shoot':
    case 'aimed': {
      const { end, target } = traceShot(g, p, at, PISTOL.range!);
      emit({ k: 'shot', from: { x: p.x, y: p.y }, to: end, kind: 'bullet', phase: PHASE, depth: 0 });
      noise(g, p, LOUD);
      if (!target) break;
      const s = skill === 'aimed'
        ? { spec: PISTOL, src: 'shot' as const, mult: AIMED.mult, mods: { acc: AIMED.acc, ignoreCover: true } }
        : { spec: PISTOL, src: 'shot' as const };
      blow(g, p, target, strike(g, p, target, s), PHASE, emit);
      break;
    }
    case 'heavy': {
      const t = unitAt(g, at.x, at.y)!;
      blow(g, p, t, strike(g, p, t, { spec: bump, src: 'heavy', mult: HEAVY_MULT }), PHASE, emit);
      noise(g, p, 3);
      break;
    }
    case 'whirl':
      for (const t of foesAlive(g).filter((u) => chebyshev(u, p) === 1)) blow(g, p, t, strike(g, p, t, { spec: bump, src: 'whirl' }), PHASE, emit);
      noise(g, p, 4);
      break;
    case 'leap': {
      emit({ k: 'leap', unit: p.id, from: { x: p.x, y: p.y }, to: { ...at }, phase: PHASE, depth: 0 });
      p.x = at.x; p.y = at.y;
      updateSight(g);
      for (const t of foesAlive(g).filter((u) => chebyshev(u, p) === 1)) {
        blow(g, p, t, strike(g, p, t, { spec: LEAP_HIT, src: 'slam', mods: { acc: 20 } }), PHASE, emit);
      }
      noise(g, p, 5);
      break;
    }
    case 'bolt': {
      const { end, target } = traceShot(g, p, at, SKILLS.bolt.range);
      emit({ k: 'shot', from: { x: p.x, y: p.y }, to: end, kind: 'frost', phase: PHASE, depth: 0 });
      if (target) {
        runChain(g, [{ e: 'hit', src: 'bolt', attacker: p, target, dmg: BOLT.dmg, element: 'cold', chill: BOLT.chill, depth: 0, leaps: g.cards.conduction }], PHASE, emit);
      }
      noise(g, p, 3);
      break;
    }
    case 'nova': {
      const start: ChainEvent[] = foesAlive(g).filter((u) => chebyshev(u, p) === 1)
        .map((target) => ({ e: 'hit', src: 'nova', attacker: p, target, dmg: NOVA.dmg, element: 'cold', chill: NOVA.chill, depth: 0 }));
      runChain(g, start, PHASE, emit);
      noise(g, p, 3);
      break;
    }
    case 'blizzard': {
      const b = { id: g.nextId++, x: at.x, y: at.y, rounds: BLIZZARD.rounds };
      g.blizzards.push(b);
      emit({ k: 'blizzard', id: b.id, at: { x: b.x, y: b.y }, rounds: b.rounds, phase: PHASE, depth: 0 });
      break;
    }
  }
  return true;
}
