import { makePinKey, parseJackId } from './moduleSpecs.ts';
import { MODULE_SPECS } from './moduleSpecs.ts';
import type { PinKey, SlotDefinition, Wire } from './types.ts';

export interface NetlistNet {
  netId: string;
  pinKeys: PinKey[];
  wireIds: string[];
}

export interface NetlistGraph {
  nets: NetlistNet[];
  netsById: Record<string, NetlistNet>;
  pinToNet: Record<PinKey, string>;
  wireToNet: Record<string, string>;
}

class UnionFind {
  private parent: number[];
  private rank: number[];

  constructor(size: number) {
    this.parent = Array.from({ length: size }, (_, i) => i);
    this.rank = new Array<number>(size).fill(0);
  }

  find(x: number): number {
    let root = x;
    while (this.parent[root] !== root) {
      root = this.parent[root];
    }
    let curr = x;
    while (curr !== root) {
      const next = this.parent[curr];
      this.parent[curr] = root;
      curr = next;
    }
    return root;
  }

  union(a: number, b: number): void {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra === rb) return;
    if (this.rank[ra] < this.rank[rb]) {
      this.parent[ra] = rb;
    } else if (this.rank[ra] > this.rank[rb]) {
      this.parent[rb] = ra;
    } else {
      this.parent[rb] = ra;
      this.rank[ra]++;
    }
  }
}

/**
 * Builds electrical connected components (nets) across all board slots.
 * All parallel banana jacks belonging to the same pin share the same PinKey,
 * so connecting any jack of pin A to any jack of pin B merges their PinKeys.
 */
export function buildNetlist(slots: SlotDefinition[], wires: Wire[]): NetlistGraph {
  const pinKeys: PinKey[] = [];
  const pinIndexMap = new Map<PinKey, number>();

  for (const slot of slots) {
    const spec = MODULE_SPECS[slot.moduleCode];
    for (const pin of spec.pins) {
      const key = makePinKey(slot.slotId, pin.id);
      pinIndexMap.set(key, pinKeys.length);
      pinKeys.push(key);
    }
  }

  const uf = new UnionFind(pinKeys.length);
  const validWires: { wire: Wire; fromPin: PinKey; toPin: PinKey }[] = [];

  for (const wire of wires) {
    const fromParsed = parseJackId(wire.fromJackId);
    const toParsed = parseJackId(wire.toJackId);
    if (!fromParsed || !toParsed) continue;

    const fromIdx = pinIndexMap.get(fromParsed.pinKey);
    const toIdx = pinIndexMap.get(toParsed.pinKey);
    if (fromIdx === undefined || toIdx === undefined) continue;

    uf.union(fromIdx, toIdx);
    validWires.push({ wire, fromPin: fromParsed.pinKey, toPin: toParsed.pinKey });
  }

  const rootToPins = new Map<number, PinKey[]>();
  const rootToWires = new Map<number, string[]>();

  for (let i = 0; i < pinKeys.length; i++) {
    const root = uf.find(i);
    let list = rootToPins.get(root);
    if (!list) {
      list = [];
      rootToPins.set(root, list);
    }
    list.push(pinKeys[i]);
  }

  for (const entry of validWires) {
    const idx = pinIndexMap.get(entry.fromPin)!;
    const root = uf.find(idx);
    let wList = rootToWires.get(root);
    if (!wList) {
      wList = [];
      rootToWires.set(root, wList);
    }
    wList.push(entry.wire.id);
  }

  const nets: NetlistNet[] = [];
  const netsById: Record<string, NetlistNet> = {};
  const pinToNet: Record<PinKey, string> = {};
  const wireToNet: Record<string, string> = {};

  let netCounter = 0;
  for (const [root, pins] of rootToPins.entries()) {
    const netId = `net-${netCounter++}`;
    const wireIds = rootToWires.get(root) ?? [];
    const net: NetlistNet = { netId, pinKeys: pins, wireIds };
    nets.push(net);
    netsById[netId] = net;
    for (const p of pins) {
      pinToNet[p] = netId;
    }
    for (const wId of wireIds) {
      wireToNet[wId] = netId;
    }
  }

  return { nets, netsById, pinToNet, wireToNet };
}
