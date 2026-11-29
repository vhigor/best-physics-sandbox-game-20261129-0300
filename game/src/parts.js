// parts.js — the build palette of Fulcrum Foundry: materials and the part
// catalogue the toolbar offers. A part spec knows its shape, its default
// material behaviour, and how to stamp a fresh physics body from it.

import { makeBody } from './physics.js';

export const MATERIALS = {
  wood:   { name: 'Wood',   density: 1.0, friction: 0.65, restitution: 0.12, blurb: 'light, grippy, forgiving' },
  steel:  { name: 'Steel',  density: 2.6, friction: 0.45, restitution: 0.05, blurb: 'heavy beams that stay put' },
  rubber: { name: 'Rubber', density: 0.8, friction: 0.9,  restitution: 0.62, blurb: 'bouncy and grippy' },
  ice:    { name: 'Ice',    density: 0.7, friction: 0.05, restitution: 0.2,  blurb: 'slides almost forever' },
};

export const PARTS = {
  crate: {
    name: 'Crate', icon: 'crate',
    shape: { kind: 'box', hw: 23, hh: 23 },
    blurb: 'stack them, topple them',
  },
  block: {
    name: 'Block', icon: 'block',
    shape: { kind: 'box', hw: 34, hh: 17 },
    blurb: 'a wide, steady brick',
  },
  plank: {
    name: 'Plank', icon: 'plank',
    shape: { kind: 'box', hw: 74, hh: 8 },
    blurb: 'bridges, ramps, levers',
  },
  beam: {
    name: 'Beam', icon: 'beam',
    shape: { kind: 'box', hw: 118, hh: 11 },
    blurb: 'long span, serious weight',
  },
  ball: {
    name: 'Ball', icon: 'ball',
    shape: { kind: 'circle', r: 17 },
    blurb: 'rolls into trouble',
  },
  boulder: {
    name: 'Boulder', icon: 'boulder',
    shape: { kind: 'circle', r: 30 },
    blurb: 'a rolling wrecking ball',
  },
  wheel: {
    name: 'Wheel', icon: 'wheel',
    shape: { kind: 'circle', r: 22 },
    motor: true,
    blurb: 'pin it on, drive with A/D',
  },
  barrel: {
    name: 'Barrel', icon: 'barrel',
    shape: { kind: 'box', hw: 17, hh: 24 },
    explosive: true,
    blurb: 'click it to detonate',
  },
};

export function spawnPart(partId, materialId, x, y, angle) {
  const part = PARTS[partId];
  const mat = MATERIALS[materialId] ?? MATERIALS.wood;
  const body = makeBody({
    shape: part.shape,
    x, y, angle,
    density: mat.density,
    friction: mat.friction,
    restitution: mat.restitution,
    material: materialId,
    kind: partId,
    motor: !!part.motor,
    placed: true,
  });
  body.explosive = !!part.explosive;
  return body;
}

export function terrainBox(x, y, hw, hh, angle = 0, kind = 'stone') {
  return makeBody({
    shape: { kind: 'box', hw, hh },
    x, y, angle,
    static: true,
    friction: 0.8,
    restitution: 0.05,
    material: kind,
    kind: 'terrain',
    fixture: true,
  });
}

export function fixtureBody(spec) {
  const body = makeBody({ ...spec, fixture: true });
  body.explosive = !!spec.explosive;
  return body;
}
