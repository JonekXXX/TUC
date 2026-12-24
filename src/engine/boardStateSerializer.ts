import { ALL_MODULE_CODES, isValidJackId } from './moduleSpecs.ts';
import { createDefaultModule01Controls, createInitialEngineState } from './simulator.ts';
import type {
  AuxiliaryPanelControls,
  Bit,
  EngineRuntimeState,
  FlipFlopRuntimeState,
  Module01Controls,
  Module15SwitchState,
  Module16SwitchState,
  SlotDefinition,
  Wire,
  WireColorId,
} from './types.ts';

const VALID_WIRE_COLORS = new Set<WireColorId>([
  'red',
  'black',
  'blue',
  'green',
  'yellow',
  'white',
  'orange',
]);

export interface SerializedBoardState {
  app?: string;
  version: number;
  exportedAt?: string;
  slots: SlotDefinition[];
  wires: Wire[];
  switches: Record<string, boolean>;
  clockRunning: boolean;
  clockLevel: Bit;
  activeWireColor: WireColorId;
  wireOpacity: number;
  auxControls: AuxiliaryPanelControls;
  runtimeState: EngineRuntimeState;
}

export interface ParsedBoardState {
  slots: SlotDefinition[];
  wires: Wire[];
  controls: Module01Controls;
  activeWireColor: WireColorId;
  wireOpacity: number;
  auxControls: AuxiliaryPanelControls;
  runtimeState: EngineRuntimeState;
}

export function isValidSlotList(slots: unknown): slots is SlotDefinition[] {
  if (!Array.isArray(slots) || slots.length === 0) return false;
  const seenIds = new Set<string>();
  for (const s of slots) {
    if (!s || typeof s !== 'object') return false;
    if (typeof s.slotId !== 'string' || s.slotId.trim() === '') return false;
    if (seenIds.has(s.slotId)) return false;
    if (s.row !== 'top' && s.row !== 'bottom') return false;
    if (typeof s.index !== 'number' || !Number.isInteger(s.index) || s.index < 0) return false;
    if (!ALL_MODULE_CODES.includes(s.moduleCode)) return false;
    seenIds.add(s.slotId);
  }
  return true;
}

function isBit(v: unknown): v is Bit {
  return v === 0 || v === 1;
}

function sanitizeAuxControls(raw: unknown): AuxiliaryPanelControls {
  const result: AuxiliaryPanelControls = { module15: {}, module16: {} };
  if (!raw || typeof raw !== 'object') return result;
  const obj = raw as Record<string, unknown>;

  if (obj.module15 && typeof obj.module15 === 'object') {
    for (const [slotId, entry] of Object.entries(obj.module15 as Record<string, unknown>)) {
      if (!entry || typeof entry !== 'object') continue;
      const e = entry as Partial<Module15SwitchState>;
      result.module15[slotId] = {
        segAlwaysOn: typeof e.segAlwaysOn === 'boolean' ? e.segAlwaysOn : true,
        matAlwaysOn: typeof e.matAlwaysOn === 'boolean' ? e.matAlwaysOn : true,
      };
    }
  }

  if (obj.module16 && typeof obj.module16 === 'object') {
    for (const [slotId, entry] of Object.entries(obj.module16 as Record<string, unknown>)) {
      if (!entry || typeof entry !== 'object') continue;
      const e = entry as Partial<Module16SwitchState>;
      result.module16[slotId] = {
        ghPulseMode: typeof e.ghPulseMode === 'boolean' ? e.ghPulseMode : false,
      };
    }
  }

  return result;
}

function sanitizeRuntimeState(raw: unknown, slots: SlotDefinition[]): EngineRuntimeState {
  const fallback = createInitialEngineState(slots);
  if (!raw || typeof raw !== 'object') return fallback;
  const obj = raw as Record<string, unknown>;

  const lastOutputValues: Record<string, Bit> = {};
  if (obj.lastOutputValues && typeof obj.lastOutputValues === 'object') {
    for (const [k, v] of Object.entries(obj.lastOutputValues as Record<string, unknown>)) {
      if (isBit(v)) lastOutputValues[k] = v;
    }
  }

  const flipFlops: Record<string, FlipFlopRuntimeState> = { ...fallback.flipFlops };
  if (obj.flipFlops && typeof obj.flipFlops === 'object') {
    for (const [k, v] of Object.entries(obj.flipFlops as Record<string, unknown>)) {
      if (!v || typeof v !== 'object' || !(k in fallback.flipFlops)) continue;
      const ff = v as Partial<FlipFlopRuntimeState>;
      if (isBit(ff.q) && isBit(ff.nq) && isBit(ff.prevClock)) {
        flipFlops[k] = { q: ff.q, nq: ff.nq, prevClock: ff.prevClock };
      }
    }
  }

  const ramMemory: Record<string, [Bit, Bit, Bit, Bit][]> = { ...fallback.ramMemory };
  if (obj.ramMemory && typeof obj.ramMemory === 'object') {
    for (const [slotId, mem] of Object.entries(obj.ramMemory as Record<string, unknown>)) {
      if (!Array.isArray(mem) || mem.length !== 16 || !(slotId in fallback.ramMemory)) continue;
      const validWords = mem.every(
        (word) => Array.isArray(word) && word.length === 4 && word.every(isBit)
      );
      if (validWords) {
        ramMemory[slotId] = mem.map((word) => [word[0], word[1], word[2], word[3]] as [Bit, Bit, Bit, Bit]);
      }
    }
  }

  return { lastOutputValues, flipFlops, ramMemory };
}

export function serializeBoardState(input: {
  slots: SlotDefinition[];
  wires: Wire[];
  controls: Module01Controls;
  activeWireColor: WireColorId;
  wireOpacity: number;
  auxControls: AuxiliaryPanelControls;
  runtimeState: EngineRuntimeState;
  includeMetadata?: boolean;
}): SerializedBoardState {
  const payload: SerializedBoardState = {
    version: 4,
    slots: input.slots.map((s) => ({ ...s })),
    wires: input.wires.map((w) => ({ ...w })),
    switches: { ...input.controls.switches },
    clockRunning: input.controls.clockRunning,
    clockLevel: input.controls.clockLevel,
    activeWireColor: input.activeWireColor,
    wireOpacity: Math.max(0.2, Math.min(1, input.wireOpacity)),
    auxControls: {
      module15: Object.fromEntries(
        Object.entries(input.auxControls.module15).map(([k, v]) => [k, { ...v }])
      ),
      module16: Object.fromEntries(
        Object.entries(input.auxControls.module16).map(([k, v]) => [k, { ...v }])
      ),
    },
    runtimeState: {
      lastOutputValues: { ...input.runtimeState.lastOutputValues },
      flipFlops: Object.fromEntries(
        Object.entries(input.runtimeState.flipFlops).map(([k, v]) => [k, { ...v }])
      ),
      ramMemory: Object.fromEntries(
        Object.entries(input.runtimeState.ramMemory).map(([k, mem]) => [
          k,
          mem.map((word) => [...word] as [Bit, Bit, Bit, Bit]),
        ])
      ),
    },
  };
  if (input.includeMetadata) {
    payload.app = 'SL-1 Symulator (LIPOR / JAPAL)';
    payload.exportedAt = new Date().toISOString();
  }
  return payload;
}

export function parseBoardState(raw: unknown): ParsedBoardState | null {
  if (!raw || typeof raw !== 'object') return null;
  const parsed = raw as Record<string, unknown>;
  if (!isValidSlotList(parsed.slots)) return null;

  const slots = parsed.slots.map((s) => ({ ...s }));
  const wires: Wire[] = Array.isArray(parsed.wires)
    ? parsed.wires
        .filter(
          (w): w is Wire =>
            Boolean(w) &&
            typeof w === 'object' &&
            typeof (w as Wire).id === 'string' &&
            isValidJackId(slots, (w as Wire).fromJackId) &&
            isValidJackId(slots, (w as Wire).toJackId)
        )
        .map((w) => ({
          id: w.id,
          fromJackId: w.fromJackId,
          toJackId: w.toJackId,
          color: VALID_WIRE_COLORS.has(w.color) ? w.color : 'red',
        }))
    : [];

  const controls = createDefaultModule01Controls();
  if (parsed.switches && typeof parsed.switches === 'object') {
    const sw = parsed.switches as Record<string, unknown>;
    for (let i = 0; i < 10; i++) {
      const k = `X${i}`;
      if (typeof sw[k] === 'boolean') controls.switches[k] = sw[k];
    }
  }
  if (typeof parsed.clockRunning === 'boolean') {
    controls.clockRunning = parsed.clockRunning;
  }
  if (isBit(parsed.clockLevel)) {
    controls.clockLevel = parsed.clockLevel;
  }

  const activeWireColor: WireColorId =
    typeof parsed.activeWireColor === 'string' &&
    VALID_WIRE_COLORS.has(parsed.activeWireColor as WireColorId)
      ? (parsed.activeWireColor as WireColorId)
      : 'red';
  const wireOpacity =
    typeof parsed.wireOpacity === 'number' && Number.isFinite(parsed.wireOpacity)
      ? Math.max(0.2, Math.min(1, parsed.wireOpacity))
      : 0.9;

  const auxControls = sanitizeAuxControls(parsed.auxControls);
  const runtimeState = sanitizeRuntimeState(parsed.runtimeState, slots);

  return {
    slots,
    wires,
    controls,
    activeWireColor,
    wireOpacity,
    auxControls,
    runtimeState,
  };
}
