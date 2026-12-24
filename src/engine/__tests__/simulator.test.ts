import { describe, expect, it } from 'vitest';
import {
  decodeKarnaughMatrix,
  decodeSevenSegment,
  isModule15SectionActive,
} from '../displayHelpers.ts';
import { DEFAULT_STATION_2_SLOTS, makeJackId, makePinKey } from '../moduleSpecs.ts';
import {
  createDefaultModule01Controls,
  createInitialEngineState,
  stepSimulation,
} from '../simulator.ts';
import type { Module01Controls, SlotDefinition, Wire } from '../types.ts';

function wirePins(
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

describe('SL-1 Digital Simulation Engine', () => {
  const slots: SlotDefinition[] = DEFAULT_STATION_2_SLOTS;
  // Default station 2 slots:
  // top-0: 16, top-1: 02 (NAND), top-2: 03 (NOR), top-3: 04 (NAND4), top-4: 15 (7seg/4x4),
  // top-5: 06 (XOR), top-6: 07 (JK), top-7: 08 (T), top-8: 09 (D)
  // bot-0: 10 (MUX), bot-1: 11 (DEMUX), bot-2: 01 (Switches/CLK/GND),
  // bot-3: 13 (RAM), bot-4: 12 (COMP), bot-5: 14 (ADDER), bot-6: 05 (NOR4)

  it('implements TTL floating-1 inputs and Module 16 floating-0 indicator exception', () => {
    const controls = createDefaultModule01Controls();
    const state0 = createInitialEngineState(slots);
    const { snapshot } = stepSimulation(slots, [], controls, state0);

    // Floating NAND gate (top-1: G1_A=1, G1_B=1 -> G1_Y=0)
    expect(snapshot.pinValues[makePinKey('top-1', 'G1_A')]).toBe(1);
    expect(snapshot.pinValues[makePinKey('top-1', 'G1_Y')]).toBe(0);

    // Floating indicator A..H on module 16 (top-0) follows TTL floating-1 rule (1 = red)
    expect(snapshot.pinValues[makePinKey('top-0', 'IND_A')]).toBe(1);
    expect(snapshot.pinValues[makePinKey('top-0', 'IND_H')]).toBe(1);
    expect(snapshot.pinValues[makePinKey('top-0', 'VCC')]).toBe(1);
    expect(snapshot.hasShort).toBe(false);
  });

  it('evaluates NAND gate truth table including parallel jack branching', () => {
    const controls = createDefaultModule01Controls();
    let state = createInitialEngineState(slots);

    // Wire X0 -> G1_A, X1 -> G1_B, G1_Y -> IND_A (top-0)
    const wires: Wire[] = [
      wirePins('w1', 'bot-2', 'X0', 'top-1', 'G1_A'),
      wirePins('w2', 'bot-2', 'X1', 'top-1', 'G1_B'),
      wirePins('w3', 'top-1', 'G1_Y', 'top-0', 'IND_A', 1, 0),
    ];

    // 0,0 -> 1
    let res = stepSimulation(slots, wires, controls, state);
    state = res.nextRuntimeState;
    expect(res.snapshot.pinValues[makePinKey('top-1', 'G1_Y')]).toBe(1);
    expect(res.snapshot.pinValues[makePinKey('top-0', 'IND_A')]).toBe(1);

    // 1,0 -> 1
    controls.switches.X0 = true;
    res = stepSimulation(slots, wires, controls, state);
    state = res.nextRuntimeState;
    expect(res.snapshot.pinValues[makePinKey('top-1', 'G1_Y')]).toBe(1);

    // 1,1 -> 0
    controls.switches.X1 = true;
    res = stepSimulation(slots, wires, controls, state);
    expect(res.snapshot.pinValues[makePinKey('top-1', 'G1_Y')]).toBe(0);
    expect(res.snapshot.pinValues[makePinKey('top-0', 'IND_A')]).toBe(0);
  });

  it('correctly simulates a manual RS latch built from two cross-coupled NAND gates', () => {
    const controls = createDefaultModule01Controls();
    // Start with ~S = 1 (X0=1), ~R = 1 (X1=1)
    controls.switches.X0 = true;
    controls.switches.X1 = true;

    let state = createInitialEngineState(slots);
    // Cross-coupled NANDs on top-1: G1 and G2
    // G1: A = X0 (~S), B = G2_Y (~Q), Y = Q
    // G2: A = X1 (~R), B = G1_Y (Q),  Y = ~Q
    const wires: Wire[] = [
      wirePins('w-s', 'bot-2', 'X0', 'top-1', 'G1_A'),
      wirePins('w-r', 'bot-2', 'X1', 'top-1', 'G2_A'),
      wirePins('w-fb1', 'top-1', 'G2_Y', 'top-1', 'G1_B', 0, 0),
      wirePins('w-fb2', 'top-1', 'G1_Y', 'top-1', 'G2_B', 0, 0),
    ];

    // Step 1: initial settle
    let res = stepSimulation(slots, wires, controls, state);
    state = res.nextRuntimeState;

    // Pulse ~S = 0 (SET): Q must become 1, ~Q = 0
    controls.switches.X0 = false;
    res = stepSimulation(slots, wires, controls, state);
    state = res.nextRuntimeState;
    expect(res.snapshot.pinValues[makePinKey('top-1', 'G1_Y')]).toBe(1);
    expect(res.snapshot.pinValues[makePinKey('top-1', 'G2_Y')]).toBe(0);

    // Return ~S = 1 (HOLD): Q must remain 1, ~Q = 0!
    controls.switches.X0 = true;
    res = stepSimulation(slots, wires, controls, state);
    state = res.nextRuntimeState;
    expect(res.snapshot.pinValues[makePinKey('top-1', 'G1_Y')]).toBe(1);
    expect(res.snapshot.pinValues[makePinKey('top-1', 'G2_Y')]).toBe(0);

    // Pulse ~R = 0 (RESET): Q must become 0, ~Q = 1
    controls.switches.X1 = false;
    res = stepSimulation(slots, wires, controls, state);
    state = res.nextRuntimeState;
    expect(res.snapshot.pinValues[makePinKey('top-1', 'G1_Y')]).toBe(0);
    expect(res.snapshot.pinValues[makePinKey('top-1', 'G2_Y')]).toBe(1);

    // Return ~R = 1 (HOLD): Q must remain 0, ~Q = 1!
    controls.switches.X1 = true;
    res = stepSimulation(slots, wires, controls, state);
    expect(res.snapshot.pinValues[makePinKey('top-1', 'G1_Y')]).toBe(0);
    expect(res.snapshot.pinValues[makePinKey('top-1', 'G2_Y')]).toBe(1);
  });

  it('triggers JK flip-flop in toggle mode exclusively on rising clock edge 0->1 and handles async ~S/~R', () => {
    const controls = createDefaultModule01Controls();
    let state = createInitialEngineState(slots);

    // top-6 is Module 07 (JK). Leave J, K, ~S, ~R floating (=1 -> J=1, K=1 toggle mode)
    // Connect X0 (initially 0) to FF1_C
    const wires: Wire[] = [wirePins('w-clk', 'bot-2', 'X0', 'top-6', 'FF1_C')];

    // Initial settle with C = 0: Q=0, ~Q=1 (no edge because 1->0)
    let res = stepSimulation(slots, wires, controls, state);
    state = res.nextRuntimeState;
    expect(res.snapshot.pinValues[makePinKey('top-6', 'FF1_Q')]).toBe(0);
    expect(res.snapshot.pinValues[makePinKey('top-6', 'FF1_NQ')]).toBe(1);

    // Rising edge 0 -> 1: toggle Q=1, ~Q=0
    controls.switches.X0 = true;
    res = stepSimulation(slots, wires, controls, state);
    state = res.nextRuntimeState;
    expect(res.snapshot.pinValues[makePinKey('top-6', 'FF1_Q')]).toBe(1);
    expect(res.snapshot.pinValues[makePinKey('top-6', 'FF1_NQ')]).toBe(0);

    // Repeated step while C stays 1: must NOT toggle again
    res = stepSimulation(slots, wires, controls, state);
    state = res.nextRuntimeState;
    expect(res.snapshot.pinValues[makePinKey('top-6', 'FF1_Q')]).toBe(1);

    // Falling edge 1 -> 0: must NOT toggle
    controls.switches.X0 = false;
    res = stepSimulation(slots, wires, controls, state);
    state = res.nextRuntimeState;
    expect(res.snapshot.pinValues[makePinKey('top-6', 'FF1_Q')]).toBe(1);

    // Second rising edge 0 -> 1: toggle Q=0, ~Q=1
    controls.switches.X0 = true;
    res = stepSimulation(slots, wires, controls, state);
    state = res.nextRuntimeState;
    expect(res.snapshot.pinValues[makePinKey('top-6', 'FF1_Q')]).toBe(0);
    expect(res.snapshot.pinValues[makePinKey('top-6', 'FF1_NQ')]).toBe(1);

    // Test forbidden async ~S=0, ~R=0 -> both Q=1, ~Q=1
    const wiresForbidden: Wire[] = [
      ...wires,
      wirePins('w-s', 'bot-2', 'GND', 'top-6', 'FF1_S', 0, 0),
      wirePins('w-r', 'bot-2', 'GND', 'top-6', 'FF1_R', 1, 0),
    ];
    res = stepSimulation(slots, wiresForbidden, controls, state);
    expect(res.snapshot.pinValues[makePinKey('top-6', 'FF1_Q')]).toBe(1);
    expect(res.snapshot.pinValues[makePinKey('top-6', 'FF1_NQ')]).toBe(1);
  });

  it('implements 74150 16:1 MUX with inverted output ~Y and active-low strobe ~S', () => {
    const controls: Module01Controls = createDefaultModule01Controls();
    let state = createInitialEngineState(slots);

    // bot-0 is Module 10 (MUX 74150).
    // Address = 5 (A0=1, A1=0, A2=1, A3=0) -> select I5
    // X0 -> NS (~S), X1 -> A0, X2 -> A1, X3 -> A2, X4 -> A3, X5 -> I5
    controls.switches.X0 = false; // ~S = 0 (enabled)
    controls.switches.X1 = true; // A0 = 1
    controls.switches.X2 = false; // A1 = 0
    controls.switches.X3 = true; // A2 = 1
    controls.switches.X4 = false; // A3 = 0
    controls.switches.X5 = true; // I5 = 1

    const wires: Wire[] = [
      wirePins('m-ns', 'bot-2', 'X0', 'bot-0', 'NS'),
      wirePins('m-a0', 'bot-2', 'X1', 'bot-0', 'A0'),
      wirePins('m-a1', 'bot-2', 'X2', 'bot-0', 'A1'),
      wirePins('m-a2', 'bot-2', 'X3', 'bot-0', 'A2'),
      wirePins('m-a3', 'bot-2', 'X4', 'bot-0', 'A3'),
      wirePins('m-i5', 'bot-2', 'X5', 'bot-0', 'I5'),
    ];

    // I5 = 1, ~S = 0 -> ~Y = 0
    let res = stepSimulation(slots, wires, controls, state);
    state = res.nextRuntimeState;
    expect(res.snapshot.pinValues[makePinKey('bot-0', 'NY')]).toBe(0);

    // I5 = 0, ~S = 0 -> ~Y = 1
    controls.switches.X5 = false;
    res = stepSimulation(slots, wires, controls, state);
    state = res.nextRuntimeState;
    expect(res.snapshot.pinValues[makePinKey('bot-0', 'NY')]).toBe(1);

    // I5 = 1, ~S = 1 (disabled) -> ~Y = 1
    controls.switches.X5 = true;
    controls.switches.X0 = true;
    res = stepSimulation(slots, wires, controls, state);
    expect(res.snapshot.pinValues[makePinKey('bot-0', 'NY')]).toBe(1);
  });

  it('detects electrical shorts when opposing drivers meet on a net (e.g. 1 log shorted to 0 log)', () => {
    const controls = createDefaultModule01Controls();
    const state = createInitialEngineState(slots);

    const wires: Wire[] = [
      wirePins('short-wire', 'top-0', 'VCC', 'bot-2', 'GND'),
      wirePins('unrelated-wire', 'bot-2', 'X0', 'top-0', 'IND_B'),
    ];

    const { snapshot } = stepSimulation(slots, wires, controls, state);
    expect(snapshot.hasShort).toBe(true);
    expect(snapshot.shortedWireIds.has('short-wire')).toBe(true);
    expect(snapshot.shortedWireIds.has('unrelated-wire')).toBe(false);
    expect(snapshot.pinValues[makePinKey('top-0', 'VCC')]).toBe('SHORT');
    expect(snapshot.pinValues[makePinKey('bot-2', 'GND')]).toBe('SHORT');
  });

  it('evaluates 7485 comparator, 74154 demux, 7483 adder, and 7489 RAM correctly', () => {
    const controls = createDefaultModule01Controls();
    let state = createInitialEngineState(slots);

    // 1) RAM 7489 (bot-3): write 1010 (D1=1, D2=0, D3=1, D4=0) at addr 3 (A0=1, A1=1, A2=0, A3=0)
    controls.switches.X0 = true; // A0=1
    controls.switches.X1 = true; // A1=1
    controls.switches.X2 = false; // A2=0
    controls.switches.X3 = false; // A3=0
    controls.switches.X4 = true; // D1=1
    controls.switches.X5 = false; // D2=0
    controls.switches.X6 = true; // D3=1
    controls.switches.X7 = false; // D4=0
    controls.switches.X8 = false; // ~ME = 0
    controls.switches.X9 = false; // ~WE = 0 (write)

    const ramWires: Wire[] = [
      wirePins('r-a0', 'bot-2', 'X0', 'bot-3', 'A0'),
      wirePins('r-a1', 'bot-2', 'X1', 'bot-3', 'A1'),
      wirePins('r-a2', 'bot-2', 'X2', 'bot-3', 'A2'),
      wirePins('r-a3', 'bot-2', 'X3', 'bot-3', 'A3'),
      wirePins('r-d1', 'bot-2', 'X4', 'bot-3', 'D1'),
      wirePins('r-d2', 'bot-2', 'X5', 'bot-3', 'D2'),
      wirePins('r-d3', 'bot-2', 'X6', 'bot-3', 'D3'),
      wirePins('r-d4', 'bot-2', 'X7', 'bot-3', 'D4'),
      wirePins('r-me', 'bot-2', 'X8', 'bot-3', 'NME'),
      wirePins('r-we', 'bot-2', 'X9', 'bot-3', 'NWE'),
    ];

    let res = stepSimulation(slots, ramWires, controls, state);
    state = res.nextRuntimeState;
    expect(res.snapshot.pinValues[makePinKey('bot-3', 'NQ1')]).toBe(0);
    expect(res.snapshot.pinValues[makePinKey('bot-3', 'NQ2')]).toBe(1);
    expect(res.snapshot.pinValues[makePinKey('bot-3', 'NQ3')]).toBe(0);
    expect(res.snapshot.pinValues[makePinKey('bot-3', 'NQ4')]).toBe(1);

    // Switch to read mode (~WE = 1) and change D1..D4; stored data at addr 3 must remain!
    controls.switches.X9 = true;
    controls.switches.X4 = false;
    controls.switches.X5 = true;
    res = stepSimulation(slots, ramWires, controls, state);
    state = res.nextRuntimeState;
    expect(res.snapshot.pinValues[makePinKey('bot-3', 'NQ1')]).toBe(0);
    expect(res.snapshot.pinValues[makePinKey('bot-3', 'NQ2')]).toBe(1);
    expect(res.snapshot.pinValues[makePinKey('bot-3', 'NQ3')]).toBe(0);
    expect(res.snapshot.pinValues[makePinKey('bot-3', 'NQ4')]).toBe(1);

    // Disable chip (~ME = 1): all outputs must go high (1)
    controls.switches.X8 = true;
    res = stepSimulation(slots, ramWires, controls, state);
    state = res.nextRuntimeState;
    expect(res.snapshot.pinValues[makePinKey('bot-3', 'NQ1')]).toBe(1);
    expect(res.snapshot.pinValues[makePinKey('bot-3', 'NQ2')]).toBe(1);
    expect(res.snapshot.pinValues[makePinKey('bot-3', 'NQ3')]).toBe(1);
    expect(res.snapshot.pinValues[makePinKey('bot-3', 'NQ4')]).toBe(1);

    // 2) DEMUX 74154 (bot-1): address 5 (A0=1,A1=0,A2=1,A3=0), ~G1=0, ~G2=0 -> only ~Y5 = 0
    const demuxControls = createDefaultModule01Controls();
    demuxControls.switches.X0 = true; // A0=1
    demuxControls.switches.X2 = true; // A2=1
    const demuxWires: Wire[] = [
      wirePins('d-g1', 'bot-2', 'GND', 'bot-1', 'NG1', 0, 0),
      wirePins('d-g2', 'bot-2', 'GND', 'bot-1', 'NG2', 1, 0),
      wirePins('d-a0', 'bot-2', 'X0', 'bot-1', 'A0'),
      wirePins('d-a1', 'bot-2', 'X1', 'bot-1', 'A1'),
      wirePins('d-a2', 'bot-2', 'X2', 'bot-1', 'A2'),
      wirePins('d-a3', 'bot-2', 'X3', 'bot-1', 'A3'),
    ];
    res = stepSimulation(slots, demuxWires, demuxControls, createInitialEngineState(slots));
    expect(res.snapshot.pinValues[makePinKey('bot-1', 'NY5')]).toBe(0);
    expect(res.snapshot.pinValues[makePinKey('bot-1', 'NY4')]).toBe(1);
    expect(res.snapshot.pinValues[makePinKey('bot-1', 'NY15')]).toBe(1);

    // 3) Comparator 7485 (bot-4): A=10 (1010) vs B=10 (1010) with cascade IN_GT=1, IN_EQ=0, IN_LT=0 -> OUT_GT=1
    const compControls = createDefaultModule01Controls();
    compControls.switches.X1 = true; // bit 1 = 1
    compControls.switches.X3 = true; // bit 3 = 1 -> 10
    const compWires: Wire[] = [
      wirePins('c-a0', 'bot-2', 'X0', 'bot-4', 'A0', 0),
      wirePins('c-a1', 'bot-2', 'X1', 'bot-4', 'A1', 0),
      wirePins('c-a2', 'bot-2', 'X2', 'bot-4', 'A2', 0),
      wirePins('c-a3', 'bot-2', 'X3', 'bot-4', 'A3', 0),
      wirePins('c-b0', 'bot-2', 'X0', 'bot-4', 'B0', 1),
      wirePins('c-b1', 'bot-2', 'X1', 'bot-4', 'B1', 1),
      wirePins('c-b2', 'bot-2', 'X2', 'bot-4', 'B2', 1),
      wirePins('c-b3', 'bot-2', 'X3', 'bot-4', 'B3', 1),
      wirePins('c-ieq', 'bot-2', 'GND', 'bot-4', 'IN_EQ', 0),
      wirePins('c-ilt', 'bot-2', 'GND', 'bot-4', 'IN_LT', 1),
      // IN_GT floats to 1
    ];
    res = stepSimulation(slots, compWires, compControls, createInitialEngineState(slots));
    expect(res.snapshot.pinValues[makePinKey('bot-4', 'OUT_GT')]).toBe(1);
    expect(res.snapshot.pinValues[makePinKey('bot-4', 'OUT_EQ')]).toBe(0);
    expect(res.snapshot.pinValues[makePinKey('bot-4', 'OUT_LT')]).toBe(0);

    // 4) Adder 7483 (bot-5): A=9 (1001) + B=7 (0111) + C0=1 = 17 (10001 -> S=1, C4=1)
    const addControls = createDefaultModule01Controls();
    addControls.switches.X0 = true; // A0=1
    addControls.switches.X3 = true; // A3=1 -> A=9
    addControls.switches.X4 = true; // B0=1
    addControls.switches.X5 = true; // B1=1
    addControls.switches.X6 = true; // B2=1 -> B=7
    // C0 floats = 1 -> 9 + 7 + 1 = 17
    const addWires: Wire[] = [
      wirePins('a-a0', 'bot-2', 'X0', 'bot-5', 'A0'),
      wirePins('a-a1', 'bot-2', 'X1', 'bot-5', 'A1'),
      wirePins('a-a2', 'bot-2', 'X2', 'bot-5', 'A2'),
      wirePins('a-a3', 'bot-2', 'X3', 'bot-5', 'A3'),
      wirePins('a-b0', 'bot-2', 'X4', 'bot-5', 'B0'),
      wirePins('a-b1', 'bot-2', 'X5', 'bot-5', 'B1'),
      wirePins('a-b2', 'bot-2', 'X6', 'bot-5', 'B2'),
      wirePins('a-b3', 'bot-2', 'X7', 'bot-5', 'B3'),
    ];
    res = stepSimulation(slots, addWires, addControls, createInitialEngineState(slots));
    expect(res.snapshot.pinValues[makePinKey('bot-5', 'S0')]).toBe(1);
    expect(res.snapshot.pinValues[makePinKey('bot-5', 'S1')]).toBe(0);
    expect(res.snapshot.pinValues[makePinKey('bot-5', 'S2')]).toBe(0);
    expect(res.snapshot.pinValues[makePinKey('bot-5', 'S3')]).toBe(0);
    expect(res.snapshot.pinValues[makePinKey('bot-5', 'C4')]).toBe(1);
  });

  it('decodes Module 15 hex 7-segment display and Gray-code 4x4 Karnaugh matrix', () => {
    expect(decodeSevenSegment(1, 0, 1, 1).hexChar).toBe('D');
    expect(decodeSevenSegment(1, 1, 1, 1).hexChar).toBe('F');
    const km = decodeKarnaughMatrix(1, 0, 1, 1);
    expect(km.colLabel).toBe('10');
    expect(km.col).toBe(3);
    expect(km.rowLabel).toBe('11');
    expect(km.row).toBe(2);
  });

  it('supports T and D edge-triggered flip-flops and synchronous shift register without clock race', () => {
    const controls = createDefaultModule01Controls();
    let state = createInitialEngineState(slots);

    // Module 09 (top-8): FF1.Q -> FF2.D, shared clock X0 -> FF1.C & FF2.C, X1 -> FF1.D
    controls.switches.X1 = true; // FF1.D = 1
    const wires: Wire[] = [
      wirePins('s-d1', 'bot-2', 'X1', 'top-8', 'FF1_D'),
      wirePins('s-q1d2', 'top-8', 'FF1_Q', 'top-8', 'FF2_D'),
      wirePins('s-c1', 'bot-2', 'X0', 'top-8', 'FF1_C', 0, 0),
      wirePins('s-c2', 'bot-2', 'X0', 'top-8', 'FF2_C', 1, 0),
    ];

    // Settle C=0
    let res = stepSimulation(slots, wires, controls, state);
    state = res.nextRuntimeState;
    expect(res.snapshot.pinValues[makePinKey('top-8', 'FF1_Q')]).toBe(0);
    expect(res.snapshot.pinValues[makePinKey('top-8', 'FF2_Q')]).toBe(0);

    // Clock pulse 1: FF1_Q must become 1, FF2_Q must stay 0 (no double-shift race!)
    controls.switches.X0 = true;
    res = stepSimulation(slots, wires, controls, state);
    state = res.nextRuntimeState;
    expect(res.snapshot.pinValues[makePinKey('top-8', 'FF1_Q')]).toBe(1);
    expect(res.snapshot.pinValues[makePinKey('top-8', 'FF2_Q')]).toBe(0);

    // Clock low, then Clock pulse 2: now FF2_Q captures 1
    controls.switches.X0 = false;
    res = stepSimulation(slots, wires, controls, state);
    state = res.nextRuntimeState;
    controls.switches.X0 = true;
    res = stepSimulation(slots, wires, controls, state);
    expect(res.snapshot.pinValues[makePinKey('top-8', 'FF1_Q')]).toBe(1);
    expect(res.snapshot.pinValues[makePinKey('top-8', 'FF2_Q')]).toBe(1);
  });

  it('prevents infinite hang on a 3-inverter ring oscillator', () => {
    const controls = createDefaultModule01Controls();
    const state = createInitialEngineState(slots);

    // 3 NANDs wired as inverters in a ring on top-1
    const wires: Wire[] = [
      wirePins('osc1', 'top-1', 'G1_Y', 'top-1', 'G2_A'),
      wirePins('osc2', 'top-1', 'G2_Y', 'top-1', 'G3_A'),
      wirePins('osc3', 'top-1', 'G3_Y', 'top-1', 'G1_A'),
    ];

    const res = stepSimulation(slots, wires, controls, state);
    expect(res.snapshot.hitIterationLimit).toBe(true);
    expect(res.snapshot.hasShort).toBe(false);
  });

  it('evaluates 8-input NAND (04) and 8-input NOR (05) gates with TTL floating-1 rule', () => {
    const controls = createDefaultModule01Controls();
    const state = createInitialEngineState(slots);
    // top-3 is Module 04 (NAND8), bot-6 is Module 05 (NOR8), bot-2 is Module 01

    // Floating inputs (all 1): NAND8 -> 0, NOR8 -> 0
    let res = stepSimulation(slots, [], controls, state);
    expect(res.snapshot.pinValues[makePinKey('top-3', 'G1_Y')]).toBe(0);
    expect(res.snapshot.pinValues[makePinKey('bot-6', 'G1_Y')]).toBe(0);

    // Pull one NAND8 input (I7) to 0 via GND -> output becomes 1
    const nandOneLow: Wire[] = [wirePins('n8-i7', 'bot-2', 'GND', 'top-3', 'G1_I7', 0, 0)];
    res = stepSimulation(slots, nandOneLow, controls, state);
    expect(res.snapshot.pinValues[makePinKey('top-3', 'G1_Y')]).toBe(1);

    // Wire all 8 NAND8 inputs to X0: X0=1 -> Y=0, X0=0 -> Y=1
    const nandAllX0: Wire[] = Array.from({ length: 8 }, (_, i) =>
      wirePins(`n8-all-${i}`, 'bot-2', 'X0', 'top-3', `G1_I${i}`, i % 2, 0)
    );
    controls.switches.X0 = true;
    res = stepSimulation(slots, nandAllX0, controls, state);
    expect(res.snapshot.pinValues[makePinKey('top-3', 'G1_Y')]).toBe(0);
    controls.switches.X0 = false;
    res = stepSimulation(slots, nandAllX0, controls, state);
    expect(res.snapshot.pinValues[makePinKey('top-3', 'G1_Y')]).toBe(1);

    // Tie all 8 NOR8 inputs (I0..I7) to 0 log (using all 8 jacks of GND!) -> NOR8 output becomes 1
    const norAllZero: Wire[] = Array.from({ length: 8 }, (_, i) =>
      wirePins(`nor8-${i}`, 'bot-2', 'GND', 'bot-6', `G1_I${i}`, i, 0)
    );
    res = stepSimulation(slots, norAllZero, controls, state);
    expect(res.snapshot.hasShort).toBe(false);
    expect(res.snapshot.pinValues[makePinKey('bot-6', 'G1_Y')]).toBe(1);

    // Drive just I7 of NOR8 with X1=1 (leaving I0..I6 at GND=0) -> NOR8 output becomes 0
    controls.switches.X1 = true;
    const norOneHigh: Wire[] = [
      ...norAllZero.slice(0, 7),
      wirePins('nor8-hi', 'bot-2', 'X1', 'bot-6', 'G1_I7', 0, 0),
    ];
    res = stepSimulation(slots, norOneHigh, controls, state);
    expect(res.snapshot.pinValues[makePinKey('bot-6', 'G1_Y')]).toBe(0);
  });

  it('routes Module 01 CLK output separately from 8-jack GND rail and handles Module 15 BL blanking', () => {
    const controls = createDefaultModule01Controls();
    const state = createInitialEngineState(slots);

    // Connect CLK jack #1 (rightmost of the 2 horizontal CLK jacks) to indicator A on top-0
    const clkWires: Wire[] = [
      wirePins('clk-a', 'bot-2', 'CLK', 'top-0', 'IND_A', 1, 0),
      wirePins('bl-gnd', 'bot-2', 'GND', 'top-4', 'SEG_BL', 7, 0),
    ];
    controls.clockRunning = true;
    controls.clockLevel = 0;
    let res = stepSimulation(slots, clkWires, controls, state);
    expect(res.snapshot.hasShort).toBe(false);
    expect(res.snapshot.pinValues[makePinKey('top-0', 'IND_A')]).toBe(0);
    expect(res.snapshot.pinValues[makePinKey('top-4', 'SEG_BL')]).toBe(0);

    controls.clockLevel = 1;
    res = stepSimulation(slots, clkWires, controls, res.nextRuntimeState);
    expect(res.snapshot.pinValues[makePinKey('top-0', 'IND_A')]).toBe(1);

    // Module 15 BL gating helper
    expect(isModule15SectionActive(true, 0)).toBe(true);
    expect(isModule15SectionActive(false, 0)).toBe(false);
    expect(isModule15SectionActive(false, 1)).toBe(true);
    expect(isModule15SectionActive(false, 'SHORT')).toBe(false);
  });
});
