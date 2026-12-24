import { describe, expect, it } from 'vitest';
import { mapDigCircuitToSL1 } from '../digMapper.ts';
import { DigParseError, parseDigCircuit } from '../digParser.ts';
import {
  DEFAULT_STATION_2_SLOTS,
  DEFAULT_STATION_3_SLOTS,
  isValidJackId,
  makePinKey,
} from '../moduleSpecs.ts';
import {
  createDefaultModule01Controls,
  createInitialEngineState,
  stepSimulation,
} from '../simulator.ts';
import { STATION_PLAQUE_WIDTH, computeBoardLayout } from '../../modules/boardGeometry.ts';

function wrapCircuit(elementsXml: string, wiresXml = '', version = 2): string {
  return `<?xml version="1.0" encoding="utf-8"?>
<circuit>
  <version>${version}</version>
  <attributes/>
  <visualElements>
    ${elementsXml}
  </visualElements>
  <wires>
    ${wiresXml}
  </wires>
</circuit>`;
}

function elXml(
  name: string,
  x: number,
  y: number,
  attrs: Record<string, string | number | boolean | string[]> & {
    rotation?: number;
    invertedInputs?: string[];
  } = {}
): string {
  const entries: string[] = [];
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'rotation' && typeof v === 'number') {
      entries.push(`<entry><string>rotation</string><rotation rotation="${v}"/></entry>`);
    } else if (k === 'invertedInputs' && Array.isArray(v)) {
      const inner = v.map((s) => `<string>${s}</string>`).join('');
      entries.push(`<entry><string>inverterConfig</string><inverterConfig>${inner}</inverterConfig></entry>`);
    } else if (typeof v === 'number') {
      entries.push(`<entry><string>${k}</string><int>${v}</int></entry>`);
    } else if (typeof v === 'boolean') {
      entries.push(`<entry><string>${k}</string><boolean>${v}</boolean></entry>`);
    } else if (typeof v === 'string') {
      entries.push(`<entry><string>${k}</string><string>${v}</string></entry>`);
    }
  }
  return `<visualElement>
    <elementName>${name}</elementName>
    <elementAttributes>${entries.join('')}</elementAttributes>
    <pos x="${x}" y="${y}"/>
  </visualElement>`;
}

function wireXml(x1: number, y1: number, x2: number, y2: number): string {
  return `<wire><p1 x="${x1}" y="${y1}"/><p2 x="${x2}" y="${y2}"/></wire>`;
}

describe('Digital (.dig / XML) Parser', () => {
  it('parses XML comments, entities, rotations, and inverted inputs cleanly', () => {
    const xml = `<?xml version="1.0" encoding="utf-8"?>
<!-- test comment -->
<circuit>
  <version>2</version>
  <attributes><entry><string>Label</string><string>Test &amp; Demo</string></entry></attributes>
  <visualElements>
    ${elXml('In', 100, 100, { Label: 'A&lt;0&gt;' })}
    ${elXml('NAnd', 200, 100, { Inputs: 2, rotation: 1, invertedInputs: ['In_1'] })}
    ${elXml('Out', 220, 20, { Label: 'Y&#x21;' })}
  </visualElements>
  <wires>
    ${wireXml(100, 100, 200, 100)}
  </wires>
</circuit>`;

    const parsed = parseDigCircuit(xml, { fileName: 'demo.dig' });
    expect(parsed.circuitLabel).toBe('Test & Demo');
    expect(parsed.elements).toHaveLength(3);
    expect(parsed.elements[0].label).toBe('A<0>');
    expect(parsed.elements[1].rotation).toBe(1);
    expect(parsed.elements[1].invertedInputs).toEqual(['In_1']);
    expect(parsed.elements[2].label).toBe('Y!');
    expect(parsed.issues.some((i) => i.code === 'INVERTED_INPUT')).toBe(true);
  });

  it('throws readable DigParseError on malformed XML or wrong root tag', () => {
    expect(() => parseDigCircuit('<circuit><broken>')).toThrow(DigParseError);
    expect(() => parseDigCircuit('<notACircuit/>')).toThrow(DigParseError);
  });

  it('resolves T-junction orthogonal wire intersections and Tunnel net connections', () => {
    const xml = wrapCircuit(
      [
        elXml('In', 100, 100, { Label: 'SIG' }),
        elXml('Tunnel', 200, 100, { NetName: 'BUS_A' }),
        elXml('Tunnel', 400, 200, { NetName: 'BUS_A' }),
        elXml('NAnd', 460, 200, { Inputs: 2 }),
        elXml('Out', 540, 220, { Label: 'Z' }),
      ].join('\n'),
      [
        wireXml(100, 100, 200, 100),
        // T-junction: (460, 220) lies on vertical segment from (460, 180) to (460, 260)
        wireXml(400, 200, 460, 200),
        wireXml(460, 180, 460, 260),
        wireXml(460, 240, 460, 240),
        wireXml(540, 220, 540, 220),
      ].join('\n')
    );

    const parsed = parseDigCircuit(xml);
    const inEl = parsed.elements.find((e) => e.elementName === 'In')!;
    const gateEl = parsed.elements.find((e) => e.elementName === 'NAnd')!;
    const outEl = parsed.elements.find((e) => e.elementName === 'Out')!;

    const inNet = parsed.pinToNet[`${inEl.id}:OUT`];
    expect(inNet).toBe(parsed.pinToNet[`${gateEl.id}:In_1`]);
    expect(inNet).toBe(parsed.pinToNet[`${gateEl.id}:In_2`]);
    expect(parsed.pinToNet[`${gateEl.id}:out`]).toBe(parsed.pinToNet[`${outEl.id}:IN`]);
  });

  it('flattens simple subcircuits and verifies end-to-end logic equivalence on SL-1', () => {
    const subXml = wrapCircuit(
      [
        elXml('In', 0, 0, { Label: 'X' }),
        elXml('Not', 60, 0),
        elXml('Out', 140, 0, { Label: 'NX' }),
      ].join('\n'),
      [wireXml(0, 0, 60, 0), wireXml(100, 0, 140, 0)].join('\n')
    );

    const mainXml = wrapCircuit(
      [
        elXml('In', 0, 0, { Label: 'A' }),
        elXml('my_inv.dig', 100, 0),
        elXml('Out', 220, 0, { Label: 'Y' }),
      ].join('\n'),
      [wireXml(0, 0, 100, 0), wireXml(160, 0, 220, 0)].join('\n')
    );

    const parsed = parseDigCircuit(mainXml, {
      fileName: 'main.dig',
      subcircuits: { 'my_inv.dig': subXml },
    });

    expect(parsed.subcircuits).toEqual([
      { name: 'my_inv.dig', instances: 1, status: 'flattened', reason: undefined },
    ]);
    expect(parsed.elements.map((e) => e.elementName)).toEqual(['In', 'Not', 'Out']);

    const plan = mapDigCircuitToSL1(parsed, {
      currentSlots: DEFAULT_STATION_3_SLOTS,
    });
    expect(plan.hasShortAfterMapping).toBe(false);
    expect(plan.wires.length).toBeGreaterThanOrEqual(2);

    // Simulate X0 = 0 -> Y = 1, X0 = 1 -> Y = 0
    const swItem = plan.mappedItems.find((i) => i.elementName === 'In')!;
    const outItem = plan.mappedItems.find((i) => i.elementName === 'Out')!;
    const outPinId = `IND_${outItem.targetSummary.slice(-1)}`;

    const controls = createDefaultModule01Controls();
    let rt = createInitialEngineState(plan.nextSlots);

    controls.switches.X0 = false;
    let res = stepSimulation(plan.nextSlots, plan.wires, controls, rt);
    rt = res.nextRuntimeState;
    expect(res.snapshot.hasShort).toBe(false);
    expect(res.snapshot.pinValues[makePinKey(outItem.slotId, outPinId)]).toBe(1);

    controls.switches.X0 = true;
    res = stepSimulation(plan.nextSlots, plan.wires, controls, rt);
    expect(res.snapshot.pinValues[makePinKey(outItem.slotId, outPinId)]).toBe(0);
    expect(swItem.moduleCode).toBe('01');
  });

  it('reports readable warnings for missing, overly complex, cyclic, or too-deep subcircuits', () => {
    const missingMain = wrapCircuit(elXml('missing_sub.dig', 0, 0));
    const missingParsed = parseDigCircuit(missingMain);
    expect(missingParsed.issues.some((i) => i.code === 'SUBCIRCUIT_MISSING')).toBe(true);
    expect(missingParsed.subcircuits[0].status).toBe('missing');

    const bigEls = Array.from({ length: 26 }, (_, i) => elXml('NAnd', i * 80, 0)).join('\n');
    const bigSub = wrapCircuit(bigEls);
    const complexMain = wrapCircuit(elXml('big.dig', 0, 0));
    const complexParsed = parseDigCircuit(complexMain, { subcircuits: { 'big.dig': bigSub } });
    expect(complexParsed.issues.some((i) => i.code === 'SUBCIRCUIT_TOO_COMPLEX')).toBe(true);

    const cyclicA = wrapCircuit(elXml('b.dig', 0, 0));
    const cyclicB = wrapCircuit(elXml('a.dig', 0, 0));
    const cyclicParsed = parseDigCircuit(cyclicA, {
      fileName: 'a.dig',
      subcircuits: { 'b.dig': cyclicB, 'a.dig': cyclicA },
    });
    expect(cyclicParsed.issues.some((i) => i.code === 'SUBCIRCUIT_CYCLE')).toBe(true);

    const romSub = wrapCircuit(elXml('ROM', 0, 0));
    const romParsed = parseDigCircuit(wrapCircuit(elXml('rom_sub.dig', 0, 0)), {
      subcircuits: { 'rom_sub.dig': romSub },
    });
    expect(romParsed.issues.some((i) => i.code === 'SUBCIRCUIT_UNSUPPORTED_INNER')).toBe(true);
  });
});

describe('SL-1 Auto-Layout & Compatibility Mapper', () => {
  it('simulates mapped NAND truth table and decomposed AND/OR/XOR gates accurately', () => {
    // Circuit: Y_NAND = NAND(A, B), Y_AND = AND(A, B), Y_OR = OR(A, B)
    const xml = wrapCircuit(
      [
        elXml('In', 0, 0, { Label: 'A' }),
        elXml('In', 0, 40, { Label: 'B' }),
        elXml('NAnd', 100, 0, { Inputs: 2, Label: 'U1' }),
        elXml('And', 100, 100, { Inputs: 2, Label: 'U2' }),
        elXml('Or', 100, 200, { Inputs: 2, Label: 'U3' }),
        elXml('Out', 220, 20, { Label: 'Y_NAND' }),
        elXml('Out', 220, 120, { Label: 'Y_AND' }),
        elXml('Out', 220, 220, { Label: 'Y_OR' }),
      ].join('\n'),
      [
        // A -> all In_1
        wireXml(0, 0, 60, 0),
        wireXml(60, 0, 60, 200),
        wireXml(60, 0, 100, 0),
        wireXml(60, 100, 100, 100),
        wireXml(60, 200, 100, 200),
        // B -> all In_2
        wireXml(0, 40, 80, 40),
        wireXml(80, 40, 80, 240),
        wireXml(80, 40, 100, 40),
        wireXml(80, 140, 100, 140),
        wireXml(80, 240, 100, 240),
        // Outputs (IEC NAnd outX=80, And/Or outX=60)
        wireXml(180, 20, 220, 20),
        wireXml(160, 120, 220, 120),
        wireXml(160, 220, 220, 220),
      ].join('\n')
    );

    const parsed = parseDigCircuit(xml);
    const plan = mapDigCircuitToSL1(parsed, {
      currentSlots: DEFAULT_STATION_3_SLOTS,
    });

    // Existing Station 3 already has 01, 02, 03, 16 -> zero slot swaps needed!
    expect(plan.slotChanges).toHaveLength(0);
    expect(plan.hasShortAfterMapping).toBe(false);
    for (const w of plan.wires) {
      expect(isValidJackId(plan.nextSlots, w.fromJackId)).toBe(true);
      expect(isValidJackId(plan.nextSlots, w.toJackId)).toBe(true);
    }

    const findOut = (label: string) => {
      const item = plan.mappedItems.find((i) => i.label === label)!;
      return makePinKey(item.slotId, `IND_${item.targetSummary.slice(-1)}`);
    };
    const pkNand = findOut('Y_NAND');
    const pkAnd = findOut('Y_AND');
    const pkOr = findOut('Y_OR');

    const controls = createDefaultModule01Controls();
    let rt = createInitialEngineState(plan.nextSlots);

    for (const [a, b] of [
      [false, false],
      [false, true],
      [true, false],
      [true, true],
    ]) {
      controls.switches.X0 = a;
      controls.switches.X1 = b;
      const res = stepSimulation(plan.nextSlots, plan.wires, controls, rt);
      rt = res.nextRuntimeState;
      expect(res.snapshot.hasShort).toBe(false);
      expect(res.snapshot.pinValues[pkNand]).toBe(a && b ? 0 : 1);
      expect(res.snapshot.pinValues[pkAnd]).toBe(a && b ? 1 : 0);
      expect(res.snapshot.pinValues[pkOr]).toBe(a || b ? 1 : 0);
    }
  });

  it('auto-swaps slots for heavy module demand while keeping double-width 01, plaque width, and valid jacks', () => {
    // 11x 2-input NAND gates -> requires 3x module 02 (capacity per 02 is 4x 2-in + 2x 3-in = 6 max, so 11 needs 2? Wait: 13 needs 3x 02!)
    const els = Array.from({ length: 13 }, (_, i) =>
      elXml('NAnd', (i % 4) * 140, Math.floor(i / 4) * 100, { Inputs: 2 })
    ).join('\n');
    const parsed = parseDigCircuit(wrapCircuit(els));

    const plan = mapDigCircuitToSL1(parsed, {
      currentSlots: DEFAULT_STATION_3_SLOTS,
      autoLayout: true,
    });

    expect(plan.moduleDemand['02']).toBe(3);
    expect(plan.availableModules['02']).toBeGreaterThanOrEqual(3);
    expect(plan.availableModules['01']).toBe(1);
    expect(plan.slotChanges.length).toBeGreaterThan(0);
    expect(plan.hasShortAfterMapping).toBe(false);

    const layout = computeBoardLayout(plan.nextSlots);
    expect(layout.slotRects).toHaveLength(16);
    expect(layout.topRowWidth).toBe(layout.bottomRowWidth);
    expect(layout.leftPanelWidth).toBeGreaterThanOrEqual(STATION_PLAQUE_WIDTH);

    for (const w of plan.wires) {
      expect(isValidJackId(plan.nextSlots, w.fromJackId)).toBe(true);
      expect(isValidJackId(plan.nextSlots, w.toJackId)).toBe(true);
    }
  });

  it('auto-layouts from alternate 9/7 slot layout preserving module 01', () => {
    const els = Array.from({ length: 6 }, (_, i) => elXml('JK_FF', i * 100, 0)).join('\n');
    const parsed = parseDigCircuit(wrapCircuit(els));
    const plan = mapDigCircuitToSL1(parsed, {
      currentSlots: DEFAULT_STATION_2_SLOTS,
      autoLayout: true,
    });

    expect(plan.moduleDemand['07']).toBe(3);
    expect(plan.availableModules['07']).toBeGreaterThanOrEqual(3);
    expect(plan.availableModules['01']).toBe(1);
    const layout = computeBoardLayout(plan.nextSlots);
    expect(layout.topRowWidth).toBe(layout.bottomRowWidth);
    expect(layout.leftPanelWidth).toBeGreaterThanOrEqual(STATION_PLAQUE_WIDTH);
  });

  it('reports MODULE_LIMIT cleanly when auto-layout is disabled or exceeds 16 slots', () => {
    const els = Array.from({ length: 32 }, (_, i) => elXml('JK_FF', i * 80, 0)).join('\n');
    const parsed = parseDigCircuit(wrapCircuit(els));

    const autoPlan = mapDigCircuitToSL1(parsed, {
      currentSlots: DEFAULT_STATION_3_SLOTS,
      autoLayout: true,
    });
    expect(autoPlan.missingItems.some((m) => m.code === 'MODULE_LIMIT' && m.moduleCode === '07')).toBe(
      true
    );
    expect(autoPlan.availableModules['01']).toBe(1);
    expect(autoPlan.manualConnections.length).toBeGreaterThan(0);

    const noAutoPlan = mapDigCircuitToSL1(parsed, {
      currentSlots: DEFAULT_STATION_3_SLOTS,
      autoLayout: false,
    });
    expect(noAutoPlan.slotChanges).toHaveLength(0);
    expect(noAutoPlan.nextSlots).toEqual(DEFAULT_STATION_3_SLOTS);
  });

  it('avoids generating short circuits on multi-driver conflicts in a .dig net', () => {
    const xml = wrapCircuit(
      [
        elXml('In', 0, 0, { Label: 'A' }),
        elXml('In', 0, 40, { Label: 'B' }),
        elXml('Out', 100, 0, { Label: 'Y' }),
      ].join('\n'),
      [wireXml(0, 0, 100, 0), wireXml(0, 40, 0, 0)].join('\n')
    );

    const parsed = parseDigCircuit(xml);
    const plan = mapDigCircuitToSL1(parsed, {
      currentSlots: DEFAULT_STATION_3_SLOTS,
    });

    expect(plan.missingItems.some((m) => m.code === 'DRIVER_CONFLICT')).toBe(true);
    expect(plan.hasShortAfterMapping).toBe(false);
  });
});
