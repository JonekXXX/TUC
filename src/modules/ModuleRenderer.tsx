import type { Module01Controls, SlotDefinition } from '../engine/types.ts';
import { Module15Panel, Module16Panel } from './DisplayAndPowerPanels.tsx';
import { FlipFlopPanel } from './FlipFlopPanels.tsx';
import { LogicGatePanel } from './LogicGatePanels.tsx';
import { Module01Panel } from './Module01Panel.tsx';
import { MsiPanel } from './MsiPanels.tsx';
import type { ModuleInteractionContext } from './SvgPrimitives.tsx';

export interface ModuleRendererProps {
  slot: SlotDefinition;
  ctx: ModuleInteractionContext;
  controls: Module01Controls;
  onToggleSwitch: (switchId: string) => void;
  onSetButton: (buttonId: string, pressed: boolean) => void;
  onToggleClock: () => void;
}

export function ModuleRenderer({
  slot,
  ctx,
  controls,
  onToggleSwitch,
  onSetButton,
  onToggleClock,
}: ModuleRendererProps) {
  switch (slot.moduleCode) {
    case '01':
      return (
        <Module01Panel
          ctx={ctx}
          controls={controls}
          onToggleSwitch={onToggleSwitch}
          onSetButton={onSetButton}
          onToggleClock={onToggleClock}
        />
      );
    case '02':
    case '03':
    case '04':
    case '05':
    case '06':
      return <LogicGatePanel code={slot.moduleCode} ctx={ctx} />;
    case '07':
    case '08':
    case '09':
      return <FlipFlopPanel code={slot.moduleCode} ctx={ctx} />;
    case '10':
    case '11':
    case '12':
    case '13':
    case '14':
      return <MsiPanel code={slot.moduleCode} ctx={ctx} />;
    case '15':
      return <Module15Panel ctx={ctx} />;
    case '16':
      return <Module16Panel ctx={ctx} />;
  }
}
