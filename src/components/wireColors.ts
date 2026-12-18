import type { WireColorId } from '../engine/types.ts';

export interface WireColorMeta {
  id: WireColorId;
  label: string;
  hex: string;
  plugHex: string;
}

export const WIRE_COLORS: WireColorMeta[] = [
  { id: 'red', label: 'Czerwony', hex: '#dc2626', plugHex: '#b91c1c' },
  { id: 'black', label: 'Czarny', hex: '#262626', plugHex: '#171717' },
  { id: 'blue', label: 'Niebieski', hex: '#2563eb', plugHex: '#1d4ed8' },
  { id: 'green', label: 'Zielony', hex: '#16a34a', plugHex: '#15803d' },
  { id: 'yellow', label: 'Żółty', hex: '#eab308', plugHex: '#ca8a04' },
  { id: 'white', label: 'Biały', hex: '#f4f4f5', plugHex: '#d4d4d8' },
  { id: 'orange', label: 'Pomarańczowy', hex: '#ea580c', plugHex: '#c2410c' },
];

export const WIRE_COLOR_MAP: Record<WireColorId, WireColorMeta> = Object.fromEntries(
  WIRE_COLORS.map((c) => [c.id, c])
) as Record<WireColorId, WireColorMeta>;
