import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BookOpen,
  Check,
  ChevronDown,
  Plus,
  Settings2,
} from 'lucide-react';
import { FAMILY_NAME } from '@/config/family';
import { useHouseholds } from '@/hooks/useHouseholds';

export function HouseholdSwitcher() {
  const {
    households,
    activeHousehold,
    switchHousehold,
    createHousehold,
  } = useHouseholds();

  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
        setCreating(false);
        setError(null);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        setCreating(false);
        setError(null);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const handleSelect = async (id: string) => {
    setOpen(false);
    setCreating(false);
    setError(null);
    if (id !== activeHousehold?.id) {
      await switchHousehold(id);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    setBusy(true);
    setError(null);
    try {
      await createHousehold(trimmed);
      setNewName('');
      setCreating(false);
      setOpen(false);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Kunde inte skapa kokboken.'
      );
    } finally {
      setBusy(false);
    }
  };

  const label = activeHousehold?.name ?? FAMILY_NAME;

  return (
    <div ref={containerRef} className="relative inline-block">
      <button
        type="button"
        onClick={() => {
          setOpen((prev) => !prev);
          setError(null);
        }}
        aria-expanded={open}
        aria-haspopup="menu"
        className="inline-flex items-center gap-1 rounded-full py-0.5 pr-1.5 text-[14px] font-semibold text-[var(--muted)] transition-colors hover:text-[var(--ink)]"
      >
        <span className="max-w-[230px] truncate">{label}</span>
        <ChevronDown
          size={15}
          className={`shrink-0 transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <div
          role="menu"
          className="animate-br-rise linne-shadow absolute left-0 z-40 mt-1.5 w-[268px] rounded-[20px] border border-[var(--line)] bg-[var(--surface)] p-2"
        >
          <div className="px-2.5 pt-1 pb-1.5 text-[11px] font-bold tracking-[0.06em] text-[var(--muted)] uppercase">
            Mina kokböcker
          </div>

          <div className="max-h-56 space-y-0.5 overflow-y-auto">
            {households.map((h) => {
              const active = h.id === activeHousehold?.id;
              return (
                <button
                  key={h.id}
                  type="button"
                  role="menuitem"
                  onClick={() => void handleSelect(h.id)}
                  className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors ${
                    active
                      ? 'bg-[var(--acc-soft)] text-[var(--acc-text)]'
                      : 'text-[var(--ink)] hover:bg-[var(--surface2)]'
                  }`}
                >
                  <BookOpen size={15} className="shrink-0 opacity-80" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[14px] font-semibold">
                      {h.name}
                    </div>
                    {h.role === 'owner' && (
                      <div className="text-[11px] opacity-75">Ägare</div>
                    )}
                  </div>
                  {active && <Check size={15} strokeWidth={2.6} />}
                </button>
              );
            })}
          </div>

          <div className="my-1.5 border-t border-[var(--line)]" />

          {creating ? (
            <form onSubmit={(e) => void handleCreate(e)} className="space-y-2 p-1.5">
              <input
                type="text"
                autoFocus
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Namn på ny kokbok..."
                className="h-9 w-full rounded-xl border border-[var(--line2)] bg-[var(--bg)] px-3 text-[13px] text-[var(--ink)] outline-none placeholder:text-[var(--muted)]"
              />
              {error && (
                <p className="text-[12px] font-medium text-[var(--warn-text)]">
                  {error}
                </p>
              )}
              <div className="flex gap-1.5">
                <button
                  type="submit"
                  disabled={busy || !newName.trim()}
                  className="h-8 flex-1 rounded-lg bg-[var(--acc)] px-3 text-[12px] font-semibold text-[var(--acc-ink)] disabled:opacity-50"
                >
                  {busy ? 'Skapar...' : 'Skapa'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCreating(false);
                    setError(null);
                  }}
                  className="h-8 rounded-lg border border-[var(--line2)] px-2.5 text-[12px] font-semibold text-[var(--ink)]"
                >
                  Avbryt
                </button>
              </div>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setCreating(true)}
              className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-[14px] font-semibold text-[var(--acc-text)] transition-colors hover:bg-[var(--acc-soft)]"
            >
              <Plus size={15} strokeWidth={2.4} />
              Skapa ny kokbok
            </button>
          )}

          <Link
            to="/mer"
            onClick={() => setOpen(false)}
            className="mt-0.5 flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-[13px] font-semibold text-[var(--muted)] transition-colors hover:bg-[var(--surface2)] hover:text-[var(--ink)]"
          >
            <Settings2 size={14} />
            Hantera kokbok & medlemmar
          </Link>
        </div>
      )}
    </div>
  );
}
