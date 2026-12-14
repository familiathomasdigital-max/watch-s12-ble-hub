/**
 * Converts a BLE DataView payload into an uppercase hexadecimal string without spaces.
 * Example: [0xBC, 0x64, 0x03, 0x01, 0x02, 0x02] -> "BC6403010202"
 */
export function dataViewToHex(dataView: DataView): string {
  const bytes: string[] = [];
  for (let i = 0; i < dataView.byteLength; i++) {
    bytes.push(dataView.getUint8(i).toString(16).padStart(2, '0').toUpperCase());
  }
  return bytes.join('');
}

/**
 * Formats a compact hex string into 2-byte or 1-byte spaced groups for readability.
 */
export function formatHexSpaced(hex: string): string {
  const clean = normalizeHexInput(hex);
  if (!clean) return '';
  return clean.match(/.{1,2}/g)?.join(' ') ?? clean;
}

/**
 * Strips whitespace, `0x` prefixes, commas, and dashes, returning uppercase characters.
 */
export function normalizeHexInput(input: string): string {
  return input
    .replace(/0x/gi, '')
    .replace(/[\s,-]+/g, '')
    .toUpperCase();
}

/**
 * Validates and converts a hex string into a Uint8Array ready for BLE characteristic writes.
 * Throws an Error with a user-friendly Portuguese message if invalid.
 */
export function hexStringToBytes(input: string): Uint8Array<ArrayBuffer> {
  const clean = normalizeHexInput(input);
  if (clean.length === 0) {
    throw new Error('Informe ao menos 1 byte hexadecimal (ex: BC010101).');
  }
  if (/[^0-9A-F]/.test(clean)) {
    throw new Error('A string contém caracteres inválidos (use apenas 0-9 e A-F).');
  }
  if (clean.length % 2 !== 0) {
    throw new Error('A string hexadecimal deve ter quantidade par de caracteres.');
  }

  const buffer = new ArrayBuffer(clean.length / 2);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < clean.length; i += 2) {
    bytes[i / 2] = Number.parseInt(clean.slice(i, i + 2), 16);
  }
  return bytes;
}

/**
 * Builds a Watch S12 (UA3 / MActivePro) framed packet:
 * `BC [OPCODE] [DIR] [LEN] [PAYLOAD...] [CHECKSUM]`
 * where DIR = 0x01 (query), 0x02 (command), 0x03 (watch notify)
 * and CHECKSUM = sum(PAYLOAD) & 0xFF.
 */
export function buildUa3Packet(
  opcode: number,
  payload: number[] = [0x00],
  direction: 1 | 2 = 2,
): string {
  const op = (opcode & 0xff).toString(16).padStart(2, '0').toUpperCase();
  const dir = direction.toString(16).padStart(2, '0').toUpperCase();
  const len = (payload.length & 0xff).toString(16).padStart(2, '0').toUpperCase();
  const payloadHex = payload
    .map((b) => (b & 0xff).toString(16).padStart(2, '0').toUpperCase())
    .join('');
  const sum = payload.reduce((acc, b) => acc + (b & 0xff), 0) & 0xff;
  const checksum = sum.toString(16).padStart(2, '0').toUpperCase();
  return `BC${op}${dir}${len}${payloadHex}${checksum}`;
}

/**
 * Builds the exact BC43 time-sync packet verified from MActivePro HCI logs:
 * `BC 43 02 04 [4B LE local-adjusted unix timestamp] [CHECKSUM]`
 */
export function buildSyncTimePacket(date = new Date()): string {
  const localEpochSec =
    Math.floor(date.getTime() / 1000) - date.getTimezoneOffset() * 60;
  const payload = [
    localEpochSec & 0xff,
    (localEpochSec >>> 8) & 0xff,
    (localEpochSec >>> 16) & 0xff,
    (localEpochSec >>> 24) & 0xff,
  ];
  return buildUa3Packet(0x43, payload, 2);
}

/**
 * Builds the BCC8 start packet, BCC9 160-byte chunk packets, and BCCA commit packet
 * for uploading a BCSDIAL watchface binary over FF02.
 */
export function buildWatchfaceUploadFrames(binary: Uint8Array): {
  startFrame: Uint8Array<ArrayBuffer>;
  chunkFrames: Uint8Array<ArrayBuffer>[];
  commitFrame: Uint8Array<ArrayBuffer>;
} {
  if (binary.byteLength === 0) {
    throw new Error('O arquivo do mostrador está vazio.');
  }
  // 160 bytes data + 7 bytes framing = 167 bytes (fits safely inside iOS/Bluefy 185B MTU)
  const CHUNK_SIZE = 160;
  const totalSize = binary.byteLength;
  const totalChunks = Math.ceil(totalSize / CHUNK_SIZE);

  // Start frame: BC C8 02 07 01 [4B size LE] [2B chunks LE] [sum]
  const startPayload = [
    0x01,
    totalSize & 0xff,
    (totalSize >>> 8) & 0xff,
    (totalSize >>> 16) & 0xff,
    (totalSize >>> 24) & 0xff,
    totalChunks & 0xff,
    (totalChunks >>> 8) & 0xff,
  ];
  const startSum = startPayload.reduce((a, b) => a + b, 0) & 0xff;
  const startBuf = new ArrayBuffer(12);
  new Uint8Array(startBuf).set([0xbc, 0xc8, 0x02, 0x07, ...startPayload, startSum]);

  const chunkFrames: Uint8Array<ArrayBuffer>[] = [];
  for (let idx = 0; idx < totalChunks; idx++) {
    const slice = binary.subarray(idx * CHUNK_SIZE, (idx + 1) * CHUNK_SIZE);
    const payloadLen = 2 + slice.byteLength;
    const frameBuf = new ArrayBuffer(4 + payloadLen + 1);
    const frame = new Uint8Array(frameBuf);
    frame[0] = 0xbc;
    frame[1] = 0xc9;
    frame[2] = 0x02;
    frame[3] = payloadLen & 0xff;
    frame[4] = idx & 0xff;
    frame[5] = (idx >>> 8) & 0xff;
    frame.set(slice, 6);

    let sum = (frame[4] + frame[5]) & 0xff;
    for (let i = 0; i < slice.byteLength; i++) {
      sum = (sum + slice[i]) & 0xff;
    }
    frame[6 + slice.byteLength] = sum;
    chunkFrames.push(frame);
  }

  // Commit frame: BC CA 02 01 05 05
  const commitBuf = new ArrayBuffer(6);
  new Uint8Array(commitBuf).set([0xbc, 0xca, 0x02, 0x01, 0x05, 0x05]);

  return {
    startFrame: new Uint8Array(startBuf),
    chunkFrames,
    commitFrame: new Uint8Array(commitBuf),
  };
}

/**
 * Builds a candidate Bluetrum/Jieli test packet in the UA3 framed format
 * for safe manual probing on characteristic FF02.
 */
export function buildProbePacket(opcode: number): string {
  return buildUa3Packet(opcode, [0x01], 2);
}
