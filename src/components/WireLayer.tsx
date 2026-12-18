import type { Wire, WireColorId } from '../engine/types.ts';
import type { JackWorldPos } from '../modules/boardGeometry.ts';
import { WIRE_COLOR_MAP } from './wireColors.ts';

export interface BezierPoints {
  x1: number;
  y1: number;
  cx1: number;
  cy1: number;
  cx2: number;
  cy2: number;
  x2: number;
  y2: number;
}

export function computeWireBezier(
  x1: number,
  y1: number,
  x2: number,
  y2: number
): BezierPoints {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy);
  const sag = Math.min(110, 22 + dist * 0.22);
  const bow = Math.abs(dx) < 16 ? (y1 <= y2 ? 18 : -18) : 0;

  return {
    x1,
    y1,
    cx1: x1 + dx * 0.22 + bow,
    cy1: y1 + sag * 0.85,
    cx2: x2 - dx * 0.22 + bow,
    cy2: y2 + sag * 0.85,
    x2,
    y2,
  };
}

export function bezierToSvgPath(b: BezierPoints): string {
  return `M ${b.x1} ${b.y1} C ${b.cx1} ${b.cy1}, ${b.cx2} ${b.cy2}, ${b.x2} ${b.y2}`;
}

/**
 * Computes minimum distance from point (px, py) to a cubic Bezier curve,
 * ignoring the immediate 9px around the sockets so jack hit-testing always wins.
 */
export function distanceToWireCurve(px: number, py: number, b: BezierPoints): number {
  const dStart = Math.hypot(px - b.x1, py - b.y1);
  const dEnd = Math.hypot(px - b.x2, py - b.y2);
  if (dStart < 9 || dEnd < 9) return Infinity;

  let minD = Infinity;
  const steps = 20;
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const mt = 1 - t;
    const x =
      mt * mt * mt * b.x1 +
      3 * mt * mt * t * b.cx1 +
      3 * mt * t * t * b.cx2 +
      t * t * t * b.x2;
    const y =
      mt * mt * mt * b.y1 +
      3 * mt * mt * t * b.cy1 +
      3 * mt * t * t * b.cy2 +
      t * t * t * b.y2;
    const d = Math.hypot(px - x, py - y);
    if (d < minD) minD = d;
  }
  return minD;
}

export interface WireLayerProps {
  boardWidth: number;
  boardHeight: number;
  wires: Wire[];
  jackPositions: Record<string, JackWorldPos>;
  wireOpacity: number;
  deleteMode: boolean;
  shiftPressed: boolean;
  activeWireStartJackId: string | null;
  activeWireColor: WireColorId;
  cursorBoardPos: { x: number; y: number } | null;
  hoveredJackId: string | null;
  hoveredWireId: string | null;
  highlightedNetId: string | null;
  wireToNet: Record<string, string>;
  shortedWireIds: Set<string>;
  onDeleteWire: (wireId: string) => void;
  onHoverWire: (wireId: string | null) => void;
}

export function WireLayer({
  boardWidth,
  boardHeight,
  wires,
  jackPositions,
  wireOpacity,
  deleteMode,
  shiftPressed,
  activeWireStartJackId,
  activeWireColor,
  cursorBoardPos,
  hoveredJackId,
  hoveredWireId,
  highlightedNetId,
  wireToNet,
  shortedWireIds,
  onDeleteWire,
  onHoverWire,
}: WireLayerProps) {
  const interactiveStrokeMode = (deleteMode || shiftPressed) && !activeWireStartJackId;

  const startJack = activeWireStartJackId ? jackPositions[activeWireStartJackId] : null;
  const snapTargetJack =
    activeWireStartJackId && hoveredJackId && hoveredJackId !== activeWireStartJackId
      ? jackPositions[hoveredJackId]
      : null;

  const previewEnd = snapTargetJack
    ? { x: snapTargetJack.x, y: snapTargetJack.y }
    : cursorBoardPos;

  const previewBezier =
    startJack && previewEnd
      ? computeWireBezier(startJack.x, startJack.y, previewEnd.x, previewEnd.y)
      : null;

  return (
    <svg
      width={boardWidth}
      height={boardHeight}
      viewBox={`0 0 ${boardWidth} ${boardHeight}`}
      className="absolute inset-0 overflow-visible"
      style={{ pointerEvents: 'none' }}
    >
      {wires.map((wire) => {
        const from = jackPositions[wire.fromJackId];
        const to = jackPositions[wire.toJackId];
        if (!from || !to) return null;

        const b = computeWireBezier(from.x, from.y, to.x, to.y);
        const path = bezierToSvgPath(b);
        const meta = WIRE_COLOR_MAP[wire.color] ?? WIRE_COLOR_MAP.red;
        const isShort = shortedWireIds.has(wire.id);
        const isHovered = hoveredWireId === wire.id;
        const netId = wireToNet[wire.id];
        const isNetHighlighted = Boolean(highlightedNetId && netId === highlightedNetId);

        const effectiveOpacity =
          isShort || isHovered || isNetHighlighted ? Math.max(0.88, wireOpacity) : wireOpacity;

        return (
          <g key={wire.id} opacity={effectiveOpacity}>
            {/* Drop shadow */}
            <path
              d={path}
              fill="none"
              stroke="rgba(0, 0, 0, 0.35)"
              strokeWidth={5.6}
              strokeLinecap="round"
              transform="translate(1.5, 3)"
              pointerEvents="none"
            />

            {/* Short-circuit pulsing red aura */}
            {isShort && (
              <path
                d={path}
                fill="none"
                stroke="#ef4444"
                strokeWidth={9.5}
                strokeLinecap="round"
                className="wire-short-pulse"
                pointerEvents="none"
              />
            )}

            {/* Hover / Net highlight aura */}
            {!isShort && (isHovered || isNetHighlighted) && (
              <path
                d={path}
                fill="none"
                stroke={interactiveStrokeMode && isHovered ? '#ef4444' : '#f59e0b'}
                strokeWidth={8.5}
                strokeLinecap="round"
                opacity={0.78}
                pointerEvents="none"
              />
            )}

            {/* Outer contrast border */}
            <path
              d={path}
              fill="none"
              stroke="#141414"
              strokeWidth={5.2}
              strokeLinecap="round"
              pointerEvents="none"
            />

            {/* Core colored insulation */}
            <path
              d={path}
              fill="none"
              stroke={meta.hex}
              strokeWidth={3.6}
              strokeLinecap="round"
              pointerEvents="none"
            />

            {/* Specular highlight */}
            <path
              d={path}
              fill="none"
              stroke="rgba(255,255,255,0.28)"
              strokeWidth={1.0}
              strokeLinecap="round"
              pointerEvents="none"
            />

            {/* Banana plug boots at both sockets */}
            {[from, to].map((end, idx) => (
              <g key={idx} pointerEvents="none">
                <circle
                  cx={end.x}
                  cy={end.y}
                  r={4.9}
                  fill={meta.plugHex}
                  stroke={isShort ? '#ef4444' : '#111111'}
                  strokeWidth={isShort ? 1.8 : 1.1}
                />
                <circle cx={end.x} cy={end.y} r={2} fill="#e4e4e7" opacity={0.85} />
              </g>
            ))}

            {/* Hit target ONLY enabled in explicit delete mode or Shift-hold so normal jack/switch clicks are never blocked */}
            {interactiveStrokeMode && (
              <path
                d={path}
                fill="none"
                stroke="transparent"
                strokeWidth={14}
                strokeLinecap="round"
                style={{ pointerEvents: 'stroke', cursor: 'pointer' }}
                onMouseEnter={() => onHoverWire(wire.id)}
                onMouseLeave={() => onHoverWire(null)}
                onClick={(e) => {
                  e.stopPropagation();
                  onDeleteWire(wire.id);
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onDeleteWire(wire.id);
                }}
              />
            )}
          </g>
        );
      })}

      {/* Live drag preview cable */}
      {previewBezier && (
        <g pointerEvents="none" opacity={0.9}>
          <path
            d={bezierToSvgPath(previewBezier)}
            fill="none"
            stroke="#111111"
            strokeWidth={5.2}
            strokeLinecap="round"
            strokeDasharray={snapTargetJack ? undefined : '8 5'}
          />
          <path
            d={bezierToSvgPath(previewBezier)}
            fill="none"
            stroke={WIRE_COLOR_MAP[activeWireColor].hex}
            strokeWidth={3.5}
            strokeLinecap="round"
            strokeDasharray={snapTargetJack ? undefined : '8 5'}
          />
          {startJack && (
            <circle
              cx={startJack.x}
              cy={startJack.y}
              r={5}
              fill={WIRE_COLOR_MAP[activeWireColor].plugHex}
              stroke="#3b82f6"
              strokeWidth={1.6}
            />
          )}
          {previewEnd && (
            <circle
              cx={previewEnd.x}
              cy={previewEnd.y}
              r={snapTargetJack ? 5.5 : 4}
              fill={WIRE_COLOR_MAP[activeWireColor].hex}
              stroke="#ffffff"
              strokeWidth={1.2}
            />
          )}
        </g>
      )}
    </svg>
  );
}
