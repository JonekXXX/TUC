import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  GRAY_CODE_2BIT,
  HEX_SEVEN_SEGMENT_MAP,
  decodeKarnaughMatrix,
  decodeSevenSegment,
  isModule15SectionActive,
} from '../displayHelpers.ts';
import {
  DEFAULT_STATION_2_SLOTS,
  DEFAULT_STATION_3_SLOTS,
  MODULE_SPECS,
  isValidJackId,
  makeJackId,
  makePinKey,
} from '../moduleSpecs.ts';
import {
  createDefaultModule01Controls,
  createInitialEngineState,
  stepSimulation,
} from '../simulator.ts';
import type { Bit, EngineRuntimeState, Module01Controls, SlotDefinition, Wire } from '../types.ts';
import { LogicGatePanel } from '../../modules/LogicGatePanels.tsx';

function connect(
  id: string,
  fromSlot: string,
  fromPin: string,
  toSlot: string,
  toPin: string,
  fromIdx = 0,
  toIdx = 0
): Wire {
  return {
    id,
    fromJackId: makeJackId(fromSlot, fromPin, fromIdx),
    toJackId: makeJackId(toSlot, toPin, toIdx),
    color: 'red',
  };
}

/**
 * Uses Station 2 slot layout (contains one of every module 01..16):
 * top-0:16, top-1:02, top-2:03, top-3:04, top-4:15, top-5:06, top-6:07, top-7:08, top-8:09
 * bot-0:10, bot-1:11, bot-2:01, bot-3:13, bot-4:12, bot-5:14, bot-6:05
 */
const ST2: SlotDefinition[] = DEFAULT_STATION_2_SLOTS;
const S01 = 'bot-2';
const S02 = 'top-1';
const S03 = 'top-2';
const S04 = 'top-3';
const S05 = 'bot-6';
const S06 = 'top-5';
const S07 = 'top-6';
const S08 = 'top-7';
const S09 = 'top-8';
const S10 = 'bot-0';
const S11 = 'bot-1';
const S12 = 'bot-4';
const S13 = 'bot-3';
const S14 = 'bot-5';
const S15 = 'top-4';
const S16 = 'top-0';

function setSwitchBits(controls: Module01Controls, prefixIdx: number, count: number, value: number) {
  for (let b = 0; b < count; b++) {
    controls.switches[`X${prefixIdx + b}`] = Boolean((value >> b) & 1);
  }
}

function runStep(
  slots: SlotDefinition[],
  wires: Wire[],
  controls: Module01Controls,
  rt: EngineRuntimeState
) {
  for (const w of wires) {
    expect(isValidJackId(slots, w.fromJackId), `Invalid fromJackId ${w.fromJackId}`).toBe(true);
    expect(isValidJackId(slots, w.toJackId), `Invalid toJackId ${w.toJackId}`).toBe(true);
  }
  return stepSimulation(slots, wires, controls, rt);
}

describe('SL-1 Hardware Compliance Audit Suite', () => {
  /* ---------------------------------------------------------------------- */
  /* 1. Power, parallel jack continuity, and short-circuit detection (01,16)*/
  /* ---------------------------------------------------------------------- */
  describe('1. Power rails, parallel jacks, and short detection (01, 16)', () => {
    it('shorts parallel banana jacks of the same pin internally (0 log -> G1_A#0, G1_A#1 -> 16:A)', () => {
      const controls = createDefaultModule01Controls();
      const rt = createInitialEngineState(ST2);
      const wires = [
        connect('p1', S01, 'GND', S02, 'G1_A', 0, 0),
        connect('p2', S02, 'G1_A', S16, 'IND_A', 1, 0),
      ];
      const { snapshot } = runStep(ST2, wires, controls, rt);
      expect(snapshot.hasShort).toBe(false);
      expect(snapshot.pinValues[makePinKey(S02, 'G1_A')]).toBe(0);
      expect(snapshot.pinValues[makePinKey(S16, 'IND_A')]).toBe(0);
    });

    it('verifies Module 01 complementary outputs X0..X9 and Y0..Y2 (X10..X12), 8x GND, and 3x CLK', () => {
      const controls = createDefaultModule01Controls();
      let rt = createInitialEngineState(ST2);

      // Bistable X0..X9 both OFF and ON
      for (let i = 0; i < 10; i++) {
        controls.switches[`X${i}`] = false;
        let res = runStep(ST2, [], controls, rt);
        rt = res.nextRuntimeState;
        expect(res.snapshot.pinValues[makePinKey(S01, `X${i}`)]).toBe(0);
        expect(res.snapshot.pinValues[makePinKey(S01, `NX${i}`)]).toBe(1);

        controls.switches[`X${i}`] = true;
        res = runStep(ST2, [], controls, rt);
        rt = res.nextRuntimeState;
        expect(res.snapshot.pinValues[makePinKey(S01, `X${i}`)]).toBe(1);
        expect(res.snapshot.pinValues[makePinKey(S01, `NX${i}`)]).toBe(0);
      }

      // Momentary Y0..Y2 -> X10..X12 / ~X10..~X12
      for (let k = 0; k < 3; k++) {
        controls.buttons[`Y${k}`] = false;
        let res = runStep(ST2, [], controls, rt);
        rt = res.nextRuntimeState;
        expect(res.snapshot.pinValues[makePinKey(S01, `X${10 + k}`)]).toBe(0);
        expect(res.snapshot.pinValues[makePinKey(S01, `NX${10 + k}`)]).toBe(1);

        controls.buttons[`Y${k}`] = true;
        res = runStep(ST2, [], controls, rt);
        rt = res.nextRuntimeState;
        expect(res.snapshot.pinValues[makePinKey(S01, `X${10 + k}`)]).toBe(1);
        expect(res.snapshot.pinValues[makePinKey(S01, `NX${10 + k}`)]).toBe(0);
      }

      // All 8 GND jacks individually drive 0 onto indicators A..H
      const indNames = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
      expect(MODULE_SPECS['01'].pins.find((p) => p.id === 'GND')?.jackCount).toBe(8);
      const gndWires = indNames.map((ch, idx) =>
        connect(`gnd-${idx}`, S01, 'GND', S16, `IND_${ch}`, idx, 0)
      );
      let res = runStep(ST2, gndWires, controls, rt);
      rt = res.nextRuntimeState;
      for (const ch of indNames) {
        expect(res.snapshot.pinValues[makePinKey(S16, `IND_${ch}`)]).toBe(0);
      }

      // All 3 CLK jacks toggle cleanly between 0 and 1
      expect(MODULE_SPECS['01'].pins.find((p) => p.id === 'CLK')?.jackCount).toBe(3);
      const clkWires = [0, 1, 2].map((idx) =>
        connect(`clk-${idx}`, S01, 'CLK', S16, `IND_${indNames[idx]}`, idx, 0)
      );
      controls.clockRunning = true;
      controls.clockLevel = 0;
      res = runStep(ST2, clkWires, controls, rt);
      rt = res.nextRuntimeState;
      for (let i = 0; i < 3; i++) {
        expect(res.snapshot.pinValues[makePinKey(S16, `IND_${indNames[i]}`)]).toBe(0);
      }
      controls.clockLevel = 1;
      res = runStep(ST2, clkWires, controls, rt);
      for (let i = 0; i < 3; i++) {
        expect(res.snapshot.pinValues[makePinKey(S16, `IND_${indNames[i]}`)]).toBe(1);
      }
    });

    it('verifies Module 16 VCC (6x 1 log), A–H indicators (floating TTL = 1 vs 0 log = 0), and short clearing', () => {
      const controls = createDefaultModule01Controls();
      const rt = createInitialEngineState(ST2);
      const indNames = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

      // All 6 VCC jacks drive 1
      expect(MODULE_SPECS['16'].pins.find((p) => p.id === 'VCC')?.jackCount).toBe(6);
      const vccWires = [0, 1, 2, 3, 4, 5].map((idx) =>
        connect(`vcc-${idx}`, S16, 'VCC', S16, `IND_${indNames[idx]}`, idx, 0)
      );
      let res = runStep(ST2, vccWires, controls, rt);
      for (let i = 0; i < 6; i++) {
        expect(res.snapshot.pinValues[makePinKey(S16, `IND_${indNames[i]}`)]).toBe(1);
      }

      // Check floating A..H behavior (TTL unconnected = 1) vs wired to 0 log (= 0)
      const unconnectedRes = runStep(ST2, [], controls, rt);
      expect(unconnectedRes.snapshot.pinValues[makePinKey(S16, 'IND_A')]).toBe(1);

      const indZero = runStep(
        ST2,
        [connect('ind-gnd', S01, 'GND', S16, 'IND_A', 0, 0)],
        controls,
        rt
      );
      expect(indZero.snapshot.pinValues[makePinKey(S16, 'IND_A')]).toBe(0);

      // Short 1" log to 0 log -> hasShort=true, clear wire -> hasShort=false
      const short1 = runStep(
        ST2,
        [connect('short-pwr', S16, 'VCC', S01, 'GND', 0, 0)],
        controls,
        rt
      );
      expect(short1.snapshot.hasShort).toBe(true);
      expect(short1.snapshot.shortedWireIds.has('short-pwr')).toBe(true);

      const cleared1 = runStep(ST2, [], controls, short1.nextRuntimeState);
      expect(cleared1.snapshot.hasShort).toBe(false);

      // Short X0 with ~X0 -> hasShort=true, clear wire -> hasShort=false
      const short2 = runStep(
        ST2,
        [connect('short-x0', S01, 'X0', S01, 'NX0', 0, 0)],
        controls,
        rt
      );
      expect(short2.snapshot.hasShort).toBe(true);
      expect(short2.snapshot.shortedWireIds.has('short-x0')).toBe(true);

      const cleared2 = runStep(ST2, [], controls, short2.nextRuntimeState);
      expect(cleared2.snapshot.hasShort).toBe(false);
    });
  });

  /* ---------------------------------------------------------------------- */
  /* 2. Logic gates and TTL floating-1 rule (02–06)                         */
  /* ---------------------------------------------------------------------- */
  describe('2. Logic gates and TTL floating-1 rule (02–06)', () => {
    it('Module 02 (NAND: 4x 2-in, 2x 4-in): full truth table + floating=0', () => {
      const controls = createDefaultModule01Controls();
      let rt = createInitialEngineState(ST2);

      // Unconnected floating (TTL=1) -> all outputs = 0
      const idle = runStep(ST2, [], controls, rt);
      for (let g = 1; g <= 6; g++) {
        expect(idle.snapshot.pinValues[makePinKey(S02, `G${g}_Y`)]).toBe(0);
      }

      // 4x 2-input NAND
      for (let g = 1; g <= 4; g++) {
        const wires = [
          connect('a', S01, 'X0', S02, `G${g}_A`),
          connect('b', S01, 'X1', S02, `G${g}_B`),
        ];
        for (let v = 0; v < 4; v++) {
          setSwitchBits(controls, 0, 2, v);
          const res = runStep(ST2, wires, controls, rt);
          rt = res.nextRuntimeState;
          const expected: Bit = v === 0b11 ? 0 : 1;
          expect(res.snapshot.pinValues[makePinKey(S02, `G${g}_Y`)], `02 G${g} v=${v}`).toBe(expected);
        }
      }

      // 2x 4-input NAND (full 16-row truth table for G5 & G6)
      for (let g = 5; g <= 6; g++) {
        const wires = [
          connect('a', S01, 'X0', S02, `G${g}_A`),
          connect('b', S01, 'X1', S02, `G${g}_B`),
          connect('c', S01, 'X2', S02, `G${g}_C`),
          connect('d', S01, 'X3', S02, `G${g}_D`),
        ];
        for (let v = 0; v < 16; v++) {
          setSwitchBits(controls, 0, 4, v);
          const res = runStep(ST2, wires, controls, rt);
          rt = res.nextRuntimeState;
          const expected: Bit = v === 0b1111 ? 0 : 1;
          expect(res.snapshot.pinValues[makePinKey(S02, `G${g}_Y`)], `02 G${g} v=${v}`).toBe(expected);
        }
      }
    });

    it('Module 03 (OR: 4x 2-in, 2x 3-in): floating=1, full OR truth table, and NO negation bubble in SVG', () => {
      const controls = createDefaultModule01Controls();
      let rt = createInitialEngineState(ST2);

      // Physical SL-1 Module 03 is OR (no negation bubble): unconnected (TTL=1) -> all outputs = 1
      const idle = runStep(ST2, [], controls, rt);
      for (let g = 1; g <= 6; g++) {
        expect(idle.snapshot.pinValues[makePinKey(S03, `G${g}_Y`)], `03 G${g} floating`).toBe(1);
      }

      // 4x 2-input OR
      for (let g = 1; g <= 4; g++) {
        const wires = [
          connect('a', S01, 'X0', S03, `G${g}_A`),
          connect('b', S01, 'X1', S03, `G${g}_B`),
        ];
        for (let v = 0; v < 4; v++) {
          setSwitchBits(controls, 0, 2, v);
          const res = runStep(ST2, wires, controls, rt);
          rt = res.nextRuntimeState;
          const expected: Bit = v === 0 ? 0 : 1;
          expect(res.snapshot.pinValues[makePinKey(S03, `G${g}_Y`)], `03 G${g} v=${v}`).toBe(expected);
        }
      }

      // 2x 3-input OR
      for (let g = 5; g <= 6; g++) {
        const wires = [
          connect('a', S01, 'X0', S03, `G${g}_A`),
          connect('b', S01, 'X1', S03, `G${g}_B`),
          connect('c', S01, 'X2', S03, `G${g}_C`),
        ];
        for (let v = 0; v < 8; v++) {
          setSwitchBits(controls, 0, 3, v);
          const res = runStep(ST2, wires, controls, rt);
          rt = res.nextRuntimeState;
          const expected: Bit = v === 0 ? 0 : 1;
          expect(res.snapshot.pinValues[makePinKey(S03, `G${g}_Y`)], `03 G${g} v=${v}`).toBe(expected);
        }
      }

      // Verify SVG of Module 03 has NO negation bubble (<circle ... r="3.2">)
      const html03 = renderToString(
        createElement(LogicGatePanel, {
          code: '03',
          ctx: {
            slotId: S03,
            snapshot: idle.snapshot,
            activeWireStartJackId: null,
            highlightedNetId: null,
            hoveredJackId: null,
            onJackClick: () => {},
            onJackHover: () => {},
          },
        })
      );
      expect(html03).not.toContain('r="3.2"');
    });

    it('Module 04 (2x 8-input NAND): floating=0 and each single I0..I7 pulled to 0 drives Y=1', () => {
      const controls = createDefaultModule01Controls();
      const rt = createInitialEngineState(ST2);

      const idle = runStep(ST2, [], controls, rt);
      expect(idle.snapshot.pinValues[makePinKey(S04, 'G1_Y')]).toBe(0);
      expect(idle.snapshot.pinValues[makePinKey(S04, 'G2_Y')]).toBe(0);

      for (const g of [1, 2]) {
        for (let i = 0; i < 8; i++) {
          const res = runStep(
            ST2,
            [connect(`n8-${g}-${i}`, S01, 'GND', S04, `G${g}_I${i}`, 0, 0)],
            controls,
            rt
          );
          expect(res.snapshot.pinValues[makePinKey(S04, `G${g}_Y`)], `04 G${g}_I${i}`).toBe(1);
        }
      }
    });

    it('Module 05 (2x 8-input NOR): floating=0, Y=1 only when ALL 8 I0..I7=0, dropping any single input returns Y=0', () => {
      const controls = createDefaultModule01Controls();
      const rt = createInitialEngineState(ST2);

      const idle = runStep(ST2, [], controls, rt);
      expect(idle.snapshot.pinValues[makePinKey(S05, 'G1_Y')]).toBe(0);
      expect(idle.snapshot.pinValues[makePinKey(S05, 'G2_Y')]).toBe(0);

      for (const g of [1, 2]) {
        const allLow = Array.from({ length: 8 }, (_, i) =>
          connect(`nor8-${g}-${i}`, S01, 'GND', S05, `G${g}_I${i}`, i, 0)
        );
        const resAll = runStep(ST2, allLow, controls, rt);
        expect(resAll.snapshot.pinValues[makePinKey(S05, `G${g}_Y`)], `05 G${g} all=0`).toBe(1);

        for (let drop = 0; drop < 8; drop++) {
          const partial = allLow.filter((_, idx) => idx !== drop);
          const resDrop = runStep(ST2, partial, controls, rt);
          expect(
            resDrop.snapshot.pinValues[makePinKey(S05, `G${g}_Y`)],
            `05 G${g} drop I${drop}`
          ).toBe(0);
        }
      }
    });

    it('Module 06 (4x 2-in XNOR + 4x 2-in XOR): floating states, full truth tables, and bubbles only on G1..G4', () => {
      const controls = createDefaultModule01Controls();
      let rt = createInitialEngineState(ST2);

      // Physical SL-1 Module 06: G1..G4 are XNOR (floating 1,1 -> 1), G5..G8 are XOR (floating 1,1 -> 0)
      const idle = runStep(ST2, [], controls, rt);
      for (let g = 1; g <= 4; g++) {
        expect(idle.snapshot.pinValues[makePinKey(S06, `G${g}_Y`)], `06 G${g} XNOR floating`).toBe(1);
      }
      for (let g = 5; g <= 8; g++) {
        expect(idle.snapshot.pinValues[makePinKey(S06, `G${g}_Y`)], `06 G${g} XOR floating`).toBe(0);
      }

      const xnorTable: [boolean, boolean, Bit][] = [
        [false, false, 1],
        [false, true, 0],
        [true, false, 0],
        [true, true, 1],
      ];
      const xorTable: [boolean, boolean, Bit][] = [
        [false, false, 0],
        [false, true, 1],
        [true, false, 1],
        [true, true, 0],
      ];

      for (let g = 1; g <= 8; g++) {
        const wires = [
          connect('a', S01, 'X0', S06, `G${g}_A`),
          connect('b', S01, 'X1', S06, `G${g}_B`),
        ];
        const table = g <= 4 ? xnorTable : xorTable;
        for (const [a, b, expected] of table) {
          controls.switches.X0 = a;
          controls.switches.X1 = b;
          const res = runStep(ST2, wires, controls, rt);
          rt = res.nextRuntimeState;
          expect(res.snapshot.pinValues[makePinKey(S06, `G${g}_Y`)], `06 G${g} ${a},${b}`).toBe(expected);
        }
      }

      // Exactly 4 negation bubbles in Module 06 SVG (for G1..G4 XNOR)
      const html06 = renderToString(
        createElement(LogicGatePanel, {
          code: '06',
          ctx: {
            slotId: S06,
            snapshot: idle.snapshot,
            activeWireStartJackId: null,
            highlightedNetId: null,
            hoveredJackId: null,
            onJackClick: () => {},
            onJackHover: () => {},
          },
        })
      );
      const bubbleMatches = html06.match(/r="3\.2"/g) ?? [];
      expect(bubbleMatches).toHaveLength(4);
    });
  });

  /* ---------------------------------------------------------------------- */
  /* 3. Flip-flops: JK (07), T (08), D (09)                                 */
  /* ---------------------------------------------------------------------- */
  describe('3. Flip-flops async priority, rising edge, and sync tables (07, 08, 09)', () => {
    function testAsyncPriority(slotId: string, ff: 'FF1' | 'FF2', label: string) {
      const controls = createDefaultModule01Controls();
      let rt = createInitialEngineState(ST2);
      const wires = [
        connect('s', S01, 'X0', slotId, `${ff}_S`),
        connect('r', S01, 'X1', slotId, `${ff}_R`),
        connect('c', S01, 'X2', slotId, `${ff}_C`),
      ];

      // ~S=0, ~R=1 -> Q=1, ~Q=0 (ignores clock)
      controls.switches.X0 = false;
      controls.switches.X1 = true;
      controls.switches.X2 = false;
      let res = runStep(ST2, wires, controls, rt);
      rt = res.nextRuntimeState;
      expect(res.snapshot.pinValues[makePinKey(slotId, `${ff}_Q`)], `${label} async set`).toBe(1);
      expect(res.snapshot.pinValues[makePinKey(slotId, `${ff}_NQ`)], `${label} async set ~Q`).toBe(0);

      // ~S=1, ~R=0 -> Q=0, ~Q=1
      controls.switches.X0 = true;
      controls.switches.X1 = false;
      res = runStep(ST2, wires, controls, rt);
      rt = res.nextRuntimeState;
      expect(res.snapshot.pinValues[makePinKey(slotId, `${ff}_Q`)], `${label} async reset`).toBe(0);
      expect(res.snapshot.pinValues[makePinKey(slotId, `${ff}_NQ`)], `${label} async reset ~Q`).toBe(1);

      // ~S=0, ~R=0 (forbidden) -> Q=1, ~Q=1
      controls.switches.X0 = false;
      controls.switches.X1 = false;
      res = runStep(ST2, wires, controls, rt);
      rt = res.nextRuntimeState;
      expect(res.snapshot.pinValues[makePinKey(slotId, `${ff}_Q`)], `${label} forbidden Q`).toBe(1);
      expect(res.snapshot.pinValues[makePinKey(slotId, `${ff}_NQ`)], `${label} forbidden ~Q`).toBe(1);

      // Release to ~S=1, ~R=1 (inactive) -> valid hold without crash
      controls.switches.X0 = true;
      controls.switches.X1 = true;
      res = runStep(ST2, wires, controls, rt);
      expect(res.snapshot.hasShort).toBe(false);
    }

    it('Module 07 (JK): both FF1 and FF2 async priority, rising edge only, and 00/10/01/11 transitions', () => {
      for (const ff of ['FF1', 'FF2'] as const) {
        testAsyncPriority(S07, ff, `JK-${ff}`);

        const controls = createDefaultModule01Controls();
        let rt = createInitialEngineState(ST2);
        const wires = [
          connect('j', S01, 'X0', S07, `${ff}_J`),
          connect('k', S01, 'X1', S07, `${ff}_K`),
          connect('c', S01, 'X2', S07, `${ff}_C`),
        ];
        const pulse = (j: boolean, k: boolean) => {
          controls.switches.X0 = j;
          controls.switches.X1 = k;
          controls.switches.X2 = false;
          let r = runStep(ST2, wires, controls, rt);
          rt = r.nextRuntimeState;
          const qBeforeRising = r.snapshot.pinValues[makePinKey(S07, `${ff}_Q`)];
          controls.switches.X2 = true;
          r = runStep(ST2, wires, controls, rt);
          rt = r.nextRuntimeState;
          const qAfterRising = r.snapshot.pinValues[makePinKey(S07, `${ff}_Q`)];
          const nqAfterRising = r.snapshot.pinValues[makePinKey(S07, `${ff}_NQ`)];
          // Extra step while C stays HIGH must NOT re-trigger
          const rHoldHigh = runStep(ST2, wires, controls, rt);
          rt = rHoldHigh.nextRuntimeState;
          expect(rHoldHigh.snapshot.pinValues[makePinKey(S07, `${ff}_Q`)]).toBe(qAfterRising);
          return { qBeforeRising, qAfterRising, nqAfterRising };
        };

        // Start Q=0; JK=00 -> hold 0
        expect(pulse(false, false).qAfterRising).toBe(0);
        // JK=10 -> set 1
        let p = pulse(true, false);
        expect(p.qAfterRising).toBe(1);
        expect(p.nqAfterRising).toBe(0);
        // JK=00 -> hold 1
        expect(pulse(false, false).qAfterRising).toBe(1);
        // JK=01 -> reset 0
        p = pulse(false, true);
        expect(p.qAfterRising).toBe(0);
        expect(p.nqAfterRising).toBe(1);
        // JK=11 -> toggle 0->1->0->1
        expect(pulse(true, true).qAfterRising).toBe(1);
        expect(pulse(true, true).qAfterRising).toBe(0);
        expect(pulse(true, true).qAfterRising).toBe(1);
      }
    });

    it('Module 08 (T): both FF1 and FF2 async priority, rising edge only, T=0 hold / T=1 toggle', () => {
      for (const ff of ['FF1', 'FF2'] as const) {
        testAsyncPriority(S08, ff, `T-${ff}`);

        const controls = createDefaultModule01Controls();
        let rt = createInitialEngineState(ST2);
        const wires = [
          connect('t', S01, 'X0', S08, `${ff}_T`),
          connect('c', S01, 'X1', S08, `${ff}_C`),
        ];
        // Settle C=0, T=1
        controls.switches.X0 = true;
        controls.switches.X1 = false;
        let res = runStep(ST2, wires, controls, rt);
        rt = res.nextRuntimeState;
        expect(res.snapshot.pinValues[makePinKey(S08, `${ff}_Q`)]).toBe(0);

        // Rising edge toggles 0->1
        controls.switches.X1 = true;
        res = runStep(ST2, wires, controls, rt);
        rt = res.nextRuntimeState;
        expect(res.snapshot.pinValues[makePinKey(S08, `${ff}_Q`)]).toBe(1);

        // Falling edge must NOT toggle
        controls.switches.X1 = false;
        res = runStep(ST2, wires, controls, rt);
        rt = res.nextRuntimeState;
        expect(res.snapshot.pinValues[makePinKey(S08, `${ff}_Q`)]).toBe(1);

        // T=0 rising edge holds 1
        controls.switches.X0 = false;
        controls.switches.X1 = true;
        res = runStep(ST2, wires, controls, rt);
        rt = res.nextRuntimeState;
        expect(res.snapshot.pinValues[makePinKey(S08, `${ff}_Q`)]).toBe(1);

        // T=1 next rising edge toggles 1->0
        controls.switches.X1 = false;
        rt = runStep(ST2, wires, controls, rt).nextRuntimeState;
        controls.switches.X0 = true;
        controls.switches.X1 = true;
        res = runStep(ST2, wires, controls, rt);
        expect(res.snapshot.pinValues[makePinKey(S08, `${ff}_Q`)]).toBe(0);
      }
    });

    it('Module 09 (D): both FF1 and FF2 async priority, rising edge only, D held between edges', () => {
      for (const ff of ['FF1', 'FF2'] as const) {
        testAsyncPriority(S09, ff, `D-${ff}`);

        const controls = createDefaultModule01Controls();
        let rt = createInitialEngineState(ST2);
        const wires = [
          connect('d', S01, 'X0', S09, `${ff}_D`),
          connect('c', S01, 'X1', S09, `${ff}_C`),
        ];
        controls.switches.X0 = true; // D=1
        controls.switches.X1 = false; // C=0
        let res = runStep(ST2, wires, controls, rt);
        rt = res.nextRuntimeState;
        expect(res.snapshot.pinValues[makePinKey(S09, `${ff}_Q`)]).toBe(0);

        // Rising edge captures D=1
        controls.switches.X1 = true;
        res = runStep(ST2, wires, controls, rt);
        rt = res.nextRuntimeState;
        expect(res.snapshot.pinValues[makePinKey(S09, `${ff}_Q`)]).toBe(1);

        // Changing D while C=1 or during falling edge does NOT change Q
        controls.switches.X0 = false;
        res = runStep(ST2, wires, controls, rt);
        rt = res.nextRuntimeState;
        expect(res.snapshot.pinValues[makePinKey(S09, `${ff}_Q`)]).toBe(1);

        controls.switches.X1 = false;
        res = runStep(ST2, wires, controls, rt);
        rt = res.nextRuntimeState;
        expect(res.snapshot.pinValues[makePinKey(S09, `${ff}_Q`)]).toBe(1);

        // Next rising edge captures D=0
        controls.switches.X1 = true;
        res = runStep(ST2, wires, controls, rt);
        expect(res.snapshot.pinValues[makePinKey(S09, `${ff}_Q`)]).toBe(0);
      }
    });
  });

  /* ---------------------------------------------------------------------- */
  /* 4. MSI circuits (10, 11, 12, 13, 14)                                   */
  /* ---------------------------------------------------------------------- */
  describe('4. MSI circuits (10 MUX, 11 DEMUX, 12 COMP, 13 RAM, 14 ADDER)', () => {
    it('Module 10 (MUX 74150): strobe disable + all 16 addresses isolated (0 and 1)', () => {
      const controls = createDefaultModule01Controls();
      let rt = createInitialEngineState(ST2);

      // Strobe floating (=1) -> ~Y always 1 even when all I0..I15 = 1
      const idleRes = runStep(ST2, [], controls, rt);
      expect(idleRes.snapshot.pinValues[makePinKey(S10, 'NY')]).toBe(1);

      const baseWires: Wire[] = [
        connect('a0', S01, 'X0', S10, 'A0'),
        connect('a1', S01, 'X1', S10, 'A1'),
        connect('a2', S01, 'X2', S10, 'A2'),
        connect('a3', S01, 'X3', S10, 'A3'),
        connect('ns', S01, 'X4', S10, 'NS'),
      ];

      for (let addr = 0; addr < 16; addr++) {
        // Test selected I_addr = 0 while all other 15 inputs = 1 (VCC) -> ~Y must be 1
        const wiresZero = [
          ...baseWires,
          ...Array.from({ length: 16 }, (_, i) =>
            i === addr
              ? connect(`i-${i}`, S01, 'GND', S10, `I${i}`, i % 8, 0)
              : connect(`i-${i}`, S16, 'VCC', S10, `I${i}`, i % 6, 0)
          ),
        ];
        setSwitchBits(controls, 0, 4, addr);
        controls.switches.X4 = false; // ~S=0
        let res = runStep(ST2, wiresZero, controls, rt);
        rt = res.nextRuntimeState;
        expect(res.snapshot.pinValues[makePinKey(S10, 'NY')], `MUX addr=${addr} I=0`).toBe(1);

        // With ~S=1 on same inputs -> still 1
        // Test selected I_addr = 1 while all other 15 inputs = 0 (GND) -> ~Y must be 0
        const wiresOne = [
          ...baseWires,
          ...Array.from({ length: 16 }, (_, i) =>
            i === addr
              ? connect(`i-${i}`, S16, 'VCC', S10, `I${i}`, i % 6, 0)
              : connect(`i-${i}`, S01, 'GND', S10, `I${i}`, i % 8, 0)
          ),
        ];
        res = runStep(ST2, wiresOne, controls, rt);
        rt = res.nextRuntimeState;
        expect(res.snapshot.pinValues[makePinKey(S10, 'NY')], `MUX addr=${addr} I=1`).toBe(0);

        // Disable strobe ~S=1 -> ~Y must return to 1
        controls.switches.X4 = true;
        res = runStep(ST2, wiresOne, controls, rt);
        rt = res.nextRuntimeState;
        expect(res.snapshot.pinValues[makePinKey(S10, 'NY')], `MUX addr=${addr} disabled`).toBe(1);
      }
    });

    it('Module 11 (DEMUX 74154): strobe gating + all 16 addresses active-low', () => {
      const controls = createDefaultModule01Controls();
      let rt = createInitialEngineState(ST2);

      const wires = [
        connect('g1', S01, 'X4', S11, 'NG1'),
        connect('g2', S01, 'X5', S11, 'NG2'),
        connect('a0', S01, 'X0', S11, 'A0'),
        connect('a1', S01, 'X1', S11, 'A1'),
        connect('a2', S01, 'X2', S11, 'A2'),
        connect('a3', S01, 'X3', S11, 'A3'),
      ];

      // Disabled when either ~G1=1 or ~G2=1 (or floating)
      for (const [g1, g2] of [
        [true, false],
        [false, true],
        [true, true],
      ]) {
        controls.switches.X4 = g1;
        controls.switches.X5 = g2;
        setSwitchBits(controls, 0, 4, 7);
        const res = runStep(ST2, wires, controls, rt);
        rt = res.nextRuntimeState;
        for (let y = 0; y < 16; y++) {
          expect(res.snapshot.pinValues[makePinKey(S11, `NY${y}`)]).toBe(1);
        }
      }

      // Active (~G1=0, ~G2=0): verify all 16 addresses
      controls.switches.X4 = false;
      controls.switches.X5 = false;
      for (let addr = 0; addr < 16; addr++) {
        setSwitchBits(controls, 0, 4, addr);
        const res = runStep(ST2, wires, controls, rt);
        rt = res.nextRuntimeState;
        for (let y = 0; y < 16; y++) {
          expect(
            res.snapshot.pinValues[makePinKey(S11, `NY${y}`)],
            `DEMUX addr=${addr} y=${y}`
          ).toBe(y === addr ? 0 : 1);
        }
      }
    });

    it('Module 12 (Comparator 7485): A>B, A<B, and A==B with all 8 cascade combinations', () => {
      const controls = createDefaultModule01Controls();
      let rt = createInitialEngineState(ST2);

      const wires = [
        connect('a0', S01, 'X0', S12, 'A0'),
        connect('a1', S01, 'X1', S12, 'A1'),
        connect('a2', S01, 'X2', S12, 'A2'),
        connect('a3', S01, 'X3', S12, 'A3'),
        connect('b0', S01, 'X4', S12, 'B0'),
        connect('b1', S01, 'X5', S12, 'B1'),
        connect('b2', S01, 'X6', S12, 'B2'),
        connect('b3', S01, 'X7', S12, 'B3'),
        connect('igt', S01, 'X8', S12, 'IN_GT'),
        connect('ieq', S01, 'X9', S12, 'IN_EQ'),
        connect('ilt', S01, 'X10', S12, 'IN_LT'),
      ];

      // A > B across different MSB positions
      for (const [a, b] of [
        [8, 7],
        [4, 3],
        [2, 1],
        [1, 0],
        [15, 14],
      ]) {
        setSwitchBits(controls, 0, 4, a);
        setSwitchBits(controls, 4, 4, b);
        const res = runStep(ST2, wires, controls, rt);
        rt = res.nextRuntimeState;
        expect(res.snapshot.pinValues[makePinKey(S12, 'OUT_GT')]).toBe(1);
        expect(res.snapshot.pinValues[makePinKey(S12, 'OUT_EQ')]).toBe(0);
        expect(res.snapshot.pinValues[makePinKey(S12, 'OUT_LT')]).toBe(0);
      }

      // A < B across different MSB positions
      for (const [a, b] of [
        [7, 8],
        [3, 4],
        [1, 2],
        [0, 1],
        [14, 15],
      ]) {
        setSwitchBits(controls, 0, 4, a);
        setSwitchBits(controls, 4, 4, b);
        const res = runStep(ST2, wires, controls, rt);
        rt = res.nextRuntimeState;
        expect(res.snapshot.pinValues[makePinKey(S12, 'OUT_GT')]).toBe(0);
        expect(res.snapshot.pinValues[makePinKey(S12, 'OUT_EQ')]).toBe(0);
        expect(res.snapshot.pinValues[makePinKey(S12, 'OUT_LT')]).toBe(1);
      }

      // A == B for 0, 5, 15 across all 8 SN7485 cascade input combos (IN_GT, IN_EQ, IN_LT)
      const cascadeTable: [boolean, boolean, boolean, Bit, Bit, Bit][] = [
        [true, false, false, 1, 0, 0],
        [false, false, true, 0, 0, 1],
        [false, true, false, 0, 1, 0],
        [true, true, false, 0, 1, 0],
        [false, true, true, 0, 1, 0],
        [true, true, true, 0, 1, 0],
        [false, false, false, 1, 0, 1],
        [true, false, true, 0, 0, 0],
      ];
      for (const eqVal of [0, 5, 15]) {
        setSwitchBits(controls, 0, 4, eqVal);
        setSwitchBits(controls, 4, 4, eqVal);
        for (const [igt, ieq, ilt, ogt, oeq, olt] of cascadeTable) {
          controls.switches.X8 = igt;
          controls.switches.X9 = ieq;
          controls.buttons.Y0 = ilt;
          const res = runStep(ST2, wires, controls, rt);
          rt = res.nextRuntimeState;
          expect(
            [
              res.snapshot.pinValues[makePinKey(S12, 'OUT_GT')],
              res.snapshot.pinValues[makePinKey(S12, 'OUT_EQ')],
              res.snapshot.pinValues[makePinKey(S12, 'OUT_LT')],
            ],
            `7485 eq=${eqVal} in=${Number(igt)}${Number(ieq)}${Number(ilt)}`
          ).toEqual([ogt, oeq, olt]);
        }
      }
    });

    it('Module 13 (RAM 7489): write 4 distinct words, read inverted, verify isolation & ~ME write-protect', () => {
      const controls = createDefaultModule01Controls();
      let rt = createInitialEngineState(ST2);

      const wires = [
        connect('a0', S01, 'X0', S13, 'A0'),
        connect('a1', S01, 'X1', S13, 'A1'),
        connect('a2', S01, 'X2', S13, 'A2'),
        connect('a3', S01, 'X3', S13, 'A3'),
        connect('d1', S01, 'X4', S13, 'D1'),
        connect('d2', S01, 'X5', S13, 'D2'),
        connect('d3', S01, 'X6', S13, 'D3'),
        connect('d4', S01, 'X7', S13, 'D4'),
        connect('me', S01, 'X8', S13, 'NME'),
        connect('we', S01, 'X9', S13, 'NWE'),
      ];

      const entries: [number, number][] = [
        [0, 0b1010],
        [5, 0b0011],
        [10, 0b1100],
        [15, 0b1111],
      ];

      // Write all 4 words
      controls.switches.X8 = false; // ~ME=0
      for (const [addr, word] of entries) {
        setSwitchBits(controls, 0, 4, addr);
        setSwitchBits(controls, 4, 4, word);
        controls.switches.X9 = false; // ~WE=0 (write pulse)
        rt = runStep(ST2, wires, controls, rt).nextRuntimeState;
        controls.switches.X9 = true; // ~WE=1 (return to read)
        rt = runStep(ST2, wires, controls, rt).nextRuntimeState;
      }

      // Change D1..D4 to a bogus pattern, then verify each address still reads back NOT(written)
      setSwitchBits(controls, 4, 4, 0b0101);
      for (const [addr, word] of entries) {
        setSwitchBits(controls, 0, 4, addr);
        const res = runStep(ST2, wires, controls, rt);
        rt = res.nextRuntimeState;
        for (let b = 0; b < 4; b++) {
          const expectedInv = (((word >> b) & 1) ^ 1) as Bit;
          expect(
            res.snapshot.pinValues[makePinKey(S13, `NQ${b + 1}`)],
            `RAM addr=${addr} ~Q${b + 1}`
          ).toBe(expectedInv);
        }
      }

      // Chip disabled (~ME=1): write attempt must NOT corrupt addr 5 and outputs must all be 1
      controls.switches.X8 = true;
      setSwitchBits(controls, 0, 4, 5);
      setSwitchBits(controls, 4, 4, 0b1111);
      controls.switches.X9 = false;
      let res = runStep(ST2, wires, controls, rt);
      rt = res.nextRuntimeState;
      for (let b = 0; b < 4; b++) {
        expect(res.snapshot.pinValues[makePinKey(S13, `NQ${b + 1}`)]).toBe(1);
      }
      // Re-enable in read mode (~ME=0, ~WE=1) and confirm addr 5 kept 0b0011 -> ~Q = 1100
      controls.switches.X9 = true;
      controls.switches.X8 = false;
      res = runStep(ST2, wires, controls, rt);
      expect([
        res.snapshot.pinValues[makePinKey(S13, 'NQ1')],
        res.snapshot.pinValues[makePinKey(S13, 'NQ2')],
        res.snapshot.pinValues[makePinKey(S13, 'NQ3')],
        res.snapshot.pinValues[makePinKey(S13, 'NQ4')],
      ]).toEqual([0, 0, 1, 1]);
    });

    it('Module 14 (Adder 7483): exhaustively verifies all 512 combinations (A x B x C0) + floating C0=1', () => {
      const controls = createDefaultModule01Controls();
      let rt = createInitialEngineState(ST2);

      const wires = [
        connect('a0', S01, 'X0', S14, 'A0'),
        connect('a1', S01, 'X1', S14, 'A1'),
        connect('a2', S01, 'X2', S14, 'A2'),
        connect('a3', S01, 'X3', S14, 'A3'),
        connect('b0', S01, 'X4', S14, 'B0'),
        connect('b1', S01, 'X5', S14, 'B1'),
        connect('b2', S01, 'X6', S14, 'B2'),
        connect('b3', S01, 'X7', S14, 'B3'),
        connect('c0', S01, 'X8', S14, 'C0'),
      ];

      for (let c0 = 0; c0 <= 1; c0++) {
        controls.switches.X8 = c0 === 1;
        for (let a = 0; a < 16; a++) {
          setSwitchBits(controls, 0, 4, a);
          for (let b = 0; b < 16; b++) {
            setSwitchBits(controls, 4, 4, b);
            const res = runStep(ST2, wires, controls, rt);
            rt = res.nextRuntimeState;
            const total = a + b + c0;
            for (let s = 0; s < 4; s++) {
              expect(
                res.snapshot.pinValues[makePinKey(S14, `S${s}`)],
                `7483 ${a}+${b}+${c0} S${s}`
              ).toBe(((total >> s) & 1) as Bit);
            }
            expect(
              res.snapshot.pinValues[makePinKey(S14, 'C4')],
              `7483 ${a}+${b}+${c0} C4`
            ).toBe(((total >> 4) & 1) as Bit);
          }
        }
      }

      // Unconnected C0 floats to TTL=1: 0 + 0 + (floating 1) = 1
      const noC0 = wires.slice(0, 8);
      setSwitchBits(controls, 0, 4, 0);
      setSwitchBits(controls, 4, 4, 0);
      const floatRes = runStep(ST2, noC0, controls, rt);
      expect(floatRes.snapshot.pinValues[makePinKey(S14, 'S0')]).toBe(1);
      expect(floatRes.snapshot.pinValues[makePinKey(S14, 'C4')]).toBe(0);
    });
  });

  /* ---------------------------------------------------------------------- */
  /* 5. Module 15: 7-seg decoder, 4x4 Gray matrix, and BL blanking switches */
  /* ---------------------------------------------------------------------- */
  describe('5. Module 15 decoder, 4x4 Gray matrix, and BL blanking', () => {
    it('decodes all 16 values (0..F) on both 7-seg and 4x4 matrix and obeys BL switches', () => {
      const controls = createDefaultModule01Controls();
      let rt = createInitialEngineState(ST2);

      const wires = [
        connect('sa', S01, 'X0', S15, 'SEG_A'),
        connect('sb', S01, 'X1', S15, 'SEG_B'),
        connect('sc', S01, 'X2', S15, 'SEG_C'),
        connect('sd', S01, 'X3', S15, 'SEG_D'),
        connect('ma', S01, 'X0', S15, 'MAT_A'),
        connect('mb', S01, 'X1', S15, 'MAT_B'),
        connect('mc', S01, 'X2', S15, 'MAT_C'),
        connect('md', S01, 'X3', S15, 'MAT_D'),
        connect('sbl', S01, 'X4', S15, 'SEG_BL'),
        connect('mbl', S01, 'X5', S15, 'MAT_BL'),
      ];

      for (let v = 0; v < 16; v++) {
        setSwitchBits(controls, 0, 4, v);
        controls.switches.X4 = true;
        controls.switches.X5 = true;
        const res = runStep(ST2, wires, controls, rt);
        rt = res.nextRuntimeState;

        const a = res.snapshot.pinValues[makePinKey(S15, 'SEG_A')] as Bit;
        const b = res.snapshot.pinValues[makePinKey(S15, 'SEG_B')] as Bit;
        const c = res.snapshot.pinValues[makePinKey(S15, 'SEG_C')] as Bit;
        const d = res.snapshot.pinValues[makePinKey(S15, 'SEG_D')] as Bit;

        const seg = decodeSevenSegment(a, b, c, d);
        expect(seg.value).toBe(v);
        expect(seg.segments).toEqual(HEX_SEVEN_SEGMENT_MAP[v]);

        const mat = decodeKarnaughMatrix(a, b, c, d);
        expect(mat.colLabel).toBe(GRAY_CODE_2BIT[mat.col]);
        expect(mat.rowLabel).toBe(GRAY_CODE_2BIT[mat.row]);
        expect(mat.colLabel).toBe(`${a}${b}`);
        expect(mat.rowLabel).toBe(`${c}${d}`);
      }

      // BL switch behavior: "1 •" (alwaysOn=true) ignores 0; "⎍" (alwaysOn=false) blanks on 0 and lights on 1
      controls.switches.X4 = false;
      controls.switches.X5 = false;
      let res = runStep(ST2, wires, controls, rt);
      rt = res.nextRuntimeState;
      expect(isModule15SectionActive(true, res.snapshot.pinValues[makePinKey(S15, 'SEG_BL')])).toBe(true);
      expect(isModule15SectionActive(false, res.snapshot.pinValues[makePinKey(S15, 'SEG_BL')])).toBe(false);
      expect(isModule15SectionActive(false, res.snapshot.pinValues[makePinKey(S15, 'MAT_BL')])).toBe(false);

      controls.switches.X4 = true;
      controls.switches.X5 = true;
      res = runStep(ST2, wires, controls, rt);
      expect(isModule15SectionActive(false, res.snapshot.pinValues[makePinKey(S15, 'SEG_BL')])).toBe(true);
      expect(isModule15SectionActive(false, res.snapshot.pinValues[makePinKey(S15, 'MAT_BL')])).toBe(true);
    });
  });

  /* ---------------------------------------------------------------------- */
  /* 6. Three real lab integration circuits                                 */
  /* ---------------------------------------------------------------------- */
  describe('6. Lab integration circuits', () => {
    it('6.1 cross-coupled RS latch built from two 2-input NAND gates in Module 02', () => {
      const controls = createDefaultModule01Controls();
      let rt = createInitialEngineState(ST2);

      // G1: Q = NAND(~S, ~Q); G2: ~Q = NAND(Q, ~R)
      const wires = [
        connect('s', S01, 'X0', S02, 'G1_A'),
        connect('r', S01, 'X1', S02, 'G2_B'),
        connect('fb1', S02, 'G1_Y', S02, 'G2_A', 0, 0),
        connect('fb2', S02, 'G2_Y', S02, 'G1_B', 0, 0),
      ];

      const seq: [boolean, boolean, Bit, Bit, string][] = [
        [false, true, 1, 0, 'SET (0,1)'],
        [true, true, 1, 0, 'HOLD after SET (1,1)'],
        [true, false, 0, 1, 'RESET (1,0)'],
        [true, true, 0, 1, 'HOLD after RESET (1,1)'],
        [false, false, 1, 1, 'FORBIDDEN (0,0)'],
      ];

      for (const [s, r, q, nq, label] of seq) {
        controls.switches.X0 = s;
        controls.switches.X1 = r;
        const res = runStep(ST2, wires, controls, rt);
        rt = res.nextRuntimeState;
        expect(res.snapshot.hitIterationLimit, `${label} must converge`).toBe(false);
        expect(res.snapshot.hasShort).toBe(false);
        expect(res.snapshot.pinValues[makePinKey(S02, 'G1_Y')], `${label} Q`).toBe(q);
        expect(res.snapshot.pinValues[makePinKey(S02, 'G2_Y')], `${label} ~Q`).toBe(nq);
      }
    });

    it('6.2 asynchronous MOD-8 ripple up-counter on 3 rising-edge T flip-flops (Station 3)', () => {
      // Station 3 has 3x Module 08 at top-5, top-6, top-7 and Module 01 at top-3
      const st3 = DEFAULT_STATION_3_SLOTS;
      const controls = createDefaultModule01Controls();
      let rt = createInitialEngineState(st3);

      // T, ~S, ~R left floating (=1 TTL). Use ~Q of stage N -> C of stage N+1 for UP counting on rising edge!
      const wires = [
        connect('c0', 'top-3', 'X0', 'top-5', 'FF1_C'),
        connect('c1', 'top-5', 'FF1_NQ', 'top-6', 'FF1_C'),
        connect('c2', 'top-6', 'FF1_NQ', 'top-7', 'FF1_C'),
      ];

      const readCount = (snap: ReturnType<typeof stepSimulation>['snapshot']) =>
        Number(snap.pinValues[makePinKey('top-5', 'FF1_Q')]) +
        (Number(snap.pinValues[makePinKey('top-6', 'FF1_Q')]) << 1) +
        (Number(snap.pinValues[makePinKey('top-7', 'FF1_Q')]) << 2);

      // Initial C=0 -> count = 0
      controls.switches.X0 = false;
      let res = runStep(st3, wires, controls, rt);
      rt = res.nextRuntimeState;
      expect(readCount(res.snapshot)).toBe(0);

      const observed: number[] = [];
      for (let pulse = 1; pulse <= 10; pulse++) {
        controls.switches.X0 = false;
        rt = runStep(st3, wires, controls, rt).nextRuntimeState;
        controls.switches.X0 = true;
        res = runStep(st3, wires, controls, rt);
        rt = res.nextRuntimeState;
        expect(res.snapshot.hasShort).toBe(false);
        expect(res.snapshot.hitIterationLimit).toBe(false);
        observed.push(readCount(res.snapshot));
      }

      expect(observed).toEqual([1, 2, 3, 4, 5, 6, 7, 0, 1, 2]);
    });

    it('6.3 4-variable Boolean function realized on MUX 16:1 (10 / 74150) routed to 16:IND_A', () => {
      const controls = createDefaultModule01Controls();
      let rt = createInitialEngineState(ST2);

      const minterms = new Set([2, 3, 5, 6, 7, 8, 9, 10, 12, 13, 15]);
      const wires: Wire[] = [
        connect('a0', S01, 'X0', S10, 'A0'),
        connect('a1', S01, 'X1', S10, 'A1'),
        connect('a2', S01, 'X2', S10, 'A2'),
        connect('a3', S01, 'X3', S10, 'A3'),
        connect('ns', S01, 'GND', S10, 'NS', 0, 0),
        connect('out', S10, 'NY', S16, 'IND_A'),
        ...Array.from({ length: 16 }, (_, i) =>
          minterms.has(i)
            ? connect(`m-${i}`, S01, 'GND', S10, `I${i}`, (i % 7) + 1, 0)
            : connect(`M-${i}`, S16, 'VCC', S10, `I${i}`, i % 6, 0)
        ),
      ];

      for (let x = 0; x < 16; x++) {
        setSwitchBits(controls, 0, 4, x);
        const res = runStep(ST2, wires, controls, rt);
        rt = res.nextRuntimeState;
        expect(res.snapshot.hasShort).toBe(false);
        expect(
          res.snapshot.pinValues[makePinKey(S16, 'IND_A')],
          `MUX func X=${x}`
        ).toBe(minterms.has(x) ? 1 : 0);
      }
    });
  });
});
