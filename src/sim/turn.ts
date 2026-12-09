import { pickCard } from './cards';
import { checkLevel, foesAlive, inBlizzard, isFoe, nameOf, runChain, unitAt, type ChainEvent } from './chain';
import { strike } from './combat';
import { BLIZZARD, BURN, FORMS, MANA_MAX } from './defs';
import { canStep } from './floor';
import { foesTurn, noise } from './foes';
import { canSee, setForm, updateSight } from './game';
import { blow, cast } from './skills';
import type { Action, Beat, Game, SkillId } from './types';

export { castable, blocked, traceShot } from './skills';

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
  if (action.a === 'cast') return cast(g, action.skill, action.at, emit);
  const tx = p.x + action.dx, ty = p.y + action.dy;
  const foe = unitAt(g, tx, ty);
  if (foe && isFoe(foe)) {
    emit({ k: 'attack', unit: p.id, target: foe.id, ranged: false, phase: PHASE.player, depth: 0 });
    blow(g, p, foe, strike(g, p, foe, { spec: FORMS[g.form].bump, src: 'melee' }), PHASE.player, emit);
    noise(g, p, 3);
    return true;
  }
  if (!canStep(g.floor, p.x, p.y, action.dx, action.dy)) return false;
  emit({ k: 'move', unit: p.id, from: { x: p.x, y: p.y }, to: { x: tx, y: ty }, phase: PHASE.player, depth: 0 });
  p.x = tx; p.y = ty;
  updateSight(g);
  absorbSoul(g, emit);
  return true;
}

/** Stepping onto a soul stone: the body takes that class. */
function absorbSoul(g: Game, emit: (b: Beat) => void): void {
  const p = g.player, i = g.souls.findIndex((s) => s.x === p.x && s.y === p.y);
  if (i < 0) return;
  const s = g.souls[i]!;
  g.souls.splice(i, 1);
  setForm(g, s.form);
  emit({ k: 'soul', form: s.form, at: { x: p.x, y: p.y }, phase: PHASE.player, depth: 1 });
  g.log.push(`영혼 흡수 · ${FORMS[s.form].name}`);
}

function finishTurn(g: Game, emit: (b: Beat) => void): void {
  foesTurn(g, emit);
  roundEnd(g, emit);
  g.round += 1;
  if (g.player.hp <= 0) { g.player.dead = true; g.over = 'dead'; }
  else if (foesAlive(g).length === 0) g.over = 'cleared';
}

function roundEnd(g: Game, emit: (b: Beat) => void): void {
  const phase = PHASE.round, p = g.player;
  for (const b of [...g.blizzards]) {
    if (g.cards.winter >= 3 && (b.x !== p.x || b.y !== p.y)) {
      b.x = p.x; b.y = p.y;
      emit({ k: 'blizzard', id: b.id, at: { x: b.x, y: b.y }, rounds: b.rounds, phase, depth: 0 });
    }
    emit({ k: 'blizzardTick', id: b.id, at: { x: b.x, y: b.y }, phase, depth: 0 });
    const dmg = BLIZZARD.dmg + (g.cards.winter >= 2 ? 1 : 0);
    const start: ChainEvent[] = foesAlive(g).filter((u) => inBlizzard(b, u))
      .map((target) => ({ e: 'hit', src: 'blizzard', target, dmg, element: 'cold', chill: BLIZZARD.chill, depth: 0 }));
    runChain(g, start, phase, emit);
    b.rounds -= 1;
    if (b.rounds <= 0) {
      g.blizzards = g.blizzards.filter((o) => o !== b);
      emit({ k: 'blizzardEnd', id: b.id, phase, depth: 0 });
    }
  }
  tickStatuses(g, emit);
  for (const s of Object.keys(g.cooldowns) as SkillId[]) g.cooldowns[s] = Math.max(0, (g.cooldowns[s] ?? 0) - 1);
  if (g.form === 'mage') g.mana = Math.min(MANA_MAX, g.mana + 1);
  if (g.form === 'warrior' && !foesAlive(g).some((u) => u.awake && canSee(g, u.x, u.y))) g.rage = Math.max(0, g.rage - 1);
}

/** Burns and poison bite at the end of each round. */
function tickStatuses(g: Game, emit: (b: Beat) => void): void {
  for (const u of g.units) {
    if (u.dead) continue;
    if (u.burn > 0) {
      u.burn -= 1;
      runChain(g, [{ e: 'hit', src: 'burn', target: u, dmg: BURN.dmg, element: 'fire', chill: 0, depth: 0 }], PHASE.round, emit);
    }
    if (!u.dead && u.poison > 0) {
      const dmg = u.poison;
      u.poison -= 1;
      runChain(g, [{ e: 'hit', src: 'poison', target: u, dmg, element: 'poison', chill: 0, depth: 0 }], PHASE.round, emit);
    }
  }
  if (g.player.dead) g.log.push(`${nameOf(g.player)} 사망`);
}
