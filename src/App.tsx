import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { Board, type BoardHandle } from './components/Board.tsx';
import { DigImportModal } from './components/DigImportModal.tsx';
import { SlotConfigModal } from './components/SlotConfigModal.tsx';
import { Toolbar } from './components/Toolbar.tsx';
import {
  parseBoardState,
  serializeBoardState,
} from './engine/boardStateSerializer.ts';
import { mapDigCircuitToSL1, type DigImportPlan } from './engine/digMapper.ts';
import { parseDigCircuit } from './engine/digParser.ts';
import {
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
  AuxiliaryPanelControls,
  Bit,
  EngineRuntimeState,
  JackId,
  Module01Controls,
  SimulationSnapshot,
  SlotDefinition,
  Wire,
  WireColorId,
} from './engine/types.ts';

const STORAGE_KEY = 'sl1-simulator-state-v4';
const MAX_HISTORY = 50;

interface HistoryEntry {
  slots: SlotDefinition[];
  wires: Wire[];
}

interface AppState {
  slots: SlotDefinition[];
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
  | { type: 'APPLY_SLOTS'; slots: SlotDefinition[] }
  | { type: 'APPLY_DIG_IMPORT'; slots: SlotDefinition[]; wires: Wire[] }
  | { type: 'RESTORE_PRE_IMPORT'; slots: SlotDefinition[]; wires: Wire[] }
  | {
      type: 'IMPORT_STATE';
      slots: SlotDefinition[];
      wires: Wire[];
      controls: Module01Controls;
      runtimeState?: EngineRuntimeState;
    }
  | { type: 'UNDO' };

function pushHistory(history: HistoryEntry[], state: AppState): HistoryEntry[] {
  const entry: HistoryEntry = {
    slots: state.slots.map((s) => ({ ...s })),
    wires: state.wires.map((w) => ({ ...w })),
  };
  const next = [...history, entry];
  return next.length > MAX_HISTORY ? next.slice(next.length - MAX_HISTORY) : next;
}

function withSimStep(
  state: AppState,
  nextSlots: SlotDefinition[],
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
      return withSimStep(state, state.slots, state.wires, nextControls, state.history);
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
      return withSimStep(state, state.slots, state.wires, nextControls, state.history);
    }

    case 'TOGGLE_CLOCK': {
      const running = !state.controls.clockRunning;
      const nextControls: Module01Controls = {
        ...state.controls,
        clockRunning: running,
        clockLevel: running ? state.controls.clockLevel : 0,
      };
      return withSimStep(state, state.slots, state.wires, nextControls, state.history);
    }

    case 'TICK_CLOCK': {
      if (!state.controls.clockRunning) return state;
      const nextLevel: Bit = state.controls.clockLevel === 0 ? 1 : 0;
      const nextControls: Module01Controls = {
        ...state.controls,
        clockLevel: nextLevel,
      };
      return withSimStep(state, state.slots, state.wires, nextControls, state.history);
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
        nextWires,
        state.controls,
        pushHistory(state.history, state)
      );
    }

    case 'APPLY_DIG_IMPORT': {
      const validWires = action.wires.filter(
        (w) => isValidJackId(action.slots, w.fromJackId) && isValidJackId(action.slots, w.toJackId)
      );
      return withSimStep(
        state,
        action.slots,
        validWires,
        state.controls,
        pushHistory(state.history, state)
      );
    }

    case 'RESTORE_PRE_IMPORT': {
      const validWires = action.wires.filter(
        (w) => isValidJackId(action.slots, w.fromJackId) && isValidJackId(action.slots, w.toJackId)
      );
      return withSimStep(
        state,
        action.slots,
        validWires,
        state.controls,
        pushHistory(state.history, state)
      );
    }

    case 'IMPORT_STATE': {
      const baseRuntime = action.runtimeState ?? createInitialEngineState(action.slots);
      const { snapshot, nextRuntimeState } = stepSimulation(
        action.slots,
        action.wires,
        action.controls,
        baseRuntime
      );
      return {
        slots: action.slots,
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
      return withSimStep(state, prev.slots, prev.wires, state.controls, nextHistory);
    }
  }
}

function buildInitialAppState(): {
  initialState: AppState;
  initialColor: WireColorId;
  initialOpacity: number;
  initialAuxControls: AuxiliaryPanelControls;
} {
  let slots = DEFAULT_STATION_3_SLOTS.map((s) => ({ ...s }));
  let wires: Wire[] = [];
  let controls = createDefaultModule01Controls();
  let initialColor: WireColorId = 'red';
  let initialOpacity = 0.9;
  let initialAuxControls: AuxiliaryPanelControls = { module15: {}, module16: {} };
  let runtime0 = createInitialEngineState(slots);

  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = parseBoardState(JSON.parse(raw));
      if (parsed) {
        slots = parsed.slots;
        wires = parsed.wires;
        controls = parsed.controls;
        initialColor = parsed.activeWireColor;
        initialOpacity = parsed.wireOpacity;
        initialAuxControls = parsed.auxControls;
        runtime0 = parsed.runtimeState;
      }
    }
  } catch {
    // Fallback cleanly to defaults if localStorage is malformed
  }

  const { snapshot, nextRuntimeState } = stepSimulation(slots, wires, controls, runtime0);

  return {
    initialState: {
      slots,
      wires,
      controls,
      runtimeState: nextRuntimeState,
      snapshot,
      history: [],
    },
    initialColor,
    initialOpacity,
    initialAuxControls,
  };
}

export function App() {
  const boot = useMemo(() => buildInitialAppState(), []);
  const [state, dispatch] = useReducer(appReducer, boot.initialState);
  const [activeWireColor, setActiveWireColor] = useState<WireColorId>(boot.initialColor);
  const [wireOpacity, setWireOpacity] = useState<number>(boot.initialOpacity);
  const [auxControls, setAuxControls] = useState<AuxiliaryPanelControls>(boot.initialAuxControls);
  const [deleteMode, setDeleteMode] = useState(false);
  const [slotModalOpen, setSlotModalOpen] = useState(false);
  const [zoom, setZoom] = useState(0.85);
  const [importError, setImportError] = useState<string | null>(null);
  const [digModalOpen, setDigModalOpen] = useState(false);
  const [digFiles, setDigFiles] = useState<{ name: string; content: string }[]>([]);
  const [digAutoLayout, setDigAutoLayout] = useState(true);
  const [digReplaceWires, setDigReplaceWires] = useState(true);
  const [preDigSnapshot, setPreDigSnapshot] = useState<{
    slots: SlotDefinition[];
    wires: Wire[];
    fileName: string;
  } | null>(null);

  const boardRef = useRef<BoardHandle | null>(null);

  const { digPlan, digParseError } = useMemo<{
    digPlan: DigImportPlan | null;
    digParseError: string | null;
  }>(() => {
    if (!digModalOpen || digFiles.length === 0) {
      return { digPlan: null, digParseError: null };
    }
    try {
      // Detect the top-level circuit (the uploaded file not referenced as a subcircuit by another file)
      const referenced = new Set<string>();
      for (const f of digFiles) {
        const matches = f.content.matchAll(/<elementName>\s*([^<]+\.dig)\s*<\/elementName>/gi);
        for (const m of matches) {
          const base = m[1].replace(/\\/g, '/').split('/').pop()?.trim().toLowerCase();
          if (base) referenced.add(base);
        }
      }
      const mainFile =
        digFiles.find((f) => !referenced.has(f.name.trim().toLowerCase())) ?? digFiles[0];
      const subcircuits: Record<string, string> = {};
      for (const f of digFiles) {
        if (f.name !== mainFile.name) {
          subcircuits[f.name] = f.content;
        }
      }
      const parsed = parseDigCircuit(mainFile.content, {
        fileName: mainFile.name,
        subcircuits,
      });
      const plan = mapDigCircuitToSL1(parsed, {
        currentSlots: state.slots,
        autoLayout: digAutoLayout,
      });
      return { digPlan: plan, digParseError: null };
    } catch (err) {
      return {
        digPlan: null,
        digParseError:
          err instanceof Error ? err.message : 'Nie udało się sparsować pliku schematu .dig.',
      };
    }
  }, [digAutoLayout, digFiles, digModalOpen, state.slots]);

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
      const payload = serializeBoardState({
        slots: state.slots,
        wires: state.wires,
        controls: state.controls,
        activeWireColor,
        wireOpacity,
        auxControls,
        runtimeState: state.runtimeState,
      });
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors
    }
  }, [
    activeWireColor,
    auxControls,
    state.controls,
    state.runtimeState,
    state.slots,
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
        setDigModalOpen(false);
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
    const payload = serializeBoardState({
      slots: state.slots,
      wires: state.wires,
      controls: state.controls,
      activeWireColor,
      wireOpacity,
      auxControls,
      runtimeState: state.runtimeState,
      includeMetadata: true,
    });
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'sl1-symulator.json';
    a.click();
    URL.revokeObjectURL(url);
  }, [activeWireColor, auxControls, state.controls, state.runtimeState, state.slots, state.wires, wireOpacity]);

  const handleImportJson = useCallback((jsonText: string) => {
    try {
      const parsed = parseBoardState(JSON.parse(jsonText));
      if (!parsed) {
        setImportError('Nieprawidłowy format pliku JSON: brak poprawnej listy slotów.');
        return;
      }
      setActiveWireColor(parsed.activeWireColor);
      setWireOpacity(parsed.wireOpacity);
      setAuxControls(parsed.auxControls);
      dispatch({
        type: 'IMPORT_STATE',
        slots: parsed.slots,
        wires: parsed.wires,
        controls: parsed.controls,
        runtimeState: parsed.runtimeState,
      });
      setImportError(null);
    } catch {
      setImportError('Nie udało się wczytać pliku JSON.');
    }
  }, []);

  const handleImportDigFiles = useCallback(
    async (fileList: FileList) => {
      try {
        const readEntries = await Promise.all(
          Array.from(fileList).map(async (f) => ({
            name: f.name,
            content: await f.text(),
          }))
        );
        setDigFiles((prev) => {
          const base = digModalOpen ? prev : [];
          const merged = new Map<string, { name: string; content: string }>();
          for (const entry of base) merged.set(entry.name.toLowerCase(), entry);
          for (const entry of readEntries) merged.set(entry.name.toLowerCase(), entry);
          return Array.from(merged.values());
        });
        setDigModalOpen(true);
        setImportError(null);
      } catch {
        setImportError('Nie udało się odczytać wybranego pliku .dig.');
      }
    },
    [digModalOpen]
  );

  const handleApplyDigImport = useCallback(() => {
    if (!digPlan) return;
    setPreDigSnapshot({
      slots: state.slots.map((s) => ({ ...s })),
      wires: state.wires.map((w) => ({ ...w })),
      fileName: digPlan.parsed.fileName,
    });
    const baseWires = digReplaceWires
      ? []
      : filterValidWiresForSlots(state.slots, digPlan.nextSlots, state.wires);
    const mergedWires = [...baseWires];
    const existingPairs = new Set(
      baseWires.flatMap((w) => [
        `${w.fromJackId}|${w.toJackId}`,
        `${w.toJackId}|${w.fromJackId}`,
      ])
    );
    for (const w of digPlan.wires) {
      const k = `${w.fromJackId}|${w.toJackId}`;
      if (!existingPairs.has(k)) {
        existingPairs.add(k);
        existingPairs.add(`${w.toJackId}|${w.fromJackId}`);
        mergedWires.push({
          ...w,
          id: `${w.id}-${Date.now().toString(36)}`,
        });
      }
    }
    dispatch({
      type: 'APPLY_DIG_IMPORT',
      slots: digPlan.nextSlots,
      wires: mergedWires,
    });
    setDigModalOpen(false);
    setDigFiles([]);
    window.setTimeout(() => boardRef.current?.fitToScreen(), 50);
  }, [digPlan, digReplaceWires, state.slots, state.wires]);

  const handleRestorePreDigImport = useCallback(() => {
    if (!preDigSnapshot) return;
    dispatch({
      type: 'RESTORE_PRE_IMPORT',
      slots: preDigSnapshot.slots,
      wires: preDigSnapshot.wires,
    });
    setPreDigSnapshot(null);
    window.setTimeout(() => boardRef.current?.fitToScreen(), 50);
  }, [preDigSnapshot]);

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-zinc-950 text-zinc-100">
      <Toolbar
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
        onImportDigFiles={handleImportDigFiles}
        zoom={zoom}
        onZoomIn={() => boardRef.current?.zoomBy(1.15)}
        onZoomOut={() => boardRef.current?.zoomBy(1 / 1.15)}
        onFitToScreen={() => boardRef.current?.fitToScreen()}
        hasShort={state.snapshot.hasShort}
      />

      {preDigSnapshot && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-sky-800/80 bg-sky-950/75 px-4 py-1.5 text-xs text-sky-100">
          <span>
            Zaimportowano schemat <span className="font-mono font-semibold">{preDigSnapshot.fileName}</span>.
            Poprzednia konfiguracja slotów i kabli jest zapisana.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleRestorePreDigImport}
              className="rounded border border-sky-500/70 bg-sky-800/70 px-2.5 py-0.5 font-semibold text-white hover:bg-sky-700"
            >
              Cofnij import .dig
            </button>
            <button
              type="button"
              onClick={() => setPreDigSnapshot(null)}
              className="text-sky-300 underline hover:text-white"
            >
              Ukryj
            </button>
          </div>
        </div>
      )}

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
        wires={state.wires}
        snapshot={state.snapshot}
        wireToNet={wireToNet}
        controls={state.controls}
        auxControls={auxControls}
        activeWireColor={activeWireColor}
        wireOpacity={wireOpacity}
        deleteMode={deleteMode}
        zoom={zoom}
        onZoomChange={setZoom}
        onToggleSwitch={handleToggleSwitch}
        onSetButton={handleSetButton}
        onToggleClock={handleToggleClock}
        onToggleDisplayBl={(slotId, section) => {
          setAuxControls((prev) => {
            const cur = prev.module15[slotId] ?? { segAlwaysOn: true, matAlwaysOn: true };
            return {
              ...prev,
              module15: {
                ...prev.module15,
                [slotId]: {
                  segAlwaysOn: section === 'seg' ? !cur.segAlwaysOn : cur.segAlwaysOn,
                  matAlwaysOn: section === 'mat' ? !cur.matAlwaysOn : cur.matAlwaysOn,
                },
              },
            };
          });
        }}
        onToggleIndGhMode={(slotId) => {
          setAuxControls((prev) => {
            const cur = prev.module16[slotId] ?? { ghPulseMode: false };
            return {
              ...prev,
              module16: {
                ...prev.module16,
                [slotId]: { ghPulseMode: !cur.ghPulseMode },
              },
            };
          });
        }}
        onAddWire={handleAddWire}
        onDeleteWire={handleDeleteWire}
      />

      {slotModalOpen && (
        <SlotConfigModal
          isOpen={slotModalOpen}
          slots={state.slots}
          onClose={() => setSlotModalOpen(false)}
          onApply={(nextSlots) => {
            dispatch({ type: 'APPLY_SLOTS', slots: nextSlots });
            setSlotModalOpen(false);
          }}
        />
      )}

      {digModalOpen && (
        <DigImportModal
          isOpen={digModalOpen}
          plan={digPlan}
          parseError={digParseError}
          selectedFileNames={digFiles.map((f) => f.name)}
          autoLayout={digAutoLayout}
          replaceWires={digReplaceWires}
          onToggleAutoLayout={setDigAutoLayout}
          onToggleReplaceWires={setDigReplaceWires}
          onPickFiles={handleImportDigFiles}
          onClose={() => {
            setDigModalOpen(false);
            setDigFiles([]);
          }}
          onApply={handleApplyDigImport}
        />
      )}
    </div>
  );
}

export default App;
