// Velvet Shadow — rule tests. Run: node --test test/state.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  newGame, step, parseLevel, hasLineOfSight, visibility, tileAt,
  throwPebble, tryTakedown, tileCenter, rankFor,
} from '../game/src/state.js';
import { LEVELS } from '../game/src/levels.js';

const idle = { mx: 0, my: 0, sneak: false, run: false };
const run = (g, sec, input = idle) => { for (let t = 0; t < sec; t += 1 / 60) step(g, input, 1 / 60); return g; };
const play = (i = 0) => { const g = newGame(i); g.phase = 'play'; return g; };

test('every level parses with start, gem, exit, loot and sane patrols', () => {
  for (let i = 0; i < LEVELS.length; i++) {
    const g = newGame(i);
    assert.ok(g.level.start && g.level.gem && g.level.exit, `level ${i} spawns`);
    assert.ok(g.level.loot.length >= 2);
    assert.ok(g.guards.length >= 3);
    for (const guard of g.guards) {
      assert.ok(guard.patrol.length >= 2);
      for (const wp of guard.patrol) assert.notEqual(tileAt(g.level, wp.x, wp.y), 'wall');
    }
    assert.notEqual(tileAt(g.level, g.level.gem.x, g.level.gem.y), 'wall');
    assert.notEqual(tileAt(g.level, g.level.exit.x, g.level.exit.y), 'wall');
  }
});

test('walls and crates block line of sight, open floor does not', () => {
  const level = parseLevel(LEVELS[0]);
  const a = tileCenter(1, 1), b = tileCenter(6, 1);
  assert.equal(hasLineOfSight(level, a, b), true);
  const throughWall = tileCenter(14, 1); // wall column at x=13
  assert.equal(hasLineOfSight(level, a, throughWall), false);
});

test('vision cone: facing matters, shadow and sneaking hide you', () => {
  const g = play(0);
  const guard = g.guards[0];
  guard.x = tileCenter(5, 10).x; guard.y = tileCenter(5, 10).y; guard.facing = 0;
  g.player.x = tileCenter(8, 10).x; g.player.y = tileCenter(8, 10).y;
  g.player.sneaking = false; g.player.running = false;
  const lit = visibility(g.level, guard, g.player);
  assert.ok(lit > 0.2, `lit visibility ${lit}`);
  guard.facing = Math.PI; // back turned, beyond peripheral range
  assert.equal(visibility(g.level, guard, g.player), 0);
  guard.facing = 0;
  g.player.sneaking = true;
  assert.ok(visibility(g.level, guard, g.player) < lit);
  // shadow tile at (4,1)-(5,2) area of level 1
  guard.x = tileCenter(2, 1).x; guard.y = tileCenter(2, 1).y; guard.facing = 0;
  g.player.x = tileCenter(5, 1).x; g.player.y = tileCenter(5, 1).y; g.player.sneaking = false;
  assert.equal(tileAt(g.level, g.player.x, g.player.y), 'shadow');
  const shadowed = visibility(g.level, guard, g.player);
  g.player.x = tileCenter(4, 1).x;
  assert.ok(shadowed < visibility(g.level, guard, g.player));
});

test('detection fills, guard chases, breaking sight leads to search', () => {
  const g = play(0);
  const guard = g.guards[0];
  for (const other of g.guards.slice(1)) other.state = 'down'; // isolate
  guard.x = tileCenter(5, 10).x; guard.y = tileCenter(5, 10).y; guard.facing = 0;
  guard.patrol = [{ x: guard.x, y: guard.y }]; guard.wp = 0; guard.pause = 99;
  g.player.x = tileCenter(7, 10).x; g.player.y = tileCenter(7, 10).y;
  run(g, 1.1);
  assert.equal(guard.state, 'chase');
  assert.equal(g.spotted, true);
  // break line of sight far away: guard runs to last seen, then searches
  g.player.x = tileCenter(26, 1).x; g.player.y = tileCenter(26, 1).y;
  run(g, 8);
  assert.ok(['search', 'patrol'].includes(guard.state), `state ${guard.state}`);
  assert.notEqual(g.phase, 'caught');
});

test('running is heard, sneaking is silent', () => {
  const g = play(0);
  const guard = g.guards[0];
  guard.x = g.player.x + 90; guard.y = g.player.y; guard.facing = Math.PI;
  guard.patrol = [{ x: guard.x, y: guard.y }]; guard.wp = 0; guard.pause = 99;
  run(g, 0.6, { mx: 0, my: 1, sneak: true, run: false });
  assert.equal(guard.state, 'patrol');
  run(g, 0.6, { mx: 0, my: -1, sneak: false, run: true });
  assert.equal(guard.state, 'suspicious');
});

test('pebble distracts guards to investigate the landing spot', () => {
  const g = play(0);
  const guard = g.guards[0];
  guard.x = g.player.x + 130; guard.y = g.player.y; guard.facing = 0;
  assert.equal(throwPebble(g, g.player.x + 160, g.player.y + 40), true);
  assert.equal(g.pebbles, 5);
  run(g, 1.2);
  assert.equal(guard.state, 'investigate');
  assert.ok(Math.abs(guard.target.x - (g.player.x + 160)) < 2);
});

test('takedown only from behind an unaware guard', () => {
  const g = play(0);
  const guard = g.guards[0];
  guard.x = tileCenter(10, 10).x; guard.y = tileCenter(10, 10).y; guard.facing = 0;
  g.player.x = guard.x - 26; g.player.y = guard.y; // behind
  assert.equal(tryTakedown(g), true);
  assert.equal(guard.state, 'down');
  assert.equal(g.takedowns, 1);
  const g2 = play(0);
  const guard2 = g2.guards[0];
  guard2.x = tileCenter(10, 10).x; guard2.y = tileCenter(10, 10).y; guard2.facing = 0;
  guard2.meter = 0.9; guard2.state = 'suspicious';
  g2.player.x = guard2.x + 26; g2.player.y = guard2.y; // in front, alert
  assert.equal(tryTakedown(g2), false);
});

test('gem then exit clears the level with ghost bonus when unseen', () => {
  const g = play(0);
  g.player.x = g.level.gem.x; g.player.y = g.level.gem.y;
  run(g, 0.1);
  assert.equal(g.gemTaken, true);
  g.player.x = g.level.exit.x; g.player.y = g.level.exit.y;
  run(g, 0.1);
  assert.equal(g.phase, 'clear');
  assert.ok(g.levelScore >= 500 + 600, `score ${g.levelScore}`);
  assert.equal(rankFor(g), 'GHOST');
});

test('exit does nothing before the gem is taken', () => {
  const g = play(0);
  g.player.x = g.level.exit.x; g.player.y = g.level.exit.y;
  run(g, 0.5);
  assert.equal(g.phase, 'play');
});

test('camera alarm sends guards to investigate the player', () => {
  const g = play(1);
  const cam = g.cameras[0];
  cam.base = Math.PI / 2; cam.sweep = 0; cam.phase = 0;
  g.player.x = cam.x; g.player.y = cam.y + 90;
  g.player.sneaking = false; g.player.running = true;
  run(g, 3);
  assert.equal(g.spotted, true);
  assert.ok(g.guards.some((x) => x.state === 'investigate' || x.state === 'chase'));
});

test('guards patrol and the simulation stays stable for 60 seconds', () => {
  for (let i = 0; i < LEVELS.length; i++) {
    const g = play(i);
    g.player.x = tileCenter(1, 16).x; g.player.y = tileCenter(1, 16).y;
    const before = g.guards.map((x) => ({ x: x.x, y: x.y }));
    run(g, 60, { mx: 0, my: 0, sneak: true, run: false });
    assert.ok(['play', 'caught'].includes(g.phase));
    const moved = g.guards.some((x, j) => Math.hypot(x.x - before[j].x, x.y - before[j].y) > 40);
    assert.ok(moved, `level ${i} guards patrol`);
    for (const x of g.guards) assert.ok(Number.isFinite(x.x) && Number.isFinite(x.y));
  }
});

test('player cannot walk through walls', () => {
  const g = play(0);
  g.player.x = tileCenter(1, 10).x; g.player.y = tileCenter(1, 10).y;
  run(g, 2, { mx: -1, my: 0, sneak: false, run: true });
  assert.ok(g.player.x > 34, `x=${g.player.x}`);
  assert.notEqual(tileAt(g.level, g.player.x, g.player.y), 'wall');
});
