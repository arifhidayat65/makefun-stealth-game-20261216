// Velvet Shadow — canvas renderer. Lighting is the language: warm lamp
// pools, cold shadow tiles, amber vision cones that redden as a guard's
// suspicion grows. Everything is drawn, no image assets.
import { TILE, COLS, ROWS, VIEW_W, VIEW_H, GUARD, CAMERA } from './config.js';
import { hasLineOfSight, tileAt, clamp } from './state.js';

const PAL = {
  floorA: '#2a3050', floorB: '#262c4a', shadow: '#141a38', shadowEdge: '#1d2650',
  wall: '#454e7d', wallTop: '#5b669c', wallDark: '#333b63',
  crate: '#7a5a34', crateEdge: '#96703f',
  brass: '#c9a24b', gem: '#5fe3c0', exit: '#2e9e6b', loot: '#e3bc5e',
  player: '#20242e', playerTrim: '#c0392b', guard: '#31456e', guardTrim: '#e3bc5e',
};

function hash(x, y) { let h = (x * 374761393 + y * 668265263) ^ 0x5bf03635; h = (h ^ (h >> 13)) * 1274126177; return ((h ^ (h >> 16)) >>> 0) / 4294967295; }

function drawTiles(ctx, game) {
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    const t = game.level.tiles[y][x];
    const px = x * TILE, py = y * TILE;
    if (t === 'wall') {
      ctx.fillStyle = PAL.wallDark; ctx.fillRect(px, py, TILE, TILE);
      ctx.fillStyle = PAL.wall; ctx.fillRect(px + 1, py + 1, TILE - 2, TILE - 6);
      ctx.fillStyle = PAL.wallTop; ctx.fillRect(px + 1, py + 1, TILE - 2, 5);
      ctx.fillStyle = 'rgba(0,0,0,.18)';
      if (hash(x, y) > 0.5) ctx.fillRect(px + 4 + hash(y, x) * 20, py + 12, 7, 3);
      continue;
    }
    ctx.fillStyle = (x + y) % 2 ? PAL.floorA : PAL.floorB;
    ctx.fillRect(px, py, TILE, TILE);
    // marble speckle + grout
    ctx.strokeStyle = 'rgba(10,12,28,.35)'; ctx.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
    if (hash(x * 3, y * 7) > 0.72) {
      ctx.fillStyle = 'rgba(232,228,216,.05)';
      ctx.beginPath(); ctx.arc(px + 6 + hash(x, y) * 22, py + 6 + hash(y, x) * 22, 3.5, 0, 6.29); ctx.fill();
    }
    if (t === 'shadow') {
      ctx.fillStyle = PAL.shadow; ctx.fillRect(px, py, TILE, TILE);
      ctx.strokeStyle = PAL.shadowEdge; ctx.strokeRect(px + 2.5, py + 2.5, TILE - 5, TILE - 5);
      ctx.fillStyle = 'rgba(140,160,255,.10)';
      ctx.font = '11px Georgia'; ctx.fillText('☾', px + 12, py + 21);
    }
    if (t === 'crate') {
      ctx.fillStyle = PAL.crate; ctx.fillRect(px + 2, py + 2, TILE - 4, TILE - 4);
      ctx.strokeStyle = PAL.crateEdge; ctx.lineWidth = 2;
      ctx.strokeRect(px + 4, py + 4, TILE - 8, TILE - 8);
      ctx.beginPath();
      ctx.moveTo(px + 4, py + 4); ctx.lineTo(px + TILE - 4, py + TILE - 4);
      ctx.moveTo(px + TILE - 4, py + 4); ctx.lineTo(px + 4, py + TILE - 4);
      ctx.stroke(); ctx.lineWidth = 1;
    }
  }
}

function conePath(ctx, game, w, range, half) {
  // Raycast fan: the cone stops at walls and crates, like real sight.
  ctx.beginPath();
  ctx.moveTo(w.x, w.y);
  const rays = 36;
  for (let i = 0; i <= rays; i++) {
    const ang = w.facing - half + (2 * half * i) / rays;
    let lo = 0, hi = range;
    for (let s = 0; s < 9; s++) {
      const mid = (lo + hi) / 2;
      const px = w.x + Math.cos(ang) * mid, py = w.y + Math.sin(ang) * mid;
      const t = tileAt(game.level, px, py);
      if (t === 'wall' || t === 'crate') hi = mid; else lo = mid;
    }
    ctx.lineTo(w.x + Math.cos(ang) * lo, w.y + Math.sin(ang) * lo);
  }
  ctx.closePath();
}

function drawCone(ctx, game, w, range, half, meter, camera) {
  conePath(ctx, game, w, range, half);
  const heat = clamp(meter, 0, 1);
  const r = Math.round(240 + heat * 15), g = Math.round(200 - heat * 130), b = Math.round(90 - heat * 55);
  const grad = ctx.createRadialGradient(w.x, w.y, 8, w.x, w.y, range);
  grad.addColorStop(0, `rgba(${r},${g},${b},${camera ? 0.20 : 0.30})`);
  grad.addColorStop(1, `rgba(${r},${g},${b},0.03)`);
  ctx.fillStyle = grad; ctx.fill();
  ctx.strokeStyle = `rgba(${r},${g},${b},.35)`; ctx.stroke();
}

function drawFigure(ctx, e, body, trim, opts = {}) {
  const bob = e.moving === false ? 0 : Math.sin(e.walkPhase ?? 0) * 1.6;
  ctx.save();
  ctx.translate(e.x, e.y);
  ctx.fillStyle = 'rgba(0,0,0,.4)';
  ctx.beginPath(); ctx.ellipse(0, 11, 11, 4.5, 0, 0, 6.29); ctx.fill();
  ctx.rotate(e.facing);
  // legs
  ctx.fillStyle = '#14161f';
  const swing = Math.sin(e.walkPhase ?? 0) * 5;
  ctx.fillRect(-3, -8 + swing * 0.4, 6, 5);
  ctx.fillRect(-3, 3 - swing * 0.4, 6, 5);
  // coat body
  ctx.fillStyle = body;
  ctx.beginPath(); ctx.ellipse(0, bob * 0.3, 12, 10, 0, 0, 6.29); ctx.fill();
  ctx.strokeStyle = trim; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.ellipse(0, bob * 0.3, 12, 10, 0, -0.9, 0.9); ctx.stroke();
  // shoulders + head
  ctx.fillStyle = body;
  ctx.beginPath(); ctx.arc(2, -8, 4.6, 0, 6.29); ctx.arc(2, 8, 4.6, 0, 6.29); ctx.fill();
  ctx.fillStyle = opts.skin ?? '#d9b48c';
  ctx.beginPath(); ctx.arc(3, 0, 6, 0, 6.29); ctx.fill();
  if (opts.hood) { // the thief's hood + red scarf
    ctx.fillStyle = '#14161f';
    ctx.beginPath(); ctx.arc(1.5, 0, 6.6, 0.7, 5.6); ctx.fill();
    ctx.strokeStyle = PAL.playerTrim; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(-1, 0, 6.4, 2.2, 4.1); ctx.stroke();
  } else { // guard cap + brass badge
    ctx.fillStyle = '#1d2c4e';
    ctx.beginPath(); ctx.arc(2.4, 0, 6.2, -1.5, 1.5); ctx.fill();
    ctx.fillStyle = PAL.brass;
    ctx.beginPath(); ctx.arc(6.5, 0, 1.8, 0, 6.29); ctx.fill();
    // flashlight
    ctx.fillStyle = '#222';
    ctx.fillRect(9, 6, 7, 3.4);
    ctx.fillStyle = '#ffe9a8';
    ctx.beginPath(); ctx.arc(16.5, 7.7, 2.1, 0, 6.29); ctx.fill();
  }
  ctx.restore();
}

function drawGuardState(ctx, g, time) {
  if (g.state === 'down') {
    ctx.save(); ctx.translate(g.x, g.y); ctx.rotate(g.facing + 1.2);
    ctx.fillStyle = 'rgba(0,0,0,.4)';
    ctx.beginPath(); ctx.ellipse(0, 6, 16, 6, 0, 0, 6.29); ctx.fill();
    ctx.fillStyle = PAL.guard;
    ctx.beginPath(); ctx.ellipse(0, 0, 15, 9, 0, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#d9b48c';
    ctx.beginPath(); ctx.arc(13, 0, 5.6, 0, 6.29); ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#cfd6f2'; ctx.font = 'bold 13px Georgia'; ctx.textAlign = 'center';
    ctx.fillText('z z', g.x + 14, g.y - 12 + Math.sin(time * 2) * 2);
    ctx.textAlign = 'left';
    return;
  }
  // suspicion / alert glyph + meter arc
  if (g.meter > 0.04 || g.state === 'suspicious' || g.state === 'investigate' || g.state === 'search') {
    const alert = g.state === 'chase';
    ctx.fillStyle = alert ? '#ff4444' : g.meter > 0.45 ? '#ff9a3c' : '#f0c85a';
    ctx.font = 'bold 19px Georgia'; ctx.textAlign = 'center';
    const glyph = alert ? '!' : g.state === 'search' || g.state === 'investigate' ? '?' : g.meter > 0.45 ? '!' : '?';
    const bounce = alert ? Math.abs(Math.sin(time * 9)) * 4 : 0;
    ctx.fillText(glyph, g.x, g.y - 20 - bounce);
    ctx.textAlign = 'left';
    if (g.meter > 0.04 && !alert) {
      ctx.strokeStyle = 'rgba(0,0,0,.55)'; ctx.lineWidth = 3.4;
      ctx.beginPath(); ctx.arc(g.x, g.y, 16, -Math.PI / 2, -Math.PI / 2 + 6.29); ctx.stroke();
      ctx.strokeStyle = g.meter > 0.7 ? '#ff4444' : '#f0c85a';
      ctx.beginPath(); ctx.arc(g.x, g.y, 16, -Math.PI / 2, -Math.PI / 2 + 6.29 * g.meter); ctx.stroke();
      ctx.lineWidth = 1;
    }
  }
}

export function render(ctx, game, mouse) {
  ctx.save();
  if (game.shake > 0) ctx.translate((Math.random() - 0.5) * 9 * game.shake, (Math.random() - 0.5) * 9 * game.shake);
  drawTiles(ctx, game);
  const { level } = game;
  // exit door
  const ex = level.exit;
  const open = game.gemTaken;
  ctx.fillStyle = open ? PAL.exit : '#274a3a';
  ctx.fillRect(ex.x - 15, ex.y - 15, 30, 30);
  ctx.strokeStyle = open ? '#7fe6b2' : '#3f6b55'; ctx.lineWidth = 2.4;
  ctx.strokeRect(ex.x - 15, ex.y - 15, 30, 30);
  ctx.fillStyle = open ? '#eafff2' : '#9fc4ae';
  ctx.font = 'bold 10px Verdana'; ctx.textAlign = 'center';
  ctx.fillText('EXIT', ex.x, ex.y + 3.5);
  if (open) {
    const pulse = 20 + Math.sin(game.time * 4) * 4;
    ctx.strokeStyle = 'rgba(127,230,178,.7)';
    ctx.beginPath(); ctx.arc(ex.x, ex.y, pulse, 0, 6.29); ctx.stroke();
  }
  ctx.textAlign = 'left'; ctx.lineWidth = 1;
  // loot
  for (const l of level.loot) {
    if (l.taken) continue;
    ctx.fillStyle = PAL.loot;
    ctx.save(); ctx.translate(l.x, l.y + Math.sin(game.time * 3 + l.x) * 1.6); ctx.rotate(0.78);
    ctx.fillRect(-5, -5, 10, 10); ctx.restore();
    ctx.fillStyle = 'rgba(227,188,94,.25)';
    ctx.beginPath(); ctx.arc(l.x, l.y, 12, 0, 6.29); ctx.fill();
  }
  // gem on its pedestal
  if (!game.gemTaken) {
    const gm = level.gem;
    ctx.fillStyle = '#3a4166'; ctx.fillRect(gm.x - 11, gm.y + 4, 22, 9);
    ctx.fillStyle = '#525c8f'; ctx.fillRect(gm.x - 13, gm.y + 1, 26, 4);
    const glow = ctx.createRadialGradient(gm.x, gm.y - 6, 2, gm.x, gm.y - 6, 42);
    glow.addColorStop(0, 'rgba(95,227,192,.5)'); glow.addColorStop(1, 'rgba(95,227,192,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(gm.x, gm.y - 6, 42, 0, 6.29); ctx.fill();
    ctx.save(); ctx.translate(gm.x, gm.y - 7 + Math.sin(game.time * 2.4) * 2);
    ctx.fillStyle = PAL.gem;
    ctx.beginPath();
    ctx.moveTo(0, -12); ctx.lineTo(8, -3); ctx.lineTo(0, 11); ctx.lineTo(-8, -3); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.75)';
    ctx.beginPath(); ctx.moveTo(0, -12); ctx.lineTo(4, -3); ctx.lineTo(0, 2); ctx.lineTo(-4, -3); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  // noise rings
  for (const n of game.noises) {
    ctx.strokeStyle = `rgba(201,162,75,${0.5 * (1 - n.t / 0.55)})`;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(n.x, n.y, n.radius * (0.35 + n.t), 0, 6.29); ctx.stroke();
    ctx.lineWidth = 1;
  }
  // vision cones under figures
  for (const cam of game.cameras) drawCone(ctx, game, cam, CAMERA.viewRange, CAMERA.viewHalfAngle, cam.meter, true);
  for (const g of game.guards) if (g.state !== 'down') drawCone(ctx, game, g, GUARD.viewRange, GUARD.viewHalfAngle, g.meter, false);
  // pebble aim + flight
  if (mouse && game.phase === 'play' && game.pebbles > 0) {
    ctx.strokeStyle = 'rgba(232,228,216,.35)'; ctx.setLineDash([4, 6]);
    ctx.beginPath(); ctx.arc(game.player.x, game.player.y, 230, 0, 6.29); ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(201,162,75,.9)';
    ctx.beginPath(); ctx.arc(mouse.x, mouse.y, 7, 0, 6.29); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(mouse.x - 11, mouse.y); ctx.lineTo(mouse.x - 4, mouse.y);
    ctx.moveTo(mouse.x + 4, mouse.y); ctx.lineTo(mouse.x + 11, mouse.y);
    ctx.moveTo(mouse.x, mouse.y - 11); ctx.lineTo(mouse.x, mouse.y - 4);
    ctx.moveTo(mouse.x, mouse.y + 4); ctx.lineTo(mouse.x, mouse.y + 11);
    ctx.stroke();
  }
  for (const t of game.thrown) {
    const k = Math.min(1, t.t);
    const x = t.x0 + (t.x - t.x0) * k, y = t.y0 + (t.y - t.y0) * k - Math.sin(k * Math.PI) * 26;
    ctx.fillStyle = '#d8d2c0';
    ctx.beginPath(); ctx.arc(x, y, 3.4, 0, 6.29); ctx.fill();
  }
  // cameras
  for (const cam of game.cameras) {
    ctx.save(); ctx.translate(cam.x, cam.y); ctx.rotate(cam.facing);
    ctx.fillStyle = '#1a1e30'; ctx.fillRect(-4, -7, 16, 14);
    ctx.strokeStyle = cam.meter > 0.4 ? '#ff4444' : PAL.brass; ctx.lineWidth = 2;
    ctx.strokeRect(-4, -7, 16, 14);
    ctx.fillStyle = cam.meter > 0.05 ? '#ff4444' : '#5fe3c0';
    ctx.beginPath(); ctx.arc(9, 0, 3.2, 0, 6.29); ctx.fill();
    ctx.restore(); ctx.lineWidth = 1;
  }
  // figures
  for (const g of game.guards) {
    if (g.state !== 'down') drawFigure(ctx, g, PAL.guard, PAL.guardTrim, {});
    drawGuardState(ctx, g, game.time);
  }
  const p = game.player;
  const inShadow = tileAt(game.level, p.x, p.y) === 'shadow';
  if (inShadow) {
    ctx.strokeStyle = 'rgba(140,160,255,.65)'; ctx.setLineDash([3, 4]);
    ctx.beginPath(); ctx.arc(p.x, p.y, 16, 0, 6.29); ctx.stroke(); ctx.setLineDash([]);
  }
  ctx.save();
  if (p.sneaking) { ctx.translate(p.x, p.y); ctx.scale(1, 0.86); ctx.translate(-p.x, -p.y); }
  drawFigure(ctx, p, PAL.player, PAL.playerTrim, { hood: true });
  ctx.restore();
  if (game.gemTaken) { // gem glint in the thief's hand
    ctx.fillStyle = PAL.gem;
    ctx.beginPath(); ctx.arc(p.x + 10, p.y - 8 + Math.sin(game.time * 5) * 1.4, 3.4, 0, 6.29); ctx.fill();
  }
  // takedown prompt
  const nearGuard = game.guards.some((g) => g.state !== 'down' && g.state !== 'chase' &&
    Math.hypot(g.x - p.x, g.y - p.y) < 44);
  if (nearGuard && game.phase === 'play') {
    ctx.fillStyle = 'rgba(10,13,30,.85)';
    ctx.fillRect(p.x - 52, p.y - 46, 104, 20);
    ctx.fillStyle = '#f4ecd8'; ctx.font = 'bold 11px Verdana'; ctx.textAlign = 'center';
    ctx.fillText('E — TAKEDOWN', p.x, p.y - 32);
    ctx.textAlign = 'left';
  }
  // floaters
  ctx.font = 'bold 15px Georgia'; ctx.textAlign = 'center';
  for (const f of game.floaters) {
    ctx.fillStyle = `rgba(227,188,94,${1 - f.t / 1.5})`;
    ctx.fillText(f.text, f.x, f.y - f.t * 26);
  }
  ctx.textAlign = 'left';
  // vignette + alarm wash
  const vig = ctx.createRadialGradient(VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.42, VIEW_W / 2, VIEW_H / 2, VIEW_W * 0.72);
  vig.addColorStop(0, 'rgba(0,0,0,0)'); vig.addColorStop(1, 'rgba(2,3,10,.5)');
  ctx.fillStyle = vig; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  if (game.alarm > 0) {
    ctx.fillStyle = `rgba(224,43,43,${0.10 * game.alarm * (0.6 + 0.4 * Math.sin(game.time * 8))})`;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  }
  if (game.messageT > 0) {
    ctx.fillStyle = 'rgba(10,13,30,.82)';
    const w = ctx.measureText(game.message).width;
    ctx.font = 'bold 19px Georgia';
    const tw = ctx.measureText(game.message).width;
    ctx.fillRect(VIEW_W / 2 - tw / 2 - 18, 14, tw + 36, 34);
    ctx.fillStyle = '#f4ecd8'; ctx.textAlign = 'center';
    ctx.fillText(game.message, VIEW_W / 2, 37);
    ctx.textAlign = 'left';
    void w;
  }
  ctx.restore();
}
