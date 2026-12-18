import {
  AlertTriangle,
  Download,
  Maximize2,
  Scissors,
  SlidersHorizontal,
  Trash2,
  Undo2,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useRef } from 'react';
import type { WireColorId } from '../engine/types.ts';
import { WIRE_COLORS } from './wireColors.ts';

export interface ToolbarProps {
  activePreset: 'station3' | 'station2' | 'custom';
  onSelectPreset: (preset: 'station3' | 'station2') => void;
  activeWireColor: WireColorId;
  onSelectWireColor: (color: WireColorId) => void;
  wireOpacity: number;
  onWireOpacityChange: (opacity: number) => void;
  deleteMode: boolean;
  onToggleDeleteMode: () => void;
  canUndo: boolean;
  onUndo: () => void;
  wireCount: number;
  onClearWires: () => void;
  onOpenSlotConfig: () => void;
  onExportJson: () => void;
  onImportJson: (jsonText: string) => void;
  zoom: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onFitToScreen: () => void;
  hasShort: boolean;
}

export function Toolbar({
  activeWireColor,
  onSelectWireColor,
  wireOpacity,
  onWireOpacityChange,
  deleteMode,
  onToggleDeleteMode,
  canUndo,
  onUndo,
  wireCount,
  onClearWires,
  onOpenSlotConfig,
  onExportJson,
  onImportJson,
  zoom,
  onZoomIn,
  onZoomOut,
  onFitToScreen,
  hasShort,
  activePreset,
  onSelectPreset,
}: ToolbarProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onImportJson(reader.result);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <header className="z-40 flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-950/95 px-3 py-2 text-xs shadow-md">
      {/* Brand + Short alert */}
      <div className="flex items-center gap-2.5">
        <div className="flex items-center gap-2 rounded-md border border-zinc-800 bg-zinc-900 px-2.5 py-1">
          <span className="inline-block h-2.5 w-2.5 rounded-sm bg-blue-700" />
          <span className="font-bold tracking-tight text-zinc-100">SL-1</span>
          <span className="hidden text-[11px] text-zinc-400 sm:inline">LIPOR / JAPAL</span>
        </div>

        {hasShort && (
          <div className="flex items-center gap-1.5 rounded-md border border-red-500/70 bg-red-950/80 px-2.5 py-1 font-bold text-red-300 animate-pulse">
            <AlertTriangle className="h-3.5 w-3.5 text-red-400" />
            <span>ZWARCIE!</span>
          </div>
        )}
      </div>

      {/* Wire color picker & opacity */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1.5 rounded-md border border-zinc-800 bg-zinc-900/90 px-2 py-1">
          <span className="mr-0.5 text-[11px] text-zinc-400">Kabel:</span>
          {WIRE_COLORS.map((c) => {
            const selected = activeWireColor === c.id;
            return (
              <button
                key={c.id}
                type="button"
                title={c.label}
                aria-label={`Kolor kabla: ${c.label}`}
                onClick={() => onSelectWireColor(c.id)}
                className={`h-4.5 w-4.5 rounded-full border transition-transform ${
                  selected ? 'scale-115 ring-2 ring-sky-400 ring-offset-1 ring-offset-zinc-900' : 'border-zinc-600 opacity-85 hover:opacity-100'
                }`}
                style={{ backgroundColor: c.hex }}
              />
            );
          })}
        </div>

        <label htmlFor="wire-opacity-slider" className="flex items-center gap-2 rounded-md border border-zinc-800 bg-zinc-900/90 px-2.5 py-1 text-[11px] text-zinc-300">
          <span className="whitespace-nowrap text-zinc-400">Przezroczystość kabli:</span>
          <input
            id="wire-opacity-slider"
            name="wireOpacity"
            type="range"
            min={20}
            max={100}
            step={5}
            value={Math.round(wireOpacity * 100)}
            onChange={(e) => onWireOpacityChange(Number(e.target.value) / 100)}
            className="h-1.5 w-20 accent-blue-500 cursor-pointer"
          />
          <span className="w-8 text-right font-mono text-[11px] text-zinc-200">
            {Math.round(wireOpacity * 100)}%
          </span>
        </label>

        <button
          type="button"
          onClick={onToggleDeleteMode}
          title="Tryb usuwania kabli (lub PPM / Shift+klik na kablu)"
          className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-medium transition-colors ${
            deleteMode
              ? 'border-red-500 bg-red-600/25 text-red-200'
              : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
          }`}
        >
          <Scissors className="h-3.5 w-3.5" />
          <span>{deleteMode ? 'Usuwanie: WŁ.' : 'Odepnij kabel'}</span>
        </button>
      </div>

      {/* Actions, slots, JSON, zoom */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={onUndo}
          disabled={!canUndo}
          title="Cofnij (Ctrl+Z)"
          className="flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-900 px-2 py-1 text-zinc-200 hover:bg-zinc-800 disabled:opacity-40 disabled:pointer-events-none"
        >
          <Undo2 className="h-3.5 w-3.5" />
          <span className="hidden md:inline">Cofnij</span>
        </button>

        <button
          type="button"
          onClick={onClearWires}
          disabled={wireCount === 0}
          title="Usuń wszystkie przewody"
          className="flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-900 px-2 py-1 text-zinc-200 hover:bg-zinc-800 disabled:opacity-40 disabled:pointer-events-none"
        >
          <Trash2 className="h-3.5 w-3.5" />
          <span className="hidden md:inline">Wyczyść kable ({wireCount})</span>
        </button>

        <div className="flex items-center rounded-md border border-zinc-800 bg-zinc-900 p-0.5 text-[11px]">
          <button
            type="button"
            onClick={() => onSelectPreset('station3')}
            title="Załaduj układ Stanowiska 3 (domyślny)"
            className={`rounded px-2 py-0.5 font-medium whitespace-nowrap transition-colors ${
              activePreset === 'station3'
                ? 'bg-blue-700 text-white'
                : 'text-zinc-300 hover:bg-zinc-800'
            }`}
          >
            Stanowisko 3
          </button>
          <button
            type="button"
            onClick={() => onSelectPreset('station2')}
            title="Załaduj układ Stanowiska 2"
            className={`rounded px-2 py-0.5 font-medium whitespace-nowrap transition-colors ${
              activePreset === 'station2'
                ? 'bg-blue-700 text-white'
                : 'text-zinc-300 hover:bg-zinc-800'
            }`}
          >
            Stanowisko 2
          </button>
        </div>

        <button
          type="button"
          onClick={onOpenSlotConfig}
          className="flex items-center gap-1.5 rounded-md border border-zinc-700 bg-zinc-800 px-2.5 py-1 font-medium text-zinc-100 hover:bg-zinc-700"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          <span>Konfiguruj sloty</span>
        </button>

        <button
          type="button"
          onClick={onExportJson}
          title="Eksportuj układ do JSON"
          className="flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-900 px-2 py-1 text-zinc-200 hover:bg-zinc-800"
        >
          <Download className="h-3.5 w-3.5" />
          <span className="hidden lg:inline">Eksportuj JSON</span>
        </button>

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          title="Importuj układ z JSON"
          className="flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-900 px-2 py-1 text-zinc-200 hover:bg-zinc-800"
        >
          <Upload className="h-3.5 w-3.5" />
          <span className="hidden lg:inline">Importuj JSON</span>
        </button>
        <input
          ref={fileInputRef}
          id="import-json-input"
          name="importJson"
          aria-label="Importuj plik JSON"
          type="file"
          accept="application/json,.json"
          onChange={handleFileChange}
          className="hidden"
        />

        <div className="ml-1 flex items-center rounded-md border border-zinc-800 bg-zinc-900">
          <button
            type="button"
            onClick={onZoomOut}
            title="Oddal"
            className="px-1.5 py-1 text-zinc-300 hover:bg-zinc-800 rounded-l-md"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <span className="w-11 text-center font-mono text-[11px] text-zinc-300">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={onZoomIn}
            title="Przybliż"
            className="px-1.5 py-1 text-zinc-300 hover:bg-zinc-800"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onFitToScreen}
            title="Dopasuj do ekranu"
            className="flex items-center gap-1 border-l border-zinc-800 px-2 py-1 text-zinc-200 hover:bg-zinc-800 rounded-r-md"
          >
            <Maximize2 className="h-3.5 w-3.5" />
            <span className="hidden xl:inline">Dopasuj</span>
          </button>
        </div>
      </div>
    </header>
  );
}
