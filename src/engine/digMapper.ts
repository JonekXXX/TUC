import {
  ALL_MODULE_CODES,
  DEFAULT_STATION_3_SLOTS,
  MODULE_SPECS,
  getPinSpec,
  isValidJackId,
  makeJackId,
  makePinKey,
} from './moduleSpecs.ts';
import type { DigElement, ParsedDigCircuit } from './digParser.ts';
import {
  createDefaultModule01Controls,
  createInitialEngineState,
  stepSimulation,
} from './simulator.ts';
import type {
  ModuleCode,
  PinKey,
  SlotDefinition,
  Wire,
  WireColorId,
} from './types.ts';

const STATION_PLAQUE_MIN_WIDTH = 120;
const TOTAL_SLOTS = 16;

export interface DigSlotChange {
  slotId: string;
  row: 'top' | 'bottom';
  index: number;
  fromCode: ModuleCode;
  toCode: ModuleCode;
}

export interface DigMappedItem {
  elementId: string;
  elementName: string;
  label: string;
  moduleCode: ModuleCode;
  slotId: string;
  targetSummary: string;
  note?: string;
}

export interface DigMissingItem {
  code:
    | 'MODULE_LIMIT'
    | 'INPUT_LIMIT'
    | 'OUTPUT_LIMIT'
    | 'UNSUPPORTED_ELEMENT'
    | 'SUBCIRCUIT_MISSING'
    | 'SUBCIRCUIT_TOO_COMPLEX'
    | 'DRIVER_CONFLICT'
    | 'MULTI_BIT'
    | 'INVERTED_SIGNAL';
  title: string;
  detail: string;
  moduleCode?: ModuleCode;
}

export interface DigManualConnection {
  reason: string;
  sourceLabel: string;
  suggestion: string;
}

export interface DigImportPlan {
  parsed: ParsedDigCircuit;
  autoLayoutEnabled: boolean;
  previousSlots: SlotDefinition[];
  nextSlots: SlotDefinition[];
  slotChanges: DigSlotChange[];
  moduleDemand: Record<ModuleCode, number>;
  availableModules: Record<ModuleCode, number>;
  mappedItems: DigMappedItem[];
  missingItems: DigMissingItem[];
  manualConnections: DigManualConnection[];
  wires: Wire[];
  /** Suggested initial switch values for Const/etc. (kept conservative: all false) */
  hasShortAfterMapping: boolean;
  stats: {
    totalElements: number;
    mappedElements: number;
    wireCount: number;
    changedSlots: number;
    missingCount: number;
    manualCount: number;
    topRowWidth: number;
    bottomModulesWidth: number;
    leftPanelWidth: number;
  };
}

export interface MapDigOptions {
  currentSlots: SlotDefinition[];
  autoLayout?: boolean;
}

interface GateUnit {
  slotId: string;
  moduleCode: ModuleCode;
  gateIndex: number; // G1..G6
  inputPins: string[]; // ['G1_A', 'G1_B', ...]
  outputPin: string; // 'G1_Y'
  used: boolean;
}

interface FlipFlopUnit {
  slotId: string;
  moduleCode: '07' | '08' | '09';
  ff: 'FF1' | 'FF2';
  used: boolean;
}

interface MsiUnit {
  slotId: string;
  moduleCode: '10' | '11' | '12' | '13' | '14' | '15';
  used: boolean;
}

interface SlotResourcePool {
  slots: SlotDefinition[];
  module01Slot: string | null;
  switchesX: { slotId: string; pin: string; nPin: string; name: string; used: boolean }[];
  buttonsY: { slotId: string; pin: string; nPin: string; name: string; used: boolean }[];
  clkPin: PinKey | null;
  gndPin: PinKey | null;
  vccPins: PinKey[];
  indicators: { slotId: string; pin: string; label: string; used: boolean }[];
  nand2: GateUnit[];
  nand3: GateUnit[];
  nand4: GateUnit[];
  nor2: GateUnit[];
  nor3: GateUnit[];
  nor4: GateUnit[];
  xnor2: GateUnit[];
  xor2: GateUnit[];
  ffJK: FlipFlopUnit[];
  ffT: FlipFlopUnit[];
  ffD: FlipFlopUnit[];
  mux10: MsiUnit[];
  demux11: MsiUnit[];
  comp12: MsiUnit[];
  ram13: MsiUnit[];
  adder14: MsiUnit[];
  display15: MsiUnit[];
}

function emptyCounts(): Record<ModuleCode, number> {
  const c = {} as Record<ModuleCode, number>;
  for (const code of ALL_MODULE_CODES) c[code] = 0;
  return c;
}

function countSlots(slots: SlotDefinition[]): Record<ModuleCode, number> {
  const c = emptyCounts();
  for (const s of slots) c[s.moduleCode]++;
  return c;
}

function computeRowWidths(slots: SlotDefinition[]): {
  topRowWidth: number;
  bottomModulesWidth: number;
  leftPanelWidth: number;
} {
  const topRowWidth = slots
    .filter((s) => s.row === 'top')
    .reduce((sum, s) => sum + MODULE_SPECS[s.moduleCode].widthPx, 0);
  const bottomModulesWidth = slots
    .filter((s) => s.row === 'bottom')
    .reduce((sum, s) => sum + MODULE_SPECS[s.moduleCode].widthPx, 0);
  const leftPanelWidth = Math.max(STATION_PLAQUE_MIN_WIDTH, topRowWidth - bottomModulesWidth);
  return { topRowWidth, bottomModulesWidth, leftPanelWidth };
}

function formatElLabel(el: DigElement): string {
  if (el.label) return `${el.elementName} „${el.label}”`;
  return el.elementName;
}

function getConstBit(el: DigElement): 0 | 1 {
  const val = el.attributes.Value;
  if (typeof val === 'number') return val === 0 ? 0 : 1;
  if (typeof val === 'string') return val === '0' ? 0 : 1;
  return 1;
}

function isDirect74xxIc(name: string): ModuleCode | null {
  switch (name) {
    case '7400':
    case '7410':
      return '02';
    case '7402':
    case '7427':
      return '03';
    case '7420':
      return '04';
    case '7425':
      return '05';
    case '7486':
      return '06';
    case '7473':
    case '7476':
    case '74112':
      return '07';
    case '7474':
      return '09';
    case '74150':
      return '10';
    case '74154':
      return '11';
    case '7485':
      return '12';
    case '7489':
      return '13';
    case '7483':
      return '14';
    default:
      return null;
  }
}

/* -------------------------------------------------------------------------- */
/* Demand Estimation                                                          */
/* -------------------------------------------------------------------------- */

function estimateModuleDemand(parsed: ParsedDigCircuit): Record<ModuleCode, number> {
  const demand = emptyCounts();

  let hasVcc = false;
  let outputLedCount = 0;

  let nand2Need = 0;
  let nand3Need = 0;
  let nand4Need = 0;
  let nor2Need = 0;
  let nor3Need = 0;
  let nor4Need = 0;
  let xnorNeed = 0;
  let xorNeed = 0;
  let notNeed = 0;
  let jkNeed = 0;
  let tNeed = 0;
  let dNeed = 0;

  for (const el of parsed.elements) {
    const ic = isDirect74xxIc(el.elementName);
    if (ic) {
      demand[ic] = Math.max(demand[ic], 1);
      continue;
    }

    const inputs = el.inputCount ?? 2;
    notNeed += el.invertedInputs.length;

    switch (el.elementName) {
      case 'VDD':
        hasVcc = true;
        break;
      case 'Const':
        if (getConstBit(el) === 1) hasVcc = true;
        break;
      case 'Out':
      case 'LED':
      case 'Probe':
        outputLedCount++;
        break;
      case 'Not':
        notNeed++;
        break;
      case 'NAnd':
        if (inputs <= 2) nand2Need++;
        else if (inputs <= 4) nand3Need++;
        else nand4Need++;
        break;
      case 'And':
        if (inputs <= 2) nand2Need++;
        else if (inputs <= 4) nand3Need++;
        else nand4Need++;
        notNeed++;
        break;
      case 'NOr':
        if (inputs <= 2) {
          nor2Need++;
          notNeed++;
        } else if (inputs === 3) {
          nor3Need++;
          notNeed++;
        } else {
          nor4Need++;
        }
        break;
      case 'Or':
        if (inputs <= 2) {
          nor2Need++;
        } else if (inputs === 3) {
          nor3Need++;
        } else {
          nor4Need++;
          notNeed++;
        }
        break;
      case 'XOr':
        xorNeed++;
        break;
      case 'XNOr':
        xnorNeed++;
        break;
      case 'RS_FF':
      case 'RS_FF_AS':
        nand2Need += 2;
        break;
      case 'JK_FF':
      case 'JK_FF_AS':
        jkNeed++;
        break;
      case 'T_FF':
        tNeed++;
        break;
      case 'D_FF':
      case 'D_FF_AS':
        dNeed++;
        break;
      case 'Multiplexer':
        demand['10']++;
        break;
      case 'Demultiplexer':
      case 'Decoder':
        demand['11']++;
        break;
      case 'Comparator':
        demand['12']++;
        hasVcc = true;
        break;
      case 'RAMSinglePort':
        demand['13']++;
        break;
      case 'Add':
        demand['14']++;
        break;
      case 'Seven-Seg-Hex':
        demand['15']++;
        break;
      default:
        break;
    }
  }

  // Always reserve 1x double-width Module 01 (inputs, clock, GND bus) to keep board layout faithful to SL-1
  demand['01'] = 1;

  // Pack NAND gates + inverters into module 02 (4x2in + 2x4in) and 04 (2x8in)
  const totalNand2WithInv = nand2Need + notNeed;
  let mod02 = Math.max(Math.ceil(totalNand2WithInv / 4), Math.ceil(nand3Need / 2));
  // Check if spare 3-in gates on already-allocated mod02 can absorb remaining 2-in gates
  while (mod02 > 1) {
    const prev = mod02 - 1;
    const cap3 = prev * 2;
    const leftover3 = cap3 - nand3Need;
    if (leftover3 >= 0 && prev * 4 + leftover3 >= totalNand2WithInv) {
      mod02 = prev;
    } else {
      break;
    }
  }
  // If no 02 needed yet, double check
  if (totalNand2WithInv === 0 && nand3Need === 0) mod02 = 0;

  demand['02'] = Math.max(demand['02'], mod02);
  demand['04'] = Math.max(demand['04'], Math.ceil(nand4Need / 2));

  // Pack NOR gates into module 03 (4x2in + 2x3in) and 05 (2x4in)
  let mod03 = Math.max(Math.ceil(nor2Need / 4), Math.ceil(nor3Need / 2));
  while (mod03 > 1) {
    const prev = mod03 - 1;
    const cap3 = prev * 2;
    const leftover3 = cap3 - nor3Need;
    if (leftover3 >= 0 && prev * 4 + leftover3 >= nor2Need) {
      mod03 = prev;
    } else {
      break;
    }
  }
  if (nor2Need === 0 && nor3Need === 0) mod03 = 0;

  demand['03'] = Math.max(demand['03'], mod03);
  demand['05'] = Math.max(demand['05'], Math.ceil(nor4Need / 2));
  demand['06'] = Math.max(demand['06'], Math.ceil(xnorNeed / 4), Math.ceil(xorNeed / 4));
  demand['07'] = Math.max(demand['07'], Math.ceil(jkNeed / 2));
  demand['08'] = Math.max(demand['08'], Math.ceil(tNeed / 2));
  demand['09'] = Math.max(demand['09'], Math.ceil(dNeed / 2));

  const mod16Need = Math.max(Math.ceil(outputLedCount / 8), hasVcc ? 1 : 0);
  demand['16'] = Math.max(demand['16'], mod16Need);

  return demand;
}

/* -------------------------------------------------------------------------- */
/* Auto-Layout Planner (preserves double-width 01 + bottom-left plaque)       */
/* -------------------------------------------------------------------------- */

const FALLBACK_FILLER_ORDER: ModuleCode[] = [
  '16',
  '02',
  '03',
  '06',
  '07',
  '08',
  '09',
  '10',
  '11',
  '12',
  '13',
  '14',
  '15',
  '04',
  '05',
];

function planAutoLayout(
  currentSlots: SlotDefinition[],
  demand: Record<ModuleCode, number>,
  autoLayout: boolean
): { nextSlots: SlotDefinition[]; slotChanges: DigSlotChange[] } {
  const prevSlots = currentSlots.map((s) => ({ ...s }));
  if (!autoLayout) {
    return { nextSlots: prevSlots, slotChanges: [] };
  }

  const currentCounts = countSlots(prevSlots);
  const alreadySatisfied = ALL_MODULE_CODES.every((code) => currentCounts[code] >= demand[code]);
  if (alreadySatisfied) {
    return { nextSlots: prevSlots, slotChanges: [] };
  }

  // Base geometry uses 8 top + 8 bottom slots (matching physical Station 3)
  const baseSlots: SlotDefinition[] =
    prevSlots.length === TOTAL_SLOTS
      ? prevSlots.map((s) => ({ ...s }))
      : DEFAULT_STATION_3_SLOTS.map((s) => ({ ...s }));

  // Build desired multiset of 16 modules (always 1x double-width '01' first)
  const desiredCodes: ModuleCode[] = ['01'];
  const priorityOrder: ModuleCode[] = [
    '16',
    '02',
    '03',
    '04',
    '05',
    '06',
    '07',
    '08',
    '09',
    '10',
    '11',
    '12',
    '13',
    '14',
    '15',
  ];

  for (const code of priorityOrder) {
    const qty = demand[code];
    for (let i = 0; i < qty && desiredCodes.length < TOTAL_SLOTS; i++) {
      desiredCodes.push(code);
    }
  }

  // Fill remaining slots reusing existing modules from current board first (minimal churn)
  const chosenCounts = emptyCounts();
  for (const c of desiredCodes) chosenCounts[c]++;

  for (const slot of baseSlots) {
    if (desiredCodes.length >= TOTAL_SLOTS) break;
    if (slot.moduleCode === '01') continue;
    if (chosenCounts[slot.moduleCode] < currentCounts[slot.moduleCode]) {
      desiredCodes.push(slot.moduleCode);
      chosenCounts[slot.moduleCode]++;
    }
  }

  for (const code of FALLBACK_FILLER_ORDER) {
    if (desiredCodes.length >= TOTAL_SLOTS) break;
    if (chosenCounts[code] === 0) {
      desiredCodes.push(code);
      chosenCounts[code]++;
    }
  }
  while (desiredCodes.length < TOTAL_SLOTS) {
    desiredCodes.push('02');
  }

  // Ensure module '01' sits in the top row so bottom-left station plaque aligns flush
  const topBase = baseSlots
    .filter((s) => s.row === 'top')
    .sort((a, b) => a.index - b.index);
  const botBase = baseSlots
    .filter((s) => s.row === 'bottom')
    .sort((a, b) => a.index - b.index);

  // If current layout is Station 2 (9 top, 7 bottom), normalize to 8 top + 8 bottom only when rearranging
  const template: SlotDefinition[] =
    topBase.length === 8 && botBase.length === 8
      ? [...topBase, ...botBase]
      : DEFAULT_STATION_3_SLOTS.map((s) => ({ ...s }));

  const nextSlots: SlotDefinition[] = template.map((s) => ({ ...s }));
  const assigned = new Array<boolean>(nextSlots.length).fill(false);

  // 1) Pin module '01' in top row (keep existing top '01' slot if present, else top-3)
  const remainingPool = [...desiredCodes];
  const takeFromPool = (code: ModuleCode): boolean => {
    const idx = remainingPool.indexOf(code);
    if (idx === -1) return false;
    remainingPool.splice(idx, 1);
    return true;
  };

  let idx01 = nextSlots.findIndex((s) => s.row === 'top' && s.moduleCode === '01');
  if (idx01 === -1) idx01 = nextSlots.findIndex((s) => s.slotId === 'top-3');
  if (idx01 === -1) idx01 = 0;
  nextSlots[idx01].moduleCode = '01';
  assigned[idx01] = true;
  takeFromPool('01');

  // 2) Keep existing matching slot modules in place where still needed
  for (let i = 0; i < nextSlots.length; i++) {
    if (assigned[i]) continue;
    const code = nextSlots[i].moduleCode;
    if (code !== '01' && takeFromPool(code)) {
      assigned[i] = true;
    }
  }

  // 3) Place remaining modules into unassigned slots
  for (let i = 0; i < nextSlots.length; i++) {
    if (assigned[i]) continue;
    const nextCode = remainingPool.shift() ?? '02';
    nextSlots[i].moduleCode = nextCode;
    assigned[i] = true;
  }

  // 4) Balance row widths so topRowWidth - bottomModulesWidth >= STATION_PLAQUE_MIN_WIDTH (120px)
  // while keeping module '01' untouched in the top row.
  const targetDiff = 128;
  for (let step = 0; step < 12; step++) {
    const { topRowWidth, bottomModulesWidth } = computeRowWidths(nextSlots);
    const diff = topRowWidth - bottomModulesWidth;
    if (diff >= STATION_PLAQUE_MIN_WIDTH && diff <= 200) break;

    let bestSwap: { ti: number; bi: number; score: number } | null = null;
    const currentScore =
      diff < STATION_PLAQUE_MIN_WIDTH
        ? 10000 + (STATION_PLAQUE_MIN_WIDTH - diff)
        : Math.abs(diff - targetDiff);

    for (let ti = 0; ti < nextSlots.length; ti++) {
      if (nextSlots[ti].row !== 'top' || nextSlots[ti].moduleCode === '01') continue;
      for (let bi = 0; bi < nextSlots.length; bi++) {
        if (nextSlots[bi].row !== 'bottom') continue;
        const tw = MODULE_SPECS[nextSlots[ti].moduleCode].widthPx;
        const bw = MODULE_SPECS[nextSlots[bi].moduleCode].widthPx;
        if (tw === bw) continue;
        const newDiff = topRowWidth - tw + bw - (bottomModulesWidth - bw + tw);
        const score =
          newDiff < STATION_PLAQUE_MIN_WIDTH
            ? 10000 + (STATION_PLAQUE_MIN_WIDTH - newDiff)
            : Math.abs(newDiff - targetDiff);
        if (score < currentScore && (!bestSwap || score < bestSwap.score)) {
          bestSwap = { ti, bi, score };
        }
      }
    }

    if (!bestSwap) break;
    const tmp = nextSlots[bestSwap.ti].moduleCode;
    nextSlots[bestSwap.ti].moduleCode = nextSlots[bestSwap.bi].moduleCode;
    nextSlots[bestSwap.bi].moduleCode = tmp;
  }

  // Sort consistently (top 0..N, bottom 0..M)
  nextSlots.sort((a, b) => {
    if (a.row !== b.row) return a.row === 'top' ? -1 : 1;
    return a.index - b.index;
  });

  // Diff vs previousSlots
  const prevById = new Map(prevSlots.map((s) => [s.slotId, s]));
  const slotChanges: DigSlotChange[] = [];
  for (const ns of nextSlots) {
    const prev = prevById.get(ns.slotId);
    if (!prev || prev.moduleCode !== ns.moduleCode) {
      slotChanges.push({
        slotId: ns.slotId,
        row: ns.row,
        index: ns.index,
        fromCode: prev?.moduleCode ?? ns.moduleCode,
        toCode: ns.moduleCode,
      });
    }
  }

  return { nextSlots, slotChanges };
}

/* -------------------------------------------------------------------------- */
/* Resource pool creation                                                     */
/* -------------------------------------------------------------------------- */

function buildResourcePool(slots: SlotDefinition[]): SlotResourcePool {
  const pool: SlotResourcePool = {
    slots,
    module01Slot: null,
    switchesX: [],
    buttonsY: [],
    clkPin: null,
    gndPin: null,
    vccPins: [],
    indicators: [],
    nand2: [],
    nand3: [],
    nand4: [],
    nor2: [],
    nor3: [],
    nor4: [],
    xnor2: [],
    xor2: [],
    ffJK: [],
    ffT: [],
    ffD: [],
    mux10: [],
    demux11: [],
    comp12: [],
    ram13: [],
    adder14: [],
    display15: [],
  };

  for (const slot of slots) {
    const id = slot.slotId;
    switch (slot.moduleCode) {
      case '01':
        if (!pool.module01Slot) pool.module01Slot = id;
        for (let i = 0; i < 10; i++) {
          pool.switchesX.push({ slotId: id, pin: `X${i}`, nPin: `NX${i}`, name: `X${i}`, used: false });
        }
        for (let i = 0; i < 3; i++) {
          pool.buttonsY.push({
            slotId: id,
            pin: `X${10 + i}`,
            nPin: `NX${10 + i}`,
            name: `Y${i} (X${10 + i})`,
            used: false,
          });
        }
        if (!pool.clkPin) pool.clkPin = makePinKey(id, 'CLK');
        if (!pool.gndPin) pool.gndPin = makePinKey(id, 'GND');
        break;

      case '02':
        for (let g = 1; g <= 4; g++) {
          pool.nand2.push({
            slotId: id,
            moduleCode: '02',
            gateIndex: g,
            inputPins: [`G${g}_A`, `G${g}_B`],
            outputPin: `G${g}_Y`,
            used: false,
          });
        }
        for (let g = 5; g <= 6; g++) {
          pool.nand3.push({
            slotId: id,
            moduleCode: '02',
            gateIndex: g,
            inputPins: [`G${g}_A`, `G${g}_B`, `G${g}_C`, `G${g}_D`],
            outputPin: `G${g}_Y`,
            used: false,
          });
        }
        break;

      case '03':
        for (let g = 1; g <= 4; g++) {
          pool.nor2.push({
            slotId: id,
            moduleCode: '03',
            gateIndex: g,
            inputPins: [`G${g}_A`, `G${g}_B`],
            outputPin: `G${g}_Y`,
            used: false,
          });
        }
        for (let g = 5; g <= 6; g++) {
          pool.nor3.push({
            slotId: id,
            moduleCode: '03',
            gateIndex: g,
            inputPins: [`G${g}_A`, `G${g}_B`, `G${g}_C`],
            outputPin: `G${g}_Y`,
            used: false,
          });
        }
        break;

      case '04':
        for (let g = 1; g <= 2; g++) {
          pool.nand4.push({
            slotId: id,
            moduleCode: '04',
            gateIndex: g,
            inputPins: Array.from({ length: 8 }, (_, i) => `G${g}_I${i}`),
            outputPin: `G${g}_Y`,
            used: false,
          });
        }
        break;

      case '05':
        for (let g = 1; g <= 2; g++) {
          pool.nor4.push({
            slotId: id,
            moduleCode: '05',
            gateIndex: g,
            inputPins: Array.from({ length: 8 }, (_, i) => `G${g}_I${i}`),
            outputPin: `G${g}_Y`,
            used: false,
          });
        }
        break;

      case '06':
        for (let g = 1; g <= 4; g++) {
          pool.xnor2.push({
            slotId: id,
            moduleCode: '06',
            gateIndex: g,
            inputPins: [`G${g}_A`, `G${g}_B`],
            outputPin: `G${g}_Y`,
            used: false,
          });
        }
        for (let g = 5; g <= 8; g++) {
          pool.xor2.push({
            slotId: id,
            moduleCode: '06',
            gateIndex: g,
            inputPins: [`G${g}_A`, `G${g}_B`],
            outputPin: `G${g}_Y`,
            used: false,
          });
        }
        break;

      case '07':
        pool.ffJK.push({ slotId: id, moduleCode: '07', ff: 'FF1', used: false });
        pool.ffJK.push({ slotId: id, moduleCode: '07', ff: 'FF2', used: false });
        break;

      case '08':
        pool.ffT.push({ slotId: id, moduleCode: '08', ff: 'FF1', used: false });
        pool.ffT.push({ slotId: id, moduleCode: '08', ff: 'FF2', used: false });
        break;

      case '09':
        pool.ffD.push({ slotId: id, moduleCode: '09', ff: 'FF1', used: false });
        pool.ffD.push({ slotId: id, moduleCode: '09', ff: 'FF2', used: false });
        break;

      case '10':
        pool.mux10.push({ slotId: id, moduleCode: '10', used: false });
        break;

      case '11':
        pool.demux11.push({ slotId: id, moduleCode: '11', used: false });
        break;

      case '12':
        pool.comp12.push({ slotId: id, moduleCode: '12', used: false });
        break;

      case '13':
        pool.ram13.push({ slotId: id, moduleCode: '13', used: false });
        break;

      case '14':
        pool.adder14.push({ slotId: id, moduleCode: '14', used: false });
        break;

      case '15':
        pool.display15.push({ slotId: id, moduleCode: '15', used: false });
        break;

      case '16':
        for (const ch of ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']) {
          pool.indicators.push({ slotId: id, pin: `IND_${ch}`, label: ch, used: false });
        }
        pool.vccPins.push(makePinKey(id, 'VCC'));
        break;
    }
  }

  return pool;
}

/* -------------------------------------------------------------------------- */
/* Wire Synthesizer (respects jackCount limits & avoids shorts)               */
/* -------------------------------------------------------------------------- */

function pickWireColor(driverPinKey: PinKey, sinkPinKey: PinKey): WireColorId {
  if (driverPinKey.endsWith(':GND')) return 'black';
  if (driverPinKey.endsWith(':VCC')) return 'red';
  if (driverPinKey.endsWith(':CLK')) return 'orange';
  if (sinkPinKey.includes(':IND_') || sinkPinKey.includes(':SEG_') || sinkPinKey.includes(':MAT_')) {
    return 'yellow';
  }
  if (driverPinKey.includes(':X') || driverPinKey.includes(':NX')) return 'blue';
  return 'green';
}

class WireBuilder {
  public wires: Wire[] = [];
  private pairSeen = new Set<string>();
  private jackUsage = new Map<string, number>();
  private counter = 0;

  constructor(private slots: SlotDefinition[]) {}

  private nextFreeJack(pinKey: PinKey): string | null {
    const info = getPinSpec(this.slots, pinKey);
    if (!info) return null;
    const max = info.pin.jackCount;
    const used = this.jackUsage.get(pinKey) ?? 0;
    const idx = used < max ? used : max - 1;
    this.jackUsage.set(pinKey, used + 1);
    return makeJackId(info.slot.slotId, info.pin.id, idx);
  }

  private hasFreeJack(pinKey: PinKey): boolean {
    const info = getPinSpec(this.slots, pinKey);
    if (!info) return false;
    return (this.jackUsage.get(pinKey) ?? 0) < info.pin.jackCount;
  }

  public connect(fromPinKey: PinKey, toPinKey: PinKey, color?: WireColorId): boolean {
    if (fromPinKey === toPinKey) return false;
    const fromJackId = this.nextFreeJack(fromPinKey);
    const toJackId = this.nextFreeJack(toPinKey);
    if (!fromJackId || !toJackId) return false;
    if (!isValidJackId(this.slots, fromJackId) || !isValidJackId(this.slots, toJackId)) {
      return false;
    }

    const pairA = `${fromJackId}|${toJackId}`;
    const pairB = `${toJackId}|${fromJackId}`;
    if (this.pairSeen.has(pairA) || this.pairSeen.has(pairB)) return false;

    this.pairSeen.add(pairA);
    this.wires.push({
      id: `dig-w-${this.counter++}`,
      fromJackId,
      toJackId,
      color: color ?? pickWireColor(fromPinKey, toPinKey),
    });
    return true;
  }

  /** Connects one driver pin to multiple sink pins, daisy-chaining via free parallel jacks when possible. */
  public fanOut(driverPinKey: PinKey, sinkPinKeys: PinKey[], color?: WireColorId): void {
    const uniqueSinks = Array.from(new Set(sinkPinKeys.filter((s) => s !== driverPinKey)));
    const chainSources: PinKey[] = [driverPinKey];

    for (const sink of uniqueSinks) {
      // Pick the first already-powered pin in this net that still has an unused parallel jack
      let source = chainSources.find((src) => this.hasFreeJack(src)) ?? driverPinKey;
      const ok = this.connect(source, sink, color ?? pickWireColor(driverPinKey, sink));
      if (ok && this.hasFreeJack(sink)) {
        chainSources.push(sink);
      }
    }
  }
}

/* -------------------------------------------------------------------------- */
/* Main Mapper                                                                */
/* -------------------------------------------------------------------------- */

export function mapDigCircuitToSL1(
  parsed: ParsedDigCircuit,
  options: MapDigOptions
): DigImportPlan {
  const autoLayout = options.autoLayout ?? true;
  const previousSlots = options.currentSlots.map((s) => ({ ...s }));
  const moduleDemand = estimateModuleDemand(parsed);
  const { nextSlots, slotChanges } = planAutoLayout(previousSlots, moduleDemand, autoLayout);
  const availableModules = countSlots(nextSlots);

  const pool = buildResourcePool(nextSlots);
  const wireBuilder = new WireBuilder(nextSlots);

  const mappedItems: DigMappedItem[] = [];
  const missingItems: DigMissingItem[] = [];
  const manualConnections: DigManualConnection[] = [];

  // Record missing module count gaps (demand > available)
  for (const code of ALL_MODULE_CODES) {
    if (moduleDemand[code] > availableModules[code]) {
      const diff = moduleDemand[code] - availableModules[code];
      missingItems.push({
        code: 'MODULE_LIMIT',
        moduleCode: code,
        title: `Brakuje ${diff}× modułu ${code} (${MODULE_SPECS[code].shortTitle})`,
        detail: `Schemat wymaga ${moduleDemand[code]}× modułu ${code}, a dostępnych na tablicy jest ${availableModules[code]}× (limit 16 slotów lub wyłączony auto-dobór).`,
      });
    }
  }

  // Propagate parser issues (subcircuits, multi-bit, etc.)
  for (const issue of parsed.issues) {
    if (issue.code === 'SUBCIRCUIT_MISSING') {
      missingItems.push({
        code: 'SUBCIRCUIT_MISSING',
        title: `Brak podukładu: ${issue.elementName ?? ''}`,
        detail: issue.message,
      });
    } else if (
      issue.code === 'SUBCIRCUIT_TOO_COMPLEX' ||
      issue.code === 'SUBCIRCUIT_DEPTH' ||
      issue.code === 'SUBCIRCUIT_CYCLE' ||
      issue.code === 'SUBCIRCUIT_UNSUPPORTED_INNER'
    ) {
      missingItems.push({
        code: 'SUBCIRCUIT_TOO_COMPLEX',
        title: `Podukład zbyt złożony: ${issue.elementName ?? ''}`,
        detail: issue.message,
      });
    } else if (issue.code === 'MULTI_BIT_WARNING') {
      missingItems.push({
        code: 'MULTI_BIT',
        title: `Szyna wielobitowa: ${issue.elementName ?? ''}`,
        detail: issue.message,
      });
    } else if (issue.code === 'INVERTED_INPUT') {
      // Handled dynamically during allocation below; add note only if needed
    }
  }

  // Allocation helpers
  const allocNand = (minInputs: number): GateUnit | null => {
    if (minInputs <= 2) {
      const g2 = pool.nand2.find((g) => !g.used);
      if (g2) {
        g2.used = true;
        return g2;
      }
    }
    if (minInputs <= 4) {
      const g4 = pool.nand3.find((g) => !g.used);
      if (g4) {
        g4.used = true;
        return g4; // Floating TTL = 1 is neutral for NAND
      }
    }
    if (minInputs <= 8) {
      const g8 = pool.nand4.find((g) => !g.used);
      if (g8) {
        g8.used = true;
        return g8;
      }
    }
    return null;
  };

  const allocNor = (minInputs: number): { gate: GateUnit; needsGndTie: boolean } | null => {
    if (minInputs <= 2) {
      const g2 = pool.nor2.find((g) => !g.used);
      if (g2) {
        g2.used = true;
        return { gate: g2, needsGndTie: false };
      }
    }
    if (minInputs <= 3) {
      const g3 = pool.nor3.find((g) => !g.used);
      if (g3) {
        g3.used = true;
        return { gate: g3, needsGndTie: minInputs < 3 }; // Unused NOR inputs MUST be tied to 0 log!
      }
    }
    if (minInputs <= 8) {
      const g8 = pool.nor4.find((g) => !g.used);
      if (g8) {
        g8.used = true;
        return { gate: g8, needsGndTie: minInputs < 8 };
      }
    }
    return null;
  };

  const allocInverter = (): { inputPins: PinKey[]; outputPin: PinKey; desc: string } | null => {
    const n = allocNand(2);
    if (n) {
      return {
        inputPins: [makePinKey(n.slotId, n.inputPins[0])],
        outputPin: makePinKey(n.slotId, n.outputPin),
        desc: `${n.slotId} (${n.moduleCode}): G${n.gateIndex} (NOT na NAND)`,
      };
    }
    // Fallback inverter on Module 05 (NOR8): NOR(x, x, 0..0) = NOT(x)
    const g8 = pool.nor4.find((g) => !g.used);
    if (g8) {
      g8.used = true;
      tieUnusedGateInputsToGnd(g8, 2);
      return {
        inputPins: [
          makePinKey(g8.slotId, g8.inputPins[0]),
          makePinKey(g8.slotId, g8.inputPins[1]),
        ],
        outputPin: makePinKey(g8.slotId, g8.outputPin),
        desc: `${g8.slotId} (${g8.moduleCode}): G${g8.gateIndex} (NOT na NOR8)`,
      };
    }
    return null;
  };

  const allocSwitchOrButton = (preferButton: boolean) => {
    const primary = preferButton ? pool.buttonsY : pool.switchesX;
    const secondary = preferButton ? pool.switchesX : pool.buttonsY;
    const hit = primary.find((s) => !s.used) ?? secondary.find((s) => !s.used);
    if (!hit) return null;
    hit.used = true;
    return hit;
  };

  // Track bindings from Digital netId -> SL-1 driver/sink PinKeys
  interface NetBinding {
    drivers: { pinKey: PinKey; sourceLabel: string }[];
    sinks: { pinKey: PinKey; targetLabel: string }[];
  }
  const netBindings = new Map<string, NetBinding>();
  const getBinding = (netId: string): NetBinding => {
    let b = netBindings.get(netId);
    if (!b) {
      b = { drivers: [], sinks: [] };
      netBindings.set(netId, b);
    }
    return b;
  };

  const bindDriver = (elId: string, digPin: string, sl1PinKey: PinKey, sourceLabel: string) => {
    const netId = parsed.pinToNet[`${elId}:${digPin}`];
    if (!netId) return;
    getBinding(netId).drivers.push({ pinKey: sl1PinKey, sourceLabel });
  };

  const bindSink = (elId: string, digPin: string, sl1PinKey: PinKey, targetLabel: string) => {
    const netId = parsed.pinToNet[`${elId}:${digPin}`];
    if (!netId) return;
    getBinding(netId).sinks.push({ pinKey: sl1PinKey, targetLabel });
  };

  // Bind a gate input pin, inserting an inverter automatically if flagged in `invertedInputs`
  const bindGateInput = (
    el: DigElement,
    digPin: string,
    targetSl1PinKey: PinKey,
    targetLabel: string
  ) => {
    if (!el.invertedInputs.includes(digPin)) {
      bindSink(el.id, digPin, targetSl1PinKey, targetLabel);
      return;
    }
    const inv = allocInverter();
    if (!inv) {
      missingItems.push({
        code: 'INVERTED_SIGNAL',
        title: `Brak bramki dla negacji wejścia ${digPin} w ${formatElLabel(el)}`,
        detail: `Wejście ${digPin} wymaga zanegowania, ale brak wolnej bramki NAND/NOR na inwerter.`,
      });
      manualConnections.push({
        reason: `Wejście ${digPin} jest zanegowane w pliku .dig`,
        sourceLabel: formatElLabel(el),
        suggestion: `Wepnij zanegowane wyjście (~Xi) z modułu 01 lub dodatkowy inwerter do ${targetSl1PinKey}.`,
      });
      return;
    }
    for (const invIn of inv.inputPins) {
      bindSink(el.id, digPin, invIn, `${inv.desc} (inwerter ${digPin})`);
    }
    wireBuilder.connect(inv.outputPin, targetSl1PinKey);
  };

  const tieUnusedGateInputsToGnd = (gate: GateUnit, usedCount: number) => {
    for (let i = usedCount; i < gate.inputPins.length; i++) {
      if (pool.gndPin) {
        wireBuilder.connect(pool.gndPin, makePinKey(gate.slotId, gate.inputPins[i]), 'black');
      }
    }
  };

  const primaryVccPin = pool.vccPins[0] ?? null;

  // Map every flattened element from Digital to SL-1 resources
  for (const el of parsed.elements) {
    const label = formatElLabel(el);

    if (el.elementName.toLowerCase().endsWith('.dig')) {
      manualConnections.push({
        reason: 'Podukład nie został spłaszczony (brak pliku lub zbyt złożony)',
        sourceLabel: label,
        suggestion: 'Wgraj brakujący plik podukładu razem z głównym schematem albo połącz jego piny ręcznie.',
      });
      continue;
    }

    const icModule = isDirect74xxIc(el.elementName);
    if (icModule) {
      const slot = nextSlots.find((s) => s.moduleCode === icModule);
      if (slot) {
        mappedItems.push({
          elementId: el.id,
          elementName: el.elementName,
          label: el.label,
          moduleCode: icModule,
          slotId: slot.slotId,
          targetSummary: `${slot.slotId} (${icModule})`,
          note: 'Rozpoznano układ 74xx — sprawdź i zepnij piny ręcznie.',
        });
        manualConnections.push({
          reason: `Bezpośredni układ ${el.elementName} wymaga weryfikacji kolejności nóżek`,
          sourceLabel: label,
          suggestion: `Połącz piny układu na module ${icModule} (slot ${slot.slotId}).`,
        });
      }
      continue;
    }

    switch (el.elementName) {
      case 'In':
      case 'Button': {
        const sw = allocSwitchOrButton(el.elementName === 'Button');
        if (!sw) {
          missingItems.push({
            code: 'INPUT_LIMIT',
            moduleCode: '01',
            title: `Przekroczony limit wejść na module 01: ${label}`,
            detail: 'Moduł 01 ma 10 przełączników bistabilnych (X0–X9) i 3 przyciski (Y0–Y2).',
          });
          manualConnections.push({
            reason: 'Brak wolnego zadajnika na module 01',
            sourceLabel: label,
            suggestion: 'Współdziel istniejący przełącznik lub podepnij źródło ręcznie.',
          });
          break;
        }
        const pk = makePinKey(sw.slotId, sw.pin);
        bindDriver(el.id, 'OUT', pk, `${label} → ${sw.name}`);
        mappedItems.push({
          elementId: el.id,
          elementName: el.elementName,
          label: el.label,
          moduleCode: '01',
          slotId: sw.slotId,
          targetSummary: `${sw.slotId} (01): ${sw.name}`,
        });
        break;
      }

      case 'Clock': {
        if (!pool.clkPin) {
          manualConnections.push({
            reason: 'Brak modułu 01 z generatorem 1 Hz',
            sourceLabel: label,
            suggestion: 'Dodaj moduł 01 i podepnij wyjście f = 1 Hz.',
          });
          break;
        }
        bindDriver(el.id, 'OUT', pool.clkPin, `${label} → CLK 1 Hz`);
        mappedItems.push({
          elementId: el.id,
          elementName: el.elementName,
          label: el.label,
          moduleCode: '01',
          slotId: pool.module01Slot!,
          targetSummary: `${pool.module01Slot} (01): f = 1 Hz`,
          note: 'Uruchom generator przełącznikiem na module 01.',
        });
        break;
      }

      case 'Ground': {
        if (!pool.gndPin) break;
        bindDriver(el.id, 'OUT', pool.gndPin, '0 log (GND)');
        mappedItems.push({
          elementId: el.id,
          elementName: el.elementName,
          label: el.label,
          moduleCode: '01',
          slotId: pool.module01Slot!,
          targetSummary: `${pool.module01Slot} (01): 0 log`,
        });
        break;
      }

      case 'VDD': {
        if (!primaryVccPin) {
          manualConnections.push({
            reason: 'Brak modułu 16 z szyną +5V / 1 log',
            sourceLabel: label,
            suggestion: 'Dodaj moduł 16 lub zostaw wejście TTL niepodpięte (=1).',
          });
          break;
        }
        const vccSlot = primaryVccPin.split(':')[0];
        bindDriver(el.id, 'OUT', primaryVccPin, '+5V / 1 log');
        mappedItems.push({
          elementId: el.id,
          elementName: el.elementName,
          label: el.label,
          moduleCode: '16',
          slotId: vccSlot,
          targetSummary: `${vccSlot} (16): 1 log`,
        });
        break;
      }

      case 'Const': {
        const bit = getConstBit(el);
        if (bit === 0) {
          if (pool.gndPin) {
            bindDriver(el.id, 'OUT', pool.gndPin, `${label} (stałe 0)`);
            mappedItems.push({
              elementId: el.id,
              elementName: el.elementName,
              label: el.label,
              moduleCode: '01',
              slotId: pool.module01Slot!,
              targetSummary: `${pool.module01Slot} (01): 0 log`,
            });
          }
        } else if (primaryVccPin) {
          const vccSlot = primaryVccPin.split(':')[0];
          bindDriver(el.id, 'OUT', primaryVccPin, `${label} (stałe 1)`);
          mappedItems.push({
            elementId: el.id,
            elementName: el.elementName,
            label: el.label,
            moduleCode: '16',
            slotId: vccSlot,
            targetSummary: `${vccSlot} (16): 1 log`,
          });
        } else {
          manualConnections.push({
            reason: 'Brak modułu 16 z szyną 1 log dla stałej Const=1',
            sourceLabel: label,
            suggestion: 'Wejścia TTL niepodpięte mają domyślnie stan 1.',
          });
        }
        break;
      }

      case 'Out':
      case 'LED':
      case 'Probe': {
        const ind = pool.indicators.find((x) => !x.used);
        if (!ind) {
          missingItems.push({
            code: 'OUTPUT_LIMIT',
            moduleCode: '16',
            title: `Brak wolnej diody wskaźnikowej dla: ${label}`,
            detail: 'Wszystkie diody A–H na dostępnych modułach 16 są już zajęte.',
          });
          manualConnections.push({
            reason: 'Brak wolnego wskaźnika LED na module 16',
            sourceLabel: label,
            suggestion: 'Dodaj kolejny moduł 16 lub obserwuj LED bezpośrednio na wyjściu bramki.',
          });
          break;
        }
        ind.used = true;
        bindSink(el.id, 'IN', makePinKey(ind.slotId, ind.pin), `${label} → LED ${ind.label}`);
        mappedItems.push({
          elementId: el.id,
          elementName: el.elementName,
          label: el.label,
          moduleCode: '16',
          slotId: ind.slotId,
          targetSummary: `${ind.slotId} (16): LED ${ind.label}`,
        });
        break;
      }

      case 'Not': {
        const inv = allocInverter();
        if (!inv) {
          manualConnections.push({
            reason: 'Brak wolnej bramki NAND/NOR na inwerter NOT',
            sourceLabel: label,
            suggestion: 'Dodaj moduł 02 (NAND) lub użyj zanegowanego wyjścia ~Xi.',
          });
          break;
        }
        for (const inPk of inv.inputPins) {
          bindSink(el.id, 'In_1', inPk, inv.desc);
        }
        bindDriver(el.id, 'out', inv.outputPin, inv.desc);
        const [invSlot, invPin] = inv.outputPin.split(':');
        const invCode = nextSlots.find((s) => s.slotId === invSlot)?.moduleCode ?? '02';
        mappedItems.push({
          elementId: el.id,
          elementName: el.elementName,
          label: el.label,
          moduleCode: invCode,
          slotId: invSlot,
          targetSummary: inv.desc,
          note: invPin.startsWith('G') ? 'Realizacja NOT z wykorzystaniem bramki.' : undefined,
        });
        break;
      }

      case 'NAnd': {
        const nIn = el.inputCount ?? 2;
        const gate = allocNand(nIn);
        if (!gate) {
          manualConnections.push({
            reason: `Brak wolnej bramki NAND ${nIn}-wej.`,
            sourceLabel: label,
            suggestion: 'Dodaj moduł 02 lub 04 w oknie Konfiguruj sloty.',
          });
          break;
        }
        const useCount = Math.min(nIn, gate.inputPins.length);
        for (let i = 0; i < useCount; i++) {
          bindGateInput(
            el,
            `In_${i + 1}`,
            makePinKey(gate.slotId, gate.inputPins[i]),
            `${gate.slotId}: G${gate.gateIndex}_${gate.inputPins[i].split('_')[1]}`
          );
        }
        bindDriver(el.id, 'out', makePinKey(gate.slotId, gate.outputPin), `${label} → ${gate.slotId}:G${gate.gateIndex}`);
        mappedItems.push({
          elementId: el.id,
          elementName: el.elementName,
          label: el.label,
          moduleCode: gate.moduleCode,
          slotId: gate.slotId,
          targetSummary: `${gate.slotId} (${gate.moduleCode}): G${gate.gateIndex}`,
          note:
            gate.inputPins.length > nIn
              ? 'Nieużyte wejścia NAND wiszą jako TTL=1.'
              : undefined,
        });
        break;
      }

      case 'And': {
        const nIn = el.inputCount ?? 2;
        const gate = allocNand(nIn);
        const inv = allocInverter();
        if (!gate || !inv) {
          manualConnections.push({
            reason: `Brak wolnych bramek NAND do złożenia AND ${nIn}-wej.`,
            sourceLabel: label,
            suggestion: 'SL-1 realizuje AND jako NAND + NOT (potrzeba 2 bramek NAND).',
          });
          break;
        }
        const useCount = Math.min(nIn, gate.inputPins.length);
        for (let i = 0; i < useCount; i++) {
          bindGateInput(
            el,
            `In_${i + 1}`,
            makePinKey(gate.slotId, gate.inputPins[i]),
            `${gate.slotId}: G${gate.gateIndex}_${gate.inputPins[i].split('_')[1]}`
          );
        }
        const stage1Out = makePinKey(gate.slotId, gate.outputPin);
        for (const invIn of inv.inputPins) {
          wireBuilder.connect(stage1Out, invIn);
        }
        bindDriver(el.id, 'out', inv.outputPin, `${label} (NAND+NOT)`);
        mappedItems.push({
          elementId: el.id,
          elementName: el.elementName,
          label: el.label,
          moduleCode: gate.moduleCode,
          slotId: gate.slotId,
          targetSummary: `${gate.slotId} (${gate.moduleCode}): G${gate.gateIndex} + NOT`,
          note: 'AND zrealizowano jako NAND + inwerter.',
        });
        break;
      }

      case 'NOr': {
        const nIn = el.inputCount ?? 2;
        if (nIn <= 3) {
          // Module 03 is OR (no negation bubble), so 2/3-input NOR uses OR (03) + inverter (02/05)
          const alloc = allocNor(nIn);
          const inv = allocInverter();
          if (!alloc || !inv) {
            manualConnections.push({
              reason: `Brak wolnych bramek do złożenia NOR ${nIn}-wej.`,
              sourceLabel: label,
              suggestion: 'Moduł 03 zawiera bramki OR — NOR 2/3-wej. wymaga OR + NOT.',
            });
            break;
          }
          const { gate, needsGndTie } = alloc;
          const useCount = Math.min(nIn, gate.inputPins.length);
          for (let i = 0; i < useCount; i++) {
            bindGateInput(
              el,
              `In_${i + 1}`,
              makePinKey(gate.slotId, gate.inputPins[i]),
              `${gate.slotId}: G${gate.gateIndex}_${gate.inputPins[i].split('_')[1]}`
            );
          }
          if (needsGndTie) tieUnusedGateInputsToGnd(gate, useCount);
          const stage1Out = makePinKey(gate.slotId, gate.outputPin);
          for (const invIn of inv.inputPins) {
            wireBuilder.connect(stage1Out, invIn);
          }
          bindDriver(el.id, 'out', inv.outputPin, `${label} (OR+NOT)`);
          mappedItems.push({
            elementId: el.id,
            elementName: el.elementName,
            label: el.label,
            moduleCode: gate.moduleCode,
            slotId: gate.slotId,
            targetSummary: `${gate.slotId} (${gate.moduleCode}): G${gate.gateIndex} + NOT`,
            note: 'NOR zrealizowano jako OR (03) + inwerter.',
          });
          break;
        }
        const g8 = pool.nor4.find((g) => !g.used);
        if (!g8) {
          manualConnections.push({
            reason: `Brak wolnej bramki NOR ${nIn}-wej.`,
            sourceLabel: label,
            suggestion: 'Dodaj moduł 05 (NOR 8-wej.) w oknie Konfiguruj sloty.',
          });
          break;
        }
        g8.used = true;
        const useCount = Math.min(nIn, g8.inputPins.length);
        for (let i = 0; i < useCount; i++) {
          bindGateInput(
            el,
            `In_${i + 1}`,
            makePinKey(g8.slotId, g8.inputPins[i]),
            `${g8.slotId}: G${g8.gateIndex}_${g8.inputPins[i].split('_')[1]}`
          );
        }
        if (useCount < g8.inputPins.length) tieUnusedGateInputsToGnd(g8, useCount);
        bindDriver(el.id, 'out', makePinKey(g8.slotId, g8.outputPin), `${label} → ${g8.slotId}:G${g8.gateIndex}`);
        mappedItems.push({
          elementId: el.id,
          elementName: el.elementName,
          label: el.label,
          moduleCode: g8.moduleCode,
          slotId: g8.slotId,
          targetSummary: `${g8.slotId} (${g8.moduleCode}): G${g8.gateIndex}`,
          note: useCount < g8.inputPins.length ? 'Nieużyte wejścia NOR8 spięto do 0 log.' : undefined,
        });
        break;
      }

      case 'Or': {
        const nIn = el.inputCount ?? 2;
        if (nIn <= 3) {
          // Module 03 natively implements OR (no inverter needed)
          const alloc = allocNor(nIn);
          if (!alloc) {
            manualConnections.push({
              reason: `Brak wolnej bramki OR ${nIn}-wej.`,
              sourceLabel: label,
              suggestion: 'Dodaj moduł 03 (OR) w oknie Konfiguruj sloty.',
            });
            break;
          }
          const { gate, needsGndTie } = alloc;
          const useCount = Math.min(nIn, gate.inputPins.length);
          for (let i = 0; i < useCount; i++) {
            bindGateInput(
              el,
              `In_${i + 1}`,
              makePinKey(gate.slotId, gate.inputPins[i]),
              `${gate.slotId}: G${gate.gateIndex}_${gate.inputPins[i].split('_')[1]}`
            );
          }
          if (needsGndTie) tieUnusedGateInputsToGnd(gate, useCount);
          bindDriver(el.id, 'out', makePinKey(gate.slotId, gate.outputPin), `${label} → ${gate.slotId}:G${gate.gateIndex}`);
          mappedItems.push({
            elementId: el.id,
            elementName: el.elementName,
            label: el.label,
            moduleCode: gate.moduleCode,
            slotId: gate.slotId,
            targetSummary: `${gate.slotId} (${gate.moduleCode}): G${gate.gateIndex}`,
            note: needsGndTie ? 'Nieużyte wejścia OR spięto do 0 log.' : undefined,
          });
          break;
        }
        const g8 = pool.nor4.find((g) => !g.used);
        const inv = allocInverter();
        if (!g8 || !inv) {
          manualConnections.push({
            reason: `Brak wolnych bramek do złożenia OR ${nIn}-wej.`,
            sourceLabel: label,
            suggestion: 'SL-1 realizuje OR >3-wej. jako NOR8 (05) + NOT.',
          });
          break;
        }
        g8.used = true;
        const useCount = Math.min(nIn, g8.inputPins.length);
        for (let i = 0; i < useCount; i++) {
          bindGateInput(
            el,
            `In_${i + 1}`,
            makePinKey(g8.slotId, g8.inputPins[i]),
            `${g8.slotId}: G${g8.gateIndex}_${g8.inputPins[i].split('_')[1]}`
          );
        }
        if (useCount < g8.inputPins.length) tieUnusedGateInputsToGnd(g8, useCount);
        const stage1Out = makePinKey(g8.slotId, g8.outputPin);
        for (const invIn of inv.inputPins) {
          wireBuilder.connect(stage1Out, invIn);
        }
        bindDriver(el.id, 'out', inv.outputPin, `${label} (NOR8+NOT)`);
        mappedItems.push({
          elementId: el.id,
          elementName: el.elementName,
          label: el.label,
          moduleCode: g8.moduleCode,
          slotId: g8.slotId,
          targetSummary: `${g8.slotId} (${g8.moduleCode}): G${g8.gateIndex} + NOT`,
          note: 'OR >3-wej. zrealizowano jako NOR8 (05) + inwerter.',
        });
        break;
      }

      case 'XOr':
      case 'XNOr': {
        const wantXnor = el.elementName === 'XNOr';
        const nativePool = wantXnor ? pool.xnor2 : pool.xor2;
        const altPool = wantXnor ? pool.xor2 : pool.xnor2;
        const nativeGate = nativePool.find((x) => !x.used);
        const g = nativeGate ?? altPool.find((x) => !x.used);
        const needsInvert = !nativeGate;
        if (!g) {
          manualConnections.push({
            reason: `Brak wolnej bramki ${wantXnor ? 'XNOR' : 'XOR'} dla ${label}`,
            sourceLabel: label,
            suggestion: 'Dodaj moduł 06 w konfiguracji slotów.',
          });
          break;
        }
        g.used = true;
        bindGateInput(el, 'In_1', makePinKey(g.slotId, g.inputPins[0]), `${g.slotId}:G${g.gateIndex}_A`);
        bindGateInput(el, 'In_2', makePinKey(g.slotId, g.inputPins[1]), `${g.slotId}:G${g.gateIndex}_B`);
        const gateOut = makePinKey(g.slotId, g.outputPin);

        if (needsInvert) {
          const inv = allocInverter();
          if (!inv) {
            manualConnections.push({
              reason: `Brak bramki na inwerter dla ${label} (${wantXnor ? 'XNOR' : 'XOR'})`,
              sourceLabel: label,
              suggestion: `Podepnij wyjście ${gateOut} przez inwerter NAND/NOR.`,
            });
            break;
          }
          for (const invIn of inv.inputPins) {
            wireBuilder.connect(gateOut, invIn);
          }
          bindDriver(el.id, 'out', inv.outputPin, `${label} (${wantXnor ? 'XOR' : 'XNOR'}+NOT)`);
          mappedItems.push({
            elementId: el.id,
            elementName: el.elementName,
            label: el.label,
            moduleCode: '06',
            slotId: g.slotId,
            targetSummary: `${g.slotId} (06): G${g.gateIndex} + NOT`,
            note: `${wantXnor ? 'XNOR' : 'XOR'} zrealizowano jako ${wantXnor ? 'XOR' : 'XNOR'} + inwerter.`,
          });
        } else {
          bindDriver(el.id, 'out', gateOut, `${label} → ${g.slotId}:G${g.gateIndex}`);
          mappedItems.push({
            elementId: el.id,
            elementName: el.elementName,
            label: el.label,
            moduleCode: '06',
            slotId: g.slotId,
            targetSummary: `${g.slotId} (06): G${g.gateIndex}`,
          });
        }
        break;
      }

      case 'RS_FF':
      case 'RS_FF_AS': {
        const gA = allocNand(2);
        const gB = allocNand(2);
        if (!gA || !gB) {
          manualConnections.push({
            reason: `Brak 2 bramek NAND do złożenia przerzutnika RS (${label})`,
            sourceLabel: label,
            suggestion: 'Dodaj moduł 02 (NAND) i zepnij skrzyżowany zatrzask RS.',
          });
          break;
        }
        const aIn0 = makePinKey(gA.slotId, gA.inputPins[0]);
        const aIn1 = makePinKey(gA.slotId, gA.inputPins[1]);
        const aOut = makePinKey(gA.slotId, gA.outputPin);
        const bIn0 = makePinKey(gB.slotId, gB.inputPins[0]);
        const bIn1 = makePinKey(gB.slotId, gB.inputPins[1]);
        const bOut = makePinKey(gB.slotId, gB.outputPin);

        // Cross-couple NAND latch: Q = NAND(~S, ~Q), ~Q = NAND(~R, Q)
        wireBuilder.connect(aOut, bIn0);
        wireBuilder.connect(bOut, aIn1);

        bindSink(el.id, 'S', aIn0, `${gA.slotId}:G${gA.gateIndex}_A (~S)`);
        bindSink(el.id, 'R', bIn1, `${gB.slotId}:G${gB.gateIndex}_B (~R)`);
        bindDriver(el.id, 'Q', aOut, `${label} Q`);
        bindDriver(el.id, '~Q', bOut, `${label} ~Q`);

        mappedItems.push({
          elementId: el.id,
          elementName: el.elementName,
          label: el.label,
          moduleCode: gA.moduleCode,
          slotId: gA.slotId,
          targetSummary: `${gA.slotId} (02): G${gA.gateIndex} + ${gB.slotId}:G${gB.gateIndex}`,
          note: 'Zatrzask RS na 2 bramkach NAND (wejścia ~S, ~R aktywne stanem 0).',
        });
        if (el.elementName === 'RS_FF') {
          manualConnections.push({
            reason: 'Zegarowy RS_FF został uproszczony do asynchronicznego zatrzasku RS na bramkach NAND',
            sourceLabel: label,
            suggestion: 'Dodaj bramki sterujące zegarem C ręcznie, jeśli układ wymaga synchronizacji zboczem/poziomem.',
          });
        }
        break;
      }

      case 'JK_FF':
      case 'JK_FF_AS': {
        const ff = pool.ffJK.find((x) => !x.used);
        if (!ff) {
          manualConnections.push({
            reason: `Brak wolnego przerzutnika JK (${label})`,
            sourceLabel: label,
            suggestion: 'Dodaj moduł 07 w oknie Konfiguruj sloty.',
          });
          break;
        }
        ff.used = true;
        bindSink(el.id, 'J', makePinKey(ff.slotId, `${ff.ff}_J`), `${ff.slotId}:${ff.ff}_J`);
        bindSink(el.id, 'K', makePinKey(ff.slotId, `${ff.ff}_K`), `${ff.slotId}:${ff.ff}_K`);
        bindSink(el.id, 'C', makePinKey(ff.slotId, `${ff.ff}_C`), `${ff.slotId}:${ff.ff}_C`);
        if (el.elementName === 'JK_FF_AS') {
          bindSink(el.id, 'Set', makePinKey(ff.slotId, `${ff.ff}_S`), `${ff.slotId}:${ff.ff}_~S`);
          bindSink(el.id, 'Clr', makePinKey(ff.slotId, `${ff.ff}_R`), `${ff.slotId}:${ff.ff}_~R`);
          manualConnections.push({
            reason: `Wejścia Set/Clr w Digital są zwykle aktywne stanem 1, a na SL-1 (~S, ~R) stanem 0`,
            sourceLabel: `${label} (${ff.slotId}:${ff.ff})`,
            suggestion: 'Jeśli schemat podaje aktywną 1 na Set/Clr, odwróć sygnał (~Xi lub NOT).',
          });
        }
        bindDriver(el.id, 'Q', makePinKey(ff.slotId, `${ff.ff}_Q`), `${label} Q`);
        bindDriver(el.id, '~Q', makePinKey(ff.slotId, `${ff.ff}_NQ`), `${label} ~Q`);
        mappedItems.push({
          elementId: el.id,
          elementName: el.elementName,
          label: el.label,
          moduleCode: '07',
          slotId: ff.slotId,
          targetSummary: `${ff.slotId} (07): ${ff.ff}`,
        });
        break;
      }

      case 'T_FF': {
        const ff = pool.ffT.find((x) => !x.used);
        if (!ff) {
          manualConnections.push({
            reason: `Brak wolnego przerzutnika T (${label})`,
            sourceLabel: label,
            suggestion: 'Dodaj moduł 08 w oknie Konfiguruj sloty.',
          });
          break;
        }
        ff.used = true;
        if (el.attributes.withEnable === true) {
          bindSink(el.id, 'T', makePinKey(ff.slotId, `${ff.ff}_T`), `${ff.slotId}:${ff.ff}_T`);
        }
        bindSink(el.id, 'C', makePinKey(ff.slotId, `${ff.ff}_C`), `${ff.slotId}:${ff.ff}_C`);
        bindDriver(el.id, 'Q', makePinKey(ff.slotId, `${ff.ff}_Q`), `${label} Q`);
        bindDriver(el.id, '~Q', makePinKey(ff.slotId, `${ff.ff}_NQ`), `${label} ~Q`);
        mappedItems.push({
          elementId: el.id,
          elementName: el.elementName,
          label: el.label,
          moduleCode: '08',
          slotId: ff.slotId,
          targetSummary: `${ff.slotId} (08): ${ff.ff}`,
          note:
            el.attributes.withEnable === true
              ? undefined
              : 'Wejście T niepodpięte (=1 TTL — tryb toggle na zboczu C).',
        });
        break;
      }

      case 'D_FF':
      case 'D_FF_AS': {
        const ff = pool.ffD.find((x) => !x.used);
        if (!ff) {
          manualConnections.push({
            reason: `Brak wolnego przerzutnika D (${label})`,
            sourceLabel: label,
            suggestion: 'Dodaj moduł 09 w oknie Konfiguruj sloty.',
          });
          break;
        }
        ff.used = true;
        bindSink(el.id, 'D', makePinKey(ff.slotId, `${ff.ff}_D`), `${ff.slotId}:${ff.ff}_D`);
        bindSink(el.id, 'C', makePinKey(ff.slotId, `${ff.ff}_C`), `${ff.slotId}:${ff.ff}_C`);
        if (el.elementName === 'D_FF_AS') {
          bindSink(el.id, 'Set', makePinKey(ff.slotId, `${ff.ff}_S`), `${ff.slotId}:${ff.ff}_~S`);
          bindSink(el.id, 'Clr', makePinKey(ff.slotId, `${ff.ff}_R`), `${ff.slotId}:${ff.ff}_~R`);
          manualConnections.push({
            reason: 'Wejścia ~S i ~R w module 09 są aktywne stanem niskim 0',
            sourceLabel: `${label} (${ff.slotId}:${ff.ff})`,
            suggestion: 'Zweryfikuj polaryzację sygnałów Set/Clr.',
          });
        }
        bindDriver(el.id, 'Q', makePinKey(ff.slotId, `${ff.ff}_Q`), `${label} Q`);
        bindDriver(el.id, '~Q', makePinKey(ff.slotId, `${ff.ff}_NQ`), `${label} ~Q`);
        mappedItems.push({
          elementId: el.id,
          elementName: el.elementName,
          label: el.label,
          moduleCode: '09',
          slotId: ff.slotId,
          targetSummary: `${ff.slotId} (09): ${ff.ff}`,
        });
        break;
      }

      case 'Multiplexer': {
        const m = pool.mux10.find((x) => !x.used);
        if (!m) {
          manualConnections.push({
            reason: 'Brak wolnego modułu 10 (MUX 16:1 / 74150)',
            sourceLabel: label,
            suggestion: 'Dodaj moduł 10 w konfiguracji slotów.',
          });
          break;
        }
        m.used = true;
        if (pool.gndPin) {
          wireBuilder.connect(pool.gndPin, makePinKey(m.slotId, 'NS'), 'black');
        }
        for (let i = 0; i < 16; i++) {
          bindSink(el.id, `I${i}`, makePinKey(m.slotId, `I${i}`), `${m.slotId}:I${i}`);
        }
        bindSink(el.id, 'sel', makePinKey(m.slotId, 'A0'), `${m.slotId}:A0`);
        bindDriver(el.id, 'out', makePinKey(m.slotId, 'NY'), `${label} ~Y`);
        mappedItems.push({
          elementId: el.id,
          elementName: el.elementName,
          label: el.label,
          moduleCode: '10',
          slotId: m.slotId,
          targetSummary: `${m.slotId} (10): MUX 16:1`,
          note: 'Strob ~S spięto do 0 log; wyjście ~Y jest zanegowane (74150).',
        });
        manualConnections.push({
          reason: 'Wyjście 74150 (~Y) jest zanegowane; wielobitowe linie adresowe A1–A3 wymagają rozbicia',
          sourceLabel: `${label} (${m.slotId})`,
          suggestion: `Sprawdź adres A0–A3 oraz ewentualną negację ~Y (${m.slotId}:NY).`,
        });
        break;
      }

      case 'Demultiplexer':
      case 'Decoder': {
        const m = pool.demux11.find((x) => !x.used);
        if (!m) {
          manualConnections.push({
            reason: 'Brak wolnego modułu 11 (DEMUX 1:16 / 74154)',
            sourceLabel: label,
            suggestion: 'Dodaj moduł 11 w konfiguracji slotów.',
          });
          break;
        }
        m.used = true;
        if (pool.gndPin) {
          wireBuilder.connect(pool.gndPin, makePinKey(m.slotId, 'NG1'), 'black');
          wireBuilder.connect(pool.gndPin, makePinKey(m.slotId, 'NG2'), 'black');
        }
        bindSink(el.id, 'sel', makePinKey(m.slotId, 'A0'), `${m.slotId}:A0`);
        if (el.elementName === 'Demultiplexer') {
          manualConnections.push({
            reason: 'Wejście danych DEMUX na SL-1 (74154) podaje się na bramki ~G1/~G2 (aktywne 0)',
            sourceLabel: `${label} (${m.slotId})`,
            suggestion: `Podepnij sygnał danych/zezwolenia do ${m.slotId}:NG1 lub NG2 zamiast masy.`,
          });
        }
        for (let i = 0; i < 16; i++) {
          bindDriver(el.id, `out_${i}`, makePinKey(m.slotId, `NY${i}`), `${label} ~Y${i}`);
        }
        mappedItems.push({
          elementId: el.id,
          elementName: el.elementName,
          label: el.label,
          moduleCode: '11',
          slotId: m.slotId,
          targetSummary: `${m.slotId} (11): DEMUX 1:16`,
          note: 'Wyjścia ~Y0..~Y15 są aktywne stanem niskim (0).',
        });
        break;
      }

      case 'Comparator': {
        const m = pool.comp12.find((x) => !x.used);
        if (!m) {
          manualConnections.push({
            reason: 'Brak wolnego modułu 12 (Komparator 7485)',
            sourceLabel: label,
            suggestion: 'Dodaj moduł 12 w konfiguracji slotów.',
          });
          break;
        }
        m.used = true;
        if (pool.gndPin) {
          wireBuilder.connect(pool.gndPin, makePinKey(m.slotId, 'IN_GT'), 'black');
          wireBuilder.connect(pool.gndPin, makePinKey(m.slotId, 'IN_LT'), 'black');
        }
        if (primaryVccPin) {
          wireBuilder.connect(primaryVccPin, makePinKey(m.slotId, 'IN_EQ'), 'red');
        }
        bindSink(el.id, 'a', makePinKey(m.slotId, 'A0'), `${m.slotId}:A0`);
        bindSink(el.id, 'b', makePinKey(m.slotId, 'B0'), `${m.slotId}:B0`);
        bindDriver(el.id, '>', makePinKey(m.slotId, 'OUT_GT'), `${label} A>B`);
        bindDriver(el.id, '=', makePinKey(m.slotId, 'OUT_EQ'), `${label} A=B`);
        bindDriver(el.id, '<', makePinKey(m.slotId, 'OUT_LT'), `${label} A<B`);
        mappedItems.push({
          elementId: el.id,
          elementName: el.elementName,
          label: el.label,
          moduleCode: '12',
          slotId: m.slotId,
          targetSummary: `${m.slotId} (12): Komparator 7485`,
          note: 'Wejścia kaskadowe: A=B → 1 log, A>B i A<B → 0 log.',
        });
        if (el.bits > 1) {
          manualConnections.push({
            reason: `Komparator w .dig ma szyny ${el.bits}-bitowe`,
            sourceLabel: `${label} (${m.slotId})`,
            suggestion: 'Podepnij ręcznie pozostałe bity A1–A3 oraz B1–B3.',
          });
        }
        break;
      }

      case 'Add': {
        const m = pool.adder14.find((x) => !x.used);
        if (!m) {
          manualConnections.push({
            reason: 'Brak wolnego modułu 14 (Sumator 7483)',
            sourceLabel: label,
            suggestion: 'Dodaj moduł 14 w konfiguracji slotów.',
          });
          break;
        }
        m.used = true;
        const ciNetId = parsed.pinToNet[`${el.id}:c_i`];
        const ciNet = ciNetId ? parsed.nets.find((n) => n.netId === ciNetId) : undefined;
        const ciConnected = Boolean(ciNet && (ciNet.pins.length > 1 || ciNet.tunnels.length > 0));
        if (ciConnected) {
          bindSink(el.id, 'c_i', makePinKey(m.slotId, 'C0'), `${m.slotId}:C0`);
        } else if (pool.gndPin) {
          wireBuilder.connect(pool.gndPin, makePinKey(m.slotId, 'C0'), 'black');
        }
        bindSink(el.id, 'a', makePinKey(m.slotId, 'A0'), `${m.slotId}:A0`);
        bindSink(el.id, 'b', makePinKey(m.slotId, 'B0'), `${m.slotId}:B0`);
        bindDriver(el.id, 's', makePinKey(m.slotId, 'S0'), `${label} S0`);
        bindDriver(el.id, 'c_o', makePinKey(m.slotId, 'C4'), `${label} C4`);
        mappedItems.push({
          elementId: el.id,
          elementName: el.elementName,
          label: el.label,
          moduleCode: '14',
          slotId: m.slotId,
          targetSummary: `${m.slotId} (14): Sumator 7483`,
        });
        if (el.bits > 1) {
          manualConnections.push({
            reason: `Sumator w .dig ma szyny ${el.bits}-bitowe`,
            sourceLabel: `${label} (${m.slotId})`,
            suggestion: 'Podepnij ręcznie pozostałe bity A1–A3, B1–B3 oraz wyjścia S1–S3.',
          });
        }
        break;
      }

      case 'RAMSinglePort': {
        const m = pool.ram13.find((x) => !x.used);
        if (!m) {
          manualConnections.push({
            reason: 'Brak wolnego modułu 13 (RAM 7489)',
            sourceLabel: label,
            suggestion: 'Dodaj moduł 13 w konfiguracji slotów.',
          });
          break;
        }
        m.used = true;
        mappedItems.push({
          elementId: el.id,
          elementName: el.elementName,
          label: el.label,
          moduleCode: '13',
          slotId: m.slotId,
          targetSummary: `${m.slotId} (13): RAM 7489`,
          note: 'Wymaga ręcznego spięcia ~ME, ~WE, A0–A3, D1–D4 (wyjścia ~Q zanegowane).',
        });
        manualConnections.push({
          reason: 'Model RAMSinglePort z Digital różni się sterowaniem (str/ld/C) od 7489 (~ME/~WE)',
          sourceLabel: `${label} (${m.slotId})`,
          suggestion: 'Podepnij adres A0–A3, dane D1–D4, ~ME, ~WE oraz wyjścia ~Q1–~Q4 ręcznie.',
        });
        break;
      }

      case 'Seven-Seg-Hex': {
        const m = pool.display15.find((x) => !x.used);
        if (!m) {
          manualConnections.push({
            reason: 'Brak wolnego modułu 15 (Wyświetlacz 7-segm.)',
            sourceLabel: label,
            suggestion: 'Dodaj moduł 15 w konfiguracji slotów.',
          });
          break;
        }
        m.used = true;
        bindSink(el.id, 'd', makePinKey(m.slotId, 'SEG_A'), `${m.slotId}:SEG_A`);
        mappedItems.push({
          elementId: el.id,
          elementName: el.elementName,
          label: el.label,
          moduleCode: '15',
          slotId: m.slotId,
          targetSummary: `${m.slotId} (15): Dekoder 16/7-segm.`,
          note: 'Podepnij ręcznie bity B, C, D jeśli wejście d było 4-bitową szyną.',
        });
        manualConnections.push({
          reason: 'Wejście d wyświetlacza Seven-Seg-Hex jest 4-bitowe',
          sourceLabel: `${label} (${m.slotId})`,
          suggestion: `Zmapowano bit LSB (A); podepnij bity B, C, D do ${m.slotId}:SEG_B..SEG_D.`,
        });
        break;
      }

      default: {
        missingItems.push({
          code: 'UNSUPPORTED_ELEMENT',
          title: `Nieobsługiwany element: ${el.elementName}`,
          detail: `Element ${label} nie ma bezpośredniego odpowiednika na tablicy SL-1.`,
        });
        manualConnections.push({
          reason: `Brak mapowania dla typu ${el.elementName}`,
          sourceLabel: label,
          suggestion: 'Zamień element ręcznie na odpowiednik z modułów 01–16.',
        });
        break;
      }
    }
  }

  // Generate wires per Digital electrical net (guarding strictly against multi-driver shorts!)
  for (const [netId, binding] of netBindings.entries()) {
    const uniqueDrivers = new Map<PinKey, string>();
    for (const d of binding.drivers) {
      if (!uniqueDrivers.has(d.pinKey)) uniqueDrivers.set(d.pinKey, d.sourceLabel);
    }
    const driverList = Array.from(uniqueDrivers.entries());
    const sinkList = Array.from(new Set(binding.sinks.map((s) => s.pinKey)));

    if (driverList.length === 0) continue;

    if (driverList.length > 1) {
      missingItems.push({
        code: 'DRIVER_CONFLICT',
        title: `Wykryto konflikt źródeł w sieci ${netId}`,
        detail: `Połączono ze sobą ${driverList.length} wyjścia (${driverList.map((d) => d[1]).join(', ')}). Nie wpięto tych kabli, aby uniknąć zwarcia (ZWARCIE).`,
      });
      manualConnections.push({
        reason: 'Konflikt wielu wyjść na jednym węźle (ryzyko zwarcia na SL-1)',
        sourceLabel: driverList.map((d) => d[1]).join(' / '),
        suggestion: 'Rozdziel sygnały lub usuń nadmiarowe źródło ze schematu.',
      });
      continue;
    }

    const [driverPin] = driverList[0];
    wireBuilder.fanOut(driverPin, sinkList);
  }

  // Verify no accidental short circuit was introduced by generated wiring
  const sanityControls = createDefaultModule01Controls();
  const sanityState = createInitialEngineState(nextSlots);
  const { snapshot } = stepSimulation(nextSlots, wireBuilder.wires, sanityControls, sanityState);

  const widths = computeRowWidths(nextSlots);

  return {
    parsed,
    autoLayoutEnabled: autoLayout,
    previousSlots,
    nextSlots,
    slotChanges,
    moduleDemand,
    availableModules,
    mappedItems,
    missingItems,
    manualConnections,
    wires: wireBuilder.wires,
    hasShortAfterMapping: snapshot.hasShort,
    stats: {
      totalElements: parsed.elements.length,
      mappedElements: mappedItems.length,
      wireCount: wireBuilder.wires.length,
      changedSlots: slotChanges.length,
      missingCount: missingItems.length,
      manualCount: manualConnections.length,
      topRowWidth: widths.topRowWidth,
      bottomModulesWidth: widths.bottomModulesWidth,
      leftPanelWidth: widths.leftPanelWidth,
    },
  };
}
