import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Clock, Search, Star, X } from 'lucide-react';
import { FAMILY_NAME, RECIPE_CATEGORIES, type RecipeCategory } from '@/config/family';
import { useAuth } from '@/hooks/useAuth';

interface SampleRecipe {
  id: string;
  title: string;
  category: RecipeCategory;
  minutes: number;
  rating: number;
  tried: boolean;
  lastCooked: string;
  image: string | null;
  initials: string;
}

// Exempelrecept för Steg 1 — ersätts med riktig Supabase-databas i Steg 2 & 4
const SAMPLE_RECIPES: readonly SampleRecipe[] = [
  {
    id: 'bowl',
    title: 'Rostad grönsaksskål med quinoa & tahinidressing',
    category: 'Huvudrätt',
    minutes: 45,
    rating: 4.3,
    tried: true,
    lastCooked: '9 dgr sedan',
    image: 'https://images.unsplash.com/photo-1512621776951-a57141f2eefd?w=400&q=70&auto=format&fit=crop',
    initials: 'RG',
  },
  {
    id: 'pasta',
    title: 'Pasta med kyckling och soltorkade tomater',
    category: 'Huvudrätt',
    minutes: 35,
    rating: 4.0,
    tried: true,
    lastCooked: '12 dgr sedan',
    image: 'https://images.unsplash.com/photo-1473093295043-cdd812d0e601?w=400&q=70&auto=format&fit=crop',
    initials: 'PK',
  },
  {
    id: 'skagen',
    title: 'Toast Skagen',
    category: 'Förrätt',
    minutes: 25,
    rating: 4.8,
    tried: false,
    lastCooked: 'Ej lagad än',
    image: null,
    initials: 'TS',
  },
  {
    id: 'kladdkaka',
    title: 'Kladdkaka med vispad grädde',
    category: 'Bakning',
    minutes: 28,
    rating: 5.0,
    tried: true,
    lastCooked: '2 mån sedan',
    image: 'https://images.unsplash.com/photo-1606313564200-e75d5e30476c?w=400&q=70&auto=format&fit=crop',
    initials: 'KK',
  },
];

export function RecipesPage() {
  const { member } = useAuth();
  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<'Alla' | RecipeCategory>('Alla');
  const [previewNotice, setPreviewNotice] = useState<string | null>(null);

  const filtered = SAMPLE_RECIPES.filter((recipe) => {
    const matchesCategory =
      selectedCategory === 'Alla' || recipe.category === selectedCategory;
    const matchesQuery = recipe.title.toLowerCase().includes(query.trim().toLowerCase());
    return matchesCategory && matchesQuery;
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
            placeholder="Sök recept, ingrediens..."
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

      <div className="no-scrollbar mt-3.5 flex gap-2 overflow-x-auto px-5 pb-1">
        {(['Alla', ...RECIPE_CATEGORIES] as const).map((cat) => {
          const active = selectedCategory === cat;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`h-10 shrink-0 rounded-full border px-4 text-[15px] font-semibold whitespace-nowrap transition-colors ${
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

      <div className="mt-3 flex items-center justify-between px-5 text-[14px] text-[var(--muted)]">
        <span>
          {filtered.length} {filtered.length === 1 ? 'exempelrecept' : 'exempelrecept'} (Steg 1)
        </span>
      </div>

      {previewNotice && (
        <div className="mx-5 mt-3 flex items-center justify-between gap-3 rounded-2xl bg-[var(--acc-soft)] px-4 py-3 text-[14px] font-medium text-[var(--acc-text)]">
          <span>{previewNotice}</span>
          <button
            type="button"
            onClick={() => setPreviewNotice(null)}
            aria-label="Stäng meddelande"
            className="shrink-0 p-1"
          >
            <X size={16} />
          </button>
        </div>
      )}

      {filtered.length > 0 ? (
        <div className="mt-2.5 flex flex-col gap-2.5 px-5">
          {filtered.map((recipe) => (
            <button
              key={recipe.id}
              type="button"
              onClick={() =>
                setPreviewNotice(
                  `"${recipe.title}" — receptdetaljer, portionsskalning och svenska/US-mått byggs i Steg 2.`
                )
              }
              className="linne-shadow flex gap-3.5 rounded-[20px] bg-[var(--surface)] p-2.5 text-left transition-colors hover:bg-[var(--surface2)]/40"
            >
              <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-[14px] bg-[var(--surface2)]">
                {recipe.image ? (
                  <img
                    src={recipe.image}
                    alt={recipe.title}
                    className="h-full w-full object-cover"
                    loading="lazy"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center">
                    <span className="font-serif-editorial flex h-[60px] w-[60px] items-center justify-center rounded-full border-[1.5px] border-[var(--line2)] text-[22px] italic text-[var(--muted)]">
                      {recipe.initials}
                    </span>
                  </div>
                )}
              </div>

              <div className="flex min-w-0 flex-1 flex-col justify-center gap-1 pr-1">
                <h2 className="font-serif-editorial text-[20px] leading-[1.18] font-medium text-[var(--ink)]">
                  {recipe.title}
                </h2>
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[14px] text-[var(--muted)]">
                  <span>{recipe.category}</span>
                  <span className="inline-flex items-center gap-1 whitespace-nowrap">
                    <Clock size={14} />
                    {recipe.minutes} min
                  </span>
                  <span className="inline-flex items-center gap-1 font-bold text-[var(--ink)] whitespace-nowrap">
                    <Star size={14} className="fill-[var(--acc)] text-[var(--acc)]" />
                    {recipe.rating.toFixed(1)}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-[13px] text-[var(--muted)]">
                  {recipe.tried && (
                    <span className="inline-flex h-[22px] items-center gap-1 rounded-full bg-[var(--herb-soft)] px-2 text-[12px] font-bold text-[var(--herb-text)]">
                      <Check size={11} strokeWidth={3} />
                      Provat
                    </span>
                  )}
                  <span>{recipe.lastCooked}</span>
                </div>
              </div>
            </button>
          ))}
        </div>
      ) : (
        <div className="mx-5 mt-6 rounded-[22px] border-[1.5px] border-dashed border-[var(--line2)] px-5 py-8 text-center">
          <div className="font-serif-editorial text-[22px] text-[var(--ink)]">
            Inga recept matchade sökningen
          </div>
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
        </div>
      )}
    </div>
  );
}
