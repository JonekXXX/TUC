import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { App } from '../../App.tsx';
import { DigImportModal } from '../../components/DigImportModal.tsx';
import { SlotConfigModal } from '../../components/SlotConfigModal.tsx';
import { mapDigCircuitToSL1 } from '../../engine/digMapper.ts';
import { parseDigCircuit } from '../../engine/digParser.ts';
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
import { resolveLedColor } from '../SvgPrimitives.tsx';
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

    // Verify exact physical jack counts matching SL-1 reference photos
    const countJacks = (code: (typeof ALL_MODULE_CODES)[number], pinId: string) =>
      getModuleLocalGeometry(code).jacks.filter((j) => j.pinId === pinId).length;

    expect(countJacks('01', 'GND')).toBe(8);
    expect(countJacks('01', 'CLK')).toBe(3);
    expect(getModuleLocalGeometry('02').jacks).toHaveLength(44); // 4x(2in+1out)x2 + 2x(4in+1out)x2 = 24 + 20
    expect(countJacks('02', 'G5_D')).toBe(2);
    expect(countJacks('02', 'G6_D')).toBe(2);
    expect(getModuleLocalGeometry('04').jacks).toHaveLength(36); // 2 x (8 in + 1 out) x 2 jacks
    expect(getModuleLocalGeometry('05').jacks).toHaveLength(36); // 2 x (8 in + 1 out) x 2 jacks
    expect(getModuleLocalGeometry('06').jacks).toHaveLength(48); // 8 x (2 in + 1 out) x 2 jacks
    expect(countJacks('10', 'NS')).toBe(1);
    expect(countJacks('10', 'NY')).toBe(2);
    expect(countJacks('11', 'NY0')).toBe(1);
    expect(countJacks('11', 'NY15')).toBe(1);
    // Every pin on modules 13, 14, and 15 must have exactly 1 single jack
    for (const singleCode of ['13', '14', '15'] as const) {
      for (const pin of MODULE_SPECS[singleCode].pins) {
        expect(countJacks(singleCode, pin.id), `Module ${singleCode} pin ${pin.id}`).toBe(1);
      }
    }
    expect(countJacks('16', 'IND_A')).toBe(1);
    expect(countJacks('16', 'IND_H')).toBe(1);
    expect(countJacks('16', 'VCC')).toBe(6);

    // Flip-flops 07, 08, 09 have single Q jack and twin ~Q jacks
    for (const ffCode of ['07', '08', '09'] as const) {
      expect(countJacks(ffCode, 'FF1_Q')).toBe(1);
      expect(countJacks(ffCode, 'FF2_Q')).toBe(1);
      expect(countJacks(ffCode, 'FF1_NQ')).toBe(2);
      expect(countJacks(ffCode, 'FF2_NQ')).toBe(2);
    }

    // Module 10 right-side layout: A0..A3 & ~S & ~Y on right, I0..I15 on left
    const m10 = getModuleLocalGeometry('10').jacks;
    expect(m10.filter((j) => j.pinId.startsWith('I')).every((j) => j.x < 50)).toBe(true);
    expect(m10.filter((j) => j.pinId.startsWith('A')).every((j) => j.x > 120)).toBe(true);
    expect(m10.filter((j) => j.pinId === 'NS').every((j) => j.x > 120)).toBe(true);
    expect(m10.filter((j) => j.pinId === 'NY').every((j) => j.x > 120)).toBe(true);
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
      if (slot.moduleCode === '01' || slot.moduleCode === '08') {
        expect(html).toContain('url(#led-green-on)');
        expect(html).toContain('url(#led-red-on)');
      }
      if (slot.moduleCode === '02' || slot.moduleCode === '04') {
        // Floating TTL inputs=1 -> NAND outputs=0 -> strictly green
        expect(html).toContain('url(#led-green-on)');
        expect(html).not.toContain('url(#led-red-on)');
      }
      if (slot.moduleCode === '02') {
        // Ensure 4-input NAND spine lines (G5: 261->327, G6: 359->425) render properly instead of defaulting y2=0
        expect(html).toContain('y1="261" x2="45" y2="327"');
        expect(html).toContain('y1="359" x2="45" y2="425"');
      }
      if (slot.moduleCode === '03') {
        // Floating TTL inputs=1 -> OR outputs=1 -> strictly red
        expect(html).toContain('url(#led-red-on)');
        expect(html).not.toContain('url(#led-green-on)');
      }
      if (slot.moduleCode === '06') {
        // Floating TTL inputs=1 -> G1..G4 XNOR=1 (red), G5..G8 XOR=0 (green)
        expect(html).toContain('url(#led-red-on)');
        expect(html).toContain('url(#led-green-on)');
      }
      if (slot.moduleCode === '16') {
        // In this smoke test, IND_A is wired to X0 (=0 -> green) while floating IND_B..H (=1 -> red)
        expect(html).toContain('url(#led-red-on)');
        expect(html).toContain('url(#led-green-on)');
      }
    }

    const toolbarHtml = renderToString(
      <Toolbar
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
        onImportDigFiles={() => {}}
        zoom={1}
        onZoomIn={() => {}}
        onZoomOut={() => {}}
        onFitToScreen={() => {}}
        hasShort={false}
      />
    );
    expect(toolbarHtml).not.toContain('Stanowisko 3');
    expect(toolbarHtml).not.toContain('Stanowisko 2');
    expect(toolbarHtml).toContain('Konfiguruj sloty');
    expect(toolbarHtml).toContain('Przezroczystość kabli');
    expect(toolbarHtml).toContain('Importuj .dig');

    const sampleDig = `<circuit><version>2</version><attributes/><visualElements><visualElement><elementName>In</elementName><elementAttributes><entry><string>Label</string><string>A</string></entry></elementAttributes><pos x="0" y="0"/></visualElement><visualElement><elementName>Not</elementName><elementAttributes/><pos x="60" y="0"/></visualElement><visualElement><elementName>Out</elementName><elementAttributes><entry><string>Label</string><string>Y</string></entry></elementAttributes><pos x="140" y="0"/></visualElement></visualElements><wires><wire><p1 x="0" y="0"/><p2 x="60" y="0"/></wire><wire><p1 x="100" y="0"/><p2 x="140" y="0"/></wire></wires></circuit>`;
    const digPlan = mapDigCircuitToSL1(parseDigCircuit(sampleDig, { fileName: 'not.dig' }), {
      currentSlots: slots,
    });
    const digModalHtml = renderToString(
      <DigImportModal
        isOpen
        plan={digPlan}
        parseError={null}
        selectedFileNames={['not.dig']}
        autoLayout
        replaceWires
        onToggleAutoLayout={() => {}}
        onToggleReplaceWires={() => {}}
        onPickFiles={() => {}}
        onClose={() => {}}
        onApply={() => {}}
      />
    );
    expect(digModalHtml).toContain('Co zmapowano');
    expect(digModalHtml).toContain('Czego brakuje / ostrzeżenia');
    expect(digModalHtml).toContain('Piny wymagające ręcznego spięcia');
    expect(digModalHtml).toContain('Zastosuj układ i wepnij kable');
    expect(digModalHtml).not.toContain('NaN');

    const modalHtml = renderToString(
      <SlotConfigModal
        isOpen
        slots={slots}
        onClose={() => {}}
        onApply={() => {}}
      />
    );
    expect(modalHtml).toContain('Konfiguruj sloty tablicy SL-1');
    expect(modalHtml).not.toContain('Stanowisko 3');
    expect(modalHtml).not.toContain('Stanowisko 2');
    expect(modalHtml).not.toContain('Uporządkowane (01–16)');
    expect(modalHtml).not.toContain('Nr stanowiska:');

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

  it('maps logic levels uniformly in resolveLedColor (0 = green, 1/SHORT = red)', () => {
    expect(resolveLedColor(0)).toBe('green');
    expect(resolveLedColor(1)).toBe('red');
    expect(resolveLedColor('SHORT')).toBe('red');
  });
});
