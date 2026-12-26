// Supabase Edge Function: global-recipes
// Inloggning krävs (verify_jwt: false — verifierar Bearer JWT internt via auth.getUser()).
// Strikt anonymt: läcker aldrig household_id, kokboksnamn, created_by, mejl, image_path eller betyg.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const TRACKING_PARAM_PREFIXES = ['utm_'];
const TRACKING_PARAMS = new Set([
  'fbclid',
  'gclid',
  'ref',
  'mc_cid',
  'mc_eid',
  'igshid',
]);

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function normalizeSourceUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  let candidate = trimmed;
  if (!/^https?:\/\//i.test(candidate)) {
    if (!candidate.includes('.') || /\s/.test(candidate)) return null;
    candidate = `https://${candidate}`;
  }
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  if (!host) return null;
  const pathname = parsed.pathname.replace(/\/+$/, '').toLowerCase();
  const keptParams: Array<[string, string]> = [];
  parsed.searchParams.forEach((value, key) => {
    const lk = key.toLowerCase();
    if (TRACKING_PARAMS.has(lk)) return;
    if (TRACKING_PARAM_PREFIXES.some((prefix) => lk.startsWith(prefix))) return;
    keptParams.push([lk, value]);
  });
  keptParams.sort((a, b) =>
    a[0] === b[0] ? a[1].localeCompare(b[1]) : a[0].localeCompare(b[0])
  );
  const query =
    keptParams.length > 0
      ? `?${keptParams.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&')}`
      : '';
  return `${host}${pathname}${query}`;
}

function normalizeRecipeTitle(title: string): string {
  return title
    .toLocaleLowerCase('sv-SE')
    .replace(/[()[\]{}"'“”‘’.,!?:;/\\–—-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractIngredientSet(items: readonly string[]): Set<string> {
  const out = new Set<string>();
  for (const raw of items) {
    const cleaned = raw
      .toLocaleLowerCase('sv-SE')
      .replace(/[()[\]{}"'.,!?:;]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (cleaned) out.add(cleaned);
  }
  return out;
}

function ingredientJaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const item of a) {
    if (b.has(item)) intersection += 1;
  }
  const union = a.size + b.size - intersection;
  return union > 0 ? intersection / union : 0;
}

interface GlobalRecipeRequest {
  action?: 'search' | 'get' | 'save_to_household';
  query?: string;
  category?: string;
  householdId?: string;
  recipeId?: string;
  targetHouseholdId?: string;
}

interface SummaryRecipeRow {
  id: string;
  household_id: string;
  origin_recipe_id: string | null;
  title: string;
  category: string;
  tags: string[] | null;
  servings: number;
  display_servings: number | null;
  prep_minutes: number | null;
  cook_minutes: number | null;
  source_name: string | null;
  source_url: string | null;
  image_path: string | null;
  external_image_url: string | null;
  notes: string | null;
  created_at: string;
  recipe_ingredients: Array<{ item: string }> | null;
  recipe_steps: Array<{ id: string }> | null;
}

interface PreparedRow {
  raw: SummaryRecipeRow;
  rootId: string;
  normalizedSourceUrl: string | null;
  normalizedTitle: string;
  ingredientSet: Set<string>;
}

function prepareRow(raw: SummaryRecipeRow): PreparedRow {
  return {
    raw,
    rootId: raw.origin_recipe_id || raw.id,
    normalizedSourceUrl: normalizeSourceUrl(raw.source_url),
    normalizedTitle: normalizeRecipeTitle(raw.title),
    ingredientSet: extractIngredientSet(
      (raw.recipe_ingredients ?? []).map((i) => i.item)
    ),
  };
}

function areDup(a: PreparedRow, b: PreparedRow): boolean {
  if (a.rootId === b.rootId) return true;
  if (
    a.normalizedSourceUrl &&
    b.normalizedSourceUrl &&
    a.normalizedSourceUrl === b.normalizedSourceUrl
  ) {
    return true;
  }
  if (
    a.normalizedTitle &&
    a.normalizedTitle === b.normalizedTitle &&
    a.ingredientSet.size >= 2 &&
    b.ingredientSet.size >= 2 &&
    ingredientJaccard(a.ingredientSet, b.ingredientSet) >= 0.8
  ) {
    return true;
  }
  return false;
}

function scoreRow(r: SummaryRecipeRow): number {
  const hasImage = Boolean(r.image_path || r.external_image_url);
  const ingCount = (r.recipe_ingredients ?? []).length;
  const stepCount = (r.recipe_steps ?? []).length;
  const hasNotes = Boolean(r.notes && r.notes.trim().length > 0);
  return (
    (hasImage ? 1000 : 0) +
    Math.min(ingCount, 30) * 5 +
    Math.min(stepCount, 20) * 5 +
    (hasNotes ? 10 : 0)
  );
}

function compareWinners(
  a: SummaryRecipeRow,
  b: SummaryRecipeRow,
  myHouseholdId: string | null
): number {
  const aMine = Boolean(myHouseholdId && a.household_id === myHouseholdId);
  const bMine = Boolean(myHouseholdId && b.household_id === myHouseholdId);
  if (aMine !== bMine) return aMine ? -1 : 1;
  const diff = scoreRow(b) - scoreRow(a);
  if (diff !== 0) return diff;
  const aTime = Date.parse(a.created_at) || Number.MAX_SAFE_INTEGER;
  const bTime = Date.parse(b.created_at) || Number.MAX_SAFE_INTEGER;
  return aTime - bTime;
}

async function resolveActiveHouseholdForUser(
  // deno-lint-ignore no-explicit-any
  adminClient: any,
  userId: string,
  requestedHouseholdId: string | undefined,
  isSuperAdmin: boolean
): Promise<string | null> {
  const candidate = (requestedHouseholdId ?? '').trim();
  if (candidate) {
    if (isSuperAdmin) return candidate;
    const { data: membership } = await adminClient
      .from('household_members')
      .select('household_id')
      .eq('household_id', candidate)
      .eq('user_id', userId)
      .maybeSingle();
    if (membership) return candidate;
  }

  const { data: profile } = await adminClient
    .from('profiles')
    .select('active_household_id')
    .eq('user_id', userId)
    .maybeSingle();

  if (profile?.active_household_id) {
    const activeId = profile.active_household_id as string;
    if (isSuperAdmin) return activeId;
    const { data: m } = await adminClient
      .from('household_members')
      .select('household_id')
      .eq('household_id', activeId)
      .eq('user_id', userId)
      .maybeSingle();
    if (m) return activeId;
  }

  const { data: firstMembership } = await adminClient
    .from('household_members')
    .select('household_id')
    .eq('user_id', userId)
    .order('joined_at', { ascending: true })
    .limit(1)
    .maybeSingle();

  return (firstMembership?.household_id as string | null) ?? null;
}

function matchesQuery(row: SummaryRecipeRow, queryTokens: string[]): boolean {
  if (queryTokens.length === 0) return true;
  const haystack = [
    row.title,
    row.category,
    ...(Array.isArray(row.tags) ? row.tags : []),
    row.source_name ?? '',
    row.notes ?? '',
    ...(row.recipe_ingredients ?? []).map((i) => i.item),
  ]
    .join(' ')
    .toLocaleLowerCase('sv-SE');
  return queryTokens.every((token) => haystack.includes(token));
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

    if (!supabaseUrl || !anonKey || !serviceRoleKey) {
      return jsonResponse({ error: 'Serverkonfiguration saknas.' }, 500);
    }

    // Kräv alltid giltig Bearer JWT
    const authHeader = req.headers.get('Authorization') ?? '';
    if (!authHeader.toLowerCase().startsWith('bearer ')) {
      return jsonResponse({ error: 'Logga in för att söka bland globala recept.' }, 401);
    }

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userErr } = await userClient.auth.getUser();
    if (userErr || !userData.user?.id) {
      return jsonResponse({ error: 'Din session är ogiltig. Logga in igen.' }, 401);
    }
    const userId = userData.user.id;

    const adminClient = createClient(supabaseUrl, serviceRoleKey);
    const { data: profileRow } = await adminClient
      .from('profiles')
      .select('is_super_admin')
      .eq('user_id', userId)
      .maybeSingle();
    const isSuperAdmin = Boolean(profileRow?.is_super_admin);

    let body: GlobalRecipeRequest;
    try {
      body = (await req.json()) as GlobalRecipeRequest;
    } catch {
      return jsonResponse({ error: 'Ogiltigt anrop.' }, 400);
    }

    const action = body.action ?? 'search';

    if (action === 'search') {
      const myHouseholdId = await resolveActiveHouseholdForUser(
        adminClient,
        userId,
        body.householdId,
        isSuperAdmin
      );

      const categoryFilter = (body.category ?? '').trim();
      let globalQuery = adminClient
        .from('recipes')
        .select(
          'id, household_id, origin_recipe_id, title, category, tags, servings, display_servings, prep_minutes, cook_minutes, source_name, source_url, image_path, external_image_url, notes, created_at, recipe_ingredients(item), recipe_steps(id)'
        )
        .eq('is_global', true)
        .order('created_at', { ascending: false })
        .limit(500);

      if (categoryFilter && categoryFilter !== 'Alla') {
        globalQuery = globalQuery.eq('category', categoryFilter);
      }

      const [globalRes, myRes] = await Promise.all([
        globalQuery,
        myHouseholdId
          ? adminClient
              .from('recipes')
              .select(
                'id, household_id, origin_recipe_id, title, category, tags, servings, display_servings, prep_minutes, cook_minutes, source_name, source_url, image_path, external_image_url, notes, created_at, recipe_ingredients(item), recipe_steps(id)'
              )
              .eq('household_id', myHouseholdId)
          : Promise.resolve({ data: [], error: null }),
      ]);

      if (globalRes.error) {
        return jsonResponse(
          { error: `Kunde inte söka globala recept: ${globalRes.error.message}` },
          500
        );
      }

      const globalRows = (globalRes.data ?? []) as unknown as SummaryRecipeRow[];
      const myRows = (myRes.data ?? []) as unknown as SummaryRecipeRow[];
      const preparedGlobal = globalRows.map(prepareRow);
      const preparedMine = myRows.map(prepareRow);

      // Union-Find deduplicering (Regel A + B + C)
      const n = preparedGlobal.length;
      const parent = Array.from({ length: n }, (_, i) => i);
      const find = (x: number): number => {
        let r = x;
        while (parent[r] !== r) r = parent[r];
        let cur = x;
        while (parent[cur] !== r) {
          const next = parent[cur];
          parent[cur] = r;
          cur = next;
        }
        return r;
      };
      const union = (a: number, b: number) => {
        const ra = find(a);
        const rb = find(b);
        if (ra !== rb) parent[rb] = ra;
      };

      for (let i = 0; i < n; i += 1) {
        for (let j = i + 1; j < n; j += 1) {
          if (areDup(preparedGlobal[i], preparedGlobal[j])) {
            union(i, j);
          }
        }
      }

      const groupMap = new Map<number, PreparedRow[]>();
      for (let i = 0; i < n; i += 1) {
        const root = find(i);
        const list = groupMap.get(root) ?? [];
        list.push(preparedGlobal[i]);
        groupMap.set(root, list);
      }

      const queryTokens = (body.query ?? '')
        .trim()
        .toLocaleLowerCase('sv-SE')
        .split(/\s+/)
        .filter(Boolean);

      const deduped = [...groupMap.values()]
        .map((members) => {
          const sorted = [...members]
            .map((m) => m.raw)
            .sort((a, b) => compareWinners(a, b, myHouseholdId));
          const winner = sorted[0];
          const hhSet = new Set(members.map((m) => m.raw.household_id));

          let myRecipeId: string | null =
            myHouseholdId && winner.household_id === myHouseholdId
              ? winner.id
              : null;

          if (!myRecipeId && preparedMine.length > 0) {
            for (const mine of preparedMine) {
              if (members.some((m) => areDup(m, mine))) {
                myRecipeId = mine.raw.id;
                break;
              }
            }
          }
          if (myRecipeId && myHouseholdId) hhSet.add(myHouseholdId);

          return {
            winner,
            in_my_cookbook: Boolean(myRecipeId),
            my_recipe_id: myRecipeId,
            duplicate_count: hhSet.size,
          };
        })
        .filter((entry) => matchesQuery(entry.winner, queryTokens))
        .sort((a, b) => {
          const ta = Date.parse(a.winner.created_at) || 0;
          const tb = Date.parse(b.winner.created_at) || 0;
          return tb - ta;
        });

      const total = deduped.length;
      const sliced = deduped.slice(0, 60);

      const items = await Promise.all(
        sliced.map(async (entry) => {
          const r = entry.winner;
          let imageUrl: string | null = r.external_image_url ?? null;
          if (r.image_path) {
            const { data: signed } = await adminClient.storage
              .from('recipe-images')
              .createSignedUrl(r.image_path, 3600);
            if (signed?.signedUrl) imageUrl = signed.signedUrl;
          }

          return {
            id: r.id,
            title: r.title,
            category: r.category,
            tags: Array.isArray(r.tags) ? r.tags : [],
            servings: r.servings,
            display_servings: r.display_servings ?? null,
            prep_minutes: r.prep_minutes ?? null,
            cook_minutes: r.cook_minutes ?? null,
            image_url: imageUrl,
            ingredient_count: (r.recipe_ingredients ?? []).length,
            step_count: (r.recipe_steps ?? []).length,
            in_my_cookbook: entry.in_my_cookbook,
            my_recipe_id: entry.my_recipe_id,
            duplicate_count: entry.duplicate_count,
            created_at: r.created_at,
          };
        })
      );

      return jsonResponse({ items, total });
    }

    if (action === 'get') {
      const recipeId = (body.recipeId ?? '').trim();
      if (!recipeId) {
        return jsonResponse({ error: 'Saknar recept-ID.' }, 400);
      }

      const myHouseholdId = await resolveActiveHouseholdForUser(
        adminClient,
        userId,
        body.householdId,
        isSuperAdmin
      );

      const { data: origData, error: origErr } = await adminClient
        .from('recipes')
        .select(
          'id, household_id, origin_recipe_id, is_global, title, category, tags, servings, display_servings, prep_minutes, cook_minutes, source_name, source_url, image_path, external_image_url, notes, created_at, recipe_ingredients(id, group_name, quantity, quantity_max, unit, item, note, original_text, sort_order), recipe_steps(id, step_number, instruction, duration_minutes)'
        )
        .eq('id', recipeId)
        .eq('is_global', true)
        .maybeSingle();

      if (origErr || !origData) {
        return jsonResponse(
          { error: 'Receptet hittades inte eller delas inte längre globalt.' },
          404
        );
      }

      // deno-lint-ignore no-explicit-any
      const orig = origData as any;
      const origPrepared = prepareRow({
        id: orig.id,
        household_id: orig.household_id,
        origin_recipe_id: orig.origin_recipe_id ?? null,
        title: orig.title,
        category: orig.category,
        tags: orig.tags ?? [],
        servings: orig.servings,
        display_servings: orig.display_servings ?? null,
        prep_minutes: orig.prep_minutes ?? null,
        cook_minutes: orig.cook_minutes ?? null,
        source_name: orig.source_name ?? null,
        source_url: orig.source_url ?? null,
        image_path: orig.image_path ?? null,
        external_image_url: orig.external_image_url ?? null,
        notes: orig.notes ?? null,
        created_at: orig.created_at,
        recipe_ingredients: (orig.recipe_ingredients ?? []).map((i: { item: string }) => ({
          item: i.item,
        })),
        recipe_steps: (orig.recipe_steps ?? []).map((s: { id: string }) => ({
          id: s.id,
        })),
      });

      let myRecipeId: string | null =
        myHouseholdId && orig.household_id === myHouseholdId ? orig.id : null;

      if (!myRecipeId && myHouseholdId) {
        const { data: myRowsData } = await adminClient
          .from('recipes')
          .select(
            'id, household_id, origin_recipe_id, title, category, tags, servings, display_servings, prep_minutes, cook_minutes, source_name, source_url, image_path, external_image_url, notes, created_at, recipe_ingredients(item), recipe_steps(id)'
          )
          .eq('household_id', myHouseholdId);
        const myRows = (myRowsData ?? []) as unknown as SummaryRecipeRow[];
        for (const mine of myRows) {
          if (areDup(origPrepared, prepareRow(mine))) {
            myRecipeId = mine.id;
            break;
          }
        }
      }

      let imageUrl: string | null = orig.external_image_url ?? null;
      if (orig.image_path) {
        const { data: signed } = await adminClient.storage
          .from('recipe-images')
          .createSignedUrl(orig.image_path, 3600);
        if (signed?.signedUrl) imageUrl = signed.signedUrl;
      }

      const ingredients = [...(orig.recipe_ingredients ?? [])]
        .sort(
          (a: { sort_order: number }, b: { sort_order: number }) =>
            a.sort_order - b.sort_order
        )
        .map(
          (ing: {
            id: string;
            group_name: string | null;
            quantity: number | null;
            quantity_max: number | null;
            unit: string | null;
            item: string;
            note: string | null;
            original_text: string | null;
            sort_order: number;
          }) => ({
            id: ing.id,
            group_name: ing.group_name,
            quantity: ing.quantity !== null ? Number(ing.quantity) : null,
            quantity_max:
              ing.quantity_max !== null ? Number(ing.quantity_max) : null,
            unit: ing.unit,
            item: ing.item,
            note: ing.note,
            original_text: ing.original_text,
            sort_order: ing.sort_order,
          })
        );

      const steps = [...(orig.recipe_steps ?? [])]
        .sort(
          (a: { step_number: number }, b: { step_number: number }) =>
            a.step_number - b.step_number
        )
        .map(
          (s: {
            id: string;
            step_number: number;
            instruction: string;
            duration_minutes: number | null;
          }) => ({
            id: s.id,
            step_number: s.step_number,
            instruction: s.instruction,
            duration_minutes: s.duration_minutes,
          })
        );

      return jsonResponse({
        in_my_cookbook: Boolean(myRecipeId),
        my_recipe_id: myRecipeId,
        recipe: {
          id: orig.id,
          title: orig.title,
          category: orig.category,
          tags: Array.isArray(orig.tags) ? orig.tags : [],
          servings: orig.servings,
          display_servings: orig.display_servings ?? null,
          prep_minutes: orig.prep_minutes ?? null,
          cook_minutes: orig.cook_minutes ?? null,
          source_name: orig.source_name ?? null,
          source_url: orig.source_url ?? null,
          image_url: imageUrl,
          notes: orig.notes ?? null,
          ingredients,
          steps,
        },
      });
    }

    if (action === 'save_to_household') {
      const recipeId = (body.recipeId ?? '').trim();
      if (!recipeId) {
        return jsonResponse({ error: 'Saknar recept-ID.' }, 400);
      }

      let targetHouseholdId = (body.targetHouseholdId ?? '').trim();
      if (!targetHouseholdId) {
        const resolved = await resolveActiveHouseholdForUser(
          adminClient,
          userId,
          undefined,
          isSuperAdmin
        );
        targetHouseholdId = resolved ?? '';
      }

      if (!targetHouseholdId) {
        return jsonResponse(
          { error: 'Du har ingen kokbok att spara receptet i ännu.' },
          400
        );
      }

      if (!isSuperAdmin) {
        const { data: membership } = await adminClient
          .from('household_members')
          .select('household_id')
          .eq('household_id', targetHouseholdId)
          .eq('user_id', userId)
          .maybeSingle();
        if (!membership) {
          return jsonResponse(
            { error: 'Du har inte behörighet till den valda kokboken.' },
            403
          );
        }
      }

      const { data: origData, error: origErr } = await adminClient
        .from('recipes')
        .select(
          'id, origin_recipe_id, is_global, title, category, tags, servings, display_servings, prep_minutes, cook_minutes, source_name, source_url, image_path, external_image_url, notes, recipe_ingredients(group_name, quantity, quantity_max, unit, item, note, original_text, sort_order), recipe_steps(step_number, instruction, duration_minutes)'
        )
        .eq('id', recipeId)
        .eq('is_global', true)
        .maybeSingle();

      if (origErr || !origData) {
        return jsonResponse(
          { error: 'Receptet hittades inte eller delas inte längre globalt.' },
          404
        );
      }

      // deno-lint-ignore no-explicit-any
      const orig = origData as any;
      const newRecipeId = crypto.randomUUID();
      let newImagePath: string | null = null;
      let newExternalImageUrl: string | null = orig.external_image_url ?? null;

      if (orig.image_path) {
        const copyPath = `${targetHouseholdId}/${newRecipeId}/${Date.now()}.jpg`;
        const { error: copyErr } = await adminClient.storage
          .from('recipe-images')
          .copy(orig.image_path, copyPath);
        if (!copyErr) {
          newImagePath = copyPath;
          newExternalImageUrl = null;
        }
      }

      const { error: insertErr } = await adminClient.from('recipes').insert({
        id: newRecipeId,
        household_id: targetHouseholdId,
        created_by: userId,
        origin_recipe_id: orig.origin_recipe_id ?? orig.id,
        is_global: false,
        title: orig.title,
        category: orig.category,
        tags: Array.isArray(orig.tags) ? orig.tags : [],
        servings: orig.servings,
        display_servings: orig.display_servings ?? null,
        prep_minutes: orig.prep_minutes ?? null,
        cook_minutes: orig.cook_minutes ?? null,
        source_name: orig.source_name ?? null,
        source_url: orig.source_url ?? null,
        image_path: newImagePath,
        external_image_url: newExternalImageUrl,
        notes: orig.notes ?? null,
      });

      if (insertErr) {
        return jsonResponse(
          { error: `Kunde inte spara receptet: ${insertErr.message}` },
          500
        );
      }

      const sortedIngredients = [...(orig.recipe_ingredients ?? [])].sort(
        (a: { sort_order: number }, b: { sort_order: number }) =>
          a.sort_order - b.sort_order
      );
      if (sortedIngredients.length > 0) {
        const { error: ingErr } = await adminClient
          .from('recipe_ingredients')
          .insert(
            sortedIngredients.map(
              (
                ing: {
                  group_name: string | null;
                  quantity: number | null;
                  quantity_max: number | null;
                  unit: string | null;
                  item: string;
                  note: string | null;
                  original_text: string | null;
                },
                idx: number
              ) => ({
                recipe_id: newRecipeId,
                group_name: ing.group_name ?? null,
                quantity: ing.quantity ?? null,
                quantity_max: ing.quantity_max ?? null,
                unit: ing.unit ?? null,
                item: ing.item,
                note: ing.note ?? null,
                original_text: ing.original_text ?? null,
                sort_order: idx,
              })
            )
          );
        if (ingErr) {
          await adminClient.from('recipes').delete().eq('id', newRecipeId);
          return jsonResponse(
            { error: `Kunde inte spara ingredienser: ${ingErr.message}` },
            500
          );
        }
      }

      const sortedSteps = [...(orig.recipe_steps ?? [])].sort(
        (a: { step_number: number }, b: { step_number: number }) =>
          a.step_number - b.step_number
      );
      if (sortedSteps.length > 0) {
        const { error: stepErr } = await adminClient
          .from('recipe_steps')
          .insert(
            sortedSteps.map(
              (
                step: { instruction: string; duration_minutes: number | null },
                idx: number
              ) => ({
                recipe_id: newRecipeId,
                step_number: idx + 1,
                instruction: step.instruction,
                duration_minutes: step.duration_minutes ?? null,
              })
            )
          );
        if (stepErr) {
          await adminClient.from('recipes').delete().eq('id', newRecipeId);
          return jsonResponse(
            { error: `Kunde inte spara tillagningssteg: ${stepErr.message}` },
            500
          );
        }
      }

      return jsonResponse({
        ok: true,
        recipeId: newRecipeId,
        householdId: targetHouseholdId,
      });
    }

    return jsonResponse({ error: 'Ogiltig åtgärd.' }, 400);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Ett oväntat fel uppstod.';
    return jsonResponse({ error: message }, 500);
  }
});
