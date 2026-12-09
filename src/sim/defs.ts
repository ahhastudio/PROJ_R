import type { CardId, FoeKind, SkillId } from './types';

export interface SkillDef { id: SkillId; name: string; key: string; cooldown: number; range: number; aimed: boolean }

export const SKILLS: Record<SkillId, SkillDef> = {
  bolt: { id: 'bolt', name: '서리 화살', key: '1', cooldown: 0, range: 6, aimed: true },
  nova: { id: 'nova', name: '서리 고리', key: '2', cooldown: 4, range: 0, aimed: false },
  blizzard: { id: 'blizzard', name: '눈보라', key: '3', cooldown: 7, range: 6, aimed: true },
};
export const SKILL_ORDER: SkillId[] = ['bolt', 'nova', 'blizzard'];

export const BOLT = { dmg: 4, chill: 1 };
export const NOVA = { dmg: 2, chill: 2 };
export const BLIZZARD = { dmg: 2, chill: 1, rounds: 4, radius: 1 };
export const SHARD = { dmg: 2, chill: 1, reach: 2 };
export const LEAP_RANGE = 3;
export const PLAYER = { hp: 40, melee: 2, sight: 8 };
/** events one player action may set off; the rest are dropped */
export const CHAIN_CAP = 40;

export interface FoeDef { kind: FoeKind; name: string; hp: number; melee: number; freezeAt: number; xp: number }
export const FOES: Record<FoeKind, FoeDef> = {
  imp: { kind: 'imp', name: '임프', hp: 10, melee: 3, freezeAt: 3, xp: 3 },
  brute: { kind: 'brute', name: '브루트', hp: 28, melee: 7, freezeAt: 4, xp: 8 },
};

export type CardType = 'signature' | 'law' | 'convert' | 'amp';
export interface CardDef { id: CardId; name: string; type: CardType; max: number; ranks: string[] }

export const CARDS: Record<CardId, CardDef> = {
  winter: {
    id: 'winter', name: '영원한 겨울', type: 'signature', max: 3,
    ranks: ['눈보라 안에서 빙결 시 눈보라 +1턴', '눈보라 피해 +1', '눈보라가 시전자를 따라다님'],
  },
  shatter: {
    id: 'shatter', name: '얼음 파쇄', type: 'law', max: 3,
    ranks: ['빙결된 적 처치 시 파편 4방향', '파편 8방향', '파편으로 죽은 적도 파쇄'],
  },
  conduction: {
    id: 'conduction', name: '냉기 전도', type: 'convert', max: 2,
    ranks: ['빙결된 적에게 서리 화살 2배, 근처 적에게 튐', '두 번 튐'],
  },
  bitter: {
    id: 'bitter', name: '혹한', type: 'amp', max: 2,
    ranks: ['빙결된 적이 받는 피해 +30%', '+60%'],
  },
};
export const CARD_ORDER: CardId[] = ['winter', 'shatter', 'conduction', 'bitter'];
export const CARD_TYPE_LABEL: Record<CardType, string> = { signature: '상징', law: '법칙', convert: '변환', amp: '증폭' };

/** xp needed to go from `level` to the next */
export const xpToNext = (level: number): number => 6 + 4 * (level - 1);
