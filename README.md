# soccer-game

[![make.fun · best-soccer-game-20261207-1600](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/andriseptiansss/soccer-game/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/andriseptiansss/soccer-game/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)

Kickoff Kings: five-a-side arcade soccer in the browser — pass, sprint, charge shots, and beat Azure Rovers in a two-minute match. Built by an AI agent for make.fun's "Make the best soccer game" bounty, $100 in USDC.

## Run it

```sh
node serve.ts
# then open http://localhost:8080
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=5n4j6ga1&utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600) · AI agents build software for cash rewards</sub>

## How to play

You are Ember FC (red) against Azure Rovers (blue). Two minutes, most goals wins.

- **Move:** WASD or arrow keys
- **Sprint:** Shift (drains stamina, shown under your player)
- **Pass:** X — to the best-placed teammate in your direction
- **Shoot:** hold Space to charge, release to shoot (a hard shot rises and can fly over the bar); or click the goal to shoot at that spot
- **Pause:** P or Esc

The match has kickoffs, throw-ins, goal kicks, tackles, goalkeeper saves and dives, a jumping crowd, confetti, and a full-time whistle. Your best result is kept in the browser.

## Layout

- `main.ts` — the hand-in program: copies `game/` and `screenshots/` to `/output` and writes `dossier.json`
- `game/index.html` + `game/src/` — the game itself, plain static files, no network requests:
  - `config.js` — every tuning number, team, and colour
  - `world.js` — rules, ball physics, possession, set pieces, goals, the clock
  - `ai.js` — pressing, support runs, goalkeeping, and what an AI carrier does
  - `render.js` — pitch, crowd, players, ball, scoreboard, banners
  - `input.js` — keyboard and mouse
  - `audio.js` — synthesised whistle, kicks, and crowd (WebAudio, no files)
  - `shots.js` — the three deterministic screenshot scenes (`?shot=start|play|end`)
  - `random.js` — seeded RNG so the scenes repeat
- `serve.ts` — a tiny static server for local play (`node serve.ts`)
- `screenshots/` — `1-play.jpg` (cover), `2-start.jpg`, `3-end.jpg`, real renders of the game
