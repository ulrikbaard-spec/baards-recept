// Supabase Edge Function: shared-recipe
// Publik endpoint (verify_jwt: false) som:
//  - action: 'get' -> hämtar ett delat recept via token (utan privata fält)
//  - action: 'save_to_household' -> kräver inloggning och kopierar receptet (inkl. bild) till vald kokbok

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

interface SharedRecipeBody {
  action?: 'get' | 'save_to_household';
  token?: string;
  targetHouseholdId?: string;
}

interface IngredientRow {
  id: string;
  group_name: string | null;
  quantity: number | null;
  quantity_max: number | null;
  unit: string | null;
  item: string;
  note: string | null;
  original_text: string | null;
  sort_order: number;
}

interface StepRow {
  id: string;
  step_number: number;
  instruction: string;
  duration_minutes: number | null;
}

interface RecipeRow {
  id: string;
  origin_recipe_id?: string | null;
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
  recipe_ingredients: IngredientRow[] | null;
  recipe_steps: StepRow[] | null;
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

    const adminClient = createClient(supabaseUrl, serviceRoleKey);

    let body: SharedRecipeBody;
    try {
      body = (await req.json()) as SharedRecipeBody;
    } catch {
      return jsonResponse({ error: 'Ogiltigt anrop.' }, 400);
    }

    const action = body.action ?? 'get';
    const token = (body.token ?? '').trim();

    if (!token || token.length < 16) {
      return jsonResponse({ error: 'Ogiltig delningslänk.' }, 400);
    }

    if (action === 'save_to_household') {
      const authHeader = req.headers.get('Authorization') ?? '';
      if (!authHeader.toLowerCase().startsWith('bearer ')) {
        return jsonResponse(
          { error: 'Logga in för att spara receptet i din kokbok.' },
          401
        );
      }

      const userClient = createClient(supabaseUrl, anonKey, {
        global: { headers: { Authorization: authHeader } },
      });
      const { data: userData, error: userErr } = await userClient.auth.getUser();
      if (userErr || !userData.user?.id) {
        return jsonResponse(
          { error: 'Din session är ogiltig. Logga in igen.' },
          401
        );
      }

      const userId = userData.user.id;

      // Kontrollera delningslänken först
      const { data: link, error: linkErr } = await adminClient
        .from('recipe_share_links')
        .select('id, recipe_id, household_id, revoked_at')
        .eq('token', token)
        .is('revoked_at', null)
        .maybeSingle();

      if (linkErr || !link) {
        return jsonResponse(
          { error: 'Delningslänken hittades inte eller har stängts av.' },
          404
        );
      }

      const { data: profile } = await adminClient
        .from('profiles')
        .select('is_super_admin, active_household_id')
        .eq('user_id', userId)
        .maybeSingle();

      const isSuperAdmin = Boolean(profile?.is_super_admin);

      let targetHouseholdId = (body.targetHouseholdId ?? '').trim();
      if (!targetHouseholdId) {
        targetHouseholdId = (profile?.active_household_id as string | null) ?? '';
      }
      if (!targetHouseholdId) {
        const { data: firstMembership } = await adminClient
          .from('household_members')
          .select('household_id')
          .eq('user_id', userId)
          .order('joined_at', { ascending: true })
          .limit(1)
          .maybeSingle();
        targetHouseholdId = (firstMembership?.household_id as string | null) ?? '';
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

      const { data: householdRow } = await adminClient
        .from('households')
        .select('name')
        .eq('id', link.household_id)
        .maybeSingle();
      const sharedFromHouseholdName =
        (householdRow?.name as string | undefined)?.trim() || 'en annan kokbok';

      const { data: origData, error: origErr } = await adminClient
        .from('recipes')
        .select(
          'id, origin_recipe_id, title, category, tags, servings, display_servings, prep_minutes, cook_minutes, source_name, source_url, image_path, external_image_url, notes, recipe_ingredients(id, group_name, quantity, quantity_max, unit, item, note, original_text, sort_order), recipe_steps(id, step_number, instruction, duration_minutes)'
        )
        .eq('id', link.recipe_id)
        .maybeSingle();

      if (origErr || !origData) {
        return jsonResponse(
          { error: 'Receptet finns inte längre.' },
          404
        );
      }

      const orig = origData as unknown as RecipeRow;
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
        source_name: orig.source_name?.trim() || `Delat från ${sharedFromHouseholdName}`,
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
        (a, b) => a.sort_order - b.sort_order
      );
      if (sortedIngredients.length > 0) {
        const { error: ingErr } = await adminClient
          .from('recipe_ingredients')
          .insert(
            sortedIngredients.map((ing, idx) => ({
              recipe_id: newRecipeId,
              group_name: ing.group_name ?? null,
              quantity: ing.quantity ?? null,
              quantity_max: ing.quantity_max ?? null,
              unit: ing.unit ?? null,
              item: ing.item,
              note: ing.note ?? null,
              original_text: ing.original_text ?? null,
              sort_order: idx,
            }))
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
        (a, b) => a.step_number - b.step_number
      );
      if (sortedSteps.length > 0) {
        const { error: stepErr } = await adminClient
          .from('recipe_steps')
          .insert(
            sortedSteps.map((step, idx) => ({
              recipe_id: newRecipeId,
              step_number: idx + 1,
              instruction: step.instruction,
              duration_minutes: step.duration_minutes ?? null,
            }))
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

    if (action === 'get') {
      const { data: link, error: linkErr } = await adminClient
        .from('recipe_share_links')
        .select('id, recipe_id, household_id, revoked_at')
        .eq('token', token)
        .is('revoked_at', null)
        .maybeSingle();

      if (linkErr || !link) {
        return jsonResponse(
          { error: 'Delningslänken hittades inte eller har stängts av.' },
          404
        );
      }

      const { data: householdRow } = await adminClient
        .from('households')
        .select('name')
        .eq('id', link.household_id)
        .maybeSingle();
      const sharedFromHouseholdName =
        (householdRow?.name as string | undefined)?.trim() || 'Baards recept';

      const { data: origData, error: origErr } = await adminClient
        .from('recipes')
        .select(
          'id, origin_recipe_id, title, category, tags, servings, display_servings, prep_minutes, cook_minutes, source_name, source_url, image_path, external_image_url, notes, recipe_ingredients(id, group_name, quantity, quantity_max, unit, item, note, original_text, sort_order), recipe_steps(id, step_number, instruction, duration_minutes)'
        )
        .eq('id', link.recipe_id)
        .maybeSingle();

      if (origErr || !origData) {
        return jsonResponse(
          { error: 'Receptet finns inte längre.' },
          404
        );
      }

      const orig = origData as unknown as RecipeRow;
      let imageUrl: string | null = orig.external_image_url ?? null;
      if (orig.image_path) {
        const { data: signed } = await adminClient.storage
          .from('recipe-images')
          .createSignedUrl(orig.image_path, 3600);
        if (signed?.signedUrl) {
          imageUrl = signed.signedUrl;
        }
      }

      const ingredients = [...(orig.recipe_ingredients ?? [])]
        .sort((a, b) => a.sort_order - b.sort_order)
        .map((ing) => ({
          id: ing.id,
          group_name: ing.group_name,
          quantity: ing.quantity !== null ? Number(ing.quantity) : null,
          quantity_max: ing.quantity_max !== null ? Number(ing.quantity_max) : null,
          unit: ing.unit,
          item: ing.item,
          note: ing.note,
          original_text: ing.original_text,
          sort_order: ing.sort_order,
        }));

      const steps = [...(orig.recipe_steps ?? [])]
        .sort((a, b) => a.step_number - b.step_number)
        .map((s) => ({
          id: s.id,
          step_number: s.step_number,
          instruction: s.instruction,
          duration_minutes: s.duration_minutes,
        }));

      return jsonResponse({
        sharedFromHouseholdName,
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

    return jsonResponse({ error: 'Ogiltig åtgärd.' }, 400);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Ett oväntat fel uppstod.';
    return jsonResponse({ error: message }, 500);
  }
});
