import { useId, useState } from 'react';
import { Screw } from '../modules/SvgPrimitives.tsx';
import { PANEL_HEIGHT } from '../modules/boardGeometry.ts';

export type PusheenActivity =
  | 'idle'
  | 'wire_added'
  | 'wire_removed'
  | 'switch_toggled';

export interface PusheenEvent {
  type: PusheenActivity;
  seq: number;
}

export interface PusheenPanelProps {
  width: number;
  hasShort: boolean;
  isDrawingWire: boolean;
  wireCount: number;
  lastEvent: PusheenEvent;
}

type Mood = 'short' | 'drawing' | 'happy' | 'curious' | 'switch' | 'dancing' | 'purring' | 'idle';

const OUTLINE = '#572e14';
const FUR_BODY = '#b5aba0';
const FUR_STRIPE = '#6b635b';
const TONGUE_PINK = '#f29cb0';

export function PusheenPanel({
  width,
  hasShort,
  isDrawingWire,
  wireCount,
  lastEvent,
}: PusheenPanelProps) {
  const uid = useId().replace(/:/g, '');
  const bgId = `pusheen-panel-bg-${uid}`;
  const tailClipId = `pusheen-tail-clip-${uid}`;
  const [petCount, setPetCount] = useState(0);
  const [isPurring, setIsPurring] = useState(false);

  // Idle Pusheen stays completely still; only animates/reacts on wire, switch, pet, or short events.
  let mood: Mood = 'idle';
  if (hasShort) {
    mood = 'short';
  } else if (isDrawingWire) {
    mood = 'drawing';
  } else if (lastEvent.type === 'wire_added') {
    mood = 'happy';
  } else if (lastEvent.type === 'wire_removed') {
    mood = 'curious';
  } else if (lastEvent.type === 'switch_toggled') {
    mood = 'switch';
  } else if (isPurring) {
    mood = 'purring';
  }

  const handlePet = () => {
    setPetCount((c) => c + 1);
    setIsPurring(true);
    window.setTimeout(() => setIsPurring(false), 1500);
  };

  let bubbleText: string | null = null;
  let bubbleBg = '#ffffff';
  let bubbleBorder = OUTLINE;
  let bubbleTextColor = '#3f2310';

  if (mood === 'short') {
    bubbleText = 'ZWARCIE! >_<';
    bubbleBg = '#fee2e2';
    bubbleBorder = '#dc2626';
    bubbleTextColor = '#b91c1c';
  } else if (mood === 'drawing') {
    bubbleText = 'Gdzie wpinasz?';
  } else if (mood === 'happy') {
    bubbleText = wireCount === 1 ? 'Miau! +kabel' : `Miau! (${wireCount})`;
  } else if (mood === 'curious') {
    bubbleText = 'Oho, odpięty!';
  } else if (mood === 'switch') {
    bubbleText = 'Klik!';
  } else if (mood === 'purring') {
    bubbleText = 'Mrrrr... ♥';
    bubbleBg = '#fce7f3';
    bubbleBorder = '#ec4899';
    bubbleTextColor = '#be185d';
  }

  const bodyAnimClass =
    mood === 'short'
      ? 'pusheen-shake'
      : mood === 'happy' || mood === 'purring' || mood === 'switch'
        ? 'pusheen-bounce'
        : '';

  const tailAnimClass = mood === 'idle' ? '' : 'pusheen-tail';
  const sceneScale = Math.min(1.08, (width - 14) / 185);

  const tailPath =
    'M -68 30 C -80 58, -64 80, -32 78 C -25 78, -25 65, -33 65 C -55 64, -63 50, -60 32 Z';

  return (
    <svg
      width={width}
      height={PANEL_HEIGHT}
      viewBox={`0 0 ${width} ${PANEL_HEIGHT}`}
      className="block select-none overflow-visible"
    >
      <defs>
        <linearGradient id={bgId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#e3e4df" />
          <stop offset="50%" stopColor="#dcddd7" />
          <stop offset="100%" stopColor="#d3d4ce" />
        </linearGradient>
        <clipPath id={tailClipId}>
          <path d={tailPath} />
        </clipPath>
      </defs>

      {/* Matte cream-gray SL-1 panel surface */}
      <rect x={0} y={0} width={width} height={PANEL_HEIGHT} fill={`url(#${bgId})`} stroke="#8d8d87" strokeWidth={1} />
      <line x1={1} y1={1} x2={width - 1} y2={1} stroke="#f1f2ee" strokeWidth={1} />
      <line x1={1} y1={PANEL_HEIGHT - 1} x2={width - 1} y2={PANEL_HEIGHT - 1} stroke="#b6b7b0" strokeWidth={1} />

      <Screw cx={width / 2} cy={11} />
      <Screw cx={width / 2} cy={PANEL_HEIGHT - 10} />

      {/* Classic Pusheen scene */}
      <g
        transform={`translate(${width / 2}, 256) scale(${sceneScale})`}
        role="button"
        tabIndex={0}
        aria-label="Kot Pusheen — pogłaszcz kota"
        className="cursor-pointer focus:outline-none"
        onClick={(e) => {
          e.stopPropagation();
          handlePet();
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            e.stopPropagation();
            handlePet();
          }
        }}
      >
        {/* Subtle ground shadow */}
        <ellipse cx={0} cy={84} rx={84} ry={13} fill="#c4c6bf" opacity={0.85} />

        {/* Reaction speech bubble */}
        {bubbleText && (
          <g transform="translate(0, -132)" pointerEvents="none">
            <rect
              x={-78}
              y={-21}
              width={156}
              height={31}
              rx={12}
              fill={bubbleBg}
              stroke={bubbleBorder}
              strokeWidth={1.8}
            />
            <polygon
              points="-7,10 7,10 0,19"
              fill={bubbleBg}
              stroke={bubbleBorder}
              strokeWidth={1.8}
              strokeLinejoin="round"
            />
            <line x1={-6} y1={10} x2={6} y2={10} stroke={bubbleBg} strokeWidth={2.6} />
            <text
              x={0}
              y={-1}
              textAnchor="middle"
              fontSize={12.5}
              fontWeight={700}
              fill={bubbleTextColor}
            >
              {bubbleText}
            </text>
          </g>
        )}

        {/* Static or Reacting Original Pusheen */}
        <g>
          <g className={bodyAnimClass}>
            {/* Classic Pear Body & Rounded Ears */}
            <path
              d="
                M -24 -94
                C -16 -94, -12 -84, -8 -80
                Q 0 -79, 8 -80
                C 12 -84, 16 -94, 24 -94
                C 34 -94, 72 -24, 74 24
                C 76 60, 50 78, 0 78
                C -50 78, -76 60, -74 24
                C -72 -24, -34 -94, -24 -94 Z
              "
              fill={FUR_BODY}
              stroke={OUTLINE}
              strokeWidth={5.5}
              strokeLinejoin="round"
            />

            {/* 3 Classic Forehead Tabby Stripes hanging from top head border */}
            <rect x={-9} y={-81} width={4.4} height={13} rx={2.2} fill={FUR_STRIPE} />
            <rect x={-2.2} y={-81} width={4.4} height={14.5} rx={2.2} fill={FUR_STRIPE} />
            <rect x={4.6} y={-81} width={4.4} height={13} rx={2.2} fill={FUR_STRIPE} />

            {/* Curved Striped Tail at bottom-left */}
            <g className={tailAnimClass}>
              <path d={tailPath} fill={FUR_BODY} />
              <g clipPath={`url(#${tailClipId})`}>
                <path d="M -73 46 L -54 52" stroke={FUR_STRIPE} strokeWidth={7} strokeLinecap="butt" />
                <path d="M -62 68 L -47 57" stroke={FUR_STRIPE} strokeWidth={7.5} strokeLinecap="butt" />
                <path d="M -45 78 L -38 62" stroke={FUR_STRIPE} strokeWidth={7} strokeLinecap="butt" />
              </g>
              <path d={tailPath} fill="none" stroke={OUTLINE} strokeWidth={5.2} strokeLinejoin="round" />
            </g>

            {/* Iconic Bottom U-shaped Paws */}
            <path
              d="M -22 65 L -22 76 C -22 86, -6 86, -6 76 L -6 65"
              fill={FUR_BODY}
              stroke={OUTLINE}
              strokeWidth={5}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M 4 65 L 4 76 C 4 86, 20 86, 20 76 L 20 65"
              fill={FUR_BODY}
              stroke={OUTLINE}
              strokeWidth={5}
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {/* 2 Classic Whiskers per side */}
            <g stroke={OUTLINE} strokeWidth={4.5} strokeLinecap="round">
              <line x1={-40} y1={-55} x2={-66} y2={-59} />
              <line x1={-42} y1={-47} x2={-67} y2={-46} />
              <line x1={40} y1={-55} x2={66} y2={-59} />
              <line x1={42} y1={-47} x2={67} y2={-46} />
            </g>

            {/* Eyes based on mood */}
            {mood === 'short' ? (
              <g>
                <circle cx={-23} cy={-51} r={8.5} fill="#ffffff" stroke={OUTLINE} strokeWidth={3} />
                <circle cx={23} cy={-51} r={8.5} fill="#ffffff" stroke={OUTLINE} strokeWidth={3} />
                <circle cx={-22} cy={-51} r={3.2} fill={OUTLINE} />
                <circle cx={22} cy={-51} r={3.2} fill={OUTLINE} />
                {/* Sweat drop & lightning spark */}
                <path
                  d="M -52 -66 Q -58 -54 -52 -50 Q -46 -54 -52 -66 Z"
                  fill="#60a5fa"
                  stroke="#2563eb"
                  strokeWidth={1.4}
                />
                <polyline
                  points="52,-82 42,-68 52,-68 44,-52"
                  fill="none"
                  stroke="#ef4444"
                  strokeWidth={2.8}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </g>
            ) : mood === 'happy' || mood === 'purring' ? (
              <g fill="none" stroke={OUTLINE} strokeWidth={4.2} strokeLinecap="round">
                <path d="M -29 -50 Q -23 -58 -17 -50" />
                <path d="M 17 -50 Q 23 -58 29 -50" />
              </g>
            ) : (
              <g>
                <circle cx={-23} cy={-51} r={mood === 'drawing' ? 6.2 : 5.2} fill={OUTLINE} />
                <circle cx={23} cy={-51} r={mood === 'drawing' ? 6.2 : 5.2} fill={OUTLINE} />
              </g>
            )}

            {/* Classic :3 Cat Mouth + Pink Open Tongue */}
            {mood === 'short' ? (
              <path
                d="M -9 -41 Q -4.5 -46 0 -41 Q 4.5 -46 9 -41"
                fill="none"
                stroke={OUTLINE}
                strokeWidth={3.6}
                strokeLinecap="round"
              />
            ) : (
              <g>
                <path
                  d="M -5.5 -47 Q 0 -35 5.5 -47 Z"
                  fill={TONGUE_PINK}
                  stroke={OUTLINE}
                  strokeWidth={3.8}
                  strokeLinejoin="round"
                />
                <path
                  d="M -11 -53 Q -5.5 -44 0 -52 Q 5.5 -44 11 -53"
                  fill="none"
                  stroke={OUTLINE}
                  strokeWidth={4.3}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </g>
            )}
          </g>
        </g>

        {/* Floating hearts / sparkles */}
        {(isPurring || lastEvent.type === 'wire_added') && (
          <g key={`fx-${petCount}-${lastEvent.seq}`} className="pusheen-float" pointerEvents="none">
            <text x={-56} y={-78} fontSize={18} fill={isPurring ? '#ec4899' : '#f59e0b'}>
              {isPurring ? '♥' : '★'}
            </text>
            <text x={48} y={-82} fontSize={16} fill={isPurring ? '#ec4899' : '#3b82f6'}>
              {isPurring ? '♥' : '♪'}
            </text>
          </g>
        )}
      </g>
    </svg>
  );
}
