import {
  GRAY_CODE_2BIT,
  decodeKarnaughMatrix,
  decodeSevenSegment,
  isModule15SectionActive,
} from '../engine/displayHelpers.ts';
import { makePinKey } from '../engine/moduleSpecs.ts';
import type { Bit, Module15SwitchState, Module16SwitchState } from '../engine/types.ts';
import {
  LedDot,
  ModuleJacksAndLeds,
  ModulePanelShell,
  SL1_STROKE,
  SL1_YELLOW,
  SignalLabel,
  type ModuleInteractionContext,
} from './SvgPrimitives.tsx';

function readBit(ctx: ModuleInteractionContext, pinId: string): Bit {
  const val = ctx.snapshot.pinValues[makePinKey(ctx.slotId, pinId)];
  return val === 1 ? 1 : 0;
}

/** Static flat dark-green legend '8' printed on the Module 15 panel showing segments a..g */
function PrintedSegmentLegend({ x, y }: { x: number; y: number }) {
  const color = '#1c6b3f';
  const segs = [
    'M 8 4 L 26 4 L 23.5 7.5 L 10 7.5 Z', // a
    'M 27 5 L 29.5 7.5 L 27 22 L 24.5 23 L 23.5 20.5 L 25.5 8 Z', // b
    'M 24.5 26 L 27 27 L 24.5 41.5 L 21 44 L 20 40.5 L 22.5 28 Z', // c
    'M 6 41.5 L 20 41.5 L 22.5 45 L 5 45 Z', // d
    'M 5 27 L 7.5 26 L 8.5 28.5 L 6.5 40.5 L 3.5 43 L 2.5 40.5 Z', // e
    'M 7.5 5 L 10 8.5 L 8.5 20.5 L 6.5 23 L 5 22 L 6 7.5 Z', // f
    'M 8 23 L 23 23 L 24.5 24.5 L 22 26 L 7 26 L 5.5 24.5 Z', // g
  ];

  return (
    <g transform={`translate(${x}, ${y})`} pointerEvents="none">
      {segs.map((d, i) => (
        <path key={i} d={d} fill={color} opacity={0.92} />
      ))}
      <g fontSize={6.8} fontWeight={700} fill="#1b1b19">
        <text x={17} y={1.5} textAnchor="middle">a</text>
        <text x={32} y={16}>b</text>
        <text x={31} y={37}>c</text>
        <text x={14} y={52} textAnchor="middle">d</text>
        <text x={-4} y={37}>e</text>
        <text x={-3} y={16}>f</text>
        <text x={-4} y={26}>g</text>
      </g>
    </g>
  );
}

function SevenSegmentDisplay({
  x,
  y,
  segments,
}: {
  x: number;
  y: number;
  segments: [boolean, boolean, boolean, boolean, boolean, boolean, boolean];
}) {
  const [a, b, c, d, e, f, g] = segments;
  const onFill = '#ff3b30';
  const offFill = '#301b1b';
  const glow = 'rgba(255, 59, 48, 0.35)';

  const segPaths = [
    { key: 'a', lit: a, d: 'M 9 5 L 29 5 L 26.5 8.5 L 11 8.5 Z' },
    { key: 'b', lit: b, d: 'M 30 6 L 32.5 8.5 L 30 23 L 27.5 24 L 26.5 21.5 L 28.5 9 Z' },
    { key: 'c', lit: c, d: 'M 27.5 27 L 30 28 L 27.5 42.5 L 24 45 L 23 41.5 L 25.5 29 Z' },
    { key: 'd', lit: d, d: 'M 6.5 42.5 L 23 42.5 L 25.5 46 L 5.5 46 Z' },
    { key: 'e', lit: e, d: 'M 5.5 28 L 8 27 L 9 29.5 L 7 41.5 L 4 44 L 3 41.5 Z' },
    { key: 'f', lit: f, d: 'M 8 6 L 10.5 9.5 L 9 21.5 L 7 24 L 5.5 23 L 6.5 8.5 Z' },
    { key: 'g', lit: g, d: 'M 9 24 L 25.5 24 L 27 25.5 L 24.5 27 L 8 27 L 6.5 25.5 Z' },
  ];

  return (
    <g transform={`translate(${x}, ${y})`} pointerEvents="none">
      <rect x={0} y={0} width={37} height={52} rx={2.5} fill="#1b1c1a" stroke="#454642" strokeWidth={1} />
      {segPaths.map((seg) => (
        <g key={seg.key}>
          {seg.lit && (
            <path d={seg.d} fill={glow} stroke={glow} strokeWidth={2.0} strokeLinejoin="round" opacity={0.5} />
          )}
          <path d={seg.d} fill={seg.lit ? onFill : offFill} />
        </g>
      ))}
    </g>
  );
}

/** Small clickable slide switch for Module 15 BL/strobe selection ("1 •" vs external jack "⎍") */
function MiniBlToggleSwitch({
  x,
  y,
  alwaysOn,
  ariaLabel,
  onToggle,
}: {
  x: number;
  y: number;
  alwaysOn: boolean;
  ariaLabel: string;
  onToggle?: () => void;
}) {
  return (
    <g
      role="switch"
      aria-checked={alwaysOn}
      aria-label={ariaLabel}
      tabIndex={0}
      className="cursor-pointer focus:outline-none"
      onClick={(e) => {
        e.stopPropagation();
        onToggle?.();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          e.stopPropagation();
          onToggle?.();
        }
      }}
    >
      {/* Top fixed "1 •" marker */}
      <text x={x + 12} y={y - 2} fontSize={6.4} fontWeight={700} fill="#1f1f1d" pointerEvents="none">
        1
      </text>
      <circle cx={x + 19} cy={y - 4.2} r={1.6} fill="#dc2626" pointerEvents="none" />
      {/* Switch housing */}
      <rect x={x} y={y} width={11} height={19} rx={2} fill="#1f211f" stroke="#0d0e0d" strokeWidth={0.8} />
      <rect
        x={x + 1.5}
        y={alwaysOn ? y + 1.5 : y + 9.5}
        width={8}
        height={8}
        rx={1}
        fill={alwaysOn ? '#dc2626' : '#d4d4d8'}
        stroke="#111110"
        strokeWidth={0.6}
      />
    </g>
  );
}

/** Tiny red square-pulse symbol drawn above Module 15 BL jacks and beside Module 16 G/H */
function PulseIcon({ x, y }: { x: number; y: number }) {
  return (
    <polyline
      transform={`translate(${x}, ${y})`}
      points="0,6 4,6 4,0 10,0 10,6 14,6"
      fill="none"
      stroke="#dc2626"
      strokeWidth={1.25}
      pointerEvents="none"
    />
  );
}

export function Module15Panel({
  ctx,
  switches = { segAlwaysOn: true, matAlwaysOn: true },
  onToggleBl,
}: {
  ctx: ModuleInteractionContext;
  switches?: Module15SwitchState;
  onToggleBl?: (section: 'seg' | 'mat') => void;
}) {
  const segA = readBit(ctx, 'SEG_A');
  const segB = readBit(ctx, 'SEG_B');
  const segC = readBit(ctx, 'SEG_C');
  const segD = readBit(ctx, 'SEG_D');
  const segBlVal = ctx.snapshot.pinValues[makePinKey(ctx.slotId, 'SEG_BL')];
  const segActive = isModule15SectionActive(switches.segAlwaysOn, segBlVal);
  const decoded7Seg = decodeSevenSegment(segA, segB, segC, segD);
  const visibleSegments: [boolean, boolean, boolean, boolean, boolean, boolean, boolean] = segActive
    ? decoded7Seg.segments
    : [false, false, false, false, false, false, false];

  const matA = readBit(ctx, 'MAT_A');
  const matB = readBit(ctx, 'MAT_B');
  const matC = readBit(ctx, 'MAT_C');
  const matD = readBit(ctx, 'MAT_D');
  const matBlVal = ctx.snapshot.pinValues[makePinKey(ctx.slotId, 'MAT_BL')];
  const matActive = isModule15SectionActive(switches.matAlwaysOn, matBlVal);
  const matrixPos = decodeKarnaughMatrix(matA, matB, matC, matD);

  const cellW = 19;
  const cellH = 19;
  const gridX = 72;
  const gridY = 272;
  const segLetters = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];

  return (
    <ModulePanelShell code="15">
      {/* Upper section: 7-segment decoder */}
      <g>
        {/* Pulse icon & trace from BL jack through mode switch to top of decoder */}
        <PulseIcon x={15} y={34} />
        <polyline
          points="22,50 42,50"
          fill="none"
          stroke={SL1_STROKE}
          strokeWidth={1.0}
          pointerEvents="none"
        />
        <polyline
          points="53,55 79,55 79,74"
          fill="none"
          stroke={SL1_STROKE}
          strokeWidth={1.05}
          pointerEvents="none"
        />
        <MiniBlToggleSwitch
          x={42}
          y={45}
          alwaysOn={switches.segAlwaysOn}
          ariaLabel="Przełącznik wygaszania dekodera 7-segm. (1 / gniazdo)"
          onToggle={() => onToggleBl?.('seg')}
        />

        <g pointerEvents="none">
          {(['A', 'B', 'C', 'D'] as const).map((lbl, idx) => {
            const y = 86 + idx * 24;
            return (
              <g key={`seg-${lbl}`}>
                <SignalLabel text={lbl} x={5} y={y + 3} anchor="start" fontSize={7.6} />
                <line x1={22} y1={y} x2={60} y2={y} stroke={SL1_STROKE} strokeWidth={1.1} />
              </g>
            );
          })}

          <rect x={60} y={74} width={38} height={96} fill={SL1_YELLOW} stroke={SL1_STROKE} strokeWidth={1.2} />
          <text
            x={74}
            y={122}
            textAnchor="middle"
            transform="rotate(-90 74 122)"
            fontSize={8.0}
            fontWeight={700}
            fill={SL1_STROKE}
          >
            DEKODER
          </text>
          <text
            x={86}
            y={122}
            textAnchor="middle"
            transform="rotate(-90 86 122)"
            fontSize={7.4}
            fontWeight={700}
            fill={SL1_STROKE}
          >
            16/7-segm.
          </text>

          {/* Top flat green segment legend '8' */}
          <PrintedSegmentLegend x={124} y={44} />

          {/* 7 short horizontal segment lines a..g between decoder and active red display */}
          {segLetters.map((sLbl, idx) => {
            const ly = 116 + idx * 7.2;
            return (
              <g key={sLbl}>
                <line x1={98} y1={ly} x2={122} y2={ly} stroke={SL1_STROKE} strokeWidth={0.95} />
                <text x={110} y={ly - 1.2} textAnchor="middle" fontSize={6.2} fontWeight={700} fill="#1b1b19">
                  {sLbl}
                </text>
              </g>
            );
          })}

          {/* Active bottom red 7-segment display */}
          <SevenSegmentDisplay x={122} y={112} segments={visibleSegments} />
        </g>
      </g>

      {/* Divider line */}
      <line x1={8} y1={224} x2={168} y2={224} stroke="#a3a49e" strokeWidth={1} pointerEvents="none" />

      {/* Lower section: 4x4 Gray-code Karnaugh LED matrix */}
      <g>
        {/* Pulse icon & trace from BL jack through mode switch to top edge of 4x4 matrix */}
        <PulseIcon x={15} y={240} />
        <polyline
          points="22,256 42,256"
          fill="none"
          stroke={SL1_STROKE}
          strokeWidth={1.0}
          pointerEvents="none"
        />
        <polyline
          points="53,261 81,261 81,272"
          fill="none"
          stroke={SL1_STROKE}
          strokeWidth={1.05}
          pointerEvents="none"
        />
        <MiniBlToggleSwitch
          x={42}
          y={251}
          alwaysOn={switches.matAlwaysOn}
          ariaLabel="Przełącznik wygaszania matrycy 4×4 (1 / gniazdo)"
          onToggle={() => onToggleBl?.('mat')}
        />

        <g pointerEvents="none">
          {(['A', 'B', 'C', 'D'] as const).map((lbl, idx) => {
            const y = 294 + idx * 24;
            return (
              <g key={`mat-${lbl}`}>
                <SignalLabel text={lbl} x={5} y={y + 3} anchor="start" fontSize={7.6} />
                <line x1={22} y1={y} x2={gridX} y2={y} stroke={SL1_STROKE} strokeWidth={1.1} />
              </g>
            );
          })}

          {/* Corner diagonal header (AB cols / CD rows) */}
          <rect x={gridX} y={gridY} width={cellW} height={cellH} fill="#d2d3cd" stroke={SL1_STROKE} strokeWidth={1} />
          <line x1={gridX} y1={gridY} x2={gridX + cellW} y2={gridY + cellH} stroke={SL1_STROKE} strokeWidth={0.9} />
          <text x={gridX + 12.5} y={gridY + 8} textAnchor="middle" fontSize={6.2} fontWeight={700} fill={SL1_STROKE}>
            AB
          </text>
          <text x={gridX + 6.5} y={gridY + 16.5} textAnchor="middle" fontSize={6.2} fontWeight={700} fill={SL1_STROKE}>
            CD
          </text>

          {/* Column Gray headers */}
          {GRAY_CODE_2BIT.map((code, c) => (
            <g key={`col-${code}`}>
              <rect
                x={gridX + (c + 1) * cellW}
                y={gridY}
                width={cellW}
                height={cellH}
                fill="#d2d3cd"
                stroke={SL1_STROKE}
                strokeWidth={1}
              />
              <text
                x={gridX + (c + 1.5) * cellW}
                y={gridY + 13}
                textAnchor="middle"
                fontSize={8.2}
                fontWeight={700}
                fill={SL1_STROKE}
              >
                {code}
              </text>
            </g>
          ))}

          {/* Row Gray headers + 4x4 yellow cells with LEDs */}
          {GRAY_CODE_2BIT.map((code, r) => (
            <g key={`row-${code}`}>
              <rect
                x={gridX}
                y={gridY + (r + 1) * cellH}
                width={cellW}
                height={cellH}
                fill="#d2d3cd"
                stroke={SL1_STROKE}
                strokeWidth={1}
              />
              <text
                x={gridX + cellW / 2}
                y={gridY + (r + 1.5) * cellH + 3.2}
                textAnchor="middle"
                fontSize={8.2}
                fontWeight={700}
                fill={SL1_STROKE}
              >
                {code}
              </text>

              {GRAY_CODE_2BIT.map((_, c) => {
                const isLit = matActive && r === matrixPos.row && c === matrixPos.col;
                const cx = gridX + (c + 1.5) * cellW;
                const cy = gridY + (r + 1.5) * cellH;
                return (
                  <g key={`cell-${r}-${c}`}>
                    <rect
                      x={gridX + (c + 1) * cellW}
                      y={gridY + (r + 1) * cellH}
                      width={cellW}
                      height={cellH}
                      fill={SL1_YELLOW}
                      stroke={SL1_STROKE}
                      strokeWidth={1}
                    />
                    <LedDot x={cx} y={cy} lit={isLit} color="red" radius={3.1} />
                  </g>
                );
              })}
            </g>
          ))}
        </g>
      </g>

      <ModuleJacksAndLeds code="15" ctx={ctx} />
    </ModulePanelShell>
  );
}

export function Module16Panel({
  ctx,
  switches = { ghPulseMode: false },
  onToggleGhMode,
}: {
  ctx: ModuleInteractionContext;
  switches?: Module16SwitchState;
  onToggleGhMode?: () => void;
}) {
  const letters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
  const gY = 76 + 6 * 34;
  const hY = 76 + 7 * 34;

  return (
    <ModulePanelShell code="16">
      {/* Top 1/0 printed legend dots (no glowing LEDs) */}
      <g pointerEvents="none">
        <text x={50} y={36} fontSize={8.2} fontWeight={700} fill="#1f1f1d">
          1
        </text>
        <circle cx={60} cy={33.2} r={2.1} fill="#dc2626" />
        <text x={50} y={48} fontSize={8.2} fontWeight={700} fill="#1f1f1d">
          0
        </text>
        <circle cx={60} cy={45.2} r={2.1} fill="#16a34a" />
      </g>

      {/* Indicators A..H (single jack + oval LED each) */}
      {letters.map((lbl, i) => {
        const y = 76 + i * 34;
        return (
          <g key={lbl} pointerEvents="none">
            <text x={22} y={y + 4} fontSize={11} fontWeight={700} fill="#1b1b19">
              {lbl}
            </text>
            <line x1={44} y1={y} x2={72} y2={y} stroke={SL1_STROKE} strokeWidth={1.2} />
          </g>
        );
      })}

      {/* Clickable mode switch beside G and H with red pulse icons */}
      <g>
        <PulseIcon x={82} y={gY - 12} />
        <PulseIcon x={82} y={hY - 12} />
        <line x1={96} y1={gY - 4} x2={104} y2={gY - 4} stroke={SL1_STROKE} strokeWidth={0.9} pointerEvents="none" />
        <line x1={96} y1={hY - 4} x2={104} y2={hY - 4} stroke={SL1_STROKE} strokeWidth={0.9} pointerEvents="none" />
        <g
          role="switch"
          aria-checked={switches.ghPulseMode}
          aria-label="Przełącznik trybu wskaźników G/H"
          tabIndex={0}
          className="cursor-pointer focus:outline-none"
          onClick={(e) => {
            e.stopPropagation();
            onToggleGhMode?.();
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              e.stopPropagation();
              onToggleGhMode?.();
            }
          }}
        >
          <rect
            x={98}
            y={gY + 4}
            width={13}
            height={hY - gY - 8}
            rx={2.5}
            fill="#1f211f"
            stroke="#0d0e0d"
            strokeWidth={0.8}
          />
          <rect
            x={99.8}
            y={switches.ghPulseMode ? hY - 15 : gY + 6}
            width={9.4}
            height={9.5}
            rx={1.5}
            fill={switches.ghPulseMode ? '#dc2626' : '#d4d4d8'}
            stroke="#111110"
            strokeWidth={0.6}
          />
        </g>
        <circle
          cx={104.5}
          cy={hY + 6}
          r={1.7}
          fill={switches.ghPulseMode ? '#dc2626' : '#52525b'}
          pointerEvents="none"
        />
      </g>

      {/* +5V Power LED & ZWARCIE short-circuit LED */}
      <g pointerEvents="none">
        <LedDot x={46} y={372} lit color="red" radius={3.4} />
        <text x={56} y={375.5} fontSize={8.8} fontWeight={700} fill="#1b1b19">
          +5V
        </text>

        <LedDot x={46} y={394} lit={ctx.snapshot.hasShort} color="red" radius={3.8} />
        <text
          x={56}
          y={397.5}
          fontSize={8.6}
          fontWeight={800}
          fill={ctx.snapshot.hasShort ? '#dc2626' : '#1b1b19'}
        >
          ZWARCIE
        </text>

        {/* Red dot + 1" log label at left end of 1 log bus */}
        <circle cx={10} cy={420} r={2.1} fill="#dc2626" />
        <text x={15} y={422.5} fontSize={8.8} fontWeight={700} fill="#1b1b19">
          1&quot; log
        </text>
      </g>

      <ModuleJacksAndLeds code="16" ctx={ctx} />
    </ModulePanelShell>
  );
}
