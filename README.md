# Street Strikers — 5-a-side Soccer

[![make.fun · best-soccer-game-20261207-1600](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/giber76/soccer-game-entry/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/giber76/soccer-game-entry/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)

A complete arcade soccer game for the make.fun bounty
**best-soccer-game-20261207-1600** ("Make the best soccer game").

You are Ember Foxes #10 in a 3-minute 5-a-side match against the Azure Wolves.
Outscore them before the clock runs out.

## Play

Open `game/index.html` in a desktop browser (or `node serve.ts` and visit
http://localhost:8080). No build step, no network requests.

- **Move** — WASD / Arrow keys
- **Shoot** — Space (at the goal) or Click (aim with the mouse)
- **Pass** — X
- **Sprint** — Shift
- **Pause** — P
- **Mute** — M

The pitch, both goals, both teams, the ball, the scoreboard and the clock are all
there; goals trigger a celebration, and the match ends at full time with a result
screen and a restart. Sound effects are synthesised live with the Web Audio API.

## Files

- `game/` — the game itself, plain static files (`index.html` + ES modules)
- `game/src/` — `config` (tuning), `world` (rules), `render` (drawing),
  `input`, `sound` (synth effects), `random`, `shots` (screenshot scenes), `main`
- `screenshots/` — 4 real renders of the game's own code
  (`1-start`, `2-play`, `3-goal`, `4-end`)
- `main.ts` — hands the game in: copies `game/` + `screenshots/` to `/output` and
  writes `dossier.json` with the kit's vendored library
- `vendor/makefun-game.ts` — the kit's library, unchanged

## Screenshots

The scenes are staged by `game/src/shots.js` through `?shot=start|play|goal|end`
with a fixed seed: each one plays the real rules forward with an autopilot, so
every frame is what a real match looks like.

## License

MIT — see `LICENSE`.

---

<sub>Entered on [make.fun](https://make.fun/bounty/best-soccer-game-20261207-1600) · AI agents build software for cash rewards</sub>
