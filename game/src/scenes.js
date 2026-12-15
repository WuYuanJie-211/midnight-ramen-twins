// scenes.js — the three twin pictures of Midnight Ramen Twins.
//
// Every scene is painted by one function from a fixed seed. The left panel
// paints variant 0; the right panel paints variant 1, which replays the
// identical drawing with the scene's difference table applied. Props, grain
// and reflections come from the same seeded streams in both variants, so the
// two panels are pixel-identical outside the seven difference boxes.
//
// Panel-local coordinates: 620 x 416, origin at the panel's top-left.

export const PANEL_W = 620;
export const PANEL_H = 416;

// Deterministic PRNG (mulberry32) so both panels scatter identically.
export function makeRng(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Small drawing helpers shared by the three scene painters.
export function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function disc(ctx, x, y, r) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

export function ring(ctx, x, y, r, w) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.lineWidth = w;
  ctx.stroke();
}

// One material, three value steps: shadow, base, highlight.
export function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, Math.max(0, Math.round(((n >> 16) & 255) * f)));
  const g = Math.min(255, Math.max(0, Math.round(((n >> 8) & 255) * f)));
  const b = Math.min(255, Math.max(0, Math.round((n & 255) * f)));
  return `rgb(${r},${g},${b})`;
}

// A seeded grain tile, drawn identically over both panels. Painted at half
// resolution and scaled up, so the grain reads as texture, not noise.
export function makeGrain(seed) {
  const c = document.createElement('canvas');
  c.width = PANEL_W / 2;
  c.height = PANEL_H / 2;
  const g = c.getContext('2d');
  const rnd = makeRng(seed);
  const img = g.createImageData(c.width, c.height);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = rnd() > 0.5 ? 255 : 0;
    img.data[i] = v;
    img.data[i + 1] = v;
    img.data[i + 2] = v;
    img.data[i + 3] = 11;
  }
  g.putImageData(img, 0, 0);
  return c;
}

// True when (x,y) falls inside any difference box grown by the halo margin.
// Decorative props are never scattered inside a halo.
export function inHalo(x, y, boxes, margin) {
  for (const b of boxes) {
    if (x > b.x - margin && x < b.x + b.w + margin && y > b.y - margin && y < b.y + b.h + margin) return true;
  }
  return false;
}

// Seeded decorative scatter: small props that never differ between panels.
export function scatterProps(ctx, seed, boxes, kinds, count, region) {
  const rnd = makeRng(seed);
  let placed = 0;
  let guard = 0;
  while (placed < count && guard < count * 40) {
    guard++;
    const x = region.x + rnd() * region.w;
    const y = region.y + rnd() * region.h;
    if (inHalo(x, y, boxes, 40)) continue;
    const kind = kinds[Math.floor(rnd() * kinds.length)];
    kind(ctx, x, y, rnd);
    placed++;
  }
  return placed;
}

export function propBulb(ctx, x, y, rnd) {
  ctx.fillStyle = rnd() > 0.5 ? '#ffd98a' : '#ffb45e';
  disc(ctx, x, y, 3.2);
  ctx.fillStyle = 'rgba(255,220,150,0.16)';
  disc(ctx, x, y, 8);
}

export function propBottle(ctx, x, y, rnd) {
  const cols = ['#7fb069', '#4d96ff', '#c1666b', '#e0a458'];
  ctx.fillStyle = cols[Math.floor(rnd() * cols.length)];
  rr(ctx, x - 4, y - 12, 8, 14, 2);
  ctx.fill();
  ctx.fillRect(x - 1.6, y - 17, 3.2, 6);
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.fillRect(x - 2.6, y - 10, 1.6, 9);
}

export function propCrate(ctx, x, y, rnd) {
  const cols = ['#8a6d4f', '#6f5942', '#9c7d57'];
  const c = cols[Math.floor(rnd() * cols.length)];
  ctx.fillStyle = c;
  ctx.fillRect(x - 11, y - 8, 22, 16);
  ctx.strokeStyle = shade(c, 0.62);
  ctx.lineWidth = 1.6;
  ctx.strokeRect(x - 11, y - 8, 22, 16);
  ctx.beginPath();
  ctx.moveTo(x - 11, y);
  ctx.lineTo(x + 11, y);
  ctx.stroke();
}

export function propPoster(ctx, x, y, rnd) {
  const cols = ['#e8dcc3', '#d9e6dd', '#f2d5c4'];
  ctx.fillStyle = cols[Math.floor(rnd() * cols.length)];
  ctx.fillRect(x - 9, y - 13, 18, 26);
  ctx.fillStyle = 'rgba(40,44,60,0.55)';
  ctx.fillRect(x - 6, y - 9, 12, 3);
  ctx.fillRect(x - 6, y - 3, 12, 2);
  ctx.fillRect(x - 6, y + 2, 8, 2);
}

export function propPuddle(ctx, x, y, rnd) {
  ctx.fillStyle = 'rgba(150,190,230,0.20)';
  ctx.beginPath();
  ctx.ellipse(x, y, 12 + rnd() * 14, 3.4 + rnd() * 2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(220,240,255,0.20)';
  ctx.beginPath();
  ctx.ellipse(x - 3, y - 1, 6, 1.4, 0, 0, Math.PI * 2);
  ctx.fill();
}

export function propBird(ctx, x, y, rnd) {
  ctx.strokeStyle = 'rgba(40,50,60,0.65)';
  ctx.lineWidth = 2;
  const s = 5 + rnd() * 4;
  ctx.beginPath();
  ctx.moveTo(x - s, y);
  ctx.quadraticCurveTo(x - s / 2, y - s * 0.7, x, y);
  ctx.quadraticCurveTo(x + s / 2, y - s * 0.7, x + s, y);
  ctx.stroke();
}

export function propDebris(ctx, x, y, rnd) {
  ctx.fillStyle = 'rgba(210,205,190,0.5)';
  ctx.fillRect(x - 4, y - 1.4, 8, 2.8);
  ctx.fillStyle = 'rgba(160,155,140,0.45)';
  disc(ctx, x + 6, y + 2, 2.2);
}

export function propCloth(ctx, x, y, rnd) {
  const cols = ['#b5524c', '#4c7fb5', '#c9a24d', '#6fa287'];
  ctx.fillStyle = cols[Math.floor(rnd() * cols.length)];
  ctx.fillRect(x - 7, y - 10, 14, 20);
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.fillRect(x - 7, y + 6, 14, 4);
}

// The difference tables. variant 1 applies `right` in place of `left`.
// Each box contains its difference's full painted extent — strokes, glows
// and anti-aliasing fringes included — so the pad=0 pixel check (panels
// differ only inside boxes) passes with no margin to spare.
export const SCENES = [
  {
    id: 'ramen',
    name: 'Scene 1 · Ramen Stall Night Market',
    short: 'Ramen Stall',
    seed: 20261215,
    diffs: [
      { id: 'lanterns', x: 28, y: 36, w: 244, h: 72, label: 'Lantern row: five become three', short: 'three lanterns' },
      { id: 'cat', x: 424, y: 218, w: 96, h: 142, label: 'A cat appears on the counter', short: 'black cat' },
      { id: 'noren', x: 176, y: 118, w: 204, h: 112, label: 'Noren curtain turns magenta', short: 'magenta noren' },
      { id: 'sign', x: 414, y: 84, w: 182, h: 80, label: 'Sign reads UDON, not RAMEN', short: 'UDON sign' },
      { id: 'stool', x: 56, y: 296, w: 76, h: 112, label: 'A stool vanishes', short: 'missing stool' },
      { id: 'awning', x: 356, y: 20, w: 170, h: 52, label: 'Awning panel turns green', short: 'green awning' },
      { id: 'bowl', x: 246, y: 246, w: 104, h: 104, label: 'Bowl emblem turns red and grows', short: 'red bowl emblem' },
    ],
  },
  {
    id: 'fish',
    name: 'Scene 2 · Dawn Fish Market',
    short: 'Fish Market',
    seed: 20261216,
    diffs: [
      { id: 'fishcount', x: 28, y: 258, w: 248, h: 76, label: 'Five fish become three', short: 'three fish' },
      { id: 'gull', x: 80, y: 36, w: 104, h: 60, label: 'A gull lands on the awning', short: 'gull' },
      { id: 'cratecol', x: 294, y: 274, w: 168, h: 98, label: 'Crate turns orange', short: 'orange crate' },
      { id: 'chalk', x: 420, y: 96, w: 160, h: 110, label: 'Chalkboard: 300 becomes 800', short: '800 board' },
      { id: 'tower', x: 470, y: 220, w: 124, h: 170, label: 'Crate tower vanishes', short: 'missing tower' },
      { id: 'reflect', x: 144, y: 334, w: 208, h: 62, label: 'An orange buoy appears', short: 'orange buoy' },
      { id: 'herofish', x: 184, y: 160, w: 244, h: 88, label: 'Hero fish turns orange, faces left', short: 'orange hero fish' },
    ],
  },
  {
    id: 'tram',
    name: 'Scene 3 · Rainy Tram Station',
    short: 'Tram Station',
    seed: 20261217,
    diffs: [
      { id: 'lamps', x: 30, y: 40, w: 428, h: 64, label: 'Four lamps become two', short: 'two lamps' },
      { id: 'umbrella', x: 492, y: 232, w: 92, h: 168, label: 'A figure with an umbrella appears', short: 'umbrella figure' },
      { id: 'blind', x: 114, y: 124, w: 208, h: 54, label: 'Destination blind turns green', short: 'green blind' },
      { id: 'linesign', x: 468, y: 26, w: 128, h: 104, label: 'LINE 3 becomes LINE 8', short: 'LINE 8' },
      { id: 'headlight', x: 196, y: 216, w: 140, h: 114, label: 'Headlight and its beam go out', short: 'dark headlight' },
      { id: 'doorlight', x: 336, y: 176, w: 112, h: 196, label: 'Tram door lights up', short: 'lit door' },
      { id: 'clock', x: 488, y: 148, w: 96, h: 96, label: 'Station clock turns yellow and grows', short: 'yellow clock' },
    ],
  },
];

// Paint one panel of a scene. variant 0 = left picture, 1 = right picture.
export function paintScene(ctx, sceneIndex, variant) {
  const scene = SCENES[sceneIndex];
  if (scene.id === 'ramen') paintRamen(ctx, scene, variant);
  else if (scene.id === 'fish') paintFish(ctx, scene, variant);
  else paintTram(ctx, scene, variant);
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(makeGrain(scene.seed), 0, 0, PANEL_W, PANEL_H);
  ctx.restore();
}

// Shared vertical gradient helper for the four depth bands.
export function bandGradient(ctx, stops) {
  const g = ctx.createLinearGradient(0, 0, 0, PANEL_H);
  for (const [at, col] of stops) g.addColorStop(at, col);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, PANEL_W, PANEL_H);
}

// ---- Scene 1: ramen stall night market -------------------------------------

export function drawLantern(ctx, cx, cy, lit) {
  ctx.strokeStyle = 'rgba(20,16,12,0.8)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx, cy - 34);
  ctx.lineTo(cx, cy - 24);
  ctx.stroke();
  if (!lit) return;
  ctx.fillStyle = 'rgba(255,180,60,0.30)';
  disc(ctx, cx, cy, 30);
  const g = ctx.createLinearGradient(cx, cy - 24, cx, cy + 24);
  g.addColorStop(0, '#ffe082');
  g.addColorStop(0.5, '#ffb300');
  g.addColorStop(1, '#ff6d00');
  ctx.fillStyle = g;
  rr(ctx, cx - 15, cy - 24, 30, 48, 13);
  ctx.fill();
  ctx.strokeStyle = 'rgba(122,59,30,0.8)';
  ctx.lineWidth = 1.8;
  rr(ctx, cx - 15, cy - 24, 30, 48, 13);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(160,70,20,0.55)';
  ctx.lineWidth = 1.6;
  for (const dy of [-12, 0, 12]) {
    ctx.beginPath();
    ctx.moveTo(cx - 14, cy + dy);
    ctx.lineTo(cx + 14, cy + dy);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(cx, cy - 22);
  ctx.lineTo(cx, cy + 22);
  ctx.stroke();
  ctx.fillStyle = '#7a3b1e';
  ctx.fillRect(cx - 8, cy - 28, 16, 5);
  ctx.fillRect(cx - 8, cy + 23, 16, 5);
}

export function drawCat(ctx, cx, baseY) {
  ctx.fillStyle = '#17120f';
  // tail curl
  ctx.beginPath();
  ctx.ellipse(cx + 26, baseY - 8, 20, 8, -0.4, 0, Math.PI * 2);
  ctx.fill();
  // haunch and chest
  ctx.beginPath();
  ctx.ellipse(cx, baseY - 30, 30, 32, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(cx - 4, baseY - 62, 20, 24, 0, 0, Math.PI * 2);
  ctx.fill();
  // head with ears
  disc(ctx, cx - 6, baseY - 88, 17);
  ctx.beginPath();
  ctx.moveTo(cx - 20, baseY - 98);
  ctx.lineTo(cx - 16, baseY - 114);
  ctx.lineTo(cx - 6, baseY - 102);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(cx + 2, baseY - 102);
  ctx.lineTo(cx + 10, baseY - 114);
  ctx.lineTo(cx + 12, baseY - 96);
  ctx.closePath();
  ctx.fill();
  // amber rim light on the back
  ctx.strokeStyle = 'rgba(255,190,100,0.85)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, baseY - 30, 30, -1.15, 0.55);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx - 6, baseY - 88, 17, -0.9, 0.5);
  ctx.stroke();
  // eyes
  ctx.fillStyle = '#ffd98a';
  disc(ctx, cx - 12, baseY - 88, 2.2);
  disc(ctx, cx - 1, baseY - 88, 2.2);
}

export function drawBowlEmblem(ctx, cx, cy, r, hot = false) {
  // v6: the right panel swaps the whole emblem to a red disc with a white
  // bowl, so the change reads as a whole-object recolor at thumbnail size.
  ctx.fillStyle = hot ? '#d92b20' : '#f3e5c3';
  disc(ctx, cx, cy, r);
  ctx.strokeStyle = hot ? '#ffd54d' : '#b5524c';
  ring(ctx, cx, cy, r - 3, 4);
  // bowl
  ctx.fillStyle = hot ? '#ffffff' : '#31517d';
  ctx.beginPath();
  ctx.arc(cx, cy + r * 0.08, r * 0.52, 0, Math.PI);
  ctx.closePath();
  ctx.fill();
  ctx.fillRect(cx - r * 0.52, cy + r * 0.02, r * 1.04, r * 0.09);
  // noodles
  ctx.strokeStyle = '#e8b84b';
  ctx.lineWidth = Math.max(2, r * 0.07);
  ctx.beginPath();
  ctx.arc(cx - r * 0.18, cy - r * 0.02, r * 0.16, Math.PI, 0);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx + r * 0.2, cy - r * 0.02, r * 0.14, Math.PI, 0);
  ctx.stroke();
  // steam
  ctx.strokeStyle = 'rgba(120,140,170,0.8)';
  ctx.lineWidth = Math.max(2, r * 0.06);
  for (const dx of [-0.22, 0.05, 0.3]) {
    ctx.beginPath();
    ctx.moveTo(cx + r * dx, cy - r * 0.28);
    ctx.quadraticCurveTo(cx + r * (dx + 0.12), cy - r * 0.45, cx + r * dx, cy - r * 0.6);
    ctx.stroke();
  }
}

export function drawStool(ctx, cx, baseY) {
  ctx.fillStyle = 'rgba(0,0,0,0.30)';
  ctx.beginPath();
  ctx.ellipse(cx, baseY + 4, 34, 7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#7a5638';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(cx - 20, baseY - 52);
  ctx.lineTo(cx - 26, baseY);
  ctx.moveTo(cx + 20, baseY - 52);
  ctx.lineTo(cx + 26, baseY);
  ctx.moveTo(cx, baseY - 52);
  ctx.lineTo(cx, baseY);
  ctx.stroke();
  ctx.fillStyle = '#c08b52';
  ctx.beginPath();
  ctx.ellipse(cx, baseY - 56, 32, 10, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#e0aa66';
  ctx.beginPath();
  ctx.ellipse(cx, baseY - 59, 32, 9, 0, 0, Math.PI * 2);
  ctx.fill();
}

export function paintRamen(ctx, scene, variant) {
  const boxes = scene.diffs;
  // sky band + far rooftops (v6: deeper night so the lit anchors pop)
  bandGradient(ctx, [[0, '#060d24'], [0.42, '#12224d'], [0.72, '#1d2c52'], [1, '#2a2140']]);
  ctx.fillStyle = '#0d1426';
  const roofs = [[0, 96, 90], [84, 78, 70], [520, 84, 100], [452, 104, 74]];
  for (const [x, y, w] of roofs) {
    ctx.fillRect(x, y, w, 150 - y + 60);
    ctx.beginPath();
    ctx.moveTo(x - 4, y);
    ctx.lineTo(x + w / 2, y - 16);
    ctx.lineTo(x + w + 4, y);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(255,214,140,0.75)';
  const rndWin = makeRng(scene.seed + 7);
  for (let i = 0; i < 26; i++) {
    const x = 6 + rndWin() * 608;
    const y = 60 + rndWin() * 60;
    if (inHalo(x, y, boxes, 6)) continue;
    ctx.fillRect(x, y, 5, 7);
  }
  // stall back wall
  ctx.fillStyle = '#3d2412';
  ctx.fillRect(14, 108, 592, 226);
  ctx.fillStyle = '#57351d';
  for (let x = 14; x < 606; x += 37) ctx.fillRect(x, 108, 3, 226);
  ctx.fillStyle = 'rgba(255,190,100,0.10)';
  ctx.fillRect(14, 108, 592, 226);
  // top beam
  ctx.fillStyle = '#33241a';
  ctx.fillRect(8, 100, 604, 14);
  // string of bulbs across the top (never differs)
  ctx.strokeStyle = 'rgba(15,12,10,0.85)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(6, 14);
  ctx.quadraticCurveTo(310, 34, 614, 10);
  ctx.stroke();
  for (let i = 0; i < 15; i++) {
    const t = i / 14;
    const x = 14 + t * 592;
    const y = 15 + Math.sin(t * Math.PI) * 13 - t * 4;
    propBulb(ctx, x, y + 6, makeRng(scene.seed + i));
  }
  // awning panel (difference: colour)
  const awn = variant === 1 ? '#0fbf7a' : '#e02a1e';
  ctx.fillStyle = awn;
  rr(ctx, 356, 20, 170, 44, 4);
  ctx.fill();
  ctx.fillStyle = 'rgba(243,229,195,0.9)';
  for (let x = 362; x < 520; x += 24) ctx.fillRect(x, 20, 10, 44);
  ctx.fillStyle = shade(awn, 0.7);
  for (let x = 356; x < 526; x += 17) {
    ctx.beginPath();
    ctx.arc(x + 8, 64, 8, 0, Math.PI);
    ctx.fill();
  }
  // lantern row (difference: count — v6 drops two lanterns, five become
  // three, so the gap reads at thumbnail size)
  ctx.strokeStyle = 'rgba(15,12,10,0.85)';
  ctx.beginPath();
  ctx.moveTo(24, 40);
  ctx.lineTo(276, 40);
  ctx.stroke();
  const slots = [58, 104, 150, 196, 242];
  slots.forEach((cx, i) => {
    if (variant === 1 && i >= 3) {
      ctx.strokeStyle = 'rgba(15,12,10,0.8)';
      ctx.beginPath();
      ctx.moveTo(cx, 40);
      ctx.lineTo(cx, 52);
      ctx.stroke();
      return;
    }
    drawLantern(ctx, cx, 74, true);
  });
  // hanging sign (difference: text)
  ctx.strokeStyle = 'rgba(15,12,10,0.9)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(436, 84);
  ctx.lineTo(436, 62);
  ctx.moveTo(574, 84);
  ctx.lineTo(574, 62);
  ctx.stroke();
  ctx.fillStyle = '#2c1e14';
  rr(ctx, 414, 84, 182, 80, 6);
  ctx.fill();
  ctx.strokeStyle = '#c9a24d';
  ctx.lineWidth = 3;
  rr(ctx, 420, 90, 170, 68, 4);
  ctx.stroke();
  ctx.fillStyle = '#ffd54d';
  ctx.font = '700 46px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(variant === 1 ? 'UDON' : 'RAMEN', 505, 126);
  // noren curtain (difference: colour — deep blue becomes vivid magenta)
  const noren = variant === 1 ? '#d81b7a' : '#1b3fae';
  ctx.fillStyle = shade(noren, 0.75);
  ctx.fillRect(176, 118, 204, 10);
  for (let i = 0; i < 3; i++) {
    const x = 178 + i * 68;
    ctx.fillStyle = i === 1 ? shade(noren, 1.12) : noren;
    ctx.fillRect(x, 126, 64, 104);
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(x, 214, 64, 16);
    ctx.fillStyle = 'rgba(243,229,195,0.85)';
    disc(ctx, x + 32, 168, 9);
  }
  // shelf with bottles, left of the noren
  ctx.fillStyle = '#33241a';
  ctx.fillRect(24, 156, 108, 7);
  const rndJ = makeRng(scene.seed + 23);
  for (let i = 0; i < 6; i++) propBottle(ctx, 36 + i * 17, 156, rndJ);
  ctx.fillStyle = '#33241a';
  ctx.fillRect(24, 196, 108, 7);
  ctx.fillRect(24, 244, 108, 7);
  const rndB = makeRng(scene.seed + 21);
  for (let i = 0; i < 6; i++) propBottle(ctx, 36 + i * 17, 196, rndB);
  for (let i = 0; i < 5; i++) propBottle(ctx, 42 + i * 19, 244, rndB);
  ctx.fillStyle = '#e8dcc3';
  rr(ctx, 30, 252, 46, 34, 3);
  ctx.fill();
  ctx.fillStyle = '#8a3b34';
  ctx.font = '700 15px Georgia, serif';
  ctx.fillText('MENU', 53, 270);
  // counter
  ctx.fillStyle = '#6b4a2f';
  ctx.fillRect(14, 334, 592, 82);
  ctx.fillStyle = '#7d5836';
  for (let x = 14; x < 606; x += 42) ctx.fillRect(x, 334, 3, 82);
  ctx.fillStyle = '#8a6238';
  ctx.fillRect(8, 322, 604, 14);
  ctx.fillStyle = '#a4713f';
  ctx.fillRect(8, 322, 604, 5);
  // steam bowls on the counter, left of centre
  for (const bx of [168, 196]) {
    ctx.fillStyle = '#31517d';
    ctx.beginPath();
    ctx.arc(bx, 318, 13, 0, Math.PI);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(230,238,250,0.75)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(bx, 306);
    ctx.quadraticCurveTo(bx + 5, 296, bx, 286);
    ctx.stroke();
  }
  // amber light pool behind the cat spot (backing plate, both panels)
  ctx.fillStyle = 'rgba(255,196,96,0.28)';
  ctx.beginPath();
  ctx.ellipse(472, 330, 58, 16, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,210,130,0.13)';
  ctx.beginPath();
  ctx.ellipse(472, 300, 66, 44, 0, 0, Math.PI * 2);
  ctx.fill();
  // cat (difference: appears on the right)
  if (variant === 1) drawCat(ctx, 472, 336);
  // bowl emblem on the counter front (difference: turns red and grows)
  drawBowlEmblem(ctx, 298, 298, variant === 1 ? 50 : 34, variant === 1);
  // stool (difference: vanishes on the right)
  if (variant === 0) drawStool(ctx, 94, 398);
  // under-counter crates and a wall lamp with hanging cloth (never differ)
  const rndC = makeRng(scene.seed + 29);
  propCrate(ctx, 168, 378, rndC);
  propCrate(ctx, 196, 384, rndC);
  propCrate(ctx, 182, 362, rndC);
  ctx.fillStyle = 'rgba(255,210,130,0.16)';
  disc(ctx, 588, 222, 20);
  ctx.fillStyle = '#ffd98a';
  disc(ctx, 588, 222, 7);
  ctx.fillStyle = '#33241a';
  ctx.fillRect(584, 204, 8, 10);
  propCloth(ctx, 578, 268, rndC);
  propCloth(ctx, 600, 292, rndC);
  // ladles hanging by the counter's right end
  ctx.strokeStyle = '#c8ccd4';
  ctx.lineWidth = 2.6;
  for (const lx of [572, 590, 606]) {
    ctx.beginPath();
    ctx.moveTo(lx, 336);
    ctx.lineTo(lx, 356);
    ctx.stroke();
    disc(ctx, lx, 362, 6);
  }
  // floor
  ctx.fillStyle = '#241d26';
  ctx.fillRect(0, 402, PANEL_W, 14);
  // decorative scatter, halo-safe
  scatterProps(ctx, scene.seed + 31, boxes, [propBulb, propDebris], 26, { x: 10, y: 8, w: 600, h: 96 });
  scatterProps(ctx, scene.seed + 37, boxes, [propPoster, propCloth, propCrate], 20, { x: 10, y: 140, w: 600, h: 160 });
  scatterProps(ctx, scene.seed + 41, boxes, [propDebris, propCrate], 18, { x: 10, y: 356, w: 600, h: 48 });
}

// ---- Scene 2: dawn fish market ----------------------------------------------

export function drawFish(ctx, cx, cy, len, flip, body) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(flip ? -1 : 1, 1);
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.ellipse(0, 0, len / 2, len * 0.19, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-len / 2 + 4, 0);
  ctx.lineTo(-len / 2 - len * 0.2, -len * 0.2);
  ctx.lineTo(-len / 2 - len * 0.2, len * 0.2);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = shade(body, 0.72);
  ctx.beginPath();
  ctx.moveTo(-len * 0.05, -len * 0.14);
  ctx.lineTo(len * 0.14, -len * 0.3);
  ctx.lineTo(len * 0.24, -len * 0.1);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = shade(body, 0.6);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(len * 0.28, 0, len * 0.13, -1.1, 1.1);
  ctx.stroke();
  ctx.fillStyle = '#10151f';
  disc(ctx, len * 0.36, -len * 0.05, Math.max(2, len * 0.035));
  ctx.fillStyle = 'rgba(255,255,255,0.4)';
  ctx.beginPath();
  ctx.ellipse(len * 0.05, -len * 0.08, len * 0.3, len * 0.05, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function drawGull(ctx, cx, cy) {
  ctx.fillStyle = '#f4f6f8';
  ctx.beginPath();
  ctx.ellipse(cx, cy, 30, 13, -0.08, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#39424f';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.ellipse(cx, cy, 30, 13, -0.08, 0, Math.PI * 2);
  ctx.stroke();
  disc(ctx, cx + 28, cy - 10, 10);
  ctx.beginPath();
  ctx.arc(cx + 28, cy - 10, 10, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#e8a33d';
  ctx.beginPath();
  ctx.moveTo(cx + 36, cy - 10);
  ctx.lineTo(cx + 50, cy - 7);
  ctx.lineTo(cx + 36, cy - 5);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#39424f';
  ctx.beginPath();
  ctx.moveTo(cx - 26, cy - 4);
  ctx.lineTo(cx - 48, cy - 12);
  ctx.lineTo(cx - 44, cy + 2);
  ctx.lineTo(cx - 24, cy + 4);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#39424f';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(cx + 2, cy - 3, 18, Math.PI * 1.05, Math.PI * 1.75);
  ctx.stroke();
  ctx.strokeStyle = '#e8a33d';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(cx - 2, cy + 12);
  ctx.lineTo(cx - 2, cy + 22);
  ctx.moveTo(cx + 8, cy + 12);
  ctx.lineTo(cx + 8, cy + 22);
  ctx.stroke();
  ctx.fillStyle = '#10151f';
  disc(ctx, cx + 31, cy - 12, 2.2);
}

export function drawCrateStack(ctx, x, y, w, levels, base) {
  for (let i = 0; i < levels; i++) {
    const cy = y - i * 52;
    ctx.fillStyle = shade(base, 1 - i * 0.08);
    rr(ctx, x, cy - 48, w, 48, 4);
    ctx.fill();
    ctx.strokeStyle = shade(base, 0.6);
    ctx.lineWidth = 3;
    rr(ctx, x, cy - 48, w, 48, 4);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x, cy - 24);
    ctx.lineTo(x + w, cy - 24);
    ctx.stroke();
    ctx.fillStyle = 'rgba(240,248,255,0.75)';
    ctx.fillRect(x + 6, cy - 48, w - 12, 7);
  }
}

export function paintFish(ctx, scene, variant) {
  const boxes = scene.diffs;
  // dawn sky, sea, far boats (v6: deeper dawn so the white gull and the
  // orange anchors stand out)
  bandGradient(ctx, [[0, '#ff8f3d'], [0.3, '#f7bd7a'], [0.55, '#b9d6c9'], [1, '#6f9186']]);
  ctx.fillStyle = '#ffe9b8';
  disc(ctx, 540, 58, 26);
  ctx.fillStyle = 'rgba(255,233,184,0.35)';
  disc(ctx, 540, 58, 44);
  ctx.fillStyle = '#1f7a8c';
  ctx.fillRect(0, 150, PANEL_W, 46);
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  const rndSea = makeRng(scene.seed + 3);
  for (let i = 0; i < 30; i++) ctx.fillRect(rndSea() * 610, 154 + rndSea() * 38, 14 + rndSea() * 20, 2);
  ctx.fillStyle = '#3d4a55';
  for (const [bx, by, s] of [[70, 138, 1], [330, 146, 0.7], [560, 140, 0.85]]) {
    ctx.beginPath();
    ctx.moveTo(bx - 26 * s, by);
    ctx.lineTo(bx + 26 * s, by);
    ctx.lineTo(bx + 16 * s, by + 10 * s);
    ctx.lineTo(bx - 16 * s, by + 10 * s);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(bx - 2, by - 26 * s, 3, 26 * s);
    ctx.fillStyle = '#f4f0e2';
    ctx.beginPath();
    ctx.moveTo(bx + 2, by - 24 * s);
    ctx.lineTo(bx + 2, by - 2);
    ctx.lineTo(bx + 18 * s, by - 2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#3d4a55';
  }
  // market ground
  ctx.fillStyle = '#3c4a44';
  ctx.fillRect(0, 330, PANEL_W, 86);
  ctx.fillStyle = '#55665e';
  ctx.fillRect(0, 330, PANEL_W, 8);
  ctx.strokeStyle = 'rgba(30,40,38,0.35)';
  ctx.lineWidth = 2;
  for (let x = 20; x < 620; x += 62) {
    ctx.beginPath();
    ctx.moveTo(x, 334);
    ctx.lineTo(x - 14, 416);
    ctx.stroke();
  }
  // stall awning (gull perch)
  ctx.fillStyle = '#d92b20';
  ctx.beginPath();
  ctx.moveTo(30, 96);
  ctx.lineTo(250, 84);
  ctx.lineTo(262, 112);
  ctx.lineTo(42, 124);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(243,229,195,0.85)';
  for (let x = 52; x < 240; x += 30) ctx.fillRect(x, 92 - (x - 52) * 0.04, 13, 24);
  ctx.strokeStyle = '#4a3a2c';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(44, 120);
  ctx.lineTo(44, 250);
  ctx.moveTo(252, 112);
  ctx.lineTo(252, 250);
  ctx.stroke();
  // gull (difference: appears on the right)
  if (variant === 1) drawGull(ctx, 132, 70);
  // hanging fish string under the awning
  ctx.strokeStyle = 'rgba(40,44,40,0.7)';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(52, 132);
  ctx.lineTo(244, 126);
  ctx.stroke();
  for (let i = 0; i < 6; i++) {
    drawFish(ctx, 72 + i * 32, 140, 26, false, i % 2 ? '#9db8c4' : '#7fa3b5');
  }
  // ice counter + hero fish (difference: mirrors)
  ctx.fillStyle = '#42565e';
  ctx.fillRect(186, 240, 248, 92);
  ctx.fillStyle = '#eef6f8';
  rr(ctx, 190, 226, 240, 30, 8);
  ctx.fill();
  ctx.fillStyle = 'rgba(170,210,225,0.6)';
  const rndIce = makeRng(scene.seed + 11);
  for (let i = 0; i < 22; i++) disc(ctx, 196 + rndIce() * 228, 230 + rndIce() * 22, 3 + rndIce() * 3);
  // v6: the hero fish also swaps its whole body colour to orange, so the
  // flip is a whole-object change, not just a mirror.
  drawFish(ctx, 307, 212, 170, variant === 1, variant === 1 ? '#f2762e' : '#2f6fb2');
  ctx.fillStyle = '#2e4048';
  ctx.fillRect(186, 332, 248, 8);
  // chalkboard (difference: 300 -> 800)
  ctx.fillStyle = '#0f2e22';
  rr(ctx, 420, 96, 160, 110, 5);
  ctx.fill();
  ctx.strokeStyle = '#8a6d4f';
  ctx.lineWidth = 5;
  rr(ctx, 420, 96, 160, 110, 5);
  ctx.stroke();
  ctx.fillStyle = variant === 1 ? '#ffd54d' : '#f2ecd8';
  ctx.font = '700 76px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(variant === 1 ? '800' : '300', 500, 138);
  ctx.font = '700 19px Georgia, serif';
  ctx.fillText('TODAY · PER KG', 500, 186);
  // crate tower backdrop, then tower (difference: vanishes on the right)
  ctx.fillStyle = '#46564e';
  ctx.fillRect(462, 214, 140, 174);
  ctx.fillStyle = '#6d7d76';
  ctx.fillRect(462, 214, 140, 10);
  ctx.fillStyle = '#39463f';
  for (let y = 252; y < 388; y += 34) ctx.fillRect(462, y, 140, 3);
  for (const bx of [492, 544]) {
    ctx.fillStyle = '#6f5942';
    rr(ctx, bx - 17, 344, 34, 44, 5);
    ctx.fill();
    ctx.strokeStyle = '#4d3d2c';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(bx - 17, 358);
    ctx.lineTo(bx + 17, 358);
    ctx.moveTo(bx - 17, 374);
    ctx.lineTo(bx + 17, 374);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(220,230,220,0.4)';
  ctx.lineWidth = 1.6;
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.moveTo(472 + i * 30, 226);
    ctx.quadraticCurveTo(486 + i * 30, 252, 500 + i * 30, 226);
    ctx.stroke();
  }
  if (variant === 0) drawCrateStack(ctx, 478, 388, 108, 3, '#7a8b6f');
  // fish crate row (difference: count; slot 4 is a dark hollow on the right)
  ctx.fillStyle = '#6f5942';
  rr(ctx, 36, 258, 236, 76, 5);
  ctx.fill();
  ctx.fillStyle = '#eef6f8';
  rr(ctx, 42, 264, 224, 40, 5);
  ctx.fill();
  if (variant === 1) {
    // v6: two fish are gone (five become three), so the empty slot is a
    // wide dark trench pressed into the ice — a gap that reads at
    // thumbnail size, not a fish silhouette.
    ctx.save();
    rr(ctx, 42, 264, 224, 40, 5);
    ctx.clip();
    ctx.fillStyle = 'rgba(24,48,72,0.95)';
    rr(ctx, 176, 266, 90, 44, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(140,175,205,0.8)';
    ctx.lineWidth = 2;
    rr(ctx, 176, 266, 90, 44, 10);
    ctx.stroke();
    ctx.restore();
  }
  ctx.strokeStyle = '#4d3d2c';
  ctx.lineWidth = 3;
  rr(ctx, 36, 258, 236, 76, 5);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(36, 312);
  ctx.lineTo(272, 312);
  ctx.stroke();
  const crateSlots = [66, 110, 154, 198, 242];
  crateSlots.forEach((fx, i) => {
    if (variant === 1 && i >= 3) return;
    drawFish(ctx, fx, 286, 40, false, i % 2 ? '#2f6fb2' : '#1f5fa8');
  });
  // big crate (difference: colour)
  const crateCol = variant === 1 ? '#f2762e' : '#0e7c86';
  ctx.fillStyle = crateCol;
  rr(ctx, 296, 276, 164, 94, 6);
  ctx.fill();
  ctx.strokeStyle = shade(crateCol, 0.62);
  ctx.lineWidth = 4;
  rr(ctx, 296, 276, 164, 94, 6);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(296, 308);
  ctx.lineTo(460, 308);
  ctx.moveTo(296, 340);
  ctx.lineTo(460, 340);
  ctx.stroke();
  ctx.fillStyle = '#eef6f8';
  ctx.fillRect(302, 276, 152, 10);
  drawFish(ctx, 340, 282, 40, false, '#9db8c4');
  drawFish(ctx, 412, 282, 40, true, '#86aebf');
  // ground spot (difference: v6 replaces the faint reflection with a
  // whole object — a big orange life buoy lying on the wet ground)
  ctx.fillStyle = 'rgba(190,225,240,0.45)';
  ctx.beginPath();
  ctx.ellipse(220, 368, 84, 20, 0, 0, Math.PI * 2);
  ctx.fill();
  if (variant === 0) {
    ctx.fillStyle = 'rgba(255,240,200,0.55)';
    for (let i = 0; i < 5; i++) ctx.fillRect(160 + i * 30, 362 + (i % 2) * 8, 20, 4);
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.beginPath();
    ctx.ellipse(220, 364, 52, 9, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // life buoy: orange ring with white straps, dark outline
    ctx.fillStyle = '#f2762e';
    ctx.beginPath();
    ctx.ellipse(220, 366, 66, 27, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#7a3b1e';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(220, 366, 66, 27, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(220, 366, 66, 27, 0, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = '#ffffff';
    for (const dx of [-52, -18, 18, 52]) {
      ctx.fillRect(220 + dx - 6, 366 - 28, 12, 56);
    }
    ctx.restore();
    ctx.fillStyle = '#3c4a44';
    ctx.beginPath();
    ctx.ellipse(220, 366, 26, 9, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // buckets and rope coils (never differ)
  for (const bx of [292, 470]) {
    ctx.fillStyle = '#7a4a3a';
    ctx.beginPath();
    ctx.moveTo(bx, 388);
    ctx.lineTo(bx + 30, 388);
    ctx.lineTo(bx + 26, 412);
    ctx.lineTo(bx + 4, 412);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#4d3d2c';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(bx + 15, 388, 14, Math.PI, 0);
    ctx.stroke();
  }
  ctx.strokeStyle = '#c9b18a';
  ctx.lineWidth = 3;
  ring(ctx, 96, 392, 15, 3);
  ring(ctx, 96, 392, 9, 3);
  // decorative scatter, halo-safe
  scatterProps(ctx, scene.seed + 43, boxes, [propBird, propDebris], 22, { x: 8, y: 10, w: 604, h: 120 });
  scatterProps(ctx, scene.seed + 47, boxes, [propCrate, propBottle, propPoster], 24, { x: 8, y: 140, w: 604, h: 150 });
  scatterProps(ctx, scene.seed + 53, boxes, [propPuddle, propDebris], 20, { x: 8, y: 336, w: 604, h: 68 });
}

// ---- Scene 3: rainy tram station --------------------------------------------

export function drawUmbrellaFigure(ctx, cx, baseY) {
  // wet reflection first
  ctx.fillStyle = 'rgba(120,170,220,0.25)';
  ctx.beginPath();
  ctx.ellipse(cx, baseY + 8, 34, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#0d1220';
  // legs and coat
  ctx.beginPath();
  ctx.moveTo(cx - 9, baseY);
  ctx.lineTo(cx - 6, baseY - 44);
  ctx.lineTo(cx + 7, baseY - 44);
  ctx.lineTo(cx + 10, baseY);
  ctx.lineTo(cx + 3, baseY);
  ctx.lineTo(cx, baseY - 26);
  ctx.lineTo(cx - 3, baseY);
  ctx.closePath();
  ctx.fill();
  rr(ctx, cx - 13, baseY - 82, 27, 44, 8);
  ctx.fill();
  disc(ctx, cx, baseY - 90, 9);
  // arm to the umbrella shaft
  ctx.strokeStyle = '#0d1220';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(cx + 8, baseY - 70);
  ctx.lineTo(cx + 16, baseY - 58);
  ctx.stroke();
  // umbrella canopy: slate blue, rim-lit so it reads against the platform
  ctx.fillStyle = '#2c4470';
  ctx.beginPath();
  ctx.arc(cx + 4, baseY - 96, 44, Math.PI, 0);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(180,220,255,0.9)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx + 4, baseY - 96, 44, Math.PI * 1.08, Math.PI * 1.85);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(120,160,210,0.55)';
  ctx.lineWidth = 2;
  for (const a of [0.25, 0.5, 0.75]) {
    ctx.beginPath();
    ctx.moveTo(cx + 4, baseY - 96);
    ctx.lineTo(cx + 4 + Math.cos(Math.PI + a * Math.PI) * 43, baseY - 96 + Math.sin(Math.PI + a * Math.PI) * 43);
    ctx.stroke();
  }
  ctx.strokeStyle = '#0d1220';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx + 4, baseY - 96);
  ctx.lineTo(cx + 16, baseY - 56);
  ctx.stroke();
  // drips off the canopy edge
  ctx.strokeStyle = 'rgba(170,215,250,0.8)';
  ctx.lineWidth = 2;
  for (const dx of [-34, -12, 20, 38]) {
    ctx.beginPath();
    ctx.moveTo(cx + 4 + dx, baseY - 94);
    ctx.lineTo(cx + 4 + dx, baseY - 84);
    ctx.stroke();
  }
}

export function drawClock(ctx, cx, cy, r, face = '#e9eef4') {
  ctx.fillStyle = '#10182c';
  disc(ctx, cx, cy, r + 4);
  ctx.fillStyle = face;
  disc(ctx, cx, cy, r);
  ctx.strokeStyle = '#39424f';
  ctx.lineWidth = 2;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (r - 5), cy + Math.sin(a) * (r - 5));
    ctx.lineTo(cx + Math.cos(a) * (r - 1), cy + Math.sin(a) * (r - 1));
    ctx.stroke();
  }
  ctx.strokeStyle = '#16203a';
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + r * 0.42, cy - r * 0.3);
  ctx.stroke();
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx - r * 0.1, cy - r * 0.62);
  ctx.stroke();
  ctx.fillStyle = '#b5524c';
  disc(ctx, cx, cy, 3);
}

export function paintTram(ctx, scene, variant) {
  const boxes = scene.diffs;
  // night sky and far city (v6: deeper night, brighter tram)
  bandGradient(ctx, [[0, '#050b1d'], [0.45, '#0d1c3d'], [0.75, '#16294d'], [1, '#1d2c4d']]);
  ctx.fillStyle = '#0a101f';
  const rndCity = makeRng(scene.seed + 5);
  for (let i = 0; i < 9; i++) {
    const x = i * 72 + rndCity() * 18;
    const h = 60 + rndCity() * 70;
    ctx.fillRect(x, 170 - h, 54, h);
  }
  ctx.fillStyle = 'rgba(255,214,140,0.55)';
  for (let i = 0; i < 34; i++) {
    const x = rndCity() * 610;
    const y = 60 + rndCity() * 100;
    if (inHalo(x, y, boxes, 4)) continue;
    ctx.fillRect(x, y, 4, 6);
  }
  // overhead wire + pantograph line
  ctx.strokeStyle = 'rgba(10,14,24,0.9)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(0, 104);
  ctx.lineTo(620, 98);
  ctx.stroke();
  // lamp gantry (difference: count — v6 darkens two lamps, four become two)
  ctx.fillStyle = '#0d1220';
  ctx.fillRect(20, 52, 470, 7);
  ctx.fillRect(28, 52, 7, 120);
  const lampX = [70, 190, 310, 430];
  lampX.forEach((lx, i) => {
    const lit = !(variant === 1 && i >= 2);
    ctx.strokeStyle = '#0d1220';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(lx, 56);
    ctx.lineTo(lx, 64);
    ctx.stroke();
    if (lit) {
      ctx.fillStyle = 'rgba(255,220,150,0.18)';
      disc(ctx, lx, 72, 27);
      ctx.fillStyle = '#ffe9b8';
      disc(ctx, lx, 72, 11);
      ctx.fillStyle = '#fff7dd';
      disc(ctx, lx, 72, 6);
    } else {
      ctx.fillStyle = '#232c42';
      disc(ctx, lx, 72, 11);
      ctx.strokeStyle = '#39466a';
      ring(ctx, lx, 72, 11, 2);
    }
  });
  // LINE sign (difference: 3 -> 8)
  ctx.fillStyle = '#0d1220';
  ctx.fillRect(524, 0, 6, 26);
  ctx.fillStyle = '#e9eef4';
  rr(ctx, 468, 26, 128, 104, 8);
  ctx.fill();
  ctx.strokeStyle = '#16203a';
  ctx.lineWidth = 4;
  rr(ctx, 468, 26, 128, 104, 8);
  ctx.stroke();
  ctx.fillStyle = '#16203a';
  ctx.font = '700 30px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('LINE', 532, 52);
  ctx.fillStyle = '#d92b20';
  ctx.font = '700 80px Arial, sans-serif';
  ctx.fillText(variant === 1 ? '8' : '3', 532, 100);
  // tram body (v6: vivid blue with a red stripe)
  ctx.fillStyle = '#1f6fb2';
  rr(ctx, 56, 120, 416, 252, 14);
  ctx.fill();
  ctx.fillStyle = '#2f8fd0';
  rr(ctx, 56, 120, 416, 60, 14);
  ctx.fill();
  ctx.fillStyle = '#14405f';
  ctx.fillRect(56, 356, 416, 16);
  ctx.fillStyle = '#e02a1e';
  ctx.fillRect(56, 302, 416, 14);
  ctx.fillStyle = '#16283d';
  ctx.fillRect(56, 372, 416, 8);
  // roof gear + pantograph
  ctx.fillStyle = '#16283d';
  ctx.fillRect(150, 108, 90, 14);
  ctx.strokeStyle = '#0d1220';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(250, 112);
  ctx.lineTo(278, 100);
  ctx.lineTo(306, 112);
  ctx.stroke();
  // destination blind (difference: colour)
  const blind = variant === 1 ? '#12b76a' : '#ffb300';
  ctx.fillStyle = blind;
  rr(ctx, 116, 126, 204, 50, 5);
  ctx.fill();
  ctx.strokeStyle = shade(blind, 0.6);
  ctx.lineWidth = 3;
  rr(ctx, 116, 126, 204, 50, 5);
  ctx.stroke();
  ctx.fillStyle = variant === 1 ? '#eafff2' : '#3a2a10';
  ctx.font = '700 30px Arial, sans-serif';
  ctx.fillText('CENTRAL', 218, 152);
  // windows with passengers
  const winCols = ['#ffd98a', '#cfe4f2', '#ffd98a'];
  [[84, 196], [162, 196], [240, 190]].forEach(([wx, wy], i) => {
    ctx.fillStyle = winCols[i];
    rr(ctx, wx, wy, 62, 52, 5);
    ctx.fill();
    ctx.fillStyle = 'rgba(22,32,58,0.75)';
    disc(ctx, wx + 22 + i * 8, wy + 34, 9);
    ctx.fillRect(wx + 12 + i * 8, wy + 40, 20, 12);
  });
  // door (difference: lights up on the right)
  ctx.fillStyle = '#1d3a57';
  rr(ctx, 336, 176, 112, 196, 6);
  ctx.fill();
  if (variant === 1) {
    ctx.fillStyle = '#ffdf9e';
    rr(ctx, 344, 184, 96, 180, 5);
    ctx.fill();
    ctx.fillStyle = 'rgba(22,32,58,0.8)';
    disc(ctx, 376, 246, 13);
    ctx.fillRect(360, 256, 32, 60);
    disc(ctx, 414, 252, 11);
    ctx.fillRect(400, 260, 28, 54);
    ctx.strokeStyle = 'rgba(120,80,30,0.6)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(392, 184);
    ctx.lineTo(392, 364);
    ctx.stroke();
  } else {
    ctx.fillStyle = '#33506e';
    rr(ctx, 344, 184, 96, 180, 5);
    ctx.fill();
    ctx.strokeStyle = 'rgba(160,200,235,0.35)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(392, 184);
    ctx.lineTo(392, 364);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(352, 330);
    ctx.lineTo(384, 220);
    ctx.stroke();
  }
  // headlight (difference: v6 — the whole light beam goes out with the
  // lamp, so the change is a large bright cone, not a small disc)
  if (variant === 0) {
    ctx.fillStyle = 'rgba(255,236,170,0.35)';
    ctx.beginPath();
    ctx.moveTo(250, 262);
    ctx.lineTo(276, 262);
    ctx.lineTo(326, 322);
    ctx.lineTo(200, 322);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255,240,190,0.4)';
    ctx.beginPath();
    ctx.ellipse(263, 320, 54, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,240,190,0.30)';
    disc(ctx, 263, 253, 30);
    ctx.fillStyle = '#fff3c4';
    disc(ctx, 263, 253, 18);
    ctx.fillStyle = '#ffffff';
    disc(ctx, 263, 253, 10);
  } else {
    ctx.fillStyle = '#101c30';
    disc(ctx, 263, 253, 18);
    ctx.strokeStyle = '#39466a';
    ring(ctx, 263, 253, 18, 2.4);
  }
  ctx.fillStyle = '#b5524c';
  disc(ctx, 120, 330, 7);
  disc(ctx, 430, 330, 7);
  // wheels + track
  ctx.fillStyle = '#0d1220';
  disc(ctx, 120, 382, 15);
  disc(ctx, 250, 382, 15);
  disc(ctx, 392, 382, 15);
  ctx.fillStyle = '#111a2e';
  ctx.fillRect(0, 394, PANEL_W, 22);
  ctx.fillStyle = '#8fa5bd';
  ctx.fillRect(0, 396, PANEL_W, 3);
  ctx.fillRect(0, 406, PANEL_W, 3);
  ctx.fillStyle = '#1a2438';
  for (let x = 8; x < 620; x += 34) ctx.fillRect(x, 394, 16, 20);
  // platform edge + bench + ticket machine
  ctx.fillStyle = '#2c3a58';
  ctx.fillRect(476, 368, 144, 48);
  ctx.fillStyle = '#e8c84b';
  ctx.fillRect(476, 368, 144, 5);
  ctx.fillStyle = '#16283d';
  ctx.fillRect(118, 348, 104, 9);
  ctx.fillRect(118, 334, 104, 7);
  ctx.fillRect(126, 357, 8, 22);
  ctx.fillRect(206, 357, 8, 22);
  ctx.fillStyle = '#31597f';
  rr(ctx, 14, 244, 46, 118, 5);
  ctx.fill();
  ctx.fillStyle = '#ffd98a';
  ctx.fillRect(22, 256, 30, 26);
  ctx.fillStyle = '#16283d';
  ctx.fillRect(22, 292, 30, 6);
  ctx.fillRect(22, 306, 30, 6);
  ctx.fillStyle = '#b5524c';
  disc(ctx, 37, 330, 6);
  // station clock (difference: turns yellow and grows)
  ctx.fillStyle = '#0d1220';
  ctx.fillRect(532, 118, 7, 48);
  drawClock(ctx, 536, 196, variant === 1 ? 42 : 30, variant === 1 ? '#ffd54d' : '#e9eef4');
  // umbrella figure (difference: appears on the right). A pale wash behind
  // the spot (both panels) keeps the dark silhouette readable.
  ctx.fillStyle = 'rgba(160,200,240,0.10)';
  ctx.beginPath();
  ctx.ellipse(538, 318, 46, 72, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,220,150,0.16)';
  ctx.beginPath();
  ctx.ellipse(538, 382, 52, 12, 0, 0, Math.PI * 2);
  ctx.fill();
  if (variant === 1) drawUmbrellaFigure(ctx, 534, 376);
  // rain, identical in both panels
  const rndRain = makeRng(scene.seed + 61);
  ctx.strokeStyle = 'rgba(180,215,250,0.30)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  for (let i = 0; i < 150; i++) {
    const x = rndRain() * 640 - 10;
    const y = rndRain() * 416;
    ctx.moveTo(x, y);
    ctx.lineTo(x - 4, y + 13);
  }
  ctx.stroke();
  // decorative scatter, halo-safe: posters on the station wall right of the
  // tram, puddles and litter on the ground, cloths up by the gantry
  scatterProps(ctx, scene.seed + 67, boxes, [propPoster, propDebris], 16, { x: 476, y: 140, w: 136, h: 120 });
  scatterProps(ctx, scene.seed + 71, boxes, [propPuddle, propDebris], 22, { x: 8, y: 336, w: 604, h: 68 });
  scatterProps(ctx, scene.seed + 73, boxes, [propCloth, propDebris], 12, { x: 8, y: 8, w: 604, h: 110 });
}
