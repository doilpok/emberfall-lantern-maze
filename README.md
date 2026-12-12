# Emberfall Lantern

[![make.fun bounty](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/doilpok/emberfall-lantern-maze/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/doilpok/emberfall-lantern-maze/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)

Five dark stone mazes. One small lantern. Every ember counts.

You are the keeper of a lantern in the Hollow, a chain of five seeded
mazes that grow larger and meaner as you descend. Each maze hides a
brass key behind a locked door's long way round: find the key, unlock
the door, and step through the glowing EXIT portal. Embers scattered
in the dead ends are worth 100 points each, swift runes give you a
burst of speed, and ghost wisps drift through the corridors — one
touch steals 8 seconds and sends you back to the start mark.

Your lantern only lights what is near, but the map in the corner
charts itself wherever your light has been, so a careful run fills
the map in like ink. Every run is timed and counted: time, steps,
embers and score stay on screen from the first step to the last.

## How to play

Open `game/index.html` in a desktop browser — no build step, no
network, no downloads. Everything is drawn and synthesised in code.

| Input | Action |
| --- | --- |
| WASD / arrow keys | Move (smooth, with wall sliding) |
| Mouse click | Pathfind to that tile |
| Space | Sprint (watch the stamina bar) |
| P / Esc | Pause |
| R | Restart the level |
| M | Mute / unmute |
| Enter / click | Begin, next level, play again |

## The five mazes

1. **The Sunken Court** — a gentle first charting, one wisp.
2. **Mossbound Halls** — longer detours for the key.
3. **The Drowned Stair** — dead ends start paying in embers.
4. **Vault of Cold Ash** — three wisps patrol the loops.
5. **Heart of the Hollow** — the largest maze, four wisps, one way out.

Mazes are generated from a seed (shown in the HUD), so every run of
the same seed is the same maze — learn it, then beat your time.

## Layout

- `game/` — the static game (`index.html` + `src/*.js`, zero assets)
- `screenshots/` — renders of the game itself
- `main.ts` — copies `game/` and `screenshots/` to the output
  directory and writes `dossier.json` via `vendor/makefun-game.ts`
- `LICENSE` — MIT
