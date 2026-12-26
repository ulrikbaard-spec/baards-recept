// Supabase Edge Function: admin-manage
// Systemadmin-endpoint (verify_jwt: false — verifierar JWT och profiles.is_super_admin inuti funktionen).

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const DEFAULT_HOUSEHOLD_ID = '00000000-0000-4000-8000-000000000001';

const DEFAULT_AISLES = [
  'Frukt & grönt',
  'Kött & fisk',
  'Mejeri & ägg',
  'Bröd & bageri',
  'Skafferi',
  'Kryddor & såser',
  'Fryst',
  'Dryck',
  'Övrigt',
];

const DEFAULT_STAPLES = [
  'salt',
  'svartpeppar',
  'peppar',
  'vatten',
  'olivolja',
  'rapsolja',
  'smör',
  'vetemjöl',
  'socker',
  'strösocker',
];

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

interface AdminRequestBody {
  action?: string;
  email?: string;
  displayName?: string;
  password?: string;
  mustChangePassword?: boolean;
  userId?: string;
  banned?: boolean;
  householdId?: string;
  name?: string;
  ownerUserId?: string;
  role?: string;
  aiMonthlyLimit?: number;
  ourgroceriesEnabled?: boolean;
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

    // 1. Kräv giltig Bearer-token
    const authHeader = req.headers.get('Authorization') ?? '';
    if (!authHeader.toLowerCase().startsWith('bearer ')) {
      return jsonResponse({ error: 'Inloggning krävs.' }, 401);
    }

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userErr } = await userClient.auth.getUser();
    const caller = userData?.user;
    if (userErr || !caller?.id) {
      return jsonResponse({ error: 'Ogiltig session.' }, 401);
    }

    // 2. Kräv is_super_admin = true i profiles
    const { data: callerProfile, error: profErr } = await adminClient
      .from('profiles')
      .select('is_super_admin, email, display_name')
      .eq('user_id', caller.id)
      .maybeSingle();

    if (profErr || !callerProfile?.is_super_admin) {
      return jsonResponse(
        { error: 'Endast systemadministratör har åtkomst.' },
        403
      );
    }

    const body = (await req.json()) as AdminRequestBody;
    const action = (body.action ?? '').trim();

    if (action === 'overview') {
      const now = new Date();
      const monthStart = new Date(
        Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)
      ).toISOString();

      const [
        authUsersRes,
        profilesRes,
        householdsRes,
        membersRes,
        invitesRes,
        recipesRes,
        aiUsageRes,
      ] = await Promise.all([
        adminClient.auth.admin.listUsers({ page: 1, perPage: 200 }),
        adminClient
          .from('profiles')
          .select(
            'user_id, email, display_name, is_super_admin, active_household_id, must_change_password, created_at'
          ),
        adminClient
          .from('households')
          .select('id, name, created_by, settings, created_at, updated_at')
          .order('created_at', { ascending: true }),
        adminClient
          .from('household_members')
          .select('household_id, user_id, role, display_name, avatar_bg, joined_at'),
        adminClient
          .from('household_invitations')
          .select('id, household_id, email, token, role, expires_at, accepted_at, created_at')
          .is('accepted_at', null)
          .order('created_at', { ascending: false }),
        adminClient.from('recipes').select('id, household_id'),
        adminClient
          .from('ai_usage')
          .select('household_id, used_ai, estimated_cost_sek')
          .gte('created_at', monthStart),
      ]);

      if (authUsersRes.error) {
        return jsonResponse(
          { error: `Kunde inte hämta konton: ${authUsersRes.error.message}` },
          500
        );
      }

      const authUsers = authUsersRes.data?.users ?? [];
      const profiles = (profilesRes.data ?? []) as Array<{
        user_id: string;
        email: string;
        display_name: string | null;
        is_super_admin: boolean;
        active_household_id: string | null;
        must_change_password: boolean;
        created_at: string;
      }>;
      const householdsRaw = (householdsRes.data ?? []) as Array<{
        id: string;
        name: string;
        created_by: string | null;
        settings: Record<string, unknown> | null;
        created_at: string;
        updated_at: string;
      }>;
      const membersRaw = (membersRes.data ?? []) as Array<{
        household_id: string;
        user_id: string;
        role: string;
        display_name: string;
        avatar_bg: string;
        joined_at: string;
      }>;
      const invitesRaw = (invitesRes.data ?? []) as Array<{
        id: string;
        household_id: string;
        email: string | null;
        token: string;
        role: string;
        expires_at: string;
        accepted_at: string | null;
        created_at: string;
      }>;
      const recipesRaw = (recipesRes.data ?? []) as Array<{
        id: string;
        household_id: string;
      }>;
      const aiUsageRaw = (aiUsageRes.data ?? []) as Array<{
        household_id: string | null;
        used_ai: boolean;
        estimated_cost_sek: number | null;
      }>;

      const profileById = new Map(profiles.map((p) => [p.user_id, p]));
      const householdNameById = new Map(householdsRaw.map((h) => [h.id, h.name]));

      const membershipsByUser = new Map<
        string,
        Array<{ householdId: string; householdName: string; role: 'owner' | 'member' }>
      >();
      const memberCountByHousehold = new Map<string, number>();
      const ownerEmailsByHousehold = new Map<string, string[]>();

      for (const m of membersRaw) {
        const hhName = householdNameById.get(m.household_id) ?? 'Kokbok';
        const role: 'owner' | 'member' = m.role === 'owner' ? 'owner' : 'member';
        const list = membershipsByUser.get(m.user_id) ?? [];
        list.push({ householdId: m.household_id, householdName: hhName, role });
        membershipsByUser.set(m.user_id, list);

        memberCountByHousehold.set(
          m.household_id,
          (memberCountByHousehold.get(m.household_id) ?? 0) + 1
        );

        if (role === 'owner') {
          const email = profileById.get(m.user_id)?.email;
          if (email) {
            const owners = ownerEmailsByHousehold.get(m.household_id) ?? [];
            owners.push(email);
            ownerEmailsByHousehold.set(m.household_id, owners);
          }
        }
      }

      const recipeCountByHousehold = new Map<string, number>();
      for (const r of recipesRaw) {
        recipeCountByHousehold.set(
          r.household_id,
          (recipeCountByHousehold.get(r.household_id) ?? 0) + 1
        );
      }

      const aiCallsByHousehold = new Map<string, number>();
      const aiCostByHousehold = new Map<string, number>();
      let totalAiCallsThisMonth = 0;
      let totalAiCostSekThisMonth = 0;

      for (const a of aiUsageRaw) {
        const usedAi = Boolean(a.used_ai);
        const cost = Number(a.estimated_cost_sek ?? 0);
        if (usedAi) totalAiCallsThisMonth += 1;
        totalAiCostSekThisMonth += cost;
        if (a.household_id) {
          if (usedAi) {
            aiCallsByHousehold.set(
              a.household_id,
              (aiCallsByHousehold.get(a.household_id) ?? 0) + 1
            );
          }
          aiCostByHousehold.set(
            a.household_id,
            (aiCostByHousehold.get(a.household_id) ?? 0) + cost
          );
        }
      }

      const nowMs = Date.now();
      const activeInvitesByHousehold = new Map<
        string,
        Array<{
          id: string;
          email: string | null;
          token: string;
          role: 'owner' | 'member';
          expiresAt: string;
          createdAt: string;
        }>
      >();

      for (const inv of invitesRaw) {
        if (inv.accepted_at) continue;
        if (new Date(inv.expires_at).getTime() <= nowMs) continue;
        const list = activeInvitesByHousehold.get(inv.household_id) ?? [];
        list.push({
          id: inv.id,
          email: inv.email,
          token: inv.token,
          role: inv.role === 'owner' ? 'owner' : 'member',
          expiresAt: inv.expires_at,
          createdAt: inv.created_at,
        });
        activeInvitesByHousehold.set(inv.household_id, list);
      }

      const users = authUsers
        .map((u) => {
          const prof = profileById.get(u.id);
          const email = (prof?.email ?? u.email ?? '').toLowerCase();
          const metaName =
            typeof u.user_metadata?.display_name === 'string'
              ? u.user_metadata.display_name
              : undefined;
          const displayName =
            prof?.display_name?.trim() ||
            metaName?.trim() ||
            email.split('@')[0] ||
            'Användare';
          const bannedUntil =
            (u as { banned_until?: string | null }).banned_until ?? null;

          return {
            id: u.id,
            email,
            displayName,
            isSuperAdmin: Boolean(prof?.is_super_admin),
            mustChangePassword: Boolean(prof?.must_change_password),
            activeHouseholdId: prof?.active_household_id ?? null,
            createdAt: u.created_at ?? prof?.created_at ?? '',
            lastSignInAt: u.last_sign_in_at ?? null,
            bannedUntil,
            households: membershipsByUser.get(u.id) ?? [],
          };
        })
        .sort((a, b) => {
          if (a.isSuperAdmin !== b.isSuperAdmin) {
            return a.isSuperAdmin ? -1 : 1;
          }
          return a.email.localeCompare(b.email, 'sv');
        });

      const households = householdsRaw.map((h) => {
        const settings =
          h.settings && typeof h.settings === 'object' ? h.settings : {};
        const aiLimitRaw = settings.ai_monthly_limit;
        const aiMonthlyLimit =
          typeof aiLimitRaw === 'number' && Number.isFinite(aiLimitRaw)
            ? Math.round(aiLimitRaw)
            : null;
        const cost = aiCostByHousehold.get(h.id) ?? 0;

        return {
          id: h.id,
          name: h.name,
          createdAt: h.created_at,
          memberCount: memberCountByHousehold.get(h.id) ?? 0,
          recipeCount: recipeCountByHousehold.get(h.id) ?? 0,
          aiCallsThisMonth: aiCallsByHousehold.get(h.id) ?? 0,
          aiCostSekThisMonth: Math.round(cost * 100) / 100,
          aiMonthlyLimit,
          ourgroceriesEnabled: Boolean(settings.ourgroceries_enabled),
          ownerEmails: ownerEmailsByHousehold.get(h.id) ?? [],
          activeInvitations: activeInvitesByHousehold.get(h.id) ?? [],
        };
      });

      return jsonResponse({
        users,
        households,
        summary: {
          totalUsers: users.length,
          totalHouseholds: households.length,
          totalRecipes: recipesRaw.length,
          totalAiCallsThisMonth,
          totalAiCostSekThisMonth: Math.round(totalAiCostSekThisMonth * 100) / 100,
        },
      });
    }

    if (action === 'create_user') {
      const email = (body.email ?? '').trim().toLowerCase();
      const displayName = (body.displayName ?? '').trim();
      const password = body.password ?? '';
      const mustChangePassword = body.mustChangePassword !== false;
      const householdId = (body.householdId ?? '').trim() || null;
      const role: 'owner' | 'member' = body.role === 'owner' ? 'owner' : 'member';

      if (!email || !email.includes('@')) {
        return jsonResponse({ error: 'Ange en giltig e-postadress.' }, 400);
      }
      if (displayName.length < 1 || displayName.length > 60) {
        return jsonResponse({ error: 'Ange ett namn (1–60 tecken).' }, 400);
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
        return jsonResponse(
          { error: createErr?.message || 'Kunde inte skapa användaren.' },
          400
        );
      }

      const newUserId = created.user.id;
      await adminClient.from('profiles').upsert(
        {
          user_id: newUserId,
          email,
          display_name: displayName,
          must_change_password: mustChangePassword,
          active_household_id: householdId,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id' }
      );

      if (householdId) {
        await adminClient.from('household_members').upsert(
          {
            household_id: householdId,
            user_id: newUserId,
            role,
            display_name: displayName,
            avatar_bg: pickAvatarBg(email),
          },
          { onConflict: 'household_id,user_id' }
        );
      }

      return jsonResponse({ ok: true, userId: newUserId });
    }

    if (action === 'set_user_password') {
      const targetUserId = (body.userId ?? '').trim();
      const password = body.password ?? '';
      if (!targetUserId) {
        return jsonResponse({ error: 'Saknar userId.' }, 400);
      }
      if (password.length < 6) {
        return jsonResponse(
          { error: 'Lösenordet måste vara minst 6 tecken.' },
          400
        );
      }

      const { error: updErr } = await adminClient.auth.admin.updateUserById(
        targetUserId,
        { password }
      );
      if (updErr) {
        return jsonResponse({ error: updErr.message }, 400);
      }

      await adminClient
        .from('profiles')
        .update({
          must_change_password: Boolean(body.mustChangePassword),
          updated_at: new Date().toISOString(),
        })
        .eq('user_id', targetUserId);

      return jsonResponse({ ok: true });
    }

    if (action === 'toggle_user_ban') {
      const targetUserId = (body.userId ?? '').trim();
      if (!targetUserId) {
        return jsonResponse({ error: 'Saknar userId.' }, 400);
      }
      if (targetUserId === caller.id) {
        return jsonResponse(
          { error: 'Du kan inte stänga av ditt eget konto.' },
          400
        );
      }

      const { error: banErr } = await adminClient.auth.admin.updateUserById(
        targetUserId,
        { ban_duration: body.banned ? '876000h' : 'none' }
      );
      if (banErr) {
        return jsonResponse({ error: banErr.message }, 400);
      }

      return jsonResponse({ ok: true });
    }

    if (action === 'delete_user') {
      const targetUserId = (body.userId ?? '').trim();
      if (!targetUserId) {
        return jsonResponse({ error: 'Saknar userId.' }, 400);
      }
      if (targetUserId === caller.id) {
        return jsonResponse(
          { error: 'Du kan inte ta bort ditt eget konto.' },
          400
        );
      }

      const { data: targetProf } = await adminClient
        .from('profiles')
        .select('is_super_admin')
        .eq('user_id', targetUserId)
        .maybeSingle();

      if (targetProf?.is_super_admin) {
        return jsonResponse(
          { error: 'Kan inte ta bort ett systemadmin-konto.' },
          400
        );
      }

      const { error: delErr } =
        await adminClient.auth.admin.deleteUser(targetUserId);
      if (delErr) {
        return jsonResponse({ error: delErr.message }, 400);
      }

      return jsonResponse({ ok: true });
    }

    if (action === 'create_household') {
      const name = (body.name ?? '').trim();
      if (name.length < 1 || name.length > 80) {
        return jsonResponse(
          { error: 'Ange ett namn mellan 1 och 80 tecken.' },
          400
        );
      }

      const ownerUserId = (body.ownerUserId ?? '').trim() || caller.id;
      const aiMonthlyLimit = Math.max(
        1,
        Math.round(Number(body.aiMonthlyLimit ?? 50))
      );
      const settings = {
        shopping_aisles: DEFAULT_AISLES,
        pantry_staples: DEFAULT_STAPLES,
        ourgroceries_enabled: Boolean(body.ourgroceriesEnabled),
        ai_monthly_limit: Number.isFinite(aiMonthlyLimit) ? aiMonthlyLimit : 50,
      };

      const { data: created, error: hhErr } = await adminClient
        .from('households')
        .insert({
          name,
          created_by: ownerUserId,
          settings,
        })
        .select('id, name')
        .single();

      if (hhErr || !created) {
        return jsonResponse(
          { error: hhErr?.message || 'Kunde inte skapa kokboken.' },
          400
        );
      }

      const { data: ownerProf } = await adminClient
        .from('profiles')
        .select('email, display_name')
        .eq('user_id', ownerUserId)
        .maybeSingle();

      const ownerEmail = (ownerProf?.email ?? callerProfile.email ?? '').toLowerCase();
      const ownerName =
        ownerProf?.display_name?.trim() ||
        ownerEmail.split('@')[0] ||
        'Ägare';

      await adminClient.from('household_members').upsert(
        {
          household_id: created.id,
          user_id: ownerUserId,
          role: 'owner',
          display_name: ownerName,
          avatar_bg: pickAvatarBg(ownerEmail || ownerUserId),
        },
        { onConflict: 'household_id,user_id' }
      );

      return jsonResponse({ ok: true, household: created });
    }

    if (action === 'update_household') {
      const householdId = (body.householdId ?? '').trim();
      if (!householdId) {
        return jsonResponse({ error: 'Saknar householdId.' }, 400);
      }

      const { data: existing, error: getErr } = await adminClient
        .from('households')
        .select('id, name, settings')
        .eq('id', householdId)
        .maybeSingle();

      if (getErr || !existing) {
        return jsonResponse({ error: 'Kokboken hittades inte.' }, 404);
      }

      const currentSettings =
        existing.settings && typeof existing.settings === 'object'
          ? { ...(existing.settings as Record<string, unknown>) }
          : {};

      if (body.aiMonthlyLimit !== undefined) {
        const limit = Math.max(1, Math.round(Number(body.aiMonthlyLimit)));
        if (Number.isFinite(limit)) {
          currentSettings.ai_monthly_limit = limit;
        }
      }
      if (body.ourgroceriesEnabled !== undefined) {
        currentSettings.ourgroceries_enabled = Boolean(body.ourgroceriesEnabled);
      }

      const nextName =
        body.name !== undefined && body.name.trim().length > 0
          ? body.name.trim().slice(0, 80)
          : existing.name;

      const { error: updErr } = await adminClient
        .from('households')
        .update({
          name: nextName,
          settings: currentSettings,
          updated_at: new Date().toISOString(),
        })
        .eq('id', householdId);

      if (updErr) {
        return jsonResponse({ error: updErr.message }, 400);
      }

      return jsonResponse({ ok: true });
    }

    if (action === 'delete_household') {
      const householdId = (body.householdId ?? '').trim();
      if (!householdId) {
        return jsonResponse({ error: 'Saknar householdId.' }, 400);
      }
      if (householdId === DEFAULT_HOUSEHOLD_ID) {
        return jsonResponse(
          { error: 'Huvudkokboken Familjen Baard kan inte tas bort här.' },
          400
        );
      }

      const { error: delErr } = await adminClient
        .from('households')
        .delete()
        .eq('id', householdId);

      if (delErr) {
        return jsonResponse({ error: delErr.message }, 400);
      }

      return jsonResponse({ ok: true });
    }

    if (action === 'add_member') {
      const householdId = (body.householdId ?? '').trim();
      const targetUserId = (body.userId ?? '').trim();
      const role: 'owner' | 'member' = body.role === 'owner' ? 'owner' : 'member';
      if (!householdId || !targetUserId) {
        return jsonResponse(
          { error: 'Saknar householdId eller userId.' },
          400
        );
      }

      const { data: targetProf } = await adminClient
        .from('profiles')
        .select('email, display_name')
        .eq('user_id', targetUserId)
        .maybeSingle();

      const email = (targetProf?.email ?? '').toLowerCase();
      const displayName =
        targetProf?.display_name?.trim() ||
        (email ? email.split('@')[0] : 'Medlem');

      const { error: addErr } = await adminClient
        .from('household_members')
        .upsert(
          {
            household_id: householdId,
            user_id: targetUserId,
            role,
            display_name: displayName,
            avatar_bg: pickAvatarBg(email || targetUserId),
          },
          { onConflict: 'household_id,user_id' }
        );

      if (addErr) {
        return jsonResponse({ error: addErr.message }, 400);
      }

      return jsonResponse({ ok: true });
    }

    if (action === 'remove_member') {
      const householdId = (body.householdId ?? '').trim();
      const targetUserId = (body.userId ?? '').trim();
      if (!householdId || !targetUserId) {
        return jsonResponse(
          { error: 'Saknar householdId eller userId.' },
          400
        );
      }

      const { error: remErr } = await adminClient
        .from('household_members')
        .delete()
        .eq('household_id', householdId)
        .eq('user_id', targetUserId);

      if (remErr) {
        return jsonResponse({ error: remErr.message }, 400);
      }

      return jsonResponse({ ok: true });
    }

    if (action === 'create_invite') {
      const householdId = (body.householdId ?? '').trim();
      const role: 'owner' | 'member' = body.role === 'owner' ? 'owner' : 'member';
      const rawEmail = (body.email ?? '').trim().toLowerCase();
      const cleanEmail = rawEmail ? rawEmail : null;

      if (!householdId) {
        return jsonResponse({ error: 'Saknar householdId.' }, 400);
      }
      if (cleanEmail && !cleanEmail.includes('@')) {
        return jsonResponse(
          { error: 'Ange en giltig e-postadress eller lämna tomt.' },
          400
        );
      }

      const { data: inv, error: invErr } = await adminClient
        .from('household_invitations')
        .insert({
          household_id: householdId,
          email: cleanEmail,
          role,
          invited_by: caller.id,
        })
        .select('id, household_id, email, token, role, expires_at, created_at')
        .single();

      if (invErr || !inv) {
        return jsonResponse(
          { error: invErr?.message || 'Kunde inte skapa inbjudan.' },
          400
        );
      }

      return jsonResponse({
        ok: true,
        invitation: {
          id: inv.id,
          email: inv.email,
          token: inv.token,
          role: inv.role === 'owner' ? 'owner' : 'member',
          expiresAt: inv.expires_at,
          createdAt: inv.created_at,
        },
      });
    }

    return jsonResponse({ error: `Okänd åtgärd: ${action}` }, 400);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Ett oväntat fel uppstod.';
    return jsonResponse({ error: message }, 400);
  }
});
