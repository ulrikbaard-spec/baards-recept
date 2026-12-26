// Supabase Edge Function: translate-recipe
// Översätter recept till svenska med Gemini och cachar resultatet i public.recipe_translations.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface TranslateBody {
  recipeId?: string;
  targetLang?: string;
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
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
        signal: AbortSignal.timeout(20000),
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

    const body = (await req.json()) as TranslateBody;
    const recipeId = (body.recipeId ?? '').trim();
    const targetLang = (body.targetLang ?? 'sv').trim().toLowerCase() || 'sv';

    if (!recipeId) {
      return jsonResponse({ error: 'Recept-ID saknas.' }, 400);
    }

    // 1. Hämta recept + verifiera behörighet i receptets kokbok
    const { data: recipe, error: recErr } = await adminClient
      .from('recipes')
      .select('id, household_id, title, notes')
      .eq('id', recipeId)
      .maybeSingle();

    if (recErr || !recipe) {
      return jsonResponse({ error: 'Kunde inte hitta receptet.' }, 404);
    }

    const householdId = recipe.household_id as string;
    const { data: profile } = await adminClient
      .from('profiles')
      .select('is_super_admin')
      .eq('user_id', user.id)
      .maybeSingle();

    if (!profile?.is_super_admin) {
      const { data: mem } = await adminClient
        .from('household_members')
        .select('household_id')
        .eq('household_id', householdId)
        .eq('user_id', user.id)
        .maybeSingle();
      if (!mem) {
        return jsonResponse(
          { error: 'Du har inte åtkomst till det här receptet.' },
          403
        );
      }
    }

    // 2. Kontrollera cache först (noll AI-kostnad)
    const { data: cachedRow } = await adminClient
      .from('recipe_translations')
      .select('*')
      .eq('recipe_id', recipeId)
      .eq('target_lang', targetLang)
      .maybeSingle();

    if (cachedRow) {
      return jsonResponse({
        cached: true,
        translation: cachedRow,
      });
    }

    // 3. Kontrollera kokbokens AI-kvot för innevarande månad
    const { data: hh } = await adminClient
      .from('households')
      .select('name, settings')
      .eq('id', householdId)
      .maybeSingle();

    const hhSettings =
      hh?.settings && typeof hh.settings === 'object'
        ? (hh.settings as Record<string, unknown>)
        : {};
    const rawLimit = hhSettings.ai_monthly_limit;
    const aiMonthlyLimit =
      typeof rawLimit === 'number' && Number.isFinite(rawLimit) && rawLimit > 0
        ? Math.round(rawLimit)
        : 50;

    const now = new Date();
    const monthStart = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)
    ).toISOString();
    const { count: usedCount } = await adminClient
      .from('ai_usage')
      .select('id', { count: 'exact', head: true })
      .eq('household_id', householdId)
      .eq('used_ai', true)
      .gte('created_at', monthStart);

    if ((usedCount ?? 0) >= aiMonthlyLimit) {
      return jsonResponse(
        {
          error: `Månadens AI-gräns (${usedCount ?? 0}/${aiMonthlyLimit}) är nådd för ${hh?.name ?? 'kokboken'}. Kontakta admin för att höja gränsen.`,
        },
        429
      );
    }

    const [{ data: ingredients }, { data: steps }] = await Promise.all([
      adminClient
        .from('recipe_ingredients')
        .select('id, group_name, item, note, sort_order')
        .eq('recipe_id', recipeId)
        .order('sort_order', { ascending: true }),
      adminClient
        .from('recipe_steps')
        .select('id, step_number, instruction')
        .eq('recipe_id', recipeId)
        .order('step_number', { ascending: true }),
    ]);

    const apiKey = Deno.env.get('GEMINI_API_KEY');
    if (!apiKey) {
      return jsonResponse(
        {
          error:
            'AI-översättning kräver GEMINI_API_KEY under Edge Function Secrets i Supabase-panelen.',
        },
        400
      );
    }

    const model = Deno.env.get('GEMINI_MODEL') || 'gemini-3.5-flash-lite';
    const promptPayload = {
      title: recipe.title,
      notes: recipe.notes,
      ingredients: (ingredients ?? []).map((i) => ({
        id: i.id,
        group_name: i.group_name,
        item: i.item,
        note: i.note,
      })),
      steps: (steps ?? []).map((s) => ({
        id: s.id,
        step_number: s.step_number,
        instruction: s.instruction,
      })),
    };

    const systemPrompt = `Översätt följande recept till naturlig, tydlig svensk kökssvenska.
Behåll alla id-fält och step_number exakt oförändrade. Ändra inga siffror eller temperaturer i stegen (t.ex. behåll °F eller °C så appens enhetsväxlare sköter omräkningen).
Returnera ENBART giltig JSON med exakt denna struktur:
{
  "title": string,
  "notes": string | null,
  "ingredients": [{ "id": string, "group_name": string | null, "item": string, "note": string | null }],
  "steps": [{ "id": string, "step_number": number, "instruction": string }]
}`;

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
    const gemRes = await fetchGeminiWithRetry(endpoint, {
      contents: [
        {
          role: 'user',
          parts: [
            { text: systemPrompt },
            { text: JSON.stringify(promptPayload) },
          ],
        },
      ],
      generationConfig: {
        responseMimeType: 'application/json',
        temperature: 0.2,
      },
    });

    if (!gemRes.ok) {
      const errText = await gemRes.text();
      return jsonResponse(
        { error: `Gemini svarade med fel (${gemRes.status}): ${errText.slice(0, 180)}` },
        400
      );
    }

    const gemData = await gemRes.json();
    const rawJson = gemData?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawJson) {
      return jsonResponse({ error: 'Kunde inte tolka översättningen från AI.' }, 400);
    }

    const translated = JSON.parse(cleanGeminiJson(rawJson)) as {
      title: string;
      notes: string | null;
      ingredients: Array<{ id: string; group_name: string | null; item: string; note: string | null }>;
      steps: Array<{ id: string; step_number: number; instruction: string }>;
    };

    const rowToSave = {
      recipe_id: recipeId,
      target_lang: targetLang,
      title: translated.title || recipe.title,
      notes: translated.notes ?? recipe.notes ?? null,
      ingredients: translated.ingredients ?? [],
      steps: translated.steps ?? [],
    };

    const { data: savedRow, error: saveErr } = await adminClient
      .from('recipe_translations')
      .upsert(rowToSave, { onConflict: 'recipe_id,target_lang' })
      .select('*')
      .single();

    if (saveErr) {
      return jsonResponse({ error: `Kunde inte spara översättning: ${saveErr.message}` }, 400);
    }

    const usage = gemData?.usageMetadata ?? {};
    const promptTokens = Number(usage.promptTokenCount ?? 0);
    const outputTokens = Number(usage.candidatesTokenCount ?? 0);
    const costSek = Number((((promptTokens * 0.15 + outputTokens * 0.6) / 1_000_000) * 10.5).toFixed(4));

    await adminClient.from('ai_usage').insert({
      household_id: householdId,
      user_id: user.id,
      user_email: email,
      source_type: 'text',
      used_ai: true,
      model: `${model} (translate)`,
      prompt_tokens: promptTokens,
      output_tokens: outputTokens,
      estimated_cost_sek: costSek,
    });

    return jsonResponse({
      cached: false,
      translation: savedRow ?? rowToSave,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Kunde inte översätta receptet.';
    return jsonResponse({ error: message }, 400);
  }
});
