// Supabase Edge Function: accept-invite
// Publik endpoint (verify_jwt: false) som validerar en unik inbjudningstoken
// och låter antingen en ny användare skapa konto eller en inloggad användare gå med.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const AVATAR_COLORS = [
  '#E6D6C7',
  '#D8E3D5',
  '#DFD8E8',
  '#F0DFD3',
  '#D6E1E8',
  '#ECE2CC',
];

function pickAvatarBg(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

interface AcceptInviteBody {
  action?: 'inspect' | 'accept';
  token?: string;
  email?: string;
  displayName?: string;
  password?: string;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    const adminClient = createClient(supabaseUrl, serviceRoleKey);

    const body = (await req.json()) as AcceptInviteBody;
    const action = body.action ?? 'inspect';
    const token = (body.token ?? '').trim();

    if (!token || token.length < 16) {
      return jsonResponse({ error: 'Ogiltig inbjudningslänk.' }, 400);
    }

    const { data: invite, error: invErr } = await adminClient
      .from('household_invitations')
      .select('id, household_id, email, role, expires_at, accepted_at, households(name)')
      .eq('token', token)
      .maybeSingle();

    if (invErr || !invite) {
      return jsonResponse({ valid: false, error: 'Inbjudningslänken hittades inte.' }, 404);
    }

    const householdRow = Array.isArray(invite.households)
      ? invite.households[0]
      : invite.households;
    const householdName =
      (householdRow as { name?: string } | null)?.name ?? 'Kokbok';

    if (invite.accepted_at) {
      return jsonResponse(
        {
          valid: false,
          code: 'ALREADY_USED',
          error: 'Den här inbjudningslänken har redan använts.',
        },
        400
      );
    }

    if (new Date(invite.expires_at).getTime() < Date.now()) {
      return jsonResponse(
        {
          valid: false,
          code: 'EXPIRED',
          error: 'Den här inbjudningslänken har gått ut. Be ägaren om en ny länk.',
        },
        400
      );
    }

    if (action === 'inspect') {
      return jsonResponse({
        valid: true,
        householdName,
        role: invite.role,
        invitedEmail: invite.email ?? null,
        expiresAt: invite.expires_at,
      });
    }

    if (action === 'accept') {
      // Kolla om anroparen redan är inloggad med giltig session
      const authHeader = req.headers.get('Authorization') ?? '';
      let existingUser: { id: string; email: string; name: string } | null = null;

      if (authHeader.toLowerCase().startsWith('bearer ')) {
        const userClient = createClient(supabaseUrl, anonKey, {
          global: { headers: { Authorization: authHeader } },
        });
        const { data } = await userClient.auth.getUser();
        if (data.user?.id && data.user.email) {
          const { data: prof } = await adminClient
            .from('profiles')
            .select('display_name')
            .eq('user_id', data.user.id)
            .maybeSingle();
          existingUser = {
            id: data.user.id,
            email: data.user.email.toLowerCase(),
            name:
              (prof?.display_name as string | undefined) ||
              (data.user.user_metadata?.display_name as string | undefined) ||
              data.user.email.split('@')[0],
          };
        }
      }

      if (existingUser) {
        if (invite.email && invite.email.toLowerCase() !== existingUser.email) {
          return jsonResponse(
            {
              error: `Den här inbjudan är låst till ${invite.email}. Logga ut och öppna länken igen.`,
            },
            403
          );
        }

        await adminClient.from('household_members').upsert(
          {
            household_id: invite.household_id,
            user_id: existingUser.id,
            role: invite.role,
            display_name: existingUser.name,
            avatar_bg: pickAvatarBg(existingUser.email),
          },
          { onConflict: 'household_id,user_id' }
        );

        await adminClient
          .from('profiles')
          .update({
            active_household_id: invite.household_id,
            updated_at: new Date().toISOString(),
          })
          .eq('user_id', existingUser.id);

        await adminClient
          .from('household_invitations')
          .update({
            accepted_at: new Date().toISOString(),
            accepted_by: existingUser.id,
          })
          .eq('id', invite.id);

        return jsonResponse({
          ok: true,
          householdId: invite.household_id,
          householdName,
          joinedAsExisting: true,
        });
      }

      // Ny användare som registrerar sig via inbjudan
      const email = (invite.email || body.email || '').trim().toLowerCase();
      const displayName = (body.displayName ?? '').trim();
      const password = body.password ?? '';

      if (!email || !email.includes('@')) {
        return jsonResponse({ error: 'Fyll i en giltig e-postadress.' }, 400);
      }
      if (displayName.length < 1 || displayName.length > 60) {
        return jsonResponse({ error: 'Fyll i ditt namn.' }, 400);
      }
      if (password.length < 6) {
        return jsonResponse(
          { error: 'Lösenordet måste vara minst 6 tecken.' },
          400
        );
      }

      const { data: created, error: createErr } =
        await adminClient.auth.admin.createUser({
          email,
          password,
          email_confirm: true,
          user_metadata: { display_name: displayName },
        });

      if (createErr || !created.user) {
        const errMsg = createErr?.message?.toLowerCase() ?? '';
        if (errMsg.includes('already') || errMsg.includes('exists') || errMsg.includes('registered')) {
          return jsonResponse(
            {
              code: 'EXISTING_USER',
              error:
                'Det finns redan ett konto med den här e-postadressen. Logga in först så läggs du till direkt.',
            },
            409
          );
        }
        return jsonResponse(
          { error: createErr?.message || 'Kunde inte skapa kontot.' },
          400
        );
      }

      const newUserId = created.user.id;

      await adminClient.from('profiles').upsert(
        {
          user_id: newUserId,
          email,
          display_name: displayName,
          active_household_id: invite.household_id,
          must_change_password: false,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id' }
      );

      await adminClient.from('household_members').upsert(
        {
          household_id: invite.household_id,
          user_id: newUserId,
          role: invite.role,
          display_name: displayName,
          avatar_bg: pickAvatarBg(email),
        },
        { onConflict: 'household_id,user_id' }
      );

      await adminClient
        .from('household_invitations')
        .update({
          accepted_at: new Date().toISOString(),
          accepted_by: newUserId,
        })
        .eq('id', invite.id);

      return jsonResponse({
        ok: true,
        email,
        householdId: invite.household_id,
        householdName,
        joinedAsExisting: false,
      });
    }

    return jsonResponse({ error: 'Ogiltig åtgärd.' }, 400);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Ett oväntat fel uppstod.';
    return jsonResponse({ error: message }, 400);
  }
});
