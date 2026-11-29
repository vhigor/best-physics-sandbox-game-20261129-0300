// scenes.js — challenge layouts and the deterministic showcase scenes used
// for screenshots. Each builder receives an empty world and fills it with
// terrain, fixtures and a goal description the main loop can check.

import { makeWorld, addPin, stepWorld } from './physics.js';
import { terrainBox, fixtureBody, spawnPart } from './parts.js';

export const WORLD_W = 1280;
export const WORLD_H = 720;

function baseGround(world, y = 676) {
  world.bodies.push(terrainBox(WORLD_W / 2, y + 22, WORLD_W / 2 + 60, 22));
  world.bodies.push(terrainBox(-30, WORLD_H / 2, 30, WORLD_H));
  world.bodies.push(terrainBox(WORLD_W + 30, WORLD_H / 2, 30, WORLD_H));
  return y;
}

function goldenBall(x, y) {
  const b = fixtureBody({
    shape: { kind: 'circle', r: 18 }, x, y,
    density: 1.4, friction: 0.35, restitution: 0.3,
    material: 'gold', kind: 'goalball',
  });
  return b;
}

function crateAt(x, y, material = 'wood', angle = 0) {
  const b = spawnPart('crate', material, x, y, angle);
  b.placed = false;
  b.fixture = true;
  return b;
}

export const CHALLENGES = {
  sandbox: {
    name: 'Sandbox',
    tagline: 'No goal. Build something ridiculous.',
    budget: Infinity,
    build(world) {
      const gy = baseGround(world);
      world.bodies.push(terrainBox(1050, gy - 70, 130, 12, -0.32));
      world.bodies.push(crateAt(300, gy - 23));
      world.bodies.push(crateAt(348, gy - 23));
      world.bodies.push(crateAt(324, gy - 69));
      const plank = spawnPart('plank', 'wood', 620, gy - 90, -0.5);
      plank.placed = false; plank.fixture = true;
      world.bodies.push(plank);
      world.bodies.push(fixtureBody({
        shape: { kind: 'circle', r: 17 }, x: 560, y: gy - 120,
        density: 1, friction: 0.5, restitution: 0.4, material: 'rubber', kind: 'ball',
      }));
      return { goal: null, hint: 'Pick a part, click to place it. Pin wheels to planks and drive with A / D.' };
    },
  },

  bridge: {
    name: 'Bridge the Chasm',
    tagline: 'Get the golden ball to the flag.',
    budget: 10,
    build(world) {
      const top = 470;
      world.bodies.push(terrainBox(215, top + 130, 215, 130));
      world.bodies.push(terrainBox(1070, top + 130, 210, 130));
      world.bodies.push(terrainBox(WORLD_W / 2, 700, WORLD_W / 2 + 60, 20));
      world.bodies.push(terrainBox(-30, WORLD_H / 2, 30, WORLD_H));
      world.bodies.push(terrainBox(WORLD_W + 30, WORLD_H / 2, 30, WORLD_H));
      const ball = goldenBall(150, top - 60);
      world.bodies.push(ball);
      world.bodies.push(terrainBox(150, top - 14, 46, 8, 0.18));
      return {
        goal: { type: 'reach', body: ball, x: 1090, y: top - 30, r: 70 },
        hint: 'Span the gap with planks and beams, then roll the golden ball across. Grab it to give it a push.',
      };
    },
  },

  tower: {
    name: 'Topple the Tower',
    tagline: 'Bring the golden crown down to the dirt.',
    budget: 8,
    build(world) {
      const gy = baseGround(world);
      const px = 930;
      world.bodies.push(terrainBox(px, gy - 45, 90, 45));
      const topY = gy - 90;
      const rows = 5;
      for (let i = 0; i < rows; i++) {
        const y = topY - 23 - i * 46;
        world.bodies.push(crateAt(px - 24, y));
        world.bodies.push(crateAt(px + 24, y));
      }
      const crown = fixtureBody({
        shape: { kind: 'box', hw: 26, hh: 16 }, x: px, y: topY - 23 - rows * 46 - 6,
        density: 1.6, friction: 0.5, restitution: 0.15, material: 'gold', kind: 'crown',
      });
      world.bodies.push(crown);
      world.bodies.push(crateAt(240, gy - 23, 'steel'));
      return {
        goal: { type: 'fall', body: crown, y: gy - 40 },
        hint: 'Drop a boulder, swing a beam, or park a barrel at the base and click it. Crown must touch the ground.',
      };
    },
  },

  cargo: {
    name: 'Cargo Run',
    tagline: 'Build a ride. Deliver the crate to the flag.',
    budget: 8,
    build(world) {
      const gy = baseGround(world);
      world.bodies.push(terrainBox(560, gy - 26, 150, 14, -0.16));
      world.bodies.push(terrainBox(760, gy - 52, 130, 14, 0.05));
      const crate = fixtureBody({
        shape: { kind: 'box', hw: 24, hh: 24 }, x: 210, y: gy - 120,
        density: 1.2, friction: 0.7, restitution: 0.1, material: 'wood', kind: 'cargo',
      });
      world.bodies.push(crate);
      world.bodies.push(terrainBox(210, gy - 80, 60, 8));
      world.bodies.push(terrainBox(210, gy - 40, 8, 40));
      return {
        goal: { type: 'reach', body: crate, x: 1130, y: gy - 30, r: 80 },
        hint: 'Pin two wheels to a plank, load the crate, and drive with A / D. The hill is not your friend.',
      };
    },
  },
};

export function buildChallenge(id) {
  const world = makeWorld();
  const def = CHALLENGES[id] ?? CHALLENGES.sandbox;
  const info = def.build(world);
  return { world, def, goal: info.goal, hint: info.hint };
}

// ---------- showcase scenes for screenshots ----------
// Each returns a world already stepped to a photogenic moment, plus the UI
// state the renderer should show. Deterministic: fixed steps, no randomness
// outside the seeded particle system.

function settle(world, steps, drive = 0) {
  for (let i = 0; i < steps; i++) stepWorld(world, 1 / 60, { drive });
}

export function shotScene(name) {
  if (name === 'collapse') {
    const { world, goal } = buildChallenge('tower');
    const barrel = spawnPart('barrel', 'wood', 862, 558, 0);
    world.bodies.push(barrel);
    settle(world, 40);
    return { world, goal, mode: 'tower', detonateAt: { x: 862, y: 558 }, extraSteps: 64, banner: null };
  }
  if (name === 'build') {
    const { world, goal } = buildChallenge('bridge');
    const p1 = spawnPart('beam', 'steel', 400, 460, 0.01);
    const p2 = spawnPart('beam', 'wood', 890, 459, -0.01);
    world.bodies.push(p1, p2);
    const crate = spawnPart('crate', 'wood', 240, 447, 0);
    world.bodies.push(crate);
    settle(world, 55);
    return {
      world, goal, mode: 'bridge', banner: null,
      ghost: { part: 'plank', material: 'wood', x: 645, y: 428, angle: -0.12 },
      tool: 'plank', partsUsed: 3,
    };
  }
  if (name === 'win') {
    const { world, goal } = buildChallenge('cargo');
    const deck = spawnPart('plank', 'wood', 1010, 612, 0.02);
    const w1 = spawnPart('wheel', 'rubber', 950, 644, 0);
    const w2 = spawnPart('wheel', 'rubber', 1070, 644, 0);
    world.bodies.push(deck, w1, w2);
    addPin(world, deck, w1, 950, 644);
    addPin(world, deck, w2, 1070, 644);
    const crate = goal.body;
    crate.x = 1010; crate.y = 580; crate.vx = 0; crate.vy = 0; crate.angle = 0;
    settle(world, 70);
    return { world, goal, mode: 'cargo', banner: 'Cargo delivered!', confetti: true, partsUsed: 3 };
  }
  // cover: a cart mid-crossing on a plank bridge while a tower topples
  const { world, goal } = buildChallenge('bridge');
  const b1 = spawnPart('beam', 'wood', 505, 460, 0.01);
  const b2 = spawnPart('beam', 'wood', 645, 459, -0.01);
  const b3 = spawnPart('beam', 'wood', 785, 460, 0.02);
  world.bodies.push(b1, b2, b3);
  addPin(world, b1, b2, 575, 459);
  addPin(world, b2, b3, 715, 459);
  const deck = spawnPart('plank', 'wood', 630, 398, 0.03);
  const w1 = spawnPart('wheel', 'rubber', 578, 428, 0);
  const w2 = spawnPart('wheel', 'rubber', 682, 426, 0);
  world.bodies.push(deck, w1, w2);
  addPin(world, deck, w1, 578, 428);
  addPin(world, deck, w2, 682, 426);
  const crate = spawnPart('crate', 'wood', 630, 366, 0.08);
  world.bodies.push(crate);
  const ball = goal.body;
  ball.x = 320; ball.y = 442; ball.vx = 150; ball.vy = 0;
  // a small tower on the right cliff, already wobbling
  world.bodies.push(crateAt(1150, 447));
  world.bodies.push(crateAt(1150, 401));
  const falling = crateAt(1186, 322, 'wood', 0.9);
  falling.vx = 70; falling.av = 2.4;
  world.bodies.push(falling);
  settle(world, 26, 1);
  return { world, goal, mode: 'bridge', banner: null, partsUsed: 7, tool: 'grab' };
}
