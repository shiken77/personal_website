/* The cloth world of the intro page: indigo cloth, a patchwork map and a felt city, all drawn in the browser.
 *
 *   Fabric.use(dpr)                 make the textures for this pixel ratio
 *   Fabric.on(ctx, seed, draw)      draw with the materials below on a canvas
 *   Fabric.ground(W, H)             the dyed cloth
 *   Fabric.wards(wards, W, H, small)  the 23 wards as patches with echo quilting
 *   Fabric.city(W, h)               the street: {still, live(ctx, dt, hour)}; the street moves at 12 frames a second, like stop motion
 */
window.Fabric = (() => {
'use strict';
/* ------------------------------------------------------------ palette: indigo, cream, warm yellow, coral */
const C = {cloth: '#1b294b', deep: '#121c36', wards: ['#263a69', '#3f5a94', '#1f2f58', '#4f6ba6', '#314a80'],
  far: '#26375f', mid: ['#3d5389', '#4d669f', '#6b82b5', '#8fa3cb', '#33477a'], cream: '#efe5d0', cream2: '#dccfb4',
  yellow: '#f3c56b', coral: '#ec8468', skin: '#ecc9a6', soil: '#16213f', road: '#22304f', walk: '#8796ba'};
let seed = 7, c = null, DPR = 1, weave, felt, weaveK, feltK;
const rnd = () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const pick = (a, w) => { let r = rnd() * w.reduce((x, y) => x + y, 0); for (let i = 0; i < a.length; i++) if ((r -= w[i]) <= 0) return a[i]; return a[a.length - 1]; };

/* ------------------------------------------------------------ textures (grey with alpha, laid over any colour) */
function weaveTile(pitch, power) {
  const n = 128, s = n * pitch, k = document.createElement('canvas'); k.width = k.height = s;
  const g = k.getContext('2d'), im = g.createImageData(s, s), warp = [], weft = [], slub = [];
  for (let i = 0; i < n; i++) { warp.push((rnd() - .5) * .5); weft.push((rnd() - .5) * .5); slub.push([rnd() * 6.28, 1 + Math.floor(rnd() * 3)]); }
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
    const i = Math.floor(x / pitch), j = Math.floor(y / pitch), fx = (x % pitch + .5) / pitch, fy = (y % pitch + .5) / pitch, up = (i + j) % 2;
    const across = up ? fx : fy, along = up ? fy : fx, id = up ? i : j;
    let v = Math.sin(across * Math.PI) * .75 + Math.sin(along * Math.PI) * .35 - .72;
    v += (up ? warp : weft)[id] + Math.sin(slub[id][0] + (up ? y : x) / s * 6.283 * slub[id][1]) * .16 + (rnd() - .5) * .28;
    const o = (y * s + x) * 4, l = v > 0 ? 255 : 0;
    im.data[o] = l; im.data[o + 1] = l; im.data[o + 2] = v > 0 ? 245 : 20; im.data[o + 3] = Math.min(1, Math.abs(v) * power * (v > 0 ? .55 : 1)) * 255;
  }
  g.putImageData(im, 0, 0);
  return k;
}
function feltTile() {
  const s = 512, k = document.createElement('canvas'); k.width = k.height = s;
  const g = k.getContext('2d'), im = g.createImageData(s, s);
  for (let i = 0; i < im.data.length; i += 4) { const v = rnd() - .5, l = v > 0 ? 255 : 0; im.data[i] = im.data[i + 1] = im.data[i + 2] = l; im.data[i + 3] = Math.abs(v) * 46; }
  g.putImageData(im, 0, 0); g.lineCap = 'round';
  for (let i = 0; i < 2600; i++) {
    const x = rnd() * s, y = rnd() * s, a = rnd() * 6.28, L = 8 + rnd() * 22, b = a + (rnd() - .5) * 1.6;
    g.strokeStyle = rnd() < .5 ? `rgba(255,255,255,${.05 + rnd() * .13})` : `rgba(8,12,30,${.05 + rnd() * .13})`; g.lineWidth = .7 + rnd() * .9;
    for (const ox of [0, x > s / 2 ? -s : s]) for (const oy of [0, y > s / 2 ? -s : s]) {
      g.beginPath(); g.moveTo(x + ox, y + oy); g.quadraticCurveTo(x + ox + Math.cos(a) * L / 2, y + oy + Math.sin(a) * L / 2, x + ox + Math.cos(b) * L, y + oy + Math.sin(b) * L); g.stroke();
    }
  }
  return k;
}
const pattern = (g, k) => { const p = g.createPattern(k, 'repeat'); p.setTransform(new DOMMatrix().scale(1 / DPR)); return p; };
function use(dpr) { if (weaveK && dpr === DPR) return; DPR = dpr; seed = 7; weaveK = weaveTile(Math.max(2, Math.round(2 * DPR)), .3); feltK = feltTile(); }
function on(ctx, s, draw) { const old = [c, weave, felt]; c = ctx; if (s != null) seed = s; weave = pattern(c, weaveK); felt = pattern(c, feltK); const r = draw(ctx); [c, weave, felt] = old; return r; }
const canvas = (w, h) => { const k = document.createElement('canvas'); k.width = Math.ceil(w * DPR); k.height = Math.ceil(h * DPR); k.getContext('2d').scale(DPR, DPR); return k; };

/* ------------------------------------------------------------ geometry */
const rect = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const oval = (x, y, rx, ry = rx, n = 26) => Array.from({length: n}, (_, i) => [x + Math.cos(i / n * 6.283) * rx, y + Math.sin(i / n * 6.283) * ry]);
function resample(p, step, closed = true) {
  const q = closed ? [...p, p[0]] : p, out = [q[0]]; let need = step;
  for (let i = 1; i < q.length; i++) {
    let [ax, ay] = q[i - 1]; const [bx, by] = q[i]; let d = Math.hypot(bx - ax, by - ay);
    while (d >= need) { const f = need / d; ax += (bx - ax) * f; ay += (by - ay) * f; out.push([ax, ay]); d -= need; need = step; }
    need -= d;
  }
  if (closed && out.length > 3) { const a = out[out.length - 1]; if (Math.hypot(a[0] - out[0][0], a[1] - out[0][1]) < step * .5) out.pop(); }
  return out;
}
const smooth = (p, n) => { for (; n > 0; n--) p = p.map((q, i) => { const a = p[(i + p.length - 1) % p.length], b = p[(i + 1) % p.length]; return [(a[0] + q[0] * 2 + b[0]) / 4, (a[1] + q[1] * 2 + b[1]) / 4]; }); return p; };
function cut(p, step = 3, amp = .5, n = 2) { // hand-cut edge: round corners, slow wobble
  const ph = rnd() * 6.28, q = smooth(resample(p, step), n);
  return q.map(([x, y], i) => [x + Math.sin(i * .37 + ph) * amp + (rnd() - .5) * amp * .5, y + Math.cos(i * .31 + ph) * amp + (rnd() - .5) * amp * .5]);
}
const area = p => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2;
function inset(p, d) {
  const s = area(p) > 0 ? 1 : -1;
  return p.map((q, i) => { const a = p[(i + p.length - 2) % p.length], b = p[(i + 2) % p.length], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; return [q[0] - dy / l * d * s, q[1] + dx / l * d * s]; });
}
const path = (p, closed = true) => { c.beginPath(); p.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); if (closed) c.closePath(); };

/* ------------------------------------------------------------ materials */
function stitch(p, {color = C.cream, len = 6, gap = 4, w = 1.5, closed = true, alpha = 1} = {}) {
  const q = resample(p, 1, closed), per = len + gap;
  c.save(); c.lineCap = 'round'; c.globalAlpha = alpha;
  for (let i = Math.floor(rnd() * gap); i + len + 1 < q.length; i += per) {
    const a = q[Math.round(i)], b = q[Math.round(i + len)], j = () => (rnd() - .5) * w * .35, ax = a[0] + j(), ay = a[1] + j(), bx = b[0] + j(), by = b[1] + j();
    const seg = (col, lw, ox, oy) => { c.strokeStyle = col; c.lineWidth = lw; c.beginPath(); c.moveTo(ax + ox, ay + oy); c.lineTo(bx + ox, by + oy); c.stroke(); };
    seg('rgba(4,8,22,.5)', w * 1.15, w * .35, w * .6); seg(color, w, 0, 0);
    if (w > 1.1) seg('rgba(255,255,255,.35)', w * .3, -w * .1, -w * .22);
  }
  c.restore();
}
function cloth(p, color, {lift = 3, tex = felt, stitch: st, hair = 1, inner = 2.6, alpha = 1} = {}) {
  c.save(); c.globalAlpha = alpha;
  if (lift) { c.save(); c.shadowColor = 'rgba(3,6,18,.62)'; c.shadowBlur = lift * 2.2 * DPR; c.shadowOffsetX = lift * .35 * DPR; c.shadowOffsetY = lift * .8 * DPR; c.fillStyle = color; path(p); c.fill(); c.restore(); }
  c.fillStyle = color; path(p); c.fill();
  if (hair) { // loose fibres along the cut edge
    c.strokeStyle = color; c.lineWidth = .5; c.globalAlpha = alpha * .75; c.beginPath();
    for (let i = 0; i < p.length; i++) if (rnd() < .5 * hair) { const [x, y] = p[i], a = rnd() * 6.28, L = 1 + rnd() * 2; c.moveTo(x, y); c.lineTo(x + Math.cos(a) * L, y + Math.sin(a) * L); }
    c.stroke(); c.globalAlpha = alpha;
  }
  c.save(); path(p); c.clip(); c.fillStyle = tex; c.fill();
  c.lineWidth = 2.4; c.strokeStyle = 'rgba(255,255,255,.2)'; c.save(); c.translate(.7, 1); path(p); c.stroke(); c.restore();
  c.strokeStyle = 'rgba(3,6,20,.3)'; c.translate(-.7, -1); path(p); c.stroke(); c.restore();
  c.restore();
  if (st) stitch(inset(p, inner), st);
}
const piece = (p, color, o = {}) => cloth(cut(p, o.step, o.amp, o.round), color, o);
function button(x, y, r, color, holes = 4) {
  cloth(oval(x, y, r), color, {lift: r * .28, hair: 0});
  c.strokeStyle = 'rgba(3,6,20,.28)'; c.lineWidth = r * .12; c.beginPath(); c.arc(x, y, r * .7, 0, 6.29); c.stroke();
  c.fillStyle = 'rgba(8,12,30,.75)';
  for (let i = 0; i < holes; i++) { const a = i / holes * 6.283 + .785; c.beginPath(); c.arc(x + Math.cos(a) * r * .3, y + Math.sin(a) * r * .3, r * .13, 0, 6.29); c.fill(); }
}
function knot(x, y, r, color) { // French knot
  c.save(); c.shadowColor = 'rgba(3,6,18,.7)'; c.shadowBlur = r * DPR; c.shadowOffsetY = r * .5 * DPR; c.fillStyle = color; c.beginPath(); c.arc(x, y, r, 0, 6.29); c.fill(); c.restore();
  c.strokeStyle = 'rgba(60,20,10,.28)'; c.lineWidth = r * .22; c.beginPath(); c.arc(x, y, r * .55, .4, 4.6); c.stroke();
  c.strokeStyle = 'rgba(255,255,255,.5)'; c.beginPath(); c.arc(x, y, r * .68, 3.5, 4.9); c.stroke();
}

/* ------------------------------------------------------------ the cloth itself */
function ground(W, H) {
  c.fillStyle = C.cloth; c.fillRect(0, 0, W, H);
  for (let i = 0; i < 46; i++) { // uneven indigo dye
    const x = rnd() * W, y = rnd() * H, r = 90 + rnd() * 280, g = c.createRadialGradient(x, y, 0, x, y, r), k = rnd() < .5 ? '86,116,182' : '6,10,28';
    g.addColorStop(0, `rgba(${k},.09)`); g.addColorStop(1, `rgba(${k},0)`); c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2);
  }
  c.fillStyle = weave; c.fillRect(0, 0, W, H);
  const v = c.createRadialGradient(W * .6, H * .4, Math.min(W, H) * .3, W * .55, H * .45, Math.max(W, H) * .75);
  v.addColorStop(0, 'rgba(5,9,24,0)'); v.addColorStop(1, 'rgba(5,9,24,.5)'); c.fillStyle = v; c.fillRect(0, 0, W, H);
}

/* ------------------------------------------------------------ the 23 wards as patches; wards: lists of pixel rings */
function wards(rings, W, H, small, echoes = 3) {
  const wards = rings.map(w => w.filter(r => Math.abs(area(r)) > 60).map(r => smooth(resample(r, 3), 5))).filter(w => w.length);
  // echo quilting: stitched contours around the whole map
  const G = 5, gw = Math.ceil(W / G), gh = Math.ceil(H / G), m = document.createElement('canvas'); m.width = gw; m.height = gh;
  const g = m.getContext('2d', {willReadFrequently: true}); g.scale(1 / G, 1 / G); g.fillStyle = '#fff';
  wards.flat().forEach(r => { g.beginPath(); r.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.fill(); });
  const px = g.getImageData(0, 0, gw, gh).data, D = new Float32Array(gw * gh);
  for (let i = 0; i < D.length; i++) D[i] = px[i * 4 + 3] > 100 ? 0 : 1e6;
  const relax = (i, j, w) => { if (D[j] + w < D[i]) D[i] = D[j] + w; };
  for (let y = 1; y < gh - 1; y++) for (let x = 1; x < gw - 1; x++) { const i = y * gw + x; relax(i, i - 1, 1); relax(i, i - gw, 1); relax(i, i - gw - 1, 1.414); relax(i, i - gw + 1, 1.414); }
  for (let y = gh - 2; y > 0; y--) for (let x = gw - 2; x > 0; x--) { const i = y * gw + x; relax(i, i + 1, 1); relax(i, i + gw, 1); relax(i, i + gw + 1, 1.414); relax(i, i + gw - 1, 1.414); }
  const ring = lv => { // marching squares, segments chained into lines
    const next = new Map(), key = (x, y) => x.toFixed(2) + ',' + y.toFixed(2);
    const at = (x, y) => D[y * gw + x] - lv;
    for (let y = 2; y < gh - 3; y++) for (let x = 2; x < gw - 3; x++) {
      const v = [at(x, y), at(x + 1, y), at(x + 1, y + 1), at(x, y + 1)], k = [[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1]], e = [];
      for (let q = 0; q < 4; q++) { const a = v[q], b = v[(q + 1) % 4]; if ((a < 0) !== (b < 0)) { const f = a / (a - b), A = k[q], B = k[(q + 1) % 4]; e.push([[(A[0] + (B[0] - A[0]) * f) * G, (A[1] + (B[1] - A[1]) * f) * G], a < 0]); } }
      for (let q = 0; q + 1 < e.length; q += 2) { const [a, b] = e[q][1] ? [e[q][0], e[q + 1][0]] : [e[q + 1][0], e[q][0]]; next.set(key(...a), [a, b]); }
    }
    const out = [];
    while (next.size) { const line = []; let [k, s] = next.entries().next().value; while (s) { next.delete(k); line.push(s[0]); k = key(...s[1]); s = next.get(k); } if (line.length > 30) out.push(line); }
    return out;
  };
  const step = small ? 2.6 : 3.4;
  for (let i = 1; i <= echoes; i++) ring(step * i).forEach(l => stitch(smooth(l, 8), {closed: false, len: small ? 4 : 6, gap: small ? 4 : 5.5, w: small ? 1 : 1.35, color: '#a9b8dc', alpha: .62 - i * .36 / echoes}));
  // ward patches, neighbouring blues
  wards.forEach((w, i) => w.forEach(r => cloth(r, C.wards[(i * 7 + (i >> 2)) % 5], {lift: 2.2, tex: weave, hair: .4, stitch: {len: small ? 2.5 : 3.6, gap: small ? 2.5 : 3.4, w: small ? .6 : .85, color: '#93a5d0', alpha: .55}, inner: small ? 2.2 : 3.4})));
}

/* ------------------------------------------------------------ people and vehicles as small cloth puppets, in units of the city */
const st = (color, o = {}) => ({color, len: 4, gap: 3, w: 1, ...o});
function doll(x, y, s, col, extra, step = 1) { // felt person, feet at y; step swings the legs
  for (const k of [-1, 1]) stitch([[x + 2.6 * s * k, y - 9 * s], [x + (3.4 + 0 * k) * s * k * (step === 1 ? 1 : 0) + (step === 1 ? 0 : step * k * 5 * s), y - (step !== 1 && step * k < 0 ? 1.2 * s : 0)]], {closed: false, color: '#1c2744', len: 8 * s, gap: 1, w: 2.4 * s});
  piece([[x - 4 * s, y - 24 * s], [x + 4 * s, y - 24 * s], [x + 7 * s, y - 7 * s], [x - 7 * s, y - 7 * s]], col, {lift: 1.2 * s, step: 1.6, amp: .15, hair: .4});
  piece(oval(x, y - 29 * s, 5.8 * s), extra === 'old' ? '#e9e7e2' : '#2a2436', {lift: s, step: 1.5, amp: .1, hair: 0});
  piece(oval(x + .8 * s, y - 27.8 * s, 4.6 * s), C.skin, {lift: 0, step: 1.5, amp: .05, hair: 0});
  if (extra === 'bag') piece(rect(x + 6 * s, y - 14 * s, 8 * s, 6 * s), '#b08d62', {lift: .8, step: 1.5, amp: .1, hair: 0});
  if (extra === 'pack') piece(oval(x - 7 * s, y - 17 * s, 4 * s, 5.5 * s), C.coral, {lift: .8, step: 1.5, amp: .1, hair: 0});
  if (extra === 'old') stitch([[x + 9 * s, y - 15 * s], [x + (10 + (step === 1 ? 0 : step * 2.5)) * s, y]], {closed: false, color: '#d2a878', len: 7 * s, gap: .5, w: 1.6 * s});
  if (extra === 'pram') {
    piece([[x + 11 * s, y - 17 * s], [x + 27 * s, y - 17 * s], [x + 24 * s, y - 6 * s], [x + 14 * s, y - 6 * s]], C.yellow, {lift: 1, step: 1.6, amp: .15});
    piece([[x + 18 * s, y - 17 * s], [x + 19 * s, y - 25 * s], [x + 25 * s, y - 23 * s], [x + 27 * s, y - 17 * s]], C.coral, {lift: .8, step: 1.6, amp: .1});
    button(x + 14.5 * s, y - 2.5 * s, 3 * s, C.cream, 2); button(x + 23.5 * s, y - 2.5 * s, 3 * s, C.cream, 2);
  }
}
const car = col => { // body only, 46 wide, bottom at 0; the wheels turn separately
  piece([[0, 0], [1, -9], [10, -10], [15, -18], [31, -18], [37, -10], [45, -8], [46, 0]], col, {lift: 2, amp: .25, step: 2, round: 1, stitch: st(C.cream, {w: .8, len: 3, alpha: .7}), inner: 2});
  piece([[15, -10], [18, -15.5], [29, -15.5], [33, -10]], '#dfe6f6', {lift: .3, step: 1.5, amp: .1, hair: 0});
};
const van = () => {
  piece([[0, 0], [0, -22], [34, -22], [36, -14], [47, -12], [49, 0]], '#8fa3cb', {lift: 2, amp: .25, step: 2, round: 2, stitch: st(C.cream, {w: .8, len: 3, alpha: .8}), inner: 2});
  piece([[36, -10], [36.5, -13], [44, -11.5], [45, -8]], '#dfe6f6', {lift: .3, step: 1.5, amp: .1, hair: 0}); button(16, -12, 4, C.yellow);
};
const bus = () => {
  piece(rect(0, -28, 82, 29), C.cream, {lift: 2.4, amp: .3, round: 3, stitch: st('#a8977a', {w: .8}), inner: 2}); piece(rect(1, -9, 80, 5), C.coral, {lift: .4, step: 2, amp: .15, hair: 0});
  for (let i = 0; i < 5; i++) piece(rect(6 + i * 14.5, -23, 11, 10), i % 3 ? '#4d669f' : C.yellow, {lift: .4, step: 1.6, amp: .15, hair: 0});
};
const train = n => { for (let i = 0; i < n; i++) { const a = i * 73; piece(rect(a, -13, 70, 13), C.cream, {lift: 1, step: 2, amp: .15}); piece(rect(a + 1, -4, 68, 2.4), '#7ab08a', {lift: 0, step: 2, amp: .05, hair: 0}); for (let j = 0; j < 5; j++) piece(rect(a + 5 + j * 12.6, -11, 9, 5.5), C.yellow, {lift: 0, step: 1.5, amp: .1, hair: 0}); } };

/* ------------------------------------------------------------ city: a cloth cross-section, 270 units high */
const bump = (h, at, w) => Math.exp(-(((h - at) / w) ** 2));
const LIT = { // [on, off] hours for a window, from two random numbers
  office: (a, b) => [[7.4 + a * 1.6, 17.6 + b * b * 5]], home: (a, b) => a < .22 ? [[6.5, 22.6]] : [[5.8 + a, 7.8 + b * .8], [16.8 + a * 2, 21.8 + b * 2.6]],
  clinic: (a, b) => b < .3 ? [[0, 24]] : [[7.5 + a * .6, 18.5 + b]], school: (a, b) => [[7.3 + a * .5, 15.8 + b * 2.4]], shop: () => [[0, 24]]};
const FOLK = { // speed in units a second, how many at hour h, coats
  bag: [22, h => 4.4 * bump(h, 8, 1.1) + 4.2 * bump(h, 18.4, 1.7) + (h > 6 && h < 23.5 ? .9 : .25), [C.cream, C.yellow, '#8fa3cb']],
  pack: [19, h => 3 * bump(h, 7.9, .6) + 3 * bump(h, 15.7, 1), [C.yellow, '#8fa3cb', C.cream]],
  old: [9, h => 2.6 * bump(h, 10.6, 1.8) + 1.8 * bump(h, 14.6, 1.6), [C.coral, C.yellow, '#8fa3cb']],
  pram: [14, h => 2 * bump(h, 8.3, .8) + 2.2 * bump(h, 16.8, 1.2) + .7 * bump(h, 12, 3), [C.coral, C.cream]]};
function city(W, h) {
  const u = h / 270, LW = W / u, wide = LW > 700, G = 206, still = canvas(W, h), bright = canvas(W, h), panes = [], doors = [];
  const sprite = (w, hh, ox, oy, s, draw) => { const k = canvas(w * u, hh * u), g = k.getContext('2d'); g.scale(u, u); g.translate(ox, oy); on(g, s, draw); return {k, w, h: hh, ox, oy}; };
  bright.getContext('2d').scale(u, u);
  const lamp = (x, y, w, hh, kind, draw) => { on(bright.getContext('2d'), null, draw); panes.push({x: x - 1.6, y: y - 1.6, w: w + 3.2, h: hh + 3.6, on: LIT[kind](rnd(), rnd()), a: -1}); };
  still.getContext('2d').scale(u, u);
  on(still.getContext('2d'), 11, () => {
    const windows = (x, y, w, hh, cols, rows, kind, ww = .56, wh = .56) => {
      const dx = w / cols, dy = hh / rows;
      for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
        const r = [x + dx * (i + (1 - ww) / 2), y + dy * (j + (1 - wh) / 2), dx * ww, dy * wh];
        piece(rect(...r), '#22315a', {lift: .3, step: 1.6, amp: .22, hair: 0});
        lamp(...r, kind, () => piece(rect(...r), C.yellow, {lift: .5, step: 1.6, amp: .22, hair: 0}));
      }
    };
  const sky = [[-10, G]]; let x = -10;
  while (x < LW + 10) { const w = 18 + rnd() * 30, y = G - 62 - rnd() * 62; sky.push([x, y], [x + w, y]); x += w; }
  sky.push([LW + 10, G]);
  const tower = (tx, s) => { // Tokyo Tower
    piece([[tx - 25 * s, G], [tx - 9 * s, G - 92 * s], [tx - 3 * s, G - 150 * s], [tx + 3 * s, G - 150 * s], [tx + 9 * s, G - 92 * s], [tx + 25 * s, G], [tx + 13 * s, G], [tx, G - 34 * s], [tx - 13 * s, G]], C.coral, {lift: 2, amp: .3, round: 1, step: 2, stitch: st('#f8c9b4', {w: .8, len: 3}), inner: 2.2});
    piece(rect(tx - 12 * s, G - 98 * s, 24 * s, 8 * s), C.cream, {lift: 1, step: 2, amp: .2}); piece(rect(tx - 7 * s, G - 128 * s, 14 * s, 5 * s), C.cream, {lift: 1, step: 2, amp: .2});
    stitch([[tx, G - 150 * s], [tx, G - 172 * s]], {closed: false, color: C.cream, len: 5, gap: 2, w: 1.3});
  };
  const skytree = (tx, s) => {
    piece([[tx - 13 * s, G], [tx - 5 * s, G - 120 * s], [tx - 3.5 * s, G - 172 * s], [tx + 3.5 * s, G - 172 * s], [tx + 5 * s, G - 120 * s], [tx + 13 * s, G]], '#8fa3cb', {lift: 2, amp: .3, round: 1, step: 2, stitch: st('#dfe6f6', {w: .8, len: 3}), inner: 2});
    piece(rect(tx - 10 * s, G - 130 * s, 20 * s, 9 * s), C.cream, {lift: 1, step: 2, amp: .2}); piece(rect(tx - 7 * s, G - 158 * s, 14 * s, 6 * s), C.cream, {lift: 1, step: 2, amp: .2});
    stitch([[tx, G - 172 * s], [tx, G - 200 * s]], {closed: false, color: C.cream, len: 5, gap: 2, w: 1.3});
  };
  piece(sky, C.far, {lift: 3, amp: .6, round: 1, stitch: st('#6c80b2', {w: .9, alpha: .7}), inner: 4});
  tower(LW > 700 ? LW * .355 : LW * .7, 1.08); if (LW > 700) skytree(LW * .905, 1.02);
    // buildings
    const door = (x, w, hh, col) => { piece(rect(x - w / 2, G - hh + 2, w, hh), col, {lift: .8, step: 2, amp: .2}); doors.push(x); };
    const B = {
      office(x, w, h, col) { piece(rect(x, G - h, w, h + 4), col, {stitch: st(C.cream, {alpha: .75})}); windows(x + 6, G - h + 8, w - 12, h - 26, Math.max(2, Math.round(w / 14)), Math.round((h - 26) / 16), 'office'); door(x + w / 2, 12, 17, C.cream); },
      house(x, w, h, col, roof) { piece(rect(x + 3, G - h, w - 6, h + 4), col, {stitch: st('#7d6f58', {alpha: .6, w: .8})}); piece([[x - 4, G - h + 3], [x + w / 2, G - h - 24], [x + w + 4, G - h + 3]], roof, {lift: 2.4, stitch: st(C.cream, {alpha: .8}), inner: 3}); windows(x + 7, G - h + 7, w - 14, 17, 2, 1, 'home', .6, .8); door(x + w / 2, 10, 19, '#33477a'); },
      flats(x, w, h) { // cut open: rooms with people at home
        piece(rect(x, G - h, w, h + 4), C.cream, {lift: 3.2, stitch: st('#a8977a', {alpha: .75, w: .9}), inner: 2.2});
        const rows = Math.round((h - 8) / 32), rh = (h - 8) / rows;
        for (let j = 0; j < rows; j++) for (let i = 0; i < 2; i++) {
          const rx = x + 6 + i * (w - 9) / 2, ry = G - h + 6 + j * rh, rw = (w - 15) / 2;
          piece(rect(rx, ry, rw, rh - 5), '#2a3d6b', {lift: .4, step: 2, amp: .15, hair: 0});
          lamp(rx, ry, rw, rh - 5, 'home', () => {
            piece(rect(rx, ry, rw, rh - 5), C.yellow, {lift: .2, step: 2, amp: .15, hair: 0});
            if ((i + j) % 2) { piece(rect(rx + 4, ry + rh - 13, 13, 6), C.coral, {lift: .6, step: 2, amp: .2, hair: 0}); doll(rx + 10, ry + rh - 8, .5, '#4d669f'); }
            else { doll(rx + rw - 9, ry + rh - 5, .56, C.coral); piece(rect(rx + 4, ry + rh - 13, 11, 8), '#6b82b5', {lift: .5, step: 2, amp: .2, hair: 0}); }
          });
        }
        doors.push(x + w / 2);
      },
      clinic(x, w, h) {
        piece(rect(x, G - h, w, h + 4), C.cream, {stitch: st('#a8977a', {alpha: .75})}); const k = x + w / 2, y = G - h + 15;
        piece([[k - 3, y - 9], [k + 3, y - 9], [k + 3, y - 3], [k + 9, y - 3], [k + 9, y + 3], [k + 3, y + 3], [k + 3, y + 9], [k - 3, y + 9], [k - 3, y + 3], [k - 9, y + 3], [k - 9, y - 3], [k - 3, y - 3]], C.coral, {lift: 1, step: 1.5, amp: .15, round: 1, hair: 0});
        windows(x + 6, G - h + 28, w - 12, h - 46, 4, Math.max(1, Math.round((h - 46) / 17)), 'clinic'); door(k, 16, 17, '#6b82b5');
      },
      school(x, w, h) {
        piece(rect(x, G - h, w, h + 4), '#8fa3cb', {stitch: st(C.cream)});
        piece([[x + w / 2 - 15, G - h + 14], [x + w / 2 - 15, G - h - 14], [x + w / 2, G - h - 27], [x + w / 2 + 15, G - h - 14], [x + w / 2 + 15, G - h + 14]], C.cream, {lift: 2.4, stitch: st('#a8977a', {w: .8}), inner: 2.2});
        button(x + w / 2, G - h - 6, 6, C.yellow); windows(x + 6, G - h + 16, w - 12, h - 34, 6, Math.max(1, Math.round((h - 34) / 18)), 'school'); door(x + w / 2, 16, 18, '#33477a');
      },
      shop(x, w) {
        const h = 40, n = 7, dw = (w + 6) / n; piece(rect(x, G - h, w, h + 4), '#6b82b5', {stitch: st(C.cream)}); piece(rect(x + 5, G - 22, w - 10, 20), C.yellow, {lift: .6, step: 2, amp: .25, hair: 0}); doors.push(x + w / 2);
        for (let i = 0; i < n; i++) piece([[x - 3 + i * dw, G - h + 5], [x - 3 + (i + 1) * dw, G - h + 5], [x - 3 + (i + 1) * dw, G - h + 17], [x - 3 + (i + .5) * dw, G - h + 21], [x - 3 + i * dw, G - h + 17]], i % 2 ? C.cream : C.coral, {lift: .9, step: 2, amp: .15, round: 1, hair: 0});
      },
      trees(x, w) { for (const [f, r, k] of [[.24, 15, '#4f7f86'], [.72, 19, '#3f6b78']]) { const tx = x + w * f; piece(rect(tx - 2, G - 24, 4, 27), '#b08d62', {lift: .8, step: 2, amp: .2}); piece(oval(tx, G - 24 - r * .8, r, r * 1.08), k, {lift: 2.2, amp: .9, stitch: st('#b9d3d0', {w: .9, len: 3}), inner: 4}); } }
    };
    // one hand-ordered row, repeated until the page is full
  const row = [['office', 52, 104, C.mid[0]], ['house', 48, 38, C.cream, C.coral], ['flats', 74, 112], ['trees', 62], ['school', 104, 62], ['office', 44, 134, C.mid[2]], ['shop', 66], ['office', 56, 88, C.mid[1]], ['house', 50, 42, C.mid[3], '#33477a'], ['clinic', 72, 82], ['trees', 58], ['office', 48, 118, C.mid[4]], ['house', 46, 36, C.cream2, C.mid[0]], ['shop', 62], ['flats', 70, 82]];
    x = wide ? 8 : -30;
    for (let i = 0; x < LW; i++) { const [k, w, ...o] = row[(i + (wide ? 0 : 1)) % row.length]; B[k](x, w, ...o); x += w + 5 + rnd() * 7; }
    // pavement, road, and the cut edge that shows what runs below
    piece(rect(-10, G, LW + 20, 12), C.walk, {lift: 1.6, amp: .3, round: 0});
    piece(rect(-10, G + 9, LW + 20, 24), C.road, {lift: 1, amp: .3, round: 0});
    stitch([[0, G + 21], [LW, G + 21]], {closed: false, color: C.cream, len: 14, gap: 12, w: 1.6, alpha: .85});
    piece(rect(-10, G + 32, LW + 20, 60), C.soil, {lift: 2.4, tex: weave, amp: .5, round: 0, stitch: st('#7f92c2', {len: 5, gap: 4, alpha: .8}), inner: 3.5});
    piece(rect(LW * .06, G + 38, LW * .88, 17), '#0b1329', {lift: 0, amp: .3, round: 4});
  });

  /* moving things */
  const puppet = {};
  for (const k in FOLK) puppet[k] = FOLK[k][2].map((col, i) => [-1, 0, .99, 0].map((leg, f) => sprite(58, 46, 20, 40, 31 + i, () => doll(0, f % 2 ? -.8 : 0, 1, col, k, leg))));
  const wheel = col => sprite(14, 14, 7, 7, 5, () => button(0, 0, 4.6, col)), W1 = wheel(C.cream), W2 = wheel(C.yellow);
  const kinds = {bus: [sprite(92, 40, 4, 33, 41, bus), 82, [17, 65], W2], coral: [sprite(56, 30, 4, 23, 42, () => car(C.coral)), 46, [11, 35], W1], yellow: [sprite(56, 30, 4, 23, 43, () => car(C.yellow)), 46, [11, 35], W1], van: [sprite(60, 34, 4, 27, 44, van), 49, [11, 38], W1]};
  const cars = wide ? 4 : 2, metro = sprite(cars * 73 + 6, 18, 3, 15, 45, () => train(cars)), ML = cars * 73 - 3;
  // two lanes, driving on the left as in Tokyo: the near lane runs right to left
  const lanes = [{dir: 1, y: G + 18, v: 34, list: wide ? ['bus', 'yellow'] : ['bus']}, {dir: -1, y: G + 28, v: 46, list: wide ? ['coral', 'van'] : ['coral']}];
  const loop = LW + 220;
  lanes.forEach((l, i) => l.list = l.list.map((k, j) => ({k, x: (j + (i ? .62 : .3)) / l.list.length * loop, show: true})));
  const folk = [];
  let hour = 18.67, tick = 0, acc = 0, metroX = LW * .5, metroDir = 1, metroWait = 0;
  const hash = () => Math.random();
  function recruit(anywhere) {
    const w = Object.keys(FOLK).map(k => [k, FOLK[k][1](hour)]), dens = Math.min(1, LW / 1350), goal = Math.min(wide ? 13 : 5, w.reduce((a, b) => a + b[1], 0) * (wide ? dens * 1.25 : .6));
    if (folk.length >= goal || !anywhere && hash() > .18) return folk.length < goal;
    let r = hash() * w.reduce((a, b) => a + b[1], 0), k = w[0][0];
    for (const [n, q] of w) if ((r -= q) <= 0) { k = n; break; }
    const a = doors[Math.floor(hash() * doors.length)], far = doors.filter(d => Math.abs(d - a) > 90 && Math.abs(d - a) < 420), b = far[Math.floor(hash() * far.length)];
    if (b == null) return true;
    const p = {k, a, b, x: anywhere ? a + (b - a) * hash() : a, set: Math.floor(hash() * puppet[k].length), f: Math.floor(hash() * 4), v: FOLK[k][0] * (.85 + hash() * .3), y: G + 7 + hash() * 3};
    if (!folk.some(q => Math.abs(q.x - p.x) < 16)) folk.push(p);
    return true;
  }
  const put = (g, s, x, y, flip) => { g.save(); g.translate(x, y); if (flip) g.scale(-1, 1); g.drawImage(s.k, -s.ox, -s.oy, s.w, s.h); g.restore(); };
  function advance(dt) {
    tick++;
    for (const p of panes) { const want = p.on.some(([a, b]) => hour >= a && hour < b || hour + 24 < b) ? 1 : 0; p.a = p.a < 0 ? want : p.a + (want - p.a) * .4; if (Math.abs(want - p.a) < .03) p.a = want; }
    recruit(false);
    for (let i = folk.length - 1; i >= 0; i--) { const p = folk[i], d = Math.sign(p.b - p.a); p.x += d * p.v * dt; if ((p.b - p.x) * d <= 0) folk.splice(i, 1); }
    for (const l of lanes) for (const q of l.list) { q.x += l.v * dt; if (q.x > loop) { q.x -= loop; q.show = hash() < (hour > 6 && hour < 22 ? 1 : .35); } }
    if (metroWait > 0) metroWait -= dt;
    else { metroX += metroDir * 210 * dt; if (metroX > LW + 40 || metroX < -ML - 40) { metroDir *= -1; metroWait = hour > .8 && hour < 4.8 ? 2 : 2.5 + hash() * 3; } }
  }
  function paint(g) {
    const s = DPR * u;
    g.setTransform(DPR, 0, 0, DPR, 0, 0); g.clearRect(0, 0, W, h); g.scale(u, u);
    for (const p of panes) if (p.a > 0) { g.globalAlpha = p.a; g.drawImage(bright, p.x * s, p.y * s, p.w * s, p.h * s, p.x, p.y, p.w, p.h); }
    g.globalAlpha = 1;
    for (const p of folk) { const near = Math.min(Math.abs(p.x - p.a), Math.abs(p.b - p.x)); g.globalAlpha = Math.min(1, near / 7); put(g, puppet[p.k][p.set][(Math.floor(tick / 2) + p.f) % 4], p.x, p.y - (near < 7 ? (7 - near) * .5 : 0), p.b < p.a); }
    g.globalAlpha = 1;
    for (const l of lanes) for (const q of l.list) if (q.show) {
      const [body, len, wheels, wh] = kinds[q.k], left = q.x - 110, x = l.dir > 0 ? left : LW - left, y = l.y + (tick + q.k.length) % 6 / 12;
      put(g, body, x, y, l.dir < 0);
      for (const w of wheels) { g.save(); g.translate(x + l.dir * w, l.y); g.rotate(l.dir * q.x / 4.6); g.drawImage(wh.k, -7, -7, 14, 14); g.restore(); }
    }
    g.save(); g.beginPath(); g.roundRect(LW * .06 + 2, G + 38, LW * .88 - 4, 17, 6); g.clip(); put(g, metro, metroX, G + 53.5 + tick % 2 * .4, false); g.restore();
  }
  return {still, G: G * u, live(g, dt, h) { hour = h; if (!folk.length && tick === 0) for (let i = 0; i < 40 && recruit(true); i++); if (dt === 0) { if (!tick) advance(0); paint(g); return; } acc += dt; if (acc < 1 / 12 && tick) return; advance(Math.min(acc, .2)); acc = 0; paint(g); }};
}

return {C, use, on, canvas, ground, wards, city, piece, cloth, button, knot, stitch, oval, rect, resample, felt: g => pattern(g, feltK), rnd: () => rnd(), pick: (a, w) => pick(a, w), seed: s => { seed = s; }};
})();
