// main.js — Midnight Ramen Twins: engine, input, HUD, staging.
//
// Two near-identical pictures side by side; click either panel where they
// differ. Seven differences per scene, three scenes, one continuous run:
// the clock, combo, hints and misses carry across scenes, and the
// settlement screen breaks the run down from the same numbers.

import { PANEL_W, PANEL_H, SCENES, paintScene, rr, disc, ring } from './scenes.js';

const VIEW_W = 1280;
const VIEW_H = 480;
const HUD_H = 64;
// v6 layout: the twin panels render slightly scaled so a found-list bar
// fits along the bottom edge, and the gutter widens into a gold divider.
// Panel-local coordinates (620x416) never change; only the display
// transform does.
const PANEL_SCALE = 382 / 416;
const PANEL_DW = Math.round(PANEL_W * PANEL_SCALE); // 569
const PANEL_DH = 382;
const PANEL_X = [36, 675];
const PANEL_Y = HUD_H;
const BAR_Y = PANEL_Y + PANEL_DH; // 446, found-list bar to the bottom edge

function sxOf(panel, x) { return PANEL_X[panel] + x * PANEL_SCALE; }
function syOf(y) { return PANEL_Y + y * PANEL_SCALE; }
const COMBO_WINDOW = 15; // seconds between finds to keep the chain
const MISS_PENALTY = 5; // seconds added per wrong click
const BASE_POINTS = 60;
const SCENE_BONUS = 200;
const MAX_MULT = 5;

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');

const state = {
  mode: 'title', // title | play | settlement
  scene: 0,
  clock: 0,
  sceneStart: 0,
  sceneTimes: [],
  scenePoints: [], // per scene: find points + clear bonus
  scenePointsStart: 0,
  found: [], // per scene: Map diffId -> {order, panel}
  misses: 0,
  hintsLeft: 3,
  mult: 1,
  bestMult: 1,
  lastFindAt: -Infinity,
  findPoints: 0,
  bonusPoints: 0,
  clicks: 0,
  panels: [null, null],
  toast: null, // {text, panel, x, y, age}
  missFx: null, // {panel, x, y, age}
  hintFx: null, // {diffId, age}
  banner: null, // {text, age}
  crosshair: { on: false, panel: 0, x: 310, y: 300 },
  lens: { on: false, panel: 0, x: 0, y: 0 },
  press: null, // an in-progress mouse press: pick or lens, decided on release
  mouse: { x: 0, y: 0, down: false },
  frozen: false, // screenshot staging freezes the clock
};

for (let i = 0; i < SCENES.length; i++) state.found.push(new Map());

function fmtTime(sec) {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function totalFound() {
  return state.found.reduce((n, m) => n + m.size, 0);
}

function sceneLeft() {
  return SCENES[state.scene].diffs.length - state.found[state.scene].size;
}

function renderPanels(sceneIndex) {
  state.panels = [0, 1].map((variant) => {
    const c = document.createElement('canvas');
    c.width = PANEL_W;
    c.height = PANEL_H;
    paintScene(c.getContext('2d'), sceneIndex, variant);
    return c;
  });
}

// ---- tiny synth: find chime, miss buzz, hint bell, scene-clear arpeggio ----
let audioCtx = null;
function tone(freq, dur, type, gain, when = 0) {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const t = audioCtx.currentTime + when;
    const osc = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g).connect(audioCtx.destination);
    osc.start(t);
    osc.stop(t + dur);
  } catch (e) { /* audio is decoration; never break play */ }
}
function sfxFind(mult) { tone(660 + mult * 60, 0.16, 'sine', 0.12); tone(990 + mult * 60, 0.2, 'sine', 0.07, 0.05); }
function sfxMiss() { tone(140, 0.22, 'sawtooth', 0.08); }
function sfxHint() { tone(1180, 0.3, 'triangle', 0.09); }
function sfxClear() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.22, 'sine', 0.1, i * 0.09)); }

// ---- core rules -------------------------------------------------------------

function diffAt(sceneIndex, x, y) {
  // A pick counts when it lands in a difference box grown by a small
  // tolerance; the nearest centre wins if boxes ever compete. Unfound
  // differences win over found ones, so a click in an overlap strip still
  // finds the remaining difference; a click that only touches found boxes
  // resolves to one of them and pick() treats it as already marked.
  const found = state.found[sceneIndex];
  let best = null;
  let bestDist = Infinity;
  let bestFound = null;
  let bestFoundDist = Infinity;
  for (const d of SCENES[sceneIndex].diffs) {
    const pad = 12;
    if (x < d.x - pad || x > d.x + d.w + pad || y < d.y - pad || y > d.y + d.h + pad) continue;
    const dist = Math.hypot(x - (d.x + d.w / 2), y - (d.y + d.h / 2));
    if (found.has(d.id)) {
      if (dist < bestFoundDist) { bestFoundDist = dist; bestFound = d; }
    } else if (dist < bestDist) {
      bestDist = dist;
      best = d;
    }
  }
  return best ?? bestFound;
}

function registerFind(diff, panel) {
  const foundHere = state.found[state.scene];
  const order = foundHere.size + 1;
  foundHere.set(diff.id, { order, panel });
  state.mult = state.clock - state.lastFindAt <= COMBO_WINDOW ? Math.min(MAX_MULT, state.mult + 1) : 1;
  state.lastFindAt = state.clock;
  state.bestMult = Math.max(state.bestMult, state.mult);
  const points = BASE_POINTS * state.mult;
  state.findPoints += points;
  state.toast = {
    text: `+${points} ×${state.mult}`,
    panel,
    x: diff.x + diff.w / 2,
    y: Math.max(26, diff.y - 14),
    age: 0,
  };
  if (state.hintFx && state.hintFx.diffId === diff.id) state.hintFx = null;
  sfxFind(state.mult);
  statusEl.textContent = `Found ${order} of 7. ${sceneLeft()} remaining.`;
  if (foundHere.size === SCENES[state.scene].diffs.length) completeScene();
}

function registerMiss(panel, x, y) {
  state.misses++;
  state.clock += MISS_PENALTY;
  // A miss breaks the chain outright: the multiplier falls to x1 and the
  // next find starts a fresh chain.
  state.mult = 1;
  state.lastFindAt = -Infinity;
  state.missFx = { panel, x, y, age: 0 };
  sfxMiss();
  statusEl.textContent = `Not a difference. Plus ${MISS_PENALTY} seconds.`;
}

function pick(panel, x, y) {
  if (state.mode !== 'play') return;
  const diff = diffAt(state.scene, x, y);
  if (diff && state.found[state.scene].has(diff.id)) return; // already marked: no penalty
  state.clicks++;
  if (diff) registerFind(diff, panel);
  else registerMiss(panel, x, y);
}

function useHint() {
  if (state.mode !== 'play' || state.hintsLeft <= 0) return;
  const unfound = SCENES[state.scene].diffs.filter((d) => !state.found[state.scene].has(d.id));
  if (unfound.length === 0) return;
  // A second press while the ring already targets the next difference is
  // a no-op: it must not spend another hint on the same target.
  if (state.hintFx && state.hintFx.diffId === unfound[0].id) return;
  state.hintsLeft--;
  state.hintFx = { diffId: unfound[0].id, age: 0 };
  sfxHint();
  statusEl.textContent = `Hint used. ${state.hintsLeft} hints left.`;
}

function completeScene() {
  state.sceneTimes.push(state.clock - state.sceneStart);
  state.scenePoints.push(state.findPoints - state.scenePointsStart + SCENE_BONUS);
  state.bonusPoints += SCENE_BONUS;
  sfxClear();
  if (state.scene < SCENES.length - 1) {
    state.scene++;
    state.sceneStart = state.clock;
    state.scenePointsStart = state.findPoints;
    state.mult = 1;
    state.lastFindAt = -Infinity;
    state.hintFx = null;
    renderPanels(state.scene);
    state.banner = { text: SCENES[state.scene].name, age: 0 };
    statusEl.textContent = `${SCENES[state.scene].name}. Seven differences.`;
  } else {
    state.mode = 'settlement';
    statusEl.textContent = `All 21 differences found in ${fmtTime(state.clock)}.`;
  }
}

function startRun() {
  state.mode = 'play';
  state.scene = 0;
  state.clock = 0;
  state.sceneStart = 0;
  state.sceneTimes = [];
  state.scenePoints = [];
  state.scenePointsStart = 0;
  state.found = SCENES.map(() => new Map());
  state.misses = 0;
  state.hintsLeft = 3;
  state.mult = 1;
  state.bestMult = 1;
  state.lastFindAt = -Infinity;
  state.findPoints = 0;
  state.bonusPoints = 0;
  state.clicks = 0;
  state.toast = null;
  state.missFx = null;
  state.hintFx = null;
  state.banner = { text: SCENES[0].name, age: 0 };
  renderPanels(0);
}

// ---- input ------------------------------------------------------------------

function toPanel(clientX, clientY) {
  const r = canvas.getBoundingClientRect();
  const x = ((clientX - r.left) / r.width) * VIEW_W;
  const y = ((clientY - r.top) / r.height) * VIEW_H;
  for (let p = 0; p < 2; p++) {
    if (x >= PANEL_X[p] && x < PANEL_X[p] + PANEL_DW && y >= PANEL_Y && y < PANEL_Y + PANEL_DH) {
      return { panel: p, x: (x - PANEL_X[p]) / PANEL_SCALE, y: (y - PANEL_Y) / PANEL_SCALE, sx: x, sy: y };
    }
  }
  return { panel: -1, x: 0, y: 0, sx: x, sy: y };
}

canvas.addEventListener('pointermove', (e) => {
  const p = toPanel(e.clientX, e.clientY);
  state.mouse.x = p.sx;
  state.mouse.y = p.sy;
  if (state.press && Math.hypot(p.sx - state.press.sx, p.sy - state.press.sy) > 6) state.press.moved = true;
  if (state.mouse.down && p.panel >= 0) {
    state.lens.on = true;
    state.lens.panel = p.panel;
    state.lens.x = p.x;
    state.lens.y = p.y;
  }
});

canvas.addEventListener('pointerdown', (e) => {
  const p = toPanel(e.clientX, e.clientY);
  state.mouse.down = true;
  if (state.mode === 'title') { startRun(); return; }
  if (state.mode === 'settlement') { startRun(); return; }
  if (p.panel >= 0) {
    // A press is lens inspection first: the pick lands on release, and only
    // when the press was a short, unmoved click. Holding to magnify never
    // costs a miss.
    state.press = { panel: p.panel, x: p.x, y: p.y, sx: p.sx, sy: p.sy, at: performance.now(), moved: false };
    state.crosshair.on = false;
    state.lens.on = true;
    state.lens.panel = p.panel;
    state.lens.x = p.x;
    state.lens.y = p.y;
  }
});

window.addEventListener('pointerup', () => {
  state.mouse.down = false;
  state.lens.on = false;
  if (state.press) {
    const press = state.press;
    state.press = null;
    if (!press.moved && performance.now() - press.at < 300) pick(press.panel, press.x, press.y);
  }
});

window.addEventListener('blur', () => {
  state.mouse.down = false;
  state.lens.on = false;
  state.press = null;
});

window.addEventListener('keydown', (e) => {
  if (state.mode === 'title' && (e.key === 'Enter' || e.key === ' ')) { startRun(); return; }
  if (state.mode === 'settlement' && e.key === 'Enter') { startRun(); return; }
  if (state.mode !== 'play') return;
  const c = state.crosshair;
  const step = e.shiftKey ? 3 : 14;
  if (e.key.startsWith('Arrow')) {
    c.on = true;
    if (e.key === 'ArrowLeft') c.x -= step;
    if (e.key === 'ArrowRight') c.x += step;
    if (e.key === 'ArrowUp') c.y -= step;
    if (e.key === 'ArrowDown') c.y += step;
    c.x = Math.max(8, Math.min(PANEL_W - 8, c.x));
    c.y = Math.max(8, Math.min(PANEL_H - 8, c.y));
    e.preventDefault();
  } else if (e.key === 'Tab') {
    c.on = true;
    c.panel = 1 - c.panel;
    e.preventDefault();
  } else if (e.key === 'Enter') {
    if (c.on) pick(c.panel, c.x, c.y);
  } else if (e.key === 'h' || e.key === 'H') {
    useHint();
  } else if (e.key === 'l' || e.key === 'L') {
    state.lens.on = true;
    state.lens.panel = c.on ? c.panel : 0;
    state.lens.x = c.on ? c.x : PANEL_W / 2;
    state.lens.y = c.on ? c.y : PANEL_H / 2;
  }
});

window.addEventListener('keyup', (e) => {
  if (e.key === 'l' || e.key === 'L') state.lens.on = false;
});

function fitCanvas() {
  const scale = Math.min(window.innerWidth / VIEW_W, window.innerHeight / VIEW_H);
  canvas.style.width = `${Math.floor(VIEW_W * scale)}px`;
  canvas.style.height = `${Math.floor(VIEW_H * scale)}px`;
}
window.addEventListener('resize', fitCanvas);
fitCanvas();

// ---- rendering ---------------------------------------------------------------

function drawHud() {
  ctx.fillStyle = '#10182c';
  ctx.fillRect(0, 0, VIEW_W, HUD_H);
  ctx.fillStyle = '#232f4d';
  ctx.fillRect(0, HUD_H - 2, VIEW_W, 2);
  ctx.textBaseline = 'middle';
  const onSettlement = state.mode === 'settlement';
  // title
  ctx.textAlign = 'left';
  ctx.fillStyle = '#f3e5c3';
  ctx.font = '700 16px Georgia, serif';
  ctx.fillText('MIDNIGHT RAMEN TWINS', 16, 16);
  ctx.fillStyle = '#9db2d4';
  ctx.font = '700 11px Arial, sans-serif';
  ctx.fillText(onSettlement ? 'RUN COMPLETE' : SCENES[state.scene].name.toUpperCase(), 330, 16);
  // scene tab strip (v6): one pill per scene with its found count, so the
  // breadth of the run is visible in every frame. The active tab is gold,
  // a cleared scene is green with a check, a scene still to come is dim.
  SCENES.forEach((scene, i) => {
    const tx = 16 + i * 164;
    const ty = 30;
    const tw = 156;
    const th = 26;
    const n = state.found[i].size;
    const done = n === scene.diffs.length;
    const active = !onSettlement && state.scene === i;
    ctx.fillStyle = active ? '#ffc93c' : done ? '#14532d' : '#232f4d';
    rr(ctx, tx, ty, tw, th, 13);
    ctx.fill();
    ctx.strokeStyle = active ? '#ffe9a8' : done ? '#37e08b' : '#3d4f78';
    ctx.lineWidth = 1.8;
    rr(ctx, tx, ty, tw, th, 13);
    ctx.stroke();
    ctx.fillStyle = active ? '#1a1405' : done ? '#7dffb0' : '#9db2d4';
    ctx.font = '700 13px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${done ? '✓ ' : ''}${i + 1} ${scene.short.toUpperCase()} ${n}/7`, tx + tw / 2, ty + th / 2 + 1);
  });
  ctx.textAlign = 'left';
  // remaining counter, the largest element in the bar, with seven found
  // pips beneath it
  const foundHere = onSettlement ? 7 : state.found[state.scene].size;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd98a';
  ctx.font = onSettlement ? '700 26px Arial, sans-serif' : '700 32px Arial, sans-serif';
  const left = onSettlement ? 0 : sceneLeft();
  ctx.fillText(onSettlement ? 'ALL 21 FOUND' : `${left} LEFT`, 640, 26);
  for (let i = 0; i < 7; i++) {
    const x = 640 + (i - 3) * 20;
    if (i < foundHere) {
      ctx.fillStyle = '#ffc93c';
      disc(ctx, x, 50, 6);
      ctx.strokeStyle = '#1a1405';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(x - 3, 50);
      ctx.lineTo(x - 1, 53);
      ctx.lineTo(x + 3.5, 46.5);
      ctx.stroke();
    } else {
      ctx.strokeStyle = '#4d5f86';
      ring(ctx, x, 50, 6, 2);
    }
  }
  // timer
  ctx.textAlign = 'left';
  ctx.fillStyle = '#9db2d4';
  ctx.font = '700 11px Arial, sans-serif';
  ctx.fillText('TIME', 770, 15);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 25px "Courier New", monospace';
  ctx.fillText(fmtTime(state.clock), 770, 40);
  // combo chip (on the settlement card it reports the run's best chain).
  // Once the chain window lapses the multiplier is spent, so the chip falls
  // back to x1 instead of showing a stale value.
  const comboAlive = state.clock - state.lastFindAt <= COMBO_WINDOW;
  const shownMult = comboAlive ? state.mult : 1;
  const chipText = state.mode === 'settlement' ? `BEST ×${state.bestMult}` : `COMBO ×${shownMult}`;
  ctx.fillStyle = comboAlive && state.mult > 1 ? '#b5524c' : '#2a3757';
  rr(ctx, 872, 16, 118, 32, 16);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 17px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(chipText, 931, 33);
  // hints as three lamps
  ctx.textAlign = 'left';
  ctx.fillStyle = '#9db2d4';
  ctx.font = '700 11px Arial, sans-serif';
  ctx.fillText('HINTS (H)', 1010, 15);
  for (let i = 0; i < 3; i++) {
    const x = 1020 + i * 26;
    if (i < state.hintsLeft) {
      ctx.fillStyle = '#ffe9b8';
      disc(ctx, x, 38, 8);
      ctx.fillStyle = 'rgba(255,233,184,0.25)';
      disc(ctx, x, 38, 13);
    } else {
      ctx.strokeStyle = '#4d5f86';
      ring(ctx, x, 38, 8, 2);
    }
  }
  // misses
  ctx.fillStyle = '#9db2d4';
  ctx.font = '700 11px Arial, sans-serif';
  ctx.fillText('MISSES', 1116, 15);
  ctx.fillStyle = state.misses > 0 ? '#ff8a7a' : '#ffffff';
  ctx.font = '700 25px Arial, sans-serif';
  ctx.fillText(`${state.misses}`, 1116, 40);
  // total progress: 21 segments along the bar's foot
  const total = totalFound();
  for (let i = 0; i < 21; i++) {
    ctx.fillStyle = i < total ? '#ffc93c' : '#3d4f78';
    ctx.fillRect(16 + i * 59.4, HUD_H - 4, 54, 2);
  }
}

function drawFoundMarkers(panel) {
  // v6: every find gets a thick gold ring on BOTH panels with a green
  // check badge at the ring's top-right. The ring is drawn with a dark
  // under-stroke so it survives thumbnail downscaling on bright and dark
  // scenes alike; the badge carries the find order.
  const scene = SCENES[state.scene];
  // Clip to this panel's display rect so a ring near an edge can never
  // bleed into the gutter or the HUD.
  ctx.save();
  ctx.beginPath();
  ctx.rect(PANEL_X[panel], PANEL_Y, PANEL_DW, PANEL_DH);
  ctx.clip();
  for (const d of scene.diffs) {
    const rec = state.found[state.scene].get(d.id);
    if (!rec) continue;
    const cx = sxOf(panel, d.x + d.w / 2);
    const cy = syOf(d.y + d.h / 2);
    const rx = (d.w / 2 + 7) * PANEL_SCALE;
    const ry = (d.h / 2 + 7) * PANEL_SCALE;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(10,8,2,0.9)';
    ctx.lineWidth = 12;
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.strokeStyle = '#ffc93c';
    ctx.lineWidth = 7;
    ctx.stroke();
    // green check badge, clamped inside the panel's display box
    let bx = cx + rx * 0.74;
    let by = cy - ry * 0.8;
    bx = Math.max(PANEL_X[panel] + 20, Math.min(PANEL_X[panel] + PANEL_DW - 20, bx));
    by = Math.max(PANEL_Y + 16, Math.min(PANEL_Y + PANEL_DH - 16, by));
    ctx.fillStyle = '#12b76a';
    rr(ctx, bx - 19, by - 14, 38, 28, 14);
    ctx.fill();
    ctx.strokeStyle = '#06281a';
    ctx.lineWidth = 2.4;
    rr(ctx, bx - 19, by - 14, 38, 28, 14);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 17px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`✓${rec.order}`, bx, by + 1);
  }
  ctx.restore();
}

function drawHintRing(panel) {
  if (!state.hintFx) return;
  const d = SCENES[state.scene].diffs.find((x) => x.id === state.hintFx.diffId);
  if (!d) return;
  const cx = sxOf(panel, d.x + d.w / 2);
  const cy = syOf(d.y + d.h / 2);
  const pulse = 1 + 0.09 * Math.sin(state.hintFx.age * 6);
  // v6: the hint ring is dashed cyan so it can never be mistaken for a
  // solid gold found ring.
  ctx.save();
  // Same panel clip as the found markers: the pulsing ring stays inside
  // this panel's display rect.
  ctx.beginPath();
  ctx.rect(PANEL_X[panel], PANEL_Y, PANEL_DW, PANEL_DH);
  ctx.clip();
  ctx.setLineDash([11, 8]);
  ctx.strokeStyle = 'rgba(8,20,30,0.85)';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.ellipse(cx, cy, Math.min(d.w / 2 + 14, 62) * PANEL_SCALE * pulse, Math.min(d.h / 2 + 14, 62) * PANEL_SCALE * pulse, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = '#4dd8ff';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.ellipse(cx, cy, Math.min(d.w / 2 + 14, 62) * PANEL_SCALE * pulse, Math.min(d.h / 2 + 14, 62) * PANEL_SCALE * pulse, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawMissFx() {
  if (!state.missFx || state.missFx.age > 0.9) return;
  const { panel, x, y, age } = state.missFx;
  const alpha = 1 - age / 0.9;
  const sx = sxOf(panel, x);
  const sy = syOf(y);
  ctx.strokeStyle = `rgba(20,6,4,${0.85 * alpha})`;
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.moveTo(sx - 18, sy - 18);
  ctx.lineTo(sx + 18, sy + 18);
  ctx.moveTo(sx + 18, sy - 18);
  ctx.lineTo(sx - 18, sy + 18);
  ctx.stroke();
  ctx.strokeStyle = `rgba(255,64,44,${alpha})`;
  ctx.lineWidth = 5.5;
  ctx.beginPath();
  ctx.moveTo(sx - 18, sy - 18);
  ctx.lineTo(sx + 18, sy + 18);
  ctx.moveTo(sx + 18, sy - 18);
  ctx.lineTo(sx - 18, sy + 18);
  ctx.stroke();
  const label = `+${MISS_PENALTY}s`;
  ctx.font = '700 22px Arial, sans-serif';
  const w = ctx.measureText(label).width + 20;
  const ly = sy - 36 - age * 14;
  ctx.fillStyle = `rgba(40,8,6,${0.9 * alpha})`;
  rr(ctx, sx - w / 2, ly - 15, w, 30, 15);
  ctx.fill();
  ctx.fillStyle = `rgba(255,170,150,${alpha})`;
  ctx.textAlign = 'center';
  ctx.fillText(label, sx, ly + 1);
}

function drawToast() {
  if (!state.toast || state.toast.age > 1.3) return;
  const { text, panel, x, y, age } = state.toast;
  const alpha = age < 0.9 ? 1 : 1 - (age - 0.9) / 0.4;
  const sx = sxOf(panel, x);
  const sy = syOf(y) - age * 22;
  ctx.font = '700 24px Arial, sans-serif';
  const w = ctx.measureText(text).width + 26;
  ctx.fillStyle = `rgba(26,20,5,${0.9 * alpha})`;
  rr(ctx, sx - w / 2, sy - 17, w, 34, 17);
  ctx.fill();
  ctx.strokeStyle = `rgba(255,201,60,${alpha})`;
  ctx.lineWidth = 2;
  rr(ctx, sx - w / 2, sy - 17, w, 34, 17);
  ctx.stroke();
  ctx.fillStyle = `rgba(255,255,255,${alpha})`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, sx, sy + 1);
}

function drawCrosshair() {
  const c = state.crosshair;
  if (!c.on) return;
  const sx = sxOf(c.panel, c.x);
  const sy = syOf(c.y);
  // A plain cross with a centre dot: the same shape in every frame, so it
  // never reads as a resting lens.
  ctx.strokeStyle = 'rgba(8,14,26,0.85)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(sx - 24, sy); ctx.lineTo(sx - 8, sy);
  ctx.moveTo(sx + 8, sy); ctx.lineTo(sx + 24, sy);
  ctx.moveTo(sx, sy - 24); ctx.lineTo(sx, sy - 8);
  ctx.moveTo(sx, sy + 8); ctx.lineTo(sx, sy + 24);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.95)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(sx - 24, sy); ctx.lineTo(sx - 8, sy);
  ctx.moveTo(sx + 8, sy); ctx.lineTo(sx + 24, sy);
  ctx.moveTo(sx, sy - 24); ctx.lineTo(sx, sy - 8);
  ctx.moveTo(sx, sy + 8); ctx.lineTo(sx, sy + 24);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  disc(ctx, sx, sy, 2.6);
}

function drawLens() {
  const lens = state.lens;
  if (!lens.on || !state.panels[lens.panel]) return;
  const R = 90;
  const ZOOM = 2.2;
  const sx = sxOf(lens.panel, lens.x);
  const sy = syOf(lens.y);
  ctx.save();
  ctx.beginPath();
  ctx.arc(sx, sy, R, 0, Math.PI * 2);
  ctx.clip();
  const srcR = R / ZOOM / PANEL_SCALE;
  // The glass shows the clean scene only: no markers inside, so the lens
  // can never be counted as a found ring.
  ctx.drawImage(
    state.panels[lens.panel],
    lens.x - srcR, lens.y - srcR, srcR * 2, srcR * 2,
    sx - R, sy - R, R * 2, R * 2,
  );
  ctx.restore();
  // White rim and handle: green means found, and only found.
  ctx.strokeStyle = '#0d1526';
  ctx.lineWidth = 8;
  ring(ctx, sx, sy, R, 8);
  ctx.strokeStyle = '#f5f7fa';
  ring(ctx, sx, sy, R, 4);
  ctx.strokeStyle = '#0d1526';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.moveTo(sx + R * 0.72, sy + R * 0.72);
  ctx.lineTo(sx + R * 0.72 + 24, sy + R * 0.72 + 24);
  ctx.stroke();
  ctx.strokeStyle = '#f5f7fa';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(sx + R * 0.72, sy + R * 0.72);
  ctx.lineTo(sx + R * 0.72 + 24, sy + R * 0.72 + 24);
  ctx.stroke();
}

function drawBanner() {
  if (!state.banner || state.banner.age > 2.2) return;
  const a = state.banner.age < 0.3 ? state.banner.age / 0.3 : state.banner.age > 1.8 ? (2.2 - state.banner.age) / 0.4 : 1;
  ctx.fillStyle = `rgba(13,21,38,${0.82 * a})`;
  rr(ctx, 340, 196, 600, 64, 12);
  ctx.fill();
  ctx.strokeStyle = `rgba(201,162,77,${a})`;
  ctx.lineWidth = 2;
  rr(ctx, 340, 196, 600, 64, 12);
  ctx.stroke();
  ctx.fillStyle = `rgba(243,229,195,${a})`;
  ctx.font = '700 26px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(state.banner.text, 640, 229);
}

function foundNames(sceneIndex) {
  const found = state.found[sceneIndex];
  return SCENES[sceneIndex].diffs
    .filter((d) => found.has(d.id))
    .sort((a, b) => found.get(a.id).order - found.get(b.id).order)
    .map((d) => d.short);
}

function drawFoundBar() {
  // v6: a bottom strip naming every difference found so far in words, in
  // the order they were found. The strip is part of the game frame, so it
  // is legible in play and in every screenshot.
  ctx.fillStyle = '#0d1526';
  ctx.fillRect(0, BAR_Y, VIEW_W, VIEW_H - BAR_Y);
  ctx.fillStyle = '#ffc93c';
  ctx.fillRect(0, BAR_Y, VIEW_W, 2);
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  const names = foundNames(state.scene);
  const label = names.length ? `FOUND: ${names.join(' · ')}` : 'FOUND: click where the two pictures differ';
  let size = 16;
  ctx.font = `700 ${size}px Arial, sans-serif`;
  while (ctx.measureText(label).width > 1020 && size > 12) {
    size--;
    ctx.font = `700 ${size}px Arial, sans-serif`;
  }
  ctx.fillStyle = '#f3e5c3';
  ctx.fillText(label, 16, BAR_Y + 18);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#ffd98a';
  ctx.font = '700 16px Arial, sans-serif';
  ctx.fillText(`${names.length}/7 · ${sceneLeft()} TO GO`, VIEW_W - 16, BAR_Y + 18);
}

function drawPlay() {
  ctx.fillStyle = '#0b0e16';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  for (let p = 0; p < 2; p++) {
    if (state.panels[p]) ctx.drawImage(state.panels[p], PANEL_X[p], PANEL_Y, PANEL_DW, PANEL_DH);
    ctx.strokeStyle = '#3d4f78';
    ctx.lineWidth = 2;
    ctx.strokeRect(PANEL_X[p] + 1, PANEL_Y + 1, PANEL_DW - 2, PANEL_DH - 2);
    drawFoundMarkers(p);
    drawHintRing(p);
  }
  // v6 centre divider: a gold spine between the twins with chevrons, so
  // the two pictures read as a pair at any size.
  const gx = PANEL_X[0] + PANEL_DW;
  const gw = PANEL_X[1] - gx;
  ctx.fillStyle = '#0d1526';
  ctx.fillRect(gx, PANEL_Y, gw, PANEL_DH);
  ctx.fillStyle = '#ffc93c';
  ctx.fillRect(639, PANEL_Y, 3, PANEL_DH);
  ctx.strokeStyle = '#ffc93c';
  ctx.lineWidth = 3;
  for (let y = PANEL_Y + 26; y < PANEL_Y + PANEL_DH - 10; y += 44) {
    ctx.beginPath();
    ctx.moveTo(628, y);
    ctx.lineTo(640, y + 8);
    ctx.lineTo(628, y + 16);
    ctx.moveTo(652, y);
    ctx.lineTo(640, y + 8);
    ctx.lineTo(652, y + 16);
    ctx.stroke();
  }
  ctx.save();
  ctx.translate(640, PANEL_Y + PANEL_DH / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.fillStyle = '#0d1526';
  ctx.fillRect(-118, -13, 236, 26);
  ctx.fillStyle = '#ffd98a';
  ctx.font = '700 15px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('SPOT THE DIFFERENCE', 0, 5);
  ctx.restore();
  drawMissFx();
  drawToast();
  drawCrosshair();
  drawLens();
  drawBanner();
  drawFoundBar();
  drawHud();
}

function drawTitle() {
  drawPlay();
  ctx.fillStyle = 'rgba(8,12,22,0.72)';
  ctx.fillRect(0, HUD_H, VIEW_W, PANEL_H);
  ctx.fillStyle = 'rgba(13,21,38,0.94)';
  rr(ctx, 290, 96, 700, 330, 16);
  ctx.fill();
  ctx.strokeStyle = '#c9a24d';
  ctx.lineWidth = 2.5;
  rr(ctx, 290, 96, 700, 330, 16);
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f3e5c3';
  ctx.font = '700 44px Georgia, serif';
  ctx.fillText('Midnight Ramen Twins', 640, 148);
  ctx.fillStyle = '#ffd98a';
  ctx.font = '700 19px Arial, sans-serif';
  ctx.fillText('SPOT THE DIFFERENCE · 3 SCENES · 21 DIFFERENCES', 640, 188);
  ctx.fillStyle = '#d7e2f2';
  ctx.font = '16px Arial, sans-serif';
  const lines = [
    'Two near-identical pictures. Click either one where they differ.',
    'A wrong click costs +5 seconds. Chain finds to raise your combo (×5 max).',
    'Gold rings mark your finds on both pictures; the bottom bar names them.',
    'Hold the mouse (or L) for a lens. H spends a hint — you carry three.',
  ];
  lines.forEach((line, i) => ctx.fillText(line, 640, 228 + i * 26));
  ctx.fillStyle = '#37e08b';
  ctx.font = '700 21px Arial, sans-serif';
  ctx.fillText('CLICK OR PRESS ENTER TO START', 640, 368);
}

function accuracyPct() {
  return state.clicks === 0 ? 100 : Math.round((totalFound() / state.clicks) * 100);
}

function gradeLetter() {
  // S is reserved for a flawless run: every click a find.
  if (state.clicks > 0 && totalFound() === state.clicks) return 'S';
  const acc = accuracyPct();
  if (acc >= 95) return 'A+';
  if (acc >= 85) return 'A';
  if (acc >= 70) return 'B';
  return 'C';
}

let stripCache = null;
function settlementStrips() {
  if (stripCache) return stripCache;
  stripCache = SCENES.map((scene, i) => [0, 1].map((v) => {
    const c = document.createElement('canvas');
    c.width = PANEL_W;
    c.height = PANEL_H;
    paintScene(c.getContext('2d'), i, v);
    return c;
  }));
  return stripCache;
}

function drawSettlement() {
  // v6 settlement: scene cards on the left, a Difference Journal naming
  // all 21 differences in words on the right, and one stats bar carrying
  // the grade, total time, accuracy and score from the same run numbers.
  ctx.fillStyle = '#0b0e16';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const strips = settlementStrips();
  SCENES.forEach((scene, i) => {
    const y = 76 + i * 112;
    ctx.fillStyle = '#131c31';
    rr(ctx, 16, y, 420, 104, 10);
    ctx.fill();
    ctx.strokeStyle = '#2a3757';
    ctx.lineWidth = 1.6;
    rr(ctx, 16, y, 420, 104, 10);
    ctx.stroke();
    ctx.drawImage(strips[i][1], 28, y + 10, 126, 84);
    ctx.strokeStyle = '#3d4f78';
    ctx.strokeRect(28, y + 10, 126, 84);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f3e5c3';
    ctx.font = '700 19px Georgia, serif';
    ctx.fillText(scene.short, 168, y + 26);
    ctx.fillStyle = '#37e08b';
    ctx.font = '700 17px Arial, sans-serif';
    ctx.fillText('✓ 7/7', 168, y + 52);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 19px "Courier New", monospace';
    ctx.fillText(fmtTime(state.sceneTimes[i] || 0), 238, y + 52);
    ctx.fillStyle = '#ffd98a';
    ctx.font = '700 16px Arial, sans-serif';
    ctx.fillText(`${(state.scenePoints[i] || 0).toLocaleString('en-US')} pts`, 316, y + 52);
    for (let k = 0; k < 7; k++) {
      const bx = 180 + k * 30;
      const by = y + 80;
      ctx.fillStyle = '#ffc93c';
      disc(ctx, bx, by, 11);
      ctx.strokeStyle = '#1a1405';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(bx, by, 11, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#1a1405';
      ctx.font = '700 12px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${k + 1}`, bx, by + 1);
    }
    ctx.textAlign = 'left';
  });
  // Difference Journal: every difference, named, seven per scene.
  ctx.fillStyle = '#131c31';
  rr(ctx, 452, 76, 812, 330, 12);
  ctx.fill();
  ctx.strokeStyle = '#c9a24d';
  ctx.lineWidth = 2.5;
  rr(ctx, 452, 76, 812, 330, 12);
  ctx.stroke();
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd98a';
  ctx.font = '700 22px Georgia, serif';
  ctx.fillText('DIFFERENCE JOURNAL', 476, 100);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#37e08b';
  ctx.font = '700 18px Arial, sans-serif';
  ctx.fillText('21 / 21 FOUND', 1240, 100);
  SCENES.forEach((scene, i) => {
    const gy = 122 + i * 96;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#f3e5c3';
    ctx.font = '700 16px Arial, sans-serif';
    ctx.fillText(`${i + 1} · ${scene.short}`, 476, gy);
    ctx.fillStyle = '#37e08b';
    ctx.font = '700 14px Arial, sans-serif';
    ctx.fillText('7/7', 660, gy);
    scene.diffs.forEach((d, k) => {
      const colX = k < 4 ? 476 : 876;
      const rowY = gy + 22 + (k % 4) * 19;
      ctx.fillStyle = '#ffc93c';
      ctx.font = '700 15px Arial, sans-serif';
      ctx.fillText('✓', colX, rowY);
      ctx.fillStyle = '#e6eefc';
      ctx.font = '15px Arial, sans-serif';
      ctx.fillText(d.short, colX + 22, rowY);
    });
  });
  // stats bar: grade, total time, accuracy, hints, best combo, score.
  ctx.fillStyle = '#131c31';
  rr(ctx, 16, 416, 1248, 54, 12);
  ctx.fill();
  ctx.strokeStyle = '#c9a24d';
  ctx.lineWidth = 2.5;
  rr(ctx, 16, 416, 1248, 54, 12);
  ctx.stroke();
  ctx.fillStyle = '#ffc93c';
  disc(ctx, 54, 443, 23);
  ctx.strokeStyle = '#1a1405';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(54, 443, 23, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#1a1405';
  ctx.font = '700 27px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText(gradeLetter(), 54, 444);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#9db2d4';
  ctx.font = '700 11px Arial, sans-serif';
  ctx.fillText('GRADE', 86, 430);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 17px Arial, sans-serif';
  const clean = state.clock - state.misses * MISS_PENALTY;
  ctx.fillText(
    `TIME ${fmtTime(state.clock)} · ACCURACY ${accuracyPct()}% (${totalFound()}/${state.clicks}) · HINTS ${3 - state.hintsLeft}/3 · BEST ×${state.bestMult}`,
    86, 452,
  );
  ctx.fillStyle = '#9db2d4';
  ctx.font = '12px Arial, sans-serif';
  ctx.fillText(`clean ${fmtTime(clean)} · penalties +${fmtTime(state.misses * MISS_PENALTY)} (${state.misses} ${state.misses === 1 ? 'miss' : 'misses'}) · 60 pts × combo (max ×5) · 200 per scene`, 300, 430);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#ffd98a';
  ctx.font = '700 25px Arial, sans-serif';
  ctx.fillText(`SCORE ${(state.findPoints + state.bonusPoints).toLocaleString('en-US')}`, 1246, 438);
  ctx.fillStyle = '#37e08b';
  ctx.font = '700 12px Arial, sans-serif';
  ctx.fillText('PRESS ENTER TO PLAY AGAIN', 1246, 458);
  drawHud();
}

// ---- screenshot staging: one continuous run, driven through the real rules --

// v6 staging run: one flawless continuous run (21 clicks, 21 finds, one
// hint spent in scene 3), so the settlement grade, accuracy, times and
// hint counts in the four screenshots all agree with each other.
const SCRIPT = [
  // scene 1 (ends 2:41): lanterns, sign and cat are the first three finds
  { t: 76, find: 'lanterns', panel: 0 },
  { t: 84, find: 'sign', panel: 1 },
  { t: 93, find: 'cat', panel: 1 },
  { t: 122, find: 'stool', panel: 0 },
  { t: 131, find: 'noren', panel: 1 },
  { t: 140, find: 'bowl', panel: 1 },
  { t: 161, find: 'awning', panel: 1 },
  // scene 2 (ends 5:14)
  { t: 251, find: 'chalk', panel: 1 },
  { t: 259, find: 'cratecol', panel: 1 },
  { t: 268, find: 'gull', panel: 1 },
  { t: 277, find: 'fishcount', panel: 0 },
  { t: 286, find: 'herofish', panel: 0 },
  { t: 295, find: 'reflect', panel: 0 },
  { t: 314, find: 'tower', panel: 1 },
  // scene 3 (ends 7:12): six finds, one hint on the last difference
  { t: 340, find: 'lamps', panel: 0 },
  { t: 352, find: 'headlight', panel: 0 },
  { t: 361, find: 'doorlight', panel: 1 },
  { t: 370, find: 'blind', panel: 0 },
  { t: 379, find: 'clock', panel: 1 },
  { t: 390, find: 'linesign', panel: 1 },
  { t: 400, hint: true },
  { t: 432, find: 'umbrella', panel: 1 },
];

function runScript(uptoIndex) {
  startRun();
  state.banner = null;
  for (let i = 0; i <= uptoIndex; i++) {
    const ev = SCRIPT[i];
    state.clock = ev.t;
    if (ev.find) {
      const d = SCENES[state.scene].diffs.find((x) => x.id === ev.find);
      pick(ev.panel, d.x + d.w / 2 + 6, d.y + d.h / 2 - 4);
    } else if (ev.miss) {
      pick(ev.miss.panel, ev.miss.x, ev.miss.y);
    } else if (ev.hint) {
      useHint();
    }
    state.banner = null;
  }
}

function stageShot(n) {
  state.frozen = true;
  if (n === 1) {
    runScript(2); // scene 1: three finds (lanterns, sign, cat), 4 LEFT, 1:34
    state.clock = 94;
    if (state.toast) state.toast.age = 0.3;
    state.missFx = null;
    // Lens open over the noren curtain, an unfound difference: the glass
    // magnifies the magenta curtain without covering any gold ring (the
    // nearest ring centres are the lanterns and the cat, both clear).
    state.lens = { on: true, panel: 1, x: 278, y: 200 };
    state.crosshair.on = false;
  } else if (n === 2) {
    runScript(8); // scene 2: two finds (800 board, orange crate), 5 LEFT, 4:20
    state.clock = 260;
    if (state.toast) state.toast.age = 0.3;
    state.missFx = null;
    state.lens.on = false;
    // keyboard cursor resting on the gull, the next difference to test
    state.crosshair = { on: true, panel: 1, x: 132, y: 70 };
  } else if (n === 3) {
    runScript(20); // scene 3: six finds, 1 LEFT, one hint spent, 6:44
    state.clock = 404;
    if (state.hintFx) state.hintFx.age = 0.4;
    state.toast = null;
    state.missFx = null;
    state.lens.on = false;
    state.crosshair.on = false;
  } else if (n === 4) {
    runScript(SCRIPT.length - 1); // settlement: 21/21 at 7:12, S grade
  }
}

// Pixel check: the two panels of every scene must differ only inside the
// seven difference boxes — strictly, with no padding: the boxes are sized
// to contain their strokes, glows and anti-aliasing fringes, so a pad=0
// pass means no differing pixel escapes a box. Each box must also change
// enough to be spotted: the report carries every box's differing-pixel
// share and the luminance step between its two states. Used by ?check=1
// during development.
function pixelCheck() {
  const lines = [];
  SCENES.forEach((scene, si) => {
    const imgs = [0, 1].map((v) => {
      const c = document.createElement('canvas');
      c.width = PANEL_W;
      c.height = PANEL_H;
      const g = c.getContext('2d');
      paintScene(g, si, v);
      return g.getImageData(0, 0, PANEL_W, PANEL_H).data;
    });
    let outside = 0;
    const inside = scene.diffs.map(() => 0);
    const lumSum = scene.diffs.map(() => [0, 0]);
    for (let y = 0; y < PANEL_H; y++) {
      for (let x = 0; x < PANEL_W; x++) {
        const i = (y * PANEL_W + x) * 4;
        if (imgs[0][i] === imgs[1][i] && imgs[0][i + 1] === imgs[1][i + 1] && imgs[0][i + 2] === imgs[1][i + 2]) continue;
        const di = scene.diffs.findIndex((d) => x >= d.x && x < d.x + d.w && y >= d.y && y < d.y + d.h);
        if (di < 0) outside++;
        else {
          inside[di]++;
          lumSum[di][0] += (0.2126 * imgs[0][i] + 0.7152 * imgs[0][i + 1] + 0.0722 * imgs[0][i + 2]) / 255;
          lumSum[di][1] += (0.2126 * imgs[1][i] + 0.7152 * imgs[1][i + 1] + 0.0722 * imgs[1][i + 2]) / 255;
        }
      }
    }
    const perBox = scene.diffs.map((d, di) => {
      const share = ((inside[di] / (d.w * d.h)) * 100).toFixed(1);
      const step = inside[di] ? Math.abs(lumSum[di][1] / inside[di] - lumSum[di][0] / inside[di]) * 100 : 0;
      return `${d.id}:${inside[di]}px/${share}%/lum${step.toFixed(0)}`;
    });
    lines.push(`scene${si} outside=${outside} [${perBox.join(' ')}]`);
  });
  const text = `CHECK ${lines.join(' | ')}`;
  statusEl.textContent = text;
  document.title = text;
}

// ---- main loop ----------------------------------------------------------------

let lastTs = 0;
function frame(ts) {
  const dt = Math.min(0.05, (ts - lastTs) / 1000 || 0);
  lastTs = ts;
  if (state.mode === 'play' && !state.frozen) {
    state.clock += dt;
    if (state.toast) state.toast.age += dt;
    if (state.missFx) state.missFx.age += dt;
    if (state.hintFx) state.hintFx.age += dt;
    if (state.banner) state.banner.age += dt;
  }
  if (state.mode === 'title') drawTitle();
  else if (state.mode === 'settlement') drawSettlement();
  else drawPlay();
  requestAnimationFrame(frame);
}

const params = new URLSearchParams(location.search);
renderPanels(0);
if (params.has('check')) pixelCheck();
else if (params.has('shot')) stageShot(Number(params.get('shot')) || 1);
requestAnimationFrame(frame);
