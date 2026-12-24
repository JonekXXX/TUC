import type { Module01Controls } from '../engine/types.ts';
import {
  ModuleJacksAndLeds,
  ModulePanelShell,
  SignalLabel,
  type ModuleInteractionContext,
} from './SvgPrimitives.tsx';

export interface Module01Props {
  ctx: ModuleInteractionContext;
  controls: Module01Controls;
  onToggleSwitch: (switchId: string) => void;
  onSetButton: (buttonId: string, pressed: boolean) => void;
  onToggleClock: () => void;
}

function TactilePushbutton({
  x,
  y,
  label,
  active,
  variant,
  onClick,
  onPressChange,
}: {
  x: number;
  y: number;
  label: string;
  active: boolean;
  variant: 'blue' | 'green';
  onClick?: () => void;
  onPressChange?: (pressed: boolean) => void;
}) {
  const fill =
    variant === 'blue'
      ? active
        ? '#1d56a8'
        : '#153b75'
      : active
        ? '#1ea953'
        : '#15763b';
  const border = variant === 'blue' ? '#0e2447' : '#0b4421';
  const topHighlight = variant === 'blue' ? '#4f86d4' : '#4ad67f';

  return (
    <g
      role={onClick ? 'switch' : 'button'}
      aria-checked={onClick ? active : undefined}
      aria-label={onClick ? `Przełącznik bistabilny ${label}` : `Przycisk astabilny ${label}`}
      tabIndex={0}
      className="cursor-pointer focus:outline-none"
      onClick={(e) => {
        e.stopPropagation();
        onClick?.();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          e.stopPropagation();
          onClick?.();
        }
      }}
      onPointerDown={(e) => {
        if (!onPressChange) return;
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
        onPressChange(true);
      }}
      onPointerUp={(e) => {
        if (!onPressChange) return;
        e.stopPropagation();
        onPressChange(false);
      }}
      onPointerCancel={() => onPressChange?.(false)}
      onLostPointerCapture={() => onPressChange?.(false)}
    >
      {/* Recess bezel */}
      <rect x={x - 16} y={y - 16} width={32} height={32} rx={3} fill="#2c2d2a" stroke="#181917" strokeWidth={1} />
      {/* Cap */}
      <rect
        x={x - 13.5}
        y={y - 13.5 + (active ? 1 : 0)}
        width={27}
        height={27}
        rx={2.5}
        fill={fill}
        stroke={border}
        strokeWidth={1}
      />
      {/* Top specular bevel */}
      <line
        x1={x - 11.5}
        y1={y - 11.5 + (active ? 1 : 0)}
        x2={x + 11.5}
        y2={y - 11.5 + (active ? 1 : 0)}
        stroke={topHighlight}
        strokeWidth={1.3}
        opacity={active ? 0.85 : 0.45}
      />
      {active && (
        <rect
          x={x - 13.5}
          y={y - 12.5}
          width={27}
          height={27}
          rx={2.5}
          fill="none"
          stroke="#ffffff"
          strokeWidth={0.8}
          opacity={0.45}
        />
      )}
      <text
        x={x}
        y={y + 4.5 + (active ? 1 : 0)}
        textAnchor="middle"
        fill="#ffffff"
        fontSize={12}
        fontWeight={700}
        fontFamily="ui-sans-serif, system-ui, sans-serif"
        pointerEvents="none"
      >
        {label}
      </text>
    </g>
  );
}

export function Module01Panel({
  ctx,
  controls,
  onToggleSwitch,
  onSetButton,
  onToggleClock,
}: Module01Props) {
  return (
    <ModulePanelShell code="01">
      {/* Vertical section labels matching physical SL-1 */}
      <text
        x={10}
        y={124}
        textAnchor="middle"
        transform="rotate(-90 10 124)"
        fontSize={7.6}
        fontWeight={700}
        letterSpacing={0.5}
        fill="#242422"
        pointerEvents="none"
      >
        ZADAJNIKI ASTABILNE
      </text>
      <text
        x={130}
        y={202}
        textAnchor="middle"
        transform="rotate(-90 130 202)"
        fontSize={7.4}
        fontWeight={700}
        letterSpacing={0.5}
        fill="#242422"
        pointerEvents="none"
      >
        ZADAJNIKI BISTABILNE
      </text>

      {/* Left column: Momentary buttons Y0, Y1, Y2 -> X10..X12 */}
      {(['Y0', 'Y1', 'Y2'] as const).map((btnId, k) => {
        const baseY = 66 + k * 58;
        const n = 10 + k;
        const pressed = Boolean(controls.buttons[btnId]);
        return (
          <g key={btnId}>
            <line x1={52} y1={baseY - 10} x2={80} y2={baseY - 10} stroke="#222220" strokeWidth={1.1} />
            <line x1={52} y1={baseY + 10} x2={80} y2={baseY + 10} stroke="#222220" strokeWidth={1.1} />
            <line x1={52} y1={baseY - 10} x2={52} y2={baseY + 10} stroke="#222220" strokeWidth={1.1} />
            <TactilePushbutton
              x={36}
              y={baseY}
              label={btnId}
              active={pressed}
              variant="green"
              onPressChange={(p) => onSetButton(btnId, p)}
            />
            <SignalLabel text={`X${n}`} x={106} y={baseY - 7} anchor="start" fontSize={8.5} />
            <SignalLabel text={`~X${n}`} x={106} y={baseY + 13} anchor="start" fontSize={8.5} />
          </g>
        );
      })}

      {/* Left column: Bistable switches X8, X9 */}
      {([8, 9] as const).map((num, idx) => {
        const baseY = 246 + idx * 56;
        const swId = `X${num}`;
        const active = Boolean(controls.switches[swId]);
        return (
          <g key={swId}>
            <line x1={52} y1={baseY - 10} x2={80} y2={baseY - 10} stroke="#222220" strokeWidth={1.1} />
            <line x1={52} y1={baseY + 10} x2={80} y2={baseY + 10} stroke="#222220" strokeWidth={1.1} />
            <line x1={52} y1={baseY - 10} x2={52} y2={baseY + 10} stroke="#222220" strokeWidth={1.1} />
            <TactilePushbutton
              x={36}
              y={baseY}
              label={swId}
              active={active}
              variant="blue"
              onClick={() => onToggleSwitch(swId)}
            />
            <SignalLabel text={`X${num}`} x={106} y={baseY - 7} anchor="start" fontSize={8.5} />
            <SignalLabel text={`~X${num}`} x={106} y={baseY + 13} anchor="start" fontSize={8.5} />
          </g>
        );
      })}

      {/* Square wave generator 1 Hz */}
      <g>
        <text x={34} y={331} textAnchor="middle" fontSize={6.5} fontWeight={700} fill="#1f1f1d">
          GENERATOR
        </text>
        <text x={34} y={339} textAnchor="middle" fontSize={6.5} fontWeight={700} fill="#1f1f1d">
          PRZEBIEGÓW
        </text>
        <text x={34} y={347} textAnchor="middle" fontSize={6.5} fontWeight={700} fill="#1f1f1d">
          PROSTOKĄTNYCH
        </text>

        {/* Dark charcoal-green toggle switch with up/down arrows */}
        <g
          role="switch"
          aria-checked={controls.clockRunning}
          aria-label="Przełącznik generatora 1 Hz"
          tabIndex={0}
          className="cursor-pointer focus:outline-none"
          onClick={(e) => {
            e.stopPropagation();
            onToggleClock();
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              e.stopPropagation();
              onToggleClock();
            }
          }}
        >
          <rect x={21} y={354} width={26} height={36} rx={2.5} fill="#191d1b" stroke="#0d0f0e" strokeWidth={1} />
          <rect
            x={23.5}
            y={controls.clockRunning ? 356.5 : 372}
            width={21}
            height={15.5}
            rx={1.5}
            fill={controls.clockRunning ? '#166534' : '#252b27'}
            stroke="#0f1713"
            strokeWidth={0.8}
          />
          <text
            x={34}
            y={367}
            textAnchor="middle"
            fontSize={10}
            fontWeight={800}
            fill={controls.clockRunning ? '#86efac' : '#a1a1aa'}
            pointerEvents="none"
          >
            ↑
          </text>
          <text
            x={34}
            y={383}
            textAnchor="middle"
            fontSize={10}
            fontWeight={800}
            fill={controls.clockRunning ? '#71717a' : '#e4e4e7'}
            pointerEvents="none"
          >
            ↓
          </text>
        </g>

        {/* Indicator dots (1 & 0), square wave icon, CLK output trace (3 jacks), f=1Hz */}
        <circle
          cx={59}
          cy={355}
          r={2.3}
          fill={controls.clockRunning && controls.clockLevel === 1 ? '#dc2626' : '#4a1c1c'}
          stroke="#2c2d2a"
          strokeWidth={0.5}
        />
        <text x={65} y={357.5} fontSize={7.2} fontWeight={700} fill="#1a1a18">
          1
        </text>
        <circle
          cx={59}
          cy={366}
          r={2.3}
          fill={!controls.clockRunning || controls.clockLevel === 0 ? '#16a34a' : '#1b2b20'}
          stroke="#2c2d2a"
          strokeWidth={0.5}
        />
        <text x={65} y={368.5} fontSize={7.2} fontWeight={700} fill="#1a1a18">
          0
        </text>

        <polyline
          points="75,367 80,367 80,356 88,356 88,367 96,367 96,356 104,356 104,367 112,367 112,356 116,356"
          fill="none"
          stroke="#1a1a18"
          strokeWidth={1.3}
        />
        {/* Output trace connecting switch to CLK LED and 3 horizontal jacks */}
        <line x1={47} y1={380} x2={109} y2={380} stroke="#222220" strokeWidth={1.1} />

        <text x={92} y={397} textAnchor="middle" fontSize={8.5} fontWeight={700} fill="#1a1a18">
          f = 1Hz
        </text>
      </g>

      {/* 0 log ground rail (all 8 horizontal jacks, no ground symbol) */}
      <g pointerEvents="none">
        <circle cx={14} cy={418.5} r={2.2} fill="#16a34a" />
        <text x={20} y={421.5} fontSize={9} fontWeight={700} fill="#1a1a18">
          0 log
        </text>
      </g>

      {/* Right column: Bistable switches X0..X7 */}
      {Array.from({ length: 8 }, (_, i) => {
        const baseY = 64 + i * 48;
        const swId = `X${i}`;
        const active = Boolean(controls.switches[swId]);
        return (
          <g key={swId}>
            <line x1={174} y1={baseY - 10} x2={204} y2={baseY - 10} stroke="#222220" strokeWidth={1.1} />
            <line x1={174} y1={baseY + 10} x2={204} y2={baseY + 10} stroke="#222220" strokeWidth={1.1} />
            <line x1={174} y1={baseY - 10} x2={174} y2={baseY + 10} stroke="#222220" strokeWidth={1.1} />
            <TactilePushbutton
              x={158}
              y={baseY}
              label={swId}
              active={active}
              variant="blue"
              onClick={() => onToggleSwitch(swId)}
            />
            <SignalLabel text={`X${i}`} x={232} y={baseY - 7} anchor="start" fontSize={8.5} />
            <SignalLabel text={`~X${i}`} x={232} y={baseY + 13} anchor="start" fontSize={8.5} />
          </g>
        );
      })}

      <ModuleJacksAndLeds code="01" ctx={ctx} />
    </ModulePanelShell>
  );
}
