import { describe, expect, it } from 'vitest';
import { act } from '../../src/sim/turn';
import { arena, bag, foe } from './helpers';

describe('mage frost skills', () => {
  it('a bolt hits the first foe on its line, chills it and costs mana', () => {
    const g = arena('mage');
    const near = foe(g, 'brute', 12, 10, bag), far = foe(g, 'imp', 14, 10, bag);
    act(g, { a: 'cast', skill: 'bolt', at: { x: 14, y: 10 } });
    expect(near.hp).toBe(999 - 4);
    expect(near.chill).toBe(1);
    expect(far.hp).toBe(999);
    expect(g.mana).toBe(16 - 1 + 1);
  });

  it('cold resistance halves damage and chill; a cold weakness raises both', () => {
    const g = arena('mage');
    const archer = foe(g, 'archer', 12, 10, bag), imp = foe(g, 'imp', 10, 12, bag);
    act(g, { a: 'cast', skill: 'bolt', at: { x: 12, y: 10 } });
    act(g, { a: 'cast', skill: 'bolt', at: { x: 10, y: 12 } });
    expect(archer.hp).toBe(999 - 2);
    expect(archer.chill).toBeCloseTo(0.5);
    expect(imp.hp).toBe(999 - 6);
    expect(imp.chill).toBeCloseTo(1.5);
  });

  it('three chill freezes; a frozen foe skips its turn and thaws', () => {
    const g = arena('mage');
    const f = foe(g, 'brute', 12, 10, { ...bag, awake: true, freezeAt: 3, chill: 2 });
    const beats = act(g, { a: 'cast', skill: 'bolt', at: { x: 12, y: 10 } })!;
    expect(beats.some((b) => b.k === 'freeze')).toBe(true);
    expect(beats.some((b) => b.k === 'thaw')).toBe(true);
    expect(f.x).toBe(12);
    expect(f.frozen).toBe(false);
  });

  it('nova chills every adjacent foe; without mana it is refused', () => {
    const g = arena('mage');
    const a = foe(g, 'brute', 11, 11, bag), b = foe(g, 'brute', 9, 10, bag), far = foe(g, 'brute', 13, 10, bag);
    act(g, { a: 'cast', skill: 'nova', at: g.player });
    expect(a.chill).toBe(2);
    expect(b.chill).toBe(2);
    expect(far.chill).toBe(0);
    g.mana = 3;
    expect(act(g, { a: 'cast', skill: 'nova', at: g.player })).toBeNull();
  });

  it('a blizzard ticks for four rounds', () => {
    const g = arena('mage');
    const f = foe(g, 'brute', 14, 10, bag);
    act(g, { a: 'cast', skill: 'blizzard', at: { x: 14, y: 10 } });
    for (let i = 0; i < 5; i++) act(g, { a: 'wait' });
    expect(f.hp).toBe(999 - 4 * 2);
    expect(g.blizzards.length).toBe(0);
  });

  it('refuses a cell out of range', () => {
    const g = arena('mage');
    expect(act(g, { a: 'cast', skill: 'blizzard', at: { x: 17, y: 10 } })).toBeNull();
  });

  it('other forms cannot cast frost', () => {
    const g = arena('clone');
    expect(act(g, { a: 'cast', skill: 'nova', at: g.player })).toBeNull();
  });
});

describe('frost cards', () => {
  it('bitter cold amplifies hits on frozen foes', () => {
    const g = arena('mage', { bitter: 1 });
    const f = foe(g, 'brute', 12, 10, { ...bag, frozen: true });
    act(g, { a: 'cast', skill: 'bolt', at: { x: 12, y: 10 } });
    expect(f.hp).toBe(999 - Math.round(4 * 1.3));
  });

  it('shatter: a frozen foe killed throws shards that chill neighbours', () => {
    const g = arena('mage', { shatter: 1 });
    foe(g, 'brute', 12, 10, { frozen: true, hp: 1 });
    const n = foe(g, 'brute', 13, 10, bag);
    const beats = act(g, { a: 'cast', skill: 'bolt', at: { x: 12, y: 10 } })!;
    expect(beats.filter((b) => b.k === 'shard').length).toBe(4);
    expect(n.hp).toBe(999 - 2);
    expect(n.chill).toBe(1);
  });

  it('shatter rank 3 keeps going through foes the shards kill', () => {
    const g = arena('mage', { shatter: 3 });
    foe(g, 'brute', 12, 10, { frozen: true, hp: 1 });
    foe(g, 'brute', 13, 10, { hp: 1 });
    const third = foe(g, 'brute', 14, 10, bag);
    const beats = act(g, { a: 'cast', skill: 'bolt', at: { x: 12, y: 10 } })!;
    expect(beats.filter((b) => b.k === 'die' && b.shatter).length).toBe(2);
    expect(third.hp).toBeLessThan(999);
    const depths = beats.filter((b) => b.phase === 0).map((b) => b.depth);
    expect(Math.max(...depths)).toBeGreaterThanOrEqual(3);
  });

  it('conduction doubles a bolt on a frozen foe and leaps on', () => {
    const g = arena('mage', { conduction: 1 });
    const a = foe(g, 'brute', 12, 10, { ...bag, frozen: true });
    const b = foe(g, 'brute', 14, 11, bag);
    act(g, { a: 'cast', skill: 'bolt', at: { x: 12, y: 10 } });
    expect(a.hp).toBe(999 - 8);
    expect(b.hp).toBe(999 - 4);
  });

  it('eternal winter adds a round when a foe freezes inside the blizzard', () => {
    const g = arena('mage', { winter: 1 });
    foe(g, 'brute', 14, 10, { ...bag, freezeAt: 3, chill: 2 });
    act(g, { a: 'cast', skill: 'blizzard', at: { x: 14, y: 10 } });
    expect(g.blizzards[0]!.rounds).toBe(4);
  });

  it('a chain stops at the cap', () => {
    const g = arena('mage', { shatter: 3 });
    for (let x = 1; x < 19; x++) for (let y = 1; y < 19; y++) {
      if (Math.abs(x - 10) <= 1 && Math.abs(y - 10) <= 1) continue;
      foe(g, 'imp', x, y, { frozen: true, hp: 1, awake: false });
    }
    for (const [x, y] of [[11, 10], [9, 10], [10, 11], [10, 9]] as const) foe(g, 'imp', x, y, { frozen: true, hp: 1, awake: false });
    const beats = act(g, { a: 'cast', skill: 'nova', at: g.player })!;
    expect(beats.filter((b) => b.phase === 0 && b.k === 'die').length).toBeLessThan(40);
  });
});
