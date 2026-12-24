import React, { useId } from 'react';
import { MODULE_SPECS, makeJackId, makePinKey } from '../engine/moduleSpecs.ts';
import type { JackId, ModuleCode, NetValue, PinKey, SimulationSnapshot } from '../engine/types.ts';
import { PANEL_HEIGHT, getModuleLocalGeometry } from './boardGeometry.ts';

export interface ModuleInteractionContext {
  slotId: string;
  snapshot: SimulationSnapshot;
  activeWireStartJackId: JackId | null;
  highlightedNetId: string | null;
  hoveredJackId: JackId | null;
  onJackClick: (jackId: JackId) => void;
  onJackHover: (jackId: JackId | null, clientX: number, clientY: number) => void;
}

export const SL1_YELLOW = '#d8b71c';
export const SL1_STROKE = '#1a1a1a';
export const SL1_PANEL_BG = '#dcddd7';

export function Screw({ cx, cy }: { cx: number; cy: number }) {
  return (
    <g transform={`translate(${cx}, ${cy})`} pointerEvents="none">
      <circle r={4.6} fill="#b8b9b4" stroke="#646560" strokeWidth={0.8} />
      <circle r={3.6} fill="#d6d7d2" />
      <line x1={-2.2} y1={-1.4} x2={2.2} y2={1.4} stroke="#5c5d58" strokeWidth={1.1} strokeLinecap="round" />
      <line x1={-1.4} y1={2.2} x2={1.4} y2={-2.2} stroke="#5c5d58" strokeWidth={0.8} strokeLinecap="round" />
    </g>
  );
}

export function ModuleBadge({ code }: { code: ModuleCode }) {
  const spec = MODULE_SPECS[code];
  const bg = spec.badgeColor === 'red' ? '#c8232c' : '#183270';
  return (
    <g pointerEvents="none">
      <rect x={2} y={2} width={22} height={18} rx={1.5} fill={bg} />
      <text
        x={13}
        y={14.5}
        textAnchor="middle"
        fill="#ffffff"
        fontSize={11.5}
        fontWeight={700}
        fontFamily="ui-sans-serif, system-ui, sans-serif"
      >
        {code}
      </text>
    </g>
  );
}

export function ModulePanelShell({
  code,
  children,
}: {
  code: ModuleCode;
  children: React.ReactNode;
}) {
  const spec = MODULE_SPECS[code];
  const w = spec.widthPx;
  const uid = useId().replace(/:/g, '');
  const bgId = `panel-bg-${uid}`;
  return (
    <svg
      width={w}
      height={PANEL_HEIGHT}
      viewBox={`0 0 ${w} ${PANEL_HEIGHT}`}
      className="block select-none overflow-visible"
    >
      <defs>
        <linearGradient id={bgId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#e3e4df" />
          <stop offset="50%" stopColor="#dcddd7" />
          <stop offset="100%" stopColor="#d3d4ce" />
        </linearGradient>
      </defs>

      {/* Matte cream-gray aluminum panel */}
      <rect
        x={0}
        y={0}
        width={w}
        height={PANEL_HEIGHT}
        fill={`url(#${bgId})`}
        stroke="#8d8d87"
        strokeWidth={1}
      />
      <line x1={1} y1={1} x2={w - 1} y2={1} stroke="#f1f2ee" strokeWidth={1} />
      <line x1={1} y1={PANEL_HEIGHT - 1} x2={w - 1} y2={PANEL_HEIGHT - 1} stroke="#b6b7b0" strokeWidth={1} />

      <ModuleBadge code={code} />
      <Screw cx={w / 2} cy={11} />

      {children}
    </svg>
  );
}

/**
 * Renders text with an authentic hardware overbar above the base letter when prefixed with '~'.
 * Example: '~S' -> S with bar above S; '~Y12' -> Y with bar above Y followed by 12.
 */
export function SignalLabel({
  text,
  x,
  y,
  anchor = 'middle',
  fontSize = 9.5,
  fontWeight = 600,
  fill = '#171717',
}: {
  text: string;
  x: number;
  y: number;
  anchor?: 'start' | 'middle' | 'end';
  fontSize?: number;
  fontWeight?: number;
  fill?: string;
}) {
  if (!text.startsWith('~')) {
    return (
      <text
        x={x}
        y={y}
        textAnchor={anchor}
        fontSize={fontSize}
        fontWeight={fontWeight}
        fill={fill}
        fontFamily="ui-sans-serif, system-ui, sans-serif"
        pointerEvents="none"
      >
        {text}
      </text>
    );
  }

  const clean = text.slice(1);
  // Overbar goes over letter part (e.g. ME, WE, G, Y, X, Q, S, R)
  const match = clean.match(/^([A-Za-z]+)/);
  const baseLetters = match ? match[1] : clean;

  const measureApprox = (str: string) => {
    let w = 0;
    for (const ch of str) {
      w += ch === '1' || ch === 'I' || ch === 'i' ? fontSize * 0.38 : fontSize * 0.58;
    }
    return w;
  };

  const totalW = measureApprox(clean);
  const barW = measureApprox(baseLetters);

  let startX = x;
  if (anchor === 'middle') startX = x - totalW / 2;
  else if (anchor === 'end') startX = x - totalW;

  return (
    <g pointerEvents="none">
      <text
        x={x}
        y={y}
        textAnchor={anchor}
        fontSize={fontSize}
        fontWeight={fontWeight}
        fill={fill}
        fontFamily="ui-sans-serif, system-ui, sans-serif"
      >
        {clean}
      </text>
      <line
        x1={startX + 0.5}
        y1={y - fontSize + 0.8}
        x2={startX + barW - 0.5}
        y2={y - fontSize + 0.8}
        stroke={fill}
        strokeWidth={1}
      />
    </g>
  );
}

export function LedDot({
  x,
  y,
  lit,
  color = 'red',
  radius = 3.0,
  shape = 'circle',
}: {
  x: number;
  y: number;
  lit: boolean;
  color?: 'red' | 'green';
  radius?: number;
  shape?: 'circle' | 'oval';
}) {
  const fill =
    color === 'green'
      ? lit
        ? 'url(#led-green-on)'
        : 'url(#led-green-off)'
      : lit
        ? 'url(#led-red-on)'
        : 'url(#led-red-off)';

  const glowColor = color === 'green' ? 'rgba(34, 229, 89, 0.28)' : 'rgba(255, 59, 48, 0.26)';

  if (shape === 'oval') {
    const rx = radius * 0.85;
    const ry = radius * 1.25;
    return (
      <g pointerEvents="none">
        {lit && <ellipse cx={x} cy={y} rx={rx + 1.8} ry={ry + 1.8} fill={glowColor} />}
        <ellipse cx={x} cy={y} rx={rx + 0.7} ry={ry + 0.7} fill="#3c3d39" />
        <ellipse cx={x} cy={y} rx={rx} ry={ry} fill={fill} />
        <ellipse
          cx={x - rx * 0.25}
          cy={y - ry * 0.28}
          rx={rx * 0.28}
          ry={ry * 0.2}
          fill="#ffffff"
          opacity={lit ? 0.8 : 0.28}
        />
      </g>
    );
  }

  return (
    <g pointerEvents="none">
      {lit && <circle cx={x} cy={y} r={radius + 1.5} fill={glowColor} />}
      <circle cx={x} cy={y} r={radius + 0.65} fill="#3c3d39" />
      <circle cx={x} cy={y} r={radius} fill={fill} />
      <ellipse
        cx={x - radius * 0.26}
        cy={y - radius * 0.26}
        rx={radius * 0.24}
        ry={radius * 0.15}
        fill="#ffffff"
        opacity={lit ? 0.85 : 0.28}
      />
    </g>
  );
}

export function resolveLedColor(val: NetValue): 'red' | 'green' {
  return val === 1 || val === 'SHORT' ? 'red' : 'green';
}

/**
 * Renders all banana sockets and LEDs for a module directly from `getModuleLocalGeometry`,
 * guaranteeing 100% alignment between rendered sockets, LEDs, and wire endpoints.
 */
export function ModuleJacksAndLeds({
  code,
  ctx,
}: {
  code: ModuleCode;
  ctx: ModuleInteractionContext;
}) {
  const geo = getModuleLocalGeometry(code);
  const spec = MODULE_SPECS[code];
  const pinLabelMap = new Map(spec.pins.map((p) => [p.id, p.label]));

  // Group parallel jacks by pinId so we can draw the silk-screen parallel bus bar between them
  const jacksByPin = new Map<string, typeof geo.jacks>();
  for (const j of geo.jacks) {
    let arr = jacksByPin.get(j.pinId);
    if (!arr) {
      arr = [];
      jacksByPin.set(j.pinId, arr);
    }
    arr.push(j);
  }

  return (
    <g>
      {/* Silkscreen parallel jumper bars connecting twin (or 6x) jacks */}
      {Array.from(jacksByPin.entries()).map(([pinId, list]) => {
        if (list.length < 2) return null;
        const first = list[0];
        const last = list[list.length - 1];
        return (
          <line
            key={`bus-${pinId}`}
            x1={first.x}
            y1={first.y}
            x2={last.x}
            y2={last.y}
            stroke="#222220"
            strokeWidth={1.6}
            pointerEvents="none"
          />
        );
      })}

      {/* Bi-color SL-1 LEDs: logic 0 = green, logic 1 (or SHORT) = red across all modules */}
      {geo.leds.map((led) => {
        const pk: PinKey = makePinKey(ctx.slotId, led.pinId);
        const val: NetValue = ctx.snapshot.pinValues[pk] ?? 0;
        const color = resolveLedColor(val);
        return (
          <LedDot
            key={`led-${led.pinId}`}
            x={led.x}
            y={led.y}
            lit
            color={color}
            radius={led.radius ?? 3.0}
            shape={led.shape ?? 'circle'}
          />
        );
      })}

      {/* Interactive banana sockets */}
      {geo.jacks.map((jack) => {
        const jackId = makeJackId(ctx.slotId, jack.pinId, jack.jackIndex);
        const pinKey = makePinKey(ctx.slotId, jack.pinId);
        const pinLabel = pinLabelMap.get(jack.pinId) ?? jack.pinId;
        const netId = ctx.snapshot.pinToNet[pinKey];
        const isShort = ctx.snapshot.shortedPinKeys.has(pinKey);
        const isWireOrigin = ctx.activeWireStartJackId === jackId;
        const isHighlightedNet = Boolean(ctx.highlightedNetId && netId === ctx.highlightedNetId);
        const isHovered = ctx.hoveredJackId === jackId;

        return (
          <g
            key={jackId}
            role="button"
            tabIndex={0}
            aria-label={`Moduł ${code} (${ctx.slotId}) gniazdo ${pinLabel} #${jack.jackIndex + 1}`}
            className="cursor-crosshair focus:outline-none"
            onClick={(e) => {
              e.stopPropagation();
              ctx.onJackClick(jackId);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                e.stopPropagation();
                ctx.onJackClick(jackId);
              }
            }}
            onMouseEnter={(e) => ctx.onJackHover(jackId, e.clientX, e.clientY)}
            onMouseMove={(e) => ctx.onJackHover(jackId, e.clientX, e.clientY)}
            onMouseLeave={() => ctx.onJackHover(null, 0, 0)}
          >
            {/* Outer highlight ring for hover / wire drawing / net highlight / short */}
            {(isShort || isWireOrigin || isHighlightedNet || isHovered) && (
              <circle
                cx={jack.x}
                cy={jack.y}
                r={7.8}
                fill="none"
                stroke={
                  isShort
                    ? '#ef4444'
                    : isWireOrigin
                      ? '#3b82f6'
                      : isHovered
                        ? '#06b6d4'
                        : '#f59e0b'
                }
                strokeWidth={isWireOrigin || isShort ? 2.2 : 1.7}
                opacity={0.95}
              />
            )}

            {/* Realistic bright silver machined banana socket */}
            <circle cx={jack.x} cy={jack.y} r={5.5} fill="url(#jack-metal)" stroke="#575954" strokeWidth={0.7} />
            <circle cx={jack.x} cy={jack.y} r={3.6} fill="url(#jack-rim)" stroke="#e4e6e3" strokeWidth={0.45} />
            <circle cx={jack.x} cy={jack.y} r={2.0} fill="#141513" stroke="#363834" strokeWidth={0.5} />

            {/* Invisible generous hit target */}
            <circle cx={jack.x} cy={jack.y} r={8.5} fill="transparent" />
          </g>
        );
      })}
    </g>
  );
}
