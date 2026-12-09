import { IMMUNE } from './elements';
import type { CardId, Element, FoeKind, FormId, Resists, SkillId } from './types';

export interface Stats { hp: number; armor: number; acc: number; dodge: number; crit: number; resist: Resists }

/** an attack before the dice */
export interface AttackSpec { dmg: [number, number]; element: Element; ranged: boolean; range?: number }

// ---- forms: the bare clone and the soul classes ----

export interface FormDef {
  id: FormId;
  name: string;
  stats: Stats;
  /** a bump into a foe */
  bump: AttackSpec;
  skills: SkillId[];
  resource: 'ammo' | 'rage' | 'mana';
}

export const MAG = 6;
export const RAGE_MAX = 10;
export const MANA_MAX = 16;

export const FORMS: Record<FormId, FormDef> = {
  clone: {
    id: 'clone', name: '클론', resource: 'ammo', skills: ['shoot', 'reload', 'aimed'],
    stats: { hp: 40, armor: 2, acc: 10, dodge: 5, crit: 0.05, resist: {} },
    bump: { dmg: [1, 3], element: 'phys', ranged: false },
  },
  warrior: {
    id: 'warrior', name: '전사', resource: 'rage', skills: ['heavy', 'whirl', 'leap'],
    stats: { hp: 60, armor: 4, acc: 0, dodge: 0, crit: 0.08, resist: {} },
    bump: { dmg: [4, 7], element: 'phys', ranged: false },
  },
  mage: {
    id: 'mage', name: '마법사', resource: 'mana', skills: ['bolt', 'nova', 'blizzard'],
    stats: { hp: 32, armor: 0, acc: 5, dodge: 10, crit: 0.05, resist: { cold: 1 } },
    bump: { dmg: [1, 2], element: 'phys', ranged: false },
  },
};

// ---- skills ----

export type Aim = 'self' | 'foe' | 'cell' | 'adjacent';
export interface SkillDef {
  id: SkillId; name: string; aim: Aim; range: number; cooldown: number;
  cost?: { ammo?: number; mana?: number; rage?: number };
  /** shown on the skill bar */
  short: string;
}

export const SKILLS: Record<SkillId, SkillDef> = {
  shoot: { id: 'shoot', name: '사격', aim: 'foe', range: 6, cooldown: 0, cost: { ammo: 1 }, short: '권총 3~5' },
  reload: { id: 'reload', name: '재장전', aim: 'self', range: 0, cooldown: 0, short: '탄창 6' },
  aimed: { id: 'aimed', name: '조준 사격', aim: 'foe', range: 6, cooldown: 3, cost: { ammo: 1 }, short: '명중+30 ×1.5' },
  heavy: { id: 'heavy', name: '강타', aim: 'adjacent', range: 1, cooldown: 0, short: '×1.6' },
  whirl: { id: 'whirl', name: '휠윈드', aim: 'self', range: 0, cooldown: 0, cost: { rage: 4 }, short: '주변 전부' },
  leap: { id: 'leap', name: '도약 강타', aim: 'cell', range: 3, cooldown: 0, cost: { rage: 6 }, short: '착지 주변' },
  bolt: { id: 'bolt', name: '서리 화살', aim: 'foe', range: 6, cooldown: 0, cost: { mana: 1 }, short: '냉기 4' },
  nova: { id: 'nova', name: '서리 고리', aim: 'self', range: 0, cooldown: 0, cost: { mana: 4 }, short: '주변 냉기' },
  blizzard: { id: 'blizzard', name: '눈보라', aim: 'cell', range: 6, cooldown: 0, cost: { mana: 8 }, short: '3×3 4턴' },
};

export const PISTOL: AttackSpec = { dmg: [3, 5], element: 'phys', ranged: true, range: 6 };
export const AIMED = { acc: 30, mult: 1.5 };
export const HEAVY_MULT = 1.6;
export const LEAP_HIT: AttackSpec = { dmg: [3, 6], element: 'phys', ranged: false };
export const BOLT = { dmg: 4, chill: 1 };
export const NOVA = { dmg: 2, chill: 2 };
export const BLIZZARD = { dmg: 2, chill: 1, rounds: 4, radius: 1 };
export const SHARD = { dmg: 2, chill: 1, reach: 2 };
export const ARC_DMG = 3;
export const BURN = { turns: 3, dmg: 2 };
export const POISON_CAP = 5;
export const LEAP_RANGE = 3;
export const SIGHT = 8;
/** events one action may set off; the rest are dropped */
export const CHAIN_CAP = 40;

// ---- foes ----

export interface FoeDef {
  kind: FoeKind; name: string; stats: Stats; attack: AttackSpec; freezeAt: number; xp: number;
  role: 'rusher' | 'tank' | 'ranged' | 'caster';
}

export const FOES: Record<FoeKind, FoeDef> = {
  imp: {
    kind: 'imp', name: '임프', role: 'rusher', freezeAt: 3, xp: 3,
    stats: { hp: 10, armor: 0, acc: 0, dodge: 10, crit: 0.05, resist: { fire: 2, cold: -1 } },
    attack: { dmg: [2, 4], element: 'phys', ranged: false },
  },
  brute: {
    kind: 'brute', name: '브루트', role: 'tank', freezeAt: 4, xp: 8,
    stats: { hp: 30, armor: 4, acc: 0, dodge: 0, crit: 0.05, resist: { poison: 1 } },
    attack: { dmg: [5, 8], element: 'phys', ranged: false },
  },
  archer: {
    kind: 'archer', name: '해골 궁수', role: 'ranged', freezeAt: 3, xp: 5,
    stats: { hp: 12, armor: 1, acc: 0, dodge: 5, crit: 0.05, resist: { poison: IMMUNE, cold: 1 } },
    attack: { dmg: [3, 5], element: 'phys', ranged: true, range: 6 },
  },
  shaman: {
    kind: 'shaman', name: '주술사', role: 'caster', freezeAt: 3, xp: 6,
    stats: { hp: 14, armor: 0, acc: 0, dodge: 5, crit: 0, resist: { fire: 1, shock: -1 } },
    attack: { dmg: [4, 6], element: 'fire', ranged: true, range: 5 },
  },
};
export const SUMMON_CD = 6;

// ---- cards (the mage's frost branch) ----

export type CardType = 'signature' | 'law' | 'convert' | 'amp';
export interface CardDef { id: CardId; name: string; type: CardType; max: number; ranks: string[]; form: FormId }

export const CARDS: Record<CardId, CardDef> = {
  winter: { id: 'winter', name: '영원한 겨울', type: 'signature', max: 3, form: 'mage',
    ranks: ['눈보라 안에서 빙결 시 눈보라 +1턴', '눈보라 피해 +1', '눈보라가 시전자를 따라다님'] },
  shatter: { id: 'shatter', name: '얼음 파쇄', type: 'law', max: 3, form: 'mage',
    ranks: ['빙결된 적 처치 시 파편 4방향', '파편 8방향', '파편으로 죽은 적도 파쇄'] },
  conduction: { id: 'conduction', name: '냉기 전도', type: 'convert', max: 2, form: 'mage',
    ranks: ['빙결된 적에게 서리 화살 2배, 근처 적에게 튐', '두 번 튐'] },
  bitter: { id: 'bitter', name: '혹한', type: 'amp', max: 2, form: 'mage',
    ranks: ['빙결된 적이 받는 피해 +30%', '+60%'] },
};
export const CARD_ORDER: CardId[] = ['winter', 'shatter', 'conduction', 'bitter'];
export const CARD_TYPE_LABEL: Record<CardType, string> = { signature: '상징', law: '법칙', convert: '변환', amp: '증폭' };

/** xp needed to go from `level` to the next */
export const xpToNext = (level: number): number => 6 + 4 * (level - 1);
export const LEVEL_HP = 5;
