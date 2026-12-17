// Velvet Shadow — pure game state and rules. No DOM, no canvas: the same
// code the browser runs is unit-tested in Node (test/state.test.mjs).
import { TILE, COLS, ROWS, PLAYER, GUARD, CAMERA, LIGHT, SCORE } from './config.js';
import { LEVELS } from './levels.js';

export const tileCenter = (tx, ty) => ({ x: (tx + 0.5) * TILE, y: (ty + 0.5) * TILE });
export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}
export function turnToward(current, target, maxStep) {
  const d = angleDiff(target, current);
  return current + clamp(d, -maxStep, maxStep);
}

// Parse an ASCII level into tiles + entity spawns.
export function parseLevel(def) {
  const tiles = [];
  let start = null, gem = null, exit = null;
  const loot = [];
  for (let y = 0; y < ROWS; y++) {
    const row = [];
    for (let x = 0; x < COLS; x++) {
      const ch = def.map[y][x];
      row.push(ch === '#' ? 'wall' : ch === 'c' ? 'crate' : ch === 's' ? 'shadow' : 'floor');
      if (ch === 'P') start = tileCenter(x, y);
      if (ch === 'G') gem = tileCenter(x, y);
      if (ch === 'X') exit = tileCenter(x, y);
      if (ch === 'L') loot.push({ ...tileCenter(x, y), taken: false });
    }
    tiles.push(row);
  }
  return { tiles, start, gem, exit, loot };
}

export function tileAt(level, x, y) {
  const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
  if (tx < 0 || ty < 0 || tx >= COLS || ty >= ROWS) return 'wall';
  return level.tiles[ty][tx];
}
export const blocksSight = (t) => t === 'wall' || t === 'crate';
export const blocksMove = (t) => t === 'wall' || t === 'crate';

// Line of sight by sampling every quarter tile: walls and crates occlude.
export function hasLineOfSight(level, a, b) {
  const d = dist(a, b);
  const steps = Math.max(1, Math.ceil(d / (TILE / 4)));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    if (blocksSight(tileAt(level, a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t))) return false;
  }
  return true;
}

// How visible is the player to one watcher? 0 = unseen, else a strength
// that scales the detection meter (closer, centred, lit, fast = stronger).
export function visibility(level, watcher, player, opts = {}) {
  const range = opts.range ?? GUARD.viewRange;
  const half = opts.halfAngle ?? GUARD.viewHalfAngle;
  const d = dist(watcher, player);
  if (d > range) return 0;
  const ang = Math.atan2(player.y - watcher.y, player.x - watcher.x);
  const off = Math.abs(angleDiff(ang, watcher.facing));
  const peripheral = d <= GUARD.peripheralRange && !opts.camera;
  if (off > half && !peripheral) return 0;
  if (!hasLineOfSight(level, watcher, player)) return 0;
  let strength = 1 - d / range;                    // closer is clearer
  strength *= peripheral && off > half ? 0.45 : 1 - 0.45 * (off / half);
  if (tileAt(level, player.x, player.y) === 'shadow') strength *= LIGHT.shadowDetectScale;
  if (player.sneaking) strength *= LIGHT.sneakDetectScale;
  if (player.running) strength *= LIGHT.runDetectScale;
  return clamp(strength, 0, 1.2);
}

export function makeGuard(def) {
  const pts = def.patrol.map(([x, y]) => tileCenter(x, y));
  return {
    x: pts[0].x, y: pts[0].y, facing: def.facing ?? 0,
    patrol: pts, wp: 1 % pts.length, pause: 0,
    state: 'patrol', // patrol | suspicious | investigate | chase | search | down
    meter: 0, lastSeen: null, target: null, searchT: 0, lookT: 0,
    walkPhase: Math.random() * 6.28, heardAt: 0,
  };
}
export function makeCamera(def) {
  const p = tileCenter(def.at[0], def.at[1]);
  return { ...p, base: def.base, sweep: def.sweep, facing: def.base, meter: 0, phase: Math.random() * 6.28 };
}

export function newGame(levelIndex = 0, carryScore = 0) {
  const def = LEVELS[levelIndex];
  const level = parseLevel(def);
  return {
    levelIndex, def, level,
    player: { ...level.start, facing: 0, sneaking: false, running: false, moving: false, walkPhase: 0 },
    guards: def.guards.map(makeGuard),
    cameras: def.cameras.map(makeCamera),
    gemTaken: false, lootTaken: 0, pebbles: PLAYER.pebbles,
    thrown: [], noises: [], floaters: [],
    time: 0, score: carryScore, levelScore: 0,
    spotted: false, maxMeter: 0, takedowns: 0,
    phase: 'brief', // brief | play | caught | clear | victory
    alarm: 0, message: '', messageT: 0, shake: 0,
  };
}

function collide(level, e, r) {
  // Circle vs tile grid, axis separated by caller; here push out of solids.
  const minTx = Math.floor((e.x - r) / TILE), maxTx = Math.floor((e.x + r) / TILE);
  const minTy = Math.floor((e.y - r) / TILE), maxTy = Math.floor((e.y + r) / TILE);
  for (let ty = minTy; ty <= maxTy; ty++) for (let tx = minTx; tx <= maxTx; tx++) {
    if (!blocksMove(tileAt(level, (tx + 0.5) * TILE, (ty + 0.5) * TILE))) continue;
    const cx = clamp(e.x, tx * TILE, (tx + 1) * TILE);
    const cy = clamp(e.y, ty * TILE, (ty + 1) * TILE);
    const dx = e.x - cx, dy = e.y - cy, d2 = dx * dx + dy * dy;
    if (d2 < r * r) {
      if (d2 < 0.001) { e.x = cx + r; continue; }
      const d = Math.sqrt(d2);
      e.x = cx + (dx / d) * r; e.y = cy + (dy / d) * r;
    }
  }
}

export function moveEntity(level, e, vx, vy, dt, r) {
  e.x += vx * dt; collide(level, e, r);
  e.y += vy * dt; collide(level, e, r);
}

// A noise event: guards inside the radius turn toward it (or investigate).
export function emitNoise(game, x, y, radius, investigate) {
  game.noises.push({ x, y, radius, t: 0 });
  for (const g of game.guards) {
    if (g.state === 'down' || g.state === 'chase') continue;
    if (dist(g, { x, y }) <= radius) {
      g.heardAt = game.time;
      if (investigate) { g.state = 'investigate'; g.target = { x, y }; g.searchT = 0; }
      else if (g.state === 'patrol') { g.state = 'suspicious'; g.target = { x, y }; g.lookT = 1.6; }
    }
  }
}

export function throwPebble(game, tx, ty) {
  if (game.pebbles <= 0 || game.phase !== 'play') return false;
  const p = game.player;
  const d = Math.hypot(tx - p.x, ty - p.y);
  const scale = d > PLAYER.pebbleRange ? PLAYER.pebbleRange / d : 1;
  const lx = p.x + (tx - p.x) * scale, ly = p.y + (ty - p.y) * scale;
  game.pebbles--;
  game.thrown.push({ x0: p.x, y0: p.y, x: lx, y: ly, t: 0, landed: false });
  return true;
}

// Silent takedown: only from behind an unaware guard.
export function tryTakedown(game) {
  const p = game.player;
  for (const g of game.guards) {
    if (g.state === 'down' || g.state === 'chase') continue;
    if (dist(p, g) > PLAYER.takedownRange + GUARD.radius) continue;
    const toPlayer = Math.atan2(p.y - g.y, p.x - g.x);
    const behind = Math.abs(angleDiff(toPlayer, g.facing)) > 1.9;
    if (behind || g.meter < 0.25) {
      g.state = 'down'; g.meter = 0;
      game.takedowns++;
      game.levelScore += SCORE.takedown;
      game.floaters.push({ x: g.x, y: g.y - 18, text: `+${SCORE.takedown} silent`, t: 0 });
      return true;
    }
  }
  return false;
}

function guardStep(game, g, dt) {
  const p = game.player;
  if (g.state === 'down') return;
  const vis = visibility(game.level, g, p);
  if (vis > 0) {
    g.meter = clamp(g.meter + vis * GUARD.detectRate * dt, 0, 1);
    g.lastSeen = { x: p.x, y: p.y };
  } else {
    g.meter = clamp(g.meter - GUARD.decayRate * dt, 0, 1);
  }
  game.maxMeter = Math.max(game.maxMeter, g.meter);
  if (g.meter >= 1 && g.state !== 'chase') {
    g.state = 'chase'; game.spotted = true; game.alarm = 1;
    game.message = 'SPOTTED — break line of sight!'; game.messageT = 2.2;
    game.events?.push('spotted');
  }
  if (g.state === 'chase') {
    if (vis > 0) g.lastSeen = { x: p.x, y: p.y };
    const goal = vis > 0 ? p : g.lastSeen;
    if (goal) {
      const ang = Math.atan2(goal.y - g.y, goal.x - g.x);
      g.facing = turnToward(g.facing, ang, 5.2 * dt);
      moveEntity(game.level, g, Math.cos(ang) * GUARD.chaseSpeed, Math.sin(ang) * GUARD.chaseSpeed, dt, GUARD.radius);
      g.walkPhase += dt * 11;
    }
    if (vis === 0 && goal && dist(g, goal) < 16) { g.state = 'search'; g.searchT = GUARD.searchTime; g.meter = 0.55; }
    if (dist(g, p) < GUARD.catchRange && hasLineOfSight(game.level, g, p)) {
      game.phase = 'caught'; game.shake = 1; game.events?.push('caught');
    }
    return;
  }
  if (g.meter > 0.45 && vis > 0) { // stare at the half-seen intruder
    g.facing = turnToward(g.facing, Math.atan2(p.y - g.y, p.x - g.x), 3.4 * dt);
    return;
  }
  if (g.state === 'suspicious') {
    if (g.target) g.facing = turnToward(g.facing, Math.atan2(g.target.y - g.y, g.target.x - g.x), 3.2 * dt);
    g.lookT -= dt;
    if (g.lookT <= 0) g.state = 'patrol';
    return;
  }
  if (g.state === 'investigate' || g.state === 'search') {
    const goal = g.state === 'search' ? null : g.target;
    if (goal && dist(g, goal) > 14) {
      const ang = Math.atan2(goal.y - g.y, goal.x - g.x);
      g.facing = turnToward(g.facing, ang, 4.2 * dt);
      moveEntity(game.level, g, Math.cos(ang) * GUARD.investigateSpeed, Math.sin(ang) * GUARD.investigateSpeed, dt, GUARD.radius);
      g.walkPhase += dt * 9;
    } else {
      g.searchT += dt;
      g.facing += Math.sin(game.time * 1.7 + g.walkPhase) * 1.9 * dt; // look around
      if (g.searchT > (g.state === 'search' ? GUARD.searchTime : 2.4)) { g.state = 'patrol'; g.meter = Math.min(g.meter, 0.3); }
    }
    return;
  }
  // patrol between waypoints, pausing to scan at each
  if (g.pause > 0) {
    g.pause -= dt;
    g.facing += Math.sin(game.time * 1.3 + g.walkPhase) * 1.1 * dt;
    return;
  }
  const wp = g.patrol[g.wp];
  if (dist(g, wp) < 8) {
    g.wp = (g.wp + 1) % g.patrol.length;
    g.pause = GUARD.pauseAtWaypoint;
    return;
  }
  const ang = Math.atan2(wp.y - g.y, wp.x - g.x);
  g.facing = turnToward(g.facing, ang, 3.6 * dt);
  moveEntity(game.level, g, Math.cos(ang) * GUARD.patrolSpeed, Math.sin(ang) * GUARD.patrolSpeed, dt, GUARD.radius);
  g.walkPhase += dt * 7;
}

function cameraStep(game, cam, dt) {
  cam.facing = cam.base + Math.sin(game.time * CAMERA.sweepSpeed + cam.phase) * cam.sweep;
  const vis = visibility(game.level, cam, game.player, { range: CAMERA.viewRange, halfAngle: CAMERA.viewHalfAngle, camera: true });
  if (vis > 0) cam.meter = clamp(cam.meter + vis * CAMERA.detectRate * dt, 0, 1);
  else cam.meter = clamp(cam.meter - GUARD.decayRate * dt, 0, 1);
  game.maxMeter = Math.max(game.maxMeter, cam.meter);
  if (cam.meter >= 1) {
    cam.meter = 0.6; game.spotted = true; game.alarm = 1;
    game.message = 'CAMERA ALARM — guards incoming!'; game.messageT = 2.2;
    game.events?.push('alarm');
    for (const g of game.guards) {
      if (g.state !== 'down') { g.state = 'investigate'; g.target = { x: game.player.x, y: game.player.y }; g.searchT = 0; }
    }
  }
}

// One fixed step of the whole simulation. input: {mx, my, sneak, run}
export function step(game, input, dt) {
  game.events = [];
  if (game.phase !== 'play') return game;
  game.time += dt;
  game.alarm = Math.max(0, game.alarm - dt * 0.25);
  game.messageT = Math.max(0, game.messageT - dt);
  game.shake = Math.max(0, game.shake - dt * 2.4);
  const p = game.player;
  p.sneaking = !!input.sneak;
  p.running = !!input.run && !input.sneak;
  const len = Math.hypot(input.mx, input.my);
  p.moving = len > 0.01;
  if (p.moving) {
    const speed = p.sneaking ? PLAYER.sneakSpeed : p.running ? PLAYER.runSpeed : PLAYER.walkSpeed;
    const vx = (input.mx / len) * speed, vy = (input.my / len) * speed;
    p.facing = Math.atan2(vy, vx);
    moveEntity(game.level, p, vx, vy, dt, PLAYER.radius);
    p.walkPhase += dt * (p.running ? 13 : p.sneaking ? 6 : 9);
    p.stepT = (p.stepT ?? 0) + dt * speed;
    if (p.stepT > 52) { // a footstep lands
      p.stepT = 0;
      game.events.push(p.running ? 'step-loud' : p.sneaking ? 'step-soft' : 'step');
      if (p.running) emitNoise(game, p.x, p.y, PLAYER.runNoise, false);
      else if (!p.sneaking) emitNoise(game, p.x, p.y, PLAYER.walkNoise, false);
    }
  }
  for (const t of game.thrown) {
    t.t += dt * 2.6;
    if (t.t >= 1 && !t.landed) {
      t.landed = true;
      emitNoise(game, t.x, t.y, 150, true);
      game.events.push('pebble');
    }
  }
  game.thrown = game.thrown.filter((t) => t.t < 1.6);
  game.noises = game.noises.filter((n) => (n.t += dt) < 0.55);
  game.floaters = game.floaters.filter((f) => (f.t += dt) < 1.5);
  for (const g of game.guards) guardStep(game, g, dt);
  for (const c of game.cameras) cameraStep(game, c, dt);
  // objectives
  if (!game.gemTaken && dist(p, game.level.gem) < 26) {
    game.gemTaken = true;
    game.levelScore += SCORE.gem;
    game.message = 'Gem secured — reach the exit!'; game.messageT = 2.6;
    game.floaters.push({ x: p.x, y: p.y - 22, text: `+${SCORE.gem} GEM`, t: 0 });
    game.events.push('gem');
  }
  for (const l of game.level.loot) {
    if (!l.taken && dist(p, l) < 24) {
      l.taken = true; game.lootTaken++;
      game.levelScore += SCORE.loot;
      game.floaters.push({ x: l.x, y: l.y - 16, text: `+${SCORE.loot}`, t: 0 });
      game.events.push('loot');
    }
  }
  if (game.gemTaken && dist(p, game.level.exit) < 28) {
    if (!game.spotted) game.levelScore += SCORE.ghostBonus;
    else if (game.maxMeter < 0.5) game.levelScore += SCORE.unseenBonus;
    game.levelScore += Math.max(0, Math.round((SCORE.parSeconds - game.time) * SCORE.timeBonusPerSecond));
    game.score += game.levelScore;
    game.phase = game.levelIndex >= LEVELS.length - 1 ? 'victory' : 'clear';
    game.events.push('clear');
  }
  return game;
}

export function rankFor(game) {
  if (!game.spotted && game.takedowns === 0) return 'GHOST';
  if (!game.spotted) return 'SHADOW';
  if (game.maxMeter < 0.999) return 'UNSEEN';
  return 'LOUD BUT ALIVE';
}
