// Supabase Edge Function: ourgroceries-sync
// Körs enbart på servern (Deno). OURGROCERIES_EMAIL & OURGROCERIES_PASSWORD läses endast via Deno.env.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const OURGROCERIES_BASE = 'https://www.ourgroceries.com';
const DEFAULT_LIST_NAME = 'Handla';

interface OurGroceriesBody {
  action?: 'lists' | 'send';
  listId?: string;
  listName?: string;
  items?: string[];
}

interface RawShoppingList {
  id: string;
  name: string;
  listType?: string;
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

  return { cookie, teamId: teamMatch[1] };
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
    const { data: allowed } = await adminClient
      .from('allowed_users')
      .select('email')
      .eq('email', email)
      .maybeSingle();

    if (!allowed) {
      return jsonResponse({ error: 'Den här e-postadressen saknar behörighet.' }, 403);
    }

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

    const body = (await req.json()) as OurGroceriesBody;
    const action = body.action ?? 'lists';

    const { cookie, teamId } = await signInOurGroceries(ogEmail, ogPassword);
    const overview = await callOurGroceriesApi<{
      shoppingLists?: RawShoppingList[];
    }>(cookie, teamId, 'getOverview');

    const lists = (overview.shoppingLists ?? [])
      .filter((l) => l && typeof l.id === 'string' && typeof l.name === 'string')
      .map((l) => ({ id: l.id, name: l.name }));

    if (action === 'lists') {
      return jsonResponse({
        configured: true,
        defaultListName: DEFAULT_LIST_NAME,
        lists,
      });
    }

    if (action === 'send') {
      const cleanItems = (body.items ?? [])
        .map((item) => String(item ?? '').trim())
        .filter(Boolean);

      if (cleanItems.length === 0) {
        return jsonResponse({ error: 'Inga varor att skicka.' }, 400);
      }

      const requestedId = body.listId?.trim();
      const requestedName = (body.listName ?? DEFAULT_LIST_NAME).trim().toLowerCase();

      const target =
        (requestedId ? lists.find((l) => l.id === requestedId) : undefined) ??
        lists.find((l) => l.name.trim().toLowerCase() === requestedName);

      if (!target) {
        const available = lists.map((l) => l.name).join(', ') || 'inga listor hittades';
        return jsonResponse(
          {
            error: `Hittade inte listan "${body.listName ?? DEFAULT_LIST_NAME}" i OurGroceries. Tillgängliga listor: ${available}.`,
          },
          400
        );
      }

      await callOurGroceriesApi(cookie, teamId, 'insertItems', {
        items: cleanItems.map((value) => ({
          listId: target.id,
          value,
        })),
      });

      return jsonResponse({
        addedCount: cleanItems.length,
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
