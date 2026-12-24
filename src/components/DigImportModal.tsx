import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FileCode2,
  FolderOpen,
  Info,
  Wrench,
  X,
} from 'lucide-react';
import { useRef } from 'react';
import type { DigImportPlan } from '../engine/digMapper.ts';
import { MODULE_SPECS } from '../engine/moduleSpecs.ts';

export interface DigImportModalProps {
  isOpen: boolean;
  plan: DigImportPlan | null;
  parseError: string | null;
  selectedFileNames: string[];
  autoLayout: boolean;
  replaceWires: boolean;
  onToggleAutoLayout: (next: boolean) => void;
  onToggleReplaceWires: (next: boolean) => void;
  onPickFiles: (files: FileList) => void;
  onClose: () => void;
  onApply: () => void;
}

export function DigImportModal({
  isOpen,
  plan,
  parseError,
  selectedFileNames,
  autoLayout,
  replaceWires,
  onToggleAutoLayout,
  onToggleReplaceWires,
  onPickFiles,
  onClose,
  onApply,
}: DigImportModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!isOpen) return null;

  const changedSlotIds = new Set(plan?.slotChanges.map((c) => c.slotId) ?? []);
  const topSlots = plan
    ? plan.nextSlots.filter((s) => s.row === 'top').sort((a, b) => a.index - b.index)
    : [];
  const bottomSlots = plan
    ? plan.nextSlots.filter((s) => s.row === 'bottom').sort((a, b) => a.index - b.index)
    : [];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col rounded-xl border border-zinc-700 bg-zinc-900 shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-zinc-800 px-5 py-3.5">
          <div>
            <div className="flex items-center gap-2">
              <FileCode2 className="h-4.5 w-4.5 text-sky-400" />
              <h2 className="text-base font-bold text-zinc-100">
                Import schematu Digital (.dig) — raport zgodności
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-zinc-400">
              {selectedFileNames.length > 0
                ? `Wczytane pliki: ${selectedFileNames.join(', ')}`
                : 'Wybierz główny plik .dig (oraz opcjonalnie pliki podukładów).'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center gap-1.5 rounded-md border border-zinc-700 bg-zinc-800 px-2.5 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-700"
            >
              <FolderOpen className="h-3.5 w-3.5" />
              <span>Dodaj / zmień pliki .dig</span>
            </button>
            <input
              ref={fileInputRef}
              id="dig-modal-file-input"
              name="digFiles"
              type="file"
              accept=".dig,.xml,text/xml,application/xml"
              multiple
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  onPickFiles(e.target.files);
                }
                e.target.value = '';
              }}
              className="hidden"
            />
            <button
              type="button"
              onClick={onClose}
              aria-label="Zamknij"
              className="rounded-md p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {parseError && (
            <div className="flex items-start gap-2.5 rounded-lg border border-red-500/60 bg-red-950/70 px-4 py-3 text-xs text-red-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
              <div>
                <div className="font-semibold text-red-100">Błąd odczytu pliku .dig</div>
                <p className="mt-0.5">{parseError}</p>
              </div>
            </div>
          )}

          {plan && (
            <>
              {/* Stats strip */}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                <div className="rounded-lg border border-zinc-800 bg-zinc-950/70 px-3 py-2">
                  <div className="text-[10px] uppercase tracking-wider text-zinc-500">Elementy</div>
                  <div className="mt-0.5 text-lg font-bold text-zinc-100">
                    {plan.stats.totalElements}
                  </div>
                </div>
                <div className="rounded-lg border border-emerald-900/60 bg-emerald-950/30 px-3 py-2">
                  <div className="text-[10px] uppercase tracking-wider text-emerald-400/80">
                    Zmapowane
                  </div>
                  <div className="mt-0.5 text-lg font-bold text-emerald-300">
                    {plan.stats.mappedElements}
                  </div>
                </div>
                <div className="rounded-lg border border-sky-900/60 bg-sky-950/30 px-3 py-2">
                  <div className="text-[10px] uppercase tracking-wider text-sky-400/80">
                    Kable do wpięcia
                  </div>
                  <div className="mt-0.5 text-lg font-bold text-sky-300">
                    {plan.stats.wireCount}
                  </div>
                </div>
                <div className="rounded-lg border border-zinc-800 bg-zinc-950/70 px-3 py-2">
                  <div className="text-[10px] uppercase tracking-wider text-zinc-500">
                    Podmiany slotów
                  </div>
                  <div className="mt-0.5 text-lg font-bold text-zinc-100">
                    {plan.stats.changedSlots}
                  </div>
                </div>
                <div
                  className={`rounded-lg border px-3 py-2 ${
                    plan.stats.missingCount + plan.stats.manualCount > 0
                      ? 'border-amber-800/70 bg-amber-950/30'
                      : 'border-zinc-800 bg-zinc-950/70'
                  }`}
                >
                  <div className="text-[10px] uppercase tracking-wider text-amber-400/80">
                    Uwagi / ręczne
                  </div>
                  <div
                    className={`mt-0.5 text-lg font-bold ${
                      plan.stats.missingCount + plan.stats.manualCount > 0
                        ? 'text-amber-300'
                        : 'text-zinc-300'
                    }`}
                  >
                    {plan.stats.missingCount} / {plan.stats.manualCount}
                  </div>
                </div>
              </div>

              {plan.hasShortAfterMapping && (
                <div className="flex items-start gap-2 rounded-lg border border-red-500/70 bg-red-950/60 px-3.5 py-2.5 text-xs text-red-200">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                  <span>
                    Symulacja testowa wykryła konflikt/zwarcie po wygenerowaniu kabli — sprawdź
                    sekcję „Czego brakuje / ostrzeżenia” przed zastosowaniem.
                  </span>
                </div>
              )}

              {/* Subcircuits summary */}
              {plan.parsed.subcircuits.length > 0 && (
                <div className="rounded-lg border border-zinc-800 bg-zinc-950/50 p-3">
                  <div className="mb-1.5 text-xs font-semibold text-zinc-300">
                    Podukłady w schemacie
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {plan.parsed.subcircuits.map((sub) => (
                      <span
                        key={sub.name}
                        className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] ${
                          sub.status === 'flattened'
                            ? 'border-emerald-700/60 bg-emerald-950/50 text-emerald-200'
                            : 'border-amber-700/60 bg-amber-950/50 text-amber-200'
                        }`}
                      >
                        <span className="font-mono font-semibold">{sub.name}</span>
                        <span>(×{sub.instances})</span>
                        <span>
                          —{' '}
                          {sub.status === 'flattened'
                            ? 'spłaszczono'
                            : sub.status === 'missing'
                              ? 'brak pliku'
                              : 'zbyt złożony'}
                        </span>
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Auto-layout preview */}
              <div className="rounded-lg border border-zinc-800 bg-zinc-950/60 p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-zinc-200">
                    Układ slotów SL-1 (zachowano moduł 01 podwójnej szerokości i tabliczkę boczną)
                  </div>
                  <span className="text-[11px] text-zinc-400">
                    Rząd górny: {plan.stats.topRowWidth}px · Dolny: {plan.stats.bottomModulesWidth}px
                    + tabliczka {plan.stats.leftPanelWidth}px
                  </span>
                </div>

                {/* Mini 2-row schematic strip */}
                <div className="space-y-1.5">
                  <div className="flex flex-wrap gap-1">
                    {topSlots.map((s) => {
                      const changed = changedSlotIds.has(s.slotId);
                      return (
                        <div
                          key={s.slotId}
                          title={`${s.slotId}: ${s.moduleCode} — ${MODULE_SPECS[s.moduleCode].name}`}
                          className={`rounded border px-2 py-1 text-center font-mono text-[11px] font-bold ${
                            s.moduleCode === '01'
                              ? 'min-w-[56px] border-sky-500/70 bg-sky-950/70 text-sky-200'
                              : changed
                                ? 'min-w-[34px] border-amber-500 bg-amber-950/80 text-amber-200 ring-1 ring-amber-400/60'
                                : 'min-w-[34px] border-zinc-700 bg-zinc-800/80 text-zinc-200'
                          }`}
                        >
                          {s.moduleCode}
                        </div>
                      );
                    })}
                  </div>
                  <div className="flex flex-wrap gap-1">
                    <div
                      title="Tabliczka SL-1"
                      className="min-w-[42px] rounded border border-blue-600/80 bg-blue-900 px-2 py-1 text-center font-mono text-[11px] font-bold text-white"
                    >
                      SL-1
                    </div>
                    {bottomSlots.map((s) => {
                      const changed = changedSlotIds.has(s.slotId);
                      return (
                        <div
                          key={s.slotId}
                          title={`${s.slotId}: ${s.moduleCode} — ${MODULE_SPECS[s.moduleCode].name}`}
                          className={`rounded border px-2 py-1 text-center font-mono text-[11px] font-bold ${
                            changed
                              ? 'min-w-[34px] border-amber-500 bg-amber-950/80 text-amber-200 ring-1 ring-amber-400/60'
                              : 'min-w-[34px] border-zinc-700 bg-zinc-800/80 text-zinc-200'
                          }`}
                        >
                          {s.moduleCode}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {plan.slotChanges.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5 pt-1 text-[11px]">
                    {plan.slotChanges.map((ch) => (
                      <span
                        key={ch.slotId}
                        className="inline-flex items-center gap-1 rounded border border-amber-700/50 bg-amber-950/40 px-2 py-0.5 font-mono text-amber-200"
                      >
                        {ch.slotId}: {ch.fromCode}
                        <ArrowRight className="h-3 w-3" />
                        <span className="font-bold">{ch.toCode}</span>
                      </span>
                    ))}
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5 text-[11px] text-emerald-300">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>Obecna konfiguracja slotów wystarcza — żadne moduły nie zostaną podmienione.</span>
                  </div>
                )}
              </div>

              {/* Three report panels */}
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                {/* Mapped items */}
                <section className="flex max-h-60 flex-col rounded-lg border border-zinc-800 bg-zinc-950/50">
                  <div className="flex items-center justify-between border-b border-zinc-800 px-3 py-2">
                    <span className="flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Co zmapowano ({plan.mappedItems.length})
                    </span>
                  </div>
                  <div className="overflow-y-auto p-2 space-y-1 text-[11px]">
                    {plan.mappedItems.length === 0 ? (
                      <div className="p-2 text-zinc-500">Brak zmapowanych elementów.</div>
                    ) : (
                      plan.mappedItems.map((item) => (
                        <div
                          key={item.elementId}
                          className="rounded border border-zinc-800/80 bg-zinc-900/70 px-2.5 py-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-zinc-200">
                              {item.elementName}
                              {item.label ? ` „${item.label}”` : ''}
                            </span>
                            <span className="font-mono text-emerald-300">{item.targetSummary}</span>
                          </div>
                          {item.note && (
                            <div className="mt-0.5 flex items-center gap-1 text-[10px] text-zinc-400">
                              <Info className="h-3 w-3 shrink-0" />
                              <span>{item.note}</span>
                            </div>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </section>

                {/* Missing & manual */}
                <div className="flex flex-col gap-3">
                  <section className="flex max-h-28 flex-col rounded-lg border border-zinc-800 bg-zinc-950/50">
                    <div className="flex items-center gap-1.5 border-b border-zinc-800 px-3 py-2 text-xs font-semibold text-amber-300">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      Czego brakuje / ostrzeżenia ({plan.missingItems.length})
                    </div>
                    <div className="overflow-y-auto p-2 space-y-1 text-[11px]">
                      {plan.missingItems.length === 0 ? (
                        <div className="px-1 py-1 text-emerald-400/90">
                          Wszystkie wymagane moduły i elementy są dostępne.
                        </div>
                      ) : (
                        plan.missingItems.map((m, idx) => (
                          <div
                            key={`${m.code}-${idx}`}
                            className="rounded border border-amber-800/50 bg-amber-950/30 px-2.5 py-1.5"
                          >
                            <div className="font-semibold text-amber-200">{m.title}</div>
                            <div className="text-[10px] text-amber-100/80">{m.detail}</div>
                          </div>
                        ))
                      )}
                    </div>
                  </section>

                  <section className="flex max-h-32 flex-col rounded-lg border border-zinc-800 bg-zinc-950/50">
                    <div className="flex items-center gap-1.5 border-b border-zinc-800 px-3 py-2 text-xs font-semibold text-sky-300">
                      <Wrench className="h-3.5 w-3.5" />
                      Piny wymagające ręcznego spięcia ({plan.manualConnections.length})
                    </div>
                    <div className="overflow-y-auto p-2 space-y-1 text-[11px]">
                      {plan.manualConnections.length === 0 ? (
                        <div className="px-1 py-1 text-emerald-400/90">
                          Brak pinów wymagających ręcznej ingerencji.
                        </div>
                      ) : (
                        plan.manualConnections.map((mc, idx) => (
                          <div
                            key={`${mc.sourceLabel}-${idx}`}
                            className="rounded border border-sky-900/50 bg-sky-950/25 px-2.5 py-1.5"
                          >
                            <div className="font-semibold text-sky-200">{mc.sourceLabel}</div>
                            <div className="text-[10px] text-zinc-300">{mc.reason}</div>
                            <div className="text-[10px] text-sky-300/90">→ {mc.suggestion}</div>
                          </div>
                        ))
                      )}
                    </div>
                  </section>
                </div>
              </div>

              {/* Options */}
              <div className="flex flex-wrap items-center gap-5 rounded-lg border border-zinc-800 bg-zinc-950/50 px-3.5 py-2.5 text-xs text-zinc-200">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    id="dig-auto-layout-checkbox"
                    type="checkbox"
                    checked={autoLayout}
                    onChange={(e) => onToggleAutoLayout(e.target.checked)}
                    className="h-3.5 w-3.5 accent-blue-500"
                  />
                  <span>Automatycznie dobierz moduły w slotach (zachowaj 01 i tabliczkę)</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    id="dig-replace-wires-checkbox"
                    type="checkbox"
                    checked={replaceWires}
                    onChange={(e) => onToggleReplaceWires(e.target.checked)}
                    className="h-3.5 w-3.5 accent-blue-500"
                  />
                  <span>Zastąp obecne kable na tablicy</span>
                </label>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800 px-5 py-3">
          <span className="text-[11px] text-zinc-400">
            Poprzednia konfiguracja slotów i kabli zostanie zapisana — cofniesz ją jednym kliknięciem
            (Cofnij / Ctrl+Z).
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-zinc-700 px-3.5 py-1.5 text-xs font-medium text-zinc-300 hover:bg-zinc-800"
            >
              Anuluj
            </button>
            <button
              type="button"
              onClick={onApply}
              disabled={!plan || Boolean(parseError)}
              className="rounded-md bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-40 disabled:pointer-events-none"
            >
              Zastosuj układ i wepnij kable
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
