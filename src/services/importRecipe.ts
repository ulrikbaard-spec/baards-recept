import { processRecipeImage } from '@/lib/image';
import {
  mapCategoryToSwedish,
  parseIngredientLine,
  parseJsonLdRecipe,
  parseRawRecipeText,
} from '@/lib/recipeParser';
import { normalizeTags } from '@/lib/recipeTools';
import { parseQuantityInput } from '@/lib/scaling';
import { extractVideoThumbnail } from '@/lib/videoThumbnail';
import { isSupabaseConfigured, supabase } from '@/services/supabase';
import type { RecipeDraft } from '@/types/recipe';

export type ImportSourceType = 'url' | 'photo' | 'pdf' | 'text' | 'video';

export interface ImportOptions {
  translateToSwedish?: boolean;
  householdId?: string | null;
}

export interface ImportResultMeta {
  method: 'json-ld' | 'gemini' | 'local-text' | 'manual-fallback';
  sourceLabel: string;
  message: string;
  estimatedFields: string[];
  aiFallbackReason?: string;
  rawText?: string;
}

export interface ImportResult {
  draft: RecipeDraft;
  meta: ImportResultMeta;
}

interface EdgeRecipeIngredient {
  group_name?: string | null;
  quantity?: number | string | null;
  quantity_max?: number | string | null;
  unit?: string | null;
  item?: string;
  note?: string | null;
}

function coerceIngredientQuantity(val: unknown): number | null {
  if (typeof val === 'number') {
    return Number.isFinite(val) && val > 0 ? val : null;
  }
  if (typeof val === 'string') {
    return parseQuantityInput(val).quantity;
  }
  return null;
}

interface EdgeRecipeStep {
  step_number?: number;
  instruction?: string;
  duration_minutes?: number | null;
}

interface EdgeImportResponse {
  usedAi: boolean;
  method: 'json-ld' | 'gemini';
  recipe?: {
    title?: string;
    category?: string;
    tags?: string[];
    servings?: number;
    prep_minutes?: number | null;
    cook_minutes?: number | null;
    source_name?: string | null;
    source_url?: string | null;
    image_url?: string | null;
    notes?: string | null;
    rawIngredients?: string[];
    ingredients?: EdgeRecipeIngredient[];
    steps?: EdgeRecipeStep[];
    estimated_fields?: string[];
  };
  suggestions?: NonNullable<EdgeImportResponse['recipe']>[];
  error?: string;
}

function mapEdgeResponseToDraft(payload: EdgeImportResponse): RecipeDraft {
  const r = payload.recipe ?? {};
  const title = (r.title ?? '').trim() || 'Importerat recept';

  const ingredients: RecipeDraft['ingredients'] = Array.isArray(r.ingredients)
    ? r.ingredients
        .filter((ing) => Boolean(ing.item?.trim()))
        .map((ing, idx) => ({
          group_name: ing.group_name ?? null,
          quantity: coerceIngredientQuantity(ing.quantity),
          quantity_max: coerceIngredientQuantity(ing.quantity_max),
          unit: ing.unit ?? null,
          item: (ing.item ?? '').trim(),
          note: ing.note ?? null,
          sort_order: idx,
        }))
    : Array.isArray(r.rawIngredients)
      ? r.rawIngredients
          .map((line, idx) => ({ ...parseIngredientLine(line), sort_order: idx }))
          .filter((ing) => Boolean(ing.item))
      : [];

  const steps: RecipeDraft['steps'] = Array.isArray(r.steps)
    ? r.steps
        .filter((s) => Boolean(s.instruction?.trim()))
        .map((s, idx) => ({
          step_number: s.step_number ?? idx + 1,
          instruction: (s.instruction ?? '').trim(),
          duration_minutes:
            typeof s.duration_minutes === 'number' ? s.duration_minutes : null,
        }))
    : [];

  return {
    title,
    category: mapCategoryToSwedish(r.category, title),
    tags: Array.isArray(r.tags) ? normalizeTags(r.tags).slice(0, 6) : [],
    servings: Math.min(20, Math.max(1, Number(r.servings) || 4)),
    prep_minutes: typeof r.prep_minutes === 'number' ? r.prep_minutes : null,
    cook_minutes: typeof r.cook_minutes === 'number' ? r.cook_minutes : null,
    source_name: r.source_name ?? null,
    source_url: r.source_url ?? null,
    image_url: r.image_url ?? null,
    image_path: null,
    notes: r.notes ?? null,
    ingredients,
    steps,
  };
}

async function readFileAsBase64(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 8192;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

async function invokeEdgeImport(body: Record<string, unknown>): Promise<EdgeImportResponse> {
  if (!supabase) {
    throw new Error('Supabase är inte konfigurerad.');
  }
  const { data, error } = await supabase.functions.invoke<EdgeImportResponse>(
    'import-recipe',
    { body }
  );
  if (error) {
    let detailedMessage: string | undefined;
    const ctx = (error as { context?: unknown }).context;
    if (ctx instanceof Response) {
      try {
        const parsed = (await ctx.clone().json()) as { error?: string };
        if (parsed?.error) detailedMessage = parsed.error;
      } catch {
        // Ignorera om svaret inte är JSON
      }
    }
    throw new Error(
      detailedMessage || error.message || 'Servern kunde inte läsa in receptet.'
    );
  }
  if (!data || data.error || !data.recipe) {
    throw new Error(data?.error || 'Kunde inte tolka något recept.');
  }
  return data;
}

export async function importFromUrl(
  rawUrl: string,
  options?: ImportOptions
): Promise<ImportResult> {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new Error('Klistra in en webbadress till ett recept först.');
  }

  const normalizedUrl = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;

  const translateToSwedish = Boolean(options?.translateToSwedish);

  if (isSupabaseConfigured && supabase) {
    const res = await invokeEdgeImport({
      sourceType: 'url',
      url: normalizedUrl,
      translateToSwedish,
      householdId: options?.householdId ?? undefined,
    });
    const draft = mapEdgeResponseToDraft(res);
    return {
      draft,
      meta: {
        method: res.method,
        sourceLabel: normalizedUrl,
        message:
          res.method === 'json-ld'
            ? 'Hämtat direkt via strukturerad receptdata (JSON-LD) utan AI-kostnad.'
            : translateToSwedish
              ? 'Inläst och översatt till svenska med AI (svenska mått) — granska innan du sparar.'
              : 'Inläst med AI från webbsidan — granska mängder och steg innan du sparar.',
        estimatedFields: res.recipe?.estimated_fields ?? [],
      },
    };
  }

  if (!import.meta.env.DEV) {
    throw new Error(
      'Länk-import kräver att Supabase Edge Function är kopplad. Använd "Klistra in text" så länge.'
    );
  }

  const proxyRes = await fetch('/api/fetch-recipe-url', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url: normalizedUrl }),
  });

  const proxyJson = (await proxyRes.json()) as {
    html?: string;
    finalUrl?: string;
    error?: string;
  };

  if (!proxyRes.ok || !proxyJson.html) {
    throw new Error(proxyJson.error || 'Kunde inte hämta webbsidan.');
  }

  const parsed = parseJsonLdRecipe(
    proxyJson.html,
    proxyJson.finalUrl || normalizedUrl
  );

  if (!parsed) {
    throw new Error(
      'Den här sidan saknade strukturerad receptdata (JSON-LD). Kopiera recepttexten och använd "Klistra in text" istället, eller koppla Supabase + Gemini.'
    );
  }

  return {
    draft: parsed,
    meta: {
      method: 'json-ld',
      sourceLabel: proxyJson.finalUrl || normalizedUrl,
      message:
        'Hämtat direkt via strukturerad receptdata (JSON-LD) utan AI-kostnad.',
      estimatedFields: [],
    },
  };
}

export async function importFromText(
  rawText: string,
  options?: {
    forceAi?: boolean;
    translateToSwedish?: boolean;
    householdId?: string | null;
  }
): Promise<ImportResult> {
  const trimmed = rawText.trim();
  if (trimmed.length < 15) {
    throw new Error('Klistra in lite mer recepttext (titel, ingredienser och steg).');
  }

  const translateToSwedish = Boolean(options?.translateToSwedish);
  let aiFallbackReason: string | undefined;

  if (isSupabaseConfigured && supabase) {
    try {
      const res = await invokeEdgeImport({
        sourceType: 'text',
        text: trimmed,
        translateToSwedish,
        householdId: options?.householdId ?? undefined,
      });
      const draft = mapEdgeResponseToDraft(res);
      return {
        draft,
        meta: {
          method: 'gemini',
          sourceLabel: 'Inklistrad text',
          message: translateToSwedish
            ? 'Tolkat och översatt till svenska med AI (svenska mått) — kontrollera innan du sparar.'
            : 'Tolkat med AI från din text — kontrollera uppgifterna innan du sparar.',
          estimatedFields: res.recipe?.estimated_fields ?? [],
        },
      };
    } catch (err) {
      if (options?.forceAi) {
        throw err instanceof Error
          ? err
          : new Error('AI-tolkningen misslyckades. Försök igen om en stund.');
      }
      aiFallbackReason =
        err instanceof Error && err.message.trim()
          ? err.message.trim().slice(0, 180)
          : 'AI-tjänsten svarade inte just nu.';
    }
  } else if (options?.forceAi) {
    throw new Error('AI-tolkning kräver att Supabase är kopplat.');
  }

  const draft = parseRawRecipeText(trimmed);
  return {
    draft,
    meta: {
      method: 'local-text',
      sourceLabel: 'Inklistrad text',
      message: aiFallbackReason
        ? 'AI svarade inte just nu, så texten tolkades lokalt. Dubbelkolla mängder och mått — eller tryck "Försök igen med AI".'
        : 'Tolkat lokalt från din text — kontrollera kategori, mängder och steg innan du sparar.',
      estimatedFields: ['category'],
      aiFallbackReason,
      rawText: trimmed,
    },
  };
}

export async function importFromPhoto(
  file: File,
  options?: ImportOptions
): Promise<ImportResult> {
  const processed = await processRecipeImage(file, { maxEdge: 2048, quality: 0.82 });
  const translateToSwedish = Boolean(options?.translateToSwedish);

  if (isSupabaseConfigured && supabase) {
    try {
      const base64Data = processed.dataUrl.split(',')[1] ?? '';
      const res = await invokeEdgeImport({
        sourceType: 'photo',
        base64Data,
        mimeType: 'image/jpeg',
        fileName: file.name,
        translateToSwedish,
        householdId: options?.householdId ?? undefined,
      });
      const draft = mapEdgeResponseToDraft(res);
      draft.image_url = processed.dataUrl;
      draft.imageFile = processed.blob;
      return {
        draft,
        meta: {
          method: 'gemini',
          sourceLabel: file.name,
          message: translateToSwedish
            ? 'Avläst och översatt till svenska från fotot (EXIF-data borttagen) — granska innan du sparar.'
            : 'Avläst med AI från fotot (EXIF-data borttagen) — granska allt innan du sparar.',
          estimatedFields: res.recipe?.estimated_fields ?? [],
        },
      };
    } catch (err) {
      return {
        draft: {
          title: '',
          category: 'Huvudrätt',
          tags: [],
          servings: 4,
          prep_minutes: null,
          cook_minutes: null,
          source_name: 'Foto',
          source_url: null,
          image_url: processed.dataUrl,
          image_path: null,
          imageFile: processed.blob,
          notes: null,
          ingredients: [],
          steps: [],
        },
        meta: {
          method: 'manual-fallback',
          sourceLabel: file.name,
          message: `${err instanceof Error ? err.message : 'Kunde inte nå AI-funktionen.'} Bilden är optimerad och bifogad nedan så du kan fylla i receptet för hand.`,
          estimatedFields: [],
        },
      };
    }
  }

  return {
    draft: {
      title: '',
      category: 'Huvudrätt',
      tags: [],
      servings: 4,
      prep_minutes: null,
      cook_minutes: null,
      source_name: 'Foto',
      source_url: null,
      image_url: processed.dataUrl,
      image_path: null,
      imageFile: processed.blob,
      notes: null,
      ingredients: [],
      steps: [],
    },
    meta: {
      method: 'manual-fallback',
      sourceLabel: file.name,
      message:
        'Fotot är optimerat och EXIF-rensat. Automatisk AI-avläsning av foton aktiveras när Supabase + GEMINI_API_KEY är kopplat — fyll i texten nedan så behåller du bilden.',
      estimatedFields: [],
    },
  };
}

export async function importFromPdf(
  file: File,
  options?: ImportOptions
): Promise<ImportResult> {
  if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
    throw new Error('Välj en PDF-fil.');
  }

  const baseName = file.name.replace(/\.pdf$/i, '');
  const translateToSwedish = Boolean(options?.translateToSwedish);

  if (isSupabaseConfigured && supabase) {
    try {
      const base64Data = await readFileAsBase64(file);
      const res = await invokeEdgeImport({
        sourceType: 'pdf',
        base64Data,
        mimeType: 'application/pdf',
        fileName: file.name,
        translateToSwedish,
        householdId: options?.householdId ?? undefined,
      });
      const draft = mapEdgeResponseToDraft(res);
      return {
        draft,
        meta: {
          method: 'gemini',
          sourceLabel: file.name,
          message: translateToSwedish
            ? 'Avläst och översatt till svenska från PDF — granska mängder och steg innan du sparar.'
            : 'Avläst med AI från PDF — granska mängder och steg innan du sparar.',
          estimatedFields: res.recipe?.estimated_fields ?? [],
        },
      };
    } catch (err) {
      return {
        draft: {
          title: baseName,
          category: 'Huvudrätt',
          tags: [],
          servings: 4,
          prep_minutes: null,
          cook_minutes: null,
          source_name: baseName,
          source_url: null,
          image_url: null,
          image_path: null,
          notes: null,
          ingredients: [],
          steps: [],
        },
        meta: {
          method: 'manual-fallback',
          sourceLabel: file.name,
          message: `${err instanceof Error ? err.message : 'Kunde inte nå AI-funktionen.'} Fyll i receptet nedan eller kopiera texten från PDF:en till "Klistra in text".`,
          estimatedFields: [],
        },
      };
    }
  }

  return {
    draft: {
      title: baseName,
      category: 'Huvudrätt',
      tags: [],
      servings: 4,
      prep_minutes: null,
      cook_minutes: null,
      source_name: baseName,
      source_url: null,
      image_url: null,
      image_path: null,
      notes: null,
      ingredients: [],
      steps: [],
    },
    meta: {
      method: 'manual-fallback',
      sourceLabel: file.name,
      message:
        'Automatisk PDF-avläsning med AI aktiveras när Supabase + GEMINI_API_KEY är kopplat. Tips: kopiera texten från PDF:en och välj "Klistra in text", eller fyll i nedan.',
      estimatedFields: [],
    },
  };
}

const MAX_VIDEO_BYTES = 18 * 1024 * 1024;

export async function importFromVideo(
  file: File,
  options?: ImportOptions
): Promise<ImportResult> {
  if (
    !file.type.startsWith('video/') &&
    !/\.(mp4|mov|m4v|webm)$/i.test(file.name)
  ) {
    throw new Error('Välj en videofil (t.ex. MP4 eller MOV).');
  }
  if (file.size > MAX_VIDEO_BYTES) {
    const sizeMb = (file.size / (1024 * 1024)).toFixed(1).replace('.', ',');
    throw new Error(
      `Videon är ${sizeMb} MB (max 18 MB). Klipp ner den eller välj en kortare skärminspelning/Reel.`
    );
  }
  if (!isSupabaseConfigured || !supabase) {
    throw new Error(
      'Video/Reel-import kräver att Supabase + GEMINI_API_KEY är kopplat.'
    );
  }

  const translateToSwedish = Boolean(options?.translateToSwedish);
  const [thumbnail, base64Data] = await Promise.all([
    extractVideoThumbnail(file),
    readFileAsBase64(file),
  ]);

  const res = await invokeEdgeImport({
    sourceType: 'video',
    base64Data,
    mimeType: file.type || 'video/mp4',
    fileName: file.name,
    translateToSwedish,
    householdId: options?.householdId ?? undefined,
  });

  const draft = mapEdgeResponseToDraft(res);
  if (thumbnail) {
    draft.image_url = thumbnail.dataUrl;
    draft.imageFile = thumbnail.blob;
  }

  return {
    draft,
    meta: {
      method: 'gemini',
      sourceLabel: file.name,
      message: translateToSwedish
        ? 'Avläst från videon och översatt till svenska med AI — kontrollera mängder och tider innan du sparar.'
        : 'Avläst med AI från videon — kontrollera mängder och tider innan du sparar.',
      estimatedFields: res.recipe?.estimated_fields ?? [],
    },
  };
}

export async function suggestFridgeRecipesWithAi(
  fridgeItems: string[],
  householdId?: string | null
): Promise<RecipeDraft[]> {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error(
      'AI-förslag kräver att Supabase + GEMINI_API_KEY är kopplat.'
    );
  }
  const cleaned = fridgeItems.map((item) => item.trim()).filter(Boolean);
  if (cleaned.length === 0) {
    throw new Error('Lägg till minst en råvara först.');
  }

  const { data, error } = await supabase.functions.invoke<EdgeImportResponse>(
    'import-recipe',
    {
      body: {
        sourceType: 'fridge',
        fridgeItems: cleaned,
        householdId: householdId ?? undefined,
      },
    }
  );

  if (error) {
    let detailedMessage: string | undefined;
    const ctx = (error as { context?: unknown }).context;
    if (ctx instanceof Response) {
      try {
        const parsed = (await ctx.clone().json()) as { error?: string };
        if (parsed?.error) detailedMessage = parsed.error;
      } catch {
        // Ignorera om svaret inte är JSON
      }
    }
    throw new Error(
      detailedMessage || error.message || 'Kunde inte hämta AI-förslag just nu.'
    );
  }

  if (!data || data.error || !Array.isArray(data.suggestions)) {
    throw new Error(data?.error || 'Inga receptförslag kom tillbaka.');
  }

  return data.suggestions.map((recipe) =>
    mapEdgeResponseToDraft({
      usedAi: true,
      method: 'gemini',
      recipe,
    })
  );
}
