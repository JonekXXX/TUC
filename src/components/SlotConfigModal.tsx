import { X } from 'lucide-react';
import { useState } from 'react';
import {
  ALL_MODULE_CODES,
  DEFAULT_ORDERED_SLOTS,
  DEFAULT_STATION_2_SLOTS,
  DEFAULT_STATION_3_SLOTS,
  MODULE_SPECS,
} from '../engine/moduleSpecs.ts';
import type { ModuleCode, SlotDefinition } from '../engine/types.ts';

export interface SlotConfigModalProps {
  isOpen: boolean;
  slots: SlotDefinition[];
  stationNumber: string;
  onClose: () => void;
  onApply: (nextSlots: SlotDefinition[], nextStationNumber: string) => void;
}

export function SlotConfigModal({
  isOpen,
  slots,
  stationNumber,
  onClose,
  onApply,
}: SlotConfigModalProps) {
  const [draftSlots, setDraftSlots] = useState<SlotDefinition[]>(slots);
  const [draftStationNumber, setDraftStationNumber] = useState<string>(stationNumber);

  if (!isOpen) return null;

  const topSlots = draftSlots.filter((s) => s.row === 'top').sort((a, b) => a.index - b.index);
  const bottomSlots = draftSlots.filter((s) => s.row === 'bottom').sort((a, b) => a.index - b.index);

  const updateSlotModule = (slotId: string, moduleCode: ModuleCode) => {
    setDraftSlots((prev) => prev.map((s) => (s.slotId === slotId ? { ...s, moduleCode } : s)));
  };

  const applyPresetStation3 = () => {
    setDraftSlots(DEFAULT_STATION_3_SLOTS.map((s) => ({ ...s })));
    setDraftStationNumber('3');
  };

  const applyPresetStation2 = () => {
    setDraftSlots(DEFAULT_STATION_2_SLOTS.map((s) => ({ ...s })));
    setDraftStationNumber('2');
  };

  const applyPresetOrdered = () => {
    setDraftSlots(DEFAULT_ORDERED_SLOTS.map((s) => ({ ...s })));
    setDraftStationNumber('1');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
      <div className="w-full max-w-3xl rounded-xl border border-zinc-700 bg-zinc-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-3.5">
          <div>
            <h2 className="text-base font-bold text-zinc-100">Konfiguruj sloty tablicy SL-1</h2>
            <p className="text-xs text-zinc-400">
              Zmiana modułu w danym slocie automatycznie odpina przewody podłączone do tego slotu.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[72vh] overflow-y-auto p-5 space-y-5">
          {/* Quick presets + station plaque number */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-zinc-800 bg-zinc-950/60 px-3.5 py-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-zinc-400">Szablony:</span>
              <button
                type="button"
                onClick={applyPresetStation3}
                className="rounded-md border border-blue-700/70 bg-blue-950/60 px-2.5 py-1 text-xs font-medium text-blue-200 hover:bg-blue-900/70"
              >
                Stanowisko 3 (Domyślne)
              </button>
              <button
                type="button"
                onClick={applyPresetStation2}
                className="rounded-md border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-xs font-medium text-zinc-200 hover:bg-zinc-700"
              >
                Stanowisko 2
              </button>
              <button
                type="button"
                onClick={applyPresetOrdered}
                className="rounded-md border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-xs font-medium text-zinc-200 hover:bg-zinc-700"
              >
                Uporządkowane (01–16)
              </button>
            </div>
            <div className="flex items-center gap-2">
              <label
                htmlFor="station-number-input"
                className="text-xs font-medium text-zinc-400"
              >
                Nr stanowiska:
              </label>
              <input
                id="station-number-input"
                name="stationNumber"
                type="text"
                maxLength={4}
                value={draftStationNumber}
                onChange={(e) => setDraftStationNumber(e.target.value)}
                className="w-16 rounded border border-zinc-700 bg-zinc-800 px-2 py-1 text-center text-xs font-semibold text-zinc-100"
              />
            </div>
          </div>

          {/* Top row */}
          <div>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Górny rząd ({topSlots.length} slotów)
            </h3>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {topSlots.map((slot) => (
                <div key={slot.slotId} className="rounded-lg border border-zinc-800 bg-zinc-950/50 p-2.5">
                  <label
                    htmlFor={`slot-select-${slot.slotId}`}
                    className="mb-1 block text-[11px] font-medium text-zinc-400"
                  >
                    Slot górny #{slot.index + 1}
                  </label>
                  <select
                    id={`slot-select-${slot.slotId}`}
                    name={`slot-${slot.slotId}`}
                    value={slot.moduleCode}
                    onChange={(e) => updateSlotModule(slot.slotId, e.target.value as ModuleCode)}
                    className="w-full rounded border border-zinc-700 bg-zinc-800 px-2 py-1.5 text-xs text-zinc-100"
                  >
                    {ALL_MODULE_CODES.map((code) => (
                      <option key={code} value={code}>
                        {code} — {MODULE_SPECS[code].name}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          </div>

          {/* Bottom row */}
          <div>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Dolny rząd ({bottomSlots.length} slotów)
            </h3>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {bottomSlots.map((slot) => (
                <div key={slot.slotId} className="rounded-lg border border-zinc-800 bg-zinc-950/50 p-2.5">
                  <label
                    htmlFor={`slot-select-${slot.slotId}`}
                    className="mb-1 block text-[11px] font-medium text-zinc-400"
                  >
                    Slot dolny #{slot.index + 1}
                  </label>
                  <select
                    id={`slot-select-${slot.slotId}`}
                    name={`slot-${slot.slotId}`}
                    value={slot.moduleCode}
                    onChange={(e) => updateSlotModule(slot.slotId, e.target.value as ModuleCode)}
                    className="w-full rounded border border-zinc-700 bg-zinc-800 px-2 py-1.5 text-xs text-zinc-100"
                  >
                    {ALL_MODULE_CODES.map((code) => (
                      <option key={code} value={code}>
                        {code} — {MODULE_SPECS[code].name}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-zinc-800 px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-zinc-700 px-3.5 py-1.5 text-xs font-medium text-zinc-300 hover:bg-zinc-800"
          >
            Anuluj
          </button>
          <button
            type="button"
            onClick={() => onApply(draftSlots, draftStationNumber)}
            className="rounded-md bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-500"
          >
            Zastosuj układ
          </button>
        </div>
      </div>
    </div>
  );
}
