import type { ModuleCode, ModuleSpec, PinSpec, SlotDefinition } from './types.ts';

function inputPin(
  id: string,
  label: string,
  description?: string,
  floatingDefault: 0 | 1 = 1,
  jackCount = 2
): PinSpec {
  return { id, label, direction: 'INPUT', jackCount, floatingDefault, description };
}

function outputPin(id: string, label: string, description?: string, jackCount = 2): PinSpec {
  return { id, label, direction: 'OUTPUT', jackCount, description };
}

function makeGatePins(count: number, inputsPerGate: number, gateLabel: string): PinSpec[] {
  const inputLetters = ['A', 'B', 'C', 'D'];
  const pins: PinSpec[] = [];
  for (let g = 1; g <= count; g++) {
    for (let i = 0; i < inputsPerGate; i++) {
      const letter = inputLetters[i];
      pins.push(inputPin(`G${g}_${letter}`, letter, `${gateLabel} ${g} wejście ${letter}`));
    }
    pins.push(outputPin(`G${g}_Y`, 'Y', `${gateLabel} ${g} wyjście`));
  }
  return pins;
}

function makeGate8Pins(count: number, gateLabel: string): PinSpec[] {
  const pins: PinSpec[] = [];
  for (let g = 1; g <= count; g++) {
    for (let i = 0; i < 8; i++) {
      pins.push(inputPin(`G${g}_I${i}`, `I${i}`, `${gateLabel} ${g} wejście I${i}`));
    }
    pins.push(outputPin(`G${g}_Y`, 'Y', `${gateLabel} ${g} wyjście`));
  }
  return pins;
}

function makeFlipFlopPins(ffPrefix: string, dataPins: { id: string; label: string; desc: string }[]): PinSpec[] {
  return [
    inputPin(`${ffPrefix}_S`, '~S', `${ffPrefix} asynchroniczne ustawienie ~S (aktywne 0)`),
    ...dataPins.map((d) => inputPin(`${ffPrefix}_${d.id}`, d.label, `${ffPrefix} ${d.desc}`)),
    inputPin(`${ffPrefix}_C`, 'C', `${ffPrefix} zegar C (zbocze narastające 0→1)`),
    inputPin(`${ffPrefix}_R`, '~R', `${ffPrefix} asynchroniczny reset ~R (aktywny 0)`),
    outputPin(`${ffPrefix}_Q`, 'Q', `${ffPrefix} wyjście Q`, 1),
    outputPin(`${ffPrefix}_NQ`, '~Q', `${ffPrefix} wyjście zanegowane ~Q`, 2),
  ];
}

export const MODULE_SPECS: Record<ModuleCode, ModuleSpec> = {
  '01': {
    code: '01',
    name: 'Zadajniki i generator 1 Hz',
    shortTitle: 'Zadajniki',
    badgeColor: 'blue',
    widthPx: 266,
    pins: [
      ...Array.from({ length: 10 }, (_, i) => [
        outputPin(`X${i}`, `X${i}`, `Przełącznik bistabilny X${i} (wyjście proste)`),
        outputPin(`NX${i}`, `~X${i}`, `Przełącznik bistabilny X${i} (wyjście zanegowane)`),
      ]).flat(),
      outputPin('X10', 'X10', 'Przycisk astabilny Y0 (wyjście proste)'),
      outputPin('NX10', '~X10', 'Przycisk astabilny Y0 (wyjście zanegowane)'),
      outputPin('X11', 'X11', 'Przycisk astabilny Y1 (wyjście proste)'),
      outputPin('NX11', '~X11', 'Przycisk astabilny Y1 (wyjście zanegowane)'),
      outputPin('X12', 'X12', 'Przycisk astabilny Y2 (wyjście proste)'),
      outputPin('NX12', '~X12', 'Przycisk astabilny Y2 (wyjście zanegowane)'),
      outputPin('CLK', '1 Hz', 'Wyjście generatora prostokątnego f = 1 Hz', 3),
      outputPin('GND', '0 log', 'Szyna masy 0 log (stałe 0)', 8),
    ],
  },
  '02': {
    code: '02',
    name: 'Bramki NAND (4×2-wej. + 2×4-wej.)',
    shortTitle: 'NAND',
    badgeColor: 'blue',
    widthPx: 142,
    pins: [
      ...makeGatePins(4, 2, 'NAND 2-wej.'),
      ...[5, 6].flatMap((g) => [
        inputPin(`G${g}_A`, 'A', `NAND 4-wej. ${g} wejście A`),
        inputPin(`G${g}_B`, 'B', `NAND 4-wej. ${g} wejście B`),
        inputPin(`G${g}_C`, 'C', `NAND 4-wej. ${g} wejście C`),
        inputPin(`G${g}_D`, 'D', `NAND 4-wej. ${g} wejście D`),
        outputPin(`G${g}_Y`, 'Y', `NAND 4-wej. ${g} wyjście`),
      ]),
    ],
  },
  '03': {
    code: '03',
    name: 'Bramki OR (4×2-wej. + 2×3-wej.)',
    shortTitle: 'OR',
    badgeColor: 'blue',
    widthPx: 142,
    pins: [
      ...makeGatePins(4, 2, 'OR 2-wej.'),
      ...[5, 6].flatMap((g) => [
        inputPin(`G${g}_A`, 'A', `OR 3-wej. ${g} wejście A`),
        inputPin(`G${g}_B`, 'B', `OR 3-wej. ${g} wejście B`),
        inputPin(`G${g}_C`, 'C', `OR 3-wej. ${g} wejście C`),
        outputPin(`G${g}_Y`, 'Y', `OR 3-wej. ${g} wyjście`),
      ]),
    ],
  },
  '04': {
    code: '04',
    name: 'Bramki NAND 8-wejściowe (2×)',
    shortTitle: 'NAND8',
    badgeColor: 'blue',
    widthPx: 142,
    pins: makeGate8Pins(2, 'NAND 8-wej.'),
  },
  '05': {
    code: '05',
    name: 'Bramki NOR 8-wejściowe (2×)',
    shortTitle: 'NOR8',
    badgeColor: 'blue',
    widthPx: 152,
    pins: makeGate8Pins(2, 'NOR 8-wej.'),
  },
  '06': {
    code: '06',
    name: 'Bramki XNOR / XOR 2-wejściowe (4× XNOR + 4× XOR)',
    shortTitle: 'XNOR/XOR',
    badgeColor: 'blue',
    widthPx: 142,
    pins: [
      ...[1, 2, 3, 4].flatMap((g) => [
        inputPin(`G${g}_A`, 'A', `XNOR ${g} wejście A`),
        inputPin(`G${g}_B`, 'B', `XNOR ${g} wejście B`),
        outputPin(`G${g}_Y`, 'Y', `XNOR ${g} wyjście`),
      ]),
      ...[5, 6, 7, 8].flatMap((g) => [
        inputPin(`G${g}_A`, 'A', `XOR ${g} wejście A`),
        inputPin(`G${g}_B`, 'B', `XOR ${g} wejście B`),
        outputPin(`G${g}_Y`, 'Y', `XOR ${g} wyjście`),
      ]),
    ],
  },
  '07': {
    code: '07',
    name: 'Przerzutniki JK (2×)',
    shortTitle: 'JK',
    badgeColor: 'blue',
    widthPx: 186,
    pins: [
      ...makeFlipFlopPins('FF1', [
        { id: 'J', label: 'J', desc: 'wejście J' },
        { id: 'K', label: 'K', desc: 'wejście K' },
      ]),
      ...makeFlipFlopPins('FF2', [
        { id: 'J', label: 'J', desc: 'wejście J' },
        { id: 'K', label: 'K', desc: 'wejście K' },
      ]),
    ],
  },
  '08': {
    code: '08',
    name: 'Przerzutniki T (2×)',
    shortTitle: 'T',
    badgeColor: 'blue',
    widthPx: 186,
    pins: [
      ...makeFlipFlopPins('FF1', [{ id: 'T', label: 'T', desc: 'wejście T' }]),
      ...makeFlipFlopPins('FF2', [{ id: 'T', label: 'T', desc: 'wejście T' }]),
    ],
  },
  '09': {
    code: '09',
    name: 'Przerzutniki D (2×)',
    shortTitle: 'D',
    badgeColor: 'blue',
    widthPx: 186,
    pins: [
      ...makeFlipFlopPins('FF1', [{ id: 'D', label: 'D', desc: 'wejście D' }]),
      ...makeFlipFlopPins('FF2', [{ id: 'D', label: 'D', desc: 'wejście D' }]),
    ],
  },
  '10': {
    code: '10',
    name: 'Multiplekser 16:1 (74150)',
    shortTitle: 'MUX 16:1',
    badgeColor: 'blue',
    widthPx: 170,
    pins: [
      ...Array.from({ length: 16 }, (_, i) => inputPin(`I${i}`, `I${i}`, `Wejście danych I${i}`)),
      inputPin('A0', 'A0', 'Adres A0 (LSB)'),
      inputPin('A1', 'A1', 'Adres A1'),
      inputPin('A2', 'A2', 'Adres A2'),
      inputPin('A3', 'A3', 'Adres A3 (MSB)'),
      inputPin('NS', '~S', 'Wejście strobujące ~S (aktywne 0)', 1, 1),
      outputPin('NY', '~Y', 'Wyjście zanegowane ~Y'),
    ],
  },
  '11': {
    code: '11',
    name: 'Demultiplekser / Dekoder 1:16 (74154)',
    shortTitle: 'DEMUX 1:16',
    badgeColor: 'blue',
    widthPx: 170,
    pins: [
      inputPin('NG1', '~G1', 'Bramka strobująca ~G1 (aktywna 0)'),
      inputPin('NG2', '~G2', 'Bramka strobująca ~G2 (aktywna 0)'),
      inputPin('A0', 'A0', 'Adres A0 (LSB)'),
      inputPin('A1', 'A1', 'Adres A1'),
      inputPin('A2', 'A2', 'Adres A2'),
      inputPin('A3', 'A3', 'Adres A3 (MSB)'),
      ...Array.from({ length: 16 }, (_, i) => outputPin(`NY${i}`, `~Y${i}`, `Wyjście dekodera ~Y${i}`, 1)),
    ],
  },
  '12': {
    code: '12',
    name: 'Komparator 4-bitowy (7485)',
    shortTitle: 'Komparator',
    badgeColor: 'blue',
    widthPx: 184,
    pins: [
      inputPin('A0', 'A0', 'Słowo A bit 0 (LSB)', 1, 1),
      inputPin('A1', 'A1', 'Słowo A bit 1', 1, 1),
      inputPin('A2', 'A2', 'Słowo A bit 2', 1, 1),
      inputPin('A3', 'A3', 'Słowo A bit 3 (MSB)', 1, 1),
      inputPin('B0', 'B0', 'Słowo B bit 0 (LSB)', 1, 1),
      inputPin('B1', 'B1', 'Słowo B bit 1', 1, 1),
      inputPin('B2', 'B2', 'Słowo B bit 2', 1, 1),
      inputPin('B3', 'B3', 'Słowo B bit 3 (MSB)', 1, 1),
      inputPin('IN_GT', 'A>B', 'Wejście kaskadowe A>B', 1, 1),
      inputPin('IN_EQ', 'A=B', 'Wejście kaskadowe A=B', 1, 1),
      inputPin('IN_LT', 'A<B', 'Wejście kaskadowe A<B', 1, 1),
      outputPin('OUT_GT', 'A>B', 'Wyjście komparatora A>B', 1),
      outputPin('OUT_EQ', 'A=B', 'Wyjście komparatora A=B', 1),
      outputPin('OUT_LT', 'A<B', 'Wyjście komparatora A<B', 1),
    ],
  },
  '13': {
    code: '13',
    name: 'Pamięć RAM 16×4 (7489)',
    shortTitle: 'RAM 7489',
    badgeColor: 'blue',
    widthPx: 184,
    pins: [
      inputPin('A0', 'A0', 'Adres A0 (LSB)', 1, 1),
      inputPin('A1', 'A1', 'Adres A1', 1, 1),
      inputPin('A2', 'A2', 'Adres A2', 1, 1),
      inputPin('A3', 'A3', 'Adres A3 (MSB)', 1, 1),
      inputPin('D1', 'D1', 'Wejście danych D1', 1, 1),
      inputPin('D2', 'D2', 'Wejście danych D2', 1, 1),
      inputPin('D3', 'D3', 'Wejście danych D3', 1, 1),
      inputPin('D4', 'D4', 'Wejście danych D4', 1, 1),
      inputPin('NME', '~ME', 'Wybór pamięci WYBÓR ~ME (aktywne 0)', 1, 1),
      inputPin('NWE', '~WE', 'Zapis pamięci ZAPIS ~WE (aktywne 0)', 1, 1),
      outputPin('NQ1', '~Q1', 'Wyjście danych zanegowane ~Q1', 1),
      outputPin('NQ2', '~Q2', 'Wyjście danych zanegowane ~Q2', 1),
      outputPin('NQ3', '~Q3', 'Wyjście danych zanegowane ~Q3', 1),
      outputPin('NQ4', '~Q4', 'Wyjście danych zanegowane ~Q4', 1),
    ],
  },
  '14': {
    code: '14',
    name: 'Sumator 4-bitowy Σ (7483)',
    shortTitle: 'Sumator',
    badgeColor: 'blue',
    widthPx: 176,
    pins: [
      inputPin('A0', 'A0', 'Składnik A bit 0 (LSB)', 1, 1),
      inputPin('A1', 'A1', 'Składnik A bit 1', 1, 1),
      inputPin('A2', 'A2', 'Składnik A bit 2', 1, 1),
      inputPin('A3', 'A3', 'Składnik A bit 3 (MSB)', 1, 1),
      inputPin('B0', 'B0', 'Składnik B bit 0 (LSB)', 1, 1),
      inputPin('B1', 'B1', 'Składnik B bit 1', 1, 1),
      inputPin('B2', 'B2', 'Składnik B bit 2', 1, 1),
      inputPin('B3', 'B3', 'Składnik B bit 3 (MSB)', 1, 1),
      inputPin('C0', 'C0', 'Przeniesienie wejściowe C0', 1, 1),
      outputPin('S0', 'S0', 'Wyjście sumy S0 (LSB)', 1),
      outputPin('S1', 'S1', 'Wyjście sumy S1', 1),
      outputPin('S2', 'S2', 'Wyjście sumy S2', 1),
      outputPin('S3', 'S3', 'Wyjście sumy S3 (MSB)', 1),
      outputPin('C4', 'C4', 'Przeniesienie wyjściowe C4', 1),
    ],
  },
  '15': {
    code: '15',
    name: 'Wyświetlacze 7-segm. i matryca LED 4×4',
    shortTitle: 'Wyświetlacz',
    badgeColor: 'red',
    widthPx: 176,
    pins: [
      inputPin('SEG_BL', 'BL', 'Dekoder 7-segm. strob / wygaszanie (aktywne 1)', 1, 1),
      inputPin('SEG_A', 'A', 'Dekoder 7-segm. wejście A (LSB)', 1, 1),
      inputPin('SEG_B', 'B', 'Dekoder 7-segm. wejście B', 1, 1),
      inputPin('SEG_C', 'C', 'Dekoder 7-segm. wejście C', 1, 1),
      inputPin('SEG_D', 'D', 'Dekoder 7-segm. wejście D (MSB)', 1, 1),
      inputPin('MAT_BL', 'BL', 'Matryca 4×4 strob / wygaszanie (aktywne 1)', 1, 1),
      inputPin('MAT_A', 'A', 'Matryca 4×4 wejście A', 1, 1),
      inputPin('MAT_B', 'B', 'Matryca 4×4 wejście B', 1, 1),
      inputPin('MAT_C', 'C', 'Matryca 4×4 wejście C', 1, 1),
      inputPin('MAT_D', 'D', 'Matryca 4×4 wejście D', 1, 1),
    ],
  },
  '16': {
    code: '16',
    name: 'Wskaźniki LED A–H i zasilanie +5V / 1 log',
    shortTitle: 'Wskaźniki',
    badgeColor: 'blue',
    widthPx: 120,
    pins: [
      inputPin('IND_A', 'A', 'Dioda wskaźnikowa A (TTL: niepodpięta = 1)', 1, 1),
      inputPin('IND_B', 'B', 'Dioda wskaźnikowa B (TTL: niepodpięta = 1)', 1, 1),
      inputPin('IND_C', 'C', 'Dioda wskaźnikowa C (TTL: niepodpięta = 1)', 1, 1),
      inputPin('IND_D', 'D', 'Dioda wskaźnikowa D (TTL: niepodpięta = 1)', 1, 1),
      inputPin('IND_E', 'E', 'Dioda wskaźnikowa E (TTL: niepodpięta = 1)', 1, 1),
      inputPin('IND_F', 'F', 'Dioda wskaźnikowa F (TTL: niepodpięta = 1)', 1, 1),
      inputPin('IND_G', 'G', 'Dioda wskaźnikowa G (TTL: niepodpięta = 1)', 1, 1),
      inputPin('IND_H', 'H', 'Dioda wskaźnikowa H (TTL: niepodpięta = 1)', 1, 1),
      outputPin('VCC', '+5V / 1 log', 'Szyna zasilania +5V / 1 log (stałe 1)', 6),
    ],
  },
};

export const ALL_MODULE_CODES: ModuleCode[] = [
  '01',
  '02',
  '03',
  '04',
  '05',
  '06',
  '07',
  '08',
  '09',
  '10',
  '11',
  '12',
  '13',
  '14',
  '15',
  '16',
];

/** Physical SL-1 Station #3 layout (default): top 14,04,03,01,02,08,08,08; bottom [3],12,06,11,16,15,10,05,13 */
export const DEFAULT_STATION_3_SLOTS: SlotDefinition[] = [
  { slotId: 'top-0', row: 'top', index: 0, moduleCode: '14' },
  { slotId: 'top-1', row: 'top', index: 1, moduleCode: '04' },
  { slotId: 'top-2', row: 'top', index: 2, moduleCode: '03' },
  { slotId: 'top-3', row: 'top', index: 3, moduleCode: '01' },
  { slotId: 'top-4', row: 'top', index: 4, moduleCode: '02' },
  { slotId: 'top-5', row: 'top', index: 5, moduleCode: '08' },
  { slotId: 'top-6', row: 'top', index: 6, moduleCode: '08' },
  { slotId: 'top-7', row: 'top', index: 7, moduleCode: '08' },
  { slotId: 'bot-0', row: 'bottom', index: 0, moduleCode: '12' },
  { slotId: 'bot-1', row: 'bottom', index: 1, moduleCode: '06' },
  { slotId: 'bot-2', row: 'bottom', index: 2, moduleCode: '11' },
  { slotId: 'bot-3', row: 'bottom', index: 3, moduleCode: '16' },
  { slotId: 'bot-4', row: 'bottom', index: 4, moduleCode: '15' },
  { slotId: 'bot-5', row: 'bottom', index: 5, moduleCode: '10' },
  { slotId: 'bot-6', row: 'bottom', index: 6, moduleCode: '05' },
  { slotId: 'bot-7', row: 'bottom', index: 7, moduleCode: '13' },
];

/** Physical SL-1 Station #2 layout: top 16,02,03,04,15,06,07,08,09; bottom [2],10,11,01,13,12,14,05 */
export const DEFAULT_STATION_2_SLOTS: SlotDefinition[] = [
  { slotId: 'top-0', row: 'top', index: 0, moduleCode: '16' },
  { slotId: 'top-1', row: 'top', index: 1, moduleCode: '02' },
  { slotId: 'top-2', row: 'top', index: 2, moduleCode: '03' },
  { slotId: 'top-3', row: 'top', index: 3, moduleCode: '04' },
  { slotId: 'top-4', row: 'top', index: 4, moduleCode: '15' },
  { slotId: 'top-5', row: 'top', index: 5, moduleCode: '06' },
  { slotId: 'top-6', row: 'top', index: 6, moduleCode: '07' },
  { slotId: 'top-7', row: 'top', index: 7, moduleCode: '08' },
  { slotId: 'top-8', row: 'top', index: 8, moduleCode: '09' },
  { slotId: 'bot-0', row: 'bottom', index: 0, moduleCode: '10' },
  { slotId: 'bot-1', row: 'bottom', index: 1, moduleCode: '11' },
  { slotId: 'bot-2', row: 'bottom', index: 2, moduleCode: '01' },
  { slotId: 'bot-3', row: 'bottom', index: 3, moduleCode: '13' },
  { slotId: 'bot-4', row: 'bottom', index: 4, moduleCode: '12' },
  { slotId: 'bot-5', row: 'bottom', index: 5, moduleCode: '14' },
  { slotId: 'bot-6', row: 'bottom', index: 6, moduleCode: '05' },
];

export const DEFAULT_ORDERED_SLOTS: SlotDefinition[] = [
  { slotId: 'top-0', row: 'top', index: 0, moduleCode: '01' },
  { slotId: 'top-1', row: 'top', index: 1, moduleCode: '02' },
  { slotId: 'top-2', row: 'top', index: 2, moduleCode: '03' },
  { slotId: 'top-3', row: 'top', index: 3, moduleCode: '04' },
  { slotId: 'top-4', row: 'top', index: 4, moduleCode: '05' },
  { slotId: 'top-5', row: 'top', index: 5, moduleCode: '06' },
  { slotId: 'top-6', row: 'top', index: 6, moduleCode: '07' },
  { slotId: 'top-7', row: 'top', index: 7, moduleCode: '08' },
  { slotId: 'top-8', row: 'top', index: 8, moduleCode: '09' },
  { slotId: 'bot-0', row: 'bottom', index: 0, moduleCode: '10' },
  { slotId: 'bot-1', row: 'bottom', index: 1, moduleCode: '11' },
  { slotId: 'bot-2', row: 'bottom', index: 2, moduleCode: '12' },
  { slotId: 'bot-3', row: 'bottom', index: 3, moduleCode: '13' },
  { slotId: 'bot-4', row: 'bottom', index: 4, moduleCode: '14' },
  { slotId: 'bot-5', row: 'bottom', index: 5, moduleCode: '15' },
  { slotId: 'bot-6', row: 'bottom', index: 6, moduleCode: '16' },
];

export function makePinKey(slotId: string, pinId: string): string {
  return `${slotId}:${pinId}`;
}

export function makeJackId(slotId: string, pinId: string, jackIndex: number): string {
  return `${slotId}:${pinId}:${jackIndex}`;
}

export function parseJackId(jackId: string): { slotId: string; pinId: string; pinKey: string; jackIndex: number } | null {
  const parts = jackId.split(':');
  if (parts.length !== 3) return null;
  const [slotId, pinId, idxStr] = parts;
  const jackIndex = Number(idxStr);
  if (!slotId || !pinId || Number.isNaN(jackIndex)) return null;
  return {
    slotId,
    pinId,
    pinKey: `${slotId}:${pinId}`,
    jackIndex,
  };
}

export function getPinSpec(slots: SlotDefinition[], pinKey: string): { slot: SlotDefinition; spec: ModuleSpec; pin: PinSpec } | null {
  const sep = pinKey.indexOf(':');
  if (sep < 0) return null;
  const slotId = pinKey.slice(0, sep);
  const pinId = pinKey.slice(sep + 1);
  const slot = slots.find((s) => s.slotId === slotId);
  if (!slot) return null;
  const spec = MODULE_SPECS[slot.moduleCode];
  const pin = spec.pins.find((p) => p.id === pinId);
  if (!pin) return null;
  return { slot, spec, pin };
}

export function isValidJackId(slots: SlotDefinition[], jackId: string): boolean {
  const parsed = parseJackId(jackId);
  if (!parsed) return false;
  const found = getPinSpec(slots, parsed.pinKey);
  if (!found) return false;
  return parsed.jackIndex >= 0 && parsed.jackIndex < found.pin.jackCount;
}
