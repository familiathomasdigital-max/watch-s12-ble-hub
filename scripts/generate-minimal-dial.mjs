/**
 * Generates a 100% custom BCSDIAL watchface binary for Watch S12 (NJ-LJ5, 240x294):
 * - Pure black background (#000000)
 * - Big crisp white digital time (HH:MM) centered
 * - White Portuguese weekday + day number (e.g. "DOM 13") below the time
 */
import fs from 'node:fs';
import path from 'node:path';

const WIDTH = 240;
const HEIGHT = 294;

/**
 * Encodes an opaque 240x294 pure black background in BCSDIAL fmt=4 (RGB565 RLE).
 */
function encodeSolidBlackFmt4(w, h) {
  const rowTable = Buffer.alloc(h * 4);
  const rows = [];
  let relOff = h * 4;

  // Build single solid black row (RGB565 0x0000)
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

/**
 * Encodes a grayscale alpha bitmap (0..255) rendered in pure white (RGB565 0xFFFF)
 * into BCSDIAL fmt=3 (ARGB8565 row-indexed RLE).
 */
function encodeWhiteAlphaFmt3(w, h, alphaGrid) {
  const rowTable = Buffer.alloc(h * 4);
  const rows = [];
  let relOff = h * 4;

  for (let y = 0; y < h; y++) {
    const rowBytes = [];
    let x = 0;
    while (x < w) {
      const a = alphaGrid[y * w + x];
      // Check for RLE run of identical alpha
      let runLen = 1;
      while (x + runLen < w && runLen < 127 && alphaGrid[y * w + x + runLen] === a) {
        runLen++;
      }

      if (runLen >= 2 || a === 0) {
        // RLE run: [0x80 | len] [alpha] [lo] [hi]
        const colorLo = a === 0 ? 0x00 : 0xff;
        const colorHi = a === 0 ? 0x00 : 0xff;
        rowBytes.push(0x80 | runLen, a, colorLo, colorHi);
        x += runLen;
      } else {
        // Literal run of non-repeating pixels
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

// Clean 5x7 pixel font for digits, colon, and Portuguese uppercase letters
const FONT_5X7 = {
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['01110', '10000', '11110', '10001', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  ':': ['00000', '00100', '00100', '00000', '00100', '00100', '00000'],
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01110'],
  I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
  M: ['10001', '11011', '10101', '10001', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
};

/**
 * Renders a smooth, rounded big digit (46x74) using thick geometric strokes
 */
function renderBigDigit(digit, w = 46, h = 74) {
  const grid = new Uint8Array(w * h);
  const t = 8; // stroke thickness
  const pad = 4;

  const fillRect = (x0, y0, x1, y1) => {
    for (let y = Math.max(0, Math.floor(y0)); y < Math.min(h, Math.ceil(y1)); y++) {
      for (let x = Math.max(0, Math.floor(x0)); x < Math.min(w, Math.ceil(x1)); x++) {
        grid[y * w + x] = 255;
      }
    }
  };

  // 7-segment modern rounded layout
  const left = pad;
  const right = w - pad;
  const top = pad;
  const mid = Math.floor(h / 2);
  const bot = h - pad;

  const segs = {
    '0': ['a', 'b', 'c', 'd', 'e', 'f'],
    '1': ['b', 'c'],
    '2': ['a', 'b', 'g', 'e', 'd'],
    '3': ['a', 'b', 'g', 'c', 'd'],
    '4': ['f', 'g', 'b', 'c'],
    '5': ['a', 'f', 'g', 'c', 'd'],
    '6': ['a', 'f', 'g', 'e', 'c', 'd'],
    '7': ['a', 'b', 'c'],
    '8': ['a', 'b', 'c', 'd', 'e', 'f', 'g'],
    '9': ['a', 'b', 'c', 'd', 'f', 'g'],
  }[digit] || [];

  for (const s of segs) {
    if (s === 'a') fillRect(left, top, right, top + t);
    if (s === 'd') fillRect(left, bot - t, right, bot);
    if (s === 'g') fillRect(left, mid - t / 2, right, mid + t / 2);
    if (s === 'f') fillRect(left, top, left + t, mid + t / 2);
    if (s === 'e') fillRect(left, mid - t / 2, left + t, bot);
    if (s === 'b') fillRect(right - t, top, right, mid + t / 2);
    if (s === 'c') fillRect(right - t, mid - t / 2, right, bot);
  }

  return encodeWhiteAlphaFmt3(w, h, grid);
}

function renderColon(w = 14, h = 74) {
  const grid = new Uint8Array(w * h);
  const fillDot = (cy) => {
    for (let y = cy - 5; y <= cy + 5; y++) {
      for (let x = 2; x < w - 2; x++) {
        grid[y * w + x] = 255;
      }
    }
  };
  fillDot(24);
  fillDot(50);
  return encodeWhiteAlphaFmt3(w, h, grid);
}

function renderTextSprite(text, scale = 3, padX = 2, padY = 2) {
  const charW = 5 * scale;
  const charH = 7 * scale;
  const gap = scale;
  const w = text.length * charW + Math.max(0, text.length - 1) * gap + padX * 2;
  const h = charH + padY * 2;
  const grid = new Uint8Array(w * h);

  for (let ci = 0; ci < text.length; ci++) {
    const ch = text[ci];
    const glyph = FONT_5X7[ch];
    if (!glyph) continue;
    const ox = padX + ci * (charW + gap);
    for (let gy = 0; gy < 7; gy++) {
      for (let gx = 0; gx < 5; gx++) {
        if (glyph[gy][gx] === '1') {
          for (let sy = 0; sy < scale; sy++) {
            for (let sx = 0; sx < scale; sx++) {
              const px = ox + gx * scale + sx;
              const py = padY + gy * scale + sy;
              grid[py * w + px] = 255;
            }
          }
        }
      }
    }
  }
  return { w, h, buf: encodeWhiteAlphaFmt3(w, h, grid) };
}

// --- Build Sprite Data Pool ---
const spriteDataChunks = [];
const spriteTableEntries = []; // { w, h, rel, fmt }
let currentRel = 0;

function addSpriteData(w, h, fmt, buf) {
  const rel = currentRel;
  spriteDataChunks.push(buf);
  currentRel += buf.length;
  return { w, h, rel, fmt };
}

function pushSpriteRef(ref) {
  const idx = spriteTableEntries.length;
  spriteTableEntries.push(ref);
  return idx;
}

// 0: Background (240x294 pure black fmt=4)
const bgRef = addSpriteData(WIDTH, HEIGHT, 4, encodeSolidBlackFmt4(WIDTH, HEIGHT));
const bgSpriteIdx = pushSpriteRef(bgRef);

// Big digits 0..9 (46x74 fmt=3) — shared data pool, referenced 4 times (H1, H2, M1, M2)
const bigDigitRefs = [];
for (let d = 0; d <= 9; d++) {
  bigDigitRefs.push(addSpriteData(46, 74, 3, renderBigDigit(String(d), 46, 74)));
}

const h1Start = spriteTableEntries.length;
for (let d = 0; d <= 9; d++) pushSpriteRef(bigDigitRefs[d]);
const h2Start = spriteTableEntries.length;
for (let d = 0; d <= 9; d++) pushSpriteRef(bigDigitRefs[d]);
const m1Start = spriteTableEntries.length;
for (let d = 0; d <= 9; d++) pushSpriteRef(bigDigitRefs[d]);
const m2Start = spriteTableEntries.length;
for (let d = 0; d <= 9; d++) pushSpriteRef(bigDigitRefs[d]);

// Colon sprite (14x74 fmt=3)
const colonRef = addSpriteData(14, 74, 3, renderColon(14, 74));
const colonSpriteIdx = pushSpriteRef(colonRef);

// Small date digits 0..9 (scale=3 -> 19x25 fmt=3)
const smallDigitRefs = [];
for (let d = 0; d <= 9; d++) {
  const sp = renderTextSprite(String(d), 3, 2, 2);
  smallDigitRefs.push(addSpriteData(sp.w, sp.h, 3, sp.buf));
}

const d1Start = spriteTableEntries.length;
for (let d = 0; d <= 9; d++) pushSpriteRef(smallDigitRefs[d]);
const d2Start = spriteTableEntries.length;
for (let d = 0; d <= 9; d++) pushSpriteRef(smallDigitRefs[d]);

// Weekday sprites (14 entries = Sun..Sat x2 languages, matching dial-1/dial-3 cnt=0x0E)
const weekdaysPt = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SAB'];
const weekdayRefs = weekdaysPt.map((label) => {
  const sp = renderTextSprite(label, 3, 2, 2);
  return addSpriteData(sp.w, sp.h, 3, sp.buf);
});
const weekdayStart = spriteTableEntries.length;
for (let i = 0; i < 7; i++) pushSpriteRef(weekdayRefs[i]);
for (let i = 0; i < 7; i++) pushSpriteRef(weekdayRefs[i]);

// Preview sprite (reuse black bgRef)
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
// H1(16) + 46 + gap(4) + H2(66) + 46 + Colon(113, w=14) + M1(128) + 46 + gap(4) + M2(178) + 46 = 224 (16px margins!)
// Below time at y=184: Weekday "DOM" (x=68, w=55) + Day "13" (x=132, x=152)
const widgets = [
  makeWidget(0x00, bgSpriteIdx, 0, 0, 0x00, 1),
  makeWidget(0x01, h1Start, 16, 86, 0x0a, 17),
  makeWidget(0x01, h2Start, 66, 86, 0x0b, 17),
  makeWidget(0x00, colonSpriteIdx, 113, 86, 0x00, 1),
  makeWidget(0x01, m1Start, 128, 86, 0x0c, 17),
  makeWidget(0x01, m2Start, 178, 86, 0x0d, 17),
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

// --- Build 256-byte Header ---
const header = Buffer.alloc(0x100, 0xff);
header.write('BCSDIAL20261213223000', 0, 'ascii');
header[0x15] = 0x00;
header[0x16] = 0x01;
header.writeUInt16LE(0x2c99, 0x20);
header.writeUInt32LE(widgetTable.length, 0x22);
header.writeUInt32LE(spriteTable.length, 0x26);
header.writeUInt32LE(totalSize - 4, 0x40);

const finalBin = Buffer.concat([header, widgetTable, spriteTable, spriteData, footer]);
const outPath = path.resolve('c:/DEV/SMART WATCH/public/watchfaces/minimal-white.bin');
fs.writeFileSync(outPath, finalBin);

console.log(`Generated ${outPath}: ${finalBin.length} bytes (${widgets.length} widgets, ${spriteTableEntries.length} sprites)`);
