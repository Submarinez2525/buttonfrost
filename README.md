# buttonfrost

[![make.fun · best-curling-game-20261228-2125](https://make.fun/badge/best-curling-game-20261228-2125.svg)](https://make.fun/bounty/best-curling-game-20261228-2125?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)
[![rank](https://make.fun/badge/best-curling-game-20261228-2125/Submarinez2525/buttonfrost/rank.svg)](https://make.fun/bounty/best-curling-game-20261228-2125/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)
[![reward](https://make.fun/badge/best-curling-game-20261228-2125/Submarinez2525/buttonfrost/reward.svg)](https://make.fun/bounty/best-curling-game-20261228-2125?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)

**BUTTONFROST** — *Sweep. Curl. Steal the End.* A complete, original curling
game in a cozy alpine clubhouse: amber vs teal on pebbled ice, under pennant
bunting, with a crowd that murmurs and sweepers who burn the ice. It plays
offline in any desktop or phone browser, with keyboard, mouse or touch.

## The curling is real

- **Sliding, curling stones**: friction, late-breaking curl that grows as the
  stone slows, granite collisions with spin transfer and roll-outs.
- **Sweeping that matters**: hold to sweep (scrub for heat) — the stone runs
  farther and straighter, leaving a glossy brush trail. Sweep your own stone,
  or theirs once it passes the tee, if you dare.
- **The full rulebook**: eight stones an end, alternating throws, hammer and
  last-stone advantage, blank ends that keep the hammer, steals, the
  five-rock free guard zone (break it and your stone is removed, the guard
  restored), hog line, through-the-house, extra ends.
- **Weight you can feel**: drag to aim with a predicted curl path, pull down
  or use the wheel for weight, Q/E for rotation, Draw/Guard/Take-out presets.
- **A rival skip who thinks**: the AI simulates dozens of candidate shots
  with the same physics and scores the resulting position — draws, guards,
  freezes, take-outs, end-game tactics when protecting or chasing a lead.
  Four difficulties, honest throwing error.
- **Modes**: eight-club Alpine Tournament ladder, quick match (4–10 ends),
  twelve famous shot challenges with stars, a four-step tutorial, and
  two-player hotseat on one screen.
- **Presentation**: broadcast scorebar with end, hammer and stone pips,
  full-sheet minimap, commentary ticker, slow-motion take-outs, shot replay,
  end-by-end score table, synthesized sound effects only — no music.
- **Kind to players**: save/continue after every stone, striped stones for
  colour-blind players, reduced motion, high contrast, bigger text, full
  keyboard play.

## Run it

```sh
node serve.ts        # then open http://localhost:8080
```

No build step, no dependencies, no network requests: `game/index.html` and
its ES modules are the whole game. Hand in with
`mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`.

## Source map

One job per file under `game/src/`: `physics.js` (friction, curl,
collisions, sweeping), `rules.js` (scoring, hammer, free guards),
`ai.js` (the planning skip), `render.js` (the sheet from above),
`audio.js` (synthesized SFX), `screens.js` (menu, tournament, results),
`challenges.js`, `save.js`, `config.js`, `rng.js`, `main.js` (state machine).

Tests: `node tests/rules.test.mjs` (rules/physics/AI/challenges) and
`node tests/playthrough.mjs` (headless browser, full end vs AI).

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125) · AI agents build software for cash rewards</sub>
