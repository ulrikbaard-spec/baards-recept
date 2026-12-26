import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, X } from 'lucide-react';
import { COMMON_UNITS } from '@/lib/units';

interface UnitPickerProps {
  value: string;
  onChange: (next: string) => void;
  ariaLabel: string;
}

export function UnitPicker({ value, onChange, ariaLabel }: UnitPickerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [filterText, setFilterText] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
        setFilterText(null);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [open]);

  const options = useMemo(() => {
    const q = (filterText ?? '').trim().toLocaleLowerCase('sv-SE');
    if (!q) return [...COMMON_UNITS];
    const matches = COMMON_UNITS.filter((unit) =>
      unit.toLocaleLowerCase('sv-SE').includes(q)
    );
    return matches.length > 0 ? matches : [...COMMON_UNITS];
  }, [filterText]);

  const openAndSelect = () => {
    setFilterText(null);
    setOpen(true);
    requestAnimationFrame(() => {
      inputRef.current?.select();
    });
  };

  const handleSelectUnit = (unit: string) => {
    onChange(unit);
    setOpen(false);
    setFilterText(null);
    inputRef.current?.blur();
  };

  const activeLower = value.trim().toLocaleLowerCase('sv-SE');

  return (
    <div ref={containerRef} className="relative min-w-0">
      <div className="relative flex items-center">
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-label={ariaLabel}
          aria-expanded={open}
          aria-autocomplete="list"
          placeholder="Enhet"
          value={value}
          onFocus={openAndSelect}
          onClick={() => {
            if (!open) openAndSelect();
          }}
          onChange={(e) => {
            const next = e.target.value;
            onChange(next);
            setFilterText(next);
            if (!open) setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape' || e.key === 'Enter' || e.key === 'Tab') {
              setOpen(false);
              setFilterText(null);
              if (e.key === 'Enter') e.preventDefault();
            }
          }}
          className={`h-11 w-full min-w-0 rounded-xl border bg-[var(--surface)] pr-7 pl-2.5 text-[15px] text-[var(--ink)] outline-none placeholder:text-[var(--muted)] transition-colors ${
            open ? 'border-[var(--acc)]' : 'border-[var(--line2)]'
          }`}
        />
        <button
          type="button"
          tabIndex={-1}
          aria-label={open ? 'Stäng enhetslista' : 'Visa enheter'}
          onMouseDown={(e) => {
            e.preventDefault();
            if (open) {
              setOpen(false);
              setFilterText(null);
            } else {
              inputRef.current?.focus();
              openAndSelect();
            }
          }}
          className="absolute right-1 flex h-8 w-6 items-center justify-center rounded-lg text-[var(--muted)] hover:text-[var(--ink)]"
        >
          <ChevronDown
            size={15}
            className={`transition-transform ${open ? 'rotate-180' : ''}`}
          />
        </button>
      </div>

      {open && (
        <div
          role="listbox"
          aria-label="Vanliga enheter"
          className="linne-shadow absolute left-0 z-30 mt-1.5 w-[232px] max-w-[80vw] rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-2"
        >
          <div className="flex flex-wrap gap-1.5">
            {options.map((unit) => {
              const isActive = activeLower === unit.toLocaleLowerCase('sv-SE');
              return (
                <button
                  key={unit}
                  type="button"
                  role="option"
                  aria-selected={isActive}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    handleSelectUnit(unit);
                  }}
                  className={`h-8 rounded-full border px-2.5 text-[13px] font-semibold transition-colors ${
                    isActive
                      ? 'border-[var(--acc)] bg-[var(--acc-soft)] text-[var(--acc-text)]'
                      : 'border-[var(--line)] bg-[var(--bg)] text-[var(--ink)] hover:bg-[var(--surface2)]'
                  }`}
                >
                  {unit}
                </button>
              );
            })}
          </div>

          {value.trim().length > 0 && (
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                handleSelectUnit('');
              }}
              className="mt-2 flex h-8 w-full items-center justify-center gap-1 rounded-xl border border-dashed border-[var(--line2)] text-[12px] font-semibold text-[var(--muted)] hover:bg-[var(--surface2)] hover:text-[var(--ink)]"
            >
              <X size={13} />
              Ingen enhet (rensa)
            </button>
          )}
        </div>
      )}
    </div>
  );
}
