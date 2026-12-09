import { describe, expect, it } from 'vitest';
import { newGame } from '../../src/sim/game';
import { act } from '../../src/sim/turn';
import { arena, bag, foe } from './helpers';

describe('bare clone', () => {
  it('shoots a round from a 6-round magazine and reloads for a turn', () => {
    const g = arena('clone');
    const t = foe(g, 'brute', 13, 10, bag);
    act(g, { a: 'cast', skill: 'shoot', at: { x: 13, y: 10 } });
    expect(t.hp).toBe(999 - (5 - 4));
    expect(g.ammo).toBe(5);
    expect(act(g, { a: 'cast', skill: 'reload', at: g.player })).not.toBeNull();
    expect(g.ammo).toBe(6);
    expect(act(g, { a: 'cast', skill: 'reload', at: g.player })).toBeNull();
  });

  it('cannot shoot with an empty magazine', () => {
    const g = arena('clone');
    foe(g, 'brute', 13, 10, bag);
    g.ammo = 0;
    expect(act(g, { a: 'cast', skill: 'shoot', at: { x: 13, y: 10 } })).toBeNull();
  });

  it('an aimed shot hits harder, ignores cover and goes on cooldown', () => {
    const g = arena('clone');
    const t = foe(g, 'imp', 13, 10, bag);
    act(g, { a: 'cast', skill: 'aimed', at: { x: 13, y: 10 } });
    expect(t.hp).toBe(999 - Math.round(5 * 1.5));
    expect(act(g, { a: 'cast', skill: 'aimed', at: { x: 13, y: 10 } })).toBeNull();
  });

  it('a gunshot wakes sleepers in earshot', () => {
    const g = arena('clone');
    const t = foe(g, 'brute', 13, 10, bag);
    const sleeper = foe(g, 'imp', 16, 16, { awake: false });
    act(g, { a: 'cast', skill: 'shoot', at: { x: 13, y: 10 } });
    expect(sleeper.awake).toBe(true);
    void t;
  });
});

describe('warrior', () => {
  it('builds rage by hitting and being hit, spends it on whirlwind', () => {
    const g = arena('warrior');
    const a = foe(g, 'imp', 11, 10, { ...bag, awake: true }), b = foe(g, 'brute', 9, 10, bag);
    // sleepers stay asleep
    g.rng.chance = () => false;
    act(g, { a: 'step', dx: 1, dy: 0 });
    // +1 for the blow, +2 for the imp's blow back
    expect(g.rage).toBe(3);
    g.rage = 4;
    act(g, { a: 'cast', skill: 'whirl', at: g.player });
    expect(a.hp).toBeLessThan(999 - 7);
    expect(b.hp).toBe(999 - (7 - 4));
  });

  it('whirlwind needs 4 rage', () => {
    const g = arena('warrior');
    expect(act(g, { a: 'cast', skill: 'whirl', at: g.player })).toBeNull();
  });

  it('heavy blow hits ×1.6', () => {
    const g = arena('warrior');
    const t = foe(g, 'imp', 11, 10, bag);
    act(g, { a: 'cast', skill: 'heavy', at: { x: 11, y: 10 } });
    expect(t.hp).toBe(999 - Math.round(7 * 1.6));
  });

  it('leap slam lands and hits everything around the landing', () => {
    const g = arena('warrior');
    g.rage = 6;
    const a = foe(g, 'imp', 14, 10, bag), b = foe(g, 'imp', 13, 11, bag);
    g.rng.chance = () => false;
    act(g, { a: 'cast', skill: 'leap', at: { x: 13, y: 10 } });
    expect(g.player.x).toBe(13);
    expect(a.hp).toBe(999 - 6);
    expect(b.hp).toBe(999 - 6);
    // 6 spent, 1 back per slam landed, 1 lost at round end with no foe awake
    expect(g.rage).toBe(1);
  });
});

describe('soul stones', () => {
  it('stepping on a stone takes its class and keeps the share of HP', () => {
    const g = arena('clone');
    g.souls.push({ x: 11, y: 10, form: 'warrior' });
    g.player.hp = 20;
    const beats = act(g, { a: 'step', dx: 1, dy: 0 })!;
    expect(beats.some((b) => b.k === 'soul')).toBe(true);
    expect(g.form).toBe('warrior');
    expect(g.player.maxHp).toBe(60);
    expect(g.player.hp).toBe(30);
    expect(g.player.armor).toBe(4);
    expect(g.souls.length).toBe(0);
  });

  it('the mage form carries cold resistance', () => {
    const g = newGame({ seed: 2, form: 'mage' });
    expect(g.player.resist.cold).toBe(1);
  });
});
