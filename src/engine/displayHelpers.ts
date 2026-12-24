import type { Bit, NetValue } from './types.ts';

/**
 * 7-segment display bitmask for hex digits 0..F.
 * Bit order: [a, b, c, d, e, f, g] (true = segment illuminated).
 */
export const HEX_SEVEN_SEGMENT_MAP: Record<number, [boolean, boolean, boolean, boolean, boolean, boolean, boolean]> = {
  0x0: [true, true, true, true, true, true, false],
  0x1: [false, true, true, false, false, false, false],
  0x2: [true, true, false, true, true, false, true],
  0x3: [true, true, true, true, false, false, true],
  0x4: [false, true, true, false, false, true, true],
  0x5: [true, false, true, true, false, true, true],
  0x6: [true, false, true, true, true, true, true],
  0x7: [true, true, true, false, false, false, false],
  0x8: [true, true, true, true, true, true, true],
  0x9: [true, true, true, true, false, true, true],
  0xa: [true, true, true, false, true, true, true],
  0xb: [false, false, true, true, true, true, true],
  0xc: [true, false, false, true, true, true, false],
  0xd: [false, true, true, true, true, false, true],
  0xe: [true, false, false, true, true, true, true],
  0xf: [true, false, false, false, true, true, true],
};

export const HEX_CHARS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'A', 'B', 'C', 'D', 'E', 'F'] as const;

/** Gray code ordering used along both axes of the Module 15 4x4 LED matrix */
export const GRAY_CODE_2BIT = ['00', '01', '11', '10'] as const;

/**
 * Maps a 2-bit pair (msb, lsb) to its Gray-ordered index (0..3):
 * (0,0) -> 0 ("00"), (0,1) -> 1 ("01"), (1,1) -> 2 ("11"), (1,0) -> 3 ("10").
 */
export function pairToGrayIndex(b1: Bit, b0: Bit): 0 | 1 | 2 | 3 {
  if (b1 === 0 && b0 === 0) return 0;
  if (b1 === 0 && b0 === 1) return 1;
  if (b1 === 1 && b0 === 1) return 2;
  return 3;
}

export function decodeSevenSegment(a: Bit, b: Bit, c: Bit, d: Bit): {
  value: number;
  hexChar: string;
  segments: [boolean, boolean, boolean, boolean, boolean, boolean, boolean];
} {
  const value = a + (b << 1) + (c << 2) + (d << 3);
  return {
    value,
    hexChar: HEX_CHARS[value],
    segments: HEX_SEVEN_SEGMENT_MAP[value],
  };
}

export function decodeKarnaughMatrix(a: Bit, b: Bit, c: Bit, d: Bit): {
  col: 0 | 1 | 2 | 3;
  row: 0 | 1 | 2 | 3;
  colLabel: string;
  rowLabel: string;
} {
  const col = pairToGrayIndex(a, b);
  const row = pairToGrayIndex(c, d);
  return {
    col,
    row,
    colLabel: GRAY_CODE_2BIT[col],
    rowLabel: GRAY_CODE_2BIT[row],
  };
}

/**
 * Resolves Module 15 display/matrix blanking (BL) enable state:
 * when switch is in "1 •" position (alwaysOn=true), the section stays lit;
 * when switched to the external "⎍" jack (alwaysOn=false), it is active only at logic 1.
 */
export function isModule15SectionActive(alwaysOn: boolean, blValue: NetValue | undefined): boolean {
  return alwaysOn || blValue === 1;
}
