# PoC: turn-based frost chains (design)

Date: 2026-12-09. Status: approach approved in chat ("일단 그렇게 구현해봐").

## Intent

PROJ_R restarts in a fresh folder. The game: a Jupiter Hell–mood turn-based dungeon roguelike. Active skills on
keys 1–4 seed card chains. Later: an SF clone body plus fantasy souls, so a body takes class skills from the souls
put in it. The PoC answers one question: **does pressing a skill and watching a chain go off feel good?**

## Goals

- One dungeon floor, played by hand, turn by turn.
- Mage, frost branch: 3 active skills (key 4 left empty for a second soul later) and 4 chain cards with ranks.
- Pixel VFX from pixelfx (MIT) drawn live onto billboards in the 3D scene. Their light channel flashes real lights.
- Jupiter Hell mood: dark dungeon, warm light pockets, bloom, flashes that linger.
- Dummy foes: the Quaternius mannequin scaled small or large and tinted.

## Non-goals (PoC)

- The SF body, more classes, souls, base, raids, saves, meta progression, mobile layout, audio.
- Balance beyond "a floor is winnable and chains happen".

## Anti-goals

- Explanatory helper text in the UI. Labels stay terse, in a terminal-monitor look.
- Bonuses from rote action sequences. Bonuses come from board state: frozen foes, blizzard placement, distance.
- Chains shown only as text. Every chain step gets a visible effect.

## Constraints

- three.js + Vite + TypeScript. Vitest for unit tests. ESLint, with a file-length cap of 500 lines.
- Layers: `src/core` and `src/sim` are pure and deterministic (seeded rng, no three.js or DOM). `src/view` is
  three.js. `src/ui` is DOM. `src/app` wires them together. Vendored code goes in `src/vendor/`.
- Assets: Quaternius only (UAL mannequin and animations, Modular Dungeon pack, Medieval Weapons). No KayKit.
- Licences: pixelfx MIT, plus its NOTICE (Hugo Duprez, Hollow Crown) kept with the vendored copy. Galmuri font (OFL).

## Approaches considered (VFX integration)

- **A. Live draw (chosen).** Each effect instance draws into its own small canvas every frame, and that canvas is
  the texture of a camera-facing billboard at the cell. Edits to effect code show at once, and colour and angle can
  change live. Cost: CPU per live effect, so effects are pooled and capped.
- B. Bake sprite sheets with pixelfx's exporter, then play flipbooks. Cheap at volume, but every tweak needs a re-bake.
  Kept for later if chains get too dense.
- C. Hand-built 3D particles (three.quarks). These blend best with 3D, but every effect has to be authored from
  scratch.

Pixel effects over smooth 3D may look detached. Two switches let the user compare: `?px=N` renders the whole scene
at a lower resolution, upscaled with nearest-neighbour sampling, and effect pixel size has its own scale.

## Rules

- Grid floor of about 48×36, with rooms and corridors. Field of view has radius 8 and is blocked by walls. Explored
  cells are remembered dimly.
- Turn: the player acts (step, bump attack, skill, wait), then every foe acts, then the round ends (blizzards tick,
  cooldowns drop by 1).
- **Chill**: each cold hit adds 1 stack. At 3 stacks the foe is **frozen** for its next action and the stacks reset.
- Player: 40 HP, melee 2.
- Foes: imp (small, 10 HP, melee 3) and brute (large, 28 HP, melee 7, frozen at 4 stacks instead of 3). About 14 per
  floor. They wake when they see the player, then step toward the player and strike when adjacent.

### Skills

| key | skill | cooldown | effect |
|---|---|---|---|
| 1 | Frost bolt | 0 | range 6, line of sight; 4 dmg + 1 chill to the first foe on the line |
| 2 | Frost nova | 4 | the 8 cells around the caster: 2 dmg + 2 chill |
| 3 | Blizzard | 7 | target cell in range 6; 3×3 area for 4 rounds; each round end: 2 dmg + 1 chill to foes inside |
| 4 | (empty) | | the second soul's slot |

Targeting: pressing 1 or 3 auto-picks the nearest visible foe. Tab cycles targets, the mouse hovers a cell, and
click, Enter or the same key again confirms. Esc cancels.

### Cards (level-up picks, ranks)

| type | card | rank 1 | rank 2 | rank 3 |
|---|---|---|---|---|
| signature | Eternal winter | a foe frozen inside a blizzard: +1 round to it | blizzard tick +1 dmg | the blizzard follows the caster |
| law | Shatter | a frozen foe killed bursts into 4 shards (orthogonal, 2 cells): 2 dmg + 1 chill each | 8 directions | foes killed by shards shatter too, frozen or not |
| convert | Conduction | a frost bolt on a frozen foe deals double, then leaps to the nearest foe within 3 | leaps twice | — |
| amp | Bitter cold | frozen foes take +30% | +60% | — |

XP comes from kills. A level-up offers 3 picks (rank-ups count). `?cards=all` starts with every card at max rank.

### Chain engine

- An action runs as a breadth-first queue of events: `hit`, `chill`, `freeze`, `kill`, `shatter`, `leap`. Card
  handlers react to events and push more.
- Each event carries its chain depth. The cap is 40 events per player action. Past the cap, events are dropped.
- The sim returns a list of **beats** for the view: `{ kind, cells, unit, depth, fx }`. The view plays them with a
  delay of depth × 0.09 s, so a chain reads as a cascade, not one flash.

## View

- Perspective camera at about 55° pitch that follows the player smoothly. Wheel zoom.
- Tiles from the Quaternius Modular Dungeon pack, instanced: floor, wall, column, and torches on some walls.
- Light: very low ambient, a warm flickering point light carried by the player (shadow-casting), a few wall torches,
  UnrealBloom, a vignette. Unseen cells are hidden; explored cells are drawn dark.
- Figures: the UAL mannequin. Animations: idle, jog for a step tween, spell cast, sword attack, hit, death. Foes use
  zombie idle, walk and scratch.
- Effects: effect id → pixelfx module, scale, palette. Billboards use depthWrite off and nearest filtering. An effect's
  summed light drives a short-lived point light.

## UI (terminal look)

HP and XP as ■□ gauges, a skill bar `[1] 서리 화살  [2] 서리 고리 3  [3] 눈보라 ·`, a 6-line log, the cards held,
and a level-up window with 3 choices (keys 1–3). Galmuri font. A death or a cleared floor shows a one-line result
with R to restart.

## Left to the builder

The map generator's details, tile measurements, exact animation choices, effect scale tuning, and HUD placement.
