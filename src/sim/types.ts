import type { Rng } from '../core/rng';

export interface Pos { x: number; y: number }

export type FoeKind = 'imp' | 'brute';
export type UnitKind = 'player' | FoeKind;

export interface Unit {
  id: number;
  kind: UnitKind;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  melee: number;
  /** cold stacks; at `freezeAt` the unit freezes and the stacks reset */
  chill: number;
  freezeAt: number;
  /** skips its next action */
  frozen: boolean;
  awake: boolean;
  dead: boolean;
}

export type SkillId = 'bolt' | 'nova' | 'blizzard';
export type CardId = 'winter' | 'shatter' | 'conduction' | 'bitter';

export interface Blizzard { id: number; x: number; y: number; rounds: number }

export interface Torch { x: number; y: number; dx: number; dy: number }

export interface Floor {
  w: number;
  h: number;
  /** 1 = floor, 0 = wall */
  cells: Uint8Array;
  rooms: { x: number; y: number; w: number; h: number }[];
  torches: Torch[];
}

/** One thing the view shows. `phase` orders whole steps of a turn; `depth` staggers a chain inside a phase. */
export type Beat = { phase: number; depth: number } & (
  | { k: 'move'; unit: number; from: Pos; to: Pos }
  | { k: 'attack'; unit: number; target: number }
  | { k: 'cast'; unit: number; skill: SkillId; at: Pos }
  | { k: 'bolt'; from: Pos; to: Pos }
  | { k: 'hit'; unit: number; dmg: number; cold: boolean; hp: number }
  | { k: 'freeze'; unit: number }
  | { k: 'thaw'; unit: number }
  | { k: 'die'; unit: number; shatter: boolean }
  | { k: 'shard'; from: Pos; to: Pos }
  | { k: 'leap'; from: Pos; to: Pos }
  | { k: 'blizzard'; id: number; at: Pos; rounds: number }
  | { k: 'blizzardTick'; id: number; at: Pos }
  | { k: 'blizzardEnd'; id: number }
  | { k: 'extend'; id: number; rounds: number }
  | { k: 'level'; level: number }
);

export interface Game {
  rng: Rng;
  floor: Floor;
  units: Unit[];
  player: Unit;
  blizzards: Blizzard[];
  cooldowns: Record<SkillId, number>;
  cards: Record<CardId, number>;
  xp: number;
  level: number;
  /** cards offered at a level-up; the game waits for a pick */
  offer: CardId[] | null;
  round: number;
  /** cells seen at least once */
  seen: Uint8Array;
  /** cells in sight now */
  visible: Uint8Array;
  log: string[];
  over: 'dead' | 'cleared' | null;
  nextId: number;
}

export type Action =
  | { a: 'step'; dx: number; dy: number }
  | { a: 'wait' }
  | { a: 'cast'; skill: SkillId; at: Pos }
  | { a: 'pick'; card: CardId };
