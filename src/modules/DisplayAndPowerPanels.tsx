import {
  GRAY_CODE_2BIT,
  decodeKarnaughMatrix,
  decodeSevenSegment,
} from '../engine/displayHelpers.ts';
import { makePinKey } from '../engine/moduleSpecs.ts';
import type { Bit } from '../engine/types.ts';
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

/** Small red pulse + 1 dot + switch contact pictogram seen on physical SL-1 modules 15 & 16 */
function PulseSwitchPictogram({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x}, ${y})`} pointerEvents="none">
      {/* Red square pulse icon */}
      <polyline
        points="0,7 4,7 4,1 10,1 10,7 14,7"
        fill="none"
        stroke="#dc2626"
        strokeWidth={1.2}
      />
      {/* Switch / contact pictogram */}
      <line x1={18} y1={7} x2={22} y2={7} stroke="#1f1f1d" strokeWidth={1.0} />
      <line x1={22} y1={7} x2={27} y2={2} stroke="#1f1f1d" strokeWidth={1.1} />
      <line x1={28} y1={7} x2={32} y2={7} stroke="#1f1f1d" strokeWidth={1.0} />
      {/* Tiny 1 • dot */}
      <text x={15} y={17} fontSize={6.5} fontWeight={700} fill="#1f1f1d">
        1
      </text>
      <circle cx={23} cy={14.8} r={1.6} fill="#dc2626" />
    </g>
  );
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

export function Module15Panel({ ctx }: { ctx: ModuleInteractionContext }) {
  const segA = readBit(ctx, 'SEG_A');
  const segB = readBit(ctx, 'SEG_B');
  const segC = readBit(ctx, 'SEG_C');
  const segD = readBit(ctx, 'SEG_D');
  const decoded7Seg = decodeSevenSegment(segA, segB, segC, segD);

  const matA = readBit(ctx, 'MAT_A');
  const matB = readBit(ctx, 'MAT_B');
  const matC = readBit(ctx, 'MAT_C');
  const matD = readBit(ctx, 'MAT_D');
  const matrixPos = decodeKarnaughMatrix(matA, matB, matC, matD);

  const cellW = 19;
  const cellH = 19;
  const gridX = 68;
  const gridY = 266;
  const segLetters = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];

  return (
    <ModulePanelShell code="15">
      {/* Upper section: 7-segment decoder */}
      <g pointerEvents="none">
        {/* Pulse + contact icon above input A */}
        <PulseSwitchPictogram x={16} y={48} />

        {(['A', 'B', 'C', 'D'] as const).map((lbl, idx) => {
          const y = 80 + idx * 24;
          return (
            <g key={`seg-${lbl}`}>
              <SignalLabel text={lbl} x={6} y={y + 3} anchor="start" fontSize={8.2} />
              <line x1={29} y1={y} x2={56} y2={y} stroke={SL1_STROKE} strokeWidth={1.1} />
            </g>
          );
        })}

        <rect x={56} y={68} width={38} height={96} fill={SL1_YELLOW} stroke={SL1_STROKE} strokeWidth={1.2} />
        <text
          x={70}
          y={116}
          textAnchor="middle"
          transform="rotate(-90 70 116)"
          fontSize={8.0}
          fontWeight={700}
          fill={SL1_STROKE}
        >
          DEKODER
        </text>
        <text
          x={82}
          y={116}
          textAnchor="middle"
          transform="rotate(-90 82 116)"
          fontSize={7.4}
          fontWeight={700}
          fill={SL1_STROKE}
        >
          16/7-segm.
        </text>

        {/* Top flat green segment legend '8' */}
        <PrintedSegmentLegend x={122} y={46} />

        {/* 7 short horizontal segment lines a..g between decoder and active red display */}
        {segLetters.map((sLbl, idx) => {
          const ly = 114 + idx * 7.2;
          return (
            <g key={sLbl}>
              <line x1={94} y1={ly} x2={120} y2={ly} stroke={SL1_STROKE} strokeWidth={0.95} />
              <text x={107} y={ly - 1.2} textAnchor="middle" fontSize={6.2} fontWeight={700} fill="#1b1b19">
                {sLbl}
              </text>
            </g>
          );
        })}

        {/* Active bottom red 7-segment display */}
        <SevenSegmentDisplay x={120} y={110} segments={decoded7Seg.segments} />
      </g>

      {/* Divider line */}
      <line x1={8} y1={222} x2={168} y2={222} stroke="#a3a49e" strokeWidth={1} pointerEvents="none" />

      {/* Lower section: 4x4 Gray-code Karnaugh LED matrix */}
      <g pointerEvents="none">
        {/* Pulse + contact icon above input A */}
        <PulseSwitchPictogram x={16} y={252} />

        {(['A', 'B', 'C', 'D'] as const).map((lbl, idx) => {
          const y = 286 + idx * 24;
          return (
            <g key={`mat-${lbl}`}>
              <SignalLabel text={lbl} x={6} y={y + 3} anchor="start" fontSize={8.2} />
              <line x1={29} y1={y} x2={68} y2={y} stroke={SL1_STROKE} strokeWidth={1.1} />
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
              const isLit = r === matrixPos.row && c === matrixPos.col;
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

      <ModuleJacksAndLeds code="15" ctx={ctx} />
    </ModulePanelShell>
  );
}

export function Module16Panel({ ctx }: { ctx: ModuleInteractionContext }) {
  const letters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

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
        <circle cx={60} cy={45.2} r={2.1} fill="#1f1f1d" />
      </g>

      {/* Indicators A..H */}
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

      {/* Two red pulse + switch contact pictograms to the right of G and H */}
      <PulseSwitchPictogram x={83} y={76 + 6 * 34 - 11} />
      <PulseSwitchPictogram x={83} y={76 + 7 * 34 - 11} />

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
