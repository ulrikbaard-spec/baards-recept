import { isSupabaseConfigured, supabase } from '@/services/supabase';

export interface MonthlyAiUsage {
  totalImports: number;
  aiCalls: number;
  estimatedCostSek: number;
}

export async function fetchMonthlyAiUsage(
  householdId?: string | null
): Promise<MonthlyAiUsage | null> {
  if (!isSupabaseConfigured || !supabase) return null;

  const now = new Date();
  const monthStart = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)
  ).toISOString();

  let query = supabase
    .from('ai_usage')
    .select('used_ai, estimated_cost_sek')
    .gte('created_at', monthStart);

  if (householdId) {
    query = query.eq('household_id', householdId);
  }

  const { data, error } = await query;

  if (error || !data) return null;

  let aiCalls = 0;
  let estimatedCostSek = 0;

  for (const row of data as Array<{
    used_ai: boolean;
    estimated_cost_sek: number | null;
  }>) {
    if (row.used_ai) aiCalls += 1;
    estimatedCostSek += Number(row.estimated_cost_sek ?? 0);
  }

  return {
    totalImports: data.length,
    aiCalls,
    estimatedCostSek: Math.round(estimatedCostSek * 100) / 100,
  };
}
