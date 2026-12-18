import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { App } from '../../App.tsx';
import { SlotConfigModal } from '../../components/SlotConfigModal.tsx';
import { Toolbar } from '../../components/Toolbar.tsx';
import { WireLayer } from '../../components/WireLayer.tsx';
import {
  ALL_MODULE_CODES,
  DEFAULT_ORDERED_SLOTS,
  DEFAULT_STATION_2_SLOTS,
  DEFAULT_STATION_3_SLOTS,
  MODULE_SPECS,
  makeJackId,
} from '../../engine/moduleSpecs.ts';
import { buildNetlist } from '../../engine/netlist.ts';
import {
  createDefaultModule01Controls,
  createInitialEngineState,
  stepSimulation,
} from '../../engine/simulator.ts';
import type { SlotDefinition, Wire } from '../../engine/types.ts';
import { ModuleRenderer } from '../ModuleRenderer.tsx';
import {
  PANEL_HEIGHT,
  computeBoardLayout,
  getModuleLocalGeometry,
} from '../boardGeometry.ts';

describe('SL-1 Module Geometry & SVG Render Verification', () => {
  it('matches every pin in MODULE_SPECS 01..16 to exact parallel jacks within panel bounds', () => {
    for (const code of ALL_MODULE_CODES) {
      const spec = MODULE_SPECS[code];
      const geo = getModuleLocalGeometry(code);

      const expectedJacks = new Set<string>();
      for (const pin of spec.pins) {
        for (let idx = 0; idx < pin.jackCount; idx++) {
          expectedJacks.add(`${pin.id}:${idx}`);
        }
      }

      const actualJacks = new Set<string>();
      for (const j of geo.jacks) {
        const key = `${j.pinId}:${j.jackIndex}`;
        expect(actualJacks.has(key), `Duplicate jack ${key} on module ${code}`).toBe(false);
        actualJacks.add(key);

        expect(Number.isFinite(j.x)).toBe(true);
        expect(Number.isFinite(j.y)).toBe(true);
        expect(j.x, `Module ${code} jack ${key} x out of bounds`).toBeGreaterThanOrEqual(8);
        expect(j.x, `Module ${code} jack ${key} x out of bounds`).toBeLessThanOrEqual(spec.widthPx - 8);
        expect(j.y, `Module ${code} jack ${key} y out of bounds`).toBeGreaterThanOrEqual(24);
        expect(j.y, `Module ${code} jack ${key} y out of bounds`).toBeLessThanOrEqual(PANEL_HEIGHT - 16);
      }

      expect(actualJacks).toEqual(expectedJacks);
    }
  });

  it('lays out Station 3 (default), Station 2, and ordered 01..16 presets with flush rows and zero overlaps', () => {
    const orderedCodes = DEFAULT_ORDERED_SLOTS.map((s) => s.moduleCode);
    expect(orderedCodes).toEqual(ALL_MODULE_CODES);

    for (const preset of [DEFAULT_STATION_3_SLOTS, DEFAULT_STATION_2_SLOTS, DEFAULT_ORDERED_SLOTS]) {
      const layout = computeBoardLayout(preset);
      expect(layout.slotRects).toHaveLength(16);
      expect(layout.topRowWidth).toBe(layout.bottomRowWidth);

      for (let i = 0; i < layout.slotRects.length; i++) {
        for (let j = i + 1; j < layout.slotRects.length; j++) {
          const a = layout.slotRects[i];
          const b = layout.slotRects[j];
          if (a.slot.row !== b.slot.row) continue;
          const overlapX = a.x < b.x + b.width && a.x + a.width > b.x;
          expect(overlapX, `Slots ${a.slot.slotId} and ${b.slot.slotId} overlap`).toBe(false);
        }
      }
    }

    const st3Layout = computeBoardLayout(DEFAULT_STATION_3_SLOTS);
    expect(st3Layout.topRowWidth).toBe(st3Layout.bottomRowWidth);
    expect(st3Layout.leftPanelWidth).toBe(128);
  });

  it('renders all 16 SL-1 module panels, Toolbar, and SlotConfigModal without runtime errors', () => {
    const slots: SlotDefinition[] = DEFAULT_STATION_3_SLOTS;
    const controls = createDefaultModule01Controls();
    const wires: Wire[] = [
      {
        id: 'w1',
        fromJackId: makeJackId('top-3', 'X0', 0),
        toJackId: makeJackId('bot-3', 'IND_A', 0),
        color: 'blue',
      },
    ];
    const netlist = buildNetlist(slots, wires);
    const { snapshot } = stepSimulation(slots, wires, controls, createInitialEngineState(slots));

    for (const slot of slots) {
      const html = renderToString(
        <ModuleRenderer
          slot={slot}
          controls={controls}
          onToggleSwitch={() => {}}
          onSetButton={() => {}}
          onToggleClock={() => {}}
          ctx={{
            slotId: slot.slotId,
            snapshot,
            activeWireStartJackId: null,
            highlightedNetId: netlist.wireToNet.w1 ?? null,
            hoveredJackId: null,
            onJackClick: () => {},
            onJackHover: () => {},
          }}
        />
      );
      expect(html).toContain(slot.moduleCode);
      expect(html).not.toContain('NaN');
    }

    const toolbarHtml = renderToString(
      <Toolbar
        activePreset="station3"
        onSelectPreset={() => {}}
        activeWireColor="red"
        onSelectWireColor={() => {}}
        wireOpacity={0.9}
        onWireOpacityChange={() => {}}
        deleteMode={false}
        onToggleDeleteMode={() => {}}
        canUndo={false}
        onUndo={() => {}}
        wireCount={1}
        onClearWires={() => {}}
        onOpenSlotConfig={() => {}}
        onExportJson={() => {}}
        onImportJson={() => {}}
        zoom={1}
        onZoomIn={() => {}}
        onZoomOut={() => {}}
        onFitToScreen={() => {}}
        hasShort={false}
      />
    );
    expect(toolbarHtml).toContain('Stanowisko 3');
    expect(toolbarHtml).toContain('Stanowisko 2');
    expect(toolbarHtml).toContain('Konfiguruj sloty');
    expect(toolbarHtml).toContain('Przezroczystość kabli');

    const modalHtml = renderToString(
      <SlotConfigModal
        isOpen
        slots={slots}
        stationNumber="3"
        onClose={() => {}}
        onApply={() => {}}
      />
    );
    expect(modalHtml).toContain('Stanowisko 3 (Domyślne)');
    expect(modalHtml).toContain('Stanowisko 2');
    expect(modalHtml).toContain('Uporządkowane (01–16)');

    const layout = computeBoardLayout(slots);
    const wireHtml = renderToString(
      <WireLayer
        boardWidth={layout.boardWidth}
        boardHeight={layout.boardHeight}
        wires={wires}
        jackPositions={layout.jackPositions}
        wireOpacity={0.9}
        deleteMode={false}
        shiftPressed={false}
        activeWireStartJackId={null}
        activeWireColor="red"
        cursorBoardPos={null}
        hoveredJackId={null}
        hoveredWireId={null}
        highlightedNetId={null}
        wireToNet={netlist.wireToNet}
        shortedWireIds={snapshot.shortedWireIds}
        onDeleteWire={() => {}}
        onHoverWire={() => {}}
      />
    );
    expect(wireHtml).toContain('<path');

    const appHtml = renderToString(<App />);
    expect(appHtml).toContain('www.JAPAL.pl');
    expect(appHtml).toContain('ZWARCIE');
    expect(appHtml).toContain('Tabliczka stanowiska 3');
    expect(appHtml).not.toContain('NaN');
  });
});
