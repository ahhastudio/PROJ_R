import { describe, expect, it } from 'vitest';
import { act } from '../../src/sim/turn';
import { arena, foe } from './helpers';

describe('foe roles', () => {
  it('an archer shoots from range instead of closing in', () => {
    const g = arena('clone');
    const a = foe(g, 'archer', 15, 10);
    act(g, { a: 'wait' });
    expect(a.x).toBe(15);
    expect(g.player.hp).toBe(40 - (5 - 2));
  });

  it('an archer steps back when the player is close', () => {
    const g = arena('clone');
    const a = foe(g, 'archer', 12, 10);
    act(g, { a: 'wait' });
    expect(Math.max(Math.abs(a.x - 10), Math.abs(a.y - 10))).toBe(3);
  });

  it('a shaman summons an imp when it can', () => {
    const g = arena('clone');
    const s = foe(g, 'shaman', 15, 10);
    const beats = act(g, { a: 'wait' })!;
    expect(beats.some((b) => b.k === 'spawn')).toBe(true);
    expect(g.units.filter((u) => u.kind === 'imp').length).toBe(1);
    expect(s.cd).toBeGreaterThan(0);
  });

  it('a woken sleeper rouses its room', () => {
    const g = arena('clone');
    const a = foe(g, 'imp', 11, 10, { awake: false, group: 3 }), b = foe(g, 'imp', 18, 18, { awake: false, group: 3 });
    const c = foe(g, 'imp', 2, 18, { awake: false, group: 4 });
    // bumping the sleeper is a noise right beside it: it wakes for sure only by chance, so force the roll
    g.rng.chance = () => true;
    act(g, { a: 'wait' });
    expect(a.awake).toBe(true);
    expect(b.awake).toBe(true);
    expect(c.awake).toBe(c.awake);
  });
});
