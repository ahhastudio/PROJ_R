import { describe, expect, it } from 'vitest';
import { behindCover, hitChance } from '../../src/sim/combat';
import { mitigate } from '../../src/sim/chain';
import { resistMult } from '../../src/sim/elements';
import { act } from '../../src/sim/turn';
import { arena, bag, foe } from './helpers';

describe('hit chance and cover', () => {
  it('starts at 75, adds accuracy, takes dodge', () => {
    const g = arena('clone');
    const imp = foe(g, 'imp', 13, 10, bag);
    // clone acc 10, imp dodge 10, 3 cells
    expect(hitChance(g, g.player, imp, true)).toBe(75);
  });

  it('cover beside the target on the shooter’s side cuts 40', () => {
    const g = arena('clone');
    const t = foe(g, 'brute', 14, 10, bag);
    g.floor.cells[10 * 20 + 13] = 2;
    expect(behindCover(g, g.player, t)).toBe(true);
    expect(hitChance(g, g.player, t, true)).toBe(85 - 40);
    // melee ignores cover, and from the far side the cover does nothing
    expect(hitChance(g, g.player, t, false)).toBe(85);
    expect(behindCover(g, { x: 17, y: 10 }, t)).toBe(false);
  });

  it('point-blank shots ignore cover', () => {
    const g = arena('clone');
    const t = foe(g, 'brute', 11, 10, bag);
    g.floor.cells[11 * 20 + 11] = 2;
    expect(behindCover(g, g.player, t)).toBe(false);
  });

  it('long shots lose 3 per cell past 4, never under 5 or over 95', () => {
    const g = arena('clone');
    const t = foe(g, 'brute', 16, 10, bag);
    expect(hitChance(g, g.player, t, true)).toBe(85 - 6);
    g.player.acc = 200;
    expect(hitChance(g, g.player, t, true)).toBe(95);
    g.player.acc = -200;
    expect(hitChance(g, g.player, t, true)).toBe(5);
  });

  it('misses do no harm', () => {
    const g = arena('clone');
    g.luck = { roll: 'max', noCrit: true };
    g.player.acc = -200;
    const t = foe(g, 'brute', 13, 10, bag);
    const beats = act(g, { a: 'cast', skill: 'shoot', at: { x: 13, y: 10 } })!;
    expect(beats.some((b) => b.k === 'miss')).toBe(true);
    expect(t.hp).toBe(999);
  });
});

describe('armour and resistance', () => {
  it('armour takes a flat bite of physical damage, never below 1', () => {
    const g = arena();
    const b = foe(g, 'brute', 12, 10);
    expect(mitigate(b, 6, 'phys')).toBe(2);
    expect(mitigate(b, 2, 'phys')).toBe(1);
    // armour does not stop elements
    expect(mitigate(b, 6, 'fire')).toBe(6);
  });

  it('resist levels scale element damage', () => {
    expect(resistMult({}, 'fire')).toBe(1);
    expect(resistMult({ fire: -1 }, 'fire')).toBe(1.5);
    expect(resistMult({ fire: 1 }, 'fire')).toBe(0.5);
    expect(resistMult({ fire: 3 }, 'fire')).toBe(0.2);
    expect(resistMult({ fire: 9 }, 'fire')).toBe(0);
  });
});

describe('statuses', () => {
  it('a shaman’s fire bolt burns: 2 a round for 3 rounds', () => {
    const g = arena('clone');
    foe(g, 'shaman', 14, 10, { cd: 99 });
    act(g, { a: 'wait' });
    // fire 6 on hit, then the burn bites at round end
    expect(g.player.burn).toBe(2);
    expect(g.player.hp).toBe(40 - 6 - 2);
  });

  it('poison stacks bite and wear off one a round', () => {
    const g = arena('clone');
    g.player.poison = 3;
    act(g, { a: 'wait' });
    expect(g.player.hp).toBe(40 - 3);
    expect(g.player.poison).toBe(2);
  });

  it('a shocked foe passes the next hit to a neighbour', () => {
    const g = arena('clone');
    const a = foe(g, 'brute', 13, 10, { ...bag, shocked: true }), b = foe(g, 'brute', 14, 10, bag);
    const beats = act(g, { a: 'cast', skill: 'shoot', at: { x: 13, y: 10 } })!;
    expect(beats.some((x) => x.k === 'arc')).toBe(true);
    expect(a.shocked).toBe(false);
    expect(b.hp).toBe(999 - 3);
  });
});
