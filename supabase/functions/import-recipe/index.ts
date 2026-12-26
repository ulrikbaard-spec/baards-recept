// Supabase Edge Function: import-recipe
// Körs enbart på servern (Deno). GEMINI_API_KEY läses endast via Deno.env.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const LOCKED_CATEGORIES = [
  'Förrätt',
  'Huvudrätt',
  'Efterrätt',
  'Snacks',
  'Frukost',
  'Bakning',
  'Godis',
  'Dryck',
  'Tillbehör',
] as const;

type SourceType = 'url' | 'photo' | 'pdf' | 'text' | 'video' | 'fridge';

interface ImportBody {
  sourceType: SourceType;
  householdId?: string;
  url?: string;
  text?: string;
  base64Data?: string;
  mimeType?: string;
  fileName?: string;
  translateToSwedish?: boolean;
  fridgeItems?: string[];
}

interface AuthorizedHousehold {
  id: string;
  name: string;
  aiMonthlyLimit: number;
}

async function resolveAuthorizedHousehold(
  adminClient: ReturnType<typeof createClient>,
  userId: string,
  requestedHouseholdId?: string
): Promise<{ household?: AuthorizedHousehold; status?: number; error?: string }> {
  const { data: profile } = await adminClient
    .from('profiles')
    .select('is_super_admin, active_household_id')
    .eq('user_id', userId)
    .maybeSingle();

  const isSuperAdmin = Boolean(profile?.is_super_admin);
  let householdId =
    (requestedHouseholdId ?? '').trim() ||
    (profile?.active_household_id as string | null | undefined) ||
    '';

  if (!householdId) {
    const { data: firstMem } = await adminClient
      .from('household_members')
      .select('household_id')
      .eq('user_id', userId)
      .order('joined_at', { ascending: true })
      .limit(1)
      .maybeSingle();
    householdId = (firstMem?.household_id as string | undefined) ?? '';
  }

  if (!householdId) {
    return {
      status: 403,
      error: 'Du tillhör ingen kokbok ännu. Skapa eller gå med i en kokbok först.',
    };
  }

  if (!isSuperAdmin) {
    const { data: mem } = await adminClient
      .from('household_members')
      .select('household_id')
      .eq('household_id', householdId)
      .eq('user_id', userId)
      .maybeSingle();
    if (!mem) {
      return {
        status: 403,
        error: 'Du har inte åtkomst till den här kokboken.',
      };
    }
  }

  const { data: hh } = await adminClient
    .from('households')
    .select('id, name, settings')
    .eq('id', householdId)
    .maybeSingle();

  if (!hh) {
    return { status: 404, error: 'Kokboken hittades inte.' };
  }

  const settings =
    hh.settings && typeof hh.settings === 'object'
      ? (hh.settings as Record<string, unknown>)
      : {};
  const rawLimit = settings.ai_monthly_limit;
  const aiMonthlyLimit =
    typeof rawLimit === 'number' && Number.isFinite(rawLimit) && rawLimit > 0
      ? Math.round(rawLimit)
      : 50;

  return {
    household: {
      id: hh.id as string,
      name: (hh.name as string) || 'Kokbok',
      aiMonthlyLimit,
    },
  };
}

async function assertAiQuotaAvailable(
  adminClient: ReturnType<typeof createClient>,
  household: AuthorizedHousehold
): Promise<{ ok: true } | { ok: false; error: string }> {
  const now = new Date();
  const monthStart = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)
  ).toISOString();

  const { count } = await adminClient
    .from('ai_usage')
    .select('id', { count: 'exact', head: true })
    .eq('household_id', household.id)
    .eq('used_ai', true)
    .gte('created_at', monthStart);

  const used = count ?? 0;
  if (used >= household.aiMonthlyLimit) {
    return {
      ok: false,
      error: `Månadens AI-gräns (${used}/${household.aiMonthlyLimit}) är nådd för ${household.name}. Kontakta admin för att höja gränsen.`,
    };
  }
  return { ok: true };
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function isBlockedHostname(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host === '[::1]' ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true;
  }

  if (/^127\./.test(host) || /^10\./.test(host) || /^192\.168\./.test(host) || /^169\.254\./.test(host)) {
    return true;
  }

  const match172 = host.match(/^172\.(\d{1,3})\./);
  if (match172) {
    const secondOctet = Number(match172[1]);
    if (secondOctet >= 16 && secondOctet <= 31) return true;
  }

  return false;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&aring;/g, 'å')
    .replace(/&auml;/g, 'ä')
    .replace(/&ouml;/g, 'ö')
    .replace(/&Aring;/g, 'Å')
    .replace(/&Auml;/g, 'Ä')
    .replace(/&Ouml;/g, 'Ö');
}

function stripHtmlTags(input: string): string {
  return decodeHtmlEntities(input.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
}

function extractMetaImageUrl(html: string): string | null {
  const patterns = [
    /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i,
    /<meta[^>]+name=["']twitter:image["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+name=["']twitter:image["']/i,
  ];
  for (const re of patterns) {
    const match = html.match(re);
    if (match?.[1]) {
      const candidate = decodeHtmlEntities(match[1].trim());
      if (/^https?:\/\//i.test(candidate)) return candidate;
    }
  }
  return null;
}

function parseIsoDurationMinutes(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
    return Math.round(value);
  }
  if (typeof value !== 'string') return null;
  const iso = value.trim().match(/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?/i);
  if (iso && (iso[1] || iso[2] || iso[3])) {
    const days = Number(iso[1] ?? 0);
    const hours = Number(iso[2] ?? 0);
    const mins = Number(iso[3] ?? 0);
    const total = days * 1440 + hours * 60 + mins;
    return total > 0 ? total : null;
  }
  const numMatch = value.match(/(\d+)/);
  return numMatch ? Number(numMatch[1]) : null;
}

function mapCategory(raw: unknown): (typeof LOCKED_CATEGORIES)[number] {
  const text = String(raw ?? '').toLowerCase();
  if (/förrätt|starter|appetizer/.test(text)) return 'Förrätt';
  if (/godis|julgodis|kola|knäck|fudge|tryffel|pralin|karamell|candy|toffee/.test(text)) return 'Godis';
  if (/efterrätt|dessert/.test(text)) return 'Efterrätt';
  if (/frukost|breakfast|brunch/.test(text)) return 'Frukost';
  if (/bak|kaka|tårta|bulle|bröd|cake|pastry/.test(text)) return 'Bakning';
  if (/dryck|drink|smoothie|juice/.test(text)) return 'Dryck';
  if (/snack|tilltugg|mellanmål/.test(text)) return 'Snacks';
  if (/tillbehör|sås|sallad|side|dressing/.test(text)) return 'Tillbehör';
  return 'Huvudrätt';
}

function findRecipeNode(node: unknown): Record<string, unknown> | null {
  if (!node || typeof node !== 'object') return null;
  if (Array.isArray(node)) {
    for (const item of node) {
      const hit = findRecipeNode(item);
      if (hit) return hit;
    }
    return null;
  }
  const obj = node as Record<string, unknown>;
  const rawType = obj['@type'] ?? obj.type;
  const types = Array.isArray(rawType) ? rawType : [rawType];
  if (types.some((t) => typeof t === 'string' && /(^|:)Recipe$/i.test(t.trim()))) {
    return obj;
  }
  if (obj['@graph']) {
    const hit = findRecipeNode(obj['@graph']);
    if (hit) return hit;
  }
  return null;
}

function extractImageUrl(image: unknown): string | null {
  if (typeof image === 'string') return image;
  if (Array.isArray(image)) {
    for (const item of image) {
      const url = extractImageUrl(item);
      if (url) return url;
    }
    return null;
  }
  if (image && typeof image === 'object') {
    const url = (image as Record<string, unknown>).url;
    if (typeof url === 'string') return url;
  }
  return null;
}

function extractSteps(instructions: unknown): Array<{ step_number: number; instruction: string; duration_minutes: number | null }> {
  const out: string[] = [];
  const walk = (item: unknown) => {
    if (!item) return;
    if (typeof item === 'string') {
      const clean = stripHtmlTags(item);
      if (clean) out.push(clean);
      return;
    }
    if (Array.isArray(item)) {
      item.forEach(walk);
      return;
    }
    if (typeof item === 'object') {
      const obj = item as Record<string, unknown>;
      if (obj.itemListElement) {
        walk(obj.itemListElement);
        return;
      }
      const text = obj.text ?? obj.name;
      if (typeof text === 'string') {
        const clean = stripHtmlTags(text);
        if (clean) out.push(clean);
      }
    }
  };
  walk(instructions);
  return out.map((instruction, idx) => ({
    step_number: idx + 1,
    instruction,
    duration_minutes: null,
  }));
}

function formatSourceHost(url: string): string {
  const host = new URL(url).hostname.replace(/^www\./, '');
  if (host === 'ica.se') return 'ICA';
  if (host === 'arla.se') return 'Arla';
  if (host === 'koket.se') return 'Köket.se';
  if (host === 'coop.se') return 'Coop';
  return host;
}

function looksForeignRecipe(jsonLd: {
  title: string;
  rawIngredients: string[];
  steps: Array<{ instruction: string }>;
}): boolean {
  const sample = [
    jsonLd.title,
    ...jsonLd.rawIngredients.slice(0, 8),
    ...jsonLd.steps.slice(0, 3).map((s) => s.instruction),
  ]
    .join(' ')
    .toLowerCase();
  return /\b(cups?|tbsp|tsp|tablespoons?|teaspoons?|ounces?|oz|lbs?|pounds?|preheat|oven|skillet|simmer|chopped|minced|degrees|°f)\b/.test(
    sample
  );
}

function tryExtractJsonLd(html: string, url: string) {
  const scriptRegex = /<script[^>]+type=["']application\/(?:ld(?:\+|&#x2b;|&#43;))?json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match: RegExpExecArray | null;
  while ((match = scriptRegex.exec(html)) !== null) {
    try {
      const parsed = JSON.parse(match[1].trim());
      const recipe = findRecipeNode(parsed);
      if (!recipe) continue;

      const yieldMatch = String(recipe.recipeYield ?? '').match(/\d+/);
      const servings = yieldMatch ? Math.min(20, Math.max(1, Number(yieldMatch[0]))) : 4;
      const prep = parseIsoDurationMinutes(recipe.prepTime);
      const cook = parseIsoDurationMinutes(recipe.cookTime) ?? (prep === null ? parseIsoDurationMinutes(recipe.totalTime) : null);

      const rawKeywords = Array.isArray(recipe.keywords)
        ? recipe.keywords.map((k) => String(k).trim())
        : typeof recipe.keywords === 'string'
          ? recipe.keywords.split(',').map((k) => k.trim())
          : [];

      const rawIngredients = Array.isArray(recipe.recipeIngredient)
        ? recipe.recipeIngredient.map((line) => stripHtmlTags(String(line))).filter(Boolean)
        : [];

      const steps = extractSteps(recipe.recipeInstructions);
      if (!recipe.name || (rawIngredients.length === 0 && steps.length === 0)) {
        continue;
      }

      return {
        title: stripHtmlTags(String(recipe.name)),
        category: mapCategory(recipe.recipeCategory),
        tags: rawKeywords.filter(Boolean).slice(0, 5),
        servings,
        prep_minutes: prep,
        cook_minutes: cook,
        source_name: formatSourceHost(url),
        source_url: url,
        image_url: extractImageUrl(recipe.image),
        notes: null,
        rawIngredients,
        steps,
        estimated_fields: [],
      };
    } catch {
      // Hoppa över ogiltig JSON-LD
    }
  }
  return null;
}

const RETRYABLE_GEMINI_STATUSES = new Set([429, 500, 502, 503, 504]);

function cleanGeminiJson(raw: string): string {
  return raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
}

async function fetchGeminiWithRetry(
  endpoint: string,
  payload: unknown,
  maxAttempts = 3
): Promise<Response> {
  const backoffs = [800, 1800];
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(30000),
      });

      if (res.ok) {
        return res;
      }

      if (RETRYABLE_GEMINI_STATUSES.has(res.status) && attempt < maxAttempts) {
        await res.text().catch(() => '');
        const delayMs = backoffs[attempt - 1] ?? 1800;
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        continue;
      }

      return res;
    } catch (err) {
      lastError = err;
      if (attempt < maxAttempts) {
        const delayMs = backoffs[attempt - 1] ?? 1800;
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        continue;
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('Kunde inte nå Gemini efter flera försök.');
}

async function callGemini(params: {
  sourceType: SourceType;
  text?: string;
  base64Data?: string;
  mimeType?: string;
  translateToSwedish?: boolean;
  fridgeItems?: string[];
}) {
  const apiKey = Deno.env.get('GEMINI_API_KEY');
  if (!apiKey) {
    if (params.sourceType === 'url') {
      throw new Error(
        'Sidan saknade strukturerad receptdata (JSON-LD). Kopiera texten och använd "Klistra in text", eller lägg till GEMINI_API_KEY i Supabase Edge Secrets.'
      );
    }
    throw new Error('GEMINI_API_KEY saknas i Supabase Edge Secrets.');
  }
  const model = Deno.env.get('GEMINI_MODEL') || 'gemini-3.5-flash-lite';

  const translateRule = params.translateToSwedish
    ? '- VIKTIGT: Översätt hela receptet (titel, ingredienser, noter, steg, anteckningar) till naturlig, tydlig svensk kökssvenska OCH omvandla amerikanska/engelska mått till metriska svenska mått (cups -> dl, tbsp -> msk, tsp -> tsk, oz/lb -> g/kg, °F -> °C).'
    : '- Om receptet är på engelska, behåll språket eller översätt bara enheter tydligt.';

  const recipeSchema = `{
  "title": string,
  "category": "Förrätt" | "Huvudrätt" | "Efterrätt" | "Snacks" | "Frukost" | "Bakning" | "Godis" | "Dryck" | "Tillbehör",
  "tags": string[],
  "servings": number,
  "prep_minutes": number | null,
  "cook_minutes": number | null,
  "source_name": string | null,
  "notes": string | null,
  "ingredients": [
    {
      "group_name": string | null,
      "quantity": number | null,
      "quantity_max": number | null,
      "unit": string | null,
      "item": string,
      "note": string | null
    }
  ],
  "steps": [
    {
      "step_number": number,
      "instruction": string,
      "duration_minutes": number | null
    }
  ],
  "estimated_fields": string[]
}`;

  const systemPrompt =
    params.sourceType === 'fridge'
      ? `Du hjälper en familj att laga mat av det som finns i kylen ("Töm kylen").
Föreslå exakt 3 realistiska, goda och familjevänliga recept på SVENSKA med metriska mått (dl, msk, tsk, g, °C) som använder råvarorna i listan (komplettera gärna med vanliga basvaror och högst 1–3 enkla extra ingredienser).
Returnera ENBART giltig JSON med exakt denna struktur:
{
  "suggestions": [ ${recipeSchema} ]
}
Viktiga regler:
- "quantity" och "quantity_max" måste ALLTID vara JSON-tal (t.ex. 0.5, 2.5) eller null.
- Sätt "source_name": "Töm kylen (AI)" på varje förslag.`
      : params.sourceType === 'video'
        ? `Du hjälper en familj att spara recept från en video (t.ex. Instagram Reel eller skärminspelning).
Lyssna noga på ljudet/rösten OCH läs all text som visas i bildrutorna genom hela videon för att extrahera receptet.
Returnera ENBART giltig JSON med exakt denna struktur:
${recipeSchema}
Viktiga regler:
- "quantity" och "quantity_max" måste ALLTID vara JSON-tal (t.ex. 0.5 för ½ eller 1/2, 2.5 för 2,5) eller null — aldrig textsträngar.
- Ta med ALLA ingredienser och ALLA steg som nämns eller visas.
- Om en mängd bara kan gissas ungefärligt, nämn fältet i "estimated_fields".
- Sätt "source_name": "Video / Reel".
${translateRule}`
        : `Du hjälper en familj att spara recept på svenska.
Extrahera receptet och returnera ENBART giltig JSON med exakt denna struktur:
${recipeSchema}
Viktiga regler:
- "quantity" och "quantity_max" måste ALLTID vara JSON-tal (t.ex. 0.5 för ½ eller 1/2, 2.5 för 2,5) eller null — aldrig textsträngar.
- Om mängd/mått och råvara står på separata rader i underlaget (t.ex. "1 msk" på en rad och "olja" på nästa, eller "ca 10 dl" följt av "grönsaksbuljong"), slå ihop dem till EN ingrediens.
- Tolka ihopskrivna mått korrekt (t.ex. "2dl matlagningsgrädde" -> quantity: 2, unit: "dl", item: "matlagningsgrädde").
- Ta med ALLA ingredienser och ALLA steg i receptet. Ignorera meny- och webbtext som "Hem", "Recept", "Antal portioner", "Skriv ut" eller "Spara recept".
${translateRule}
- Hitta aldrig på ingredienser som inte finns i underlaget.`;

  const parts: Array<Record<string, unknown>> = [{ text: systemPrompt }];
  if (params.sourceType === 'fridge' && params.fridgeItems?.length) {
    parts.push({
      text: `Råvaror i kylen/skafferiet just nu:\n${params.fridgeItems.join(', ')}`,
    });
  } else if (params.text) {
    parts.push({ text: `Receptunderlag:\n${params.text.slice(0, 24000)}` });
  }
  if (params.base64Data && params.mimeType) {
    parts.push({
      inline_data: {
        mime_type: params.mimeType,
        data: params.base64Data,
      },
    });
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
  const res = await fetchGeminiWithRetry(endpoint, {
    contents: [{ role: 'user', parts }],
    generationConfig: {
      responseMimeType: 'application/json',
      temperature: params.sourceType === 'fridge' ? 0.5 : 0.2,
    },
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gemini svarade med fel (${res.status}): ${errText.slice(0, 200)}`);
  }

  const data = await res.json();
  const rawJson = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawJson) {
    throw new Error('Kunde inte tolka något recept från underlaget.');
  }

  const parsed = JSON.parse(cleanGeminiJson(rawJson));
  const usage = data?.usageMetadata ?? {};
  const promptTokens = Number(usage.promptTokenCount ?? 0);
  const outputTokens = Number(usage.candidatesTokenCount ?? 0);
  const costSek = Number((((promptTokens * 0.15 + outputTokens * 0.6) / 1_000_000) * 10.5).toFixed(4));

  return {
    parsed,
    model,
    promptTokens,
    outputTokens,
    costSek,
  };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

    const authHeader = req.headers.get('Authorization') ?? '';
    if (!authHeader) {
      return jsonResponse({ error: 'Inloggning krävs.' }, 401);
    }

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const {
      data: { user },
      error: authErr,
    } = await userClient.auth.getUser();

    if (authErr || !user?.email) {
      return jsonResponse({ error: 'Ogiltig session.' }, 401);
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey);
    const email = user.email.toLowerCase();

    const body = (await req.json()) as ImportBody;
    const sourceType = body.sourceType;
    const translateToSwedish = Boolean(body.translateToSwedish);

    const authHh = await resolveAuthorizedHousehold(
      adminClient,
      user.id,
      body.householdId
    );
    if (!authHh.household) {
      return jsonResponse(
        { error: authHh.error || 'Saknar åtkomst till kokbok.' },
        authHh.status ?? 403
      );
    }
    const household = authHh.household;

    if (sourceType === 'fridge') {
      const items = (body.fridgeItems ?? [])
        .map((s) => String(s ?? '').trim())
        .filter(Boolean)
        .slice(0, 15);
      if (items.length === 0) {
        return jsonResponse({ error: 'Ange minst en råvara.' }, 400);
      }

      const quota = await assertAiQuotaAvailable(adminClient, household);
      if (!quota.ok) {
        return jsonResponse({ error: quota.error }, 429);
      }

      const aiResult = await callGemini({ sourceType: 'fridge', fridgeItems: items });
      const suggestions = Array.isArray(aiResult.parsed?.suggestions)
        ? aiResult.parsed.suggestions
        : [];

      await adminClient.from('ai_usage').insert({
        household_id: household.id,
        user_id: user.id,
        user_email: email,
        source_type: 'text',
        used_ai: true,
        model: `${aiResult.model} (fridge)`,
        prompt_tokens: aiResult.promptTokens,
        output_tokens: aiResult.outputTokens,
        estimated_cost_sek: aiResult.costSek,
      });

      return jsonResponse({
        usedAi: true,
        method: 'gemini',
        suggestions,
      });
    }

    if (sourceType === 'url') {
      const rawUrl = (body.url ?? '').trim();
      const parsedUrl = new URL(rawUrl.startsWith('http') ? rawUrl : `https://${rawUrl}`);
      if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
        return jsonResponse({ error: 'Endast http- och https-länkar stöds.' }, 400);
      }
      if (isBlockedHostname(parsedUrl.hostname)) {
        return jsonResponse({ error: 'Den adressen är inte tillåten.' }, 400);
      }

      const pageRes = await fetch(parsedUrl.toString(), {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'sv-SE,sv;q=0.9,en;q=0.8',
        },
        signal: AbortSignal.timeout(10000),
      });

      if (!pageRes.ok) {
        if (
          pageRes.status === 403 ||
          pageRes.status === 401 ||
          pageRes.headers.get('cf-mitigated')
        ) {
          return jsonResponse(
            {
              error:
                'Den här webbsidan blockerar automatisk hämtning (t.ex. Cloudflare-botskydd). Öppna receptet i webbläsaren, kopiera texten och använd "Klistra in text" nedan.',
            },
            400
          );
        }
        return jsonResponse({ error: `Kunde inte hämta sidan (HTTP ${pageRes.status}).` }, 400);
      }

      const html = await pageRes.text();
      const finalUrl = pageRes.url || parsedUrl.toString();
      const metaImage = extractMetaImageUrl(html);
      const jsonLd = tryExtractJsonLd(html, finalUrl);

      if (jsonLd) {
        if (translateToSwedish && looksForeignRecipe(jsonLd)) {
          const quota = await assertAiQuotaAvailable(adminClient, household);
          if (!quota.ok) {
            return jsonResponse({ error: quota.error }, 429);
          }

          const aiResult = await callGemini({
            sourceType: 'url',
            text: JSON.stringify(jsonLd),
            translateToSwedish: true,
          });
          await adminClient.from('ai_usage').insert({
            household_id: household.id,
            user_id: user.id,
            user_email: email,
            source_type: 'url',
            used_ai: true,
            model: `${aiResult.model} (translate-import)`,
            prompt_tokens: aiResult.promptTokens,
            output_tokens: aiResult.outputTokens,
            estimated_cost_sek: aiResult.costSek,
          });

          return jsonResponse({
            usedAi: true,
            method: 'gemini',
            recipe: {
              ...aiResult.parsed,
              source_url: finalUrl,
              source_name: jsonLd.source_name,
              image_url: jsonLd.image_url || metaImage || aiResult.parsed?.image_url || null,
            },
          });
        }

        await adminClient.from('ai_usage').insert({
          household_id: household.id,
          user_id: user.id,
          user_email: email,
          source_type: 'url',
          used_ai: false,
          model: null,
          prompt_tokens: 0,
          output_tokens: 0,
          estimated_cost_sek: 0,
        });

        return jsonResponse({
          usedAi: false,
          method: 'json-ld',
          recipe: {
            ...jsonLd,
            image_url: jsonLd.image_url || metaImage || null,
          },
        });
      }

      const plainText = stripHtmlTags(
        html
          .replace(/<script[\s\S]*?<\/script>/gi, ' ')
          .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      );

      const quota = await assertAiQuotaAvailable(adminClient, household);
      if (!quota.ok) {
        return jsonResponse({ error: quota.error }, 429);
      }

      const aiResult = await callGemini({
        sourceType: 'url',
        text: plainText,
        translateToSwedish,
      });
      await adminClient.from('ai_usage').insert({
        household_id: household.id,
        user_id: user.id,
        user_email: email,
        source_type: 'url',
        used_ai: true,
        model: aiResult.model,
        prompt_tokens: aiResult.promptTokens,
        output_tokens: aiResult.outputTokens,
        estimated_cost_sek: aiResult.costSek,
      });

      return jsonResponse({
        usedAi: true,
        method: 'gemini',
        recipe: {
          ...aiResult.parsed,
          source_url: finalUrl,
          image_url: aiResult.parsed?.image_url || metaImage || null,
        },
      });
    }

    const quota = await assertAiQuotaAvailable(adminClient, household);
    if (!quota.ok) {
      return jsonResponse({ error: quota.error }, 429);
    }

    const aiResult = await callGemini({
      sourceType,
      text: body.text,
      base64Data: body.base64Data,
      mimeType: body.mimeType,
      translateToSwedish,
    });

    const dbSourceType = sourceType === 'video' ? 'photo' : sourceType;
    const dbModel =
      sourceType === 'video' ? `${aiResult.model} (video)` : aiResult.model;

    await adminClient.from('ai_usage').insert({
      household_id: household.id,
      user_id: user.id,
      user_email: email,
      source_type: dbSourceType,
      used_ai: true,
      model: dbModel,
      prompt_tokens: aiResult.promptTokens,
      output_tokens: aiResult.outputTokens,
      estimated_cost_sek: aiResult.costSek,
    });

    return jsonResponse({
      usedAi: true,
      method: 'gemini',
      recipe: aiResult.parsed,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Ett oväntat fel uppstod vid import.';
    return jsonResponse({ error: message }, 400);
  }
});
