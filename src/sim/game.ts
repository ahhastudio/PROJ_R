import { Rng } from '../core/rng';
import { CARD_ORDER, CARDS, FOES, FORMS, MAG, MANA_MAX, SIGHT } from './defs';
import { center, fieldOfView, idx, isFloor, makeFloor } from './floor';
import type { CardId, FoeKind, FormId, Game, Unit } from './types';

export interface NewGameOptions {
  seed?: number;
  foes?: number;
  allCards?: boolean;
  /** a sleeping pack in the first room, to try chains at once */
  pack?: boolean;
  /** start in a soul form instead of the bare clone */
  form?: FormId;
  /** leave soul stones off the floor (tests) */
  noSouls?: boolean;
}

export function newGame(o: NewGameOptions = {}): Game {
  const rng = new Rng(o.seed ?? 1);
  const floor = makeFloor(rng);
  const start = center(floor.rooms[0]!);
  const player: Unit = {
    id: 0, kind: 'player', x: start.x, y: start.y, hp: 1, maxHp: 1, armor: 0, acc: 0, dodge: 0, crit: 0, resist: {},
    chill: 0, freezeAt: Infinity, frozen: false, burn: 0, poison: 0, shocked: false, awake: true, dead: false, group: -1, cd: 0,
  };
  const cards = Object.fromEntries(CARD_ORDER.map((c) => [c, o.allCards ? CARDS[c].max : 0])) as Record<CardId, number>;
  const g: Game = {
    rng, floor, units: [player], player, form: 'clone', ammo: MAG, mana: MANA_MAX, rage: 0, blizzards: [], souls: [],
    cooldowns: {}, cards, xp: 0, level: 1, offer: null, round: 0,
    seen: new Uint8Array(floor.w * floor.h), visible: new Uint8Array(floor.w * floor.h), log: [], over: null, nextId: 1,
  };
  setForm(g, o.form ?? 'clone', true);
  if (!o.noSouls) placeSouls(g);
  if (o.pack) spawnPack(g);
  spawnFoes(g, o.foes ?? 16);
  updateSight(g);
  return g;
}

/** Take a form: its stats replace the body's, hurt carries over as a share of max HP. */
export function setForm(g: Game, form: FormId, fresh = false): void {
  const s = FORMS[form].stats, p = g.player;
  const share = fresh ? 1 : p.hp / p.maxHp;
  g.form = form;
  p.maxHp = s.hp; p.hp = Math.max(1, Math.round(s.hp * share));
  p.armor = s.armor; p.acc = s.acc; p.dodge = s.dodge; p.crit = s.crit; p.resist = { ...s.resist };
  g.ammo = MAG; g.mana = MANA_MAX; g.rage = 0;
  g.cooldowns = {};
}

const SOUL_FORMS = ['warrior', 'mage'] as const;

function placeSouls(g: Game): void {
  const rooms = g.floor.rooms.slice(1);
  if (rooms.length < 2) return;
  // one stone in a near room, one farther in
  const picks = [rooms[0]!, rooms[Math.min(rooms.length - 1, 2)]!];
  g.rng.shuffle([...SOUL_FORMS]).forEach((form, i) => {
    const c = center(picks[i]!);
    g.souls.push({ x: c.x, y: c.y, form });
  });
}

const MIX: [FoeKind, number][] = [['imp', 0.35], ['brute', 0.2], ['archer', 0.25], ['shaman', 0.2]];

function pickKind(g: Game): FoeKind {
  let r = g.rng.next();
  for (const [k, w] of MIX) { if (r < w) return k; r -= w; }
  return 'imp';
}

function spawnFoes(g: Game, count: number): void {
  const f = g.floor;
  const spots: { x: number; y: number; room: number }[] = [];
  f.rooms.forEach((r, room) => {
    if (room === 0) return;
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) {
      if (isFloor(f, x, y) && !g.souls.some((s) => s.x === x && s.y === y)) spots.push({ x, y, room });
    }
  });
  g.rng.shuffle(spots);
  for (const s of spots.slice(0, count)) addFoe(g, pickKind(g), s.x, s.y, s.room);
}

function spawnPack(g: Game): void {
  const r = g.floor.rooms[0]!, p = g.player;
  const spots: { x: number; y: number }[] = [];
  for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) {
    const d = Math.max(Math.abs(x - p.x), Math.abs(y - p.y));
    if (d >= 2 && d <= 4 && isFloor(g.floor, x, y)) spots.push({ x, y });
  }
  g.rng.shuffle(spots);
  const kinds: FoeKind[] = ['brute', 'archer', 'shaman', 'imp', 'imp', 'imp', 'imp', 'brute'];
  spots.slice(0, 8).forEach((s, i) => addFoe(g, kinds[i]!, s.x, s.y, 0));
}

export function addFoe(g: Game, kind: FoeKind, x: number, y: number, group = 99): Unit {
  const d = FOES[kind], s = d.stats;
  const u: Unit = {
    id: g.nextId++, kind, x, y, hp: s.hp, maxHp: s.hp, armor: s.armor, acc: s.acc, dodge: s.dodge, crit: s.crit,
    resist: { ...s.resist }, chill: 0, freezeAt: d.freezeAt, frozen: false, burn: 0, poison: 0, shocked: false,
    awake: false, dead: false, group, cd: 0,
  };
  g.units.push(u);
  return u;
}

export function updateSight(g: Game): void {
  fieldOfView(g.floor, g.player, SIGHT, g.visible);
  for (let i = 0; i < g.visible.length; i++) if (g.visible[i]) g.seen[i] = 1;
}

export const canSee = (g: Game, x: number, y: number): boolean => g.visible[idx(g.floor, x, y)] === 1;
