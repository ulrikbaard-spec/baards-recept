import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  CheckCircle2,
  ClipboardPaste,
  Globe,
  ImagePlus,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { PasteImageTarget } from '@/components/PasteImageTarget';
import { UnitPicker } from '@/components/UnitPicker';
import { RECIPE_CATEGORIES, type RecipeCategory } from '@/config/family';
import { useHouseholds } from '@/hooks/useHouseholds';
import { useRecipes } from '@/hooks/useRecipes';
import {
  ClipboardImageError,
  extractImageFromClipboardData,
  readImageFromClipboard,
} from '@/lib/clipboardImage';
import { processRecipeImage } from '@/lib/image';
import { findPossibleDuplicate } from '@/lib/recipeParser';
import { moveArrayItem, normalizeTags } from '@/lib/recipeTools';
import { formatEditableQuantity, parseQuantityInput } from '@/lib/scaling';
import { importFromText, type ImportResultMeta } from '@/services/importRecipe';
import type { RecipeDraft } from '@/types/recipe';

interface IngredientFormRow {
  key: string;
  qtyText: string;
  unit: string;
  item: string;
  note: string;
  groupName: string;
}

interface StepFormRow {
  key: string;
  instruction: string;
  durationText: string;
}

function makeRowKey(): string {
  return Math.random().toString(36).slice(2, 10);
}

function emptyIngredientRow(): IngredientFormRow {
  return {
    key: makeRowKey(),
    qtyText: '',
    unit: '',
    item: '',
    note: '',
    groupName: '',
  };
}

function emptyStepRow(): StepFormRow {
  return {
    key: makeRowKey(),
    instruction: '',
    durationText: '',
  };
}

export function RecipeEditPage() {
  const { id } = useParams<{ id: string }>();
  const isEditing = Boolean(id);
  const navigate = useNavigate();
  const location = useLocation();
  const { activeHouseholdId } = useHouseholds();
  const { recipes, getRecipeById, addRecipe, editRecipe } = useRecipes();

  const routeState = (location.state ?? null) as {
    importedDraft?: RecipeDraft;
    importMeta?: ImportResultMeta;
  } | null;

  const importedDraft = routeState?.importedDraft;
  const [activeImportMeta, setActiveImportMeta] = useState<ImportResultMeta | undefined>(
    routeState?.importMeta
  );
  const [retryingAi, setRetryingAi] = useState(false);
  const [retryAiError, setRetryAiError] = useState<string | null>(null);
  const isReview = Boolean(importedDraft && activeImportMeta);

  const existing = isEditing ? getRecipeById(id) : undefined;

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<RecipeCategory>('Huvudrätt');
  const [servingsText, setServingsText] = useState('4');
  const [displayServingsText, setDisplayServingsText] = useState('');
  const [prepText, setPrepText] = useState('');
  const [cookText, setCookText] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState('');
  const [sourceName, setSourceName] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [notes, setNotes] = useState('');
  const [isGlobal, setIsGlobal] = useState(true);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [imagePath, setImagePath] = useState<string | null>(null);
  const [imageFile, setImageFile] = useState<Blob | null>(null);
  const [imageInfo, setImageInfo] = useState<string | null>(null);
  const [pastingImage, setPastingImage] = useState(false);
  const [showPasteFallback, setShowPasteFallback] = useState(false);
  const [ingredients, setIngredients] = useState<IngredientFormRow[]>([
    emptyIngredientRow(),
    emptyIngredientRow(),
  ]);
  const [steps, setSteps] = useState<StepFormRow[]>([emptyStepRow()]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [hydratedId, setHydratedId] = useState<string | null>(null);
  const [dismissedDupId, setDismissedDupId] = useState<string | null>(null);

  const possibleDuplicate = useMemo(() => {
    if (isEditing || !isReview) return undefined;
    const match = findPossibleDuplicate(title, recipes);
    if (!match || match.id === dismissedDupId) return undefined;
    return match;
  }, [dismissedDupId, isEditing, isReview, recipes, title]);

  const applyDraftToForm = useCallback((draft: RecipeDraft) => {
    setTitle(draft.title);
    setCategory(draft.category);
    setServingsText(String(draft.servings || 4));
    setDisplayServingsText(
      typeof draft.display_servings === 'number' && draft.display_servings !== 4
        ? String(draft.display_servings)
        : ''
    );
    setPrepText(draft.prep_minutes !== null ? String(draft.prep_minutes) : '');
    setCookText(draft.cook_minutes !== null ? String(draft.cook_minutes) : '');
    setTags(normalizeTags(draft.tags));
    setSourceName(draft.source_name ?? '');
    setSourceUrl(draft.source_url ?? '');
    setNotes(draft.notes ?? '');
    setIsGlobal(draft.is_global !== false);
    setImageUrl(draft.image_url);
    setImagePath(draft.image_path ?? null);
    setImageFile(draft.imageFile ?? null);
    setIngredients(
      draft.ingredients.length > 0
        ? draft.ingredients.map((ing) => ({
            key: makeRowKey(),
            qtyText: formatEditableQuantity(ing.quantity, ing.quantity_max),
            unit: ing.unit ?? '',
            item: ing.item,
            note: ing.note ?? '',
            groupName: ing.group_name ?? '',
          }))
        : [emptyIngredientRow()]
    );
    setSteps(
      draft.steps.length > 0
        ? draft.steps.map((step) => ({
            key: makeRowKey(),
            instruction: step.instruction,
            durationText:
              step.duration_minutes !== null ? String(step.duration_minutes) : '',
          }))
        : [emptyStepRow()]
    );
  }, []);

  const handleRetryAiImport = async () => {
    const rawText = activeImportMeta?.rawText;
    if (!rawText) return;
    setRetryingAi(true);
    setRetryAiError(null);
    setError(null);
    try {
      const res = await importFromText(rawText, {
        forceAi: true,
        householdId: activeHouseholdId,
      });
      applyDraftToForm(res.draft);
      setActiveImportMeta(res.meta);
    } catch (err) {
      setRetryAiError(
        err instanceof Error
          ? err.message
          : 'AI svarade inte just nu. Försök igen om en liten stund.'
      );
    } finally {
      setRetryingAi(false);
    }
  };

  useEffect(() => {
    if (isEditing || !importedDraft || hydratedId === 'imported-draft') return;
    setHydratedId('imported-draft');
    applyDraftToForm(importedDraft);
  }, [applyDraftToForm, hydratedId, importedDraft, isEditing]);

  useEffect(() => {
    if (!existing || hydratedId === existing.id) return;
    setHydratedId(existing.id);
    setTitle(existing.title);
    setCategory(existing.category);
    setServingsText(String(existing.servings));
    setDisplayServingsText(
      typeof existing.display_servings === 'number' &&
        existing.display_servings !== 4
        ? String(existing.display_servings)
        : ''
    );
    setPrepText(existing.prep_minutes !== null ? String(existing.prep_minutes) : '');
    setCookText(existing.cook_minutes !== null ? String(existing.cook_minutes) : '');
    setTags(normalizeTags(existing.tags));
    setSourceName(existing.source_name ?? '');
    setSourceUrl(existing.source_url ?? '');
    setNotes(existing.notes ?? '');
    setIsGlobal(existing.is_global !== false);
    setImageUrl(existing.image_url);
    setImagePath(existing.image_path ?? null);
    setImageFile(null);
    setIngredients(
      existing.ingredients.length > 0
        ? existing.ingredients.map((ing) => ({
            key: ing.id || makeRowKey(),
            qtyText: formatEditableQuantity(ing.quantity, ing.quantity_max),
            unit: ing.unit ?? '',
            item: ing.item,
            note: ing.note ?? '',
            groupName: ing.group_name ?? '',
          }))
        : [emptyIngredientRow()]
    );
    setSteps(
      existing.steps.length > 0
        ? existing.steps.map((step) => ({
            key: step.id || makeRowKey(),
            instruction: step.instruction,
            durationText:
              step.duration_minutes !== null ? String(step.duration_minutes) : '',
          }))
        : [emptyStepRow()]
    );
  }, [existing, hydratedId]);

  const applyImageFile = useCallback(async (file: File) => {
    setError(null);
    try {
      const processed = await processRecipeImage(file, {
        maxEdge: 1600,
        quality: 0.8,
      });
      setImageUrl(processed.dataUrl);
      setImageFile(processed.blob);
      setImagePath(null);
      setShowPasteFallback(false);
      const kb = Math.max(1, Math.round(processed.sizeBytes / 1024));
      setImageInfo(
        `Bild optimerad (${processed.width}×${processed.height} px · ${kb} KB · EXIF-data borttagen)`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Kunde inte läsa bilden.');
    }
  }, []);

  const handleImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await applyImageFile(file);
  };

  const handlePasteImageButton = async () => {
    setError(null);
    setPastingImage(true);
    try {
      const file = await readImageFromClipboard();
      await applyImageFile(file);
    } catch (err) {
      if (
        err instanceof ClipboardImageError &&
        (err.code === 'permission' || err.code === 'unsupported')
      ) {
        setShowPasteFallback(true);
      }
      setError(
        err instanceof Error ? err.message : 'Kunde inte läsa bild från urklipp.'
      );
    } finally {
      setPastingImage(false);
    }
  };

  useEffect(() => {
    const onWindowPaste = (e: ClipboardEvent) => {
      const file = extractImageFromClipboardData(e.clipboardData);
      if (!file) return;
      e.preventDefault();
      void applyImageFile(file);
    };
    window.addEventListener('paste', onWindowPaste);
    return () => window.removeEventListener('paste', onWindowPaste);
  }, [applyImageFile]);

  const handleAddTag = () => {
    const clean = tagInput.trim();
    if (!clean) return;
    setTags((prev) => normalizeTags([...prev, clean]));
    setTagInput('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!title.trim()) {
      setError('Skriv in en titel på receptet.');
      return;
    }

    const cleanedIngredients = ingredients
      .filter((row) => row.item.trim().length > 0)
      .map((row, idx) => {
        const parsedQty = parseQuantityInput(row.qtyText);
        return {
          group_name: row.groupName.trim() || null,
          quantity: parsedQty.quantity,
          quantity_max: parsedQty.quantity_max,
          unit: row.unit.trim() || null,
          item: row.item.trim(),
          note: row.note.trim() || null,
          sort_order: idx,
        };
      });

    const cleanedSteps = steps
      .filter((row) => row.instruction.trim().length > 0)
      .map((row, idx) => {
        const parsedDur = Number(row.durationText.trim());
        return {
          step_number: idx + 1,
          instruction: row.instruction.trim(),
          duration_minutes:
            row.durationText.trim() && Number.isFinite(parsedDur) && parsedDur >= 0
              ? Math.round(parsedDur)
              : null,
        };
      });

    if (cleanedIngredients.length === 0) {
      setError('Lägg till minst en ingrediens.');
      return;
    }

    if (cleanedSteps.length === 0) {
      setError('Lägg till minst ett tillagningssteg.');
      return;
    }

    const servingsNum = Math.min(20, Math.max(1, Number(servingsText) || 4));
    const parsedDisplayServings = displayServingsText.trim()
      ? Math.min(20, Math.max(1, Math.round(Number(displayServingsText) || 4)))
      : null;
    const displayServingsNum =
      parsedDisplayServings === 4 ? null : parsedDisplayServings;
    const prepNum = prepText.trim() ? Math.max(0, Number(prepText) || 0) : null;
    const cookNum = cookText.trim() ? Math.max(0, Number(cookText) || 0) : null;

    setSaving(true);
    try {
      const draft = {
        title: title.trim(),
        category,
        tags: normalizeTags(tags),
        servings: servingsNum,
        display_servings: displayServingsNum,
        prep_minutes: prepNum,
        cook_minutes: cookNum,
        source_name: sourceName.trim() || null,
        source_url: sourceUrl.trim() || null,
        image_url: imageUrl,
        image_path: imagePath,
        imageFile,
        notes: notes.trim() || null,
        is_global: isGlobal,
        ingredients: cleanedIngredients,
        steps: cleanedSteps,
      };

      const saved =
        isEditing && id ? await editRecipe(id, draft) : await addRecipe(draft);

      navigate(`/recept/${saved.id}`, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Kunde inte spara receptet.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="px-5 pt-2 pb-8">
      <div className="sticky top-0 z-10 -mx-5 flex items-center justify-between gap-3 border-b border-[var(--line)]/70 bg-[var(--bg)]/95 px-5 py-3 backdrop-blur-sm">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={() => navigate(-1)}
            aria-label="Tillbaka"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[var(--line2)] bg-[var(--surface)] text-[var(--ink)]"
          >
            <ArrowLeft size={19} />
          </button>
          <h1 className="font-serif-editorial truncate text-[24px] leading-tight font-medium text-[var(--ink)] sm:text-[28px]">
            {isEditing
              ? 'Redigera recept'
              : isReview
                ? 'Granska importerat recept'
                : 'Nytt recept'}
          </h1>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex h-10 shrink-0 items-center justify-center rounded-full bg-[var(--acc)] px-5 text-[15px] font-semibold text-[var(--acc-ink)] transition-opacity hover:opacity-95 disabled:opacity-60"
        >
          {saving ? 'Sparar...' : 'Spara'}
        </button>
      </div>

      {activeImportMeta &&
        (activeImportMeta.method === 'local-text' &&
        activeImportMeta.aiFallbackReason ? (
          <div
            role="alert"
            className="mt-4 rounded-2xl bg-[var(--warn-soft)] px-4 py-3 text-[14px] leading-relaxed text-[var(--warn-text)]"
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle size={18} className="mt-0.5 shrink-0" />
              <div className="flex-1">
                <div className="font-semibold">{activeImportMeta.message}</div>
                <p className="mt-1 text-[12px] opacity-85">
                  Orsak: {activeImportMeta.aiFallbackReason}
                </p>
                {retryAiError && (
                  <p className="mt-1.5 text-[12px] font-semibold">
                    Nytt försök misslyckades: {retryAiError}
                  </p>
                )}
                {activeImportMeta.rawText && (
                  <button
                    type="button"
                    disabled={retryingAi}
                    onClick={() => void handleRetryAiImport()}
                    className="mt-2.5 inline-flex h-9 items-center gap-1.5 rounded-full bg-[var(--ink)] px-3.5 text-[13px] font-semibold text-[var(--bg)] disabled:opacity-60"
                  >
                    <Sparkles size={14} />
                    {retryingAi ? 'Tolkar med AI...' : 'Försök igen med AI'}
                  </button>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="mt-4 flex items-start gap-2.5 rounded-2xl bg-[var(--surface)] px-4 py-3 text-[14px] leading-relaxed text-[var(--ink)] linne-shadow">
            {activeImportMeta.method === 'gemini' ? (
              <Sparkles size={17} className="mt-0.5 shrink-0 text-[var(--acc)]" />
            ) : (
              <CheckCircle2 size={17} className="mt-0.5 shrink-0 text-[var(--herb)]" />
            )}
            <span>{activeImportMeta.message}</span>
          </div>
        ))}

      {possibleDuplicate && (
        <div className="mt-3 flex items-start gap-3 rounded-2xl bg-[var(--warn-soft)] px-4 py-3 text-[14px] text-[var(--warn-text)]">
          <AlertTriangle size={18} className="mt-0.5 shrink-0" />
          <div className="flex-1">
            <div>
              <strong>Liknande recept finns redan:</strong> ”{possibleDuplicate.title}”
            </div>
            <div className="mt-1.5 flex gap-4 font-bold">
              <Link
                to={`/recept/${possibleDuplicate.id}`}
                className="underline underline-offset-4"
              >
                Öppna befintligt
              </Link>
              <button
                type="button"
                onClick={() => setDismissedDupId(possibleDuplicate.id)}
              >
                Behåll ändå
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="mt-5 space-y-5">
        <div>
          <div className="relative h-44 overflow-hidden rounded-[20px] border border-[var(--line)] bg-[var(--surface2)]">
            {imageUrl ? (
              <img
                src={imageUrl}
                alt="Förhandsvisning"
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full flex-col items-center justify-center gap-1.5 text-[var(--muted)]">
                <ImagePlus size={28} strokeWidth={1.6} />
                <span className="text-[14px]">Ingen bild vald</span>
              </div>
            )}

            <div className="absolute right-2.5 bottom-2.5 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                disabled={pastingImage}
                onClick={() => void handlePasteImageButton()}
                className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[rgba(255,253,249,0.94)] px-3.5 text-[14px] font-semibold text-[#2A211B] shadow-sm disabled:opacity-60"
              >
                <ClipboardPaste size={15} />
                <span>{pastingImage ? 'Klistrar...' : 'Klistra in'}</span>
              </button>

              <label className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full bg-[rgba(255,253,249,0.94)] px-3.5 text-[14px] font-semibold text-[#2A211B] shadow-sm">
                <ImagePlus size={15} />
                <span>{imageUrl ? 'Byt foto' : 'Välj foto'}</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => void handleImagePick(e)}
                  className="hidden"
                />
              </label>

              {imageUrl && (
                <button
                  type="button"
                  onClick={() => {
                    setImageUrl(null);
                    setImagePath(null);
                    setImageFile(null);
                    setImageInfo(null);
                  }}
                  aria-label="Ta bort bild"
                  className="flex h-10 w-10 items-center justify-center rounded-full bg-[rgba(255,253,249,0.94)] text-[#2A211B] shadow-sm"
                >
                  <Trash2 size={15} />
                </button>
              )}
            </div>
          </div>

          {showPasteFallback && (
            <div className="mt-2.5">
              <PasteImageTarget
                onImagePasted={(file) => void applyImageFile(file)}
                onNoImage={() =>
                  setError('Det fanns ingen bild i det du klistrade in. Kopiera en bild och prova igen.')
                }
              />
            </div>
          )}

          {imageInfo && (
            <p className="mt-1.5 text-[12px] font-medium text-[var(--herb-text)]">
              {imageInfo}
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <label htmlFor="recipe-title" className="block text-[14px] font-bold text-[var(--ink)]">
            Titel
          </label>
          <input
            id="recipe-title"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="T.ex. Mammas köttbullar"
            className="font-serif-editorial h-[52px] w-full rounded-2xl border border-[var(--line2)] bg-[var(--surface)] px-3.5 text-[21px] text-[var(--ink)] outline-none placeholder:text-[var(--muted)]"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="recipe-category" className="block text-[14px] font-bold text-[var(--ink)]">
            Kategori
          </label>
          <select
            id="recipe-category"
            value={category}
            onChange={(e) => setCategory(e.target.value as RecipeCategory)}
            className="h-[50px] w-full rounded-2xl border border-[var(--line2)] bg-[var(--surface)] px-3.5 text-[16px] text-[var(--ink)] outline-none"
          >
            {RECIPE_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div className="space-y-1.5">
            <label htmlFor="recipe-servings" className="block text-[13px] font-bold text-[var(--ink)]">
              Portioner (original)
            </label>
            <input
              id="recipe-servings"
              type="number"
              min={1}
              max={20}
              value={servingsText}
              onChange={(e) => setServingsText(e.target.value)}
              className="h-12 w-full rounded-2xl border border-[var(--line2)] bg-[var(--surface)] px-3 text-[16px] text-[var(--ink)] outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="recipe-display-servings"
              className="block text-[13px] font-bold text-[var(--ink)]"
            >
              Visa som (standard 4)
            </label>
            <input
              id="recipe-display-servings"
              type="number"
              min={1}
              max={20}
              placeholder="4"
              value={displayServingsText}
              onChange={(e) => setDisplayServingsText(e.target.value)}
              className="h-12 w-full rounded-2xl border border-[var(--line2)] bg-[var(--surface)] px-3 text-[16px] text-[var(--ink)] outline-none placeholder:text-[var(--muted)]"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="recipe-prep" className="block text-[13px] font-bold text-[var(--ink)]">
              Förberedelse (min)
            </label>
            <input
              id="recipe-prep"
              type="number"
              min={0}
              placeholder="15"
              value={prepText}
              onChange={(e) => setPrepText(e.target.value)}
              className="h-12 w-full rounded-2xl border border-[var(--line2)] bg-[var(--surface)] px-3 text-[16px] text-[var(--ink)] outline-none placeholder:text-[var(--muted)]"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="recipe-cook" className="block text-[13px] font-bold text-[var(--ink)]">
              Tillagning (min)
            </label>
            <input
              id="recipe-cook"
              type="number"
              min={0}
              placeholder="25"
              value={cookText}
              onChange={(e) => setCookText(e.target.value)}
              className="h-12 w-full rounded-2xl border border-[var(--line2)] bg-[var(--surface)] px-3 text-[16px] text-[var(--ink)] outline-none placeholder:text-[var(--muted)]"
            />
          </div>
        </div>

        <section>
          <div className="mb-1.5 flex items-baseline justify-between">
            <h2 className="font-serif-editorial text-[24px] font-medium text-[var(--ink)]">
              Ingredienser
            </h2>
            <span className="text-[12px] text-[var(--muted)]">
              T.ex. ”2–3” eller ”1,5”
            </span>
          </div>

          <div className="divide-y divide-[var(--line)]">
            {ingredients.map((row, idx) => (
              <div key={row.key} className="space-y-1.5 py-2.5">
                <div className="grid grid-cols-[72px_108px_1fr] gap-1.5 sm:grid-cols-[76px_112px_1fr_auto]">
                  <input
                    type="text"
                    aria-label={`Mängd rad ${idx + 1}`}
                    placeholder="Mängd"
                    value={row.qtyText}
                    onChange={(e) =>
                      setIngredients((prev) =>
                        prev.map((r) =>
                          r.key === row.key ? { ...r, qtyText: e.target.value } : r
                        )
                      )
                    }
                    className="h-11 min-w-0 rounded-xl border border-[var(--line2)] bg-[var(--surface)] px-2.5 text-[15px] font-bold text-[var(--ink)] outline-none placeholder:font-normal placeholder:text-[var(--muted)]"
                  />
                  <UnitPicker
                    ariaLabel={`Enhet rad ${idx + 1}`}
                    value={row.unit}
                    onChange={(nextUnit) =>
                      setIngredients((prev) =>
                        prev.map((r) =>
                          r.key === row.key ? { ...r, unit: nextUnit } : r
                        )
                      )
                    }
                  />
                  <input
                    type="text"
                    aria-label={`Ingrediens rad ${idx + 1}`}
                    placeholder="Ingrediens"
                    value={row.item}
                    onChange={(e) =>
                      setIngredients((prev) =>
                        prev.map((r) =>
                          r.key === row.key ? { ...r, item: e.target.value } : r
                        )
                      )
                    }
                    className="h-11 min-w-0 rounded-xl border border-[var(--line2)] bg-[var(--surface)] px-2.5 text-[15px] text-[var(--ink)] outline-none placeholder:text-[var(--muted)]"
                  />
                  <div className="hidden items-center sm:flex">
                    <button
                      type="button"
                      disabled={idx === 0}
                      aria-label={`Flytta ingrediens ${idx + 1} upp`}
                      onClick={() =>
                        setIngredients((prev) => moveArrayItem(prev, idx, idx - 1))
                      }
                      className="flex h-9 w-7 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-[var(--surface2)] hover:text-[var(--ink)] disabled:opacity-30"
                    >
                      <ArrowUp size={15} />
                    </button>
                    <button
                      type="button"
                      disabled={idx === ingredients.length - 1}
                      aria-label={`Flytta ingrediens ${idx + 1} ner`}
                      onClick={() =>
                        setIngredients((prev) => moveArrayItem(prev, idx, idx + 1))
                      }
                      className="flex h-9 w-7 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-[var(--surface2)] hover:text-[var(--ink)] disabled:opacity-30"
                    >
                      <ArrowDown size={15} />
                    </button>
                    <button
                      type="button"
                      aria-label="Ta bort ingrediens"
                      onClick={() =>
                        setIngredients((prev) =>
                          prev.length > 1
                            ? prev.filter((r) => r.key !== row.key)
                            : [emptyIngredientRow()]
                        )
                      }
                      className="flex h-9 w-7 items-center justify-center rounded-lg text-[var(--muted)] hover:text-[var(--danger)]"
                    >
                      <X size={16} />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-[1fr_1fr_auto] items-center gap-1.5 sm:grid-cols-2 sm:pr-10">
                  <input
                    type="text"
                    placeholder="Notering (t.ex. finhackad)"
                    value={row.note}
                    onChange={(e) =>
                      setIngredients((prev) =>
                        prev.map((r) =>
                          r.key === row.key ? { ...r, note: e.target.value } : r
                        )
                      )
                    }
                    className="h-9 min-w-0 rounded-xl border border-dashed border-[var(--line2)] bg-transparent px-2.5 text-[13px] text-[var(--muted)] outline-none placeholder:text-[var(--muted)]/80"
                  />
                  <input
                    type="text"
                    placeholder="Grupp (t.ex. Sås)"
                    value={row.groupName}
                    onChange={(e) =>
                      setIngredients((prev) =>
                        prev.map((r) =>
                          r.key === row.key ? { ...r, groupName: e.target.value } : r
                        )
                      )
                    }
                    className="h-9 min-w-0 rounded-xl border border-dashed border-[var(--line2)] bg-transparent px-2.5 text-[13px] text-[var(--muted)] outline-none placeholder:text-[var(--muted)]/80"
                  />
                  <div className="flex items-center sm:hidden">
                    <button
                      type="button"
                      disabled={idx === 0}
                      aria-label={`Flytta ingrediens ${idx + 1} upp`}
                      onClick={() =>
                        setIngredients((prev) => moveArrayItem(prev, idx, idx - 1))
                      }
                      className="flex h-8 w-7 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-[var(--surface2)] hover:text-[var(--ink)] disabled:opacity-30"
                    >
                      <ArrowUp size={14} />
                    </button>
                    <button
                      type="button"
                      disabled={idx === ingredients.length - 1}
                      aria-label={`Flytta ingrediens ${idx + 1} ner`}
                      onClick={() =>
                        setIngredients((prev) => moveArrayItem(prev, idx, idx + 1))
                      }
                      className="flex h-8 w-7 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-[var(--surface2)] hover:text-[var(--ink)] disabled:opacity-30"
                    >
                      <ArrowDown size={14} />
                    </button>
                    <button
                      type="button"
                      aria-label="Ta bort ingrediens"
                      onClick={() =>
                        setIngredients((prev) =>
                          prev.length > 1
                            ? prev.filter((r) => r.key !== row.key)
                            : [emptyIngredientRow()]
                        )
                      }
                      className="flex h-8 w-7 items-center justify-center rounded-lg text-[var(--muted)] hover:text-[var(--danger)]"
                    >
                      <X size={15} />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setIngredients((prev) => [...prev, emptyIngredientRow()])}
            className="mt-2 inline-flex h-10 items-center gap-1.5 rounded-full border border-[var(--line2)] px-4 text-[14px] font-semibold text-[var(--ink)] hover:bg-[var(--surface2)]"
          >
            <Plus size={15} />
            Lägg till ingrediens
          </button>
        </section>

        <section>
          <h2 className="font-serif-editorial mb-2 text-[24px] font-medium text-[var(--ink)]">
            Gör så här
          </h2>

          <div className="space-y-2.5">
            {steps.map((step, idx) => (
              <div
                key={step.key}
                className="grid grid-cols-[32px_1fr_36px] items-start gap-2"
              >
                <div className="font-serif-editorial mt-2 flex h-8 w-8 items-center justify-center rounded-full border-[1.5px] border-[var(--acc)] text-[16px] text-[var(--acc)]">
                  {idx + 1}
                </div>
                <div className="space-y-1.5">
                  <textarea
                    rows={3}
                    placeholder={`Beskriv steg ${idx + 1}...`}
                    value={step.instruction}
                    onChange={(e) =>
                      setSteps((prev) =>
                        prev.map((s) =>
                          s.key === step.key ? { ...s, instruction: e.target.value } : s
                        )
                      )
                    }
                    className="w-full rounded-2xl border border-[var(--line2)] bg-[var(--surface)] px-3 py-2.5 text-[15px] leading-relaxed text-[var(--ink)] outline-none placeholder:text-[var(--muted)]"
                  />
                  <input
                    type="number"
                    min={0}
                    placeholder="Stegtid i min (valfritt)"
                    value={step.durationText}
                    onChange={(e) =>
                      setSteps((prev) =>
                        prev.map((s) =>
                          s.key === step.key
                            ? { ...s, durationText: e.target.value }
                            : s
                        )
                      )
                    }
                    className="h-9 w-48 rounded-xl border border-dashed border-[var(--line2)] bg-transparent px-2.5 text-[13px] text-[var(--muted)] outline-none placeholder:text-[var(--muted)]/80"
                  />
                </div>
                <div className="flex flex-col items-center gap-0.5 pt-1">
                  <button
                    type="button"
                    disabled={idx === 0}
                    aria-label={`Flytta steg ${idx + 1} upp`}
                    onClick={() => setSteps((prev) => moveArrayItem(prev, idx, idx - 1))}
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-[var(--surface2)] hover:text-[var(--ink)] disabled:opacity-30"
                  >
                    <ArrowUp size={15} />
                  </button>
                  <button
                    type="button"
                    disabled={idx === steps.length - 1}
                    aria-label={`Flytta steg ${idx + 1} ner`}
                    onClick={() => setSteps((prev) => moveArrayItem(prev, idx, idx + 1))}
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-[var(--surface2)] hover:text-[var(--ink)] disabled:opacity-30"
                  >
                    <ArrowDown size={15} />
                  </button>
                  <button
                    type="button"
                    aria-label="Ta bort steg"
                    onClick={() =>
                      setSteps((prev) =>
                        prev.length > 1
                          ? prev.filter((s) => s.key !== step.key)
                          : [emptyStepRow()]
                      )
                    }
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--muted)] hover:text-[var(--danger)]"
                  >
                    <X size={16} />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setSteps((prev) => [...prev, emptyStepRow()])}
            className="mt-3 inline-flex h-10 items-center gap-1.5 rounded-full border border-[var(--line2)] px-4 text-[14px] font-semibold text-[var(--ink)] hover:bg-[var(--surface2)]"
          >
            <Plus size={15} />
            Lägg till steg
          </button>
        </section>

        <section className="space-y-2">
          <div className="text-[14px] font-bold text-[var(--ink)]">Taggar</div>
          <div className="flex flex-wrap gap-1.5">
            {tags.map((tag) => (
              <span
                key={tag}
                className="inline-flex h-8 items-center gap-1 rounded-full bg-[var(--surface2)] pr-1.5 pl-3 text-[13px] font-semibold text-[var(--ink)]"
              >
                {tag}
                <button
                  type="button"
                  onClick={() => setTags((prev) => prev.filter((t) => t !== tag))}
                  aria-label={`Ta bort taggen ${tag}`}
                  className="flex h-6 w-6 items-center justify-center rounded-full text-[var(--muted)] hover:text-[var(--ink)]"
                >
                  <X size={13} />
                </button>
              </span>
            ))}
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddTag();
                }
              }}
              placeholder="Ny tagg, t.ex. Snabb eller Vegetarisk"
              className="h-11 min-w-0 flex-1 rounded-xl border border-[var(--line2)] bg-[var(--surface)] px-3 text-[15px] text-[var(--ink)] outline-none placeholder:text-[var(--muted)]"
            />
            <button
              type="button"
              onClick={handleAddTag}
              className="h-11 rounded-xl border border-[var(--line2)] bg-[var(--surface)] px-4 text-[14px] font-semibold text-[var(--ink)]"
            >
              Lägg till
            </button>
          </div>
        </section>

        <section className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label htmlFor="recipe-source-name" className="block text-[13px] font-bold text-[var(--ink)]">
                Källa (valfritt)
              </label>
              <input
                id="recipe-source-name"
                type="text"
                value={sourceName}
                onChange={(e) => setSourceName(e.target.value)}
                placeholder="T.ex. ICA eller Mormors kokbok"
                className="h-11 w-full rounded-xl border border-[var(--line2)] bg-[var(--surface)] px-3 text-[15px] text-[var(--ink)] outline-none placeholder:text-[var(--muted)]"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="recipe-source-url" className="block text-[13px] font-bold text-[var(--ink)]">
                Webbadress (valfritt)
              </label>
              <input
                id="recipe-source-url"
                type="url"
                value={sourceUrl}
                onChange={(e) => setSourceUrl(e.target.value)}
                placeholder="https://..."
                className="h-11 w-full rounded-xl border border-[var(--line2)] bg-[var(--surface)] px-3 text-[15px] text-[var(--ink)] outline-none placeholder:text-[var(--muted)]"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label htmlFor="recipe-notes" className="block text-[13px] font-bold text-[var(--ink)]">
              Anteckningar (valfritt)
            </label>
            <textarea
              id="recipe-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Tips eller små ändringar som brukar bli goda..."
              className="w-full rounded-2xl border border-[var(--line2)] bg-[var(--surface)] px-3 py-2.5 text-[15px] text-[var(--ink)] outline-none placeholder:text-[var(--muted)]"
            />
          </div>
        </section>

        <label className="linne-shadow flex cursor-pointer items-start gap-3 rounded-[20px] border border-[var(--line)] bg-[var(--surface)] p-4">
          <input
            type="checkbox"
            checked={isGlobal}
            onChange={(e) => setIsGlobal(e.target.checked)}
            className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--acc)]"
          />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-[15px] font-bold text-[var(--ink)]">
              <Globe size={16} className="text-[var(--herb-text)]" />
              <span>Dela receptet globalt (anonymt)</span>
            </div>
            <p className="mt-0.5 text-[13px] leading-relaxed text-[var(--muted)]">
              Andra inloggade kan söka och spara receptet utan att se ditt namn
              eller din kokbok.
            </p>
          </div>
        </label>

        {error && (
          <div
            role="alert"
            className="rounded-2xl bg-[var(--warn-soft)] px-4 py-3 text-[14px] font-medium text-[var(--warn-text)]"
          >
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={saving}
          className="flex h-[54px] w-full items-center justify-center rounded-full bg-[var(--acc)] text-[17px] font-semibold text-[var(--acc-ink)] transition-opacity hover:opacity-95 disabled:opacity-60"
        >
          {saving
            ? 'Sparar...'
            : isEditing
              ? 'Spara ändringar'
              : isReview
                ? 'Spara i receptsamlingen'
                : 'Spara recept'}
        </button>
      </div>
    </form>
  );
}
