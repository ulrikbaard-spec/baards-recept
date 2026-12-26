import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Plus, Refrigerator, Sparkles, X } from 'lucide-react';
import { useHouseholds } from '@/hooks/useHouseholds';
import { useRecipes } from '@/hooks/useRecipes';
import { matchRecipesByFridge, parseFridgeInput } from '@/lib/fridgeMatch';
import { suggestFridgeRecipesWithAi } from '@/services/importRecipe';
import type { RecipeDraft } from '@/types/recipe';

interface FridgeSearchModalProps {
  onClose: () => void;
}

export function FridgeSearchModal({ onClose }: FridgeSearchModalProps) {
  const navigate = useNavigate();
  const { activeHouseholdId, activePantryStaples } = useHouseholds();
  const { recipes } = useRecipes();

  const [inputText, setInputText] = useState('');
  const [fridgeItems, setFridgeItems] = useState<string[]>([]);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiSuggestions, setAiSuggestions] = useState<RecipeDraft[]>([]);
  const [aiError, setAiError] = useState<string | null>(null);

  const pantryStaples = activePantryStaples;

  const localMatches = useMemo(
    () => matchRecipesByFridge(recipes, fridgeItems, pantryStaples),
    [recipes, fridgeItems, pantryStaples]
  );

  const addIngredientsFromInput = (e?: React.FormEvent) => {
    e?.preventDefault();
    const parsed = parseFridgeInput(inputText);
    if (parsed.length === 0) return;
    setFridgeItems((prev) => [...new Set([...prev, ...parsed])]);
    setInputText('');
    setAiSuggestions([]);
    setAiError(null);
  };

  const removeItem = (token: string) => {
    setFridgeItems((prev) => prev.filter((item) => item !== token));
    setAiSuggestions([]);
  };

  const handleAskAi = async () => {
    const active =
      fridgeItems.length > 0 ? fridgeItems : parseFridgeInput(inputText);
    if (active.length === 0) return;
    if (fridgeItems.length === 0) {
      setFridgeItems(active);
      setInputText('');
    }
    setAiLoading(true);
    setAiError(null);
    try {
      const suggestions = await suggestFridgeRecipesWithAi(
        active,
        activeHouseholdId
      );
      setAiSuggestions(suggestions);
    } catch (err) {
      setAiError(
        err instanceof Error
          ? err.message
          : 'Kunde inte hämta AI-förslag just nu.'
      );
    } finally {
      setAiLoading(false);
    }
  };

  const openDraftForReview = (draft: RecipeDraft) => {
    onClose();
    navigate('/importera/granska', {
      state: {
        importedDraft: draft,
        importMeta: {
          method: 'gemini' as const,
          sourceLabel: 'Töm kylen (AI)',
          message:
            'AI-förslag baserat på era råvaror — granska mängder och steg innan du sparar.',
          estimatedFields: ['prep_minutes', 'cook_minutes'],
        },
      },
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Töm kylen"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-0 sm:items-center sm:p-4 print:hidden"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[90vh] w-full max-w-lg flex-col rounded-t-[28px] bg-[var(--bg)] p-5 shadow-2xl sm:rounded-[28px]"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-1.5 text-[12px] font-bold tracking-[0.06em] text-[var(--acc-text)] uppercase">
              <Refrigerator size={14} />
              Töm kylen
            </div>
            <h2 className="font-serif-editorial mt-0.5 text-[24px] leading-tight font-medium text-[var(--ink)]">
              Vad har ni hemma?
            </h2>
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

        <form onSubmit={addIngredientsFromInput} className="mt-3 flex gap-2">
          <input
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder="T.ex. kyckling, grädde, purjolök..."
            className="h-11 min-w-0 flex-1 rounded-2xl border border-[var(--line2)] bg-[var(--surface)] px-3.5 text-[15px] text-[var(--ink)] outline-none placeholder:text-[var(--muted)] focus:border-[var(--acc)]"
          />
          <button
            type="submit"
            disabled={!inputText.trim()}
            className="inline-flex h-11 shrink-0 items-center gap-1 rounded-2xl bg-[var(--ink)] px-3.5 text-[14px] font-semibold text-[var(--bg)] disabled:opacity-40"
          >
            <Plus size={16} />
            Lägg till
          </button>
        </form>

        {fridgeItems.length > 0 && (
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {fridgeItems.map((item) => (
              <span
                key={item}
                className="inline-flex h-8 items-center gap-1 rounded-full bg-[var(--acc-soft)] px-3 text-[13px] font-bold text-[var(--acc-text)]"
              >
                {item}
                <button
                  type="button"
                  aria-label={`Ta bort ${item}`}
                  onClick={() => removeItem(item)}
                  className="ml-0.5 hover:opacity-70"
                >
                  <X size={13} />
                </button>
              </span>
            ))}
          </div>
        )}

        <div className="mt-4 flex-1 space-y-4 overflow-y-auto pr-0.5">
          {fridgeItems.length === 0 ? (
            <p className="rounded-2xl bg-[var(--surface)] px-4 py-6 text-center text-[14px] text-[var(--muted)] linne-shadow">
              Skriv in 2–4 råvaror ni vill använda upp (separera med komma). Vi
              matchar först mot era egna recept — och kan även föreslå 3 nya med
              AI.
            </p>
          ) : (
            <>
              <div>
                <h3 className="text-[13px] font-bold tracking-[0.04em] text-[var(--muted)] uppercase">
                  Era sparade recept ({localMatches.length})
                </h3>
                {localMatches.length === 0 ? (
                  <p className="mt-2 rounded-2xl bg-[var(--surface)] px-4 py-3 text-[14px] text-[var(--muted)]">
                    Inga sparade recept matchade de råvarorna ännu.
                  </p>
                ) : (
                  <div className="mt-2 space-y-2">
                    {localMatches.slice(0, 6).map((m) => (
                      <Link
                        key={m.recipe.id}
                        to={`/recept/${m.recipe.id}`}
                        onClick={onClose}
                        className="flex items-center justify-between gap-3 rounded-2xl bg-[var(--surface)] p-3 linne-shadow transition-colors hover:bg-[var(--surface2)]"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[15px] font-semibold text-[var(--ink)]">
                            {m.recipe.title}
                          </div>
                          <div className="mt-0.5 text-[12px] text-[var(--herb-text)] font-semibold">
                            Matchar: {m.matchedItems.join(', ')}
                          </div>
                          <div className="mt-0.5 truncate text-[12px] text-[var(--muted)]">
                            {m.missingItems.length === 0
                              ? 'Ni verkar ha allt hemma (exkl. basvaror)!'
                              : `Saknas: ${m.missingItems.slice(0, 4).join(', ')}${
                                  m.missingItems.length > 4 ? '…' : ''
                                }`}
                          </div>
                        </div>
                        <ArrowRight size={17} className="shrink-0 text-[var(--muted)]" />
                      </Link>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <button
                  type="button"
                  disabled={aiLoading}
                  onClick={() => void handleAskAi()}
                  className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[var(--acc)] text-[15px] font-semibold text-[var(--acc-ink)] disabled:opacity-60"
                >
                  <Sparkles size={17} />
                  {aiLoading
                    ? 'Skapar 3 receptförslag...'
                    : 'Föreslå 3 nya recept med AI'}
                </button>

                {aiError && (
                  <div
                    role="alert"
                    className="mt-2.5 rounded-2xl bg-[var(--warn-soft)] px-3.5 py-2.5 text-[13px] font-medium text-[var(--warn-text)]"
                  >
                    {aiError}
                  </div>
                )}

                {aiSuggestions.length > 0 && (
                  <div className="mt-3 space-y-2">
                    {aiSuggestions.map((draft, idx) => (
                      <div
                        key={`${draft.title}-${idx}`}
                        className="rounded-2xl bg-[var(--surface)] p-3.5 linne-shadow"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="text-[15px] font-bold text-[var(--ink)]">
                              {draft.title}
                            </div>
                            <div className="mt-0.5 text-[12px] text-[var(--muted)]">
                              {draft.category} · {draft.servings} port ·{' '}
                              {draft.ingredients.length} ingredienser ·{' '}
                              {draft.steps.length} steg
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => openDraftForReview(draft)}
                            className="inline-flex h-9 shrink-0 items-center rounded-full bg-[var(--herb-soft)] px-3.5 text-[13px] font-bold text-[var(--herb-text)]"
                          >
                            Granska & spara
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
