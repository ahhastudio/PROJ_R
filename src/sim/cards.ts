import { CARD_ORDER, CARDS } from './defs';
import type { CardId, Game } from './types';

/** Up to three cards that can still rank up, in a seeded order. */
export function makeOffer(g: Game): CardId[] {
  const open = CARD_ORDER.filter((c) => CARDS[c].form === g.form && g.cards[c] < CARDS[c].max);
  return g.rng.shuffle([...open]).slice(0, 3);
}

export function pickCard(g: Game, card: CardId): boolean {
  if (!g.offer || !g.offer.includes(card)) return false;
  g.cards[card] = Math.min(CARDS[card].max, g.cards[card] + 1);
  g.offer = null;
  g.log.push(`${CARDS[card].name} ${g.cards[card]}`);
  return true;
}
