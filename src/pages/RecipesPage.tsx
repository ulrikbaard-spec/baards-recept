import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Clock, Plus, Search, X } from 'lucide-react';
import { FAMILY_NAME, RECIPE_CATEGORIES, type RecipeCategory } from '@/config/family';
import { useAuth } from '@/hooks/useAuth';
import { useRecipes } from '@/hooks/useRecipes';

function getInitials(title: string): string {
  const words = title.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'BR';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

export function RecipesPage() {
  const { member } = useAuth();
  const { recipes, loading, error } = useRecipes();
  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<'Alla' | RecipeCategory>('Alla');

  const trimmedQuery = query.trim().toLowerCase();

  const filtered = recipes.filter((recipe) => {
    const matchesCategory =
      selectedCategory === 'Alla' || recipe.category === selectedCategory;

    if (!matchesCategory) return false;
    if (!trimmedQuery) return true;

    const inTitle = recipe.title.toLowerCase().includes(trimmedQuery);
    const inTags = recipe.tags.some((t) => t.toLowerCase().includes(trimmedQuery));
    const inIngredients = recipe.ingredients.some((i) =>
      i.item.toLowerCase().includes(trimmedQuery)
    );
    return inTitle || inTags || inIngredients;
  });

  return (
    <div className="pt-10">
      <header className="flex items-end justify-between px-5">
        <div>
          <p className="text-[14px] font-semibold text-[var(--muted)]">{FAMILY_NAME}</p>
          <h1 className="font-serif-editorial text-[36px] leading-[1.08] font-medium tracking-[-0.015em] text-[var(--ink)]">
            Recept
          </h1>
        </div>

        <Link
          to="/mer"
          aria-label="Konto och inställningar"
          className="flex h-11 w-11 items-center justify-center rounded-full border border-[var(--line)] text-[15px] font-bold text-[#2A211B] transition-opacity hover:opacity-85"
          style={{ backgroundColor: member?.avatarBg ?? 'var(--surface2)' }}
        >
          {member?.initial ?? 'B'}
        </Link>
      </header>

      <div className="mt-4 px-5">
        <div className="flex h-[50px] items-center gap-2.5 rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-3.5 linne-shadow">
          <Search size={18} className="shrink-0 text-[var(--muted)]" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Sök recept, ingrediens eller tagg..."
            className="min-w-0 flex-1 bg-transparent text-[16px] text-[var(--ink)] outline-none placeholder:text-[var(--muted)]"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Rensa sökning"
              className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--muted)] hover:bg-[var(--surface2)]"
            >
              <X size={16} />
            </button>
          )}
        </div>
      </div>

      <div className="mt-3.5 flex flex-wrap gap-2 px-5">
        {(['Alla', ...RECIPE_CATEGORIES] as const).map((cat) => {
          const active = selectedCategory === cat;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`h-9 rounded-full border px-3.5 text-[14px] font-semibold whitespace-nowrap transition-colors ${
                active
                  ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--bg)]'
                  : 'border-[var(--line2)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--surface2)]'
              }`}
            >
              {cat}
            </button>
          );
        })}
      </div>

      <div className="mt-3.5 flex items-center justify-between px-5">
        <span className="text-[14px] text-[var(--muted)]">
          {loading ? 'Hämtar recept...' : `${filtered.length} recept`}
        </span>

        <Link
          to="/recept/nytt"
          className="inline-flex h-9 items-center gap-1 rounded-full bg-[var(--acc-soft)] px-3.5 text-[13px] font-bold text-[var(--acc-text)] transition-opacity hover:opacity-90"
        >
          <Plus size={15} strokeWidth={2.4} />
          Nytt recept
        </Link>
      </div>

      {error && (
        <div
          role="alert"
          className="mx-5 mt-3 rounded-2xl bg-[var(--warn-soft)] px-4 py-3 text-[14px] font-medium text-[var(--warn-text)]"
        >
          {error}
        </div>
      )}

      {!loading && filtered.length > 0 ? (
        <div className="mt-2.5 flex flex-col gap-2.5 px-5">
          {filtered.map((recipe) => {
            const totalMinutes =
              (recipe.prep_minutes ?? 0) + (recipe.cook_minutes ?? 0) || null;
            const initials = getInitials(recipe.title);

            return (
              <Link
                key={recipe.id}
                to={`/recept/${recipe.id}`}
                className="linne-shadow flex gap-3.5 rounded-[20px] bg-[var(--surface)] p-2.5 text-left transition-colors hover:bg-[var(--surface2)]/40"
              >
                <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-[14px] bg-[var(--surface2)]">
                  {recipe.image_url ? (
                    <img
                      src={recipe.image_url}
                      alt={recipe.title}
                      className="h-full w-full object-cover"
                      loading="lazy"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center">
                      <span className="font-serif-editorial flex h-[60px] w-[60px] items-center justify-center rounded-full border-[1.5px] border-[var(--line2)] text-[22px] italic text-[var(--muted)]">
                        {initials}
                      </span>
                    </div>
                  )}
                </div>

                <div className="flex min-w-0 flex-1 flex-col justify-center gap-1.5 pr-1">
                  <h2 className="font-serif-editorial text-[20px] leading-[1.18] font-medium text-[var(--ink)]">
                    {recipe.title}
                  </h2>

                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[14px] text-[var(--muted)]">
                    <span>{recipe.category}</span>
                    {totalMinutes !== null && (
                      <span className="inline-flex items-center gap-1 whitespace-nowrap">
                        <Clock size={14} />
                        {totalMinutes} min
                      </span>
                    )}
                    <span>{recipe.ingredients.length} ingredienser</span>
                  </div>

                  {recipe.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {recipe.tags.slice(0, 3).map((tag) => (
                        <span
                          key={tag}
                          className="rounded-full bg-[var(--surface2)] px-2 py-0.5 text-[11px] font-semibold text-[var(--muted)]"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </Link>
            );
          })}
        </div>
      ) : !loading ? (
        <div className="mx-5 mt-6 rounded-[22px] border-[1.5px] border-dashed border-[var(--line2)] px-5 py-8 text-center">
          <div className="font-serif-editorial text-[22px] text-[var(--ink)]">
            {recipes.length === 0
              ? 'Inga recept inlagda än'
              : 'Inga recept matchade sökningen'}
          </div>
          {recipes.length === 0 ? (
            <Link
              to="/recept/nytt"
              className="mt-3 inline-flex h-11 items-center rounded-full bg-[var(--acc)] px-5 text-[15px] font-semibold text-[var(--acc-ink)]"
            >
              Lägg till första receptet
            </Link>
          ) : (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setSelectedCategory('Alla');
              }}
              className="mt-3 h-11 rounded-full border border-[var(--line2)] bg-[var(--surface)] px-5 text-[15px] font-semibold text-[var(--ink)]"
            >
              Visa alla recept
            </button>
          )}
        </div>
      ) : null}
    </div>
  );
}
