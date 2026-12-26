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
