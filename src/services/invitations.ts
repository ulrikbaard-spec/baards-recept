import { supabase } from '@/services/supabase';

export interface InviteInspection {
  valid: boolean;
  householdName?: string;
  role?: 'owner' | 'member';
  invitedEmail?: string | null;
  expiresAt?: string;
  code?: string;
  error?: string;
}

export interface AcceptInviteResult {
  ok: boolean;
  email?: string;
  householdId?: string;
  householdName?: string;
  joinedAsExisting?: boolean;
  code?: string;
  error?: string;
}

async function extractFunctionError(error: unknown): Promise<{
  message: string;
  code?: string;
}> {
  const ctx = (error as { context?: unknown })?.context;
  if (ctx instanceof Response) {
    try {
      const parsed = (await ctx.clone().json()) as {
        error?: string;
        code?: string;
      };
      if (parsed?.error) {
        return { message: parsed.error, code: parsed.code };
      }
    } catch {
      // Ignorera om svaret inte är JSON
    }
  }
  return {
    message:
      error instanceof Error
        ? error.message
        : 'Kunde inte hantera inbjudan just nu.',
  };
}

export async function inspectInvite(token: string): Promise<InviteInspection> {
  if (!supabase) {
    return {
      valid: false,
      error: 'Inbjudningslänkar kräver anslutning till Supabase.',
    };
  }
  const { data, error } = await supabase.functions.invoke<InviteInspection>(
    'accept-invite',
    {
      body: { action: 'inspect', token },
    }
  );
  if (error) {
    const parsed = await extractFunctionError(error);
    return { valid: false, code: parsed.code, error: parsed.message };
  }
  return data ?? { valid: false, error: 'Inbjudningslänken hittades inte.' };
}

export async function acceptInvite(params: {
  token: string;
  email?: string;
  displayName?: string;
  password?: string;
}): Promise<AcceptInviteResult> {
  if (!supabase) {
    return {
      ok: false,
      error: 'Inbjudningslänkar kräver anslutning till Supabase.',
    };
  }
  const { data, error } = await supabase.functions.invoke<AcceptInviteResult>(
    'accept-invite',
    {
      body: {
        action: 'accept',
        token: params.token,
        email: params.email,
        displayName: params.displayName,
        password: params.password,
      },
    }
  );
  if (error) {
    const parsed = await extractFunctionError(error);
    return { ok: false, code: parsed.code, error: parsed.message };
  }
  if (!data?.ok) {
    return {
      ok: false,
      code: data?.code,
      error: data?.error || 'Kunde inte acceptera inbjudan.',
    };
  }
  return data;
}
