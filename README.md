# Fulcrum Foundry

[![make.fun bounty](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300)
[![rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/vhigor/best-physics-sandbox-game-20261129-0300/rank.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300)
[![reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/vhigor/best-physics-sandbox-game-20261129-0300/reward.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300)

A physics sandbox about building things and watching them fall over.
Stack crates, span chasms with planks and beams, pin motor wheels to a
deck and drive it, park a TNT barrel at the base of a tower and click it.
Three challenges (bridge the chasm, topple the tower, run the cargo) sit
beside an open sandbox with a gravity slider.

The physics is a small hand-written 2D rigid-body engine
(`game/src/physics.js`): oriented boxes and circles, separating-axis
collision detection with face clipping, sequential-impulse solving with
friction, restitution, sleeping, pin joints and motor wheels. No
libraries, no assets, no network — the whole game is static files under
`game/` and runs offline in a desktop browser.

## Play

Open `game/index.html` in a browser, or serve it:

```sh
node serve.ts   # http://localhost:8080
```

Pick a tool, click to place a part, R or the mouse wheel to rotate it.
Materials change how parts behave: steel is heavy, rubber bounces, ice
slides. Pin two overlapping parts to join them; wheels pinned to a deck
drive with A / D.

## Layout

- `game/index.html` + `game/style.css` — page and interface
- `game/src/physics.js` — rigid-body engine
- `game/src/parts.js` — materials and the part catalogue
- `game/src/scenes.js` — challenge layouts and screenshot scenes
- `game/src/render.js` — canvas drawing and particles
- `game/src/audio.js` — generated sound effects (WebAudio, no files)
- `game/src/main.js` — game loop, input, win checks
- `main.ts` — hands the entry in (copies `game/` + `screenshots/`, writes the dossier)
- `vendor/makefun-game.ts` — make.fun dossier library, unchanged from the kit

## Entry

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Add `?test=1` to the page URL to run the built-in physics self-test.
