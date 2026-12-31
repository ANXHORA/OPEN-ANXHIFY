import { describe, expect, it } from 'vitest';
import { encodeQr, QR_QUIET_ZONE, qrSvgPath, qrToRows, qrViewBoxSize } from './qr';

/**
 * Known vectors.
 *
 * "HELLO WORLD", version 1, ECC M — the same 21x21 matrix produced by three
 * independent encoders: Nayuki's qrcodegen, python-qrcode and node-qrcode
 * (alphanumeric mode, mask 0). This is the canonical example used to check an
 * encoder, and it is what a broken mask or placement shows up in first.
 */
const HELLO_WORLD_V1_M = [
  '111111100010101111111',
  '100000101110001000001',
  '101110100010101011101',
  '101110100010101011101',
  '101110101011101011101',
  '100000100111001000001',
  '111111101010101111111',
  '000000000000000000000',
  '101010100100100010010',
  '011110001001000010001',
  '000111111101001011000',
  '111101011001110101110',
  '010011110101001110101',
  '000000001010001000101',
  '111111100000100101100',
  '100000100110001101000',
  '101110101100101111111',
  '101110100011010100010',
  '101110101111011101001',
  '100000100001110001011',
  '111111101101011100001',
];

/**
 * The actual sign-in payload — "https://id.anxhora.shop/mytv?code=BCDF-GHJK",
 * byte mode, version 4, ECC M, mask 2 — from Nayuki's qrcodegen (python).
 * This is the shape the dialog encodes, so it guards the whole renderer path.
 */
const SIGN_IN_URL_V4_M = [
  '111111100111000010111111001111111',
  '100000100010100110100100101000001',
  '101110101011101010000111001011101',
  '101110101100100000110101101011101',
  '101110101010101111001010001011101',
  '100000101110110001010101101000001',
  '111111101010101010101010101111111',
  '000000001000101010011101000000000',
  '101111100101011011010011101111100',
  '000110001000110001011001001101111',
  '010011110010011101001010011010100',
  '111010000111010011110000110011110',
  '100001111001001110001110110111010',
  '011010010010110100100000100101011',
  '100101100111110110101100011111110',
  '111011001001001100100101111001100',
  '000101100011011111101011110110101',
  '010111011110000010111101001101101',
  '100100111011011100100100110110110',
  '101110001101111110011111011111100',
  '111001110111000100110101110101010',
  '100000001110000111001010000000101',
  '100011101010000001010010101100010',
  '101101011011010010011111110001111',
  '101001100110011011010011111110101',
  '000000001110101011110010100010101',
  '111111100000110111001011101010110',
  '100000101001111101100000100011111',
  '101110101111110010001110111111011',
  '101110101100011101100100110010101',
  '101110101111111110001001101101000',
  '100000100010011100000100101011100',
  '111111101000010111000011100100110',
];

describe('QR encoder', () => {
  it('encodes "HELLO WORLD" as version 1-M, mask 0 (known vector)', () => {
    const matrix = encodeQr('HELLO WORLD', 'M');
    expect(matrix.version).toBe(1);
    expect(matrix.size).toBe(21);
    expect(matrix.mask).toBe(0);
    expect(qrToRows(matrix)).toEqual(HELLO_WORLD_V1_M);
  });

  it('encodes the verification_uri_complete payload as version 4-M, mask 2 (known vector)', () => {
    const matrix = encodeQr('https://id.anxhora.shop/mytv?code=BCDF-GHJK', 'M');
    expect(matrix.version).toBe(4);
    expect(matrix.size).toBe(33);
    expect(matrix.mask).toBe(2);
    expect(qrToRows(matrix)).toEqual(SIGN_IN_URL_V4_M);
  });

  it('carries the three finder patterns in the corners', () => {
    const { modules, size } = encodeQr('https://id.anxhora.shop/mytv?code=BCDF-GHJK');
    const corners: [number, number][] = [
      [0, 0],
      [0, size - 7],
      [size - 7, 0],
    ];
    for (const [row, col] of corners) {
      for (let r = 0; r < 7; r++) {
        for (let c = 0; c < 7; c++) {
          const dark = modules[row + r]![col + c]!;
          const ring = r === 0 || r === 6 || c === 0 || c === 6;
          const core = r >= 2 && r <= 4 && c >= 2 && c <= 4;
          expect(dark, `module ${row + r},${col + c}`).toBe(ring || core);
        }
      }
    }
  });

  it('renders a single path with the quiet zone, one square per dark module', () => {
    const matrix = encodeQr('HELLO WORLD', 'M');
    const dark = matrix.modules.flat().filter(Boolean).length;
    const path = qrSvgPath(matrix);
    expect(path.match(/M/g)?.length).toBe(dark);
    expect(path.startsWith(`M${QR_QUIET_ZONE} ${QR_QUIET_ZONE}`)).toBe(true);
    expect(qrViewBoxSize(matrix)).toBe(21 + QR_QUIET_ZONE * 2);
  });
});
