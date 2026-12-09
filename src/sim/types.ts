import type { Rng } from '../core/rng';

export interface Pos { x: number; y: number }

export type Element = 'phys' | 'fire' | 'cold' | 'shock' | 'poison';
/** resist levels by element: −1 weak, 1–3 resistant, 9 immune (missing = 0) */
export type Resists = Partial<Record<Element, number>>;

export type FormId = 'clone' | 'warrior' | 'mage';
export type FoeKind = 'imp' | 'brute' | 'archer' | 'shaman';
export type UnitKind = 'player' | FoeKind;

export interface Unit {
  id: number;
  kind: UnitKind;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  armor: number;
  acc: number;
  dodge: number;
  crit: number;
  resist: Resists;
  /** cold stacks; at `freezeAt` the unit freezes and the stacks reset */
  chill: number;
  freezeAt: number;
  /** skips its next action */
  frozen: boolean;
  /** turns of burning left */
  burn: number;
  /** poison stacks (each deals 1 a turn, one wears off a turn) */
  poison: number;
  /** the next hit arcs lightning to a neighbour */
  shocked: boolean;
  awake: boolean;
  dead: boolean;
  /** foes of one room wake together */
  group: number;
  /** a foe's special ability cooldown (turns) */
  cd: number;
}

export type SkillId = 'shoot' | 'reload' | 'aimed' | 'heavy' | 'whirl' | 'leap' | 'bolt' | 'nova' | 'blizzard';
export type CardId = 'winter' | 'shatter' | 'conduction' | 'bitter';

export interface Blizzard { id: number; x: number; y: number; rounds: number }
export interface Torch { x: number; y: number; dx: number; dy: number }
export interface SoulStone { x: number; y: number; form: Exclude<FormId, 'clone'> }

export interface Floor {
  w: number;
  h: number;
  /** 1 = floor, 0 = wall, 2 = cover (blocks steps, not sight) */
  cells: Uint8Array;
  rooms: { x: number; y: number; w: number; h: number }[];
  torches: Torch[];
}

/** One thing the view shows. `phase` orders whole steps of a turn; `depth` staggers a chain inside a phase. */
export type Beat = { phase: number; depth: number } & (
  | { k: 'move'; unit: number; from: Pos; to: Pos }
  | { k: 'leap'; unit: number; from: Pos; to: Pos }
  | { k: 'attack'; unit: number; target: number; ranged: boolean }
  | { k: 'cast'; unit: number; skill: SkillId | 'firebolt' | 'summon'; at: Pos }
  | { k: 'shot'; from: Pos; to: Pos; kind: 'bullet' | 'arrow' | 'fire' | 'frost' }
  | { k: 'hit'; unit: number; dmg: number; element: Element; crit: boolean; hp: number }
  | { k: 'miss'; unit: number }
  | { k: 'status'; unit: number; status: 'burn' | 'poison' | 'shock' }
  | { k: 'freeze'; unit: number }
  | { k: 'thaw'; unit: number }
  | { k: 'die'; unit: number; shatter: boolean }
  | { k: 'spawn'; unit: number; at: Pos }
  | { k: 'shard'; from: Pos; to: Pos }
  | { k: 'arc'; from: Pos; to: Pos }
  | { k: 'jump'; from: Pos; to: Pos }
  | { k: 'blizzard'; id: number; at: Pos; rounds: number }
  | { k: 'blizzardTick'; id: number; at: Pos }
  | { k: 'blizzardEnd'; id: number }
  | { k: 'extend'; id: number; rounds: number }
  | { k: 'reload'; unit: number }
  | { k: 'soul'; form: FormId; at: Pos }
  | { k: 'wake'; unit: number }
  | { k: 'level'; level: number }
);

export interface Game {
  rng: Rng;
  floor: Floor;
  units: Unit[];
  player: Unit;
  form: FormId;
  ammo: number;
  mana: number;
  rage: number;
  blizzards: Blizzard[];
  souls: SoulStone[];
  cooldowns: Partial<Record<SkillId, number>>;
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
  /** tests pin the dice: every attack hits, rolls take their max */
  luck?: { hit?: boolean; roll?: 'min' | 'max'; noCrit?: boolean };
}

export type Action =
  | { a: 'step'; dx: number; dy: number }
  | { a: 'wait' }
  | { a: 'cast'; skill: SkillId; at: Pos }
  | { a: 'pick'; card: CardId };
