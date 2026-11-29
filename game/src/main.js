// main.js — Fulcrum Foundry game loop and interface wiring. Owns the
// current challenge, the selected tool/material, pointer and keyboard
// input, win detection, and the deterministic screenshot/test modes.

import {
  stepWorld, addPin, removeBody, bodyAt, overlapping, explode, mulberry32,
} from './physics.js';
import { PARTS, MATERIALS, spawnPart } from './parts.js';
import { buildChallenge, shotScene, CHALLENGES, WORLD_W, WORLD_H } from './scenes.js';
import { drawWorld, makeParticles, burst, stepParticles } from './render.js';
import * as sfx from './audio.js';

const canvas = document.getElementById('stage');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const shotName = params.get('shot');
const testMode = params.get('test') === '1';

const state = {
  mode: 'sandbox',
  world: null,
  goal: null,
  hint: '',
  tool: 'crate',
  material: 'wood',
  ghostAngle: 0,
  mouse: { x: 640, y: 360, inside: false },
  grab: null,
  pinFirst: null,
  partsUsed: 0,
  placedStack: [],
  paused: false,
  slowmo: false,
  won: false,
  banner: null,
  bannerUntil: 0,
  drive: 0,
  keys: {},
  particles: makeParticles(mulberry32(20261129)),
  time: 0,
  frozen: false,
  gravityScale: 1,
};

const els = {
  hint: document.getElementById('hint'),
  budget: document.getElementById('budget'),
  modeName: document.getElementById('mode-name'),
  tagline: document.getElementById('tagline'),
  status: document.getElementById('status'),
};

function budgetLeft() {
  const budget = CHALLENGES[state.mode].budget;
  return budget === Infinity ? Infinity : budget - state.partsUsed;
}

function refreshHud() {
  const def = CHALLENGES[state.mode];
  els.modeName.textContent = def.name;
  els.tagline.textContent = def.tagline;
  els.hint.textContent = state.hint;
  const left = budgetLeft();
  els.budget.textContent = left === Infinity ? `Parts placed: ${state.partsUsed}` : `Parts left: ${left}`;
  els.budget.classList.toggle('low', left !== Infinity && left <= 2);
  document.querySelectorAll('[data-mode]').forEach((b) => {
    b.classList.toggle('active', b.dataset.mode === state.mode);
  });
  document.querySelectorAll('[data-tool]').forEach((b) => {
    b.classList.toggle('active', b.dataset.tool === state.tool);
  });
  document.querySelectorAll('[data-material]').forEach((b) => {
    b.classList.toggle('active', b.dataset.material === state.material);
  });
  document.getElementById('pause-btn').textContent = state.paused ? 'Resume' : 'Pause';
  document.getElementById('slow-btn').classList.toggle('active', state.slowmo);
  document.getElementById('sound-btn').textContent = sfx.soundOn() ? 'Sound: on' : 'Sound: off';
}

function loadMode(mode) {
  const built = buildChallenge(mode);
  state.mode = mode;
  state.world = built.world;
  state.goal = built.goal;
  state.hint = built.hint;
  state.partsUsed = 0;
  state.placedStack = [];
  state.grab = null;
  state.pinFirst = null;
  state.won = false;
  state.banner = null;
  state.particles.list.length = 0;
  els.status.textContent = '';
  refreshHud();
}

function makeGhost() {
  if (!state.mouse.inside) return null;
  if (!PARTS[state.tool]) return null;
  const part = PARTS[state.tool];
  return {
    shape: part.shape,
    x: state.mouse.x, y: state.mouse.y,
    angle: state.ghostAngle,
    material: state.material,
    kind: state.tool,
  };
}

function placePart() {
  if (budgetLeft() <= 0) {
    els.status.textContent = 'Out of parts — erase something or restart the challenge.';
    return;
  }
  const body = spawnPart(state.tool, state.material, state.mouse.x, state.mouse.y, state.ghostAngle);
  state.world.bodies.push(body);
  state.placedStack.push(body);
  state.partsUsed++;
  sfx.sfxPlace();
  burst(state.particles, body.x, body.y, { count: 6, speed: 60, colors: ['#ffffff', '#ffe9b0'], ttl: 0.4, size: 4, gravity: 120 });
  refreshHud();
}

function detonate(body) {
  const { x, y } = body;
  removeBody(state.world, body);
  explode(state.world, x, y, 250, 340);
  sfx.sfxBoom();
  burst(state.particles, x, y, { count: 46, speed: 420, colors: ['#ffb347', '#ff7847', '#ffd23f', '#8a8f98'], ttl: 0.9, size: 9, gravity: 260, lift: 60 });
  burst(state.particles, x, y, { count: 18, speed: 140, colors: ['#6b7280', '#9aa3af'], ttl: 1.3, size: 12, gravity: -60, drag: 0.96 });
}

function canvasPos(evt) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((evt.clientX - rect.left) / rect.width) * WORLD_W,
    y: ((evt.clientY - rect.top) / rect.height) * WORLD_H,
  };
}

canvas.addEventListener('pointermove', (evt) => {
  const p = canvasPos(evt);
  state.mouse.x = p.x; state.mouse.y = p.y; state.mouse.inside = true;
  if (state.grab) { state.grab.tx = p.x; state.grab.ty = p.y; }
});
canvas.addEventListener('pointerleave', () => { state.mouse.inside = false; });

canvas.addEventListener('pointerdown', (evt) => {
  if (state.frozen) return;
  const p = canvasPos(evt);
  state.mouse.x = p.x; state.mouse.y = p.y;
  const hit = bodyAt(state.world, p.x, p.y);
  if (hit && hit.explosive && state.tool === 'grab') { detonate(hit); return; }
  if (PARTS[state.tool]) { placePart(); return; }
  if (state.tool === 'grab') {
    if (hit && !hit.isStatic) {
      const c = Math.cos(hit.angle), s = Math.sin(hit.angle);
      const dx = p.x - hit.x, dy = p.y - hit.y;
      state.grab = { body: hit, lx: dx * c + dy * s, ly: -dx * s + dy * c, tx: p.x, ty: p.y };
      hit.asleep = false;
    }
    return;
  }
  if (state.tool === 'pin') {
    const near = overlapping(state.world, p.x, p.y, null).filter((b) => !b.isStatic);
    if (near.length >= 2) {
      addPin(state.world, near[0], near[1], p.x, p.y);
      sfx.sfxPin();
      burst(state.particles, p.x, p.y, { count: 8, speed: 90, colors: ['#d7dee8', '#ffffff'], ttl: 0.4, size: 4, gravity: 60 });
      els.status.textContent = 'Pinned. Wheels pinned to a deck can drive.';
    } else if (near.length === 1) {
      els.status.textContent = 'A pin needs two overlapping parts — click where they cross.';
    }
    return;
  }
  if (state.tool === 'erase') {
    if (hit && hit.placed) {
      removeBody(state.world, hit);
      state.placedStack = state.placedStack.filter((b) => b !== hit);
      state.partsUsed = Math.max(0, state.partsUsed - 1);
      sfx.sfxErase();
      refreshHud();
    }
  }
});
window.addEventListener('pointerup', () => { state.grab = null; });

canvas.addEventListener('wheel', (evt) => {
  evt.preventDefault();
  state.ghostAngle += (evt.deltaY > 0 ? 1 : -1) * (Math.PI / 24);
}, { passive: false });

window.addEventListener('keydown', (evt) => {
  state.keys[evt.key.toLowerCase()] = true;
  if (evt.key === 'r' || evt.key === 'R') state.ghostAngle += Math.PI / 12;
  if (evt.key === ' ') { evt.preventDefault(); state.paused = !state.paused; refreshHud(); }
  if (evt.key === 'z' && (evt.ctrlKey || evt.metaKey)) undo();
});
window.addEventListener('keyup', (evt) => { state.keys[evt.key.toLowerCase()] = false; });

function undo() {
  const body = state.placedStack.pop();
  if (!body) return;
  removeBody(state.world, body);
  state.partsUsed = Math.max(0, state.partsUsed - 1);
  sfx.sfxErase();
  refreshHud();
}

document.querySelectorAll('[data-tool]').forEach((b) => {
  b.addEventListener('click', () => { state.tool = b.dataset.tool; sfx.sfxClick(); refreshHud(); });
});
document.querySelectorAll('[data-material]').forEach((b) => {
  b.addEventListener('click', () => { state.material = b.dataset.material; sfx.sfxClick(); refreshHud(); });
});
document.querySelectorAll('[data-mode]').forEach((b) => {
  b.addEventListener('click', () => { loadMode(b.dataset.mode); sfx.sfxClick(); });
});
document.getElementById('pause-btn').addEventListener('click', () => { state.paused = !state.paused; refreshHud(); });
document.getElementById('slow-btn').addEventListener('click', () => { state.slowmo = !state.slowmo; refreshHud(); });
document.getElementById('undo-btn').addEventListener('click', undo);
document.getElementById('clear-btn').addEventListener('click', () => {
  for (const b of [...state.placedStack]) removeBody(state.world, b);
  state.placedStack = [];
  state.partsUsed = 0;
  refreshHud();
});
document.getElementById('restart-btn').addEventListener('click', () => loadMode(state.mode));
document.getElementById('sound-btn').addEventListener('click', () => { sfx.setSound(!sfx.soundOn()); refreshHud(); });
document.getElementById('gravity').addEventListener('input', (evt) => {
  state.gravityScale = Number(evt.target.value) / 100;
});

function checkWin() {
  if (!state.goal || state.won) return;
  const g = state.goal;
  let done = false;
  if (g.type === 'reach') {
    done = Math.hypot(g.body.x - g.x, g.body.y - g.y) < g.r;
  } else if (g.type === 'fall') {
    done = g.body.y > g.y;
  }
  if (done) {
    state.won = true;
    state.banner = state.mode === 'tower' ? 'Tower toppled!' : state.mode === 'cargo' ? 'Cargo delivered!' : 'Ball delivered!';
    state.bannerUntil = state.time + 6;
    sfx.sfxWin();
    burst(state.particles, g.body.x, g.body.y - 30, {
      count: 90, speed: 300, colors: ['#2ea043', '#f4c542', '#58a6ff', '#ff7b72', '#ffffff'],
      ttl: 1.8, size: 9, gravity: 320, lift: 160, shape: 'rect',
    });
    els.status.textContent = 'Challenge complete. Restart to try with fewer parts, or keep building.';
  }
}

function frame(dt) {
  state.drive = (state.keys['d'] || state.keys['arrowright'] ? 1 : 0) -
                (state.keys['a'] || state.keys['arrowleft'] ? 1 : 0);
  state.world.gravity = 1500 * state.gravityScale;
  if (!state.paused && !state.frozen) {
    stepWorld(state.world, dt, { grab: state.grab, drive: state.drive });
    for (const ev of state.world.impactEvents) {
      sfx.sfxThock(ev.speed, ev.a.material);
      if (ev.speed > 380) {
        burst(state.particles, ev.x, ev.y, {
          count: Math.min(12, ev.speed / 60), speed: 130,
          colors: ['#d8cfc0', '#ffffff'], ttl: 0.5, size: 5, gravity: 300,
        });
      }
      if (ev.a.explosive && ev.speed > 700) detonate(ev.a);
      else if (ev.b.explosive && ev.speed > 700) detonate(ev.b);
    }
    stepParticles(state.particles, dt);
    checkWin();
  }
  if (state.banner && state.time > state.bannerUntil) state.banner = null;
  state.time += dt;
  const hover = state.tool === 'grab' || state.tool === 'erase' || state.tool === 'pin'
    ? bodyAt(state.world, state.mouse.x, state.mouse.y)
    : null;
  drawWorld(ctx, {
    world: state.world,
    goal: state.goal,
    particles: state.particles,
    ghost: makeGhost(),
    hoverBody: hover && !hover.isStatic ? hover : null,
    grab: state.grab,
    banner: state.banner,
    time: state.time,
  });
}

function fitCanvas() {
  const wrap = document.getElementById('stage-wrap');
  const w = wrap.clientWidth;
  const h = Math.floor((w * WORLD_H) / WORLD_W);
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = WORLD_W * dpr;
  canvas.height = WORLD_H * dpr;
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', fitCanvas);

// ---------- modes: play, screenshot, self-test ----------

function runSelfTest() {
  const results = [];
  const built = buildChallenge('sandbox');
  const world = built.world;
  const ball = spawnPart('ball', 'rubber', 640, 100, 0);
  world.bodies.push(ball);
  for (let i = 0; i < 240; i++) stepWorld(world, 1 / 60, {});
  results.push(['ball falls and rests on ground', ball.y > 600 && ball.y < 680 && Math.abs(ball.vy) < 60]);
  const crate = spawnPart('crate', 'wood', 300, 300, 0.4);
  world.bodies.push(crate);
  for (let i = 0; i < 240; i++) stepWorld(world, 1 / 60, {});
  results.push(['crate settles flat', crate.y > 620 && crate.y < 665]);
  // drive test on its own clean world: the sandbox scenery (ramp, crates)
  // is exactly what a runaway cart should hit, which makes it a bad track
  const track = buildChallenge('sandbox').world;
  track.bodies = track.bodies.filter((b) => b.isStatic && b.y > 690);
  const deck = spawnPart('plank', 'wood', 400, 560, 0);
  const w1 = spawnPart('wheel', 'rubber', 350, 592, 0);
  const w2 = spawnPart('wheel', 'rubber', 450, 592, 0);
  track.bodies.push(deck, w1, w2);
  addPin(track, deck, w1, 350, 592);
  addPin(track, deck, w2, 450, 592);
  const startX = deck.x;
  for (let i = 0; i < 180; i++) stepWorld(track, 1 / 60, { drive: 1 });
  results.push(['pinned wheels drive the deck', deck.x > startX + 60]);
  const ok = results.every((r) => r[1]);
  const out = document.getElementById('test-output');
  out.textContent = (ok ? 'TESTS PASS' : 'TESTS FAIL') + ' :: ' +
    results.map((r) => `${r[0]}=${r[1] ? 'ok' : 'FAIL'}`).join(' | ');
  document.title = ok ? 'TESTS PASS' : 'TESTS FAIL';
}

function initShot(name) {
  const scene = shotScene(name);
  state.mode = scene.mode;
  state.world = scene.world;
  state.goal = scene.goal;
  state.hint = CHALLENGES[scene.mode].tagline;
  state.partsUsed = scene.partsUsed ?? 0;
  state.tool = scene.tool ?? 'grab';
  state.frozen = true;
  if (scene.detonateAt) {
    const barrel = state.world.bodies.find((b) => b.explosive);
    if (barrel) removeBody(state.world, barrel);
    explode(state.world, scene.detonateAt.x, scene.detonateAt.y, 280, 600);
    burst(state.particles, scene.detonateAt.x, scene.detonateAt.y, {
      count: 46, speed: 420, colors: ['#ffb347', '#ff7847', '#ffd23f', '#8a8f98'],
      ttl: 0.9, size: 9, gravity: 260, lift: 60,
    });
    for (let i = 0; i < (scene.extraSteps ?? 20); i++) {
      stepWorld(state.world, 1 / 60, {});
      stepParticles(state.particles, 1 / 60);
    }
  }
  if (scene.confetti) {
    burst(state.particles, 1010, 520, {
      count: 90, speed: 300, colors: ['#2ea043', '#f4c542', '#58a6ff', '#ff7b72', '#ffffff'],
      ttl: 1.8, size: 9, gravity: 320, lift: 160, shape: 'rect',
    });
    for (let i = 0; i < 22; i++) stepParticles(state.particles, 1 / 60);
  }
  if (scene.ghost) {
    state.mouse.x = scene.ghost.x; state.mouse.y = scene.ghost.y; state.mouse.inside = true;
    state.ghostAngle = scene.ghost.angle;
    state.tool = scene.ghost.part;
    state.material = scene.ghost.material;
  }
  state.banner = scene.banner;
  state.bannerUntil = Infinity;
  refreshHud();
  frame(0);
  document.body.dataset.ready = '1';
}

fitCanvas();
if (testMode) {
  loadMode('sandbox');
  runSelfTest();
} else if (shotName) {
  initShot(shotName);
} else {
  loadMode('sandbox');
  let last = performance.now();
  const loop = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000) * (state.slowmo ? 0.25 : 1);
    last = now;
    frame(dt);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
