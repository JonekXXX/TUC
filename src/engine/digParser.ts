export interface DigPoint {
  x: number;
  y: number;
}

export interface DigWireSegment {
  p1: DigPoint;
  p2: DigPoint;
}

export type DigAttributeValue =
  | string
  | number
  | boolean
  | { rotation: 0 | 1 | 2 | 3 }
  | { invertedInputs: string[] }
  | { raw: string };

export interface DigElement {
  /** Stable unique ID within the flattened circuit, e.g. `el-0` or `sub0:el-2` */
  id: string;
  /** Original Digital `<elementName>` (e.g. `NAnd`, `In`, `JK_FF_AS`, `inv.dig`) */
  elementName: string;
  /** Human-readable Label or NetName attribute */
  label: string;
  /** Parsed `<elementAttributes>` dictionary */
  attributes: Record<string, DigAttributeValue>;
  /** Grid coordinates of the element anchor */
  pos: DigPoint;
  /** 0 = 0°, 1 = 90° CCW, 2 = 180°, 3 = 270° CCW (Digital screen convention) */
  rotation: 0 | 1 | 2 | 3;
  mirror: boolean;
  /** Breadcrumb if flattened from a subcircuit, e.g. `['half_adder.dig']` */
  sourcePath: string[];
  /** Number of logical inputs (for gates) */
  inputCount?: number;
  /** Bit width attribute if specified (defaults to 1) */
  bits: number;
  /** Gate input pin names inverted via `<inverterConfig>` (e.g. `['In_1']`) */
  invertedInputs: string[];
}

export type DigPinDirection = 'INPUT' | 'OUTPUT' | 'BIDIR';

export interface DigElementPin {
  elementId: string;
  pinName: string;
  direction: DigPinDirection;
  point: DigPoint;
  netId: string;
}

export interface DigNet {
  netId: string;
  pins: { elementId: string; pinName: string; direction: DigPinDirection }[];
  tunnels: string[];
}

export type DigIssueSeverity = 'info' | 'warning' | 'error';

export interface DigIssue {
  severity: DigIssueSeverity;
  code:
    | 'SUBCIRCUIT_MISSING'
    | 'SUBCIRCUIT_TOO_COMPLEX'
    | 'SUBCIRCUIT_DEPTH'
    | 'SUBCIRCUIT_CYCLE'
    | 'SUBCIRCUIT_UNSUPPORTED_INNER'
    | 'SUBCIRCUIT_PIN_MISMATCH'
    | 'MULTI_BIT_WARNING'
    | 'UNSUPPORTED_ELEMENT'
    | 'INVERTED_INPUT'
    | 'NON_STD_GATE_INPUTS';
  message: string;
  elementName?: string;
}

export interface DigSubcircuitSummary {
  name: string;
  instances: number;
  status: 'flattened' | 'missing' | 'too_complex';
  reason?: string;
}

export interface ParsedDigCircuit {
  fileName: string;
  version: number;
  circuitLabel: string;
  elements: DigElement[];
  wires: DigWireSegment[];
  nets: DigNet[];
  /** Lookup `${elementId}:${pinName}` -> netId */
  pinToNet: Record<string, string>;
  /** All resolved pin descriptors */
  elementPins: DigElementPin[];
  subcircuits: DigSubcircuitSummary[];
  issues: DigIssue[];
}

export interface ParseDigOptions {
  fileName?: string;
  /** Map of subcircuit filename (e.g. `half_adder.dig`) -> XML text */
  subcircuits?: Record<string, string>;
  maxSubcircuitDepth?: number;
  maxSubcircuitElements?: number;
  maxTotalElements?: number;
}

export class DigParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DigParseError';
  }
}

/* -------------------------------------------------------------------------- */
/* Minimal zero-dependency XML parser (works identically in browser & Node)   */
/* -------------------------------------------------------------------------- */

interface XmlNode {
  tag: string;
  attrs: Record<string, string>;
  children: XmlNode[];
  text: string;
}

function decodeXmlEntities(raw: string): string {
  return raw.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|lt|gt|amp|quot|apos);/g, (_m, ent: string) => {
    switch (ent) {
      case 'lt':
        return '<';
      case 'gt':
        return '>';
      case 'amp':
        return '&';
      case 'quot':
        return '"';
      case 'apos':
        return "'";
      default:
        if (ent.startsWith('#x')) {
          return String.fromCodePoint(parseInt(ent.slice(2), 16));
        }
        return String.fromCodePoint(parseInt(ent.slice(1), 10));
    }
  });
}

function parseXml(input: string): XmlNode {
  const src = input.replace(/^\uFEFF/, '');
  let pos = 0;
  const len = src.length;

  const skipTrivia = (): void => {
    while (pos < len) {
      while (pos < len && /\s/.test(src[pos])) pos++;
      if (src.startsWith('<!--', pos)) {
        const end = src.indexOf('-->', pos + 4);
        if (end === -1) throw new DigParseError('Nieprawidłowy XML: niezamknięty komentarz <!--.');
        pos = end + 3;
      } else if (src.startsWith('<?', pos)) {
        const end = src.indexOf('?>', pos + 2);
        if (end === -1) throw new DigParseError('Nieprawidłowy XML: niezamknięta deklaracja <?.');
        pos = end + 2;
      } else if (src.startsWith('<!DOCTYPE', pos)) {
        const end = src.indexOf('>', pos + 9);
        if (end === -1) throw new DigParseError('Nieprawidłowy XML: niezamknięty DOCTYPE.');
        pos = end + 1;
      } else {
        break;
      }
    }
  };

  const readName = (): string => {
    const start = pos;
    while (pos < len && /[A-Za-z0-9_.:-]/.test(src[pos])) pos++;
    return src.slice(start, pos);
  };

  const readAttrs = (): Record<string, string> => {
    const attrs: Record<string, string> = {};
    while (pos < len) {
      while (pos < len && /\s/.test(src[pos])) pos++;
      if (pos >= len || src[pos] === '>' || src.startsWith('/>', pos)) break;
      const name = readName();
      if (!name) {
        throw new DigParseError(`Nieprawidłowy XML: oczekiwano nazwy atrybutu na pozycji ${pos}.`);
      }
      while (pos < len && /\s/.test(src[pos])) pos++;
      let value = '';
      if (src[pos] === '=') {
        pos++;
        while (pos < len && /\s/.test(src[pos])) pos++;
        const quote = src[pos];
        if (quote !== '"' && quote !== "'") {
          throw new DigParseError(`Nieprawidłowy XML: brak cudzysłowu przy atrybucie "${name}".`);
        }
        pos++;
        const endQuote = src.indexOf(quote, pos);
        if (endQuote === -1) {
          throw new DigParseError(`Nieprawidłowy XML: niezamknięta wartość atrybutu "${name}".`);
        }
        value = decodeXmlEntities(src.slice(pos, endQuote));
        pos = endQuote + 1;
      }
      attrs[name] = value;
    }
    return attrs;
  };

  const readElement = (): XmlNode => {
    if (src[pos] !== '<') {
      throw new DigParseError(`Nieprawidłowy XML: oczekiwano "<" na pozycji ${pos}.`);
    }
    pos++;
    const tag = readName();
    if (!tag) {
      throw new DigParseError(`Nieprawidłowy XML: pusta nazwa tagu na pozycji ${pos}.`);
    }
    const attrs = readAttrs();
    if (src.startsWith('/>', pos)) {
      pos += 2;
      return { tag, attrs, children: [], text: '' };
    }
    if (src[pos] !== '>') {
      throw new DigParseError(`Nieprawidłowy XML: niezamknięty tag otwierający <${tag}>.`);
    }
    pos++;

    const children: XmlNode[] = [];
    let textBuf = '';

    while (pos < len) {
      const nextLt = src.indexOf('<', pos);
      if (nextLt === -1) {
        throw new DigParseError(`Nieprawidłowy XML: brak tagu zamykającego </${tag}>.`);
      }
      if (nextLt > pos) {
        textBuf += decodeXmlEntities(src.slice(pos, nextLt));
        pos = nextLt;
      }
      if (src.startsWith('<!--', pos)) {
        const end = src.indexOf('-->', pos + 4);
        if (end === -1) throw new DigParseError('Nieprawidłowy XML: niezamknięty komentarz.');
        pos = end + 3;
      } else if (src.startsWith('<![CDATA[', pos)) {
        const end = src.indexOf(']]>', pos + 9);
        if (end === -1) throw new DigParseError('Nieprawidłowy XML: niezamknięta sekcja CDATA.');
        textBuf += src.slice(pos + 9, end);
        pos = end + 3;
      } else if (src.startsWith('</', pos)) {
        pos += 2;
        const closeTag = readName();
        while (pos < len && /\s/.test(src[pos])) pos++;
        if (src[pos] !== '>') {
          throw new DigParseError(`Nieprawidłowy XML: niezamknięty tag </${closeTag}>.`);
        }
        pos++;
        if (closeTag !== tag) {
          throw new DigParseError(
            `Nieprawidłowy XML: niezgodny tag zamykający </${closeTag}> (oczekiwano </${tag}>).`
          );
        }
        return { tag, attrs, children, text: textBuf.trim() };
      } else if (src.startsWith('<?', pos)) {
        const end = src.indexOf('?>', pos + 2);
        if (end === -1) throw new DigParseError('Nieprawidłowy XML: niezamknięta instrukcja <?.');
        pos = end + 2;
      } else {
        children.push(readElement());
      }
    }

    throw new DigParseError(`Nieprawidłowy XML: nieoczekiwany koniec pliku wewnątrz <${tag}>.`);
  };

  skipTrivia();
  if (pos >= len || src[pos] !== '<') {
    throw new DigParseError('Plik nie zawiera poprawnego kodu XML (brak elementu głównego <circuit>).');
  }
  const root = readElement();
  skipTrivia();
  return root;
}

function getChild(node: XmlNode | undefined, tag: string): XmlNode | undefined {
  return node?.children.find((c) => c.tag === tag);
}

function getChildren(node: XmlNode | undefined, tag: string): XmlNode[] {
  return node ? node.children.filter((c) => c.tag === tag) : [];
}

function parseAttributes(attrsNode: XmlNode | undefined): Record<string, DigAttributeValue> {
  const out: Record<string, DigAttributeValue> = {};
  for (const entry of getChildren(attrsNode, 'entry')) {
    if (entry.children.length < 2) continue;
    const keyNode = entry.children[0];
    const valNode = entry.children[1];
    const key = keyNode.text;
    if (!key) continue;

    switch (valNode.tag) {
      case 'string':
        out[key] = valNode.text;
        break;
      case 'int':
      case 'long': {
        const num = Number(valNode.text);
        out[key] = Number.isFinite(num) ? num : valNode.text;
        break;
      }
      case 'boolean':
        out[key] = valNode.text.toLowerCase() === 'true';
        break;
      case 'rotation': {
        const rotNum = Number(valNode.attrs.rotation ?? '0');
        const clamped = ((((Number.isFinite(rotNum) ? rotNum : 0) % 4) + 4) % 4) as 0 | 1 | 2 | 3;
        out[key] = { rotation: clamped };
        break;
      }
      case 'inverterConfig': {
        const inv = getChildren(valNode, 'string').map((s) => s.text).filter(Boolean);
        out[key] = { invertedInputs: inv };
        break;
      }
      default:
        out[key] = { raw: valNode.text || valNode.tag };
        break;
    }
  }
  return out;
}

function getStringAttr(attrs: Record<string, DigAttributeValue>, key: string): string {
  const val = attrs[key];
  return typeof val === 'string' ? val : '';
}

function getNumberAttr(attrs: Record<string, DigAttributeValue>, key: string, fallback: number): number {
  const val = attrs[key];
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string') {
    const n = Number(val);
    if (Number.isFinite(n)) return n;
  }
  return fallback;
}

function getBoolAttr(attrs: Record<string, DigAttributeValue>, key: string): boolean {
  return attrs[key] === true;
}

function getRotationAttr(attrs: Record<string, DigAttributeValue>): 0 | 1 | 2 | 3 {
  const val = attrs.rotation;
  if (val && typeof val === 'object' && 'rotation' in val) return val.rotation;
  return 0;
}

function getInvertedInputsAttr(attrs: Record<string, DigAttributeValue>): string[] {
  const val = attrs.inverterConfig;
  if (val && typeof val === 'object' && 'invertedInputs' in val) return val.invertedInputs;
  return [];
}

function normalizeFileName(name: string): string {
  const cleaned = name.replace(/\\/g, '/');
  const slash = cleaned.lastIndexOf('/');
  return (slash >= 0 ? cleaned.slice(slash + 1) : cleaned).trim().toLowerCase();
}

function isSubcircuitElementName(elementName: string): boolean {
  return elementName.toLowerCase().endsWith('.dig');
}

/* -------------------------------------------------------------------------- */
/* Digital grid coordinate transforms & pin templates (SIZE = 20)             */
/* -------------------------------------------------------------------------- */

const GRID = 20;

interface LocalPinTemplate {
  pinName: string;
  direction: DigPinDirection;
  local: DigPoint;
  /** Optional fallback offsets along the same ray (e.g. IEC vs wide ANSI gate bubbles) */
  fallbacks?: DigPoint[];
}

function transformLocal(
  local: DigPoint,
  rotation: 0 | 1 | 2 | 3,
  mirror: boolean,
  origin: DigPoint
): DigPoint {
  const mx = local.x;
  const my = mirror ? -local.y : local.y;
  let rx = mx;
  let ry = my;
  switch (rotation) {
    case 1:
      rx = my;
      ry = -mx;
      break;
    case 2:
      rx = -mx;
      ry = -my;
      break;
    case 3:
      rx = -my;
      ry = mx;
      break;
    default:
      break;
  }
  return { x: origin.x + rx, y: origin.y + ry };
}

function getGateInputOffsetsY(inputs: number): number[] {
  if (inputs <= 1) return [0];
  if (inputs === 2) return [0, 2 * GRID];
  if (inputs === 3) return [0, GRID, 2 * GRID];
  if (inputs === 4) return [0, GRID, 3 * GRID, 4 * GRID];
  const half = Math.floor(inputs / 2);
  const ys: number[] = [];
  for (let i = 0; i < inputs; i++) {
    const slot = inputs % 2 === 0 && i >= half ? i + 1 : i;
    ys.push(slot * GRID);
  }
  return ys;
}

function getGateOutY(inputs: number): number {
  const ys = getGateInputOffsetsY(inputs);
  return Math.round((ys[0] + ys[ys.length - 1]) / 2 / GRID) * GRID;
}

export function getElementPinTemplates(
  el: DigElement,
  subcircuitPinLayout?: { inputs: string[]; outputs: string[] }
): LocalPinTemplate[] {
  const name = el.elementName;

  if (isSubcircuitElementName(name) && subcircuitPinLayout) {
    const pins: LocalPinTemplate[] = [];
    const { inputs, outputs } = subcircuitPinLayout;
    const maxCount = Math.max(inputs.length, outputs.length, 1);
    for (let i = 0; i < inputs.length; i++) {
      pins.push({ pinName: inputs[i], direction: 'INPUT', local: { x: 0, y: i * GRID } });
    }
    const rightX = 3 * GRID;
    const outStartY = Math.floor((maxCount - outputs.length) / 2) * GRID;
    for (let i = 0; i < outputs.length; i++) {
      pins.push({
        pinName: outputs[i],
        direction: 'OUTPUT',
        local: { x: rightX, y: outStartY + i * GRID },
        fallbacks: [
          { x: 4 * GRID, y: i * GRID },
          { x: 3 * GRID, y: i * GRID },
          { x: 2 * GRID, y: i * GRID },
          { x: 5 * GRID, y: i * GRID },
        ],
      });
    }
    return pins;
  }

  switch (name) {
    case 'In':
    case 'Clock':
    case 'Button':
    case 'Const':
    case 'Ground':
    case 'VDD':
      return [{ pinName: 'OUT', direction: 'OUTPUT', local: { x: 0, y: 0 } }];

    case 'Out':
    case 'LED':
    case 'Probe':
      return [{ pinName: 'IN', direction: 'INPUT', local: { x: 0, y: 0 } }];

    case 'Tunnel':
      return [{ pinName: 'PORT', direction: 'BIDIR', local: { x: 0, y: 0 } }];

    case 'Not': {
      const wide = getBoolAttr(el.attributes, 'wideShape');
      const primaryX = wide ? 3 * GRID : 2 * GRID;
      return [
        { pinName: 'In_1', direction: 'INPUT', local: { x: 0, y: 0 } },
        {
          pinName: 'out',
          direction: 'OUTPUT',
          local: { x: primaryX, y: 0 },
          fallbacks: [
            { x: 2 * GRID, y: 0 },
            { x: 3 * GRID, y: 0 },
            { x: GRID, y: 0 },
          ],
        },
      ];
    }

    case 'And':
    case 'Or':
    case 'XOr':
    case 'NAnd':
    case 'NOr':
    case 'XNOr': {
      const inputs = Math.max(2, Math.round(el.inputCount ?? getNumberAttr(el.attributes, 'Inputs', 2)));
      const ys = getGateInputOffsetsY(inputs);
      const outY = getGateOutY(inputs);
      const isNeg = name === 'NAnd' || name === 'NOr' || name === 'XNOr';
      const wide = getBoolAttr(el.attributes, 'wideShape');
      const primaryOutX = wide ? (isNeg ? 5 * GRID : 4 * GRID) : isNeg ? 4 * GRID : 3 * GRID;
      const pins: LocalPinTemplate[] = ys.map((y, idx) => ({
        pinName: `In_${idx + 1}`,
        direction: 'INPUT',
        local: { x: 0, y },
      }));
      pins.push({
        pinName: 'out',
        direction: 'OUTPUT',
        local: { x: primaryOutX, y: outY },
        fallbacks: [
          { x: 3 * GRID, y: outY },
          { x: 4 * GRID, y: outY },
          { x: 5 * GRID, y: outY },
        ],
      });
      return pins;
    }

    case 'D_FF':
      return [
        { pinName: 'D', direction: 'INPUT', local: { x: 0, y: 0 } },
        { pinName: 'C', direction: 'INPUT', local: { x: 0, y: GRID } },
        { pinName: 'Q', direction: 'OUTPUT', local: { x: 3 * GRID, y: 0 } },
        { pinName: '~Q', direction: 'OUTPUT', local: { x: 3 * GRID, y: GRID } },
      ];

    case 'D_FF_AS':
      return [
        { pinName: 'Set', direction: 'INPUT', local: { x: 0, y: 0 } },
        { pinName: 'D', direction: 'INPUT', local: { x: 0, y: GRID } },
        { pinName: 'C', direction: 'INPUT', local: { x: 0, y: 2 * GRID } },
        { pinName: 'Clr', direction: 'INPUT', local: { x: 0, y: 3 * GRID } },
        { pinName: 'Q', direction: 'OUTPUT', local: { x: 3 * GRID, y: GRID } },
        { pinName: '~Q', direction: 'OUTPUT', local: { x: 3 * GRID, y: 2 * GRID } },
      ];

    case 'JK_FF':
      return [
        { pinName: 'J', direction: 'INPUT', local: { x: 0, y: 0 } },
        { pinName: 'C', direction: 'INPUT', local: { x: 0, y: GRID } },
        { pinName: 'K', direction: 'INPUT', local: { x: 0, y: 2 * GRID } },
        { pinName: 'Q', direction: 'OUTPUT', local: { x: 3 * GRID, y: 0 } },
        { pinName: '~Q', direction: 'OUTPUT', local: { x: 3 * GRID, y: GRID } },
      ];

    case 'JK_FF_AS':
      return [
        { pinName: 'Set', direction: 'INPUT', local: { x: 0, y: 0 } },
        { pinName: 'J', direction: 'INPUT', local: { x: 0, y: GRID } },
        { pinName: 'C', direction: 'INPUT', local: { x: 0, y: 2 * GRID } },
        { pinName: 'K', direction: 'INPUT', local: { x: 0, y: 3 * GRID } },
        { pinName: 'Clr', direction: 'INPUT', local: { x: 0, y: 4 * GRID } },
        { pinName: 'Q', direction: 'OUTPUT', local: { x: 3 * GRID, y: 2 * GRID } },
        { pinName: '~Q', direction: 'OUTPUT', local: { x: 3 * GRID, y: 3 * GRID } },
      ];

    case 'T_FF': {
      const withEnable = getBoolAttr(el.attributes, 'withEnable');
      if (withEnable) {
        return [
          { pinName: 'T', direction: 'INPUT', local: { x: 0, y: 0 } },
          { pinName: 'C', direction: 'INPUT', local: { x: 0, y: GRID } },
          { pinName: 'Q', direction: 'OUTPUT', local: { x: 3 * GRID, y: 0 } },
          { pinName: '~Q', direction: 'OUTPUT', local: { x: 3 * GRID, y: GRID } },
        ];
      }
      return [
        { pinName: 'C', direction: 'INPUT', local: { x: 0, y: 0 } },
        { pinName: 'Q', direction: 'OUTPUT', local: { x: 3 * GRID, y: 0 } },
        { pinName: '~Q', direction: 'OUTPUT', local: { x: 3 * GRID, y: GRID } },
      ];
    }

    case 'RS_FF':
      return [
        { pinName: 'S', direction: 'INPUT', local: { x: 0, y: 0 } },
        { pinName: 'C', direction: 'INPUT', local: { x: 0, y: GRID } },
        { pinName: 'R', direction: 'INPUT', local: { x: 0, y: 2 * GRID } },
        { pinName: 'Q', direction: 'OUTPUT', local: { x: 3 * GRID, y: 0 } },
        { pinName: '~Q', direction: 'OUTPUT', local: { x: 3 * GRID, y: GRID } },
      ];

    case 'RS_FF_AS':
      return [
        { pinName: 'S', direction: 'INPUT', local: { x: 0, y: 0 } },
        { pinName: 'R', direction: 'INPUT', local: { x: 0, y: 2 * GRID } },
        { pinName: 'Q', direction: 'OUTPUT', local: { x: 3 * GRID, y: 0 } },
        { pinName: '~Q', direction: 'OUTPUT', local: { x: 3 * GRID, y: 2 * GRID } },
      ];

    case 'Multiplexer': {
      const selBits = Math.max(1, Math.min(4, getNumberAttr(el.attributes, 'Selector Bits', 1)));
      const dataCount = 1 << selBits;
      const flipSelPos = getBoolAttr(el.attributes, 'flipSelPos');
      const pins: LocalPinTemplate[] = [];
      for (let i = 0; i < dataCount; i++) {
        const y = dataCount === 2 ? i * 2 * GRID : i * GRID;
        pins.push({ pinName: `I${i}`, direction: 'INPUT', local: { x: 0, y } });
      }
      const lastY = dataCount === 2 ? 2 * GRID : (dataCount - 1) * GRID;
      pins.push({
        pinName: 'sel',
        direction: 'INPUT',
        local: { x: GRID, y: flipSelPos ? 0 : lastY },
        fallbacks: [{ x: GRID, y: flipSelPos ? -GRID : lastY + GRID }],
      });
      pins.push({
        pinName: 'out',
        direction: 'OUTPUT',
        local: { x: 2 * GRID, y: Math.floor(lastY / 2 / GRID) * GRID },
      });
      return pins;
    }

    case 'Demultiplexer': {
      const selBits = Math.max(1, Math.min(4, getNumberAttr(el.attributes, 'Selector Bits', 1)));
      const outCount = 1 << selBits;
      const flipSelPos = getBoolAttr(el.attributes, 'flipSelPos');
      const lastY = outCount === 2 ? 2 * GRID : (outCount - 1) * GRID;
      const pins: LocalPinTemplate[] = [
        {
          pinName: 'sel',
          direction: 'INPUT',
          local: { x: GRID, y: flipSelPos ? 0 : lastY },
          fallbacks: [{ x: GRID, y: flipSelPos ? -GRID : lastY + GRID }],
        },
        {
          pinName: 'in',
          direction: 'INPUT',
          local: { x: 0, y: Math.floor(lastY / 2 / GRID) * GRID },
        },
      ];
      for (let i = 0; i < outCount; i++) {
        const y = outCount === 2 ? i * 2 * GRID : i * GRID;
        pins.push({ pinName: `out_${i}`, direction: 'OUTPUT', local: { x: 2 * GRID, y } });
      }
      return pins;
    }

    case 'Decoder': {
      const selBits = Math.max(1, Math.min(4, getNumberAttr(el.attributes, 'Selector Bits', 1)));
      const outCount = 1 << selBits;
      const flipSelPos = getBoolAttr(el.attributes, 'flipSelPos');
      const lastY = outCount === 2 ? 2 * GRID : (outCount - 1) * GRID;
      const pins: LocalPinTemplate[] = [
        {
          pinName: 'sel',
          direction: 'INPUT',
          local: { x: GRID, y: flipSelPos ? 0 : lastY },
          fallbacks: [{ x: GRID, y: flipSelPos ? -GRID : lastY + GRID }],
        },
      ];
      for (let i = 0; i < outCount; i++) {
        const y = outCount === 2 ? i * 2 * GRID : i * GRID;
        pins.push({ pinName: `out_${i}`, direction: 'OUTPUT', local: { x: 2 * GRID, y } });
      }
      return pins;
    }

    case 'Comparator':
      return [
        { pinName: 'a', direction: 'INPUT', local: { x: 0, y: 0 } },
        { pinName: 'b', direction: 'INPUT', local: { x: 0, y: GRID } },
        { pinName: '>', direction: 'OUTPUT', local: { x: 3 * GRID, y: 0 } },
        { pinName: '=', direction: 'OUTPUT', local: { x: 3 * GRID, y: GRID } },
        { pinName: '<', direction: 'OUTPUT', local: { x: 3 * GRID, y: 2 * GRID } },
      ];

    case 'Add':
      return [
        { pinName: 'a', direction: 'INPUT', local: { x: 0, y: 0 } },
        { pinName: 'b', direction: 'INPUT', local: { x: 0, y: GRID } },
        { pinName: 'c_i', direction: 'INPUT', local: { x: 0, y: 2 * GRID } },
        { pinName: 's', direction: 'OUTPUT', local: { x: 3 * GRID, y: 0 } },
        { pinName: 'c_o', direction: 'OUTPUT', local: { x: 3 * GRID, y: GRID } },
      ];

    case 'Seven-Seg-Hex':
      return [
        { pinName: 'd', direction: 'INPUT', local: { x: 2 * GRID, y: 7 * GRID }, fallbacks: [{ x: 2 * GRID, y: 6 * GRID }] },
        { pinName: 'dp', direction: 'INPUT', local: { x: 3 * GRID, y: 7 * GRID } },
      ];

    case 'RAMSinglePort':
      return [
        { pinName: 'A', direction: 'INPUT', local: { x: 0, y: 0 } },
        { pinName: 'str', direction: 'INPUT', local: { x: 0, y: GRID } },
        { pinName: 'C', direction: 'INPUT', local: { x: 0, y: 2 * GRID } },
        { pinName: 'ld', direction: 'INPUT', local: { x: 0, y: 3 * GRID } },
        { pinName: 'D', direction: 'OUTPUT', local: { x: 3 * GRID, y: 0 } },
      ];

    default:
      return [];
  }
}

/* -------------------------------------------------------------------------- */
/* Disjoint-set union for points & net extraction                             */
/* -------------------------------------------------------------------------- */

class StringUnionFind {
  private parent = new Map<string, string>();

  add(key: string): void {
    if (!this.parent.has(key)) this.parent.set(key, key);
  }

  find(key: string): string {
    this.add(key);
    let root = key;
    while (this.parent.get(root) !== root) {
      root = this.parent.get(root)!;
    }
    let curr = key;
    while (curr !== root) {
      const next = this.parent.get(curr)!;
      this.parent.set(curr, root);
      curr = next;
    }
    return root;
  }

  union(a: string, b: string): void {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent.set(ra, rb);
  }

  keys(): string[] {
    return Array.from(this.parent.keys());
  }
}

function ptKey(p: DigPoint): string {
  return `${p.x},${p.y}`;
}

function pointOnAxisSegment(p: DigPoint, seg: DigWireSegment): boolean {
  if (seg.p1.x === seg.p2.x && p.x === seg.p1.x) {
    const lo = Math.min(seg.p1.y, seg.p2.y);
    const hi = Math.max(seg.p1.y, seg.p2.y);
    return p.y > lo && p.y < hi;
  }
  if (seg.p1.y === seg.p2.y && p.y === seg.p1.y) {
    const lo = Math.min(seg.p1.x, seg.p2.x);
    const hi = Math.max(seg.p1.x, seg.p2.x);
    return p.x > lo && p.x < hi;
  }
  return false;
}

const UNSUPPORTED_COMPLEX_INNER = new Set([
  'ROM',
  'PLA',
  'LUT',
  'ProgramMemory',
  'External',
  'ExternalFile',
  'Verilog',
  'VHDL',
  'Register',
  'Counter',
  'CounterPreset',
  'Splitter',
  'BusSplitter',
  'Relay',
  'PFET',
  'NFET',
  'Driver',
  'DriverInvSel',
  'PullUp',
  'PullDown',
]);

interface RawCircuitData {
  version: number;
  circuitLabel: string;
  elements: DigElement[];
  wires: DigWireSegment[];
}

function parseRawCircuit(xmlText: string, idPrefix: string, sourcePath: string[]): RawCircuitData {
  const root = parseXml(xmlText);
  if (root.tag !== 'circuit') {
    throw new DigParseError(
      `Oczekiwano głównego tagu <circuit>, znaleziono <${root.tag}>. Upewnij się, że plik pochodzi z programu Digital (.dig).`
    );
  }

  const versionNode = getChild(root, 'version');
  const version = versionNode ? Number(versionNode.text) || 1 : 1;
  const circuitAttrs = parseAttributes(getChild(root, 'attributes'));
  const circuitLabel = getStringAttr(circuitAttrs, 'Label');

  const elements: DigElement[] = [];
  const veRoot = getChild(root, 'visualElements');
  let idx = 0;

  for (const ve of getChildren(veRoot, 'visualElement')) {
    const elementName = getChild(ve, 'elementName')?.text ?? '';
    if (!elementName) continue;
    const attrs = parseAttributes(getChild(ve, 'elementAttributes'));
    const posNode = getChild(ve, 'pos');
    const pos: DigPoint = {
      x: Number(posNode?.attrs.x ?? '0') || 0,
      y: Number(posNode?.attrs.y ?? '0') || 0,
    };
    const label = getStringAttr(attrs, 'Label') || getStringAttr(attrs, 'NetName');
    const rotation = getRotationAttr(attrs);
    const mirror = getBoolAttr(attrs, 'mirror');
    const bits = Math.max(1, getNumberAttr(attrs, 'Bits', 1));
    const invertedInputs = getInvertedInputsAttr(attrs);
    const isGate =
      elementName === 'And' ||
      elementName === 'Or' ||
      elementName === 'XOr' ||
      elementName === 'NAnd' ||
      elementName === 'NOr' ||
      elementName === 'XNOr';

    elements.push({
      id: `${idPrefix}el-${idx++}`,
      elementName,
      label,
      attributes: attrs,
      pos,
      rotation,
      mirror,
      sourcePath,
      inputCount: isGate ? Math.max(2, getNumberAttr(attrs, 'Inputs', 2)) : undefined,
      bits,
      invertedInputs,
    });
  }

  const wires: DigWireSegment[] = [];
  const wiresRoot = getChild(root, 'wires');
  for (const w of getChildren(wiresRoot, 'wire')) {
    const p1Node = getChild(w, 'p1');
    const p2Node = getChild(w, 'p2');
    if (!p1Node || !p2Node) continue;
    wires.push({
      p1: { x: Number(p1Node.attrs.x ?? '0') || 0, y: Number(p1Node.attrs.y ?? '0') || 0 },
      p2: { x: Number(p2Node.attrs.x ?? '0') || 0, y: Number(p2Node.attrs.y ?? '0') || 0 },
    });
  }

  return { version, circuitLabel, elements, wires };
}

function getSubcircuitPortOrder(raw: RawCircuitData): {
  inputs: { label: string; elementId: string }[];
  outputs: { label: string; elementId: string }[];
} {
  const inputs = raw.elements
    .filter((e) => e.elementName === 'In')
    .sort((a, b) => a.pos.y - b.pos.y || a.pos.x - b.pos.x)
    .map((e, i) => ({ label: e.label || `In_${i + 1}`, elementId: e.id }));

  const outputs = raw.elements
    .filter((e) => e.elementName === 'Out')
    .sort((a, b) => a.pos.y - b.pos.y || a.pos.x - b.pos.x)
    .map((e, i) => ({ label: e.label || `Out_${i + 1}`, elementId: e.id }));

  return { inputs, outputs };
}

function buildLocalNets(
  elements: DigElement[],
  wires: DigWireSegment[],
  subcircuitLayouts: Map<string, { inputs: string[]; outputs: string[] }>
): { uf: StringUnionFind; elementPins: DigElementPin[]; netOfKey: (key: string) => string } {
  const uf = new StringUnionFind();
  const wirePoints = new Set<string>();

  for (const seg of wires) {
    const k1 = ptKey(seg.p1);
    const k2 = ptKey(seg.p2);
    wirePoints.add(k1);
    wirePoints.add(k2);
    uf.union(k1, k2);
  }

  // Merge T-junctions (endpoint sitting strictly inside another axis-aligned wire segment)
  const candidatePoints: DigPoint[] = [];
  for (const k of wirePoints) {
    const [x, y] = k.split(',').map(Number);
    candidatePoints.push({ x, y });
  }

  const rawPins: {
    el: DigElement;
    tpl: LocalPinTemplate;
    chosenPoint: DigPoint;
  }[] = [];

  for (const el of elements) {
    const subLayout = isSubcircuitElementName(el.elementName)
      ? subcircuitLayouts.get(normalizeFileName(el.elementName))
      : undefined;
    const templates = getElementPinTemplates(el, subLayout);

    for (const tpl of templates) {
      const primaryPt = transformLocal(tpl.local, el.rotation, el.mirror, el.pos);
      let chosen = primaryPt;
      if (!wirePoints.has(ptKey(primaryPt)) && tpl.fallbacks) {
        for (const fb of tpl.fallbacks) {
          const fbPt = transformLocal(fb, el.rotation, el.mirror, el.pos);
          if (wirePoints.has(ptKey(fbPt))) {
            chosen = fbPt;
            break;
          }
        }
      }
      uf.add(ptKey(chosen));
      candidatePoints.push(chosen);
      rawPins.push({ el, tpl, chosenPoint: chosen });
    }
  }

  // Connect any wire endpoint or element pin lying strictly inside an orthogonal wire segment
  const seenPt = new Set<string>();
  for (const p of candidatePoints) {
    const pk = ptKey(p);
    if (seenPt.has(pk)) continue;
    seenPt.add(pk);
    for (const seg of wires) {
      if (pointOnAxisSegment(p, seg)) {
        uf.union(pk, ptKey(seg.p1));
      }
    }
  }

  // Connect all Tunnels sharing the exact same NetName/Label
  const tunnelGroups = new Map<string, string[]>();
  for (const rp of rawPins) {
    if (rp.el.elementName === 'Tunnel' && rp.el.label) {
      const list = tunnelGroups.get(rp.el.label) ?? [];
      list.push(ptKey(rp.chosenPoint));
      tunnelGroups.set(rp.el.label, list);
    }
  }
  for (const group of tunnelGroups.values()) {
    for (let i = 1; i < group.length; i++) {
      uf.union(group[0], group[i]);
    }
  }

  const rootToNetId = new Map<string, string>();
  let nextNet = 0;
  const netOfKey = (key: string): string => {
    const root = uf.find(key);
    let id = rootToNetId.get(root);
    if (!id) {
      id = `dig-net-${nextNet++}`;
      rootToNetId.set(root, id);
    }
    return id;
  };

  const elementPins: DigElementPin[] = rawPins.map((rp) => ({
    elementId: rp.el.id,
    pinName: rp.tpl.pinName,
    direction: rp.tpl.direction,
    point: rp.chosenPoint,
    netId: netOfKey(ptKey(rp.chosenPoint)),
  }));

  return { uf, elementPins, netOfKey };
}

/**
 * Parses a Digital (`.dig` XML) circuit into normalized elements, electrical nets,
 * and compatibility/subcircuit issues without depending on browser DOM APIs.
 */
export function parseDigCircuit(xmlText: string, options: ParseDigOptions = {}): ParsedDigCircuit {
  const fileName = options.fileName ?? 'schemat.dig';
  const maxDepth = options.maxSubcircuitDepth ?? 2;
  const maxSubElements = options.maxSubcircuitElements ?? 24;
  const maxTotalElements = options.maxTotalElements ?? 120;

  const subXmlMap = new Map<string, string>();
  if (options.subcircuits) {
    for (const [k, v] of Object.entries(options.subcircuits)) {
      subXmlMap.set(normalizeFileName(k), v);
    }
  }

  const issues: DigIssue[] = [];
  const subSummaryMap = new Map<string, DigSubcircuitSummary>();

  const rootRaw = parseRawCircuit(xmlText, '', []);
  const subcircuitCounter = { count: 0 };

  // Global union-find over canonical pin keys `${elementId}:${pinName}`
  const pinUf = new StringUnionFind();
  const flattenedElements: DigElement[] = [];
  const allWires: DigWireSegment[] = [...rootRaw.wires];
  const allElementPins: DigElementPin[] = [];
  const tunnelLabelByPin = new Map<string, string>();

  const recordSubSummary = (name: string, status: DigSubcircuitSummary['status'], reason?: string) => {
    const key = normalizeFileName(name);
    const existing = subSummaryMap.get(key);
    if (existing) {
      existing.instances++;
      if (status !== 'flattened') {
        existing.status = status;
        existing.reason = reason;
      }
    } else {
      subSummaryMap.set(key, { name, instances: 1, status, reason });
    }
  };

  const expandCircuit = (
    raw: RawCircuitData,
    depth: number,
    callStack: string[],
    idScope: string
  ): {
    ports: { inputs: { label: string; pinKey: string }[]; outputs: { label: string; pinKey: string }[] };
    exportedElements: DigElement[];
  } => {
    const localSubLayouts = new Map<string, { inputs: string[]; outputs: string[] }>();

    // Pre-scan child subcircuit filenames to know their external port order
    for (const el of raw.elements) {
      if (!isSubcircuitElementName(el.elementName)) continue;
      const key = normalizeFileName(el.elementName);
      const subXml = subXmlMap.get(key);
      if (!subXml) continue;
      try {
        const subRaw = parseRawCircuit(subXml, 'tmp-', []);
        const po = getSubcircuitPortOrder(subRaw);
        localSubLayouts.set(key, {
          inputs: po.inputs.map((p) => p.label),
          outputs: po.outputs.map((p) => p.label),
        });
      } catch {
        // Error reported during expansion step below
      }
    }

    const { elementPins } = buildLocalNets(raw.elements, raw.wires, localSubLayouts);

    // Union pins inside the same local net using scoped pin keys
    const netGroups = new Map<string, string[]>();
    for (const ep of elementPins) {
      const pk = `${ep.elementId}:${ep.pinName}`;
      pinUf.add(pk);
      const grp = netGroups.get(ep.netId) ?? [];
      grp.push(pk);
      netGroups.set(ep.netId, grp);

      if (ep.elementId.startsWith(idScope)) {
        const el = raw.elements.find((x) => x.id === ep.elementId);
        if (el?.elementName === 'Tunnel' && el.label) {
          tunnelLabelByPin.set(pk, el.label);
        }
      }
    }
    for (const grp of netGroups.values()) {
      for (let i = 1; i < grp.length; i++) {
        pinUf.union(grp[0], grp[i]);
      }
    }

    const exportedElements: DigElement[] = [];

    for (const el of raw.elements) {
      // Keep track of ports if this raw circuit is itself a subcircuit
      if (isSubcircuitElementName(el.elementName)) {
        const key = normalizeFileName(el.elementName);
        const subXml = subXmlMap.get(key);

        if (!subXml) {
          recordSubSummary(el.elementName, 'missing', 'Brak pliku podukładu');
          issues.push({
            severity: 'warning',
            code: 'SUBCIRCUIT_MISSING',
            elementName: el.elementName,
            message: `Podukład „${el.elementName}” nie został dołączony — wgraj go razem z plikiem głównym lub zepnij jego piny ręcznie.`,
          });
          exportedElements.push(el);
          flattenedElements.push(el);
          for (const ep of elementPins) {
            if (ep.elementId === el.id) allElementPins.push(ep);
          }
          continue;
        }

        if (callStack.includes(key)) {
          const reason = 'Wykryto cykliczne odwołanie między podukładami.';
          recordSubSummary(el.elementName, 'too_complex', reason);
          issues.push({
            severity: 'error',
            code: 'SUBCIRCUIT_CYCLE',
            elementName: el.elementName,
            message: `Podukład „${el.elementName}”: ${reason}`,
          });
          exportedElements.push(el);
          flattenedElements.push(el);
          continue;
        }

        if (depth >= maxDepth) {
          const reason = `Przekroczono maksymalną głębokość zagnieżdżenia (${maxDepth}).`;
          recordSubSummary(el.elementName, 'too_complex', reason);
          issues.push({
            severity: 'warning',
            code: 'SUBCIRCUIT_DEPTH',
            elementName: el.elementName,
            message: `Podukład „${el.elementName}” jest zbyt złożony: ${reason}`,
          });
          exportedElements.push(el);
          flattenedElements.push(el);
          continue;
        }

        let subRaw: RawCircuitData;
        try {
          const prefix = `sub${subcircuitCounter.count++}_`;
          subRaw = parseRawCircuit(subXml, prefix, [...el.sourcePath, el.elementName]);
        } catch (err) {
          const reason = err instanceof Error ? err.message : 'Błąd parsowania XML podukładu.';
          recordSubSummary(el.elementName, 'too_complex', reason);
          issues.push({
            severity: 'error',
            code: 'SUBCIRCUIT_TOO_COMPLEX',
            elementName: el.elementName,
            message: `Nie udało się wczytać podukładu „${el.elementName}”: ${reason}`,
          });
          exportedElements.push(el);
          flattenedElements.push(el);
          continue;
        }

        const nonTrivialCount = subRaw.elements.filter(
          (se) => se.elementName !== 'In' && se.elementName !== 'Out' && se.elementName !== 'Tunnel'
        ).length;

        if (nonTrivialCount > maxSubElements || flattenedElements.length + subRaw.elements.length > maxTotalElements) {
          const reason = `Za dużo elementów (${subRaw.elements.length}, limit podukładu: ${maxSubElements}).`;
          recordSubSummary(el.elementName, 'too_complex', reason);
          issues.push({
            severity: 'warning',
            code: 'SUBCIRCUIT_TOO_COMPLEX',
            elementName: el.elementName,
            message: `Podukład „${el.elementName}” jest zbyt złożony (${reason}) — rozbij go na mniejsze bloki lub zepnij ręcznie.`,
          });
          exportedElements.push(el);
          flattenedElements.push(el);
          continue;
        }

        const unsupportedInner = subRaw.elements.find((se) =>
          UNSUPPORTED_COMPLEX_INNER.has(se.elementName)
        );
        if (unsupportedInner) {
          const reason = `Zawiera nieobsługiwany element złożony „${unsupportedInner.elementName}”.`;
          recordSubSummary(el.elementName, 'too_complex', reason);
          issues.push({
            severity: 'warning',
            code: 'SUBCIRCUIT_UNSUPPORTED_INNER',
            elementName: el.elementName,
            message: `Podukład „${el.elementName}” nie został spłaszczony: ${reason}`,
          });
          exportedElements.push(el);
          flattenedElements.push(el);
          continue;
        }

        // Flatten simple subcircuit
        const subIdPrefix = subRaw.elements[0]?.id.split('el-')[0] ?? `sub${subcircuitCounter.count}_`;
        const expanded = expandCircuit(subRaw, depth + 1, [...callStack, key], subIdPrefix);
        recordSubSummary(el.elementName, 'flattened');

        // Bridge parent pins of this subcircuit instance to internal In/Out pins
        const subLayout = localSubLayouts.get(key);
        if (!subLayout) {
          issues.push({
            severity: 'warning',
            code: 'SUBCIRCUIT_PIN_MISMATCH',
            elementName: el.elementName,
            message: `Nie udało się ustalić kolejności pinów podukładu „${el.elementName}”.`,
          });
          continue;
        }

        for (const p of expanded.ports.inputs) {
          pinUf.union(`${el.id}:${p.label}`, p.pinKey);
        }
        for (const p of expanded.ports.outputs) {
          pinUf.union(`${el.id}:${p.label}`, p.pinKey);
        }

        // Export only internal logic elements (drop internal In/Out bridge pins & tunnels)
        for (const innerEl of expanded.exportedElements) {
          if (innerEl.elementName === 'In' || innerEl.elementName === 'Out') continue;
          exportedElements.push(innerEl);
        }
        continue;
      }

      // Skip Tunnel from final element list after unioning its nets
      if (el.elementName === 'Tunnel') {
        continue;
      }

      if (el.invertedInputs.length > 0) {
        issues.push({
          severity: 'info',
          code: 'INVERTED_INPUT',
          elementName: el.elementName,
          message: `Element ${el.elementName}${el.label ? ` „${el.label}”` : ''} ma zanegowane wejścia (${el.invertedInputs.join(', ')}) — wymagają inwertera lub zanegowanego wyjścia z modułu 01.`,
        });
      }

      if (
        el.bits > 1 &&
        el.elementName !== 'Comparator' &&
        el.elementName !== 'Add' &&
        el.elementName !== 'RAMSinglePort' &&
        el.elementName !== 'Seven-Seg-Hex'
      ) {
        issues.push({
          severity: 'warning',
          code: 'MULTI_BIT_WARNING',
          elementName: el.elementName,
          message: `Element ${el.elementName}${el.label ? ` „${el.label}”` : ''} używa szyny ${el.bits}-bitowej — SL-1 operuje na sygnałach 1-bitowych (zmapowano bit 0 / wymaga ręcznego podziału).`,
        });
      }

      if (
        (el.elementName === 'And' ||
          el.elementName === 'Or' ||
          el.elementName === 'XOr' ||
          el.elementName === 'NAnd' ||
          el.elementName === 'NOr' ||
          el.elementName === 'XNOr') &&
        (el.inputCount ?? 2) > (el.elementName === 'XOr' || el.elementName === 'XNOr' ? 2 : 4)
      ) {
        issues.push({
          severity: 'warning',
          code: 'NON_STD_GATE_INPUTS',
          elementName: el.elementName,
          message: `Bramka ${el.elementName} ma ${el.inputCount} wejścia — przekracza maksymalną liczbę wejść pojedynczej bramki na SL-1.`,
        });
      }

      exportedElements.push(el);
      if (depth === 0) {
        flattenedElements.push(el);
      } else {
        // Internal In/Out are kept only as net bridges inside pinUf, not physical SL-1 pins
        if (el.elementName !== 'In' && el.elementName !== 'Out') {
          flattenedElements.push(el);
        }
      }
      for (const ep of elementPins) {
        if (ep.elementId === el.id) {
          allElementPins.push(ep);
        }
      }
    }

    const po = getSubcircuitPortOrder(raw);
    return {
      ports: {
        inputs: po.inputs.map((i) => ({ label: i.label, pinKey: `${i.elementId}:OUT` })),
        outputs: po.outputs.map((o) => ({ label: o.label, pinKey: `${o.elementId}:IN` })),
      },
      exportedElements,
    };
  };

  expandCircuit(rootRaw, 0, [normalizeFileName(fileName)], '');

  // Consolidate final nets from pinUf across all remaining flattened element pins
  const validElementIds = new Set(flattenedElements.map((e) => e.id));
  const finalPins = allElementPins.filter((ep) => validElementIds.has(ep.elementId));

  const rootToNet = new Map<string, DigNet>();
  const pinToNet: Record<string, string> = {};
  let finalNetCounter = 0;

  for (const ep of finalPins) {
    const pk = `${ep.elementId}:${ep.pinName}`;
    const root = pinUf.find(pk);
    let net = rootToNet.get(root);
    if (!net) {
      net = {
        netId: `net-${finalNetCounter++}`,
        pins: [],
        tunnels: [],
      };
      rootToNet.set(root, net);
    }
    net.pins.push({ elementId: ep.elementId, pinName: ep.pinName, direction: ep.direction });
    pinToNet[pk] = net.netId;
  }

  for (const [pk, label] of tunnelLabelByPin.entries()) {
    const root = pinUf.find(pk);
    const net = rootToNet.get(root);
    if (net && !net.tunnels.includes(label)) {
      net.tunnels.push(label);
    }
  }

  // Update elementPin netId to consolidated final netIds
  const consolidatedPins: DigElementPin[] = finalPins.map((ep) => ({
    ...ep,
    netId: pinToNet[`${ep.elementId}:${ep.pinName}`],
  }));

  return {
    fileName,
    version: rootRaw.version,
    circuitLabel: rootRaw.circuitLabel,
    elements: flattenedElements,
    wires: allWires,
    nets: Array.from(rootToNet.values()),
    pinToNet,
    elementPins: consolidatedPins,
    subcircuits: Array.from(subSummaryMap.values()),
    issues,
  };
}
