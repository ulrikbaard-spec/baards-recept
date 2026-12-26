import {
  DEFAULT_OURGROCERIES_LIST_NAME,
  type OurGroceriesList,
} from '@/lib/ourGroceries';
import { isSupabaseConfigured, supabase } from '@/services/supabase';

export interface OurGroceriesSendItemInput {
  value: string;
  category?: string | null;
}

interface EdgeListsResponse {
  configured?: boolean;
  defaultListName?: string;
  lists?: OurGroceriesList[];
  categories?: string[];
  error?: string;
}

interface EdgeSendResponse {
  addedCount: number;
  categorizedCount?: number;
  listId: string;
  listName: string;
  lists: OurGroceriesList[];
  error?: string;
}

async function extractEdgeErrorPayload(error: unknown): Promise<{
  configured?: boolean;
  message: string;
}> {
  const errObj = error as { message?: string; context?: unknown };
  if (errObj?.context instanceof Response) {
    try {
      const parsed = (await errObj.context.clone().json()) as {
        configured?: boolean;
        error?: string;
      };
      if (parsed?.error) {
        return {
          configured: parsed.configured,
          message: parsed.error,
        };
      }
    } catch {
      // Ignorera om svaret inte är JSON
    }
  }
  return {
    message: errObj?.message || 'Kunde inte kontakta OurGroceries.',
  };
}

export interface OurGroceriesConnectionStatus {
  configured: boolean;
  source: 'household' | 'env' | 'none';
  accountLabel: string | null;
  defaultListName: string;
  ourgroceriesEnabled: boolean;
}

export async function fetchOurGroceriesStatus(
  householdId?: string | null
): Promise<OurGroceriesConnectionStatus> {
  if (!isSupabaseConfigured || !supabase) {
    return {
      configured: false,
      source: 'none',
      accountLabel: null,
      defaultListName: DEFAULT_OURGROCERIES_LIST_NAME,
      ourgroceriesEnabled: false,
    };
  }

  const { data, error } = await supabase.functions.invoke<
    Partial<OurGroceriesConnectionStatus> & { error?: string }
  >('ourgroceries-sync', {
    body: { action: 'status', householdId: householdId ?? undefined },
  });

  if (error || !data) {
    return {
      configured: false,
      source: 'none',
      accountLabel: null,
      defaultListName: DEFAULT_OURGROCERIES_LIST_NAME,
      ourgroceriesEnabled: false,
    };
  }

  return {
    configured: Boolean(data.configured),
    source: data.source ?? 'none',
    accountLabel: data.accountLabel ?? null,
    defaultListName: data.defaultListName || DEFAULT_OURGROCERIES_LIST_NAME,
    ourgroceriesEnabled: Boolean(data.ourgroceriesEnabled),
  };
}

export async function saveOurGroceriesCredentials(params: {
  householdId?: string | null;
  email: string;
  password: string;
  defaultListName?: string;
}): Promise<{
  ok: true;
  accountLabel: string;
  defaultListName: string;
  lists: OurGroceriesList[];
}> {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('Supabase krävs för att koppla OurGroceries.');
  }

  const { data, error } = await supabase.functions.invoke<{
    ok?: boolean;
    accountLabel?: string;
    defaultListName?: string;
    lists?: OurGroceriesList[];
    error?: string;
  }>('ourgroceries-sync', {
    body: {
      action: 'save_credentials',
      householdId: params.householdId ?? undefined,
      email: params.email.trim(),
      password: params.password,
      defaultListName: params.defaultListName?.trim() || undefined,
    },
  });

  if (error) {
    const parsed = await extractEdgeErrorPayload(error);
    throw new Error(parsed.message);
  }

  if (!data?.ok) {
    throw new Error(data?.error || 'Kunde inte spara OurGroceries-inloggningen.');
  }

  return {
    ok: true,
    accountLabel: data.accountLabel ?? '',
    defaultListName: data.defaultListName || DEFAULT_OURGROCERIES_LIST_NAME,
    lists: Array.isArray(data.lists) ? data.lists : [],
  };
}

export async function disconnectOurGroceries(
  householdId?: string | null
): Promise<void> {
  if (!isSupabaseConfigured || !supabase) return;

  const { error } = await supabase.functions.invoke('ourgroceries-sync', {
    body: { action: 'disconnect', householdId: householdId ?? undefined },
  });

  if (error) {
    const parsed = await extractEdgeErrorPayload(error);
    throw new Error(parsed.message);
  }
}

export async function fetchOurGroceriesLists(
  householdId?: string | null
): Promise<{
  configured: boolean;
  lists: OurGroceriesList[];
  categories: string[];
  error?: string;
}> {
  if (!isSupabaseConfigured || !supabase) {
    return {
      configured: false,
      lists: [],
      categories: [],
      error: 'Supabase krävs för direktkoppling till OurGroceries.',
    };
  }

  const { data, error } = await supabase.functions.invoke<EdgeListsResponse>(
    'ourgroceries-sync',
    {
      body: { action: 'lists', householdId: householdId ?? undefined },
    }
  );

  if (error) {
    const parsed = await extractEdgeErrorPayload(error);
    return {
      configured: parsed.configured ?? false,
      lists: [],
      categories: [],
      error: parsed.message,
    };
  }

  if (!data || data.error) {
    return {
      configured: data?.configured ?? false,
      lists: data?.lists ?? [],
      categories: data?.categories ?? [],
      error: data?.error,
    };
  }

  return {
    configured: Boolean(data.configured ?? true),
    lists: Array.isArray(data.lists) ? data.lists : [],
    categories: Array.isArray(data.categories) ? data.categories : [],
  };
}

export async function sendToOurGroceries(params: {
  items: Array<string | OurGroceriesSendItemInput>;
  householdId?: string | null;
  listId?: string;
  listName?: string;
}): Promise<{
  addedCount: number;
  categorizedCount: number;
  listId: string;
  listName: string;
  lists: OurGroceriesList[];
}> {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('Supabase krävs för att skicka direkt till OurGroceries.');
  }

  const { data, error } = await supabase.functions.invoke<EdgeSendResponse>(
    'ourgroceries-sync',
    {
      body: {
        action: 'send',
        householdId: params.householdId ?? undefined,
        items: params.items,
        listId: params.listId,
        listName: params.listName?.trim() || DEFAULT_OURGROCERIES_LIST_NAME,
      },
    }
  );

  if (error) {
    const parsed = await extractEdgeErrorPayload(error);
    throw new Error(parsed.message);
  }

  if (!data || data.error) {
    throw new Error(data?.error || 'Kunde inte skicka till OurGroceries.');
  }

  return {
    addedCount: data.addedCount,
    categorizedCount: Number(data.categorizedCount ?? 0),
    listId: data.listId,
    listName: data.listName,
    lists: Array.isArray(data.lists) ? data.lists : [],
  };
}
