// QR encoding for the sign-in dialog.
//
// The encoder is `uqr` (MIT, unjs) — a TypeScript port of Nayuki's qrcodegen,
// which picks the mask the way ISO/IEC 18004 says to. The previous hand-written
// encoder was removed; this one is pinned by qr.test.ts against matrices from
// three independent implementations (Nayuki qrcodegen, python-qrcode, node-qrcode),
// so a regression in the encoding cannot slip through unnoticed.

import { encode } from 'uqr';

export type QrEcc = 'L' | 'M' | 'Q' | 'H';

export interface QrMatrix {
  /** Modules per side, without the quiet zone. */
  size: number;
  version: number;
  mask: number;
  /** modules[row][col], true = dark. */
  modules: boolean[][];
}

/** The quiet zone the spec asks for, in modules. */
export const QR_QUIET_ZONE = 4;

export function encodeQr(text: string, ecc: QrEcc = 'M'): QrMatrix {
  const result = encode(text, { ecc, border: 0 });
  return { size: result.size, version: result.version, mask: result.maskPattern, modules: result.data };
}

/** Rows of "1"/"0", for tests and for comparing against a known vector. */
export function qrToRows(matrix: QrMatrix): string[] {
  return matrix.modules.map((row) => row.map((dark) => (dark ? '1' : '0')).join(''));
}

/**
 * One SVG path holding every dark module, with the quiet zone included in the
 * coordinates. A single <path> keeps a version-4 code to one DOM node.
 */
export function qrSvgPath(matrix: QrMatrix, margin = QR_QUIET_ZONE): string {
  const parts: string[] = [];
  for (let row = 0; row < matrix.size; row++) {
    const line = matrix.modules[row]!;
    for (let col = 0; col < line.length; col++) {
      if (!line[col]) continue;
      parts.push(`M${col + margin} ${row + margin}h1v1h-1z`);
    }
  }
  return parts.join('');
}

/** Side of the SVG viewBox: the modules plus the quiet zone on both sides. */
export function qrViewBoxSize(matrix: QrMatrix, margin = QR_QUIET_ZONE): number {
  return matrix.size + margin * 2;
}
