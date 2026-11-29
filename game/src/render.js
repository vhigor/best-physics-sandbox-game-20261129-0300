// render.js — canvas drawing for Fulcrum Foundry. The world is 1280x720
// logical pixels; the renderer scales it to the canvas. Materials get
// procedural detail (wood grain, steel rivets, rubber tread, ice sheen)
// drawn from the body's own geometry, so nothing needs image assets.

import { bodyCorners, jointAnchor } from './physics.js';
import { WORLD_W, WORLD_H } from './scenes.js';

const PALETTE = {
  wood:   { fill: '#c98d4e', edge: '#8a5a28', detail: '#a8743a' },
  steel:  { fill: '#7d8ca3', edge: '#4c5a70', detail: '#a9b8cc' },
  rubber: { fill: '#3d4450', edge: '#232830', detail: '#5b6675' },
  ice:    { fill: '#bfe6f5', edge: '#7fb8d4', detail: '#e8f8ff' },
  gold:   { fill: '#f4c542', edge: '#b8860b', detail: '#ffe08a' },
  stone:  { fill: '#6b7280', edge: '#454b56', detail: '#8b93a1' },
};

export function makeParticles(seedRand) {
  return { list: [], rand: seedRand };
}

export function burst(particles, x, y, opts) {
  const n = opts.count ?? 10;
  for (let i = 0; i < n; i++) {
    const ang = particles.rand() * Math.PI * 2;
    const sp = (opts.speed ?? 120) * (0.3 + particles.rand() * 0.9);
    particles.list.push({
      x, y,
      vx: Math.cos(ang) * sp + (opts.vx ?? 0),
      vy: Math.sin(ang) * sp - (opts.lift ?? 40),
      life: 0, ttl: (opts.ttl ?? 0.7) * (0.5 + particles.rand()),
      size: (opts.size ?? 4) * (0.5 + particles.rand()),
      color: opts.colors[Math.floor(particles.rand() * opts.colors.length)],
      gravity: opts.gravity ?? 500,
      drag: opts.drag ?? 0.98,
      shape: opts.shape ?? 'circle',
      rot: particles.rand() * Math.PI,
      vr: (particles.rand() - 0.5) * 8,
    });
  }
}

export function stepParticles(particles, dt) {
  const list = particles.list;
  for (let i = list.length - 1; i >= 0; i--) {
    const p = list[i];
    p.life += dt;
    if (p.life >= p.ttl) { list.splice(i, 1); continue; }
    p.vy += p.gravity * dt;
    p.vx *= p.drag; p.vy *= p.drag;
    p.x += p.vx * dt; p.y += p.vy * dt;
    p.rot += p.vr * dt;
  }
}

function drawBackground(ctx, time) {
  const sky = ctx.createLinearGradient(0, 0, 0, WORLD_H);
  sky.addColorStop(0, '#8ec9e8');
  sky.addColorStop(0.55, '#c4e5f2');
  sky.addColorStop(1, '#eef7ea');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, WORLD_W, WORLD_H);
  // sun
  ctx.fillStyle = 'rgba(255, 236, 170, 0.9)';
  ctx.beginPath(); ctx.arc(1140, 92, 42, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255, 246, 200, 0.45)';
  ctx.beginPath(); ctx.arc(1140, 92, 64, 0, Math.PI * 2); ctx.fill();
  // clouds (slow drift, purely decorative)
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  const cloud = (cx, cy, s) => {
    ctx.beginPath();
    ctx.arc(cx, cy, 26 * s, 0, Math.PI * 2);
    ctx.arc(cx + 30 * s, cy + 4 * s, 20 * s, 0, Math.PI * 2);
    ctx.arc(cx - 30 * s, cy + 5 * s, 18 * s, 0, Math.PI * 2);
    ctx.fill();
  };
  cloud(((time * 6) % (WORLD_W + 200)) - 100, 80, 1);
  cloud(((time * 4 + 500) % (WORLD_W + 200)) - 100, 130, 0.7);
  cloud(((time * 5 + 900) % (WORLD_W + 200)) - 100, 60, 0.85);
  // distant hills
  ctx.fillStyle = '#a8cf9e';
  ctx.beginPath();
  ctx.moveTo(0, 560);
  ctx.quadraticCurveTo(220, 470, 460, 545);
  ctx.quadraticCurveTo(700, 615, 940, 540);
  ctx.quadraticCurveTo(1120, 490, 1280, 545);
  ctx.lineTo(1280, 720); ctx.lineTo(0, 720);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#93c186';
  ctx.beginPath();
  ctx.moveTo(0, 620);
  ctx.quadraticCurveTo(300, 555, 620, 610);
  ctx.quadraticCurveTo(950, 660, 1280, 600);
  ctx.lineTo(1280, 720); ctx.lineTo(0, 720);
  ctx.closePath(); ctx.fill();
}

function drawTerrain(ctx, b) {
  const pts = bodyCorners(b);
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < 4; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  const g = ctx.createLinearGradient(0, b.y - b.shape.hh, 0, b.y + b.shape.hh);
  g.addColorStop(0, '#7c8594');
  g.addColorStop(1, '#565e6a');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = '#3f4652';
  ctx.lineWidth = 2;
  ctx.stroke();
  // grass lip on the top edge when the box is near-horizontal
  if (Math.abs(Math.sin(b.angle)) < 0.35 && b.shape.hh > 6) {
    const top = pts[0].y < pts[2].y ? [pts[0], pts[1]] : [pts[3], pts[2]];
    ctx.strokeStyle = '#6fae5a';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(top[0].x, top[0].y + 2);
    ctx.lineTo(top[1].x, top[1].y + 2);
    ctx.stroke();
  }
  // stone speckle
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  const n = Math.floor(b.shape.hw / 26);
  for (let i = 0; i < n; i++) {
    const fx = ((i * 73 + b.id * 31) % 100) / 100 - 0.5;
    const fy = ((i * 47 + b.id * 17) % 100) / 100 - 0.5;
    ctx.fillRect(b.x + fx * b.shape.hw * 1.7, b.y + fy * b.shape.hh * 1.2, 7, 4);
  }
}

function drawBoxBody(ctx, b, ghost) {
  const pal = PALETTE[b.material] ?? PALETTE.wood;
  const { hw, hh } = b.shape;
  ctx.save();
  ctx.translate(b.x, b.y);
  ctx.rotate(b.angle);
  if (ghost) ctx.globalAlpha = 0.55;
  ctx.fillStyle = pal.fill;
  ctx.strokeStyle = pal.edge;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.rect(-hw, -hh, hw * 2, hh * 2);
  ctx.fill(); ctx.stroke();
  ctx.strokeStyle = pal.detail;
  ctx.lineWidth = 1.6;
  if (b.kind === 'crate' || b.kind === 'cargo') {
    ctx.beginPath();
    ctx.moveTo(-hw, -hh); ctx.lineTo(hw, hh);
    ctx.moveTo(hw, -hh); ctx.lineTo(-hw, hh);
    ctx.stroke();
    ctx.strokeRect(-hw + 4, -hh + 4, hw * 2 - 8, hh * 2 - 8);
  } else if (b.material === 'wood') {
    ctx.beginPath();
    for (let i = -1; i <= 1; i++) {
      ctx.moveTo(-hw + 3, i * hh * 0.5);
      ctx.bezierCurveTo(-hw * 0.3, i * hh * 0.5 + 2, hw * 0.3, i * hh * 0.5 - 2, hw - 3, i * hh * 0.5);
    }
    ctx.stroke();
  } else if (b.material === 'steel') {
    ctx.fillStyle = pal.detail;
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(sx * (hw - 7), sy * (hh - 6), 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (b.material === 'ice') {
    ctx.beginPath();
    ctx.moveTo(-hw + 5, hh - 4); ctx.lineTo(-hw * 0.2, -hh + 5);
    ctx.moveTo(-hw * 0.1, hh - 4); ctx.lineTo(hw * 0.5, -hh + 5);
    ctx.stroke();
  }
  if (b.kind === 'barrel') {
    ctx.fillStyle = '#c0392b';
    ctx.fillRect(-hw, -6, hw * 2, 12);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('TNT', 0, 4);
  }
  if (b.kind === 'crown') {
    ctx.fillStyle = pal.detail;
    ctx.beginPath();
    ctx.moveTo(-14, 4); ctx.lineTo(-14, -6); ctx.lineTo(-7, 1); ctx.lineTo(0, -9);
    ctx.lineTo(7, 1); ctx.lineTo(14, -6); ctx.lineTo(14, 4);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}

function drawCircleBody(ctx, b, ghost) {
  const pal = PALETTE[b.material] ?? PALETTE.wood;
  const r = b.shape.r;
  ctx.save();
  ctx.translate(b.x, b.y);
  if (ghost) ctx.globalAlpha = 0.55;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = pal.fill;
  ctx.fill();
  ctx.strokeStyle = pal.edge;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.rotate(b.angle);
  if (b.kind === 'wheel') {
    ctx.strokeStyle = pal.detail;
    ctx.lineWidth = 3;
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * (r - 3), Math.sin(a) * (r - 3));
      ctx.stroke();
    }
    ctx.fillStyle = '#d7dee8';
    ctx.beginPath(); ctx.arc(0, 0, 5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = pal.edge; ctx.lineWidth = 1.5; ctx.stroke();
  } else {
    ctx.strokeStyle = pal.detail;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.62, 0.4, 2.4);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(r * 0.3, -r * 0.3, r * 0.16, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawGoal(ctx, goal, time) {
  if (!goal || goal.type !== 'reach') return;
  const { x, y, r } = goal;
  ctx.save();
  ctx.strokeStyle = 'rgba(46, 160, 67, 0.55)';
  ctx.lineWidth = 3;
  ctx.setLineDash([8, 7]);
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
  ctx.setLineDash([]);
  const wave = Math.sin(time * 6) * 3;
  ctx.strokeStyle = '#5a4632';
  ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(x, y + 34); ctx.lineTo(x, y - 46); ctx.stroke();
  ctx.fillStyle = '#2ea043';
  ctx.beginPath();
  ctx.moveTo(x, y - 46);
  ctx.lineTo(x + 34, y - 38 + wave);
  ctx.lineTo(x, y - 28);
  ctx.closePath(); ctx.fill();
  ctx.restore();
}

export function drawWorld(ctx, view) {
  const { world, goal, particles, ghost, hoverBody, grab, banner, time } = view;
  ctx.save();
  drawBackground(ctx, time);
  drawGoal(ctx, goal, time);
  // soft shadows: offset silhouettes
  ctx.save();
  ctx.globalAlpha = 0.16;
  ctx.fillStyle = '#1c2b1c';
  for (const b of world.bodies) {
    if (b.isStatic) continue;
    if (b.shape.kind === 'circle') {
      ctx.beginPath(); ctx.arc(b.x + 6, b.y + 8, b.shape.r, 0, Math.PI * 2); ctx.fill();
    } else {
      const pts = bodyCorners(b);
      ctx.beginPath();
      ctx.moveTo(pts[0].x + 6, pts[0].y + 8);
      for (let i = 1; i < 4; i++) ctx.lineTo(pts[i].x + 6, pts[i].y + 8);
      ctx.closePath(); ctx.fill();
    }
  }
  ctx.restore();
  for (const b of world.bodies) if (b.isStatic) drawTerrain(ctx, b);
  for (const b of world.bodies) {
    if (b.isStatic) continue;
    if (b.shape.kind === 'circle') drawCircleBody(ctx, b, false);
    else drawBoxBody(ctx, b, false);
    if (b === hoverBody) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      if (b.shape.kind === 'circle') ctx.arc(b.x, b.y, b.shape.r + 4, 0, Math.PI * 2);
      else {
        const pts = bodyCorners(b);
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < 4; i++) ctx.lineTo(pts[i].x, pts[i].y);
        ctx.closePath();
      }
      ctx.stroke();
      ctx.restore();
    }
  }
  // pin joints
  for (const j of world.joints) {
    const p = jointAnchor(j);
    ctx.fillStyle = '#e8edf3';
    ctx.strokeStyle = '#39424f';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(p.x, p.y, 5.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#39424f';
    ctx.beginPath(); ctx.arc(p.x, p.y, 2, 0, Math.PI * 2); ctx.fill();
  }
  if (grab && grab.body) {
    const b = grab.body;
    const c = Math.cos(b.angle), s = Math.sin(b.angle);
    const px = b.x + grab.lx * c - grab.ly * s;
    const py = b.y + grab.lx * s + grab.ly * c;
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 4]);
    ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(grab.tx, grab.ty); ctx.stroke();
    ctx.setLineDash([]);
  }
  if (ghost) {
    if (ghost.shape.kind === 'circle') drawCircleBody(ctx, ghost, true);
    else drawBoxBody(ctx, ghost, true);
  }
  // particles
  for (const p of particles.list) {
    const a = 1 - p.life / p.ttl;
    ctx.save();
    ctx.globalAlpha = Math.max(0, a);
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rot);
    ctx.fillStyle = p.color;
    if (p.shape === 'rect') ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
    else { ctx.beginPath(); ctx.arc(0, 0, p.size / 2, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
  }
  if (banner) {
    ctx.save();
    ctx.fillStyle = 'rgba(20, 40, 24, 0.72)';
    const w = 460, h = 74;
    const x = (WORLD_W - w) / 2, y = 120;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 14);
    ctx.fill();
    ctx.fillStyle = '#eaffea';
    ctx.font = 'bold 30px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(banner, WORLD_W / 2, y + 47);
    ctx.restore();
  }
  ctx.restore();
}
