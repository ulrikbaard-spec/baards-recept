-- Baards recept – Steg 1 (Multi-entitet): Hushåll/kokböcker, roller, inbjudningar & RLS
-- Skapar första entiteten "Familjen Baard" och flyttar in all befintlig data säkert.

-- 1. Nya tabeller för entiteter (hushåll/kokböcker), medlemskap och inbjudningar
create table if not exists public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 80),
  created_by uuid references auth.users (id) on delete set null,
  settings jsonb not null default jsonb_build_object(
    'shopping_aisles', jsonb_build_array(
      'Frukt & grönt',
      'Kött & fisk',
      'Mejeri & ägg',
      'Bröd & bageri',
      'Skafferi',
      'Kryddor & såser',
      'Fryst',
      'Dryck',
      'Övrigt'
    ),
    'pantry_staples', jsonb_build_array(
      'salt',
      'svartpeppar',
      'peppar',
      'vatten',
      'olivolja',
      'rapsolja',
      'smör',
      'vetemjöl',
      'socker',
      'strösocker'
    ),
    'ourgroceries_enabled', false,
    'ai_monthly_limit', 50
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.household_members (
  household_id uuid not null references public.households (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  display_name text not null,
  avatar_bg text not null default '#E6D6C7',
  joined_at timestamptz not null default now(),
  primary key (household_id, user_id)
);

create index if not exists idx_household_members_user_id
  on public.household_members (user_id, household_id);

create table if not exists public.household_invitations (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  email text,
  token text not null unique default encode(gen_random_bytes(24), 'hex'),
  role text not null default 'member' check (role in ('owner', 'member')),
  invited_by uuid references auth.users (id) on delete set null,
  expires_at timestamptz not null default (now() + interval '7 days'),
  accepted_at timestamptz,
  accepted_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint household_invitations_email_lower check (email is null or email = lower(email))
);

create index if not exists idx_household_invitations_household_id
  on public.household_invitations (household_id, created_at desc);

create index if not exists idx_household_invitations_token
  on public.household_invitations (token);

-- 2. Utöka profiler med systemadmin, aktiv entitet och lösenordsbyte vid övergång från pom
alter table public.profiles
  add column if not exists is_super_admin boolean not null default false,
  add column if not exists active_household_id uuid references public.households (id) on delete set null,
  add column if not exists must_change_password boolean not null default false;

-- Hindra vanliga användare från att själva sätta is_super_admin = true via klienten
create or replace function public.protect_profile_admin_flag()
returns trigger
language plpgsql
as $$
begin
  if current_user in ('authenticated', 'anon') and new.is_super_admin is distinct from old.is_super_admin then
    raise exception 'Endast systemadministratör kan ändra administratörsbehörighet.';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_protect_profile_admin_flag on public.profiles;
create trigger trg_protect_profile_admin_flag
  before update on public.profiles
  for each row
  execute function public.protect_profile_admin_flag();

-- 3. Skapa första entiteten "Familjen Baard" och koppla befintliga medlemmar
insert into public.households (id, name, created_by, settings)
values (
  '00000000-0000-4000-8000-000000000001'::uuid,
  'Familjen Baard',
  (select id from auth.users where lower(email) = 'ulrik@baard.se' limit 1),
  jsonb_build_object(
    'shopping_aisles', jsonb_build_array(
      '1 Diverse',
      '2 Kött o Pålägg',
      '3 Hygien',
      '4 Dryck',
      '5 Kryddor',
      '6 Frusen Mat',
      '7 Frukt o Grönsaker',
      '8 Torrvaror',
      '9 Mejeri',
      '10 Godis',
      '11 Bröd'
    ),
    'pantry_staples', jsonb_build_array(
      'salt',
      'svartpeppar',
      'peppar',
      'vatten',
      'olivolja',
      'rapsolja',
      'smör',
      'vetemjöl',
      'socker',
      'strösocker'
    ),
    'ourgroceries_enabled', true,
    'ourgroceries_default_list', 'Handla',
    'ai_monthly_limit', 200
  )
)
on conflict (id) do nothing;

-- Säkerställ att profiler finns för alla befintliga auth.users
insert into public.profiles (user_id, email, display_name)
select
  u.id,
  lower(u.email),
  case lower(u.email)
    when 'ulrik@baard.se' then 'Ulrik'
    when 'maria@baard.se' then 'Maria'
    when 'oscar@baard.se' then 'Oscar'
    when 'wilma@baard.se' then 'Wilma'
    else split_part(lower(u.email), '@', 1)
  end
from auth.users u
where u.email is not null
on conflict (user_id) do nothing;

-- Koppla Familjen Baards 4 medlemmar
insert into public.household_members (household_id, user_id, role, display_name, avatar_bg)
select
  '00000000-0000-4000-8000-000000000001'::uuid,
  u.id,
  case when lower(u.email) = 'ulrik@baard.se' then 'owner' else 'member' end,
  case lower(u.email)
    when 'ulrik@baard.se' then 'Ulrik'
    when 'maria@baard.se' then 'Maria'
    when 'oscar@baard.se' then 'Oscar'
    when 'wilma@baard.se' then 'Wilma'
    else split_part(lower(u.email), '@', 1)
  end,
  case lower(u.email)
    when 'ulrik@baard.se' then '#E6D6C7'
    when 'maria@baard.se' then '#D8E3D5'
    when 'oscar@baard.se' then '#DFD8E8'
    when 'wilma@baard.se' then '#F0DFD3'
    else '#E6D6C7'
  end
from auth.users u
where lower(u.email) in ('ulrik@baard.se', 'maria@baard.se', 'oscar@baard.se', 'wilma@baard.se')
on conflict (household_id, user_id) do nothing;

-- Markera Ulrik som systemadmin och alla 4 för smidig engångsövergång från pom
update public.profiles
set
  is_super_admin = (lower(email) = 'ulrik@baard.se'),
  active_household_id = coalesce(active_household_id, '00000000-0000-4000-8000-000000000001'::uuid),
  must_change_password = (lower(email) in ('ulrik@baard.se', 'maria@baard.se', 'oscar@baard.se', 'wilma@baard.se')),
  updated_at = now()
where lower(email) in ('ulrik@baard.se', 'maria@baard.se', 'oscar@baard.se', 'wilma@baard.se');

-- 4. Lägg till household_id på alla entitetsbundna tabeller och backfilla till Familjen Baard
alter table public.recipes
  add column if not exists household_id uuid references public.households (id) on delete cascade;
update public.recipes
  set household_id = '00000000-0000-4000-8000-000000000001'::uuid
  where household_id is null;
alter table public.recipes alter column household_id set not null;
create index if not exists idx_recipes_household_created
  on public.recipes (household_id, created_at desc);

alter table public.collections
  add column if not exists household_id uuid references public.households (id) on delete cascade;
update public.collections
  set household_id = '00000000-0000-4000-8000-000000000001'::uuid
  where household_id is null;
alter table public.collections alter column household_id set not null;
drop index if exists public.collections_name_lower_idx;
create unique index if not exists collections_household_name_lower_idx
  on public.collections (household_id, (lower(trim(name))));

alter table public.shopping_items
  add column if not exists household_id uuid references public.households (id) on delete cascade;
update public.shopping_items
  set household_id = '00000000-0000-4000-8000-000000000001'::uuid
  where household_id is null;
alter table public.shopping_items alter column household_id set not null;
create index if not exists idx_shopping_items_household_checked
  on public.shopping_items (household_id, checked, created_at desc);

alter table public.meal_plan_entries
  add column if not exists household_id uuid references public.households (id) on delete cascade;
update public.meal_plan_entries
  set household_id = '00000000-0000-4000-8000-000000000001'::uuid
  where household_id is null;
alter table public.meal_plan_entries alter column household_id set not null;
create index if not exists idx_meal_plan_entries_household_week
  on public.meal_plan_entries (household_id, week_start, day_of_week);

alter table public.meal_wishes
  add column if not exists household_id uuid references public.households (id) on delete cascade;
update public.meal_wishes
  set household_id = '00000000-0000-4000-8000-000000000001'::uuid
  where household_id is null;
alter table public.meal_wishes alter column household_id set not null;
alter table public.meal_wishes
  drop constraint if exists meal_wishes_week_start_recipe_id_user_email_key;
create unique index if not exists meal_wishes_household_week_recipe_user_idx
  on public.meal_wishes (household_id, week_start, recipe_id, user_email);

alter table public.aisle_cache
  add column if not exists household_id uuid references public.households (id) on delete cascade;
update public.aisle_cache
  set household_id = '00000000-0000-4000-8000-000000000001'::uuid
  where household_id is null;
alter table public.aisle_cache alter column household_id set not null;
alter table public.aisle_cache drop constraint if exists aisle_cache_pkey;
alter table public.aisle_cache add primary key (household_id, item_normalized);

alter table public.ai_usage
  add column if not exists household_id uuid references public.households (id) on delete set null;
update public.ai_usage
  set household_id = '00000000-0000-4000-8000-000000000001'::uuid
  where household_id is null;
create index if not exists idx_ai_usage_household_created
  on public.ai_usage (household_id, created_at desc);

-- 5. Säkerhetsfunktioner för multi-tenant RLS
create or replace function public.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select (select auth.uid()) is not null
    and exists (
      select 1
      from public.profiles p
      where p.user_id = (select auth.uid())
        and p.is_super_admin = true
    );
$$;

create or replace function public.is_household_member(p_household_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select (select auth.uid()) is not null
    and exists (
      select 1
      from public.household_members hm
      where hm.household_id = p_household_id
        and hm.user_id = (select auth.uid())
    );
$$;

create or replace function public.is_household_owner(p_household_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select (select auth.uid()) is not null
    and exists (
      select 1
      from public.household_members hm
      where hm.household_id = p_household_id
        and hm.user_id = (select auth.uid())
        and hm.role = 'owner'
    );
$$;

create or replace function public.can_access_recipe(p_recipe_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select (select auth.uid()) is not null
    and exists (
      select 1
      from public.recipes r
      join public.household_members hm on hm.household_id = r.household_id
      where r.id = p_recipe_id
        and hm.user_id = (select auth.uid())
    );
$$;

create or replace function public.shares_household_with(p_other_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select (select auth.uid()) is not null
    and (
      p_other_user_id = (select auth.uid())
      or public.is_super_admin()
      or exists (
        select 1
        from public.household_members a
        join public.household_members b on b.household_id = a.household_id
        where a.user_id = (select auth.uid())
          and b.user_id = p_other_user_id
      )
    );
$$;

-- RPC så inloggade användare själva kan skapa en ny entitet/kokbok och bli owner
create or replace function public.create_household(p_name text)
returns public.households
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_name text := btrim(coalesce(p_name, ''));
  v_display_name text;
  v_household public.households;
begin
  if v_uid is null then
    raise exception 'Inloggning krävs.';
  end if;

  if length(v_name) < 1 or length(v_name) > 80 then
    raise exception 'Ange ett namn mellan 1 och 80 tecken.';
  end if;

  select coalesce(nullif(btrim(display_name), ''), split_part(email, '@', 1))
    into v_display_name
  from public.profiles
  where user_id = v_uid;

  insert into public.households (name, created_by)
  values (v_name, v_uid)
  returning * into v_household;

  insert into public.household_members (household_id, user_id, role, display_name)
  values (v_household.id, v_uid, 'owner', coalesce(v_display_name, 'Användare'));

  update public.profiles
  set active_household_id = v_household.id, updated_at = now()
  where user_id = v_uid;

  return v_household;
end;
$$;

-- Uppdatera handle_new_user så nya konton skapar profil utan att blockeras av allowed_users
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text;
  v_name text;
begin
  v_email := lower(coalesce(new.email, ''));
  v_name := coalesce(
    nullif(btrim(new.raw_user_meta_data ->> 'display_name'), ''),
    nullif(btrim(new.raw_user_meta_data ->> 'name'), ''),
    split_part(v_email, '@', 1)
  );

  insert into public.profiles (user_id, email, display_name)
  values (new.id, v_email, coalesce(nullif(v_name, ''), 'Användare'))
  on conflict (user_id) do nothing;

  return new;
end;
$$;

revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.is_super_admin() from anon;
revoke execute on function public.is_household_member(uuid) from anon;
revoke execute on function public.is_household_owner(uuid) from anon;
revoke execute on function public.can_access_recipe(uuid) from anon;
revoke execute on function public.shares_household_with(uuid) from anon;
revoke execute on function public.create_household(text) from public, anon;
grant execute on function public.create_household(text) to authenticated;

-- 6. Aktivera RLS på nya tabeller och byt ut alla gamla familjepolicyer
alter table public.households enable row level security;
alter table public.household_members enable row level security;
alter table public.household_invitations enable row level security;

-- households
drop policy if exists "Medlemmar kan läsa sina entiteter" on public.households;
create policy "Medlemmar kan läsa sina entiteter"
  on public.households for select to authenticated
  using (public.is_household_member(id) or public.is_super_admin());

drop policy if exists "Ägare kan uppdatera sin entitet" on public.households;
create policy "Ägare kan uppdatera sin entitet"
  on public.households for update to authenticated
  using (public.is_household_owner(id) or public.is_super_admin())
  with check (public.is_household_owner(id) or public.is_super_admin());

drop policy if exists "Ägare kan ta bort sin entitet" on public.households;
create policy "Ägare kan ta bort sin entitet"
  on public.households for delete to authenticated
  using (public.is_household_owner(id) or public.is_super_admin());

-- household_members
drop policy if exists "Medlemmar kan läsa medlemslista" on public.household_members;
create policy "Medlemmar kan läsa medlemslista"
  on public.household_members for select to authenticated
  using (public.is_household_member(household_id) or public.is_super_admin());

drop policy if exists "Ägare kan lägga till medlemmar" on public.household_members;
create policy "Ägare kan lägga till medlemmar"
  on public.household_members for insert to authenticated
  with check (public.is_household_owner(household_id) or public.is_super_admin());

drop policy if exists "Ägare kan uppdatera medlemmar" on public.household_members;
create policy "Ägare kan uppdatera medlemmar"
  on public.household_members for update to authenticated
  using (public.is_household_owner(household_id) or public.is_super_admin())
  with check (public.is_household_owner(household_id) or public.is_super_admin());

drop policy if exists "Ägare eller medlem själv kan lämna" on public.household_members;
create policy "Ägare eller medlem själv kan lämna"
  on public.household_members for delete to authenticated
  using (
    public.is_household_owner(household_id)
    or public.is_super_admin()
    or user_id = (select auth.uid())
  );

-- household_invitations
drop policy if exists "Ägare kan hantera inbjudningar" on public.household_invitations;
create policy "Ägare kan hantera inbjudningar"
  on public.household_invitations for all to authenticated
  using (public.is_household_owner(household_id) or public.is_super_admin())
  with check (public.is_household_owner(household_id) or public.is_super_admin());

-- profiles
drop policy if exists "Familjemedlemmar kan läsa profiler" on public.profiles;
drop policy if exists "Användare kan uppdatera sin egen profil" on public.profiles;

create policy "Användare kan läsa profiler i sina entiteter"
  on public.profiles for select to authenticated
  using (public.shares_household_with(user_id));

create policy "Användare kan uppdatera sin egen profil"
  on public.profiles for update to authenticated
  using ((select auth.uid()) = user_id or public.is_super_admin())
  with check ((select auth.uid()) = user_id or public.is_super_admin());

-- recipes
drop policy if exists "Familjen har full åtkomst till recept" on public.recipes;
create policy "Medlemmar har full åtkomst till entitetens recept"
  on public.recipes for all to authenticated
  using (public.is_household_member(household_id) or public.is_super_admin())
  with check (public.is_household_member(household_id) or public.is_super_admin());

-- recipe_ingredients
drop policy if exists "Familjen har full åtkomst till ingredienser" on public.recipe_ingredients;
create policy "Medlemmar har full åtkomst till ingredienser"
  on public.recipe_ingredients for all to authenticated
  using (public.can_access_recipe(recipe_id) or public.is_super_admin())
  with check (public.can_access_recipe(recipe_id) or public.is_super_admin());

-- recipe_steps
drop policy if exists "Familjen har full åtkomst till steg" on public.recipe_steps;
create policy "Medlemmar har full åtkomst till steg"
  on public.recipe_steps for all to authenticated
  using (public.can_access_recipe(recipe_id) or public.is_super_admin())
  with check (public.can_access_recipe(recipe_id) or public.is_super_admin());

-- recipe_translations
drop policy if exists "Familjen har full åtkomst till översättningar" on public.recipe_translations;
create policy "Medlemmar har full åtkomst till översättningar"
  on public.recipe_translations for all to authenticated
  using (public.can_access_recipe(recipe_id) or public.is_super_admin())
  with check (public.can_access_recipe(recipe_id) or public.is_super_admin());

-- recipe_user_state
drop policy if exists "Familjen kan läsa allas betyg och provat-status" on public.recipe_user_state;
drop policy if exists "Familjemedlem kan ändra sitt eget betyg" on public.recipe_user_state;
drop policy if exists "Familjemedlem kan uppdatera sitt eget betyg" on public.recipe_user_state;

create policy "Medlemmar kan läsa betyg i entiteten"
  on public.recipe_user_state for select to authenticated
  using (public.can_access_recipe(recipe_id) or public.is_super_admin());

create policy "Medlem kan lägga till sitt eget betyg"
  on public.recipe_user_state for insert to authenticated
  with check (public.can_access_recipe(recipe_id) and (select auth.uid()) = user_id);

create policy "Medlem kan uppdatera sitt eget betyg"
  on public.recipe_user_state for update to authenticated
  using (public.can_access_recipe(recipe_id) and (select auth.uid()) = user_id)
  with check (public.can_access_recipe(recipe_id) and (select auth.uid()) = user_id);

-- cook_log
drop policy if exists "Familjen kan läsa matlagningsloggen" on public.cook_log;
drop policy if exists "Familjemedlem kan logga egen matlagning" on public.cook_log;
drop policy if exists "Familjen kan ta bort matlagningsloggar" on public.cook_log;

create policy "Medlemmar kan läsa matlagningsloggen"
  on public.cook_log for select to authenticated
  using (public.can_access_recipe(recipe_id) or public.is_super_admin());

create policy "Medlem kan logga egen matlagning"
  on public.cook_log for insert to authenticated
  with check (public.can_access_recipe(recipe_id) and (select auth.uid()) = cooked_by);

create policy "Medlemmar kan ta bort matlagningsloggar"
  on public.cook_log for delete to authenticated
  using (public.can_access_recipe(recipe_id) or public.is_super_admin());

-- collections & recipe_collections
drop policy if exists "Familjen har full åtkomst till samlingar" on public.collections;
create policy "Medlemmar har full åtkomst till samlingar"
  on public.collections for all to authenticated
  using (public.is_household_member(household_id) or public.is_super_admin())
  with check (public.is_household_member(household_id) or public.is_super_admin());

drop policy if exists "Familjen har full åtkomst till receptkopplingar i samlingar" on public.recipe_collections;
create policy "Medlemmar har full åtkomst till receptkopplingar"
  on public.recipe_collections for all to authenticated
  using (public.can_access_recipe(recipe_id) or public.is_super_admin())
  with check (public.can_access_recipe(recipe_id) or public.is_super_admin());

-- shopping_items
drop policy if exists "Familjen har full åtkomst till inköpslistan" on public.shopping_items;
create policy "Medlemmar har full åtkomst till inköpslistan"
  on public.shopping_items for all to authenticated
  using (public.is_household_member(household_id) or public.is_super_admin())
  with check (public.is_household_member(household_id) or public.is_super_admin());

-- meal_plan_entries & meal_wishes
drop policy if exists "Familjen har full åtkomst till veckomenyn" on public.meal_plan_entries;
create policy "Medlemmar har full åtkomst till veckomenyn"
  on public.meal_plan_entries for all to authenticated
  using (public.is_household_member(household_id) or public.is_super_admin())
  with check (public.is_household_member(household_id) or public.is_super_admin());

drop policy if exists "Familjen har full åtkomst till veckans önskelista" on public.meal_wishes;
create policy "Medlemmar har full åtkomst till veckans önskelista"
  on public.meal_wishes for all to authenticated
  using (public.is_household_member(household_id) or public.is_super_admin())
  with check (public.is_household_member(household_id) or public.is_super_admin());

-- aisle_cache
drop policy if exists "Familjen kan läsa och uppdatera avdelningscache" on public.aisle_cache;
create policy "Medlemmar kan läsa och uppdatera avdelningscache"
  on public.aisle_cache for all to authenticated
  using (public.is_household_member(household_id) or public.is_super_admin())
  with check (public.is_household_member(household_id) or public.is_super_admin());

-- density_cache (global referenscache för inloggade)
drop policy if exists "Familjen kan läsa och uppdatera densitetscache" on public.density_cache;
create policy "Inloggade kan läsa och uppdatera densitetscache"
  on public.density_cache for all to authenticated
  using ((select auth.uid()) is not null)
  with check ((select auth.uid()) is not null);

-- ai_usage
drop policy if exists "Familjemedlemmar kan läsa AI-användning" on public.ai_usage;
create policy "Medlemmar kan läsa entitetens AI-användning"
  on public.ai_usage for select to authenticated
  using (
    public.is_super_admin()
    or (household_id is not null and public.is_household_member(household_id))
  );

-- 7. Storage-policy för recipe-images (stödjer både nya {household_id}/{recipe_id}/... och gamla {recipe_id}/...)
create or replace function public.can_access_storage_image(p_object_name text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select (select auth.uid()) is not null
    and (
      public.is_super_admin()
      or case
        when (storage.foldername(p_object_name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
          then public.is_household_member(((storage.foldername(p_object_name))[1])::uuid)
            or public.can_access_recipe(((storage.foldername(p_object_name))[1])::uuid)
        else false
      end
    );
$$;

revoke execute on function public.can_access_storage_image(text) from anon;

drop policy if exists "Familjen kan läsa receptbilder" on storage.objects;
drop policy if exists "Familjen kan ladda upp receptbilder" on storage.objects;
drop policy if exists "Familjen kan uppdatera receptbilder" on storage.objects;
drop policy if exists "Familjen kan ta bort receptbilder" on storage.objects;

create policy "Medlemmar kan läsa receptbilder"
  on storage.objects for select to authenticated
  using (bucket_id = 'recipe-images' and public.can_access_storage_image(name));

create policy "Medlemmar kan ladda upp receptbilder"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'recipe-images' and public.can_access_storage_image(name));

create policy "Medlemmar kan uppdatera receptbilder"
  on storage.objects for update to authenticated
  using (bucket_id = 'recipe-images' and public.can_access_storage_image(name))
  with check (bucket_id = 'recipe-images' and public.can_access_storage_image(name));

create policy "Medlemmar kan ta bort receptbilder"
  on storage.objects for delete to authenticated
  using (bucket_id = 'recipe-images' and public.can_access_storage_image(name));
