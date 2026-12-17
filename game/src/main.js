// Velvet Shadow — browser shell: input, fixed-step loop, HUD, overlays,
// localStorage progress, and ?shot= scenes for the dossier screenshots.
import { newGame, step, throwPebble, tryTakedown, rankFor, clamp } from './state.js';
import { LEVELS } from './levels.js';
import { render } from './render.js';
import { initAudio, sfx, toggleMute } from './audio.js';
import { setupShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const overlay = document.getElementById('overlay');
const $ = (id) => document.getElementById(id);

const params = new URLSearchParams(location.search);
const shotMode = params.get('shot');

let unlocked = Number(localStorage.getItem('velvet-shadow-unlocked') ?? 0);
let best = Number(localStorage.getItem('velvet-shadow-best') ?? 0);
let game = newGame(0);
let mouse = null;
const keys = new Set();
let heartbeatT = 0, guardStepT = 0;

function fmtTime(s) {
  const m = Math.floor(s / 60), ss = Math.floor(s % 60);
  return `${m}:${String(ss).padStart(2, '0')}`;
}

function showOverlay(html) {
  overlay.innerHTML = html ? `<div class="card">${html}</div>` : '';
  overlay.classList.toggle('show', !!html);
  const btn = overlay.querySelector('button');
  if (btn) btn.addEventListener('click', () => { initAudio(); sfx.ui(); btn.dataset.action && actions[btn.dataset.action](); });
}

const actions = {
  start() { game.phase = 'play'; showOverlay(''); },
  next() {
    game = newGame(Math.min(game.levelIndex + 1, LEVELS.length - 1), game.score);
    brief();
  },
  retry() { game = newGame(game.levelIndex, game.score - 0); brief(); },
  again() { game = newGame(0); brief(); },
};

function brief() {
  const def = LEVELS[game.levelIndex];
  $('objective').textContent = def.brief;
  showOverlay(`
    <h1>VELVET <span class="gold">SHADOW</span></h1>
    <h2>${def.name}</h2>
    <p>${def.brief}</p>
    <p>Guards see in amber cones — the cone reddens as suspicion grows.
    Dark <b>☾ shadow</b> tiles and crouching slow detection. Running is loud.
    Throw a pebble to pull a guard away, or take one down silently from behind.</p>
    <p class="keys">WASD move · Shift run · C sneak · Click pebble · E takedown · R restart · M mute</p>
    <button data-action="start">BEGIN THE HEIST</button>`);
}

function endCard() {
  if (game.phase === 'caught') {
    showOverlay(`
      <h2>CAUGHT</h2>
      <p>A guard's hand closes on your collar. The gallery keeps its secret — this time.</p>
      <div class="rows">
        <div><span>Time survived</span><b>${fmtTime(game.time)}</b></div>
        <div><span>Loot</span><b>${game.lootTaken}</b></div>
        <div><span>Score</span><b>${game.score + game.levelScore}</b></div>
      </div>
      <button data-action="retry">TRY AGAIN</button>`);
  } else if (game.phase === 'clear' || game.phase === 'victory') {
    unlocked = Math.max(unlocked, game.levelIndex + 1);
    localStorage.setItem('velvet-shadow-unlocked', String(unlocked));
    if (game.phase === 'victory') {
      best = Math.max(best, game.score);
      localStorage.setItem('velvet-shadow-best', String(best));
    }
    const rank = rankFor(game);
    showOverlay(`
      <h2>${game.phase === 'victory' ? 'THE VELVET SHADOW VANISHES' : 'CLEAN GETAWAY'}</h2>
      <div class="rank">${rank}</div>
      <div class="rows">
        <div><span>Level score</span><b>${game.levelScore}</b></div>
        <div><span>Time</span><b>${fmtTime(game.time)}</b></div>
        <div><span>Loot lifted</span><b>${game.lootTaken}</b></div>
        <div><span>Silent takedowns</span><b>${game.takedowns}</b></div>
        <div><span>Spotted</span><b>${game.spotted ? 'yes' : 'never'}</b></div>
        <div><span>Total score</span><b>${game.score}</b></div>
        ${game.phase === 'victory' ? `<div><span>Best total</span><b>${best}</b></div>` : ''}
      </div>
      <button data-action="${game.phase === 'victory' ? 'again' : 'next'}">${game.phase === 'victory' ? 'STEAL AGAIN' : 'NEXT HEIST'}</button>`);
  }
}

function readInput() {
  let mx = 0, my = 0;
  if (keys.has('a') || keys.has('arrowleft')) mx -= 1;
  if (keys.has('d') || keys.has('arrowright')) mx += 1;
  if (keys.has('w') || keys.has('arrowup')) my -= 1;
  if (keys.has('s') || keys.has('arrowdown')) my += 1;
  return {
    mx, my,
    sneak: keys.has('c') || keys.has('control'),
    run: keys.has('shift'),
  };
}

function handleEvents(events) {
  for (const e of events) {
    if (e === 'step') sfx.step();
    else if (e === 'step-loud') sfx.stepLoud();
    else if (e === 'step-soft') sfx.stepSoft();
    else if (e === 'pebble') sfx.pebble();
    else if (e === 'gem') sfx.gem();
    else if (e === 'loot') sfx.loot();
    else if (e === 'spotted') sfx.spotted();
    else if (e === 'alarm') sfx.alarm();
    else if (e === 'caught') { sfx.caught(); endCard(); }
    else if (e === 'clear') { sfx.clear(); endCard(); }
  }
}

function updateHud() {
  $('h-level').textContent = `${game.levelIndex + 1} / ${LEVELS.length}`;
  $('h-score').textContent = String(game.score + (game.phase === 'clear' || game.phase === 'victory' ? 0 : game.levelScore));
  $('h-time').textContent = fmtTime(game.time);
  $('h-pebbles').textContent = '●'.repeat(game.pebbles) + '○'.repeat(Math.max(0, 6 - game.pebbles));
  const meter = Math.max(0, ...game.guards.map((g) => g.meter), ...game.cameras.map((c) => c.meter));
  $('eye-fill').style.width = `${Math.round(meter * 100)}%`;
  $('eye-icon').textContent = meter > 0.85 ? '!!' : meter > 0.4 ? '!' : meter > 0.05 ? '?' : '◉';
  if (game.phase === 'play') {
    $('objective').textContent = game.gemTaken
      ? 'Gem in hand — reach the EXIT unseen.'
      : LEVELS[game.levelIndex].brief;
  }
  return meter;
}

let last = performance.now(), acc = 0;
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  acc += dt;
  const STEP = 1 / 60;
  while (acc >= STEP) {
    acc -= STEP;
    if (game.phase === 'play') {
      step(game, readInput(), STEP);
      handleEvents(game.events);
    } else {
      game.time += STEP; // keep cones sweeping behind overlays
      for (const cam of game.cameras) cam.facing = cam.base + Math.sin(game.time * 0.55 + cam.phase) * cam.sweep;
    }
  }
  const meter = updateHud();
  if (game.phase === 'play') {
    heartbeatT -= dt;
    if (meter > 0.35 && heartbeatT <= 0) { sfx.heartbeat(60 + meter * 70); heartbeatT = 60 / (60 + meter * 70); }
    guardStepT -= dt;
    if (guardStepT <= 0) {
      guardStepT = 0.42;
      const near = Math.min(...game.guards.filter((g) => g.state !== 'down')
        .map((g) => Math.hypot(g.x - game.player.x, g.y - game.player.y)), 9999);
      if (near < 320) sfx.guardStep(clamp(1 - near / 320, 0.08, 1));
    }
  }
  render(ctx, game, mouse);
}

addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  initAudio();
  keys.add(k);
  if (k === 'm') toggleMute();
  if (k === 'r' && game.phase !== 'brief') actions.retry();
  if (k === 'e' && game.phase === 'play' && tryTakedown(game)) sfx.takedown();
  if ((k === 'enter' || k === ' ') && game.phase === 'brief') actions.start();
  else if ((k === 'enter' || k === ' ') && (game.phase === 'clear')) actions.next();
  else if ((k === 'enter' || k === ' ') && game.phase === 'caught') actions.retry();
  else if ((k === 'enter' || k === ' ') && game.phase === 'victory') actions.again();
});
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));

function canvasPos(e) {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left) * (canvas.width / r.width), y: (e.clientY - r.top) * (canvas.height / r.height) };
}
canvas.addEventListener('mousemove', (e) => { mouse = canvasPos(e); });
canvas.addEventListener('mouseleave', () => { mouse = null; });
canvas.addEventListener('click', (e) => {
  initAudio();
  if (game.phase !== 'play') return;
  const pos = canvasPos(e);
  if (throwPebble(game, pos.x, pos.y)) sfx.throwWhoosh();
});

// Screenshot scenes for the dossier: deterministic staged moments.
if (shotMode) {
  game = setupShot(shotMode, newGame, step);
  if (shotMode === 'start') brief();
  else showOverlay('');
  if (shotMode === 'clear') endCard();
  render(ctx, game, shotMode === 'play' ? { x: game.player.x + 150, y: game.player.y - 60 } : null);
  updateHud();
} else {
  brief();
}
requestAnimationFrame(frame);
