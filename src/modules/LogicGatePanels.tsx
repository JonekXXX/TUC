import type { ModuleCode } from '../engine/types.ts';
import {
  ModuleJacksAndLeds,
  ModulePanelShell,
  SL1_PANEL_BG,
  SL1_STROKE,
  SL1_YELLOW,
  type ModuleInteractionContext,
} from './SvgPrimitives.tsx';

type GateKind = 'NAND' | 'OR' | 'NOR' | 'XOR' | 'XNOR';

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
  const hasBubble = kind === 'NAND' || kind === 'NOR' || kind === 'XNOR';
  const hasXorArc = kind === 'XOR' || kind === 'XNOR';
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
  const lastIdx = inputJackYs.length - 1;

  return (
    <g pointerEvents="none">
      {/* Input wires with 90-degree bends when jack Y differs from gate attach Y */}
      {inputJackYs.map((jy, idx) => {
        const ay = attachYs[idx];
        const targetX = hasXorArc ? left - 4.5 : inputAttachX;
        if (Math.abs(jy - ay) < 0.5) {
          return (
            <line
              key={idx}
              x1={jackRightX}
              y1={jy}
              x2={targetX}
              y2={ay}
              stroke={SL1_STROKE}
              strokeWidth={1.15}
            />
          );
        }
        const stepX = bendStepX + (idx === 0 || idx === lastIdx ? 0 : 4);
        return (
          <polyline
            key={idx}
            points={`${jackRightX},${jy} ${stepX},${jy} ${stepX},${ay} ${targetX},${ay}`}
            fill="none"
            stroke={SL1_STROKE}
            strokeWidth={1.15}
            strokeLinejoin="miter"
          />
        );
      })}

      {/* Output wire to LED / jacks */}
      <line x1={outStart} y1={cy} x2={outputTargetX} y2={cy} stroke={SL1_STROKE} strokeWidth={1.2} />

      {/* XOR/XNOR detached double input arc */}
      {hasXorArc && (
        <path
          d={`M ${left - 6.5} ${top} Q ${left + 1.5} ${cy} ${left - 6.5} ${bottom}`}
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

/** Authentic SL-1 8-input NAND (04) and 8-input NOR (05) with straight spine / scalloped wings */
function Gate8Symbol({
  kind,
  cy,
  ys,
  jackRightX,
  left,
  bodyWidth,
  bodyHeight,
  outputTargetX,
}: {
  kind: 'NAND' | 'NOR';
  cy: number;
  ys: number[];
  jackRightX: number;
  left: number;
  bodyWidth: number;
  bodyHeight: number;
  outputTargetX: number;
}) {
  const top = cy - bodyHeight / 2;
  const bottom = cy + bodyHeight / 2;
  const bubbleR = 3.2;
  const rightBody = left + bodyWidth - bubbleR * 2;
  const outStart = left + bodyWidth;

  const bodyPath =
    kind === 'NAND'
      ? `M ${left} ${top} L ${left + bodyWidth * 0.44} ${top} A ${bodyWidth * 0.48} ${bodyHeight / 2} 0 0 1 ${left + bodyWidth * 0.44} ${bottom} L ${left} ${bottom} Z`
      : `M ${left} ${top} Q ${left + bodyWidth * 0.56} ${top} ${rightBody} ${cy} Q ${left + bodyWidth * 0.56} ${bottom} ${left} ${bottom} Q ${left + 7.5} ${cy} ${left} ${top} Z`;

  return (
    <g pointerEvents="none">
      {/* Straight horizontal input stubs — zero stepped Manhattan spaghetti */}
      {ys.map((y, idx) => {
        const entersBody = kind === 'NOR' && (idx === 3 || idx === 4);
        return (
          <line
            key={idx}
            x1={jackRightX}
            y1={y}
            x2={entersBody ? left + 4.0 : left}
            y2={y}
            stroke={SL1_STROKE}
            strokeWidth={1.2}
          />
        );
      })}

      {kind === 'NAND' ? (
        <line
          x1={left}
          y1={ys[0]}
          x2={left}
          y2={ys[ys.length - 1]}
          stroke={SL1_STROKE}
          strokeWidth={1.3}
        />
      ) : (
        <>
          {/* Scalloped extension wings matching physical SL-1 Module 05 */}
          <path
            d={`M ${left} ${ys[0]} Q ${left + 4.5} ${(ys[0] + ys[1]) / 2} ${left} ${ys[1]} Q ${left + 4.5} ${(ys[1] + ys[2]) / 2} ${left} ${ys[2]} Q ${left + 4.0} ${(ys[2] + top) / 2} ${left} ${top}`}
            fill="none"
            stroke={SL1_STROKE}
            strokeWidth={1.3}
            strokeLinejoin="round"
          />
          <path
            d={`M ${left} ${bottom} Q ${left + 4.0} ${(bottom + ys[5]) / 2} ${left} ${ys[5]} Q ${left + 4.5} ${(ys[5] + ys[6]) / 2} ${left} ${ys[6]} Q ${left + 4.5} ${(ys[6] + ys[7]) / 2} ${left} ${ys[7]}`}
            fill="none"
            stroke={SL1_STROKE}
            strokeWidth={1.3}
            strokeLinejoin="round"
          />
        </>
      )}

      {/* Output line to LED / twin output jacks */}
      <line x1={outStart} y1={cy} x2={outputTargetX} y2={cy} stroke={SL1_STROKE} strokeWidth={1.2} />

      {/* Yellow gate body */}
      <path d={bodyPath} fill={SL1_YELLOW} stroke={SL1_STROKE} strokeWidth={1.2} strokeLinejoin="round" />

      {/* Negation bubble filled with panel background color */}
      <circle
        cx={rightBody + bubbleR}
        cy={cy}
        r={bubbleR}
        fill={SL1_PANEL_BG}
        stroke={SL1_STROKE}
        strokeWidth={1.15}
      />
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
  return (
    <ModulePanelShell code={code}>
      {code === '02' && (
        <>
          {[0, 1, 2, 3].map((idx) => {
            const cy = 58 + idx * 52;
            return (
              <GateSymbol
                key={`g2-${idx}`}
                kind="NAND"
                cx={66}
                cy={cy}
                bodyWidth={42}
                bodyHeight={30}
                inputJackYs={[cy - 9, cy + 9]}
              />
            );
          })}
          {[
            { cy: 294, ys: [261, 283, 305, 327] },
            { cy: 392, ys: [359, 381, 403, 425] },
          ].map((gate, idx) => (
            <Gate8Symbol
              key={`g4-${idx}`}
              kind="NAND"
              cy={gate.cy}
              ys={gate.ys}
              jackRightX={29}
              left={45}
              bodyWidth={42}
              bodyHeight={36}
              outputTargetX={111}
            />
          ))}
        </>
      )}

      {code === '03' && (
        <>
          {[0, 1, 2, 3].map((idx) => {
            const cy = 62 + idx * 58;
            return (
              <GateSymbol
                key={`g2-${idx}`}
                kind="OR"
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
                kind="OR"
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
            { cy: 125, ys: [48, 70, 92, 114, 136, 158, 180, 202] },
            { cy: 339, ys: [262, 284, 306, 328, 350, 372, 394, 416] },
          ].map((gate, idx) => (
            <Gate8Symbol
              key={`g8-${idx}`}
              kind={code === '04' ? 'NAND' : 'NOR'}
              cy={gate.cy}
              ys={gate.ys}
              jackRightX={code === '04' ? 28 : 29}
              left={code === '04' ? 44 : 43}
              bodyWidth={46}
              bodyHeight={36}
              outputTargetX={code === '04' ? 114 : 120}
            />
          ))}
        </>
      )}

      {code === '06' &&
        [0, 1, 2, 3, 4, 5, 6, 7].map((idx) => {
          const cy = 56 + idx * 51;
          return (
            <GateSymbol
              key={`xor-${idx}`}
              kind={idx < 4 ? 'XNOR' : 'XOR'}
              cx={67}
              cy={cy}
              bodyWidth={38}
              bodyHeight={28}
              inputJackYs={[cy - 9, cy + 9]}
              outputTargetX={110}
            />
          );
        })}

      <ModuleJacksAndLeds code={code} ctx={ctx} />
    </ModulePanelShell>
  );
}
