import type { Element, Resists } from './types';

export const IMMUNE = 9;
const MULT: Record<number, number> = { [-1]: 1.5, 0: 1, 1: 0.5, 2: 1 / 3, 3: 0.2 };

/** How much of an element's damage (and status) gets through a resist level. */
export function resistMult(r: Resists, el: Element): number {
  const lv = r[el] ?? 0;
  if (lv >= IMMUNE) return 0;
  return MULT[Math.max(-1, Math.min(3, lv))]!;
}

export const ELEMENT_NAME: Record<Element, string> = { phys: '물리', fire: '화염', cold: '냉기', shock: '번개', poison: '독' };
export const ELEMENTS: Element[] = ['phys', 'fire', 'cold', 'shock', 'poison'];

/** "●●○" style pips for a resist level; "약점" or "면역" at the ends */
export function resistPips(lv: number): string {
  if (lv >= IMMUNE) return '면역';
  if (lv < 0) return '약점';
  return '●'.repeat(lv) + '○'.repeat(3 - lv);
}
