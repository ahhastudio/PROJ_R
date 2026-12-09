import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/core/rng';
import { distanceMap, isFloor, makeFloor, center } from '../../src/sim/floor';
import { newGame } from '../../src/sim/game';
import { act } from '../../src/sim/turn';
import { arena, foe } from './helpers';

describe('floor', () => {
  it('connects every room, with cover never cutting a path', () => {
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

  it('places cover somewhere', () => {
    const f = makeFloor(new Rng(3));
    expect(Array.from(f.cells).filter((c) => c === 2).length).toBeGreaterThan(0);
  });

  it('is the same for the same seed', () => {
    const a = newGame({ seed: 5 }), b = newGame({ seed: 5 });
    expect(Array.from(a.floor.cells)).toEqual(Array.from(b.floor.cells));
    expect(a.units.map((u) => [u.kind, u.x, u.y])).toEqual(b.units.map((u) => [u.kind, u.x, u.y]));
  });

  it('starts as the bare clone with two soul stones on the floor', () => {
    const g = newGame({ seed: 5 });
    expect(g.form).toBe('clone');
    expect(g.player.maxHp).toBe(40);
    expect(g.souls.map((s) => s.form).sort()).toEqual(['mage', 'warrior']);
  });
});

describe('moving and melee', () => {
  it('steps onto floor and refuses walls and cover', () => {
    const g = arena();
    expect(act(g, { a: 'step', dx: 1, dy: 0 })).not.toBeNull();
    expect(g.player.x).toBe(11);
    g.floor.cells[10 * 20 + 12] = 2;
    expect(act(g, { a: 'step', dx: 1, dy: 0 })).toBeNull();
    g.player.x = 1; g.player.y = 1;
    expect(act(g, { a: 'step', dx: -1, dy: 0 })).toBeNull();
    expect(g.round).toBe(1);
  });

  it('bumping a foe strikes it with the form’s bump', () => {
    const g = arena('clone');
    const f = foe(g, 'imp', 11, 10);
    act(g, { a: 'step', dx: 1, dy: 0 });
    expect(f.hp).toBe(10 - 3);
    expect(g.player.x).toBe(10);
  });

  it('awake foes close in and strike through armour', () => {
    const g = arena('clone');
    const f = foe(g, 'imp', 13, 10);
    act(g, { a: 'wait' });
    expect(f.x).toBe(12);
    act(g, { a: 'wait' });
    act(g, { a: 'wait' });
    expect(g.player.hp).toBe(40 - (4 - 2));
  });
});

describe('levels', () => {
  it('kills give xp, a level offers the form’s cards, a pick ranks one up', () => {
    const g = arena('mage');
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

  it('a form without cards gains max HP on a level instead', () => {
    const g = arena('clone');
    g.xp = 5;
    foe(g, 'imp', 11, 10, { hp: 1 });
    foe(g, 'imp', 2, 2, { awake: false });
    act(g, { a: 'step', dx: 1, dy: 0 });
    expect(g.offer).toBeNull();
    expect(g.player.maxHp).toBe(45);
  });

  it('a floor is cleared when no foe is left', () => {
    const g = arena();
    foe(g, 'imp', 11, 10, { hp: 1 });
    act(g, { a: 'step', dx: 1, dy: 0 });
    expect(g.over).toBe('cleared');
  });
});
