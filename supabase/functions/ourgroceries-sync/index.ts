// Supabase Edge Function: ourgroceries-sync
// Körs enbart på servern (Deno). Lagrar per-kokbok OurGroceries-inloggning krypterat med AES-256-GCM
// i public.household_integrations (endast åtkomlig via service_role).

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const OURGROCERIES_BASE = 'https://www.ourgroceries.com';
const DEFAULT_LIST_NAME = 'Handla';
const DEFAULT_HOUSEHOLD_ID = '00000000-0000-4000-8000-000000000001';

type IncomingItem = string | { value: string; category?: string | null };

interface OurGroceriesBody {
  action?: 'status' | 'save_credentials' | 'disconnect' | 'lists' | 'send';
  householdId?: string;
  email?: string;
  password?: string;
  defaultListName?: string;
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

interface StoredCredentials {
  email: string;
  password: string;
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function maskEmail(email: string): string {
  const clean = email.trim().toLowerCase();
  const atIdx = clean.indexOf('@');
  if (atIdx <= 0) return '***';
  const local = clean.slice(0, atIdx);
  const domain = clean.slice(atIdx + 1);
  if (local.length <= 2) {
    return `${local.slice(0, 1)}***@${domain}`;
  }
  return `${local.slice(0, 2)}***@${domain}`;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(input: string): Uint8Array {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const binary = atob(padded + '='.repeat(padLen));
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

async function deriveEncryptionKey(): Promise<CryptoKey> {
  const rawSecret =
    Deno.env.get('INTEGRATIONS_ENCRYPTION_KEY') ||
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ||
    '';
  if (!rawSecret) {
    throw new Error('Saknar krypteringsnyckel på servern.');
  }
  const encoder = new TextEncoder();
  const hashBuffer = await crypto.subtle.digest(
    'SHA-256',
    encoder.encode(`baards-integrations-v1:${rawSecret}`)
  );
  return crypto.subtle.importKey(
    'raw',
    hashBuffer,
    { name: 'AES-GCM' },
    false,
    ['encrypt', 'decrypt']
  );
}

async function encryptJson(obj: unknown): Promise<string> {
  const key = await deriveEncryptionKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(JSON.stringify(obj));
  const cipherBuffer = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    encoded
  );
  return `v1:${toBase64Url(iv)}:${toBase64Url(new Uint8Array(cipherBuffer))}`;
}

async function decryptJson<T>(packed: string): Promise<T> {
  const parts = packed.split(':');
  if (parts.length !== 3 || parts[0] !== 'v1') {
    throw new Error('Ogiltigt format på sparade OurGroceries-uppgifter.');
  }
  const key = await deriveEncryptionKey();
  const iv = fromBase64Url(parts[1]);
  const cipherBytes = fromBase64Url(parts[2]);
  const plainBuffer = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv },
    key,
    cipherBytes
  );
  return JSON.parse(new TextDecoder().decode(plainBuffer)) as T;
}

function getEnvFallbackCredentials(householdId: string): StoredCredentials | null {
  if (householdId !== DEFAULT_HOUSEHOLD_ID) return null;
  const email = (
    Deno.env.get('OURGROCERIES_EMAIL') ||
    Deno.env.get('OUR_GROCERIES_EMAIL') ||
    ''
  ).trim();
  const password =
    Deno.env.get('OURGROCERIES_PASSWORD') ||
    Deno.env.get('OUR_GROCERIES_PASSWORD') ||
    Deno.env.get('OURGROCERIES_PASSW') ||
    '';
  if (!email || !password) return null;
  return { email, password };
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
      `Kunde inte logga in på OurGroceries (HTTP ${signInRes.status}${detail ? `: ${detail}` : ''}). Kontrollera e-postadress och lösenord.`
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
    throw new Error('Kunde inte läsa teamId från OurGroceries.');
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

    const { data: mem } = await adminClient
      .from('household_members')
      .select('household_id, role')
      .eq('household_id', householdId)
      .eq('user_id', user.id)
      .maybeSingle();

    if (!isSuperAdmin && !mem) {
      return jsonResponse(
        { configured: false, error: 'Du har inte åtkomst till den här kokboken.' },
        403
      );
    }

    const isOwner = isSuperAdmin || mem?.role === 'owner';

    const { data: hh } = await adminClient
      .from('households')
      .select('settings')
      .eq('id', householdId)
      .maybeSingle();

    const hhSettings =
      hh?.settings && typeof hh.settings === 'object'
        ? { ...(hh.settings as Record<string, unknown>) }
        : {};

    const settingsDefaultList =
      typeof hhSettings.ourgroceries_default_list === 'string' &&
      hhSettings.ourgroceries_default_list.trim()
        ? hhSettings.ourgroceries_default_list.trim()
        : householdId === DEFAULT_HOUSEHOLD_ID
          ? DEFAULT_LIST_NAME
          : '';

    if (action === 'status') {
      const { data: intRow } = await adminClient
        .from('household_integrations')
        .select('account_label, default_list_name')
        .eq('household_id', householdId)
        .eq('provider', 'ourgroceries')
        .maybeSingle();

      if (intRow) {
        return jsonResponse({
          configured: true,
          source: 'household',
          accountLabel: intRow.account_label as string,
          defaultListName:
            (intRow.default_list_name as string | null) || settingsDefaultList,
          ourgroceriesEnabled: Boolean(hhSettings.ourgroceries_enabled),
        });
      }

      const envFallback = getEnvFallbackCredentials(householdId);
      if (envFallback) {
        return jsonResponse({
          configured: true,
          source: 'env',
          accountLabel: maskEmail(envFallback.email),
          defaultListName: settingsDefaultList,
          ourgroceriesEnabled: Boolean(hhSettings.ourgroceries_enabled),
        });
      }

      return jsonResponse({
        configured: false,
        source: 'none',
        accountLabel: null,
        defaultListName: settingsDefaultList,
        ourgroceriesEnabled: Boolean(hhSettings.ourgroceries_enabled),
      });
    }

    if (action === 'save_credentials') {
      if (!isOwner) {
        return jsonResponse(
          { error: 'Endast kokbokens ägare kan ändra OurGroceries-inloggningen.' },
          403
        );
      }

      const email = (body.email ?? '').trim().toLowerCase();
      const password = (body.password ?? '').replace(/[\r\n]+/g, '');
      if (!email || !email.includes('@')) {
        return jsonResponse(
          { error: 'Ange en giltig e-postadress för OurGroceries.' },
          400
        );
      }
      if (!password) {
        return jsonResponse(
          { error: 'Ange lösenordet för OurGroceries.' },
          400
        );
      }

      // Testa inloggningen live innan vi sparar
      const { cookie, teamId } = await signInOurGroceries(email, password);
      const overview = await callOurGroceriesApi<{
        shoppingLists?: RawShoppingList[];
      }>(cookie, teamId, 'getOverview');

      const lists = (overview.shoppingLists ?? [])
        .filter((l) => l && typeof l.id === 'string' && typeof l.name === 'string')
        .map((l) => ({ id: l.id, name: l.name }));

      const requestedDefault = (body.defaultListName ?? '').trim();
      const handlaMatch =
        householdId === DEFAULT_HOUSEHOLD_ID
          ? lists.find(
              (l) => l.name.trim().toLowerCase() === DEFAULT_LIST_NAME.toLowerCase()
            )
          : undefined;
      const resolvedDefaultList =
        requestedDefault || handlaMatch?.name || lists[0]?.name || '';

      const encrypted = await encryptJson({ email, password });
      const accountLabel = maskEmail(email);
      const now = new Date().toISOString();

      const { error: upsertErr } = await adminClient
        .from('household_integrations')
        .upsert(
          {
            household_id: householdId,
            provider: 'ourgroceries',
            account_label: accountLabel,
            encrypted_credentials: encrypted,
            default_list_name: resolvedDefaultList || null,
            updated_by: user.id,
            updated_at: now,
          },
          { onConflict: 'household_id,provider' }
        );

      if (upsertErr) {
        return jsonResponse(
          { error: `Kunde inte spara inloggningen: ${upsertErr.message}` },
          500
        );
      }

      const nextSettings: Record<string, unknown> = {
        ...hhSettings,
        ourgroceries_enabled: true,
      };
      if (resolvedDefaultList) {
        nextSettings.ourgroceries_default_list = resolvedDefaultList;
      } else {
        delete nextSettings.ourgroceries_default_list;
      }
      await adminClient
        .from('households')
        .update({ settings: nextSettings, updated_at: now })
        .eq('id', householdId);

      return jsonResponse({
        ok: true,
        configured: true,
        source: 'household',
        accountLabel,
        defaultListName: resolvedDefaultList,
        lists,
      });
    }

    if (action === 'disconnect') {
      if (!isOwner) {
        return jsonResponse(
          { error: 'Endast kokbokens ägare kan koppla bort OurGroceries.' },
          403
        );
      }

      await adminClient
        .from('household_integrations')
        .delete()
        .eq('household_id', householdId)
        .eq('provider', 'ourgroceries');

      const nextSettings = {
        ...hhSettings,
        ourgroceries_enabled: false,
      };
      await adminClient
        .from('households')
        .update({ settings: nextSettings, updated_at: new Date().toISOString() })
        .eq('id', householdId);

      return jsonResponse({ ok: true, configured: false });
    }

    if (!hhSettings.ourgroceries_enabled) {
      return jsonResponse(
        {
          configured: false,
          error: 'OurGroceries är inte aktiverat för den här kokboken.',
        },
        403
      );
    }

    // Lös inloggningsuppgifter: först från databasen, annars env-secrets för Familjen Baard
    let creds: StoredCredentials | null = null;
    let defaultListName = settingsDefaultList;

    const { data: intRow } = await adminClient
      .from('household_integrations')
      .select('encrypted_credentials, default_list_name')
      .eq('household_id', householdId)
      .eq('provider', 'ourgroceries')
      .maybeSingle();

    if (intRow?.encrypted_credentials) {
      creds = await decryptJson<StoredCredentials>(
        intRow.encrypted_credentials as string
      );
      if (intRow.default_list_name) {
        defaultListName = intRow.default_list_name as string;
      }
    } else {
      creds = getEnvFallbackCredentials(householdId);
    }

    if (!creds?.email || !creds?.password) {
      return jsonResponse(
        {
          configured: false,
          error:
            'OurGroceries är inte kopplat än. Gå till Mer → OurGroceries och ange e-post och lösenord.',
        },
        400
      );
    }

    const { cookie, teamId, categoryListId } = await signInOurGroceries(
      creds.email,
      creds.password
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
        (requestedName
          ? lists.find((l) => l.name.trim().toLowerCase() === requestedName)
          : lists[0]);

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
