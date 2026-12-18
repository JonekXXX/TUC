import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { Board, type BoardHandle } from './components/Board.tsx';
import { SlotConfigModal } from './components/SlotConfigModal.tsx';
import { Toolbar } from './components/Toolbar.tsx';
import {
  ALL_MODULE_CODES,
  DEFAULT_STATION_2_SLOTS,
  DEFAULT_STATION_3_SLOTS,
  isValidJackId,
} from './engine/moduleSpecs.ts';
import { buildNetlist } from './engine/netlist.ts';
import {
  createDefaultModule01Controls,
  createInitialEngineState,
  stepSimulation,
} from './engine/simulator.ts';
import type {
  Bit,
  EngineRuntimeState,
  JackId,
  Module01Controls,
  SimulationSnapshot,
  SlotDefinition,
  Wire,
  WireColorId,
} from './engine/types.ts';

const STORAGE_KEY = 'sl1-simulator-state-v3';
const MAX_HISTORY = 50;

interface HistoryEntry {
  slots: SlotDefinition[];
  stationNumber: string;
  wires: Wire[];
}

interface AppState {
  slots: SlotDefinition[];
  stationNumber: string;
  wires: Wire[];
  controls: Module01Controls;
  runtimeState: EngineRuntimeState;
  snapshot: SimulationSnapshot;
  history: HistoryEntry[];
}

type AppAction =
  | { type: 'TOGGLE_SWITCH'; switchId: string }
  | { type: 'SET_BUTTON'; buttonId: string; pressed: boolean }
  | { type: 'TOGGLE_CLOCK' }
  | { type: 'TICK_CLOCK' }
  | { type: 'ADD_WIRE'; fromJackId: JackId; toJackId: JackId; color: WireColorId }
  | { type: 'DELETE_WIRE'; wireId: string }
  | { type: 'CLEAR_WIRES' }
  | { type: 'APPLY_SLOTS'; slots: SlotDefinition[]; stationNumber: string }
  | { type: 'SELECT_PRESET'; preset: 'station3' | 'station2' }
  | {
      type: 'IMPORT_STATE';
      slots: SlotDefinition[];
      stationNumber: string;
      wires: Wire[];
      controls: Module01Controls;
    }
  | { type: 'UNDO' };

function slotsMatch(a: SlotDefinition[], b: SlotDefinition[]): boolean {
  return (
    a.length === b.length &&
    a.every((s, idx) => s.slotId === b[idx].slotId && s.moduleCode === b[idx].moduleCode)
  );
}

function pushHistory(history: HistoryEntry[], state: AppState): HistoryEntry[] {
  const entry: HistoryEntry = {
    slots: state.slots.map((s) => ({ ...s })),
    stationNumber: state.stationNumber,
    wires: state.wires.map((w) => ({ ...w })),
  };
  const next = [...history, entry];
  return next.length > MAX_HISTORY ? next.slice(next.length - MAX_HISTORY) : next;
}

function withSimStep(
  state: AppState,
  nextSlots: SlotDefinition[],
  nextStationNumber: string,
  nextWires: Wire[],
  nextControls: Module01Controls,
  nextHistory: HistoryEntry[]
): AppState {
  const { snapshot, nextRuntimeState } = stepSimulation(
    nextSlots,
    nextWires,
    nextControls,
    state.runtimeState
  );
  return {
    slots: nextSlots,
    stationNumber: nextStationNumber,
    wires: nextWires,
    controls: nextControls,
    runtimeState: nextRuntimeState,
    snapshot,
    history: nextHistory,
  };
}

function filterValidWiresForSlots(
  prevSlots: SlotDefinition[],
  nextSlots: SlotDefinition[],
  wires: Wire[]
): Wire[] {
  const changedSlotIds = new Set(
    nextSlots
      .filter((ns) => {
        const old = prevSlots.find((os) => os.slotId === ns.slotId);
        return !old || old.moduleCode !== ns.moduleCode;
      })
      .map((s) => s.slotId)
  );
  return wires.filter((w) => {
    const fromSlot = w.fromJackId.split(':')[0];
    const toSlot = w.toJackId.split(':')[0];
    if (changedSlotIds.has(fromSlot) || changedSlotIds.has(toSlot)) return false;
    return isValidJackId(nextSlots, w.fromJackId) && isValidJackId(nextSlots, w.toJackId);
  });
}

function appReducer(state: AppState, action: AppAction): AppState {
  switch (action.type) {
    case 'TOGGLE_SWITCH': {
      const nextControls: Module01Controls = {
        ...state.controls,
        switches: {
          ...state.controls.switches,
          [action.switchId]: !state.controls.switches[action.switchId],
        },
      };
      return withSimStep(
        state,
        state.slots,
        state.stationNumber,
        state.wires,
        nextControls,
        state.history
      );
    }

    case 'SET_BUTTON': {
      if (Boolean(state.controls.buttons[action.buttonId]) === action.pressed) {
        return state;
      }
      const nextControls: Module01Controls = {
        ...state.controls,
        buttons: {
          ...state.controls.buttons,
          [action.buttonId]: action.pressed,
        },
      };
      return withSimStep(
        state,
        state.slots,
        state.stationNumber,
        state.wires,
        nextControls,
        state.history
      );
    }

    case 'TOGGLE_CLOCK': {
      const running = !state.controls.clockRunning;
      const nextControls: Module01Controls = {
        ...state.controls,
        clockRunning: running,
        clockLevel: running ? state.controls.clockLevel : 0,
      };
      return withSimStep(
        state,
        state.slots,
        state.stationNumber,
        state.wires,
        nextControls,
        state.history
      );
    }

    case 'TICK_CLOCK': {
      if (!state.controls.clockRunning) return state;
      const nextLevel: Bit = state.controls.clockLevel === 0 ? 1 : 0;
      const nextControls: Module01Controls = {
        ...state.controls,
        clockLevel: nextLevel,
      };
      return withSimStep(
        state,
        state.slots,
        state.stationNumber,
        state.wires,
        nextControls,
        state.history
      );
    }

    case 'ADD_WIRE': {
      const duplicate = state.wires.some(
        (w) =>
          (w.fromJackId === action.fromJackId && w.toJackId === action.toJackId) ||
          (w.fromJackId === action.toJackId && w.toJackId === action.fromJackId)
      );
      if (duplicate) return state;

      const newWire: Wire = {
        id: `w-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        fromJackId: action.fromJackId,
        toJackId: action.toJackId,
        color: action.color,
      };
      const nextWires = [...state.wires, newWire];
      return withSimStep(
        state,
        state.slots,
        state.stationNumber,
        nextWires,
        state.controls,
        pushHistory(state.history, state)
      );
    }

    case 'DELETE_WIRE': {
      const nextWires = state.wires.filter((w) => w.id !== action.wireId);
      if (nextWires.length === state.wires.length) return state;
      return withSimStep(
        state,
        state.slots,
        state.stationNumber,
        nextWires,
        state.controls,
        pushHistory(state.history, state)
      );
    }

    case 'CLEAR_WIRES': {
      if (state.wires.length === 0) return state;
      return withSimStep(
        state,
        state.slots,
        state.stationNumber,
        [],
        state.controls,
        pushHistory(state.history, state)
      );
    }

    case 'APPLY_SLOTS': {
      const nextWires = filterValidWiresForSlots(state.slots, action.slots, state.wires);
      return withSimStep(
        state,
        action.slots,
        action.stationNumber,
        nextWires,
        state.controls,
        pushHistory(state.history, state)
      );
    }

    case 'SELECT_PRESET': {
      const nextSlots =
        action.preset === 'station3'
          ? DEFAULT_STATION_3_SLOTS.map((s) => ({ ...s }))
          : DEFAULT_STATION_2_SLOTS.map((s) => ({ ...s }));
      const nextStationNumber = action.preset === 'station3' ? '3' : '2';
      const nextWires = filterValidWiresForSlots(state.slots, nextSlots, state.wires);
      return withSimStep(
        state,
        nextSlots,
        nextStationNumber,
        nextWires,
        state.controls,
        pushHistory(state.history, state)
      );
    }

    case 'IMPORT_STATE': {
      const freshRuntime = createInitialEngineState(action.slots);
      const { snapshot, nextRuntimeState } = stepSimulation(
        action.slots,
        action.wires,
        action.controls,
        freshRuntime
      );
      return {
        slots: action.slots,
        stationNumber: action.stationNumber,
        wires: action.wires,
        controls: action.controls,
        runtimeState: nextRuntimeState,
        snapshot,
        history: pushHistory(state.history, state),
      };
    }

    case 'UNDO': {
      if (state.history.length === 0) return state;
      const prev = state.history[state.history.length - 1];
      const nextHistory = state.history.slice(0, -1);
      return withSimStep(
        state,
        prev.slots,
        prev.stationNumber,
        prev.wires,
        state.controls,
        nextHistory
      );
    }
  }
}

function isValidSlotList(slots: unknown): slots is SlotDefinition[] {
  if (!Array.isArray(slots) || slots.length === 0) return false;
  return slots.every(
    (s) =>
      s &&
      typeof s === 'object' &&
      typeof s.slotId === 'string' &&
      (s.row === 'top' || s.row === 'bottom') &&
      typeof s.index === 'number' &&
      ALL_MODULE_CODES.includes(s.moduleCode)
  );
}

function buildInitialAppState(): {
  initialState: AppState;
  initialColor: WireColorId;
  initialOpacity: number;
} {
  let slots = DEFAULT_STATION_3_SLOTS.map((s) => ({ ...s }));
  let stationNumber = '3';
  let wires: Wire[] = [];
  let controls = createDefaultModule01Controls();
  let initialColor: WireColorId = 'red';
  let initialOpacity = 0.9;

  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (isValidSlotList(parsed.slots)) {
        slots = parsed.slots;
      }
      if (typeof parsed.stationNumber === 'string') {
        stationNumber = parsed.stationNumber;
      }
      if (Array.isArray(parsed.wires)) {
        wires = parsed.wires.filter(
          (w: Wire) =>
            w &&
            typeof w.id === 'string' &&
            isValidJackId(slots, w.fromJackId) &&
            isValidJackId(slots, w.toJackId)
        );
      }
      if (parsed.switches && typeof parsed.switches === 'object') {
        for (let i = 0; i < 10; i++) {
          const k = `X${i}`;
          if (typeof parsed.switches[k] === 'boolean') {
            controls.switches[k] = parsed.switches[k];
          }
        }
      }
      if (typeof parsed.clockRunning === 'boolean') {
        controls.clockRunning = parsed.clockRunning;
      }
      if (typeof parsed.activeWireColor === 'string') {
        initialColor = parsed.activeWireColor as WireColorId;
      }
      if (typeof parsed.wireOpacity === 'number') {
        initialOpacity = Math.max(0.2, Math.min(1, parsed.wireOpacity));
      }
    }
  } catch {
    // Fallback cleanly to defaults if localStorage is malformed
  }

  const runtime0 = createInitialEngineState(slots);
  const { snapshot, nextRuntimeState } = stepSimulation(slots, wires, controls, runtime0);

  return {
    initialState: {
      slots,
      stationNumber,
      wires,
      controls,
      runtimeState: nextRuntimeState,
      snapshot,
      history: [],
    },
    initialColor,
    initialOpacity,
  };
}

export function App() {
  const boot = useMemo(() => buildInitialAppState(), []);
  const [state, dispatch] = useReducer(appReducer, boot.initialState);
  const [activeWireColor, setActiveWireColor] = useState<WireColorId>(boot.initialColor);
  const [wireOpacity, setWireOpacity] = useState<number>(boot.initialOpacity);
  const [deleteMode, setDeleteMode] = useState(false);
  const [slotModalOpen, setSlotModalOpen] = useState(false);
  const [zoom, setZoom] = useState(0.85);
  const [importError, setImportError] = useState<string | null>(null);

  const boardRef = useRef<BoardHandle | null>(null);

  const activePreset: 'station3' | 'station2' | 'custom' = useMemo(() => {
    if (slotsMatch(state.slots, DEFAULT_STATION_3_SLOTS) && state.stationNumber === '3') {
      return 'station3';
    }
    if (slotsMatch(state.slots, DEFAULT_STATION_2_SLOTS) && state.stationNumber === '2') {
      return 'station2';
    }
    return 'custom';
  }, [state.slots, state.stationNumber]);

  // Build wireToNet map cleanly for wire highlighting
  const wireToNet = useMemo(
    () => buildNetlist(state.slots, state.wires).wireToNet,
    [state.slots, state.wires]
  );

  // 1 Hz square wave clock (500ms half-period)
  useEffect(() => {
    if (!state.controls.clockRunning) return;
    const timer = window.setInterval(() => {
      dispatch({ type: 'TICK_CLOCK' });
    }, 500);
    return () => window.clearInterval(timer);
  }, [state.controls.clockRunning]);

  // Auto-save to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          version: 3,
          slots: state.slots,
          stationNumber: state.stationNumber,
          wires: state.wires,
          switches: state.controls.switches,
          clockRunning: state.controls.clockRunning,
          activeWireColor,
          wireOpacity,
        })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [
    activeWireColor,
    state.controls.clockRunning,
    state.controls.switches,
    state.slots,
    state.stationNumber,
    state.wires,
    wireOpacity,
  ]);

  // Global keyboard shortcuts: Ctrl/Cmd+Z undo, Esc exits delete mode/modal
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        dispatch({ type: 'UNDO' });
      } else if (e.key === 'Escape') {
        setDeleteMode(false);
        setSlotModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleToggleSwitch = useCallback((switchId: string) => {
    dispatch({ type: 'TOGGLE_SWITCH', switchId });
  }, []);

  const handleSetButton = useCallback((buttonId: string, pressed: boolean) => {
    dispatch({ type: 'SET_BUTTON', buttonId, pressed });
  }, []);

  const handleToggleClock = useCallback(() => {
    dispatch({ type: 'TOGGLE_CLOCK' });
  }, []);

  const handleAddWire = useCallback(
    (fromJackId: JackId, toJackId: JackId) => {
      dispatch({ type: 'ADD_WIRE', fromJackId, toJackId, color: activeWireColor });
    },
    [activeWireColor]
  );

  const handleDeleteWire = useCallback((wireId: string) => {
    dispatch({ type: 'DELETE_WIRE', wireId });
  }, []);

  const handleExportJson = useCallback(() => {
    const payload = {
      app: 'SL-1 Symulator (LIPOR / JAPAL)',
      version: 3,
      exportedAt: new Date().toISOString(),
      slots: state.slots,
      stationNumber: state.stationNumber,
      wires: state.wires,
      switches: state.controls.switches,
      clockRunning: state.controls.clockRunning,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'sl1-symulator.json';
    a.click();
    URL.revokeObjectURL(url);
  }, [
    state.controls.clockRunning,
    state.controls.switches,
    state.slots,
    state.stationNumber,
    state.wires,
  ]);

  const handleImportJson = useCallback((jsonText: string) => {
    try {
      const parsed = JSON.parse(jsonText);
      if (!isValidSlotList(parsed.slots)) {
        setImportError('Nieprawidłowy format pliku JSON: brak poprawnej listy slotów.');
        return;
      }
      const nextSlots = parsed.slots;
      const nextStationNumber =
        typeof parsed.stationNumber === 'string'
          ? parsed.stationNumber
          : slotsMatch(nextSlots, DEFAULT_STATION_2_SLOTS)
            ? '2'
            : '3';
      const nextWires: Wire[] = Array.isArray(parsed.wires)
        ? parsed.wires.filter(
            (w: Wire) =>
              w &&
              typeof w.id === 'string' &&
              isValidJackId(nextSlots, w.fromJackId) &&
              isValidJackId(nextSlots, w.toJackId)
          )
        : [];
      const nextControls = createDefaultModule01Controls();
      if (parsed.switches && typeof parsed.switches === 'object') {
        for (let i = 0; i < 10; i++) {
          const k = `X${i}`;
          if (typeof parsed.switches[k] === 'boolean') {
            nextControls.switches[k] = parsed.switches[k];
          }
        }
      }
      if (typeof parsed.clockRunning === 'boolean') {
        nextControls.clockRunning = parsed.clockRunning;
      }
      dispatch({
        type: 'IMPORT_STATE',
        slots: nextSlots,
        stationNumber: nextStationNumber,
        wires: nextWires,
        controls: nextControls,
      });
      setImportError(null);
    } catch {
      setImportError('Nie udało się wczytać pliku JSON.');
    }
  }, []);

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-zinc-950 text-zinc-100">
      <Toolbar
        activePreset={activePreset}
        onSelectPreset={(preset) => dispatch({ type: 'SELECT_PRESET', preset })}
        activeWireColor={activeWireColor}
        onSelectWireColor={setActiveWireColor}
        wireOpacity={wireOpacity}
        onWireOpacityChange={setWireOpacity}
        deleteMode={deleteMode}
        onToggleDeleteMode={() => setDeleteMode((d) => !d)}
        canUndo={state.history.length > 0}
        onUndo={() => dispatch({ type: 'UNDO' })}
        wireCount={state.wires.length}
        onClearWires={() => dispatch({ type: 'CLEAR_WIRES' })}
        onOpenSlotConfig={() => setSlotModalOpen(true)}
        onExportJson={handleExportJson}
        onImportJson={handleImportJson}
        zoom={zoom}
        onZoomIn={() => boardRef.current?.zoomBy(1.15)}
        onZoomOut={() => boardRef.current?.zoomBy(1 / 1.15)}
        onFitToScreen={() => boardRef.current?.fitToScreen()}
        hasShort={state.snapshot.hasShort}
      />

      {importError && (
        <div className="flex items-center justify-between bg-red-950/90 px-4 py-1.5 text-xs text-red-200 border-b border-red-700">
          <span>{importError}</span>
          <button
            type="button"
            onClick={() => setImportError(null)}
            className="ml-4 underline hover:text-white"
          >
            Zamknij
          </button>
        </div>
      )}

      <Board
        ref={boardRef}
        slots={state.slots}
        stationNumber={state.stationNumber}
        wires={state.wires}
        snapshot={state.snapshot}
        wireToNet={wireToNet}
        controls={state.controls}
        activeWireColor={activeWireColor}
        wireOpacity={wireOpacity}
        deleteMode={deleteMode}
        zoom={zoom}
        onZoomChange={setZoom}
        onToggleSwitch={handleToggleSwitch}
        onSetButton={handleSetButton}
        onToggleClock={handleToggleClock}
        onAddWire={handleAddWire}
        onDeleteWire={handleDeleteWire}
      />

      {slotModalOpen && (
        <SlotConfigModal
          isOpen={slotModalOpen}
          slots={state.slots}
          stationNumber={state.stationNumber}
          onClose={() => setSlotModalOpen(false)}
          onApply={(nextSlots, nextStationNumber) => {
            dispatch({ type: 'APPLY_SLOTS', slots: nextSlots, stationNumber: nextStationNumber });
            setSlotModalOpen(false);
          }}
        />
      )}
    </div>
  );
}

export default App;
