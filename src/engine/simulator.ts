import { MODULE_SPECS, makePinKey } from './moduleSpecs.ts';
import { buildNetlist, type NetlistGraph } from './netlist.ts';
import type {
  Bit,
  EngineRuntimeState,
  FlipFlopRuntimeState,
  Module01Controls,
  NetInfo,
  NetValue,
  PinKey,
  SimulationSnapshot,
  SlotDefinition,
  Wire,
} from './types.ts';

const MAX_TOTAL_ITERATIONS = 64;
const MAX_COMBINATIONAL_INNER = 16;

export function createDefaultModule01Controls(): Module01Controls {
  const switches: Record<string, boolean> = {};
  for (let i = 0; i < 10; i++) {
    switches[`X${i}`] = false;
  }
  return {
    switches,
    buttons: { Y0: false, Y1: false, Y2: false },
    clockRunning: false,
    clockLevel: 0,
  };
}

function emptyRam(): [Bit, Bit, Bit, Bit][] {
  return Array.from({ length: 16 }, () => [0, 0, 0, 0] as [Bit, Bit, Bit, Bit]);
}

export function createInitialEngineState(slots: SlotDefinition[]): EngineRuntimeState {
  const state: EngineRuntimeState = {
    lastOutputValues: {},
    flipFlops: {},
    ramMemory: {},
  };
  syncRuntimeStateToSlots(state, slots);
  return state;
}

function syncRuntimeStateToSlots(state: EngineRuntimeState, slots: SlotDefinition[]): void {
  const activeSlotIds = new Set(slots.map((s) => s.slotId));

  for (const key of Object.keys(state.flipFlops)) {
    const slotId = key.slice(0, key.lastIndexOf(':'));
    if (!activeSlotIds.has(slotId)) {
      delete state.flipFlops[key];
    }
  }
  for (const slotId of Object.keys(state.ramMemory)) {
    if (!activeSlotIds.has(slotId)) {
      delete state.ramMemory[slotId];
    }
  }

  for (const slot of slots) {
    if (slot.moduleCode === '07' || slot.moduleCode === '08' || slot.moduleCode === '09') {
      for (const ff of ['FF1', 'FF2']) {
        const ffKey = `${slot.slotId}:${ff}`;
        if (!state.flipFlops[ffKey]) {
          state.flipFlops[ffKey] = { q: 0, nq: 1, prevClock: 1 };
        }
      }
    }
    if (slot.moduleCode === '13') {
      if (!state.ramMemory[slot.slotId]) {
        state.ramMemory[slot.slotId] = emptyRam();
      }
    }
  }
}

interface NetDriverEval {
  value: NetValue;
  hasDriver: boolean;
  isShort: boolean;
}

/**
 * Pure step of the digital circuit simulator.
 * Mutates a shallow copy of runtimeState (returned in `nextRuntimeState`) so callers
 * can inspect snapshots deterministically without hidden side-effects.
 */
export function stepSimulation(
  slots: SlotDefinition[],
  wires: Wire[],
  controls: Module01Controls,
  prevRuntimeState: EngineRuntimeState
): { snapshot: SimulationSnapshot; nextRuntimeState: EngineRuntimeState } {
  // Clone runtime state so stepSimulation stays pure/referentially safe
  const runtimeState: EngineRuntimeState = {
    lastOutputValues: { ...prevRuntimeState.lastOutputValues },
    flipFlops: Object.fromEntries(
      Object.entries(prevRuntimeState.flipFlops).map(([k, v]) => [k, { ...v }])
    ),
    ramMemory: Object.fromEntries(
      Object.entries(prevRuntimeState.ramMemory).map(([k, mem]) => [
        k,
        mem.map((word) => [...word] as [Bit, Bit, Bit, Bit]),
      ])
    ),
  };
  syncRuntimeStateToSlots(runtimeState, slots);

  const netlist: NetlistGraph = buildNetlist(slots, wires);

  // Build metadata maps
  const outputPinKeys = new Set<PinKey>();
  const pinFloatingDefault = new Map<PinKey, Bit>();

  for (const slot of slots) {
    const spec = MODULE_SPECS[slot.moduleCode];
    for (const pin of spec.pins) {
      const pk = makePinKey(slot.slotId, pin.id);
      if (pin.direction === 'OUTPUT') {
        outputPinKeys.add(pk);
      } else {
        pinFloatingDefault.set(pk, pin.floatingDefault ?? 1);
      }
    }
  }

  // Group output pins per net for fast O(drivers) net evaluation
  const netDrivers = new Map<string, PinKey[]>();
  for (const net of netlist.nets) {
    const drivers: PinKey[] = [];
    for (const pk of net.pinKeys) {
      if (outputPinKeys.has(pk)) {
        drivers.push(pk);
      }
    }
    netDrivers.set(net.netId, drivers);
  }

  const currentOutputs: Record<PinKey, Bit> = {};

  // Seed outputs from previous steady-state values, FFs, static sources
  for (const slot of slots) {
    const spec = MODULE_SPECS[slot.moduleCode];
    for (const pin of spec.pins) {
      if (pin.direction !== 'OUTPUT') continue;
      const pk = makePinKey(slot.slotId, pin.id);
      currentOutputs[pk] = runtimeState.lastOutputValues[pk] ?? 0;
    }

    if (slot.moduleCode === '01') {
      applyModule01Outputs(slot.slotId, controls, currentOutputs);
    } else if (slot.moduleCode === '16') {
      currentOutputs[makePinKey(slot.slotId, 'VCC')] = 1;
    } else if (slot.moduleCode === '07' || slot.moduleCode === '08' || slot.moduleCode === '09') {
      for (const ff of ['FF1', 'FF2']) {
        const ffState = runtimeState.flipFlops[`${slot.slotId}:${ff}`];
        currentOutputs[makePinKey(slot.slotId, `${ff}_Q`)] = ffState.q;
        currentOutputs[makePinKey(slot.slotId, `${ff}_NQ`)] = ffState.nq;
      }
    }
  }

  const evalNet = (netId: string): NetDriverEval => {
    const drivers = netDrivers.get(netId);
    if (!drivers || drivers.length === 0) {
      return { value: 1, hasDriver: false, isShort: false };
    }
    let hasZero = false;
    let hasOne = false;
    for (let i = 0; i < drivers.length; i++) {
      const v = currentOutputs[drivers[i]] ?? 0;
      if (v === 0) hasZero = true;
      else hasOne = true;
      if (hasZero && hasOne) {
        return { value: 'SHORT', hasDriver: true, isShort: true };
      }
    }
    return { value: hasOne ? 1 : 0, hasDriver: true, isShort: false };
  };

  const readPin = (slotId: string, pinId: string): Bit => {
    const pk = makePinKey(slotId, pinId);
    const netId = netlist.pinToNet[pk];
    if (!netId) return pinFloatingDefault.get(pk) ?? 1;
    const netEval = evalNet(netId);
    if (!netEval.hasDriver) {
      return pinFloatingDefault.get(pk) ?? 1;
    }
    if (netEval.value === 'SHORT') {
      return 0;
    }
    return netEval.value;
  };

  const setOut = (slotId: string, pinId: string, val: Bit): boolean => {
    const pk = makePinKey(slotId, pinId);
    if (currentOutputs[pk] !== val) {
      currentOutputs[pk] = val;
      return true;
    }
    return false;
  };

  let totalIterations = 0;
  let hitIterationLimit = false;

  while (totalIterations < MAX_TOTAL_ITERATIONS) {
    // Phase A: Settle combinational blocks (gates, MUX, DEMUX, Comparator, Adder, RAM reads)
    let combSettled = false;
    for (let inner = 0; inner < MAX_COMBINATIONAL_INNER; inner++) {
      totalIterations++;
      let combChanged = false;

      for (const slot of slots) {
        switch (slot.moduleCode) {
          case '02':
            combChanged = evalNandModule(slot.slotId, readPin, setOut) || combChanged;
            break;
          case '03':
            combChanged = evalOrModule(slot.slotId, readPin, setOut) || combChanged;
            break;
          case '04':
            combChanged = evalNand8Module(slot.slotId, readPin, setOut) || combChanged;
            break;
          case '05':
            combChanged = evalNor8Module(slot.slotId, readPin, setOut) || combChanged;
            break;
          case '06':
            combChanged = evalXorModule(slot.slotId, readPin, setOut) || combChanged;
            break;
          case '10':
            combChanged = evalMux74150(slot.slotId, readPin, setOut) || combChanged;
            break;
          case '11':
            combChanged = evalDemux74154(slot.slotId, readPin, setOut) || combChanged;
            break;
          case '12':
            combChanged = evalComparator7485(slot.slotId, readPin, setOut) || combChanged;
            break;
          case '13':
            combChanged =
              evalRam7489ReadPreview(slot.slotId, runtimeState.ramMemory[slot.slotId], readPin, setOut) ||
              combChanged;
            break;
          case '14':
            combChanged = evalAdder7483(slot.slotId, readPin, setOut) || combChanged;
            break;
          default:
            break;
        }
      }

      if (!combChanged) {
        combSettled = true;
        break;
      }
      if (totalIterations >= MAX_TOTAL_ITERATIONS) {
        hitIterationLimit = true;
        break;
      }
    }

    if (hitIterationLimit) {
      break;
    }
    if (!combSettled && totalIterations >= MAX_TOTAL_ITERATIONS) {
      hitIterationLimit = true;
      break;
    }

    // Phase B: Evaluate synchronous/asynchronous flip-flops & commit RAM writes synchronously
    // Snapshot FF inputs before updating any FF outputs so shared clocks have zero race conditions.
    const ffUpdates: { slotId: string; ff: 'FF1' | 'FF2'; next: FlipFlopRuntimeState }[] = [];
    let seqChanged = false;

    for (const slot of slots) {
      if (slot.moduleCode === '07' || slot.moduleCode === '08' || slot.moduleCode === '09') {
        for (const ff of ['FF1', 'FF2'] as const) {
          const ffKey = `${slot.slotId}:${ff}`;
          const prev = runtimeState.flipFlops[ffKey];
          const sBar = readPin(slot.slotId, `${ff}_S`);
          const rBar = readPin(slot.slotId, `${ff}_R`);
          const clk = readPin(slot.slotId, `${ff}_C`);
          const risingEdge = prev.prevClock === 0 && clk === 1;

          let nextQ = prev.q;
          let nextNQ = prev.nq;

          if (sBar === 0 && rBar === 0) {
            nextQ = 1;
            nextNQ = 1;
          } else if (sBar === 0) {
            nextQ = 1;
            nextNQ = 0;
          } else if (rBar === 0) {
            nextQ = 0;
            nextNQ = 1;
          } else {
            // Async presets are inactive (~S=1, ~R=1).
            // If coming out of the forbidden (1,1) state without a clock edge, keep valid complementary output.
            if (nextQ === 1 && nextNQ === 1) {
              nextQ = 1;
              nextNQ = 0;
            }
            if (risingEdge) {
              if (slot.moduleCode === '07') {
                const j = readPin(slot.slotId, `${ff}_J`);
                const k = readPin(slot.slotId, `${ff}_K`);
                if (j === 1 && k === 0) {
                  nextQ = 1;
                  nextNQ = 0;
                } else if (j === 0 && k === 1) {
                  nextQ = 0;
                  nextNQ = 1;
                } else if (j === 1 && k === 1) {
                  nextQ = (1 - nextQ) as Bit;
                  nextNQ = (1 - nextQ) as Bit;
                }
              } else if (slot.moduleCode === '08') {
                const t = readPin(slot.slotId, `${ff}_T`);
                if (t === 1) {
                  nextQ = (1 - nextQ) as Bit;
                  nextNQ = (1 - nextQ) as Bit;
                }
              } else if (slot.moduleCode === '09') {
                const d = readPin(slot.slotId, `${ff}_D`);
                nextQ = d;
                nextNQ = (1 - d) as Bit;
              }
            }
          }

          const nextState: FlipFlopRuntimeState = { q: nextQ, nq: nextNQ, prevClock: clk };
          if (nextQ !== prev.q || nextNQ !== prev.nq || clk !== prev.prevClock) {
            ffUpdates.push({ slotId: slot.slotId, ff, next: nextState });
          }
        }
      } else if (slot.moduleCode === '13') {
        const nme = readPin(slot.slotId, 'NME');
        const nwe = readPin(slot.slotId, 'NWE');
        if (nme === 0 && nwe === 0) {
          const addr = read4Bit(slot.slotId, 'A', readPin);
          const d1 = readPin(slot.slotId, 'D1');
          const d2 = readPin(slot.slotId, 'D2');
          const d3 = readPin(slot.slotId, 'D3');
          const d4 = readPin(slot.slotId, 'D4');
          const mem = runtimeState.ramMemory[slot.slotId];
          const prevWord = mem[addr];
          if (prevWord[0] !== d1 || prevWord[1] !== d2 || prevWord[2] !== d3 || prevWord[3] !== d4) {
            mem[addr] = [d1, d2, d3, d4];
            seqChanged = true;
          }
        }
      }
    }

    for (const upd of ffUpdates) {
      const ffKey = `${upd.slotId}:${upd.ff}`;
      const prev = runtimeState.flipFlops[ffKey];
      runtimeState.flipFlops[ffKey] = upd.next;
      if (upd.next.q !== prev.q || upd.next.nq !== prev.nq) {
        seqChanged = true;
      }
      setOut(upd.slotId, `${upd.ff}_Q`, upd.next.q);
      setOut(upd.slotId, `${upd.ff}_NQ`, upd.next.nq);
    }

    // If neither FF outputs nor RAM memory changed and combinational logic already settled, we are done!
    if (!seqChanged && combSettled) {
      break;
    }

    if (totalIterations >= MAX_TOTAL_ITERATIONS) {
      hitIterationLimit = true;
      break;
    }
  }

  // Persist final outputs for next step's initial seed
  runtimeState.lastOutputValues = { ...currentOutputs };

  // Build final SimulationSnapshot
  const nets: Record<string, NetInfo> = {};
  const pinValues: Record<PinKey, NetValue> = {};
  const shortedWireIds = new Set<string>();
  const shortedPinKeys = new Set<PinKey>();
  let hasShort = false;

  for (const net of netlist.nets) {
    const evalRes = evalNet(net.netId);
    const info: NetInfo = {
      netId: net.netId,
      pinKeys: net.pinKeys,
      value: evalRes.value,
      hasDriver: evalRes.hasDriver,
      isShort: evalRes.isShort,
    };
    nets[net.netId] = info;

    if (evalRes.isShort) {
      hasShort = true;
      for (const wId of net.wireIds) {
        shortedWireIds.add(wId);
      }
      for (const pk of net.pinKeys) {
        shortedPinKeys.add(pk);
      }
    }

    for (const pk of net.pinKeys) {
      if (evalRes.isShort) {
        pinValues[pk] = 'SHORT';
      } else if (evalRes.hasDriver) {
        pinValues[pk] = evalRes.value;
      } else {
        // Floating net: resolve per-pin floating default (1 for TTL inputs including module 16 indicators)
        pinValues[pk] = pinFloatingDefault.get(pk) ?? 1;
      }
    }
  }

  return {
    snapshot: {
      pinValues,
      nets,
      pinToNet: netlist.pinToNet,
      hasShort,
      shortedWireIds,
      shortedPinKeys,
      iterations: totalIterations,
      hitIterationLimit,
    },
    nextRuntimeState: runtimeState,
  };
}

function applyModule01Outputs(
  slotId: string,
  controls: Module01Controls,
  outputs: Record<PinKey, Bit>
): void {
  for (let i = 0; i < 10; i++) {
    const val: Bit = controls.switches[`X${i}`] ? 1 : 0;
    outputs[makePinKey(slotId, `X${i}`)] = val;
    outputs[makePinKey(slotId, `NX${i}`)] = (1 - val) as Bit;
  }
  const btnMap: [string, string][] = [
    ['Y0', '10'],
    ['Y1', '11'],
    ['Y2', '12'],
  ];
  for (const [btnKey, outNum] of btnMap) {
    const val: Bit = controls.buttons[btnKey] ? 1 : 0;
    outputs[makePinKey(slotId, `X${outNum}`)] = val;
    outputs[makePinKey(slotId, `NX${outNum}`)] = (1 - val) as Bit;
  }
  outputs[makePinKey(slotId, 'CLK')] = controls.clockLevel;
  outputs[makePinKey(slotId, 'GND')] = 0;
}

type ReadPinFn = (slotId: string, pinId: string) => Bit;
type SetOutFn = (slotId: string, pinId: string, val: Bit) => boolean;

function read4Bit(slotId: string, prefix: string, readPin: ReadPinFn, startIndex = 0): number {
  const b0 = readPin(slotId, `${prefix}${startIndex}`);
  const b1 = readPin(slotId, `${prefix}${startIndex + 1}`);
  const b2 = readPin(slotId, `${prefix}${startIndex + 2}`);
  const b3 = readPin(slotId, `${prefix}${startIndex + 3}`);
  return b0 + (b1 << 1) + (b2 << 2) + (b3 << 3);
}

function evalNandModule(slotId: string, readPin: ReadPinFn, setOut: SetOutFn): boolean {
  let changed = false;
  for (let g = 1; g <= 4; g++) {
    const out: Bit = readPin(slotId, `G${g}_A`) & readPin(slotId, `G${g}_B`) ? 0 : 1;
    changed = setOut(slotId, `G${g}_Y`, out) || changed;
  }
  for (let g = 5; g <= 6; g++) {
    const out: Bit =
      readPin(slotId, `G${g}_A`) &
      readPin(slotId, `G${g}_B`) &
      readPin(slotId, `G${g}_C`) &
      readPin(slotId, `G${g}_D`)
        ? 0
        : 1;
    changed = setOut(slotId, `G${g}_Y`, out) || changed;
  }
  return changed;
}

function evalOrModule(slotId: string, readPin: ReadPinFn, setOut: SetOutFn): boolean {
  let changed = false;
  for (let g = 1; g <= 4; g++) {
    const out: Bit = readPin(slotId, `G${g}_A`) | readPin(slotId, `G${g}_B`) ? 1 : 0;
    changed = setOut(slotId, `G${g}_Y`, out) || changed;
  }
  for (let g = 5; g <= 6; g++) {
    const out: Bit =
      readPin(slotId, `G${g}_A`) | readPin(slotId, `G${g}_B`) | readPin(slotId, `G${g}_C`) ? 1 : 0;
    changed = setOut(slotId, `G${g}_Y`, out) || changed;
  }
  return changed;
}

function evalNand8Module(slotId: string, readPin: ReadPinFn, setOut: SetOutFn): boolean {
  let changed = false;
  for (let g = 1; g <= 2; g++) {
    let allOne = true;
    for (let i = 0; i < 8; i++) {
      if (readPin(slotId, `G${g}_I${i}`) === 0) {
        allOne = false;
        break;
      }
    }
    const out: Bit = allOne ? 0 : 1;
    changed = setOut(slotId, `G${g}_Y`, out) || changed;
  }
  return changed;
}

function evalNor8Module(slotId: string, readPin: ReadPinFn, setOut: SetOutFn): boolean {
  let changed = false;
  for (let g = 1; g <= 2; g++) {
    let anyOne = false;
    for (let i = 0; i < 8; i++) {
      if (readPin(slotId, `G${g}_I${i}`) === 1) {
        anyOne = true;
        break;
      }
    }
    const out: Bit = anyOne ? 0 : 1;
    changed = setOut(slotId, `G${g}_Y`, out) || changed;
  }
  return changed;
}

function evalXorModule(slotId: string, readPin: ReadPinFn, setOut: SetOutFn): boolean {
  let changed = false;
  // Physical SL-1 Module 06: G1..G4 are XNOR (with negation bubble), G5..G8 are XOR
  for (let g = 1; g <= 4; g++) {
    const xorVal = readPin(slotId, `G${g}_A`) ^ readPin(slotId, `G${g}_B`);
    const out = (xorVal ? 0 : 1) as Bit;
    changed = setOut(slotId, `G${g}_Y`, out) || changed;
  }
  for (let g = 5; g <= 8; g++) {
    const out = (readPin(slotId, `G${g}_A`) ^ readPin(slotId, `G${g}_B`)) as Bit;
    changed = setOut(slotId, `G${g}_Y`, out) || changed;
  }
  return changed;
}

function evalMux74150(slotId: string, readPin: ReadPinFn, setOut: SetOutFn): boolean {
  const strobe = readPin(slotId, 'NS');
  if (strobe === 1) {
    return setOut(slotId, 'NY', 1);
  }
  const addr = read4Bit(slotId, 'A', readPin);
  const selected = readPin(slotId, `I${addr}`);
  return setOut(slotId, 'NY', (1 - selected) as Bit);
}

function evalDemux74154(slotId: string, readPin: ReadPinFn, setOut: SetOutFn): boolean {
  const active = readPin(slotId, 'NG1') === 0 && readPin(slotId, 'NG2') === 0;
  const addr = read4Bit(slotId, 'A', readPin);
  let changed = false;
  for (let i = 0; i < 16; i++) {
    const val: Bit = active && i === addr ? 0 : 1;
    changed = setOut(slotId, `NY${i}`, val) || changed;
  }
  return changed;
}

function evalComparator7485(slotId: string, readPin: ReadPinFn, setOut: SetOutFn): boolean {
  const a = read4Bit(slotId, 'A', readPin);
  const b = read4Bit(slotId, 'B', readPin);

  let outGt: Bit = 0;
  let outEq: Bit = 0;
  let outLt: Bit = 0;

  if (a > b) {
    outGt = 1;
  } else if (a < b) {
    outLt = 1;
  } else {
    const inGt = readPin(slotId, 'IN_GT');
    const inEq = readPin(slotId, 'IN_EQ');
    const inLt = readPin(slotId, 'IN_LT');

    // Standard SN7485 cascading truth table when A == B
    if (inEq === 1) {
      outEq = 1;
    } else if (inGt === 1 && inLt === 0) {
      outGt = 1;
    } else if (inGt === 0 && inLt === 1) {
      outLt = 1;
    } else if (inGt === 0 && inLt === 0) {
      outGt = 1;
      outLt = 1;
    }
    // If inGt === 1 && inLt === 1 && inEq === 0 -> all outputs stay 0
  }

  let changed = false;
  changed = setOut(slotId, 'OUT_GT', outGt) || changed;
  changed = setOut(slotId, 'OUT_EQ', outEq) || changed;
  changed = setOut(slotId, 'OUT_LT', outLt) || changed;
  return changed;
}

function evalRam7489ReadPreview(
  slotId: string,
  mem: [Bit, Bit, Bit, Bit][],
  readPin: ReadPinFn,
  setOut: SetOutFn
): boolean {
  const nme = readPin(slotId, 'NME');
  const nwe = readPin(slotId, 'NWE');
  let q1: Bit = 1;
  let q2: Bit = 1;
  let q3: Bit = 1;
  let q4: Bit = 1;

  if (nme === 0) {
    if (nwe === 0) {
      q1 = (1 - readPin(slotId, 'D1')) as Bit;
      q2 = (1 - readPin(slotId, 'D2')) as Bit;
      q3 = (1 - readPin(slotId, 'D3')) as Bit;
      q4 = (1 - readPin(slotId, 'D4')) as Bit;
    } else {
      const addr = read4Bit(slotId, 'A', readPin);
      const word = mem[addr] ?? [0, 0, 0, 0];
      q1 = (1 - word[0]) as Bit;
      q2 = (1 - word[1]) as Bit;
      q3 = (1 - word[2]) as Bit;
      q4 = (1 - word[3]) as Bit;
    }
  }

  let changed = false;
  changed = setOut(slotId, 'NQ1', q1) || changed;
  changed = setOut(slotId, 'NQ2', q2) || changed;
  changed = setOut(slotId, 'NQ3', q3) || changed;
  changed = setOut(slotId, 'NQ4', q4) || changed;
  return changed;
}

function evalAdder7483(slotId: string, readPin: ReadPinFn, setOut: SetOutFn): boolean {
  const a = read4Bit(slotId, 'A', readPin);
  const b = read4Bit(slotId, 'B', readPin);
  const c0 = readPin(slotId, 'C0');
  const sum = a + b + c0;

  let changed = false;
  changed = setOut(slotId, 'S0', ((sum >> 0) & 1) as Bit) || changed;
  changed = setOut(slotId, 'S1', ((sum >> 1) & 1) as Bit) || changed;
  changed = setOut(slotId, 'S2', ((sum >> 2) & 1) as Bit) || changed;
  changed = setOut(slotId, 'S3', ((sum >> 3) & 1) as Bit) || changed;
  changed = setOut(slotId, 'C4', ((sum >> 4) & 1) as Bit) || changed;
  return changed;
}
