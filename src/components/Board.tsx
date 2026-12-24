import React, { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { MODULE_SPECS, parseJackId } from '../engine/moduleSpecs.ts';
import type {
  AuxiliaryPanelControls,
  JackId,
  Module01Controls,
  NetValue,
  SimulationSnapshot,
  SlotDefinition,
  Wire,
  WireColorId,
} from '../engine/types.ts';
import { ModuleRenderer } from '../modules/ModuleRenderer.tsx';
import {
  FRAME_PAD_X,
  MIDDLE_BAR_HEIGHT,
  PANEL_HEIGHT,
  computeBoardLayout,
} from '../modules/boardGeometry.ts';
import { WireLayer, computeWireBezier, distanceToWireCurve } from './WireLayer.tsx';
import { WIRE_COLOR_MAP } from './wireColors.ts';

export interface BoardHandle {
  fitToScreen: () => void;
  zoomBy: (factor: number) => void;
}

export interface BoardProps {
  slots: SlotDefinition[];
  wires: Wire[];
  snapshot: SimulationSnapshot;
  wireToNet: Record<string, string>;
  controls: Module01Controls;
  auxControls?: AuxiliaryPanelControls;
  activeWireColor: WireColorId;
  wireOpacity: number;
  deleteMode: boolean;
  zoom: number;
  onZoomChange: (zoom: number) => void;
  onToggleSwitch: (switchId: string) => void;
  onSetButton: (buttonId: string, pressed: boolean) => void;
  onToggleClock: () => void;
  onToggleDisplayBl?: (slotId: string, section: 'seg' | 'mat') => void;
  onToggleIndGhMode?: (slotId: string) => void;
  onAddWire: (fromJackId: JackId, toJackId: JackId) => void;
  onDeleteWire: (wireId: string) => void;
}

const HANDLE_HEIGHT = 46;
const FEET_HEIGHT = 36;

export const Board = React.forwardRef<BoardHandle, BoardProps>(function Board(
  {
    slots,
    wires,
    snapshot,
    wireToNet,
    controls,
    auxControls,
    activeWireColor,
    wireOpacity,
    deleteMode,
    zoom,
    onZoomChange,
    onToggleSwitch,
    onSetButton,
    onToggleClock,
    onToggleDisplayBl,
    onToggleIndGhMode,
    onAddWire,
    onDeleteWire,
  },
  ref
) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const layout = useMemo(() => computeBoardLayout(slots), [slots]);

  const totalRackWidth = layout.boardWidth;
  const totalRackHeight = layout.boardHeight + HANDLE_HEIGHT + FEET_HEIGHT;

  const [pan, setPan] = useState({ x: 32, y: 24 });
  const [spacePressed, setSpacePressed] = useState(false);
  const [shiftPressed, setShiftPressed] = useState(false);
  const [isPanning, setIsPanning] = useState(false);
  const panOriginRef = useRef<{ startClientX: number; startClientY: number; panX: number; panY: number } | null>(
    null
  );

  const [activeWireStartJackId, setActiveWireStartJackId] = useState<JackId | null>(null);
  const [cursorBoardPos, setCursorBoardPos] = useState<{ x: number; y: number } | null>(null);
  const [hoveredJackId, setHoveredJackId] = useState<JackId | null>(null);
  const [hoveredWireId, setHoveredWireId] = useState<string | null>(null);
  const [tooltipPos, setTooltipPos] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  const fitToScreen = useCallback(() => {
    const el = viewportRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const padX = 36;
    const padY = 28;
    const nextZoom = Math.max(
      0.35,
      Math.min(1.4, Math.min((rect.width - padX * 2) / totalRackWidth, (rect.height - padY * 2) / totalRackHeight))
    );
    const roundedZoom = Math.round(nextZoom * 100) / 100;
    const centeredX = (rect.width - totalRackWidth * roundedZoom) / 2;
    const centeredY = (rect.height - totalRackHeight * roundedZoom) / 2;
    onZoomChange(roundedZoom);
    setPan({ x: centeredX, y: centeredY });
  }, [onZoomChange, totalRackHeight, totalRackWidth]);

  const zoomBy = useCallback(
    (factor: number) => {
      const el = viewportRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const cx = rect.width / 2;
      const cy = rect.height / 2;
      const nextZoom = Math.max(0.35, Math.min(2.5, Math.round(zoom * factor * 100) / 100));
      const scaleRatio = nextZoom / zoom;
      setPan((p) => ({
        x: cx - (cx - p.x) * scaleRatio,
        y: cy - (cy - p.y) * scaleRatio,
      }));
      onZoomChange(nextZoom);
    },
    [onZoomChange, zoom]
  );

  useImperativeHandle(ref, () => ({ fitToScreen, zoomBy }), [fitToScreen, zoomBy]);

  // Fit board automatically on initial mount
  const didInitialFitRef = useRef(false);
  useEffect(() => {
    if (didInitialFitRef.current) return;
    didInitialFitRef.current = true;
    fitToScreen();
  }, [fitToScreen]);

  // Keyboard shortcuts: Esc cancels wire drawing, Space pans, Shift toggles quick wire delete
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActiveWireStartJackId(null);
      } else if (e.code === 'Space' && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement)) {
        e.preventDefault();
        setSpacePressed(true);
      } else if (e.key === 'Shift') {
        setShiftPressed(true);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setSpacePressed(false);
        setIsPanning(false);
        panOriginRef.current = null;
      } else if (e.key === 'Shift') {
        setShiftPressed(false);
      }
    };
    const onBlur = () => {
      setSpacePressed(false);
      setShiftPressed(false);
      setIsPanning(false);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  // Cancel active wire if its start jack disappeared (e.g. slot change)
  useEffect(() => {
    if (activeWireStartJackId && !layout.jackPositions[activeWireStartJackId]) {
      setActiveWireStartJackId(null);
    }
  }, [activeWireStartJackId, layout.jackPositions]);

  const clientToBoardCoords = useCallback(
    (clientX: number, clientY: number) => {
      const el = viewportRef.current;
      if (!el) return null;
      const rect = el.getBoundingClientRect();
      // Note the board chassis sits below HANDLE_HEIGHT inside the scaled wrapper
      const x = (clientX - rect.left - pan.x) / zoom;
      const y = (clientY - rect.top - pan.y) / zoom - HANDLE_HEIGHT;
      return { x, y };
    },
    [pan.x, pan.y, zoom]
  );

  const findNearestWireAt = useCallback(
    (bx: number, by: number): string | null => {
      let bestId: string | null = null;
      let bestDist = 9;
      for (let i = wires.length - 1; i >= 0; i--) {
        const w = wires[i];
        const from = layout.jackPositions[w.fromJackId];
        const to = layout.jackPositions[w.toJackId];
        if (!from || !to) continue;
        const bez = computeWireBezier(from.x, from.y, to.x, to.y);
        const d = distanceToWireCurve(bx, by, bez);
        if (d < bestDist) {
          bestDist = d;
          bestId = w.id;
        }
      }
      return bestId;
    },
    [layout.jackPositions, wires]
  );

  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const onNativeWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const pointerX = e.clientX - rect.left;
      const pointerY = e.clientY - rect.top;
      const currentZoom = zoomRef.current;
      const zoomFactor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
      const nextZoom = Math.max(0.35, Math.min(2.5, Math.round(currentZoom * zoomFactor * 100) / 100));
      const scaleRatio = nextZoom / currentZoom;
      setPan((p) => ({
        x: pointerX - (pointerX - p.x) * scaleRatio,
        y: pointerY - (pointerY - p.y) * scaleRatio,
      }));
      onZoomChange(nextZoom);
    };
    el.addEventListener('wheel', onNativeWheel, { passive: false });
    return () => el.removeEventListener('wheel', onNativeWheel);
  }, [onZoomChange]);

  const handlePointerDown = (e: React.PointerEvent) => {
    const startPan =
      e.button === 1 || (e.button === 0 && spacePressed) || (e.button === 0 && e.target === viewportRef.current);
    if (startPan) {
      e.preventDefault();
      setIsPanning(true);
      panOriginRef.current = {
        startClientX: e.clientX,
        startClientY: e.clientY,
        panX: pan.x,
        panY: pan.y,
      };
    }
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (isPanning && panOriginRef.current) {
      const dx = e.clientX - panOriginRef.current.startClientX;
      const dy = e.clientY - panOriginRef.current.startClientY;
      setPan({
        x: panOriginRef.current.panX + dx,
        y: panOriginRef.current.panY + dy,
      });
      return;
    }

    const pos = clientToBoardCoords(e.clientX, e.clientY);
    if (pos) {
      setCursorBoardPos(pos);
      if (!hoveredJackId && !activeWireStartJackId) {
        const nearWire = findNearestWireAt(pos.x, pos.y);
        setHoveredWireId(nearWire);
        if (nearWire) {
          setTooltipPos({ x: e.clientX, y: e.clientY });
        }
      } else if (activeWireStartJackId) {
        setHoveredWireId(null);
      }
    }
  };

  const handlePointerUp = () => {
    if (isPanning) {
      setIsPanning(false);
      panOriginRef.current = null;
    }
  };

  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    if (activeWireStartJackId) {
      setActiveWireStartJackId(null);
      return;
    }
    const pos = clientToBoardCoords(e.clientX, e.clientY);
    if (!pos) return;
    const nearWire = findNearestWireAt(pos.x, pos.y);
    if (nearWire) {
      onDeleteWire(nearWire);
      setHoveredWireId(null);
    }
  };

  const handleJackClick = useCallback(
    (jackId: JackId) => {
      if (isPanning || spacePressed) return;
      if (!activeWireStartJackId) {
        setActiveWireStartJackId(jackId);
      } else if (activeWireStartJackId === jackId) {
        setActiveWireStartJackId(null);
      } else {
        onAddWire(activeWireStartJackId, jackId);
        setActiveWireStartJackId(null);
      }
    },
    [activeWireStartJackId, isPanning, onAddWire, spacePressed]
  );

  const handleJackHover = useCallback((jackId: JackId | null, clientX: number, clientY: number) => {
    setHoveredJackId(jackId);
    if (jackId) {
      setHoveredWireId(null);
      setTooltipPos({ x: clientX, y: clientY });
    }
  }, []);

  // Determine which net should be highlighted on hover
  const highlightedNetId = useMemo(() => {
    if (hoveredJackId) {
      const parsed = parseJackId(hoveredJackId);
      if (parsed) return snapshot.pinToNet[parsed.pinKey] ?? null;
    }
    if (hoveredWireId) {
      return wireToNet[hoveredWireId] ?? null;
    }
    if (activeWireStartJackId) {
      const parsed = parseJackId(activeWireStartJackId);
      if (parsed) return snapshot.pinToNet[parsed.pinKey] ?? null;
    }
    return null;
  }, [activeWireStartJackId, hoveredJackId, hoveredWireId, snapshot.pinToNet, wireToNet]);

  // Tooltip metadata
  const tooltipInfo = useMemo(() => {
    if (hoveredJackId) {
      const j = layout.jackPositions[hoveredJackId];
      if (!j) return null;
      const slotRect = layout.slotRectMap[j.slotId];
      const spec = slotRect ? MODULE_SPECS[slotRect.slot.moduleCode] : null;
      const pinSpec = spec?.pins.find((p) => p.id === j.pinId);
      const val: NetValue = snapshot.pinValues[j.pinKey] ?? 0;
      return {
        title: `Moduł ${spec?.code ?? ''} — ${j.label}`,
        subtitle: pinSpec?.description ?? (j.direction === 'OUTPUT' ? 'Wyjście' : 'Wejście'),
        value: val,
        hint: activeWireStartJackId
          ? activeWireStartJackId === hoveredJackId
            ? 'Kliknij ponownie, aby anulować'
            : 'Kliknij, aby podłączyć przewód'
          : 'Kliknij gniazdo, aby poprowadzić kabel',
      };
    }

    if (hoveredWireId) {
      const w = wires.find((item) => item.id === hoveredWireId);
      if (!w) return null;
      const from = layout.jackPositions[w.fromJackId];
      const to = layout.jackPositions[w.toJackId];
      if (!from || !to) return null;
      const fromMod = layout.slotRectMap[from.slotId]?.slot.moduleCode ?? '';
      const toMod = layout.slotRectMap[to.slotId]?.slot.moduleCode ?? '';
      const val: NetValue = snapshot.pinValues[from.pinKey] ?? 0;
      const colorName = WIRE_COLOR_MAP[w.color]?.label ?? w.color;
      return {
        title: `Kabel (${colorName}): [${fromMod}] ${from.label} ↔ [${toMod}] ${to.label}`,
        subtitle: 'Połączenie bananowe',
        value: val,
        hint: deleteMode || shiftPressed ? 'Kliknij, aby odpiąć kabel' : 'PPM lub Shift+klik: odepnij kabel',
      };
    }

    return null;
  }, [
    activeWireStartJackId,
    deleteMode,
    hoveredJackId,
    hoveredWireId,
    layout.jackPositions,
    layout.slotRectMap,
    shiftPressed,
    snapshot.pinValues,
    wires,
  ]);

  const topFillerWidth = Math.max(0, layout.innerWidth - layout.topRowWidth);
  const bottomFillerWidth = Math.max(0, layout.innerWidth - layout.bottomRowWidth);

  return (
    <div
      ref={viewportRef}
      className="relative flex-1 w-full h-full overflow-hidden bg-zinc-900 select-none"
      style={{
        backgroundImage:
          'radial-gradient(circle at 50% 35%, #2e3138 0%, #1c1e23 70%, #141518 100%)',
        cursor: isPanning ? 'grabbing' : spacePressed ? 'grab' : deleteMode ? 'crosshair' : 'default',
      }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onContextMenu={handleContextMenu}
      onClick={() => {
        if (activeWireStartJackId) {
          setActiveWireStartJackId(null);
        }
      }}
    >
      {/* Shared SVG gradient definitions (non-display-none so url(#...) resolves in all browsers) */}
      <svg width={0} height={0} className="absolute overflow-hidden pointer-events-none" aria-hidden="true">
        <defs>
          <radialGradient id="jack-metal" cx="35%" cy="30%" r="72%">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="42%" stopColor="#dbded9" />
            <stop offset="78%" stopColor="#a0a49e" />
            <stop offset="100%" stopColor="#5e625c" />
          </radialGradient>
          <radialGradient id="jack-rim" cx="60%" cy="65%" r="70%">
            <stop offset="0%" stopColor="#f2f4f0" />
            <stop offset="52%" stopColor="#9fa39d" />
            <stop offset="85%" stopColor="#5c605a" />
            <stop offset="100%" stopColor="#3a3d38" />
          </radialGradient>
          <radialGradient id="led-red-on" cx="35%" cy="32%" r="68%">
            <stop offset="0%" stopColor="#ffbfb8" />
            <stop offset="35%" stopColor="#ff3b30" />
            <stop offset="100%" stopColor="#b91c1c" />
          </radialGradient>
          <radialGradient id="led-red-off" cx="35%" cy="32%" r="68%">
            <stop offset="0%" stopColor="#633232" />
            <stop offset="100%" stopColor="#311616" />
          </radialGradient>
          <radialGradient id="led-green-on" cx="35%" cy="32%" r="68%">
            <stop offset="0%" stopColor="#d1fae5" />
            <stop offset="38%" stopColor="#22e559" />
            <stop offset="100%" stopColor="#15803d" />
          </radialGradient>
          <radialGradient id="led-green-off" cx="35%" cy="32%" r="68%">
            <stop offset="0%" stopColor="#2f523a" />
            <stop offset="100%" stopColor="#17291c" />
          </radialGradient>
        </defs>
      </svg>

      {/* Panned & Zoomed Physical SL-1 Rack */}
      <div
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          width: totalRackWidth,
          height: totalRackHeight,
          transformOrigin: '0 0',
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
        }}
      >
        {/* Top carrying handles (left & right) matching physical SL-1 */}
        {[46, totalRackWidth - 186].map((hx, idx) => (
          <div
            key={`handle-${idx}`}
            style={{ position: 'absolute', left: hx, top: 2, width: 140, height: HANDLE_HEIGHT }}
            className="pointer-events-none"
          >
            <svg width={140} height={HANDLE_HEIGHT} viewBox="0 0 140 46">
              <path
                d="M 16 46 L 16 20 Q 16 6 32 6 L 108 6 Q 124 6 124 20 L 124 46"
                fill="none"
                stroke="#1c1d20"
                strokeWidth={14}
                strokeLinecap="round"
              />
              <path
                d="M 16 46 L 16 20 Q 16 6 32 6 L 108 6 Q 124 6 124 20 L 124 46"
                fill="none"
                stroke="#373a40"
                strokeWidth={5}
                strokeLinecap="round"
              />
              {/* Green handle insert cap */}
              <rect
                x={idx === 0 ? 11 : 113}
                y={10}
                width={16}
                height={10}
                rx={3}
                fill="#16a34a"
                stroke="#0f172a"
                strokeWidth={0.8}
              />
            </svg>
          </div>
        ))}

        {/* Brushed steel bottom stand feet */}
        {[34, totalRackWidth - 144].map((fx, idx) => (
          <div
            key={`foot-${idx}`}
            style={{
              position: 'absolute',
              left: fx,
              top: HANDLE_HEIGHT + layout.boardHeight - 2,
              width: 110,
              height: FEET_HEIGHT,
              background: 'linear-gradient(180deg, #9fa2a7 0%, #6d7076 45%, #4a4c50 100%)',
              borderBottomLeftRadius: 6,
              borderBottomRightRadius: 6,
              boxShadow: '0 10px 22px rgba(0,0,0,0.55)',
            }}
            className="pointer-events-none border border-zinc-600/80"
          />
        ))}

        {/* Main metallic chassis enclosure */}
        <div
          style={{
            position: 'absolute',
            left: 0,
            top: HANDLE_HEIGHT,
            width: layout.boardWidth,
            height: layout.boardHeight,
            boxShadow: '0 24px 55px rgba(0,0,0,0.68), inset 0 1px 0 rgba(255,255,255,0.22)',
          }}
          className="sl1-chassis-metal rounded-md border border-zinc-600"
        >
          {/* Middle dark divider bar with JAPAL branding */}
          <div
            style={{
              position: 'absolute',
              left: FRAME_PAD_X,
              top: layout.middleBarY,
              width: layout.innerWidth,
              height: MIDDLE_BAR_HEIGHT,
              background: 'linear-gradient(180deg, #4b4945 0%, #5e5c57 45%, #44423e 100%)',
              borderTop: '1px solid #2e2d2b',
              borderBottom: '1px solid #72706b',
            }}
            className="flex items-center justify-end pr-4 pointer-events-none"
          >
            <div className="text-right leading-tight text-[9px] font-medium text-zinc-900/90">
              <div>mechanical parts</div>
              <div>designed &amp; mfg</div>
              <div className="font-bold tracking-wide">www.JAPAL.pl</div>
            </div>
          </div>

          {/* Bottom-left station identification plaque panel (fills left gap cleanly so right edge stays flush) */}
          <div
            style={{
              position: 'absolute',
              left: FRAME_PAD_X,
              top: layout.bottomRowY,
              width: layout.leftPanelWidth,
              height: PANEL_HEIGHT,
            }}
          >
            <svg
              width={layout.leftPanelWidth}
              height={PANEL_HEIGHT}
              viewBox={`0 0 ${layout.leftPanelWidth} ${PANEL_HEIGHT}`}
              className="block select-none"
              aria-label="Tabliczka stanowiska 3"
            >
              <rect
                x={0}
                y={0}
                width={layout.leftPanelWidth}
                height={PANEL_HEIGHT}
                fill="#dcddd7"
              />
              <line
                x1={layout.leftPanelWidth - 0.5}
                y1={0}
                x2={layout.leftPanelWidth - 0.5}
                y2={PANEL_HEIGHT}
                stroke="#71717a"
                strokeWidth={1}
              />
              <g>
                <rect x={0} y={0} width={54} height={54} fill="#10367a" />
                <text
                  x={27}
                  y={39}
                  textAnchor="middle"
                  fill="#ffffff"
                  fontSize={38}
                  fontWeight={700}
                  fontFamily="Inter, system-ui, sans-serif"
                >
                  3
                </text>
              </g>
            </svg>
          </div>

          {/* Top & Bottom Modules */}
          {layout.slotRects.map((rect) => (
            <div
              key={rect.slot.slotId}
              style={{
                position: 'absolute',
                left: rect.x,
                top: rect.y,
                width: rect.width,
                height: rect.height,
              }}
            >
              <ModuleRenderer
                slot={rect.slot}
                controls={controls}
                auxControls={auxControls}
                onToggleSwitch={onToggleSwitch}
                onSetButton={onSetButton}
                onToggleClock={onToggleClock}
                onToggleDisplayBl={onToggleDisplayBl}
                onToggleIndGhMode={onToggleIndGhMode}
                ctx={{
                  slotId: rect.slot.slotId,
                  snapshot,
                  activeWireStartJackId,
                  highlightedNetId,
                  hoveredJackId,
                  onJackClick: handleJackClick,
                  onJackHover: handleJackHover,
                }}
              />
            </div>
          ))}

          {/* Blank filler plate if one row is shorter after slot customization */}
          {topFillerWidth > 0 && (
            <div
              style={{
                position: 'absolute',
                left: FRAME_PAD_X + layout.topRowWidth,
                top: layout.topRowY,
                width: topFillerWidth,
                height: PANEL_HEIGHT,
              }}
              className="sl1-panel-surface border border-[#8d8d87] pointer-events-none"
            />
          )}
          {bottomFillerWidth > 0 && (
            <div
              style={{
                position: 'absolute',
                left: FRAME_PAD_X + layout.bottomRowWidth,
                top: layout.bottomRowY,
                width: bottomFillerWidth,
                height: PANEL_HEIGHT,
              }}
              className="sl1-panel-surface border border-[#8d8d87] pointer-events-none"
            />
          )}

          {/* Banana Patch Cable Layer */}
          <WireLayer
            boardWidth={layout.boardWidth}
            boardHeight={layout.boardHeight}
            wires={wires}
            jackPositions={layout.jackPositions}
            wireOpacity={wireOpacity}
            deleteMode={deleteMode}
            shiftPressed={shiftPressed}
            activeWireStartJackId={activeWireStartJackId}
            activeWireColor={activeWireColor}
            cursorBoardPos={cursorBoardPos}
            hoveredJackId={hoveredJackId}
            hoveredWireId={hoveredWireId}
            highlightedNetId={highlightedNetId}
            wireToNet={wireToNet}
            shortedWireIds={snapshot.shortedWireIds}
            onDeleteWire={onDeleteWire}
            onHoverWire={setHoveredWireId}
          />
        </div>
      </div>

      {/* Live Hover Tooltip */}
      {tooltipInfo && !isPanning && (
        <div
          style={{
            position: 'fixed',
            left: Math.min(window.innerWidth - 280, tooltipPos.x + 14),
            top: Math.max(58, tooltipPos.y + 14),
          }}
          className="z-50 pointer-events-none rounded-md border border-zinc-700 bg-zinc-950/95 px-2.5 py-1.5 text-xs shadow-xl backdrop-blur-sm"
        >
          <div className="flex items-center gap-2 font-semibold text-zinc-100">
            <span>{tooltipInfo.title}</span>
            <span
              className={`inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-bold ${
                tooltipInfo.value === 'SHORT'
                  ? 'bg-red-600 text-white'
                  : tooltipInfo.value === 1
                    ? 'bg-emerald-600 text-white'
                    : 'bg-zinc-700 text-zinc-200'
              }`}
            >
              {tooltipInfo.value === 'SHORT' ? 'ZWARCIE' : `Stan: ${tooltipInfo.value}`}
            </span>
          </div>
          <div className="text-[11px] text-zinc-400">{tooltipInfo.subtitle}</div>
          <div className="mt-0.5 text-[10px] text-sky-400">{tooltipInfo.hint}</div>
        </div>
      )}

      {/* Active wire status pill at bottom-left */}
      {activeWireStartJackId && (
        <div className="pointer-events-none absolute bottom-3 left-3 z-30 rounded-md border border-blue-500/60 bg-zinc-950/90 px-3 py-1.5 text-xs text-blue-200 shadow-lg">
          Ciągnięcie przewodu z gniazda{' '}
          <span className="font-semibold text-white">
            {layout.jackPositions[activeWireStartJackId]?.label ?? activeWireStartJackId}
          </span>{' '}
          — kliknij gniazdo docelowe (<kbd className="rounded bg-zinc-800 px-1">Esc</kbd> lub PPM anuluje)
        </div>
      )}
    </div>
  );
});
