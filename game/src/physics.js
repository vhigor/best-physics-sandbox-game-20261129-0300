// physics.js — a small hand-written 2D rigid-body engine for Fulcrum Foundry.
//
// Bodies are circles or oriented boxes. Collisions are found with the
// separating-axis test (box-box uses reference-face clipping so stacks rest
// on two contact points), then resolved with sequential impulses: a normal
// impulse with restitution and Baumgarte positional bias, plus a Coulomb
// friction impulse. Pin joints and the mouse grab are velocity constraints
// solved in the same iteration loop. Everything is plain data + functions,
// no dependencies, deterministic for a given sequence of steps.

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let nextId = 1;

export function makeBody(opts) {
  const shape = opts.shape; // {kind:'circle',r} | {kind:'box',hw,hh}
  const density = opts.density ?? 1;
  let area, inertia;
  if (shape.kind === 'circle') {
    area = Math.PI * shape.r * shape.r;
    inertia = 0.5 * area * shape.r * shape.r;
  } else {
    area = 4 * shape.hw * shape.hh;
    inertia = (area * (4 * shape.hw * shape.hw + 4 * shape.hh * shape.hh)) / 12;
  }
  const mass = opts.static ? Infinity : Math.max(0.05, density * area * 0.001);
  return {
    id: nextId++,
    shape,
    x: opts.x, y: opts.y,
    angle: opts.angle ?? 0,
    vx: opts.vx ?? 0, vy: opts.vy ?? 0,
    av: opts.av ?? 0,
    mass,
    invMass: opts.static ? 0 : 1 / mass,
    invInertia: opts.static ? 0 : 1 / (inertia * 0.001 * density),
    friction: opts.friction ?? 0.6,
    restitution: opts.restitution ?? 0.1,
    isStatic: !!opts.static,
    material: opts.material ?? 'wood',
    kind: opts.kind ?? 'part',
    motor: !!opts.motor,
    placed: !!opts.placed,
    fixture: !!opts.fixture,
    asleep: false,
    sleepTime: 0,
    hue: opts.hue ?? 0,
    label: opts.label ?? '',
  };
}

export function bodyCorners(b) {
  const c = Math.cos(b.angle), s = Math.sin(b.angle);
  const { hw, hh } = b.shape;
  const pts = [];
  for (const [lx, ly] of [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]]) {
    pts.push({ x: b.x + lx * c - ly * s, y: b.y + lx * s + ly * c });
  }
  return pts;
}

function pointVel(b, px, py) {
  const rx = px - b.x, ry = py - b.y;
  return { x: b.vx - b.av * ry, y: b.vy + b.av * rx };
}

function applyImpulse(b, ix, iy, px, py) {
  if (b.invMass === 0) return;
  b.vx += ix * b.invMass;
  b.vy += iy * b.invMass;
  const rx = px - b.x, ry = py - b.y;
  b.av += (rx * iy - ry * ix) * b.invInertia;
  b.asleep = false;
  b.sleepTime = 0;
}

// ---------- collision detection ----------

function collideCircleCircle(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const r = a.shape.r + b.shape.r;
  const d2 = dx * dx + dy * dy;
  if (d2 >= r * r || d2 === 0) return null;
  const d = Math.sqrt(d2);
  const nx = dx / d, ny = dy / d;
  return {
    a, b, nx, ny,
    points: [{ x: a.x + nx * a.shape.r, y: a.y + ny * a.shape.r, depth: r - d }],
  };
}

function collideCircleBox(circle, box, flip) {
  const c = Math.cos(box.angle), s = Math.sin(box.angle);
  const dx = circle.x - box.x, dy = circle.y - box.y;
  const lx = dx * c + dy * s;
  const ly = -dx * s + dy * c;
  const { hw, hh } = box.shape;
  const qx = clamp(lx, -hw, hw), qy = clamp(ly, -hh, hh);
  let nx, ny, depth, px, py;
  if (qx === lx && qy === ly) {
    // centre inside the box: push out along the shallowest axis
    const ox = hw - Math.abs(lx), oy = hh - Math.abs(ly);
    if (ox < oy) { nx = lx >= 0 ? 1 : -1; ny = 0; depth = ox + circle.shape.r; px = box.x + (lx >= 0 ? hw : -hw) * c; py = box.y + (lx >= 0 ? hw : -hw) * s; }
    else { nx = 0; ny = ly >= 0 ? 1 : -1; depth = oy + circle.shape.r; px = box.x - (ly >= 0 ? hh : -hh) * s; py = box.y + (ly >= 0 ? hh : -hh) * c; }
    const wx = nx * c - ny * s, wy = nx * s + ny * c;
    nx = wx; ny = wy;
  } else {
    const ex = lx - qx, ey = ly - qy;
    const d2 = ex * ex + ey * ey;
    if (d2 >= circle.shape.r * circle.shape.r) return null;
    const d = Math.sqrt(d2) || 1e-9;
    const lnx = ex / d, lny = ey / d;
    nx = lnx * c - lny * s; ny = lnx * s + lny * c;
    depth = circle.shape.r - d;
    px = box.x + qx * c - qy * s;
    py = box.y + qx * s + qy * c;
  }
  // normal must point from a to b
  if (flip) return { a: box, b: circle, nx, ny, points: [{ x: px, y: py, depth }] };
  return { a: circle, b: box, nx: -nx, ny: -ny, points: [{ x: px, y: py, depth }] };
}

function boxAxes(b) {
  const c = Math.cos(b.angle), s = Math.sin(b.angle);
  return [{ x: c, y: s }, { x: -s, y: c }];
}

function projectBox(b, axis) {
  const [u, v] = boxAxes(b);
  const r = Math.abs(axis.x * u.x + axis.y * u.y) * b.shape.hw +
            Math.abs(axis.x * v.x + axis.y * v.y) * b.shape.hh;
  const centre = b.x * axis.x + b.y * axis.y;
  return [centre - r, centre + r];
}

function faceVertices(b, axisIndex, sign) {
  // returns the two world vertices of the face whose outward normal is
  // sign * axes[axisIndex]
  const [u, v] = boxAxes(b);
  const { hw, hh } = b.shape;
  const n = axisIndex === 0 ? u : v;
  const t = axisIndex === 0 ? v : u;
  const half = axisIndex === 0 ? hw : hh;
  const tHalf = axisIndex === 0 ? hh : hw;
  const cx = b.x + n.x * half * sign, cy = b.y + n.y * half * sign;
  return [
    { x: cx - t.x * tHalf, y: cy - t.y * tHalf },
    { x: cx + t.x * tHalf, y: cy + t.y * tHalf },
  ];
}

function clipSegment(points, nx, ny, offset) {
  const out = [];
  const d0 = points[0].x * nx + points[0].y * ny - offset;
  const d1 = points[1].x * nx + points[1].y * ny - offset;
  if (d0 <= 0) out.push(points[0]);
  if (d1 <= 0) out.push(points[1]);
  if (d0 * d1 < 0) {
    const t = d0 / (d0 - d1);
    out.push({ x: points[0].x + (points[1].x - points[0].x) * t, y: points[0].y + (points[1].y - points[0].y) * t });
  }
  return out;
}

function collideBoxBox(a, b) {
  const axesA = boxAxes(a), axesB = boxAxes(b);
  let best = null;
  const test = (axis, owner, index) => {
    const [minA, maxA] = projectBox(a, axis);
    const [minB, maxB] = projectBox(b, axis);
    const overlap = Math.min(maxA, maxB) - Math.max(minA, minB);
    if (overlap <= 0) return false;
    if (!best || overlap < best.overlap) best = { overlap, axis, owner, index };
    return true;
  };
  for (let i = 0; i < 2; i++) if (!test(axesA[i], 'a', i)) return null;
  for (let i = 0; i < 2; i++) if (!test(axesB[i], 'b', i)) return null;

  const ref = best.owner === 'a' ? a : b;
  const inc = best.owner === 'a' ? b : a;
  // normal from ref to inc
  let nx = best.axis.x, ny = best.axis.y;
  const dx = inc.x - ref.x, dy = inc.y - ref.y;
  if (dx * nx + dy * ny < 0) { nx = -nx; ny = -ny; }
  const sign = (nx * best.axis.x + ny * best.axis.y) >= 0 ? 1 : -1;
  const refFace = faceVertices(ref, best.index, sign);
  const refTangent = { x: -ny, y: nx };
  // incident face: the face of inc most anti-parallel to the normal
  const incAxes = boxAxes(inc);
  let incIndex = 0, incSign = 1, worst = Infinity;
  for (let i = 0; i < 2; i++) {
    for (const s of [1, -1]) {
      const d = (incAxes[i].x * s) * nx + (incAxes[i].y * s) * ny;
      if (d < worst) { worst = d; incIndex = i; incSign = s; }
    }
  }
  let clipped = faceVertices(inc, incIndex, incSign);
  const refOff = refFace[0].x * nx + refFace[0].y * ny;
  const t0 = refFace[0].x * refTangent.x + refFace[0].y * refTangent.y;
  const t1 = refFace[1].x * refTangent.x + refFace[1].y * refTangent.y;
  clipped = clipSegment(clipped, refTangent.x, refTangent.y, Math.max(t0, t1));
  if (clipped.length < 2) return null;
  clipped = clipSegment(clipped, -refTangent.x, -refTangent.y, -Math.min(t0, t1));
  if (clipped.length < 2) return null;
  const points = [];
  for (const p of clipped) {
    const depth = refOff - (p.x * nx + p.y * ny);
    if (depth >= -0.5) points.push({ x: p.x, y: p.y, depth: Math.max(0, depth) });
  }
  if (!points.length) return null;
  if (best.owner === 'a') return { a, b, nx, ny, points };
  return { a, b, nx: -nx, ny: -ny, points };
}

export function collide(a, b) {
  if (a.invMass === 0 && b.invMass === 0) return null;
  const ka = a.shape.kind, kb = b.shape.kind;
  if (ka === 'circle' && kb === 'circle') return collideCircleCircle(a, b);
  if (ka === 'circle') return collideCircleBox(a, b, false);
  if (kb === 'circle') return collideCircleBox(b, a, true);
  return collideBoxBox(a, b);
}

// ---------- world ----------

export function makeWorld() {
  return {
    bodies: [],
    joints: [], // {a, b, ax, ay, bx, by} anchor points in local space
    gravity: 1500, // px / s^2
    contacts: [],
    impactEvents: [],
    time: 0,
  };
}

export function addPin(world, a, b, wx, wy) {
  const toLocal = (body) => {
    const c = Math.cos(body.angle), s = Math.sin(body.angle);
    const dx = wx - body.x, dy = wy - body.y;
    return { x: dx * c + dy * s, y: -dx * s + dy * c };
  };
  const la = toLocal(a), lb = toLocal(b);
  const joint = { a, b, ax: la.x, ay: la.y, bx: lb.x, by: lb.y };
  world.joints.push(joint);
  return joint;
}

function anchorWorld(body, lx, ly) {
  const c = Math.cos(body.angle), s = Math.sin(body.angle);
  return { x: body.x + lx * c - ly * s, y: body.y + lx * s + ly * c };
}

export function jointAnchor(joint) {
  const pa = anchorWorld(joint.a, joint.ax, joint.ay);
  const pb = anchorWorld(joint.b, joint.bx, joint.by);
  return { x: (pa.x + pb.x) / 2, y: (pa.y + pb.y) / 2 };
}

function solvePin(joint, dt) {
  const { a, b } = joint;
  const pa = anchorWorld(a, joint.ax, joint.ay);
  const pb = anchorWorld(b, joint.bx, joint.by);
  const va = pointVel(a, pa.x, pa.y);
  const vb = pointVel(b, pb.x, pb.y);
  const errX = pb.x - pa.x, errY = pb.y - pa.y;
  const bias = 0.25 / dt;
  const rvx = (vb.x - va.x) + errX * bias;
  const rvy = (vb.y - va.y) + errY * bias;
  const rax = pa.x - a.x, ray = pa.y - a.y;
  const rbx = pb.x - b.x, rby = pb.y - b.y;
  const kxx = a.invMass + b.invMass + a.invInertia * ray * ray + b.invInertia * rby * rby;
  const kyy = a.invMass + b.invMass + a.invInertia * rax * rax + b.invInertia * rbx * rbx;
  const kxy = -a.invInertia * rax * ray - b.invInertia * rbx * rby;
  const det = kxx * kyy - kxy * kxy;
  if (Math.abs(det) < 1e-12) return;
  const ix = -(kyy * rvx - kxy * rvy) / det;
  const iy = -(kxx * rvy - kxy * rvx) / det;
  applyImpulse(a, -ix, -iy, pa.x, pa.y);
  applyImpulse(b, ix, iy, pb.x, pb.y);
}

function prepareContact(contact, dt) {
  const { a, b } = contact;
  contact.friction = Math.sqrt(a.friction * b.friction);
  contact.restitution = Math.max(a.restitution, b.restitution);
  for (const p of contact.points) {
    p.rax = p.x - a.x; p.ray = p.y - a.y;
    p.rbx = p.x - b.x; p.rby = p.y - b.y;
    const ran = p.rax * contact.ny - p.ray * contact.nx;
    const rbn = p.rbx * contact.ny - p.rby * contact.nx;
    const kn = a.invMass + b.invMass + a.invInertia * ran * ran + b.invInertia * rbn * rbn;
    p.massNormal = kn > 0 ? 1 / kn : 0;
    const rat = p.rax * contact.nx + p.ray * contact.ny;
    const rbt = p.rbx * contact.nx + p.rby * contact.ny;
    const kt = a.invMass + b.invMass + a.invInertia * rat * rat + b.invInertia * rbt * rbt;
    p.massTangent = kt > 0 ? 1 / kt : 0;
    const va = pointVel(a, p.x, p.y);
    const vb = pointVel(b, p.x, p.y);
    const vn0 = (vb.x - va.x) * contact.nx + (vb.y - va.y) * contact.ny;
    const slop = 0.4;
    // Baumgarte positional bias, clamped so a deep first contact after a
    // fast fall separates firmly instead of popping like a firecracker.
    p.bias = Math.min(320, (0.22 / dt) * Math.max(0, p.depth - slop));
    p.restBias = vn0 < -140 ? -contact.restitution * vn0 : 0;
    p.vn0 = vn0;
    p.normalImpulse = 0;
    p.tangentImpulse = 0;
  }
}

function solveContact(contact) {
  const { a, b, nx, ny } = contact;
  const tx = -ny, ty = nx;
  for (const p of contact.points) {
    // normal impulse (accumulated, clamped >= 0)
    let va = pointVel(a, p.x, p.y);
    let vb = pointVel(b, p.x, p.y);
    const vn = (vb.x - va.x) * nx + (vb.y - va.y) * ny;
    let lambda = p.massNormal * (-(vn - p.bias - p.restBias));
    const old = p.normalImpulse;
    p.normalImpulse = Math.max(0, old + lambda);
    lambda = p.normalImpulse - old;
    applyImpulse(a, -lambda * nx, -lambda * ny, p.x, p.y);
    applyImpulse(b, lambda * nx, lambda * ny, p.x, p.y);
    // friction impulse (accumulated, clamped by mu * normal)
    va = pointVel(a, p.x, p.y);
    vb = pointVel(b, p.x, p.y);
    const vt = (vb.x - va.x) * tx + (vb.y - va.y) * ty;
    let lt = p.massTangent * (-vt);
    const maxF = contact.friction * p.normalImpulse;
    const oldT = p.tangentImpulse;
    p.tangentImpulse = clamp(oldT + lt, -maxF, maxF);
    lt = p.tangentImpulse - oldT;
    applyImpulse(a, -lt * tx, -lt * ty, p.x, p.y);
    applyImpulse(b, lt * tx, lt * ty, p.x, p.y);
  }
}

export function stepWorld(world, dt, opts = {}) {
  const substeps = opts.substeps ?? 3;
  const iterations = opts.iterations ?? 12;
  const h = dt / substeps;
  world.impactEvents.length = 0;
  for (let s = 0; s < substeps; s++) {
    // integrate forces
    for (const b of world.bodies) {
      if (b.invMass === 0 || b.asleep) continue;
      b.vy += world.gravity * h;
      b.vx *= 0.9995; b.vy *= 0.9995; b.av *= 0.999;
    }
    if (opts.grab) solveGrab(opts.grab, h);
    if (opts.drive) applyDrive(world, opts.drive, h);
    // detect
    const contacts = [];
    const bodies = world.bodies;
    for (let i = 0; i < bodies.length; i++) {
      for (let j = i + 1; j < bodies.length; j++) {
        const c = collide(bodies[i], bodies[j]);
        if (c) contacts.push(c);
      }
    }
    for (const c of contacts) {
      prepareContact(c, h);
      for (const p of c.points) {
        if (p.vn0 < -220) {
          world.impactEvents.push({ x: p.x, y: p.y, speed: -p.vn0, a: c.a, b: c.b });
        }
      }
    }
    // solve
    for (let it = 0; it < iterations; it++) {
      for (const c of contacts) solveContact(c);
      for (const j of world.joints) solvePin(j, h);
    }
    // integrate positions
    for (const b of world.bodies) {
      if (b.invMass === 0 || b.asleep) continue;
      b.x += b.vx * h;
      b.y += b.vy * h;
      b.angle += b.av * h;
      // sleep bookkeeping
      const speed2 = b.vx * b.vx + b.vy * b.vy;
      if (speed2 < 9 && Math.abs(b.av) < 0.08) {
        b.sleepTime += h;
        if (b.sleepTime > 0.6) { b.asleep = true; b.vx = 0; b.vy = 0; b.av = 0; }
      } else b.sleepTime = 0;
    }
    world.contacts = contacts;
    world.time += h;
  }
  // wake sleepers touched by fast bodies
  for (const c of world.contacts) {
    if (c.a.asleep && !c.b.asleep && (c.b.vx * c.b.vx + c.b.vy * c.b.vy) > 400) { c.a.asleep = false; c.a.sleepTime = 0; }
    if (c.b.asleep && !c.a.asleep && (c.a.vx * c.a.vx + c.a.vy * c.a.vy) > 400) { c.b.asleep = false; c.b.sleepTime = 0; }
  }
}

function solveGrab(grab, dt) {
  const b = grab.body;
  if (!b || b.invMass === 0) return;
  b.asleep = false; b.sleepTime = 0;
  const p = anchorWorld(b, grab.lx, grab.ly);
  const v = pointVel(b, p.x, p.y);
  const stiffness = 14;
  const damping = 2.2;
  let fx = (grab.tx - p.x) * stiffness - v.x * damping;
  let fy = (grab.ty - p.y) * stiffness - v.y * damping;
  const maxF = 900 * b.mass;
  const f = Math.hypot(fx, fy);
  if (f > maxF) { fx = (fx / f) * maxF; fy = (fy / f) * maxF; }
  applyImpulse(b, fx * dt * b.mass * 0.06, fy * dt * b.mass * 0.06, p.x, p.y);
}

function applyDrive(world, drive, dt) {
  // drive: -1 (left), 0, 1 (right). Motor wheels torque toward a target spin.
  for (const b of world.bodies) {
    if (!b.motor || b.invMass === 0) continue;
    const target = drive * 14;
    const diff = target - b.av;
    const torque = clamp(diff * 2.4, -30, 30);
    b.av += torque * dt * 3;
    b.asleep = false; b.sleepTime = 0;
  }
}

export function explode(world, x, y, radius, power) {
  for (const b of world.bodies) {
    if (b.invMass === 0) continue;
    const dx = b.x - x, dy = b.y - y;
    const d = Math.hypot(dx, dy) || 1;
    if (d > radius) continue;
    const fall = 1 - d / radius;
    const imp = power * fall * b.mass;
    applyImpulse(b, (dx / d) * imp, (dy / d) * imp - power * 0.25 * fall * b.mass, b.x, b.y - 4);
    b.av += (dx >= 0 ? 1 : -1) * fall * 2.2;
  }
}

export function removeBody(world, body) {
  world.bodies = world.bodies.filter((b) => b !== body);
  world.joints = world.joints.filter((j) => j.a !== body && j.b !== body);
}

export function bodyAt(world, x, y) {
  // topmost body containing the point (later bodies drawn on top)
  for (let i = world.bodies.length - 1; i >= 0; i--) {
    const b = world.bodies[i];
    if (b.shape.kind === 'circle') {
      if (Math.hypot(x - b.x, y - b.y) <= b.shape.r + 2) return b;
    } else {
      const c = Math.cos(b.angle), s = Math.sin(b.angle);
      const dx = x - b.x, dy = y - b.y;
      const lx = dx * c + dy * s, ly = -dx * s + dy * c;
      if (Math.abs(lx) <= b.shape.hw + 2 && Math.abs(ly) <= b.shape.hh + 2) return b;
    }
  }
  return null;
}

export function overlapping(world, x, y, exclude) {
  const found = [];
  for (const b of world.bodies) {
    if (b === exclude) continue;
    if (bodyAtPoint(b, x, y)) found.push(b);
  }
  return found;
}

function bodyAtPoint(b, x, y) {
  if (b.shape.kind === 'circle') return Math.hypot(x - b.x, y - b.y) <= b.shape.r + 6;
  const c = Math.cos(b.angle), s = Math.sin(b.angle);
  const dx = x - b.x, dy = y - b.y;
  const lx = dx * c + dy * s, ly = -dx * s + dy * c;
  return Math.abs(lx) <= b.shape.hw + 6 && Math.abs(ly) <= b.shape.hh + 6;
}
