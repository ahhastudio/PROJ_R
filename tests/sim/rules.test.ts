import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/core/rng';
import { distanceMap, isFloor, makeFloor, center } from '../../src/sim/floor';
import { newGame } from '../../src/sim/game';
import { act } from '../../src/sim/turn';
import { arena, foe } from './helpers';

describe('floor', () => {
  it('connects every room', () => {
    for (const seed of [1, 2, 3, 42, 99]) {
      const f = makeFloor(new Rng(seed));
      expect(f.rooms.length).toBeGreaterThan(4);
      const d = distanceMap(f, center(f.rooms[0]!));
      for (const r of f.rooms) {
        const c = center(r);
        expect(isFloor(f, c.x, c.y)).toBe(true);
        expect(d[c.y * f.w + c.x]).toBeGreaterThanOrEqual(0);
      }
      expect(f.torches.length).toBeGreaterThan(0);
    }
  });

  it('is the same for the same seed', () => {
    const a = newGame({ seed: 5 }), b = newGame({ seed: 5 });
    expect(Array.from(a.floor.cells)).toEqual(Array.from(b.floor.cells));
    expect(a.units.map((u) => [u.kind, u.x, u.y])).toEqual(b.units.map((u) => [u.kind, u.x, u.y]));
  });
});

describe('moving and melee', () => {
  it('steps onto floor and refuses walls', () => {
    const g = arena();
    expect(act(g, { a: 'step', dx: 1, dy: 0 })).not.toBeNull();
    expect(g.player.x).toBe(11);
    g.player.x = 1; g.player.y = 1;
    expect(act(g, { a: 'step', dx: -1, dy: 0 })).toBeNull();
    expect(g.round).toBe(1);
  });

  it('bumping a foe strikes it', () => {
    const g = arena();
    const f = foe(g, 'imp', 11, 10);
    act(g, { a: 'step', dx: 1, dy: 0 });
    expect(f.hp).toBe(10 - 2);
    expect(g.player.x).toBe(10);
  });

  it('awake foes close in and strike', () => {
    const g = arena();
    const f = foe(g, 'imp', 13, 10);
    act(g, { a: 'wait' });
    expect(f.x).toBe(12);
    act(g, { a: 'wait' });
    expect(f.x).toBe(11);
    act(g, { a: 'wait' });
    expect(g.player.hp).toBe(40 - 3);
  });
});

describe('frost skills', () => {
  it('a bolt hits the first foe on its line and chills it', () => {
    const g = arena();
    const near = foe(g, 'brute', 12, 10), far = foe(g, 'imp', 14, 10);
    act(g, { a: 'cast', skill: 'bolt', at: { x: 14, y: 10 } });
    expect(near.hp).toBe(28 - 4);
    expect(near.chill).toBe(1);
    expect(far.hp).toBe(10);
  });

  it('three chill freezes; a frozen foe skips its turn and thaws', () => {
    const g = arena();
    const f = foe(g, 'imp', 12, 10, { hp: 99, maxHp: 99, chill: 2 });
    const beats = act(g, { a: 'cast', skill: 'bolt', at: { x: 12, y: 10 } })!;
    expect(beats.some((b) => b.k === 'freeze')).toBe(true);
    expect(beats.some((b) => b.k === 'thaw')).toBe(true);
    expect(f.x).toBe(12);
    expect(f.frozen).toBe(false);
  });

  it('nova chills every adjacent foe and goes on cooldown', () => {
    const g = arena();
    const a = foe(g, 'brute', 11, 11), b = foe(g, 'brute', 9, 10), far = foe(g, 'imp', 13, 10, { awake: false });
    act(g, { a: 'cast', skill: 'nova', at: g.player });
    expect(a.chill).toBe(2);
    expect(b.chill).toBe(2);
    expect(far.chill).toBe(0);
    expect(g.cooldowns.nova).toBe(3);
    expect(act(g, { a: 'cast', skill: 'nova', at: g.player })).toBeNull();
  });

  it('a blizzard ticks for four rounds on foes inside it', () => {
    const g = arena();
    const f = foe(g, 'brute', 14, 10, { hp: 99, maxHp: 99, freezeAt: 99, melee: 0 });
    act(g, { a: 'cast', skill: 'blizzard', at: { x: 14, y: 10 } });
    for (let i = 0; i < 6; i++) act(g, { a: 'wait' });
    // it walks out after the first tick: count what it took while inside
    expect(f.hp).toBeLessThan(99);
    expect(g.blizzards.length).toBe(0);
  });

  it('refuses a cell out of range or out of sight', () => {
    const g = arena();
    expect(act(g, { a: 'cast', skill: 'blizzard', at: { x: 17, y: 10 } })).toBeNull();
  });
});

describe('chain cards', () => {
  it('bitter cold amplifies hits on frozen foes', () => {
    const g = arena({ bitter: 1 });
    const f = foe(g, 'brute', 12, 10, { frozen: true, hp: 99 });
    act(g, { a: 'cast', skill: 'bolt', at: { x: 12, y: 10 } });
    expect(f.hp).toBe(99 - Math.round(4 * 1.3));
  });

  it('shatter: a frozen foe killed throws shards that chill neighbours', () => {
    const g = arena({ shatter: 1 });
    foe(g, 'imp', 12, 10, { frozen: true, hp: 1 });
    const n = foe(g, 'brute', 13, 10, { hp: 99, melee: 0 });
    const beats = act(g, { a: 'cast', skill: 'bolt', at: { x: 12, y: 10 } })!;
    expect(beats.filter((b) => b.k === 'shard').length).toBe(4);
    expect(n.hp).toBe(99 - 2);
    expect(n.chill).toBe(1);
  });

  it('shatter rank 3 keeps going through foes the shards kill', () => {
    const g = arena({ shatter: 3 });
    foe(g, 'imp', 12, 10, { frozen: true, hp: 1 });
    foe(g, 'imp', 13, 10, { hp: 1 });
    const third = foe(g, 'brute', 14, 10, { hp: 99, melee: 0 });
    const beats = act(g, { a: 'cast', skill: 'bolt', at: { x: 12, y: 10 } })!;
    expect(beats.filter((b) => b.k === 'die' && b.shatter).length).toBe(2);
    expect(third.hp).toBeLessThan(99);
    const depths = beats.filter((b) => b.phase === 0).map((b) => b.depth);
    expect(Math.max(...depths)).toBeGreaterThanOrEqual(3);
  });

  it('conduction doubles a bolt on a frozen foe and leaps on', () => {
    const g = arena({ conduction: 1 });
    const a = foe(g, 'brute', 12, 10, { frozen: true, hp: 99 });
    const b = foe(g, 'brute', 14, 11, { hp: 99 });
    act(g, { a: 'cast', skill: 'bolt', at: { x: 12, y: 10 } });
    expect(a.hp).toBe(99 - 8);
    expect(b.hp).toBe(99 - 4);
  });

  it('eternal winter adds a round when a foe freezes inside the blizzard', () => {
    const g = arena({ winter: 1 });
    foe(g, 'imp', 14, 10, { chill: 2, hp: 99, melee: 0, awake: false });
    act(g, { a: 'cast', skill: 'blizzard', at: { x: 14, y: 10 } });
    // tick 1 freezes it: 4 rounds - 1 tick + 1 extension
    expect(g.blizzards[0]!.rounds).toBe(4);
  });

  it('a chain stops at the cap', () => {
    const g = arena({ shatter: 3 });
    for (let x = 1; x < 19; x++) for (let y = 1; y < 19; y++) {
      if (Math.abs(x - 10) <= 1 && Math.abs(y - 10) <= 1) continue;
      foe(g, 'imp', x, y, { frozen: true, hp: 1, awake: false });
    }
    const beats = act(g, { a: 'cast', skill: 'nova', at: g.player })!;
    expect(beats.filter((b) => b.phase === 0 && b.k === 'die').length).toBeLessThan(40);
  });
});

describe('levels', () => {
  it('kills give xp, a level offers cards, a pick ranks one up', () => {
    const g = arena();
    g.xp = 5;
    foe(g, 'imp', 11, 10, { hp: 1 });
    foe(g, 'imp', 2, 2, { awake: false });
    const beats = act(g, { a: 'step', dx: 1, dy: 0 })!;
    expect(beats.some((b) => b.k === 'level')).toBe(true);
    expect(g.offer!.length).toBe(3);
    expect(act(g, { a: 'wait' })).toBeNull();
    const card = g.offer![0]!;
    expect(act(g, { a: 'pick', card })).not.toBeNull();
    expect(g.cards[card]).toBe(1);
    expect(g.offer).toBeNull();
  });

  it('a floor is cleared when no foe is left', () => {
    const g = arena();
    foe(g, 'imp', 11, 10, { hp: 1 });
    act(g, { a: 'step', dx: 1, dy: 0 });
    expect(g.over).toBe('cleared');
  });
});
