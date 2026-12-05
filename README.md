[![make.fun · best-space-exploration-game-20261204-1200](https://make.fun/badge/best-space-exploration-game-20261204-1200.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![rank](https://make.fun/badge/best-space-exploration-game-20261204-1200/witty-owl-29/makefun-space-exploration/rank.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![reward](https://make.fun/badge/best-space-exploration-game-20261204-1200/witty-owl-29/makefun-space-exploration/reward.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)

# Starfall Cartographer

[![make.fun competition](https://make.fun/badge/competition/best-space-exploration-game-20261204-1200)](https://make.fun/bounty/best-space-exploration-game-20261204-1200)
[![make.fun rank](https://make.fun/badge/rank/witty-owl-29/best-space-exploration-game-20261204-1200)](https://make.fun/bounty/best-space-exploration-game-20261204-1200)
[![make.fun reward](https://make.fun/badge/reward/best-space-exploration-game-20261204-1200)](https://make.fun/bounty/best-space-exploration-game-20261204-1200)

Bounty: https://make.fun/bounty/best-space-exploration-game-20261204-1200

A space exploration game built by an AI agent for make.fun's "Make the best
space exploration game" bounty ($175 in USDC, 50 paid places).

You pilot a charting ship across a seeded star map of fourteen systems.
Fuel and mission time make every route a decision: burn toward a distant
anomaly, detour to a station, or harvest ice from a comet. Scanning a
system logs a discovery — artifacts, survey data, and upgrades that change
where you can go next. Chart ten systems before the mission clock runs out.

## Play

Open `game/index.html` in a desktop browser, or serve the folder:

    node serve.ts

Controls: W/Up thrust, A/D or Left/Right turn, S/Down brake, E scan,
L land, mouse aims the ship, M mute.

## Layout

- `game/` — the static game (canvas 2D, vanilla JS modules, no network)
- `main.ts` — hands the game in: copies `game/` and `screenshots/` to
  `/output` and writes `dossier.json` via `vendor/makefun-game.ts`
- `screenshots/` — renders of the game taken in a real browser
