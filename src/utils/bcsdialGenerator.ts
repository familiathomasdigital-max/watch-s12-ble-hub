/**
 * Client-side BCSDIAL watchface binary generator for Watch S12 (NJ-LJ5, 240x294).
 * Renders smooth anti-aliased rounded typography (SDF) directly in the browser
 * and encodes into verified fmt=4 (RGB565 RLE) + fmt=3 (ARGB8565 RLE).
 */

export type FontWeightOption = 'thin' | 'regular' | 'bold';

export interface WatchfaceStudioConfig {
  bgColor: string;
  timeColor: string;
  dateColor: string;
  weight: FontWeightOption;
  showDate: boolean;
}

const WIDTH = 240;
const HEIGHT = 294;

/** Converts `#RRGGBB` into RGB565 little-endian `[lo, hi]` bytes. */
function hexToRgb565Bytes(hex: string): [number, number] {
  const clean = hex.replace('#', '');
  const r = Number.parseInt(clean.slice(0, 2), 16) || 0;
  const g = Number.parseInt(clean.slice(2, 4), 16) || 0;
  const b = Number.parseInt(clean.slice(4, 6), 16) || 0;
  const rgb565 = ((r & 0xf8) << 8) | ((g & 0xfc) << 3) | (b >> 3);
  return [rgb565 & 0xff, (rgb565 >>> 8) & 0xff];
}

function concatBytes(chunks: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const c of chunks) total += c.byteLength;
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    out.set(c, off);
    off += c.byteLength;
  }
  return out;
}

function encodeSolidColorFmt4(w: number, h: number, bgHex: string): Uint8Array {
  const [lo, hi] = hexToRgb565Bytes(bgHex);
  const rowTable = new Uint8Array(h * 4);
  const rowView = new DataView(rowTable.buffer);

  const rowParts: number[] = [];
  let rem = w;
  while (rem > 0) {
    const run = Math.min(127, rem);
    rowParts.push(0x80 | run, lo, hi);
    rem -= run;
  }
  const singleRow = new Uint8Array(rowParts);
  const rows: Uint8Array[] = [];
  let relOff = h * 4;

  for (let y = 0; y < h; y++) {
    const entry = ((relOff & 0x1fffff) | ((singleRow.length & 0x7ff) << 21)) >>> 0;
    rowView.setUint32(y * 4, entry, true);
    rows.push(singleRow);
    relOff += singleRow.length;
  }

  return concatBytes([rowTable, ...rows]);
}

function encodeTintedAlphaFmt3(
  w: number,
  h: number,
  alphaGrid: Uint8Array,
  colorHex: string,
): Uint8Array {
  const [lo, hi] = hexToRgb565Bytes(colorHex);
  const rowTable = new Uint8Array(h * 4);
  const rowView = new DataView(rowTable.buffer);
  const rows: Uint8Array[] = [];
  let relOff = h * 4;

  for (let y = 0; y < h; y++) {
    const rowBytes: number[] = [];
    let x = 0;
    while (x < w) {
      const a = alphaGrid[y * w + x];
      let runLen = 1;
      while (x + runLen < w && runLen < 127 && alphaGrid[y * w + x + runLen] === a) {
        runLen++;
      }

      if (runLen >= 2 || a === 0) {
        const cLo = a === 0 ? 0x00 : lo;
        const cHi = a === 0 ? 0x00 : hi;
        rowBytes.push(0x80 | runLen, a, cLo, cHi);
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
          rowBytes.push(pa, lo, hi);
        }
        x += litLen;
      }
    }

    const rowBuf = new Uint8Array(rowBytes);
    const entry = ((relOff & 0x1fffff) | ((rowBuf.length & 0x7ff) << 21)) >>> 0;
    rowView.setUint32(y * 4, entry, true);
    rows.push(rowBuf);
    relOff += rowBuf.length;
  }

  return concatBytes([rowTable, ...rows]);
}

function distSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const pax = px - ax;
  const pay = py - ay;
  const bax = bx - ax;
  const bay = by - ay;
  const denom = bax * bax + bay * bay;
  const t = denom > 0 ? Math.max(0, Math.min(1, (pax * bax + pay * bay) / denom)) : 0;
  return Math.hypot(pax - bax * t, pay - bay * t);
}

type Pt = [number, number];

function sampleCubic(p0: Pt, p1: Pt, p2: Pt, p3: Pt, steps = 14): Pt[] {
  const pts: Pt[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const mt = 1 - t;
    pts.push([
      mt * mt * mt * p0[0] +
        3 * mt * mt * t * p1[0] +
        3 * mt * t * t * p2[0] +
        t * t * t * p3[0],
      mt * mt * mt * p0[1] +
        3 * mt * mt * t * p1[1] +
        3 * mt * t * t * p2[1] +
        t * t * t * p3[1],
    ]);
  }
  return pts;
}

function sampleArc(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  a0: number,
  a1: number,
  steps = 18,
): Pt[] {
  const pts: Pt[] = [];
  for (let i = 0; i <= steps; i++) {
    const a = a0 + ((a1 - a0) * i) / steps;
    pts.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]);
  }
  return pts;
}

const ROUNDED_GLYPHS: Record<string, Pt[][]> = {
  '0': [
    [
      ...sampleArc(50, 42, 34, 34, Math.PI, Math.PI * 2, 14),
      ...sampleArc(50, 118, 34, 34, 0, Math.PI, 14),
      [16, 42],
    ],
  ],
  '1': [
    [[26, 36], [54, 10], [54, 150]],
    [[28, 150], [80, 150]],
  ],
  '2': [
    [
      ...sampleArc(50, 44, 33, 34, Math.PI * 1.12, Math.PI * 2.15, 16),
      ...sampleCubic([80, 60], [72, 86], [34, 118], [18, 150], 12),
      [84, 150],
    ],
  ],
  '3': [
    [...sampleArc(48, 42, 32, 32, Math.PI * 1.12, Math.PI * 2.5, 16), [44, 74]],
    [[44, 74], ...sampleArc(48, 114, 36, 36, -Math.PI * 0.5, Math.PI * 0.9, 16)],
  ],
  '4': [[[68, 150], [68, 10], [14, 104], [86, 104]]],
  '5': [
    [
      [80, 10],
      [24, 10],
      [20, 74],
      ...sampleCubic([20, 74], [36, 60], [66, 62], [78, 78], 8),
      ...sampleArc(48, 112, 36, 38, -Math.PI * 0.25, Math.PI * 0.88, 16),
    ],
  ],
  '6': [
    [
      ...sampleCubic([74, 14], [44, 14], [16, 56], [16, 112], 14),
      ...sampleArc(50, 112, 34, 38, Math.PI, Math.PI * 3, 20),
    ],
  ],
  '7': [
    [[16, 10], [84, 10], ...sampleCubic([84, 10], [64, 52], [46, 98], [36, 150], 12)],
  ],
  '8': [
    sampleArc(50, 42, 31, 32, 0, Math.PI * 2, 18),
    sampleArc(50, 112, 35, 38, 0, Math.PI * 2, 20),
  ],
  '9': [
    sampleArc(50, 48, 34, 38, 0, Math.PI * 2, 20),
    sampleCubic([84, 48], [84, 102], [58, 144], [26, 148], 14),
  ],
  A: [[[14, 150], [50, 12], [86, 150]], [[26, 106], [74, 106]]],
  B: [
    [
      [20, 150],
      [20, 12],
      [54, 12],
      ...sampleArc(54, 44, 28, 32, -Math.PI / 2, Math.PI / 2, 12),
      [20, 76],
    ],
    [
      [54, 76],
      ...sampleArc(54, 113, 32, 37, -Math.PI / 2, Math.PI / 2, 12),
      [20, 150],
    ],
  ],
  D: [
    [
      [20, 150],
      [20, 12],
      [48, 12],
      ...sampleArc(48, 81, 38, 69, -Math.PI / 2, Math.PI / 2, 14),
      [20, 150],
    ],
  ],
  E: [[[80, 12], [22, 12], [22, 150], [82, 150]], [[22, 78], [72, 78]]],
  G: [
    [
      ...sampleArc(52, 81, 36, 69, -Math.PI * 0.25, -Math.PI * 1.95, 18),
      [86, 86],
      [54, 86],
    ],
  ],
  I: [[[50, 12], [50, 150]], [[26, 12], [74, 12]], [[26, 150], [74, 150]]],
  M: [[[14, 150], [14, 14], [50, 96], [86, 14], [86, 150]]],
  O: [sampleArc(50, 81, 36, 69, 0, Math.PI * 2, 18)],
  Q: [sampleArc(50, 78, 36, 66, 0, Math.PI * 2, 18), [[58, 118], [88, 152]]],
  R: [
    [
      [22, 150],
      [22, 12],
      [54, 12],
      ...sampleArc(54, 48, 30, 36, -Math.PI / 2, Math.PI / 2, 12),
      [22, 84],
    ],
    [[54, 84], [84, 150]],
  ],
  S: [
    [
      ...sampleArc(52, 44, 30, 32, -Math.PI * 0.12, -Math.PI * 1.45, 14),
      ...sampleArc(48, 114, 34, 36, -Math.PI * 0.5, Math.PI * 0.92, 14),
    ],
  ],
  T: [[[14, 12], [86, 12]], [[50, 12], [50, 150]]],
  U: [[[18, 12], ...sampleArc(50, 114, 32, 36, Math.PI, 0, 14), [82, 12]]],
  X: [[[18, 12], [82, 150]], [[82, 12], [18, 150]]],
};

function renderRoundedGlyph(
  polylines: Pt[][],
  w: number,
  h: number,
  strokeRadius: number,
  padX = 4,
  padY = 5,
): Uint8Array {
  const grid = new Uint8Array(w * h);
  const scaleX = (w - padX * 2) / 100;
  const scaleY = (h - padY * 2) / 160;

  const segs: [number, number, number, number][] = [];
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
      const edge = strokeRadius - minD;
      grid[y * w + x] = Math.max(
        0,
        Math.min(255, Math.round(((edge + 0.65) / 1.3) * 255)),
      );
    }
  }
  return grid;
}

function renderRoundedColon(w: number, h: number, r: number, colorHex: string): Uint8Array {
  const grid = new Uint8Array(w * h);
  const cx = w / 2;
  for (const cy of [25, 51]) {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
        const a = Math.max(0, Math.min(255, Math.round(((r - d + 0.65) / 1.3) * 255)));
        if (a > grid[y * w + x]) grid[y * w + x] = a;
      }
    }
  }
  return encodeTintedAlphaFmt3(w, h, grid, colorHex);
}

function renderRoundedWord(
  text: string,
  charW: number,
  charH: number,
  gap: number,
  strokeR: number,
  colorHex: string,
): { w: number; h: number; buf: Uint8Array } {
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
  return { w, h, buf: encodeTintedAlphaFmt3(w, h, grid, colorHex) };
}

function makeWidget(
  type: number,
  sprIdx: number,
  x: number,
  y: number,
  src: number,
  cnt: number,
): Uint8Array {
  const buf = new Uint8Array(16);
  const view = new DataView(buf.buffer);
  buf[0] = type;
  buf[1] = sprIdx;
  view.setUint16(2, x, true);
  view.setUint16(4, y, true);
  buf[12] = src;
  buf[13] = cnt;
  return buf;
}

export function generateCustomBcsdial(config: WatchfaceStudioConfig): Uint8Array {
  const bigRadius =
    config.weight === 'thin' ? 3.2 : config.weight === 'bold' ? 5.3 : 4.3;
  const smallRadius =
    config.weight === 'thin' ? 1.45 : config.weight === 'bold' ? 2.25 : 1.85;
  const colonRadius =
    config.weight === 'thin' ? 3.5 : config.weight === 'bold' ? 5.2 : 4.4;

  const spriteDataChunks: Uint8Array[] = [];
  const spriteTableEntries: { w: number; h: number; rel: number; fmt: number }[] = [];
  let currentRel = 0;

  const addSpriteData = (w: number, h: number, fmt: number, buf: Uint8Array) => {
    // CRITICAL: Pad every sprite to 4-byte boundary to prevent ARM/Jieli MCU HardFault on uint32 rowTable reads
    const pad = (4 - (buf.byteLength % 4)) % 4;
    const alignedBuf = pad === 0 ? buf : concatBytes([buf, new Uint8Array(pad)]);
    const rel = currentRel;
    spriteDataChunks.push(alignedBuf);
    currentRel += alignedBuf.byteLength;
    return { w, h, rel, fmt };
  };

  const pushSpriteRef = (ref: { w: number; h: number; rel: number; fmt: number }) => {
    const idx = spriteTableEntries.length;
    spriteTableEntries.push(ref);
    return idx;
  };

  // 0: Background
  const bgRef = addSpriteData(
    WIDTH,
    HEIGHT,
    4,
    encodeSolidColorFmt4(WIDTH, HEIGHT, config.bgColor),
  );
  const bgIdx = pushSpriteRef(bgRef);

  // Big rounded digits 0..9
  const bigDigitRefs = [];
  for (let d = 0; d <= 9; d++) {
    const grid = renderRoundedGlyph(
      ROUNDED_GLYPHS[String(d)],
      48,
      76,
      bigRadius,
      4,
      5,
    );
    bigDigitRefs.push(
      addSpriteData(48, 76, 3, encodeTintedAlphaFmt3(48, 76, grid, config.timeColor)),
    );
  }

  const h1Start = spriteTableEntries.length;
  for (let d = 0; d <= 9; d++) pushSpriteRef(bigDigitRefs[d]);
  const h2Start = spriteTableEntries.length;
  for (let d = 0; d <= 9; d++) pushSpriteRef(bigDigitRefs[d]);
  const m1Start = spriteTableEntries.length;
  for (let d = 0; d <= 9; d++) pushSpriteRef(bigDigitRefs[d]);
  const m2Start = spriteTableEntries.length;
  for (let d = 0; d <= 9; d++) pushSpriteRef(bigDigitRefs[d]);

  // Colon
  const colonRef = addSpriteData(
    14,
    76,
    3,
    renderRoundedColon(14, 76, colonRadius, config.timeColor),
  );
  const colonIdx = pushSpriteRef(colonRef);

  const timeY = config.showDate ? 84 : 109;
  const widgets: Uint8Array[] = [
    makeWidget(0x00, bgIdx, 0, 0, 0x00, 1),
    makeWidget(0x01, h1Start, 14, timeY, 0x0a, 17),
    makeWidget(0x01, h2Start, 64, timeY, 0x0b, 17),
    makeWidget(0x00, colonIdx, 113, timeY, 0x00, 1),
    makeWidget(0x01, m1Start, 128, timeY, 0x0c, 17),
    makeWidget(0x01, m2Start, 178, timeY, 0x0d, 17),
  ];

  if (config.showDate) {
    const smallDigitRefs = [];
    for (let d = 0; d <= 9; d++) {
      const sp = renderRoundedWord(String(d), 18, 26, 0, smallRadius, config.dateColor);
      smallDigitRefs.push(addSpriteData(sp.w, sp.h, 3, sp.buf));
    }
    const d1Start = spriteTableEntries.length;
    for (let d = 0; d <= 9; d++) pushSpriteRef(smallDigitRefs[d]);
    const d2Start = spriteTableEntries.length;
    for (let d = 0; d <= 9; d++) pushSpriteRef(smallDigitRefs[d]);

    const weekdaysPt = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SAB'];
    const weekdayRefs = weekdaysPt.map((label) => {
      const sp = renderRoundedWord(label, 18, 26, 2, smallRadius, config.dateColor);
      return addSpriteData(sp.w, sp.h, 3, sp.buf);
    });
    const weekdayStart = spriteTableEntries.length;
    for (let i = 0; i < 7; i++) pushSpriteRef(weekdayRefs[i]);
    for (let i = 0; i < 7; i++) pushSpriteRef(weekdayRefs[i]);

    widgets.push(
      makeWidget(0x03, weekdayStart, 64, 184, 0x01, 14),
      makeWidget(0x01, d1Start, 134, 184, 0x10, 17),
      makeWidget(0x01, d2Start, 154, 184, 0x11, 17),
    );
  }

  const previewIdx = pushSpriteRef(bgRef);
  widgets.push(makeWidget(0x08, previewIdx, 0, 0, 0x00, 1));

  const widgetTable = concatBytes(widgets);
  const spriteTable = new Uint8Array(spriteTableEntries.length * 12);
  const stView = new DataView(spriteTable.buffer);
  spriteTableEntries.forEach((s, i) => {
    const off = i * 12;
    stView.setUint16(off, s.w, true);
    stView.setUint16(off + 2, s.h, true);
    stView.setUint32(off + 4, s.rel, true);
    stView.setUint32(off + 8, s.fmt, true);
  });

  const spriteData = concatBytes(spriteDataChunks);
  const footer = new Uint8Array([0x42, 0x43, 0x42, 0x43]); // "BCBC"
  const totalSize =
    0x100 + widgetTable.byteLength + spriteTable.byteLength + spriteData.byteLength + 4;

  const header = new Uint8Array(0x100).fill(0xff);
  const hView = new DataView(header.buffer);
  const now = new Date();
  const stamp = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
    String(now.getHours()).padStart(2, '0'),
    String(now.getMinutes()).padStart(2, '0'),
    String(now.getSeconds()).padStart(2, '0'),
  ].join('');
  const idStr = `BCSDIAL${stamp}`;
  for (let i = 0; i < idStr.length; i++) {
    header[i] = idStr.charCodeAt(i);
  }
  header[0x15] = 0x00;
  header[0x16] = 0x01;
  hView.setUint16(0x20, 0x2ca0 + (now.getSeconds() & 0x3f), true);
  hView.setUint32(0x22, widgetTable.byteLength, true);
  hView.setUint32(0x26, spriteTable.byteLength, true);
  hView.setUint32(0x40, totalSize - 4, true);

  return concatBytes([header, widgetTable, spriteTable, spriteData, footer]);
}
