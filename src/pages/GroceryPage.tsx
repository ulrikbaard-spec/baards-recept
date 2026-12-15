import React, { useState } from 'react';
import { Check, Copy, Plus } from 'lucide-react';
import { FAMILY_NAME } from '@/config/family';

interface PreviewGroceryItem {
  id: string;
  name: string;
  amount: string;
  aisle: 'Frukt & grönt' | 'Mejeri' | 'Skafferi';
  checked: boolean;
}

// Förhandsvisningsdata i Steg 1 — realtidssynk och receptkoppling byggs i Steg 5
const INITIAL_ITEMS: PreviewGroceryItem[] = [
  { id: '1', amount: '2 st', name: 'Avokado', aisle: 'Frukt & grönt', checked: false },
  { id: '2', amount: '1 knippe', name: 'Färsk koriander', aisle: 'Frukt & grönt', checked: false },
  { id: '3', amount: '2 dl', name: 'Vispgrädde', aisle: 'Mejeri', checked: false },
  { id: '4', amount: '500 g', name: 'Rigatoni', aisle: 'Skafferi', checked: true },
];

const AISLES: readonly PreviewGroceryItem['aisle'][] = ['Frukt & grönt', 'Mejeri', 'Skafferi'];

export function GroceryPage() {
  const [items, setItems] = useState<PreviewGroceryItem[]>(INITIAL_ITEMS);
  const [quickAdd, setQuickAdd] = useState('');
  const [copied, setCopied] = useState(false);

  const toggleItem = (id: string) => {
    setItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, checked: !item.checked } : item))
    );
  };

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = quickAdd.trim();
    if (!trimmed) return;
    setItems((prev) => [
      {
        id: String(Date.now()),
        amount: '',
        name: trimmed,
        aisle: 'Skafferi',
        checked: false,
      },
      ...prev,
    ]);
    setQuickAdd('');
  };

  const unchecked = items.filter((i) => !i.checked);
  const checked = items.filter((i) => i.checked);

  const copyForOurGroceries = async () => {
    const text = unchecked
      .map((i) => (i.amount ? `${i.amount} ${i.name}` : i.name))
      .join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      // Ignorera om urklipp blockeras av webbläsaren
    }
  };

  return (
    <div className="pt-10">
      <header className="px-5">
        <p className="text-[14px] font-semibold text-[var(--muted)]">{FAMILY_NAME}</p>
        <h1 className="font-serif-editorial text-[36px] leading-[1.08] font-medium tracking-[-0.015em] text-[var(--ink)]">
          Inköpslista
        </h1>
        <p className="mt-2 inline-flex items-center gap-2 text-[14px] font-semibold text-[var(--herb-text)]">
          <span className="h-2.5 w-2.5 rounded-full bg-[var(--herb)]" />
          Förhandsvisning — delad realtidssynk kopplas in i Steg 5
        </p>
      </header>

      <form onSubmit={handleAdd} className="mt-4 flex gap-2 px-5">
        <input
          type="text"
          value={quickAdd}
          onChange={(e) => setQuickAdd(e.target.value)}
          placeholder="Lägg till vara..."
          className="linne-shadow h-[50px] min-w-0 flex-1 rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-3.5 text-[16px] text-[var(--ink)] outline-none placeholder:text-[var(--muted)]"
        />
        <button
          type="submit"
          className="flex h-[50px] items-center gap-1.5 rounded-2xl bg-[var(--ink)] px-4 text-[15px] font-semibold text-[var(--bg)]"
        >
          <Plus size={17} />
          Lägg till
        </button>
      </form>

      {AISLES.map((aisle) => {
        const aisleItems = unchecked.filter((i) => i.aisle === aisle);
        if (aisleItems.length === 0) return null;

        return (
          <section key={aisle} className="mt-5 px-5">
            <h2 className="pb-1 text-[13px] font-bold tracking-[0.06em] text-[var(--acc-text)] uppercase">
              {aisle}
            </h2>
            <div className="linne-shadow rounded-[18px] bg-[var(--surface)] pr-3.5 pl-1">
              {aisleItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => toggleItem(item.id)}
                  className="flex min-h-[54px] w-full items-center gap-1 border-b border-[var(--line)] text-left last:border-b-0"
                >
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center">
                    <span className="h-6 w-6 rounded-lg border-2 border-[var(--line2)]" />
                  </span>
                  <span className="text-[17px] text-[var(--ink)]">
                    {item.amount && <strong className="mr-1.5">{item.amount}</strong>}
                    {item.name}
                  </span>
                </button>
              ))}
            </div>
          </section>
        );
      })}

      {checked.length > 0 && (
        <section className="mt-5 px-5">
          <div className="pb-1 text-[14px] font-bold text-[var(--muted)]">
            Avbockade ({checked.length})
          </div>
          <div className="rounded-[18px] bg-[var(--surface)] pr-3.5 pl-1 opacity-80">
            {checked.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => toggleItem(item.id)}
                className="flex min-h-[50px] w-full items-center gap-1 border-b border-[var(--line)] text-left last:border-b-0"
              >
                <span className="flex h-11 w-12 shrink-0 items-center justify-center">
                  <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-[var(--acc)] text-[var(--acc-ink)]">
                    <Check size={15} strokeWidth={3} />
                  </span>
                </span>
                <span className="text-[16px] text-[var(--muted)] line-through">
                  {item.amount && <span className="mr-1.5">{item.amount}</span>}
                  {item.name}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      <div className="mx-5 mt-6 rounded-[20px] bg-[var(--surface2)] p-4">
        <button
          type="button"
          onClick={() => void copyForOurGroceries()}
          className="flex h-[50px] w-full items-center justify-center gap-2 rounded-full bg-[var(--acc)] text-[16px] font-semibold text-[var(--acc-ink)]"
        >
          <Copy size={18} />
          {copied ? 'Kopierat!' : 'Kopiera till OurGroceries'}
        </button>
        <p className="mt-2.5 text-[13px] leading-relaxed text-[var(--muted)]">
          Kopierar alla oavbockade varor som ren text, en vara per rad.
        </p>
      </div>
    </div>
  );
}
