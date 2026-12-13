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
 * Strips whitespace, `0x` prefixes, and dashes, returning uppercase hex characters.
 */
export function normalizeHexInput(input: string): string {
  return input
    .replace(/0x/gi, '')
    .replace(/[^0-9a-fA-F]/g, '')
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
 * Builds a valid Watch S12 (UA3) framed packet:
 * `BC [OPCODE] 03 [LEN] [PAYLOAD...] [CHECKSUM]`
 * where CHECKSUM = sum(PAYLOAD) & 0xFF (verified against BC48, BC64, BC6A captures).
 */
export function buildUa3Packet(opcode: number, payload: number[] = [0x01]): string {
  const op = (opcode & 0xff).toString(16).padStart(2, '0').toUpperCase();
  const len = (payload.length & 0xff).toString(16).padStart(2, '0').toUpperCase();
  const payloadHex = payload
    .map((b) => (b & 0xff).toString(16).padStart(2, '0').toUpperCase())
    .join('');
  const sum = payload.reduce((acc, b) => acc + (b & 0xff), 0) & 0xff;
  const checksum = sum.toString(16).padStart(2, '0').toUpperCase();
  return `BC${op}03${len}${payloadHex}${checksum}`;
}

/**
 * Builds a candidate Bluetrum/Jieli test packet in the UA3 framed format
 * for safe manual probing on characteristic FF02.
 */
export function buildProbePacket(opcode: number): string {
  return buildUa3Packet(opcode, [0x01]);
}
