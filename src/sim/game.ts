import { Rng } from '../core/rng';
import { CARD_ORDER, CARDS, FOES, PLAYER } from './defs';
import { center, fieldOfView, idx, isFloor, makeFloor } from './floor';
import type { CardId, FoeKind, Game, Unit } from './types';

export interface NewGameOptions { seed?: number; foes?: number; allCards?: boolean; /** a sleeping pack in the first room, to try chains at once */ pack?: boolean }

export function newGame(o: NewGameOptions = {}): Game {
  const rng = new Rng(o.seed ?? 1);
  const floor = makeFloor(rng);
  const start = center(floor.rooms[0]!);
  const player: Unit = {
    id: 0, kind: 'player', x: start.x, y: start.y, hp: PLAYER.hp, maxHp: PLAYER.hp, melee: PLAYER.melee,
    chill: 0, freezeAt: Infinity, frozen: false, awake: true, dead: false,
  };
  const cards = Object.fromEntries(CARD_ORDER.map((c) => [c, o.allCards ? CARDS[c].max : 0])) as Record<CardId, number>;
  const g: Game = {
    rng, floor, units: [player], player, blizzards: [],
    cooldowns: { bolt: 0, nova: 0, blizzard: 0 }, cards, xp: 0, level: 1, offer: null, round: 0,
    seen: new Uint8Array(floor.w * floor.h), visible: new Uint8Array(floor.w * floor.h), log: [], over: null, nextId: 1,
  };
  if (o.pack) spawnPack(g);
  spawnFoes(g, o.foes ?? 14);
  updateSight(g);
  return g;
}

function spawnFoes(g: Game, count: number): void {
  const f = g.floor;
  const spots: { x: number; y: number }[] = [];
  for (const r of f.rooms.slice(1)) {
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) if (isFloor(f, x, y)) spots.push({ x, y });
  }
  g.rng.shuffle(spots);
  for (const s of spots.slice(0, count)) {
    const kind: FoeKind = g.rng.next() < 0.3 ? 'brute' : 'imp';
    addFoe(g, kind, s.x, s.y);
  }
}

function spawnPack(g: Game): void {
  const r = g.floor.rooms[0]!, p = g.player;
  const spots: { x: number; y: number }[] = [];
  for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) {
    const d = Math.max(Math.abs(x - p.x), Math.abs(y - p.y));
    if (d >= 2 && d <= 4) spots.push({ x, y });
  }
  g.rng.shuffle(spots);
  spots.slice(0, 8).forEach((s, i) => addFoe(g, i < 2 ? 'brute' : 'imp', s.x, s.y));
}

export function addFoe(g: Game, kind: FoeKind, x: number, y: number): Unit {
  const d = FOES[kind];
  const u: Unit = { id: g.nextId++, kind, x, y, hp: d.hp, maxHp: d.hp, melee: d.melee, chill: 0, freezeAt: d.freezeAt, frozen: false, awake: false, dead: false };
  g.units.push(u);
  return u;
}

export function updateSight(g: Game): void {
  fieldOfView(g.floor, g.player, PLAYER.sight, g.visible);
  for (let i = 0; i < g.visible.length; i++) if (g.visible[i]) g.seen[i] = 1;
}

export const canSee = (g: Game, x: number, y: number): boolean => g.visible[idx(g.floor, x, y)] === 1;
