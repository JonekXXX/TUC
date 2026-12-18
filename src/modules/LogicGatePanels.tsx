import { MODULE_SPECS } from '../engine/moduleSpecs.ts';
import type { ModuleCode } from '../engine/types.ts';
import {
  ModuleJacksAndLeds,
  ModulePanelShell,
  SL1_PANEL_BG,
  SL1_STROKE,
  SL1_YELLOW,
  type ModuleInteractionContext,
} from './SvgPrimitives.tsx';

type GateKind = 'NAND' | 'NOR' | 'XOR';

function GateSymbol({
  kind,
  cx,
  cy,
  bodyWidth = 42,
  bodyHeight = 32,
  inputJackYs,
  bodyInputYs,
  jackRightX = 29,
  bendStepX = 39,
  outputTargetX = 111,
}: {
  kind: GateKind;
  cx: number;
  cy: number;
  bodyWidth?: number;
  bodyHeight?: number;
  inputJackYs: number[];
  bodyInputYs?: number[];
  jackRightX?: number;
  bendStepX?: number;
  outputTargetX?: number;
}) {
  const left = cx - bodyWidth / 2;
  const top = cy - bodyHeight / 2;
  const bottom = cy + bodyHeight / 2;
  const hasBubble = kind === 'NAND' || kind === 'NOR';
  const bubbleR = 3.2;
  const rightBody = cx + bodyWidth / 2 - (hasBubble ? bubbleR : 0);

  let bodyPath = '';
  let inputAttachX = left;

  if (kind === 'NAND') {
    const straightEnd = left + bodyWidth * 0.45;
    bodyPath = `M ${left} ${top} L ${straightEnd} ${top} A ${bodyWidth * 0.55} ${bodyHeight / 2} 0 0 1 ${straightEnd} ${bottom} L ${left} ${bottom} Z`;
    inputAttachX = left;
  } else {
    // NOR & XOR curved body
    const curveBack = left + 7.5;
    bodyPath = `M ${left} ${top} Q ${left + bodyWidth * 0.58} ${top} ${rightBody} ${cy} Q ${left + bodyWidth * 0.58} ${bottom} ${left} ${bottom} Q ${curveBack} ${cy} ${left} ${top} Z`;
    inputAttachX = left + 3.8;
  }

  const outStart = hasBubble ? rightBody + bubbleR * 2 : rightBody;
  const attachYs = bodyInputYs ?? inputJackYs;

  return (
    <g pointerEvents="none">
      {/* Input wires with 90-degree bends when jack Y differs from gate attach Y */}
      {inputJackYs.map((jy, idx) => {
        const ay = attachYs[idx];
        const targetX = kind === 'XOR' ? left - 3.5 : inputAttachX;
        if (Math.abs(jy - ay) < 0.5) {
          return (
            <line
              key={idx}
              x1={jackRightX}
              y1={jy}
              x2={targetX}
              y2={ay}
              stroke={SL1_STROKE}
              strokeWidth={1.2}
            />
          );
        }
        const stepX = bendStepX + (idx === 0 || idx === inputJackYs.length - 1 ? 0 : 4);
        return (
          <polyline
            key={idx}
            points={`${jackRightX},${jy} ${stepX},${jy} ${stepX},${ay} ${targetX},${ay}`}
            fill="none"
            stroke={SL1_STROKE}
            strokeWidth={1.2}
            strokeLinejoin="miter"
          />
        );
      })}

      {/* Output wire to LED / jacks */}
      <line x1={outStart} y1={cy} x2={outputTargetX} y2={cy} stroke={SL1_STROKE} strokeWidth={1.2} />

      {/* XOR detached double input arc (uniform across all 6 XOR gates) */}
      {kind === 'XOR' && (
        <path
          d={`M ${left - 5.5} ${top} Q ${left + 2.5} ${cy} ${left - 5.5} ${bottom}`}
          fill="none"
          stroke={SL1_STROKE}
          strokeWidth={1.5}
          strokeLinecap="round"
        />
      )}

      {/* Yellow gate body */}
      <path d={bodyPath} fill={SL1_YELLOW} stroke={SL1_STROKE} strokeWidth={1.2} strokeLinejoin="round" />

      {/* Negation bubble filled with panel background color */}
      {hasBubble && (
        <circle
          cx={rightBody + bubbleR}
          cy={cy}
          r={bubbleR}
          fill={SL1_PANEL_BG}
          stroke={SL1_STROKE}
          strokeWidth={1.15}
        />
      )}
    </g>
  );
}

export function LogicGatePanel({
  code,
  ctx,
}: {
  code: Extract<ModuleCode, '02' | '03' | '04' | '05' | '06'>;
  ctx: ModuleInteractionContext;
}) {
  const width = MODULE_SPECS[code].widthPx;

  return (
    <ModulePanelShell code={code}>
      {(code === '02' || code === '03') && (
        <>
          {[0, 1, 2, 3].map((idx) => {
            const cy = 62 + idx * 58;
            return (
              <GateSymbol
                key={`g2-${idx}`}
                kind={code === '02' ? 'NAND' : 'NOR'}
                cx={66}
                cy={cy}
                bodyWidth={42}
                bodyHeight={32}
                inputJackYs={[cy - 9, cy + 9]}
              />
            );
          })}
          {[0, 1].map((idx) => {
            const cy = 312 + idx * 82;
            return (
              <GateSymbol
                key={`g3-${idx}`}
                kind={code === '02' ? 'NAND' : 'NOR'}
                cx={66}
                cy={cy}
                bodyWidth={44}
                bodyHeight={38}
                inputJackYs={[cy - 18, cy, cy + 18]}
                bodyInputYs={[cy - 11, cy, cy + 11]}
                bendStepX={37}
              />
            );
          })}
        </>
      )}

      {(code === '04' || code === '05') && (
        <>
          {[
            { cy: 117, ys: [54, 96, 138, 180] },
            { cy: 329, ys: [266, 308, 350, 392] },
          ].map((gate, idx) => (
            <GateSymbol
              key={`g4-${idx}`}
              kind={code === '04' ? 'NAND' : 'NOR'}
              cx={72}
              cy={gate.cy}
              bodyWidth={46}
              bodyHeight={46}
              inputJackYs={gate.ys}
              bodyInputYs={[gate.cy - 15, gate.cy - 5, gate.cy + 5, gate.cy + 15]}
              bendStepX={38}
              outputTargetX={width - 31}
            />
          ))}
        </>
      )}

      {code === '06' &&
        [0, 1, 2, 3, 4, 5].map((idx) => {
          const cy = 64 + idx * 66;
          return (
            <GateSymbol
              key={`xor-${idx}`}
              kind="XOR"
              cx={67}
              cy={cy}
              bodyWidth={38}
              bodyHeight={30}
              inputJackYs={[cy - 10, cy + 10]}
              outputTargetX={110}
            />
          );
        })}

      <ModuleJacksAndLeds code={code} ctx={ctx} />
    </ModulePanelShell>
  );
}
