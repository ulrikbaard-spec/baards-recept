import { useMemo, useState } from 'react';
import { Check, ShoppingBag, X } from 'lucide-react';

export interface ShoppingCandidate {
  key: string;
  item: string;
  amountText: string;
  isPantry: boolean;
  recipeTitle?: string;
}

interface ShoppingPickerModalProps {
  title: string;
  subtitle?: string;
  candidates: ShoppingCandidate[];
  busy?: boolean;
  onConfirm: (selectedKeys: Set<string>) => void;
  onClose: () => void;
}

export function ShoppingPickerModal({
  title,
  subtitle,
  candidates,
  busy = false,
  onConfirm,
  onClose,
}: ShoppingPickerModalProps) {
  const [selected, setSelected] = useState<Set<string>>(
    () => new Set(candidates.filter((c) => !c.isPantry).map((c) => c.key))
  );

  const pantryCount = useMemo(
    () => candidates.filter((c) => c.isPantry).length,
    [candidates]
  );

  const toggleKey = (key: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const selectAll = () => {
    setSelected(new Set(candidates.map((c) => c.key)));
  };

  const selectNonPantry = () => {
    setSelected(new Set(candidates.filter((c) => !c.isPantry).map((c) => c.key)));
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-0 sm:items-center sm:p-4 print:hidden"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[86vh] w-full max-w-lg flex-col rounded-t-[28px] bg-[var(--bg)] p-5 shadow-2xl sm:rounded-[28px]"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-serif-editorial text-[24px] leading-tight font-medium text-[var(--ink)]">
              {title}
            </h2>
            <p className="mt-0.5 text-[13px] text-[var(--muted)]">
              {subtitle ?? 'Bocka av det du redan har hemma innan det åker in i listan.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Stäng"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--surface2)] text-[var(--ink)]"
          >
            <X size={19} />
          </button>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={selectNonPantry}
            className="h-8 rounded-full border border-[var(--line2)] bg-[var(--surface)] px-3 text-[12px] font-semibold text-[var(--ink)] hover:bg-[var(--surface2)]"
          >
            Utan basvaror{pantryCount > 0 ? ` (${pantryCount} ur)` : ''}
          </button>
          <button
            type="button"
            onClick={selectAll}
            className="h-8 rounded-full border border-[var(--line2)] bg-[var(--surface)] px-3 text-[12px] font-semibold text-[var(--ink)] hover:bg-[var(--surface2)]"
          >
            Markera alla ({candidates.length})
          </button>
        </div>

        <div className="mt-3 flex-1 overflow-y-auto rounded-[20px] bg-[var(--surface)] px-3 py-1 linne-shadow">
          {candidates.map((cand) => {
            const checked = selected.has(cand.key);
            return (
              <button
                key={cand.key}
                type="button"
                onClick={() => toggleKey(cand.key)}
                className="flex w-full items-center gap-3 border-b border-dashed border-[var(--line)] py-2.5 text-left last:border-b-0"
              >
                <span
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-[1.5px] ${
                    checked
                      ? 'border-[var(--acc)] bg-[var(--acc)] text-[var(--acc-ink)]'
                      : 'border-[var(--line2)]'
                  }`}
                >
                  {checked && <Check size={12} strokeWidth={3} />}
                </span>

                <span
                  className={`min-w-0 flex-1 text-[15px] ${
                    checked ? 'text-[var(--ink)]' : 'text-[var(--muted)] line-through'
                  }`}
                >
                  {cand.amountText && (
                    <strong className="mr-1.5">{cand.amountText}</strong>
                  )}
                  <span>{cand.item}</span>
                  {cand.recipeTitle && (
                    <span className="ml-1.5 text-[12px] text-[var(--muted)]">
                      ({cand.recipeTitle})
                    </span>
                  )}
                </span>

                {cand.isPantry && (
                  <span className="shrink-0 rounded-full bg-[var(--surface2)] px-2 py-0.5 text-[11px] font-bold text-[var(--muted)]">
                    Basvara
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          disabled={busy || selected.size === 0}
          onClick={() => onConfirm(selected)}
          className="mt-4 flex h-[50px] w-full shrink-0 items-center justify-center gap-2 rounded-full bg-[var(--acc)] text-[15px] font-semibold text-[var(--acc-ink)] disabled:opacity-50"
        >
          <ShoppingBag size={17} />
          {busy
            ? 'Lägger till...'
            : `Lägg till ${selected.size} ${selected.size === 1 ? 'vara' : 'varor'} i inköpslistan`}
        </button>
      </div>
    </div>
  );
}
