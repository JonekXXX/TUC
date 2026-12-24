import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Module16Panel } from '../../modules/DisplayAndPowerPanels.tsx';
import { parseBoardState, serializeBoardState } from '../boardStateSerializer.ts';
import { mapDigCircuitToSL1 } from '../digMapper.ts';
import { parseDigCircuit } from '../digParser.ts';
import {
  DEFAULT_STATION_2_SLOTS,
  DEFAULT_STATION_3_SLOTS,
  isValidJackId,
  makeJackId,
  makePinKey,
} from '../moduleSpecs.ts';
import { buildNetlist } from '../netlist.ts';
import {
  createDefaultModule01Controls,
  createInitialEngineState,
  stepSimulation,
} from '../simulator.ts';
import type {
  Bit,
  EngineRuntimeState,
  Module01Controls,
  SlotDefinition,
  Wire,
} from '../types.ts';
import { computeBoardLayout } from '../../modules/boardGeometry.ts';

function w(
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
    color: 'blue',
  };
}

function step(
  slots: SlotDefinition[],
  wires: Wire[],
  controls: Module01Controls,
  rt: EngineRuntimeState
) {
  return stepSimulation(slots, wires, controls, rt);
}

function clockPulse(
  slots: SlotDefinition[],
  wires: Wire[],
  controls: Module01Controls,
  rt: EngineRuntimeState,
  switchId = 'X0'
) {
  controls.switches[switchId] = false;
  const low = step(slots, wires, controls, rt);
  controls.switches[switchId] = true;
  return step(slots, wires, controls, low.nextRuntimeState);
}

function wrapDig(elementsXml: string, wiresXml = ''): string {
  return `<?xml version="1.0" encoding="utf-8"?>
<circuit>
  <version>2</version>
  <attributes/>
  <visualElements>${elementsXml}</visualElements>
  <wires>${wiresXml}</wires>
</circuit>`;
}

function digEl(
  name: string,
  x: number,
  y: number,
  attrs: Record<string, string | number> = {}
): string {
  const entries = Object.entries(attrs)
    .map(([k, v]) =>
      typeof v === 'number'
        ? `<entry><string>${k}</string><int>${v}</int></entry>`
        : `<entry><string>${k}</string><string>${v}</string></entry>`
    )
    .join('');
  return `<visualElement><elementName>${name}</elementName><elementAttributes>${entries}</elementAttributes><pos x="${x}" y="${y}"/></visualElement>`;
}

function digWire(x1: number, y1: number, x2: number, y2: number): string {
  return `<wire><p1 x="${x1}" y="${y1}"/><p2 x="${x2}" y="${y2}"/></wire>`;
}

describe('SL-1 Stress Tests & Edge Cases (Round 2)', () => {
  // Station 2: top-0:16, top-1:02, top-2:03, top-3:04, top-4:15, top-5:06, top-6:07(JK), top-7:08(T), top-8:09(D)
  //            bot-0:10, bot-1:11, bot-2:01, bot-3:13(RAM), bot-4:12, bot-5:14, bot-6:05
  const ST2 = DEFAULT_STATION_2_SLOTS;
  // Station 3: top-0:14, top-1:04, top-2:03, top-3:01, top-4:02, top-5:08, top-6:08, top-7:08
  //            bot-0:12, bot-1:06, bot-2:11, bot-3:16, bot-4:15, bot-5:10, bot-6:05, bot-7:13
  const ST3 = DEFAULT_STATION_3_SLOTS;

  /* ---------------------------------------------------------------------- */
  /* 1. No shoot-through in synchronous 2-bit shift register (Module 09)    */
  /* ---------------------------------------------------------------------- */
  describe('1. Synchronous shift register shoot-through protection', () => {
    it('shifts Q1->Q2 across two separate rising edges without shoot-through', () => {
      const controls = createDefaultModule01Controls();
      let rt = createInitialEngineState(ST2);

      // X0 = common clock -> FF1_C, FF2_C; X1 = D1; X2 = shared ~R; FF1_Q -> FF2_D
      const wires: Wire[] = [
        w('clk1', 'bot-2', 'X0', 'top-8', 'FF1_C', 0, 0),
        w('clk2', 'bot-2', 'X0', 'top-8', 'FF2_C', 1, 0),
        w('d1', 'bot-2', 'X1', 'top-8', 'FF1_D'),
        w('q1d2', 'top-8', 'FF1_Q', 'top-8', 'FF2_D'),
        w('r1', 'bot-2', 'X2', 'top-8', 'FF1_R', 0, 0),
        w('r2', 'bot-2', 'X2', 'top-8', 'FF2_R', 1, 0),
      ];

      // Reset both flip-flops (~R = 0 -> 1) while C = 0
      controls.switches.X0 = false;
      controls.switches.X1 = false;
      controls.switches.X2 = false;
      let res = step(ST2, wires, controls, rt);
      rt = res.nextRuntimeState;
      expect(res.snapshot.pinValues[makePinKey('top-8', 'FF1_Q')]).toBe(0);
      expect(res.snapshot.pinValues[makePinKey('top-8', 'FF2_Q')]).toBe(0);

      // Release reset (~R = 1), set D1 = 1
      controls.switches.X2 = true;
      controls.switches.X1 = true;
      res = step(ST2, wires, controls, rt);
      rt = res.nextRuntimeState;
      expect(res.snapshot.pinValues[makePinKey('top-8', 'FF1_Q')]).toBe(0);
      expect(res.snapshot.pinValues[makePinKey('top-8', 'FF2_Q')]).toBe(0);

      // Exactly ONE rising edge on shared clock: Q1 MUST become 1, Q2 MUST stay 0!
      controls.switches.X0 = true;
      res = step(ST2, wires, controls, rt);
      rt = res.nextRuntimeState;
      expect(res.snapshot.pinValues[makePinKey('top-8', 'FF1_Q')]).toBe(1);
      expect(res.snapshot.pinValues[makePinKey('top-8', 'FF2_Q')]).toBe(0);

      // Falling edge must hold (1, 0)
      controls.switches.X0 = false;
      res = step(ST2, wires, controls, rt);
      rt = res.nextRuntimeState;
      expect(res.snapshot.pinValues[makePinKey('top-8', 'FF1_Q')]).toBe(1);
      expect(res.snapshot.pinValues[makePinKey('top-8', 'FF2_Q')]).toBe(0);

      // Second rising edge: Q2 now captures 1
      controls.switches.X0 = true;
      res = step(ST2, wires, controls, rt);
      expect(res.snapshot.pinValues[makePinKey('top-8', 'FF1_Q')]).toBe(1);
      expect(res.snapshot.pinValues[makePinKey('top-8', 'FF2_Q')]).toBe(1);
    });
  });

  /* ---------------------------------------------------------------------- */
  /* 2. Ripple counter down vs up (rising-edge T flip-flops on Station 3)   */
  /* ---------------------------------------------------------------------- */
  describe('2. Ripple counter down vs up (3x T flip-flop, rising edge)', () => {
    function runCounter(useInvertedChain: boolean): number[] {
      const controls = createDefaultModule01Controls();
      let rt = createInitialEngineState(ST3);

      // Station 3: top-3 = 01, top-5 = 08 (FF0), top-6 = 08 (FF1), top-7 = 08 (FF2)
      const qSrc = useInvertedChain ? 'FF1_NQ' : 'FF1_Q';
      const wires: Wire[] = [
        w('clk0', 'top-3', 'X0', 'top-5', 'FF1_C'),
        w('c1', 'top-5', qSrc, 'top-6', 'FF1_C'),
        w('c2', 'top-6', qSrc, 'top-7', 'FF1_C'),
        // T inputs float = 1
        // Reset daisy-chained with X1
        w('r0', 'top-3', 'X1', 'top-5', 'FF1_R', 0, 0),
        w('r1', 'top-5', 'FF1_R', 'top-6', 'FF1_R', 1, 0),
        w('r2', 'top-6', 'FF1_R', 'top-7', 'FF1_R', 1, 0),
      ];

      // Reset to 0 while clock = 0
      controls.switches.X0 = false;
      controls.switches.X1 = false;
      let res = step(ST3, wires, controls, rt);
      rt = res.nextRuntimeState;

      // Release reset
      controls.switches.X1 = true;
      res = step(ST3, wires, controls, rt);
      rt = res.nextRuntimeState;

      const readVal = (snap: typeof res.snapshot) => {
        const b0 = snap.pinValues[makePinKey('top-5', 'FF1_Q')] === 1 ? 1 : 0;
        const b1 = snap.pinValues[makePinKey('top-6', 'FF1_Q')] === 1 ? 1 : 0;
        const b2 = snap.pinValues[makePinKey('top-7', 'FF1_Q')] === 1 ? 1 : 0;
        return b0 | (b1 << 1) | (b2 << 2);
      };

      const seq: number[] = [readVal(res.snapshot)];
      for (let t = 0; t < 8; t++) {
        res = clockPulse(ST3, wires, controls, rt, 'X0');
        rt = res.nextRuntimeState;
        seq.push(readVal(res.snapshot));
      }
      return seq;
    }

    it('Variant A (down counter: Q0->C1, Q1->C2): 0->7->6->5->4->3->2->1->0', () => {
      expect(runCounter(false)).toEqual([0, 7, 6, 5, 4, 3, 2, 1, 0]);
    });

    it('Variant B (up counter: ~Q0->C1, ~Q1->C2): 0->1->2->3->4->5->6->7->0', () => {
      expect(runCounter(true)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 0]);
    });
  });

  /* ---------------------------------------------------------------------- */
  /* 3. Flip-flop edge cases (07, 08, 09)                                   */
  /* ---------------------------------------------------------------------- */
  describe('3. Flip-flop edge cases (07 JK, 08 T, 09 D)', () => {
    it('enforces ~S/~R priority over rising clock edges on 07, 08, 09', () => {
      const targets: { slotId: string; dataPin?: string; label: string }[] = [
        { slotId: 'top-6', dataPin: 'J', label: '07 JK' },
        { slotId: 'top-7', dataPin: 'T', label: '08 T' },
        { slotId: 'top-8', dataPin: 'D', label: '09 D' },
      ];

      for (const { slotId, dataPin, label } of targets) {
        const controls = createDefaultModule01Controls();
        let rt = createInitialEngineState(ST2);
        const wires: Wire[] = [
          w('s', 'bot-2', 'X0', slotId, 'FF1_S'),
          w('r', 'bot-2', 'X1', slotId, 'FF1_R'),
          w('c', 'bot-2', 'X2', slotId, 'FF1_C'),
        ];
        if (dataPin === 'J') {
          wires.push(w('j', 'bot-2', 'X3', slotId, 'FF1_J'));
          wires.push(w('k', 'bot-2', 'X4', slotId, 'FF1_K'));
          controls.switches.X3 = false; // J=0
          controls.switches.X4 = true; // K=1 (would reset on clock)
        } else if (dataPin === 'D') {
          wires.push(w('d', 'bot-2', 'X3', slotId, 'FF1_D'));
          controls.switches.X3 = false; // D=0 (would reset on clock)
        } else if (dataPin === 'T') {
          wires.push(w('t', 'bot-2', 'X3', slotId, 'FF1_T'));
          controls.switches.X3 = true; // T=1 (would toggle on clock)
        }

        // Hold ~S=0, ~R=1 -> Q=1, clock rising edge must NOT override ~S
        controls.switches.X0 = false;
        controls.switches.X1 = true;
        let res = clockPulse(ST2, wires, controls, rt, 'X2');
        rt = res.nextRuntimeState;
        expect(res.snapshot.pinValues[makePinKey(slotId, 'FF1_Q')], `${label} ~S overrides clk`).toBe(1);
        expect(res.snapshot.pinValues[makePinKey(slotId, 'FF1_NQ')], `${label} ~S ~Q`).toBe(0);

        // Hold ~R=0, ~S=1 with data wanting 1 -> Q MUST stay 0
        if (dataPin === 'J') {
          controls.switches.X3 = true;
          controls.switches.X4 = false;
        } else if (dataPin === 'D') {
          controls.switches.X3 = true;
        }
        controls.switches.X0 = true;
        controls.switches.X1 = false;
        res = clockPulse(ST2, wires, controls, rt, 'X2');
        expect(res.snapshot.pinValues[makePinKey(slotId, 'FF1_Q')], `${label} ~R overrides clk`).toBe(0);
        expect(res.snapshot.pinValues[makePinKey(slotId, 'FF1_NQ')], `${label} ~R ~Q`).toBe(1);
      }
    });

    it('recovers cleanly from forbidden state (~S=0, ~R=0) -> (~S=1, ~R=1) on 07, 08, 09', () => {
      for (const slotId of ['top-6', 'top-7', 'top-8']) {
        const controls = createDefaultModule01Controls();
        let rt = createInitialEngineState(ST2);
        const wires: Wire[] = [
          w('s', 'bot-2', 'X0', slotId, 'FF1_S'),
          w('r', 'bot-2', 'X1', slotId, 'FF1_R'),
          w('c', 'bot-2', 'X2', slotId, 'FF1_C'),
        ];

        // Enter forbidden state (~S=0, ~R=0)
        controls.switches.X0 = false;
        controls.switches.X1 = false;
        controls.switches.X2 = false;
        let res = step(ST2, wires, controls, rt);
        rt = res.nextRuntimeState;
        expect(res.snapshot.pinValues[makePinKey(slotId, 'FF1_Q')]).toBe(1);
        expect(res.snapshot.pinValues[makePinKey(slotId, 'FF1_NQ')]).toBe(1);

        // Return to inactive (~S=1, ~R=1) without clock edge: must NOT stay stuck at (1, 1)
        controls.switches.X0 = true;
        controls.switches.X1 = true;
        res = step(ST2, wires, controls, rt);
        const q = res.snapshot.pinValues[makePinKey(slotId, 'FF1_Q')];
        const nq = res.snapshot.pinValues[makePinKey(slotId, 'FF1_NQ')];
        expect(q === 0 || q === 1).toBe(true);
        expect(nq === 0 || nq === 1).toBe(true);
        expect(q).not.toBe(nq);
      }
    });

    it('never triggers on falling edge or steady high clock level (T=1)', () => {
      const controls = createDefaultModule01Controls();
      let rt = createInitialEngineState(ST2);
      const wires: Wire[] = [w('clk', 'bot-2', 'X0', 'top-7', 'FF1_C')]; // T floats = 1

      // Bring C high once
      let res = clockPulse(ST2, wires, controls, rt, 'X0');
      rt = res.nextRuntimeState;
      const qAfterRising = res.snapshot.pinValues[makePinKey('top-7', 'FF1_Q')];
      expect(qAfterRising).toBe(1);

      // Repeated steady C=1 steps must NOT toggle Q
      for (let i = 0; i < 5; i++) {
        res = step(ST2, wires, controls, rt);
        rt = res.nextRuntimeState;
        expect(res.snapshot.pinValues[makePinKey('top-7', 'FF1_Q')]).toBe(qAfterRising);
      }

      // Falling edge 1 -> 0 must NOT toggle Q
      controls.switches.X0 = false;
      res = step(ST2, wires, controls, rt);
      expect(res.snapshot.pinValues[makePinKey('top-7', 'FF1_Q')]).toBe(qAfterRising);
    });
  });

  /* ---------------------------------------------------------------------- */
  /* 4. Unstable loops, daisy chains & short-circuit detection              */
  /* ---------------------------------------------------------------------- */
  describe('4. Ring oscillators, daisy chains, and short detection', () => {
    it('terminates deterministically on a 1-gate NAND self-feedback loop', () => {
      const controls = createDefaultModule01Controls();
      const rt = createInitialEngineState(ST2);
      const wires: Wire[] = [w('loop1', 'top-1', 'G1_Y', 'top-1', 'G1_A')];

      const res = step(ST2, wires, controls, rt);
      expect(res.snapshot.hitIterationLimit).toBe(true);
      expect(res.snapshot.iterations).toBeLessThanOrEqual(64);
      expect(res.snapshot.hasShort).toBe(false);
    });

    it('terminates deterministically on a 3-gate NAND ring oscillator', () => {
      const controls = createDefaultModule01Controls();
      const rt = createInitialEngineState(ST2);
      const wires: Wire[] = [
        w('o1', 'top-1', 'G1_Y', 'top-1', 'G2_A'),
        w('o2', 'top-1', 'G2_Y', 'top-1', 'G3_A'),
        w('o3', 'top-1', 'G3_Y', 'top-1', 'G1_A'),
      ];

      const res = step(ST2, wires, controls, rt);
      expect(res.snapshot.hitIterationLimit).toBe(true);
      expect(res.snapshot.iterations).toBeLessThanOrEqual(64);
      expect(res.snapshot.hasShort).toBe(false);
    });

    it('propagates 0 log through 4 daisy-chained twin-jack pairs and flags short when shorted to 1" log at far end', () => {
      const controls = createDefaultModule01Controls();
      const rt = createInitialEngineState(ST2);
      // 0 log (bot-2) -> 02:G1_A[0..1] -> 03:G1_A[0..1] -> 04:G1_I0[0..1] -> 06:G1_A[0..1] -> 16:IND_A
      const chain: Wire[] = [
        w('ch1', 'bot-2', 'GND', 'top-1', 'G1_A', 0, 0),
        w('ch2', 'top-1', 'G1_A', 'top-2', 'G1_A', 1, 0),
        w('ch3', 'top-2', 'G1_A', 'top-3', 'G1_I0', 1, 0),
        w('ch4', 'top-3', 'G1_I0', 'top-5', 'G1_A', 1, 0),
        w('ch5', 'top-5', 'G1_A', 'top-0', 'IND_A', 1, 0),
      ];

      const okRes = step(ST2, chain, controls, rt);
      expect(okRes.snapshot.hasShort).toBe(false);
      expect(okRes.snapshot.pinValues[makePinKey('top-0', 'IND_A')]).toBe(0);

      // Short far end (06:G1_A jack #1) to 1" log on 16:VCC
      const shortedChain: Wire[] = [
        ...chain,
        w('boom', 'top-5', 'G1_A', 'top-0', 'VCC', 1, 0),
      ];
      const badRes = step(ST2, shortedChain, controls, rt);
      expect(badRes.snapshot.hasShort).toBe(true);
      expect(badRes.snapshot.pinValues[makePinKey('top-0', 'IND_A')]).toBe('SHORT');
      for (const wire of shortedChain) {
        expect(badRes.snapshot.shortedWireIds.has(wire.id), `wire ${wire.id}`).toBe(true);
      }
    });

    it('reports short detection behavior for opposing vs identical output states', () => {
      const controls = createDefaultModule01Controls();
      const rt = createInitialEngineState(ST2);

      // Opposing outputs: X0 (=0) shorted to ~X0 (=1) -> SHORT
      const opp = step(ST2, [w('opp', 'bot-2', 'X0', 'bot-2', 'NX0')], controls, rt);
      expect(opp.snapshot.hasShort).toBe(true);

      // Identical outputs driving 0: X0 (=0) shorted to GND (=0) -> current simulator treats as NO short
      const same0 = step(ST2, [w('s0', 'bot-2', 'X0', 'bot-2', 'GND')], controls, rt);
      expect(same0.snapshot.hasShort).toBe(false);

      // Identical outputs driving 1: ~X0 (=1) shorted to VCC (=1) -> current simulator treats as NO short
      const same1 = step(ST2, [w('s1', 'bot-2', 'NX0', 'top-0', 'VCC')], controls, rt);
      expect(same1.snapshot.hasShort).toBe(false);
    });
  });

  /* ---------------------------------------------------------------------- */
  /* 5. RAM 13 (7489) as 8x4 PROM truth table                               */
  /* ---------------------------------------------------------------------- */
  describe('5. RAM 7489 (Module 13) PROM 8x4 truth table mode', () => {
    it('writes 8 distinct words at addresses 0..7 and reads back exact inverted words without overwrite', () => {
      const controls = createDefaultModule01Controls();
      let rt = createInitialEngineState(ST2);

      const words: [Bit, Bit, Bit, Bit][] = [
        [0, 0, 0, 0],
        [1, 0, 1, 0],
        [0, 1, 0, 1],
        [1, 1, 0, 0],
        [0, 0, 1, 1],
        [1, 1, 1, 0],
        [0, 1, 1, 1],
        [1, 0, 0, 1],
      ];

      // bot-3 is Module 13 (RAM 7489); A3 floats=1 unless grounded! Ground A3 via X3=0
      const wires: Wire[] = [
        w('a0', 'bot-2', 'X0', 'bot-3', 'A0'),
        w('a1', 'bot-2', 'X1', 'bot-3', 'A1'),
        w('a2', 'bot-2', 'X2', 'bot-3', 'A2'),
        w('a3', 'bot-2', 'X3', 'bot-3', 'A3'),
        w('d1', 'bot-2', 'X4', 'bot-3', 'D1'),
        w('d2', 'bot-2', 'X5', 'bot-3', 'D2'),
        w('d3', 'bot-2', 'X6', 'bot-3', 'D3'),
        w('d4', 'bot-2', 'X7', 'bot-3', 'D4'),
        w('me', 'bot-2', 'X8', 'bot-3', 'NME'),
        w('we', 'bot-2', 'X9', 'bot-3', 'NWE'),
      ];

      controls.switches.X3 = false; // A3 = 0
      controls.switches.X8 = false; // ~ME = 0 (selected)

      // Write phase
      for (let addr = 0; addr < 8; addr++) {
        controls.switches.X0 = Boolean(addr & 1);
        controls.switches.X1 = Boolean(addr & 2);
        controls.switches.X2 = Boolean(addr & 4);
        controls.switches.X4 = words[addr][0] === 1;
        controls.switches.X5 = words[addr][1] === 1;
        controls.switches.X6 = words[addr][2] === 1;
        controls.switches.X7 = words[addr][3] === 1;
        controls.switches.X9 = false; // ~WE = 0 write
        let res = step(ST2, wires, controls, rt);
        rt = res.nextRuntimeState;
        controls.switches.X9 = true; // ~WE = 1 commit/hold
        res = step(ST2, wires, controls, rt);
        rt = res.nextRuntimeState;
      }

      // Scramble data inputs to verify readback comes strictly from RAM cells
      controls.switches.X4 = false;
      controls.switches.X5 = false;
      controls.switches.X6 = false;
      controls.switches.X7 = false;
      controls.switches.X9 = true; // read mode

      for (let addr = 0; addr < 8; addr++) {
        controls.switches.X0 = Boolean(addr & 1);
        controls.switches.X1 = Boolean(addr & 2);
        controls.switches.X2 = Boolean(addr & 4);
        const res = step(ST2, wires, controls, rt);
        rt = res.nextRuntimeState;
        for (let b = 0; b < 4; b++) {
          expect(
            res.snapshot.pinValues[makePinKey('bot-3', `NQ${b + 1}`)],
            `addr=${addr} ~Q${b + 1}`
          ).toBe((1 - words[addr][b]) as Bit);
        }
      }
    });
  });

  /* ---------------------------------------------------------------------- */
  /* 6. UI / App integration (slot swap, JSON round-trip, .dig, Undo)       */
  /* ---------------------------------------------------------------------- */
  describe('6. UI / App state integrity (slot swap, JSON round-trip, .dig)', () => {
    it('drops orphan wires when swapping a module in a slot and computes layout/sim cleanly', () => {
      const wires: Wire[] = [
        w('to-02', 'bot-2', 'X0', 'top-1', 'G1_A'),
        w('to-02-g5d', 'bot-2', 'X1', 'top-1', 'G5_D'),
        w('keep', 'bot-2', 'X2', 'top-0', 'IND_A'),
      ];
      // Swap top-1 from '02' to '09' (D flip-flop)
      const nextSlots = ST2.map((s) =>
        s.slotId === 'top-1' ? { ...s, moduleCode: '09' as const } : s
      );
      const valid = wires.filter(
        (wire) => isValidJackId(nextSlots, wire.fromJackId) && isValidJackId(nextSlots, wire.toJackId)
      );
      expect(valid.map((wire) => wire.id)).toEqual(['keep']);

      const layout = computeBoardLayout(nextSlots);
      expect(layout.slotRects).toHaveLength(16);
      const netlist = buildNetlist(nextSlots, valid);
      expect(netlist.nets.length).toBeGreaterThan(0);
      const res = step(nextSlots, valid, createDefaultModule01Controls(), createInitialEngineState(nextSlots));
      expect(res.snapshot.hasShort).toBe(false);
    });

    it('round-trips JSON export/import with 100% fidelity (slots, wires, X0-X9, clock, Module 15/16 auxControls, FF & RAM state)', () => {
      const controls = createDefaultModule01Controls();
      controls.switches.X0 = true;
      controls.switches.X5 = true;
      controls.clockRunning = true;
      controls.clockLevel = 1;

      const rt0 = createInitialEngineState(ST2);
      // Latch FF1 on Module 09 (top-8) to Q=1 and store [1,0,1,1] at addr 2 in RAM 13 (bot-3)
      const wires: Wire[] = [
        w('j-d', 'bot-2', 'X0', 'top-8', 'FF1_D'),
        w('j-c', 'bot-2', 'X5', 'top-8', 'FF1_C'),
        w('j-a1', 'bot-2', 'VCC', 'bot-3', 'A1'), // invalid on bot-2, filtered out!
        w('j-ind', 'bot-2', 'X0', 'top-0', 'IND_A'),
      ];
      rt0.flipFlops['top-8:FF1'] = { q: 1, nq: 0, prevClock: 1 };
      rt0.ramMemory['bot-3'][2] = [1, 0, 1, 1];

      const auxControls = {
        module15: { 'top-4': { segAlwaysOn: false, matAlwaysOn: true } },
        module16: { 'top-0': { ghPulseMode: true } },
      };

      const exportedJson = JSON.stringify(
        serializeBoardState({
          slots: ST2,
          wires,
          controls,
          activeWireColor: 'green',
          wireOpacity: 0.55,
          auxControls,
          runtimeState: rt0,
          includeMetadata: true,
        })
      );

      // Simulate full reset + re-import
      const parsed = parseBoardState(JSON.parse(exportedJson));
      expect(parsed).not.toBeNull();
      expect(parsed!.slots).toEqual(ST2);
      expect(parsed!.wires.map((x) => x.id)).toEqual(['j-d', 'j-c', 'j-ind']); // orphan dropped
      expect(parsed!.controls.switches.X0).toBe(true);
      expect(parsed!.controls.switches.X5).toBe(true);
      expect(parsed!.controls.clockRunning).toBe(true);
      expect(parsed!.controls.clockLevel).toBe(1);
      expect(parsed!.activeWireColor).toBe('green');
      expect(parsed!.wireOpacity).toBeCloseTo(0.55);
      expect(parsed!.auxControls).toEqual(auxControls);
      expect(parsed!.runtimeState.flipFlops['top-8:FF1']).toEqual({ q: 1, nq: 0, prevClock: 1 });
      expect(parsed!.runtimeState.ramMemory['bot-3'][2]).toEqual([1, 0, 1, 1]);

      // Stepping simulation continues directly from restored FF & RAM states
      const stepped = step(parsed!.slots, parsed!.wires, parsed!.controls, parsed!.runtimeState);
      expect(stepped.snapshot.pinValues[makePinKey('top-8', 'FF1_Q')]).toBe(1);

      // Reject duplicate slotIds
      const dup = { ...JSON.parse(exportedJson), slots: [ST2[0], { ...ST2[1], slotId: ST2[0].slotId }] };
      expect(parseBoardState(dup)).toBeNull();

      // Legacy v3 payload without auxControls / runtimeState still loads cleanly
      const legacy = parseBoardState({
        version: 3,
        slots: ST3,
        wires: [],
        switches: { X2: true },
        clockRunning: false,
      });
      expect(legacy).not.toBeNull();
      expect(legacy!.controls.switches.X2).toBe(true);
      expect(legacy!.auxControls).toEqual({ module15: {}, module16: {} });
    });

    it('handles .dig import for simple, sequential (auto-layout), and overloaded circuits safely', () => {
      // 1) Simple 2-gate circuit (NAND + NOT)
      const simpleXml = wrapDig(
        [
          digEl('In', 0, 0, { Label: 'A' }),
          digEl('In', 0, 40, { Label: 'B' }),
          digEl('NAnd', 100, 0, { Inputs: 2 }),
          digEl('Not', 200, 20),
          digEl('Out', 280, 20, { Label: 'Y' }),
        ].join(''),
        [
          digWire(0, 0, 100, 0),
          digWire(0, 40, 100, 40),
          digWire(180, 20, 200, 20),
          digWire(240, 20, 280, 20),
        ].join('')
      );
      const simplePlan = mapDigCircuitToSL1(parseDigCircuit(simpleXml, { fileName: 'simple.dig' }), {
        currentSlots: ST3,
        autoLayout: true,
      });
      expect(simplePlan.hasShortAfterMapping).toBe(false);
      expect(simplePlan.wires.every((wire) => isValidJackId(simplePlan.nextSlots, wire.fromJackId) && isValidJackId(simplePlan.nextSlots, wire.toJackId))).toBe(true);

      // 2) Sequential circuit with D_FF + JK_FF imported onto Station 3 (which has NO 07 or 09!)
      const seqXml = wrapDig(
        [
          digEl('In', 0, 0, { Label: 'D' }),
          digEl('Clock', 0, 40, { Label: 'CLK' }),
          digEl('D_FF', 100, 0, { Label: 'U1' }),
          digEl('JK_FF', 220, 0, { Label: 'U2' }),
          digEl('Out', 340, 0, { Label: 'Q' }),
        ].join(''),
        [
          digWire(0, 0, 100, 0),
          digWire(0, 40, 100, 20),
          digWire(160, 0, 220, 0),
          digWire(280, 0, 340, 0),
        ].join('')
      );
      const seqPlan = mapDigCircuitToSL1(parseDigCircuit(seqXml, { fileName: 'seq.dig' }), {
        currentSlots: ST3,
        autoLayout: true,
      });
      expect(seqPlan.slotChanges.length).toBeGreaterThan(0);
      expect(seqPlan.availableModules['09']).toBeGreaterThanOrEqual(1);
      expect(seqPlan.availableModules['07']).toBeGreaterThanOrEqual(1);
      expect(seqPlan.hasShortAfterMapping).toBe(false);
      expect(seqPlan.wires.every((wire) => isValidJackId(seqPlan.nextSlots, wire.fromJackId) && isValidJackId(seqPlan.nextSlots, wire.toJackId))).toBe(true);

      // 3) Overloaded circuit exceeding board capacity (40x JK_FF -> needs 20x module 07)
      const overloadEls = Array.from({ length: 40 }, (_, i) => digEl('JK_FF', i * 80, 0)).join('');
      const overloadPlan = mapDigCircuitToSL1(
        parseDigCircuit(wrapDig(overloadEls), { fileName: 'overload.dig' }),
        { currentSlots: ST3, autoLayout: true }
      );
      expect(overloadPlan.missingItems.some((m) => m.code === 'MODULE_LIMIT')).toBe(true);
      expect(overloadPlan.manualConnections.length).toBeGreaterThan(0);
      expect(overloadPlan.availableModules['01']).toBe(1);
    });

    it('confirms Module 16 G/H switch (ghPulseMode) is UI-only and does not alter simulation outputs', () => {
      const controls = createDefaultModule01Controls();
      const res = step(ST2, [], controls, createInitialEngineState(ST2));
      const render16 = (ghPulseMode: boolean) =>
        renderToString(
          createElement(Module16Panel, {
            switches: { ghPulseMode },
            ctx: {
              slotId: 'top-0',
              snapshot: res.snapshot,
              activeWireStartJackId: null,
              highlightedNetId: null,
              hoveredJackId: null,
              onJackClick: () => {},
              onJackHover: () => {},
            },
          })
        );
      const offHtml = render16(false);
      const onHtml = render16(true);
      expect(offHtml).toContain('aria-checked="false"');
      expect(onHtml).toContain('aria-checked="true"');
      // Visually toggles switch/dot fill (#d4d4d8 -> #dc2626), while stepSimulation signature takes no auxControls
      expect(offHtml).not.toEqual(onHtml);
      expect(stepSimulation.length).toBe(4);
    });

    it('checks whether Module 06 XNOR/XOR .dig import maps XNOR natively without extra NOT inverter', () => {
      const xml = wrapDig(
        [
          digEl('In', 0, 0, { Label: 'A' }),
          digEl('In', 0, 40, { Label: 'B' }),
          digEl('XNOr', 100, 0, { Inputs: 2, Label: 'U1' }),
          digEl('XOr', 100, 100, { Inputs: 2, Label: 'U2' }),
          digEl('Out', 220, 20, { Label: 'Y_XNOR' }),
          digEl('Out', 220, 120, { Label: 'Y_XOR' }),
        ].join(''),
        [
          digWire(0, 0, 100, 0),
          digWire(0, 0, 100, 100),
          digWire(0, 40, 100, 40),
          digWire(0, 40, 100, 140),
          digWire(180, 20, 220, 20),
          digWire(160, 120, 220, 120),
        ].join('')
      );
      const plan = mapDigCircuitToSL1(parseDigCircuit(xml, { fileName: 'xnor_xor.dig' }), {
        currentSlots: ST3,
        autoLayout: true,
      });
      expect(plan.hasShortAfterMapping).toBe(false);
      const xnorItem = plan.mappedItems.find((i) => i.label === 'U1')!;
      const xorItem = plan.mappedItems.find((i) => i.label === 'U2')!;
      expect(xnorItem.targetSummary).not.toContain('NOT');
      expect(xorItem.targetSummary).not.toContain('NOT');
    });
  });
});
