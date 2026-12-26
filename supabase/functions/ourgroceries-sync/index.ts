// Supabase Edge Function: ourgroceries-sync
// Körs enbart på servern (Deno). OURGROCERIES_EMAIL & OURGROCERIES_PASSWORD läses endast via Deno.env.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const OURGROCERIES_BASE = 'https://www.ourgroceries.com';
const DEFAULT_LIST_NAME = 'Handla';

type IncomingItem = string | { value: string; category?: string | null };

interface OurGroceriesBody {
  action?: 'lists' | 'send';
  householdId?: string;
  listId?: string;
  listName?: string;
  items?: IncomingItem[];
}

interface RawShoppingList {
  id: string;
  name: string;
  listType?: string;
}

interface RawCategoryItem {
  id: string;
  value?: string;
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function extractSessionCookie(headers: Headers): string | null {
  const candidates: string[] = [];
  if (typeof headers.getSetCookie === 'function') {
    candidates.push(...headers.getSetCookie());
  }
  const single = headers.get('set-cookie');
  if (single) {
    candidates.push(single);
  }

  for (const headerLine of candidates) {
    const match = headerLine.match(/ourgroceries-auth=([^;\s]+)/i);
    if (match && match[1]) {
      return match[1];
    }
  }
  return null;
}

async function signInOurGroceries(email: string, password: string): Promise<{
  cookie: string;
  teamId: string;
  categoryListId: string | null;
}> {
  const bodyParams = new URLSearchParams();
  bodyParams.set('emailAddress', email);
  bodyParams.set('password', password.replace(/[\r\n]+/g, ''));
  bodyParams.set('action', 'sign-in');

  const signInRes = await fetch(`${OURGROCERIES_BASE}/sign-in`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: bodyParams.toString(),
    redirect: 'manual',
    signal: AbortSignal.timeout(12000),
  });

  const cookie = extractSessionCookie(signInRes.headers);
  if (!cookie) {
    let detail = '';
    try {
      const errHtml = await signInRes.text();
      const errMatch = errHtml.match(/<div[^>]+class="[^"]*error[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
      if (errMatch?.[1]) {
        detail = errMatch[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 180);
      }
    } catch {
      // Ignorera läsfel
    }
    throw new Error(
      `Kunde inte logga in på OurGroceries (HTTP ${signInRes.status}${detail ? `: ${detail}` : ''}). Kontrollera e-post och lösenord i Supabase Edge Function Secrets.`
    );
  }

  const listsPageRes = await fetch(`${OURGROCERIES_BASE}/your-lists/`, {
    method: 'GET',
    headers: {
      Cookie: `ourgroceries-auth=${cookie}`,
    },
    signal: AbortSignal.timeout(12000),
  });

  if (!listsPageRes.ok) {
    throw new Error(`Kunde inte öppna OurGroceries (${listsPageRes.status}).`);
  }

  const html = await listsPageRes.text();
  const teamMatch = html.match(/g_teamId\s*=\s*"([^"]+)"/);
  if (!teamMatch || !teamMatch[1]) {
    throw new Error('Kunde inte läsa familjens teamId från OurGroceries.');
  }

  let categoryListId: string | null = null;
  try {
    const metaMatch = html.match(/g_staticMetalist\s*=\s*(\[[\s\S]*?\]);/);
    if (metaMatch?.[1]) {
      const metalist = JSON.parse(metaMatch[1]) as RawShoppingList[];
      const catList = metalist.find((l) => l?.listType === 'CATEGORY');
      if (catList?.id) categoryListId = catList.id;
    }
  } catch {
    // Hoppa över om OurGroceries ändrar format på g_staticMetalist
  }

  return { cookie, teamId: teamMatch[1], categoryListId };
}

async function callOurGroceriesApi<T = Record<string, unknown>>(
  cookie: string,
  teamId: string,
  command: string,
  extra: Record<string, unknown> = {}
): Promise<T> {
  const res = await fetch(`${OURGROCERIES_BASE}/your-lists/`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: `ourgroceries-auth=${cookie}`,
    },
    body: JSON.stringify({
      command,
      teamId,
      ...extra,
    }),
    signal: AbortSignal.timeout(12000),
  });

  if (!res.ok) {
    throw new Error(`OurGroceries svarade med fel (${res.status}).`);
  }

  return (await res.json()) as T;
}

async function loadCategoryMap(
  cookie: string,
  teamId: string,
  categoryListId: string | null
): Promise<{ categoryIdByName: Map<string, string>; categoryNames: string[] }> {
  const categoryIdByName = new Map<string, string>();
  const categoryNames: string[] = [];

  if (!categoryListId) {
    return { categoryIdByName, categoryNames };
  }

  try {
    const data = await callOurGroceriesApi<{
      list?: { items?: RawCategoryItem[] };
    }>(cookie, teamId, 'getList', { listId: categoryListId });

    for (const item of data.list?.items ?? []) {
      const name = typeof item?.value === 'string' ? item.value.trim() : '';
      if (item?.id && name) {
        categoryIdByName.set(name.toLowerCase(), item.id);
        categoryNames.push(name);
      }
    }
  } catch {
    // Kategorikoppling är bonus — fall tillbaka tyst om getList misslyckas
  }

  return { categoryIdByName, categoryNames };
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
    const body = (await req.json()) as OurGroceriesBody;
    const action = body.action ?? 'lists';

    const { data: profile } = await adminClient
      .from('profiles')
      .select('is_super_admin, active_household_id')
      .eq('user_id', user.id)
      .maybeSingle();

    const isSuperAdmin = Boolean(profile?.is_super_admin);
    let householdId =
      (body.householdId ?? '').trim() ||
      (profile?.active_household_id as string | null | undefined) ||
      '';

    if (!householdId) {
      const { data: firstMem } = await adminClient
        .from('household_members')
        .select('household_id')
        .eq('user_id', user.id)
        .order('joined_at', { ascending: true })
        .limit(1)
        .maybeSingle();
      householdId = (firstMem?.household_id as string | undefined) ?? '';
    }

    if (!householdId) {
      return jsonResponse(
        { configured: false, error: 'Du tillhör ingen kokbok ännu.' },
        403
      );
    }

    if (!isSuperAdmin) {
      const { data: mem } = await adminClient
        .from('household_members')
        .select('household_id')
        .eq('household_id', householdId)
        .eq('user_id', user.id)
        .maybeSingle();
      if (!mem) {
        return jsonResponse(
          { configured: false, error: 'Du har inte åtkomst till den här kokboken.' },
          403
        );
      }
    }

    const { data: hh } = await adminClient
      .from('households')
      .select('settings')
      .eq('id', householdId)
      .maybeSingle();

    const hhSettings =
      hh?.settings && typeof hh.settings === 'object'
        ? (hh.settings as Record<string, unknown>)
        : {};

    if (!hhSettings.ourgroceries_enabled) {
      return jsonResponse(
        {
          configured: false,
          error: 'OurGroceries är inte aktiverat för den här kokboken.',
        },
        403
      );
    }

    const defaultListName =
      typeof hhSettings.ourgroceries_default_list === 'string' &&
      hhSettings.ourgroceries_default_list.trim()
        ? hhSettings.ourgroceries_default_list.trim()
        : DEFAULT_LIST_NAME;

    const ogEmail = (
      Deno.env.get('OURGROCERIES_EMAIL') ||
      Deno.env.get('OUR_GROCERIES_EMAIL') ||
      ''
    ).trim();
    const ogPassword =
      Deno.env.get('OURGROCERIES_PASSWORD') ||
      Deno.env.get('OUR_GROCERIES_PASSWORD') ||
      Deno.env.get('OURGROCERIES_PASSW') ||
      '';

    if (!ogEmail || !ogPassword) {
      const missing = [
        !ogEmail ? 'OURGROCERIES_EMAIL' : null,
        !ogPassword ? 'OURGROCERIES_PASSWORD' : null,
      ]
        .filter(Boolean)
        .join(' och ');
      return jsonResponse(
        {
          configured: false,
          error: `OurGroceries är inte kopplat än. Saknar ${missing} under Edge Function Secrets i Supabase-panelen.`,
        },
        400
      );
    }

    const { cookie, teamId, categoryListId } = await signInOurGroceries(
      ogEmail,
      ogPassword
    );
    const [overview, categoryInfo] = await Promise.all([
      callOurGroceriesApi<{ shoppingLists?: RawShoppingList[] }>(
        cookie,
        teamId,
        'getOverview'
      ),
      loadCategoryMap(cookie, teamId, categoryListId),
    ]);

    const lists = (overview.shoppingLists ?? [])
      .filter((l) => l && typeof l.id === 'string' && typeof l.name === 'string')
      .map((l) => ({ id: l.id, name: l.name }));

    if (action === 'lists') {
      return jsonResponse({
        configured: true,
        defaultListName,
        lists,
        categories: categoryInfo.categoryNames,
      });
    }

    if (action === 'send') {
      const normalizedItems = (body.items ?? [])
        .map((raw) => {
          if (typeof raw === 'string') {
            return { value: raw.trim(), category: null as string | null };
          }
          return {
            value: String(raw?.value ?? '').trim(),
            category: raw?.category ? String(raw.category).trim() : null,
          };
        })
        .filter((entry) => entry.value.length > 0);

      if (normalizedItems.length === 0) {
        return jsonResponse({ error: 'Inga varor att skicka.' }, 400);
      }

      const requestedId = body.listId?.trim();
      const requestedName = (body.listName ?? defaultListName).trim().toLowerCase();

      const target =
        (requestedId ? lists.find((l) => l.id === requestedId) : undefined) ??
        lists.find((l) => l.name.trim().toLowerCase() === requestedName);

      if (!target) {
        const available = lists.map((l) => l.name).join(', ') || 'inga listor hittades';
        return jsonResponse(
          {
            error: `Hittade inte listan "${body.listName ?? defaultListName}" i OurGroceries. Tillgängliga listor: ${available}.`,
          },
          400
        );
      }

      let categorizedCount = 0;
      const insertPayload = normalizedItems.map((entry) => {
        const catId = entry.category
          ? categoryInfo.categoryIdByName.get(entry.category.toLowerCase())
          : undefined;
        if (catId) {
          categorizedCount += 1;
          return {
            listId: target.id,
            value: entry.value,
            categoryId: catId,
          };
        }
        return {
          listId: target.id,
          value: entry.value,
        };
      });

      await callOurGroceriesApi(cookie, teamId, 'insertItems', {
        items: insertPayload,
      });

      return jsonResponse({
        addedCount: normalizedItems.length,
        categorizedCount,
        listId: target.id,
        listName: target.name,
        lists,
      });
    }

    return jsonResponse({ error: 'Ogiltig åtgärd för OurGroceries.' }, 400);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Kunde inte kommunicera med OurGroceries.';
    return jsonResponse({ error: message }, 400);
  }
});
