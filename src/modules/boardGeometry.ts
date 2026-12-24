import { MODULE_SPECS, makeJackId, makePinKey } from '../engine/moduleSpecs.ts';
import type { JackId, ModuleCode, PinDirection, SlotDefinition } from '../engine/types.ts';

export const PANEL_HEIGHT = 460;
export const MIDDLE_BAR_HEIGHT = 38;
export const FRAME_PAD_X = 20;
export const FRAME_PAD_TOP = 16;
export const FRAME_PAD_BOTTOM = 16;
export const STATION_PLAQUE_WIDTH = 120;

export interface LocalJackPos {
  pinId: string;
  jackIndex: number;
  x: number;
  y: number;
}

export interface LocalLedPos {
  pinId: string;
  x: number;
  y: number;
  radius?: number;
  shape?: 'circle' | 'oval';
}

export interface JackWorldPos {
  jackId: JackId;
  slotId: string;
  pinId: string;
  pinKey: string;
  jackIndex: number;
  x: number;
  y: number;
  label: string;
  direction: PinDirection;
}

export interface SlotLayoutRect {
  slot: SlotDefinition;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface BoardLayout {
  boardWidth: number;
  boardHeight: number;
  innerWidth: number;
  leftPanelWidth: number;
  topRowY: number;
  bottomRowY: number;
  middleBarY: number;
  topRowWidth: number;
  bottomRowWidth: number;
  slotRects: SlotLayoutRect[];
  slotRectMap: Record<string, SlotLayoutRect>;
  jackPositions: Record<JackId, JackWorldPos>;
}

export interface ModuleLocalGeometry {
  jacks: LocalJackPos[];
  leds: LocalLedPos[];
}

const moduleGeoCache = new Map<ModuleCode, ModuleLocalGeometry>();

function addJackPair(
  jacks: LocalJackPos[],
  pinId: string,
  x0: number,
  x1: number,
  y: number
): void {
  jacks.push({ pinId, jackIndex: 0, x: x0, y });
  jacks.push({ pinId, jackIndex: 1, x: x1, y });
}

function addJackBus(
  jacks: LocalJackPos[],
  pinId: string,
  startX: number,
  stepX: number,
  count: number,
  y: number
): void {
  for (let i = 0; i < count; i++) {
    jacks.push({ pinId, jackIndex: i, x: startX + i * stepX, y });
  }
}

export function getModuleLocalGeometry(code: ModuleCode): ModuleLocalGeometry {
  const cached = moduleGeoCache.get(code);
  if (cached) return cached;

  const jacks: LocalJackPos[] = [];
  const leds: LocalLedPos[] = [];

  switch (code) {
    case '01': {
      // Momentary buttons Y0..Y2 (X10..X12)
      for (let k = 0; k < 3; k++) {
        const baseY = 66 + k * 58;
        const n = 10 + k;
        leds.push({ pinId: `X${n}`, x: 64, y: baseY - 10, radius: 2.7 });
        addJackPair(jacks, `X${n}`, 79, 95, baseY - 10);
        leds.push({ pinId: `NX${n}`, x: 64, y: baseY + 10, radius: 2.7 });
        addJackPair(jacks, `NX${n}`, 79, 95, baseY + 10);
      }
      // Bistable X8, X9
      for (let k = 0; k < 2; k++) {
        const baseY = 246 + k * 56;
        const n = 8 + k;
        leds.push({ pinId: `X${n}`, x: 64, y: baseY - 10, radius: 2.7 });
        addJackPair(jacks, `X${n}`, 79, 95, baseY - 10);
        leds.push({ pinId: `NX${n}`, x: 64, y: baseY + 10, radius: 2.7 });
        addJackPair(jacks, `NX${n}`, 79, 95, baseY + 10);
      }
      // Clock generator 1 Hz output (LED + 3 horizontal shorted jacks) below square wave, above "f = 1Hz"
      leds.push({ pinId: 'CLK', x: 59, y: 380, radius: 2.4 });
      addJackBus(jacks, 'CLK', 75, 17, 3, 380);
      // Bottom 8-jack horizontal rail belongs exclusively to 0 log (GND)
      addJackBus(jacks, 'GND', 14, 16, 8, 434);
      // Right column X0..X7
      for (let i = 0; i < 8; i++) {
        const baseY = 64 + i * 48;
        leds.push({ pinId: `X${i}`, x: 189, y: baseY - 10, radius: 2.7 });
        addJackPair(jacks, `X${i}`, 204, 220, baseY - 10);
        leds.push({ pinId: `NX${i}`, x: 189, y: baseY + 10, radius: 2.7 });
        addJackPair(jacks, `NX${i}`, 204, 220, baseY + 10);
      }
      break;
    }

    case '02': {
      for (let g = 1; g <= 4; g++) {
        const cy = 58 + (g - 1) * 52;
        addJackPair(jacks, `G${g}_A`, 14, 29, cy - 9);
        addJackPair(jacks, `G${g}_B`, 14, 29, cy + 9);
        leds.push({ pinId: `G${g}_Y`, x: 98, y: cy, radius: 2.8 });
        addJackPair(jacks, `G${g}_Y`, 111, 127, cy);
      }
      const g5Ys = [261, 283, 305, 327];
      const g6Ys = [359, 381, 403, 425];
      [g5Ys, g6Ys].forEach((ys, idx) => {
        const g = 5 + idx;
        const cy = idx === 0 ? 294 : 392;
        addJackPair(jacks, `G${g}_A`, 14, 29, ys[0]);
        addJackPair(jacks, `G${g}_B`, 14, 29, ys[1]);
        addJackPair(jacks, `G${g}_C`, 14, 29, ys[2]);
        addJackPair(jacks, `G${g}_D`, 14, 29, ys[3]);
        leds.push({ pinId: `G${g}_Y`, x: 98, y: cy, radius: 2.8 });
        addJackPair(jacks, `G${g}_Y`, 111, 127, cy);
      });
      break;
    }

    case '03': {
      for (let g = 1; g <= 4; g++) {
        const cy = 62 + (g - 1) * 58;
        addJackPair(jacks, `G${g}_A`, 14, 29, cy - 9);
        addJackPair(jacks, `G${g}_B`, 14, 29, cy + 9);
        leds.push({ pinId: `G${g}_Y`, x: 96, y: cy, radius: 3.0 });
        addJackPair(jacks, `G${g}_Y`, 111, 127, cy);
      }
      for (let g = 5; g <= 6; g++) {
        const cy = 312 + (g - 5) * 82;
        addJackPair(jacks, `G${g}_A`, 14, 29, cy - 18);
        addJackPair(jacks, `G${g}_B`, 14, 29, cy);
        addJackPair(jacks, `G${g}_C`, 14, 29, cy + 18);
        leds.push({ pinId: `G${g}_Y`, x: 96, y: cy, radius: 3.0 });
        addJackPair(jacks, `G${g}_Y`, 111, 127, cy);
      }
      break;
    }

    case '04':
    case '05': {
      const is04 = code === '04';
      const j0 = is04 ? 13 : 14;
      const j1 = is04 ? 28 : 29;
      const ledX = is04 ? 101 : 104;
      const out0 = is04 ? 114 : 120;
      const out1 = is04 ? 128 : 136;
      const g1Ys = [48, 70, 92, 114, 136, 158, 180, 202];
      const g2Ys = [262, 284, 306, 328, 350, 372, 394, 416];
      [g1Ys, g2Ys].forEach((ys, idx) => {
        const g = idx + 1;
        const cy = idx === 0 ? 125 : 339;
        for (let i = 0; i < 8; i++) {
          addJackPair(jacks, `G${g}_I${i}`, j0, j1, ys[i]);
        }
        leds.push({ pinId: `G${g}_Y`, x: ledX, y: cy, radius: 2.8 });
        addJackPair(jacks, `G${g}_Y`, out0, out1, cy);
      });
      break;
    }

    case '06': {
      for (let g = 1; g <= 8; g++) {
        const cy = 56 + (g - 1) * 51;
        addJackPair(jacks, `G${g}_A`, 14, 29, cy - 9);
        addJackPair(jacks, `G${g}_B`, 14, 29, cy + 9);
        leds.push({ pinId: `G${g}_Y`, x: 96, y: cy, radius: 2.7 });
        addJackPair(jacks, `G${g}_Y`, 110, 126, cy);
      }
      break;
    }

    case '07': {
      for (const [idx, ff] of (['FF1', 'FF2'] as const).entries()) {
        const cy = idx === 0 ? 138 : 342;
        addJackPair(jacks, `${ff}_S`, 42, 58, cy - 78);
        leds.push({ pinId: `${ff}_S`, x: 76, y: cy - 78, radius: 2.2 });
        addJackPair(jacks, `${ff}_R`, 42, 58, cy + 78);
        leds.push({ pinId: `${ff}_R`, x: 76, y: cy + 78, radius: 2.2 });

        addJackPair(jacks, `${ff}_J`, 14, 29, cy - 26);
        leds.push({ pinId: `${ff}_J`, x: 48, y: cy - 26, radius: 2.2 });
        addJackPair(jacks, `${ff}_C`, 14, 29, cy);
        leds.push({ pinId: `${ff}_C`, x: 48, y: cy, radius: 2.2 });
        addJackPair(jacks, `${ff}_K`, 14, 29, cy + 26);
        leds.push({ pinId: `${ff}_K`, x: 48, y: cy + 26, radius: 2.2 });

        leds.push({ pinId: `${ff}_Q`, x: 134, y: cy - 22, radius: 3.0 });
        jacks.push({ pinId: `${ff}_Q`, jackIndex: 0, x: 150, y: cy - 22 });
        leds.push({ pinId: `${ff}_NQ`, x: 134, y: cy + 22, radius: 3.0 });
        addJackPair(jacks, `${ff}_NQ`, 150, 166, cy + 22);
      }
      break;
    }

    case '08':
    case '09': {
      const dataPin = code === '08' ? 'T' : 'D';
      for (const [idx, ff] of (['FF1', 'FF2'] as const).entries()) {
        const cy = idx === 0 ? 138 : 342;
        addJackPair(jacks, `${ff}_S`, 42, 58, cy - 78);
        leds.push({ pinId: `${ff}_S`, x: 76, y: cy - 78, radius: 2.2 });
        addJackPair(jacks, `${ff}_R`, 42, 58, cy + 78);
        leds.push({ pinId: `${ff}_R`, x: 76, y: cy + 78, radius: 2.2 });

        addJackPair(jacks, `${ff}_${dataPin}`, 14, 29, cy - 20);
        leds.push({ pinId: `${ff}_${dataPin}`, x: 48, y: cy - 20, radius: 2.2 });
        addJackPair(jacks, `${ff}_C`, 14, 29, cy + 16);
        leds.push({ pinId: `${ff}_C`, x: 48, y: cy + 16, radius: 2.2 });

        leds.push({ pinId: `${ff}_Q`, x: 134, y: cy - 22, radius: 3.0 });
        jacks.push({ pinId: `${ff}_Q`, jackIndex: 0, x: 150, y: cy - 22 });
        leds.push({ pinId: `${ff}_NQ`, x: 134, y: cy + 22, radius: 3.0 });
        addJackPair(jacks, `${ff}_NQ`, 150, 166, cy + 22);
      }
      break;
    }

    case '10': {
      // Left: ONLY I0..I15 spread across full height of yellow block
      for (let i = 0; i < 16; i++) {
        const y = 48 + i * 25;
        addJackPair(jacks, `I${i}`, 14, 29, y);
        leds.push({ pinId: `I${i}`, x: 42, y, radius: 2.0 });
      }
      // Right: ~S (top, 1 jack), ~Y (middle, LED + 2 jacks), A0..A3 (bottom at I12..I15, LED + 2 jacks)
      leds.push({ pinId: 'NS', x: 123, y: 60, radius: 2.0 });
      jacks.push({ pinId: 'NS', jackIndex: 0, x: 139, y: 60 });

      leds.push({ pinId: 'NY', x: 123, y: 236, radius: 2.8 });
      addJackPair(jacks, 'NY', 137, 153, 236);

      for (let a = 0; a < 4; a++) {
        const y = 348 + a * 25;
        leds.push({ pinId: `A${a}`, x: 123, y, radius: 2.0 });
        addJackPair(jacks, `A${a}`, 137, 153, y);
      }
      break;
    }

    case '11': {
      // Tightly grouped ~G1, ~G2 near mid-left (~Y7..~Y9)
      addJackPair(jacks, 'NG1', 15, 31, 224);
      leds.push({ pinId: 'NG1', x: 46, y: 224, radius: 2.0 });
      addJackPair(jacks, 'NG2', 15, 31, 248);
      leds.push({ pinId: 'NG2', x: 46, y: 248, radius: 2.0 });

      // A0..A3 at bottom-left
      for (let a = 0; a < 4; a++) {
        const y = 342 + a * 24;
        addJackPair(jacks, `A${a}`, 15, 31, y);
        leds.push({ pinId: `A${a}`, x: 46, y, radius: 2.0 });
      }

      // ~Y0..~Y15 on right (LED + 1 jack)
      for (let i = 0; i < 16; i++) {
        const y = 54 + i * 24;
        leds.push({ pinId: `NY${i}`, x: 125, y, radius: 2.3 });
        jacks.push({ pinId: `NY${i}`, jackIndex: 0, x: 142, y });
      }
      break;
    }

    case '12': {
      for (let i = 0; i < 4; i++) {
        const ay = 108 + i * 22;
        jacks.push({ pinId: `A${i}`, jackIndex: 0, x: 24, y: ay });
        leds.push({ pinId: `A${i}`, x: 40, y: ay, radius: 2.2 });

        const by = 248 + i * 22;
        jacks.push({ pinId: `B${i}`, jackIndex: 0, x: 24, y: by });
        leds.push({ pinId: `B${i}`, x: 40, y: by, radius: 2.2 });
      }
      leds.push({ pinId: 'OUT_GT', x: 136, y: 118, radius: 3.0 });
      jacks.push({ pinId: 'OUT_GT', jackIndex: 0, x: 154, y: 118 });
      leds.push({ pinId: 'OUT_EQ', x: 136, y: 146, radius: 3.0 });
      jacks.push({ pinId: 'OUT_EQ', jackIndex: 0, x: 154, y: 146 });
      leds.push({ pinId: 'OUT_LT', x: 136, y: 174, radius: 3.0 });
      jacks.push({ pinId: 'OUT_LT', jackIndex: 0, x: 154, y: 174 });

      leds.push({ pinId: 'IN_GT', x: 136, y: 258, radius: 2.2 });
      jacks.push({ pinId: 'IN_GT', jackIndex: 0, x: 154, y: 258 });
      leds.push({ pinId: 'IN_EQ', x: 136, y: 286, radius: 2.2 });
      jacks.push({ pinId: 'IN_EQ', jackIndex: 0, x: 154, y: 286 });
      leds.push({ pinId: 'IN_LT', x: 136, y: 314, radius: 2.2 });
      jacks.push({ pinId: 'IN_LT', jackIndex: 0, x: 154, y: 314 });
      break;
    }

    case '13': {
      for (let i = 0; i < 4; i++) {
        const ay = 108 + i * 22;
        jacks.push({ pinId: `A${i}`, jackIndex: 0, x: 24, y: ay });
        leds.push({ pinId: `A${i}`, x: 40, y: ay, radius: 2.1 });

        const dy = 248 + i * 22;
        jacks.push({ pinId: `D${i + 1}`, jackIndex: 0, x: 24, y: dy });
        leds.push({ pinId: `D${i + 1}`, x: 40, y: dy, radius: 2.1 });

        const qy = 186 + i * 24;
        leds.push({ pinId: `NQ${i + 1}`, x: 140, y: qy, radius: 2.8 });
        jacks.push({ pinId: `NQ${i + 1}`, jackIndex: 0, x: 158, y: qy });
      }
      // Single jack each for ~ME (WYBÓR) and ~WE (ZAPIS)
      leds.push({ pinId: 'NME', x: 80, y: 364, radius: 2.1 });
      jacks.push({ pinId: 'NME', jackIndex: 0, x: 80, y: 388 });
      leds.push({ pinId: 'NWE', x: 110, y: 364, radius: 2.1 });
      jacks.push({ pinId: 'NWE', jackIndex: 0, x: 110, y: 388 });
      break;
    }

    case '14': {
      for (let i = 0; i < 4; i++) {
        const ay = 116 + i * 22;
        jacks.push({ pinId: `A${i}`, jackIndex: 0, x: 24, y: ay });
        leds.push({ pinId: `A${i}`, x: 40, y: ay, radius: 2.1 });

        const by = 246 + i * 22;
        jacks.push({ pinId: `B${i}`, jackIndex: 0, x: 24, y: by });
        leds.push({ pinId: `B${i}`, x: 40, y: by, radius: 2.1 });

        const sy = 180 + i * 26;
        leds.push({ pinId: `S${i}`, x: 130, y: sy, radius: 3.0 });
        jacks.push({ pinId: `S${i}`, jackIndex: 0, x: 146, y: sy });
      }
      // Single jack on C4 (top) and C0 (bottom)
      leds.push({ pinId: 'C4', x: 85, y: 84, radius: 3.0 });
      jacks.push({ pinId: 'C4', jackIndex: 0, x: 85, y: 64 });
      leds.push({ pinId: 'C0', x: 85, y: 360, radius: 2.2 });
      jacks.push({ pinId: 'C0', jackIndex: 0, x: 85, y: 380 });
      break;
    }

    case '15': {
      // Single blanking/strobe jacks (BL) above A in both sections
      jacks.push({ pinId: 'SEG_BL', jackIndex: 0, x: 22, y: 50 });
      leds.push({ pinId: 'SEG_BL', x: 35, y: 50, radius: 2.0 });

      jacks.push({ pinId: 'MAT_BL', jackIndex: 0, x: 22, y: 256 });
      leds.push({ pinId: 'MAT_BL', x: 35, y: 256, radius: 2.0 });

      const segPins = ['SEG_A', 'SEG_B', 'SEG_C', 'SEG_D'];
      const matPins = ['MAT_A', 'MAT_B', 'MAT_C', 'MAT_D'];
      for (let i = 0; i < 4; i++) {
        const sy = 86 + i * 24;
        jacks.push({ pinId: segPins[i], jackIndex: 0, x: 22, y: sy });
        leds.push({ pinId: segPins[i], x: 38, y: sy, radius: 2.0 });

        const my = 294 + i * 24;
        jacks.push({ pinId: matPins[i], jackIndex: 0, x: 22, y: my });
        leds.push({ pinId: matPins[i], x: 38, y: my, radius: 2.0 });
      }
      break;
    }

    case '16': {
      const names = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
      for (let i = 0; i < 8; i++) {
        const y = 76 + i * 34;
        const pinId = `IND_${names[i]}`;
        jacks.push({ pinId, jackIndex: 0, x: 44, y });
        leds.push({ pinId, x: 72, y, radius: 3.4, shape: 'oval' });
      }
      addJackBus(jacks, 'VCC', 15, 18, 6, 434);
      break;
    }
  }

  const geo = { jacks, leds };
  moduleGeoCache.set(code, geo);
  return geo;
}

export function computeBoardLayout(slots: SlotDefinition[]): BoardLayout {
  const topSlots = slots
    .filter((s) => s.row === 'top')
    .sort((a, b) => a.index - b.index);
  const bottomSlots = slots
    .filter((s) => s.row === 'bottom')
    .sort((a, b) => a.index - b.index);

  const topRowY = FRAME_PAD_TOP;
  const middleBarY = topRowY + PANEL_HEIGHT;
  const bottomRowY = middleBarY + MIDDLE_BAR_HEIGHT;

  const slotRects: SlotLayoutRect[] = [];
  const slotRectMap: Record<string, SlotLayoutRect> = {};

  let topX = FRAME_PAD_X;
  for (const slot of topSlots) {
    const w = MODULE_SPECS[slot.moduleCode].widthPx;
    const rect: SlotLayoutRect = { slot, x: topX, y: topRowY, width: w, height: PANEL_HEIGHT };
    slotRects.push(rect);
    slotRectMap[slot.slotId] = rect;
    topX += w;
  }
  const topRowWidth = topX - FRAME_PAD_X;

  const bottomModulesWidth = bottomSlots.reduce(
    (sum, s) => sum + MODULE_SPECS[s.moduleCode].widthPx,
    0
  );
  // Size the left mascot panel so the bottom row finishes flush with the top row (no right filler)
  const leftPanelWidth = Math.max(STATION_PLAQUE_WIDTH, topRowWidth - bottomModulesWidth);

  let botX = FRAME_PAD_X + leftPanelWidth;
  for (const slot of bottomSlots) {
    const w = MODULE_SPECS[slot.moduleCode].widthPx;
    const rect: SlotLayoutRect = { slot, x: botX, y: bottomRowY, width: w, height: PANEL_HEIGHT };
    slotRects.push(rect);
    slotRectMap[slot.slotId] = rect;
    botX += w;
  }
  const bottomRowWidth = botX - FRAME_PAD_X;

  const innerWidth = Math.max(topRowWidth, bottomRowWidth);
  const boardWidth = innerWidth + FRAME_PAD_X * 2;
  const boardHeight = bottomRowY + PANEL_HEIGHT + FRAME_PAD_BOTTOM;

  const jackPositions: Record<JackId, JackWorldPos> = {};

  for (const rect of slotRects) {
    const spec = MODULE_SPECS[rect.slot.moduleCode];
    const geo = getModuleLocalGeometry(rect.slot.moduleCode);
    const pinMap = new Map(spec.pins.map((p) => [p.id, p]));

    for (const lj of geo.jacks) {
      const pinSpec = pinMap.get(lj.pinId);
      if (!pinSpec) continue;
      const jackId = makeJackId(rect.slot.slotId, lj.pinId, lj.jackIndex);
      const pos: JackWorldPos = {
        jackId,
        slotId: rect.slot.slotId,
        pinId: lj.pinId,
        pinKey: makePinKey(rect.slot.slotId, lj.pinId),
        jackIndex: lj.jackIndex,
        x: rect.x + lj.x,
        y: rect.y + lj.y,
        label: pinSpec.label,
        direction: pinSpec.direction,
      };
      jackPositions[jackId] = pos;
    }
  }

  return {
    boardWidth,
    boardHeight,
    innerWidth,
    leftPanelWidth,
    topRowY,
    bottomRowY,
    middleBarY,
    topRowWidth,
    bottomRowWidth,
    slotRects,
    slotRectMap,
    jackPositions,
  };
}
