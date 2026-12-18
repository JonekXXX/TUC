import type { ModuleCode } from '../engine/types.ts';
import {
  ModuleJacksAndLeds,
  ModulePanelShell,
  SL1_STROKE,
  SL1_YELLOW,
  SignalLabel,
  type ModuleInteractionContext,
} from './SvgPrimitives.tsx';

export function FlipFlopPanel({
  code,
  ctx,
}: {
  code: Extract<ModuleCode, '07' | '08' | '09'>;
  ctx: ModuleInteractionContext;
}) {
  const isJK = code === '07';
  const dataLabel = code === '08' ? 'T' : 'D';
  const boxX = 64;
  const boxW = 54;
  const boxH = 108;

  return (
    <ModulePanelShell code={code}>
      {[138, 342].map((cy, idx) => {
        const boxTop = cy - boxH / 2;
        const boxBottom = cy + boxH / 2;
        const boxMidX = boxX + boxW / 2;

        return (
          <g key={`ff-${idx}`} pointerEvents="none">
            {/* Top ~S 90-degree stepped trace from left-shifted jacks (x=58) to top center (x=91) */}
            <polyline
              points={`58,${cy - 78} ${boxMidX},${cy - 78} ${boxMidX},${boxTop}`}
              fill="none"
              stroke={SL1_STROKE}
              strokeWidth={1.2}
            />
            {/* Bottom ~R 90-degree stepped trace from left-shifted jacks (x=58) to bottom center (x=91) */}
            <polyline
              points={`58,${cy + 78} ${boxMidX},${cy + 78} ${boxMidX},${boxBottom}`}
              fill="none"
              stroke={SL1_STROKE}
              strokeWidth={1.2}
            />

            {/* Left input traces */}
            {isJK ? (
              <>
                <line x1={29} y1={cy - 26} x2={boxX} y2={cy - 26} stroke={SL1_STROKE} strokeWidth={1.2} />
                <line x1={29} y1={cy} x2={boxX} y2={cy} stroke={SL1_STROKE} strokeWidth={1.2} />
                <line x1={29} y1={cy + 26} x2={boxX} y2={cy + 26} stroke={SL1_STROKE} strokeWidth={1.2} />
              </>
            ) : (
              <>
                <line x1={29} y1={cy - 20} x2={boxX} y2={cy - 20} stroke={SL1_STROKE} strokeWidth={1.2} />
                <line x1={29} y1={cy + 16} x2={boxX} y2={cy + 16} stroke={SL1_STROKE} strokeWidth={1.2} />
              </>
            )}

            {/* Right output traces */}
            <line x1={boxX + boxW} y1={cy - 22} x2={150} y2={cy - 22} stroke={SL1_STROKE} strokeWidth={1.2} />
            <line x1={boxX + boxW} y1={cy + 22} x2={150} y2={cy + 22} stroke={SL1_STROKE} strokeWidth={1.2} />

            {/* Narrower & taller yellow IC block */}
            <rect
              x={boxX}
              y={boxTop}
              width={boxW}
              height={boxH}
              fill={SL1_YELLOW}
              stroke={SL1_STROKE}
              strokeWidth={1.2}
            />

            {/* Async S / R labels inside block */}
            <SignalLabel text="~S" x={boxMidX} y={boxTop + 13} anchor="middle" fontSize={10} />
            <SignalLabel text="~R" x={boxMidX} y={boxBottom - 5} anchor="middle" fontSize={10} />

            {/* Left input labels + rising-edge triangle */}
            {isJK ? (
              <>
                <SignalLabel text="J" x={boxX + 7} y={cy - 22} anchor="start" fontSize={10} />
                <polyline
                  points={`${boxX},${cy - 5} ${boxX + 7},${cy} ${boxX},${cy + 5}`}
                  fill="none"
                  stroke={SL1_STROKE}
                  strokeWidth={1.2}
                />
                <SignalLabel text="C" x={boxX + 10} y={cy + 3.5} anchor="start" fontSize={10} />
                <SignalLabel text="K" x={boxX + 7} y={cy + 30} anchor="start" fontSize={10} />
              </>
            ) : (
              <>
                <SignalLabel text={dataLabel} x={boxX + 7} y={cy - 16} anchor="start" fontSize={10} />
                <polyline
                  points={`${boxX},${cy + 11} ${boxX + 7},${cy + 16} ${boxX},${cy + 21}`}
                  fill="none"
                  stroke={SL1_STROKE}
                  strokeWidth={1.2}
                />
                <SignalLabel text="C" x={boxX + 10} y={cy + 19.5} anchor="start" fontSize={10} />
              </>
            )}

            {/* Right output labels */}
            <SignalLabel text="Q" x={boxX + boxW - 6} y={cy - 18.5} anchor="end" fontSize={10} />
            <SignalLabel text="~Q" x={boxX + boxW - 6} y={cy + 25.5} anchor="end" fontSize={10} />
          </g>
        );
      })}

      <ModuleJacksAndLeds code={code} ctx={ctx} />
    </ModulePanelShell>
  );
}
