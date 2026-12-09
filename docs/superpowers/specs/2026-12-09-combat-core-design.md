# Combat core: stats, hit chance, elements, cover, stealth, souls (design)

Date: 2026-12-09. Builds on `2026-12-09-poc-frost-chain-design.md`. The user asked to reuse the old project where it
helps and to build the rest new.

## Intent

The game is a DCSS-like turn-based dungeon roguelike with Jupiter Hell's mood and tempo. Tactics come from simple
enemy roles plus terrain (cover, line of sight, corners) and element matchups, not from scripted stages. The bare
clone and each soul class must play clearly differently from the first turn.

## Reused from the old project (read, then rewritten for this codebase)

- Cover: `behindCover`. A ranged target is covered when a wall or cover object sits beside it on the shooter's side.
  Point-blank shots ignore cover.
- Statuses: burn and poison as damage over time, shock arcing to a neighbour on the next hit.
- Stealth: sleepers that see the player may wake, by distance (beside 50%, 2 cells 35%, farther 25%), and a woken
  foe rouses its group. Noise: loud sounds wake everyone in reach, quiet ones wake with a chance by distance.
- Bare clone pistol: 6-round magazine, and a reload costs a turn.
- New (not in the old code): elemental resistance levels.

## Stats

Only combat-facing values: HP, armour (flat reduction of physical damage only), accuracy, dodge, crit chance.
Damage and range live on weapons and skills.

- Hit% = 75 + accuracy − dodge − cover (40) − 3 per cell past 4, clamped to 5–95. Spells always hit. Melee
  ignores cover.
- Physical damage = roll(min..max) × crit (1.5) − armour, minimum 1.
- Element damage = roll × crit × resist multiplier. Armour does not apply.
- Elements: phys, fire, cold, shock, poison (holy and dark come later).
- Resist levels: −1 → 150%, 0 → 100%, 1 → 50%, 2 → 33%, 3 → 20%, immune → 0%. Status stacks from an element scale
  the same way, so chill builds slower on cold-resistant foes.
- Statuses: fire → burn (3 turns, 2 per turn); cold → chill → freeze (existing rule); shock → shocked (the next hit
  arcs 3 shock to one adjacent foe); poison → stacks up to 5, 1 damage per stack per turn, ignores armour, drops 1
  stack per turn.

## Forms (the clone and souls)

The player starts as the **bare clone**. Soul stones lie on the floor (one per soul class, away from the start).
Stepping on one absorbs it: the body takes that class (stats, resource, skills). One soul slot for now; a new stone
replaces the old soul. Hybrids come later.

| form | HP | armour | acc | dodge | resource | skills (1–3) | identity |
|---|---|---|---|---|---|---|---|
| Bare clone | 40 | 2 | +10 | 5 | magazine 6 | shoot (range 6, phys 3–5, 1 round), reload (refill, a turn), aimed shot (cd 3, +30 acc, ×1.5, ignores cover) | keep range, use cover, time the reload |
| Warrior | 60 | 4 | 0 | 0 | rage 0–10 (+2 when hit, +1 per hit landed, −1 per turn with no foe in sight) | heavy blow (adjacent, ×1.6), whirlwind (all adjacent, 4 rage), leap slam (to a cell ≤3, hits around the landing, 6 rage) | dive in and get hit |
| Mage | 32 | 0 | +5 | 10 | mana 16 (+1 per turn) | frost bolt (1 mana), frost nova (4), blizzard (8) | control and chains; frost cards stay mage cards |

A bump into a foe is a basic melee attack for every form (clone and mage are weak at it). Level-ups offer the
form's cards. Forms without cards yet get +5 max HP instead.

## Foes (roles, each with an element profile)

| foe | role | HP | armour | dodge | attack | resists | behaviour |
|---|---|---|---|---|---|---|---|
| Imp | rusher | 10 | 0 | 10 | melee phys 2–4 | fire 2, cold −1 | runs in |
| Brute | tank | 30 | 4 | 0 | melee phys 5–8 | poison 1 | walks in, armour shrugs off weak physical hits |
| Skeleton archer | ranged | 12 | 1 | 5 | bow phys 3–5, range 6 | poison immune, cold 1 | keeps 3–5 cells away, shoots on sight |
| Shaman | caster | 14 | 0 | 5 | fire bolt 4–6 (range 5), summons an imp (cd 6) | fire 1, shock −1 | stays back and casts |

## Terrain

Cover objects (crates, barrels, rubble) are placed in rooms. They block movement but not sight, and give cover.
Walls give cover too.

## Presentation

Misses show as `빗나감`. When aiming, the hit chance shows next to the target. Resources show in the HUD. A status
window (C) lists stats and resistances. The old project's minimap, log and status window follow in the next step.

## Left to the builder

Placement density, foe group sizes, effect choices for the new attacks, exact AI tie-breaks.
