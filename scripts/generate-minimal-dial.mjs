/**
 * Generates a custom BCSDIAL watchface binary for Watch S12 (NJ-LJ5, 240x294):
 * - Pure black background (#000000)
 * - Smooth, rounded, anti-aliased white digital time (HH:MM) centered
 * - Rounded white Portuguese weekday + day number (e.g. "DOM 13") below the time
 */
import fs from 'node:fs';
import path from 'node:path';

const WIDTH = 240;
const HEIGHT = 294;

function encodeSolidBlackFmt4(w, h) {
  const rowTable = Buffer.alloc(h * 4);
  const rows = [];
  let relOff = h * 4;

  const rowChunks = [];
  let rem = w;
  while (rem > 0) {
    const run = Math.min(127, rem);
    rowChunks.push(Buffer.from([0x80 | run, 0x00, 0x00]));
    rem -= run;
  }
  const singleRow = Buffer.concat(rowChunks);

  for (let y = 0; y < h; y++) {
    const entry = ((relOff & 0x1fffff) | ((singleRow.length & 0x7ff) << 21)) >>> 0;
    rowTable.writeUInt32LE(entry, y * 4);
    rows.push(singleRow);
    relOff += singleRow.length;
  }

  return Buffer.concat([rowTable, ...rows]);
}

function encodeWhiteAlphaFmt3(w, h, alphaGrid) {
  const rowTable = Buffer.alloc(h * 4);
  const rows = [];
  let relOff = h * 4;

  for (let y = 0; y < h; y++) {
    const rowBytes = [];
    let x = 0;
    while (x < w) {
      const a = alphaGrid[y * w + x];
      let runLen = 1;
      while (x + runLen < w && runLen < 127 && alphaGrid[y * w + x + runLen] === a) {
        runLen++;
      }

      if (runLen >= 2 || a === 0) {
        const colorLo = a === 0 ? 0x00 : 0xff;
        const colorHi = a === 0 ? 0x00 : 0xff;
        rowBytes.push(0x80 | runLen, a, colorLo, colorHi);
        x += runLen;
      } else {
        const litStart = x;
        let litLen = 1;
        while (x + litLen < w && litLen < 127) {
          const cur = alphaGrid[y * w + x + litLen];
          const next = x + litLen + 1 < w ? alphaGrid[y * w + x + litLen + 1] : -1;
          if (cur === 0 || cur === next) break;
          litLen++;
        }
        rowBytes.push(litLen);
        for (let k = 0; k < litLen; k++) {
          const pa = alphaGrid[y * w + litStart + k];
          rowBytes.push(pa, 0xff, 0xff);
        }
        x += litLen;
      }
    }

    const rowBuf = Buffer.from(rowBytes);
    const entry = ((relOff & 0x1fffff) | ((rowBuf.length & 0x7ff) << 21)) >>> 0;
    rowTable.writeUInt32LE(entry, y * 4);
    rows.push(rowBuf);
    relOff += rowBuf.length;
  }

  return Buffer.concat([rowTable, ...rows]);
}

// --- SDF Primitives for Smooth Anti-Aliased Rounded Typography ---

function distSegment(px, py, ax, ay, bx, by) {
  const pax = px - ax;
  const pay = py - ay;
  const bax = bx - ax;
  const bay = by - ay;
  const denom = bax * bax + bay * bay;
  const t = denom > 0 ? Math.max(0, Math.min(1, (pax * bax + pay * bay) / denom)) : 0;
  const dx = pax - bax * t;
  const dy = pay - bay * t;
  return Math.hypot(dx, dy);
}

/**
 * Sample a smooth cubic Bezier curve into N line segments for SDF stroke rendering.
 */
function sampleCubic(p0, p1, p2, p3, steps = 16) {
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const mt = 1 - t;
    const x =
      mt * mt * mt * p0[0] +
      3 * mt * mt * t * p1[0] +
      3 * mt * t * t * p2[0] +
      t * t * t * p3[0];
    const y =
      mt * mt * mt * p0[1] +
      3 * mt * mt * t * p1[1] +
      3 * mt * t * t * p2[1] +
      t * t * t * p3[1];
    pts.push([x, y]);
  }
  return pts;
}

/**
 * Sample an elliptical arc from angle a0 to a1 (radians).
 */
function sampleArc(cx, cy, rx, ry, a0, a1, steps = 20) {
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const a = a0 + ((a1 - a0) * i) / steps;
    pts.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]);
  }
  return pts;
}

/**
 * Renders a list of polylines (in normalized 0..100 x 0..160 glyph space)
 * into a smooth anti-aliased alpha grid with rounded stroke caps & joins.
 */
function renderRoundedGlyph(polylines, w, h, strokeRadius, padX = 3, padY = 4) {
  const grid = new Uint8Array(w * h);
  const scaleX = (w - padX * 2) / 100;
  const scaleY = (h - padY * 2) / 160;

  // Pre-transform polylines to pixel coordinates
  const segs = [];
  for (const poly of polylines) {
    for (let i = 0; i < poly.length - 1; i++) {
      segs.push([
        padX + poly[i][0] * scaleX,
        padY + poly[i][1] * scaleY,
        padX + poly[i + 1][0] * scaleX,
        padY + poly[i + 1][1] * scaleY,
      ]);
    }
  }

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let minD = Infinity;
      const px = x + 0.5;
      const py = y + 0.5;
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        const d = distSegment(px, py, s[0], s[1], s[2], s[3]);
        if (d < minD) minD = d;
      }
      // Smooth 1.25px anti-aliased edge
      const edge = strokeRadius - minD;
      const alpha = Math.max(0, Math.min(255, Math.round(((edge + 0.65) / 1.3) * 255)));
      grid[y * w + x] = alpha;
    }
  }

  return grid;
}

// Smooth SF-Rounded style vector strokes (0..100 width, 0..160 height)
const ROUNDED_GLYPHS = {
  '0': [
    // Pill-shaped oval
    [
      ...sampleArc(50, 42, 34, 34, Math.PI, Math.PI * 2, 16),
      ...sampleArc(50, 118, 34, 34, 0, Math.PI, 16),
      [16, 42],
    ],
  ],
  '1': [
    [
      [26, 36],
      [54, 10],
      [54, 150],
    ],
    [
      [28, 150],
      [80, 150],
    ],
  ],
  '2': [
    [
      ...sampleArc(50, 44, 33, 34, Math.PI * 1.12, Math.PI * 2.15, 20),
      ...sampleCubic([80, 60], [72, 86], [34, 118], [18, 150], 14),
      [84, 150],
    ],
  ],
  '3': [
    [
      ...sampleArc(48, 42, 32, 32, Math.PI * 1.12, Math.PI * 2.5, 18),
      [44, 74],
    ],
    [
      [44, 74],
      ...sampleArc(48, 114, 36, 36, -Math.PI * 0.5, Math.PI * 0.9, 20),
    ],
  ],
  '4': [
    [
      [68, 150],
      [68, 10],
      [14, 104],
      [86, 104],
    ],
  ],
  '5': [
    [
      [80, 10],
      [24, 10],
      [20, 74],
      ...sampleCubic([20, 74], [36, 60], [66, 62], [78, 78], 10),
      ...sampleArc(48, 112, 36, 38, -Math.PI * 0.25, Math.PI * 0.88, 18),
    ],
  ],
  '6': [
    [
      ...sampleCubic([74, 14], [44, 14], [16, 56], [16, 112], 16),
      ...sampleArc(50, 112, 34, 38, Math.PI, Math.PI * 3, 24),
    ],
  ],
  '7': [
    [
      [16, 10],
      [84, 10],
      ...sampleCubic([84, 10], [64, 52], [46, 98], [36, 150], 14),
    ],
  ],
  '8': [
    sampleArc(50, 42, 31, 32, 0, Math.PI * 2, 22),
    sampleArc(50, 112, 35, 38, 0, Math.PI * 2, 24),
  ],
  '9': [
    [
      ...sampleArc(50, 48, 34, 38, 0, Math.PI * 2, 24),
    ],
    [
      ...sampleCubic([84, 48], [84, 102], [58, 144], [26, 148], 16),
    ],
  ],
  A: [
    [[14, 150], [50, 12], [86, 150]],
    [[26, 106], [74, 106]],
  ],
  B: [
    [
      [20, 150],
      [20, 12],
      [54, 12],
      ...sampleArc(54, 44, 28, 32, -Math.PI / 2, Math.PI / 2, 14),
      [20, 76],
    ],
    [
      [54, 76],
      ...sampleArc(54, 113, 32, 37, -Math.PI / 2, Math.PI / 2, 14),
      [20, 150],
    ],
  ],
  D: [
    [
      [20, 150],
      [20, 12],
      [48, 12],
      ...sampleArc(48, 81, 38, 69, -Math.PI / 2, Math.PI / 2, 18),
      [20, 150],
    ],
  ],
  E: [
    [[80, 12], [22, 12], [22, 150], [82, 150]],
    [[22, 78], [72, 78]],
  ],
  G: [
    [
      ...sampleArc(52, 81, 36, 69, -Math.PI * 0.25, -Math.PI * 1.95, 22),
      [86, 86],
      [54, 86],
    ],
  ],
  I: [
    [[50, 12], [50, 150]],
    [[26, 12], [74, 12]],
    [[26, 150], [74, 150]],
  ],
  M: [
    [[14, 150], [14, 14], [50, 96], [86, 14], [86, 150]],
  ],
  O: [
    sampleArc(50, 81, 36, 69, 0, Math.PI * 2, 24),
  ],
  Q: [
    sampleArc(50, 78, 36, 66, 0, Math.PI * 2, 24),
    [[58, 118], [88, 152]],
  ],
  R: [
    [
      [22, 150],
      [22, 12],
      [54, 12],
      ...sampleArc(54, 48, 30, 36, -Math.PI / 2, Math.PI / 2, 14),
      [22, 84],
    ],
    [[54, 84], [84, 150]],
  ],
  S: [
    [
      ...sampleArc(52, 44, 30, 32, -Math.PI * 0.12, -Math.PI * 1.45, 16),
      ...sampleArc(48, 114, 34, 36, -Math.PI * 0.5, Math.PI * 0.92, 18),
    ],
  ],
  T: [
    [[14, 12], [86, 12]],
    [[50, 12], [50, 150]],
  ],
  U: [
    [
      [18, 12],
      ...sampleArc(50, 114, 32, 36, Math.PI, 0, 16),
      [82, 12],
    ],
  ],
  X: [
    [[18, 12], [82, 150]],
    [[82, 12], [18, 150]],
  ],
};

function renderBigRoundedDigit(digit, w = 48, h = 76) {
  const polys = ROUNDED_GLYPHS[digit] || [];
  const grid = renderRoundedGlyph(polys, w, h, 4.3, 4, 5);
  return encodeWhiteAlphaFmt3(w, h, grid);
}

function renderRoundedColon(w = 14, h = 76) {
  const grid = new Uint8Array(w * h);
  const cx = w / 2;
  const r = 4.5;
  for (const cy of [25, 51]) {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
        const a = Math.max(0, Math.min(255, Math.round(((r - d + 0.65) / 1.3) * 255)));
        if (a > grid[y * w + x]) grid[y * w + x] = a;
      }
    }
  }
  return encodeWhiteAlphaFmt3(w, h, grid);
}

function renderRoundedWord(text, charW = 18, charH = 26, gap = 2, strokeR = 1.85) {
  const w = text.length * charW + Math.max(0, text.length - 1) * gap;
  const h = charH;
  const grid = new Uint8Array(w * h);

  for (let i = 0; i < text.length; i++) {
    const polys = ROUNDED_GLYPHS[text[i]] || [];
    const sub = renderRoundedGlyph(polys, charW, charH, strokeR, 2, 2);
    const ox = i * (charW + gap);
    for (let y = 0; y < charH; y++) {
      for (let x = 0; x < charW; x++) {
        grid[y * w + ox + x] = sub[y * charW + x];
      }
    }
  }
  return { w, h, buf: encodeWhiteAlphaFmt3(w, h, grid) };
}

// --- Build Sprite Data Pool ---
const spriteDataChunks = [];
const spriteTableEntries = [];
let currentRel = 0;

function addSpriteData(w, h, fmt, buf) {
  // CRITICAL: 4-byte align every sprite so the MCU never hits an unaligned uint32 rowTable read
  const pad = (4 - (buf.length % 4)) % 4;
  const alignedBuf = pad === 0 ? buf : Buffer.concat([buf, Buffer.alloc(pad)]);
  const rel = currentRel;
  spriteDataChunks.push(alignedBuf);
  currentRel += alignedBuf.length;
  return { w, h, rel, fmt };
}

function pushSpriteRef(ref) {
  const idx = spriteTableEntries.length;
  spriteTableEntries.push(ref);
  return idx;
}

// 0: Pure Black Background (240x294 fmt=4)
const bgRef = addSpriteData(WIDTH, HEIGHT, 4, encodeSolidBlackFmt4(WIDTH, HEIGHT));
const bgSpriteIdx = pushSpriteRef(bgRef);

// Big rounded digits 0..9 (48x76 fmt=3)
const bigDigitRefs = [];
for (let d = 0; d <= 9; d++) {
  bigDigitRefs.push(addSpriteData(48, 76, 3, renderBigRoundedDigit(String(d), 48, 76)));
}

const h1Start = spriteTableEntries.length;
for (let d = 0; d <= 9; d++) pushSpriteRef(bigDigitRefs[d]);
const h2Start = spriteTableEntries.length;
for (let d = 0; d <= 9; d++) pushSpriteRef(bigDigitRefs[d]);
const m1Start = spriteTableEntries.length;
for (let d = 0; d <= 9; d++) pushSpriteRef(bigDigitRefs[d]);
const m2Start = spriteTableEntries.length;
for (let d = 0; d <= 9; d++) pushSpriteRef(bigDigitRefs[d]);

// Rounded colon (14x76 fmt=3)
const colonRef = addSpriteData(14, 76, 3, renderRoundedColon(14, 76));
const colonSpriteIdx = pushSpriteRef(colonRef);

// Small rounded date digits 0..9 (18x26 fmt=3)
const smallDigitRefs = [];
for (let d = 0; d <= 9; d++) {
  const sp = renderRoundedWord(String(d), 18, 26, 0, 1.9);
  smallDigitRefs.push(addSpriteData(sp.w, sp.h, 3, sp.buf));
}

const d1Start = spriteTableEntries.length;
for (let d = 0; d <= 9; d++) pushSpriteRef(smallDigitRefs[d]);
const d2Start = spriteTableEntries.length;
for (let d = 0; d <= 9; d++) pushSpriteRef(smallDigitRefs[d]);

// Rounded Portuguese weekdays (14 entries = Sun..Sat x2)
const weekdaysPt = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SAB'];
const weekdayRefs = weekdaysPt.map((label) => {
  const sp = renderRoundedWord(label, 18, 26, 2, 1.85);
  return addSpriteData(sp.w, sp.h, 3, sp.buf);
});
const weekdayStart = spriteTableEntries.length;
for (let i = 0; i < 7; i++) pushSpriteRef(weekdayRefs[i]);
for (let i = 0; i < 7; i++) pushSpriteRef(weekdayRefs[i]);

// Preview sprite
const previewIdx = pushSpriteRef(bgRef);

// --- Build Widget Table (16 bytes each) ---
function makeWidget(type, sprIdx, x, y, src, cnt) {
  const w = Buffer.alloc(16, 0);
  w[0] = type;
  w[1] = sprIdx;
  w.writeUInt16LE(x, 2);
  w.writeUInt16LE(y, 4);
  w[12] = src;
  w[13] = cnt;
  return w;
}

// Centered HH:MM layout on 240x294:
// H1(14, w=48) + H2(64, w=48) + Colon(113, w=14) + M1(128, w=48) + M2(178, w=48) -> total 212px centered (14px margins)
// Below time at y=184: Weekday "DOM" (x=66, w=58) + Day "13" (x=134, x=154)
const widgets = [
  makeWidget(0x00, bgSpriteIdx, 0, 0, 0x00, 1),
  makeWidget(0x01, h1Start, 14, 84, 0x0a, 17),
  makeWidget(0x01, h2Start, 64, 84, 0x0b, 17),
  makeWidget(0x00, colonSpriteIdx, 113, 84, 0x00, 1),
  makeWidget(0x01, m1Start, 128, 84, 0x0c, 17),
  makeWidget(0x01, m2Start, 178, 84, 0x0d, 17),
  makeWidget(0x03, weekdayStart, 64, 184, 0x01, 14),
  makeWidget(0x01, d1Start, 134, 184, 0x10, 17),
  makeWidget(0x01, d2Start, 154, 184, 0x11, 17),
  makeWidget(0x08, previewIdx, 0, 0, 0x00, 1),
];

const widgetTable = Buffer.concat(widgets);
const spriteTable = Buffer.alloc(spriteTableEntries.length * 12);
spriteTableEntries.forEach((s, i) => {
  const off = i * 12;
  spriteTable.writeUInt16LE(s.w, off);
  spriteTable.writeUInt16LE(s.h, off + 2);
  spriteTable.writeUInt32LE(s.rel, off + 4);
  spriteTable.writeUInt32LE(s.fmt, off + 8);
});

const spriteData = Buffer.concat(spriteDataChunks);
const footer = Buffer.from('BCBC', 'ascii');
const totalSize = 0x100 + widgetTable.length + spriteTable.length + spriteData.length + footer.length;

const header = Buffer.alloc(0x100, 0xff);
header.write('BCSDIAL20261213224000', 0, 'ascii');
header[0x15] = 0x00;
header[0x16] = 0x01;
header.writeUInt16LE(0x2c9a, 0x20);
header.writeUInt32LE(widgetTable.length, 0x22);
header.writeUInt32LE(spriteTable.length, 0x26);
header.writeUInt32LE(totalSize - 4, 0x40);

const finalBin = Buffer.concat([header, widgetTable, spriteTable, spriteData, footer]);
const outPath = path.resolve('c:/DEV/SMART WATCH/public/watchfaces/minimal-white.bin');
fs.writeFileSync(outPath, finalBin);

console.log(`Generated rounded ${outPath}: ${finalBin.length} bytes (${widgets.length} widgets, ${spriteTableEntries.length} sprites)`);
