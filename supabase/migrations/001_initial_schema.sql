-- Baards recept – Steg 1: Grundschema, familjelista och RLS
-- Region: Supabase EU. Endast för Familjen Baard (4 fasta medlemmar).

create extension if not exists pgcrypto;

-- 1. Tillåtna familjemedlemmar (hanteras endast via SQL/migrering, aldrig från klienten)
create table public.allowed_users (
  email text primary key,
  display_name text not null,
  created_at timestamptz not null default now(),
  constraint allowed_users_email_lowercase check (email = lower(email))
);

insert into public.allowed_users (email, display_name) values
  ('ulrik@baard.se', 'Ulrik'),
  ('maria@baard.se', 'Maria'),
  ('oscar@baard.se', 'Oscar'),
  ('wilma@baard.se', 'Wilma');

-- 2. Hjälpfunktion för RLS: kontrollerar att inloggad användares e-post finns i allowed_users
create or replace function public.is_family_member()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.allowed_users au
    where au.email = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

alter table public.allowed_users enable row level security;

create policy "Familjemedlemmar kan läsa tillåtna användare"
  on public.allowed_users
  for select
  to authenticated
  using (public.is_family_member());

-- 3. Användarprofiler (en per familjemedlem)
create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text not null unique,
  display_name text not null,
  preferred_units text not null default 'metric' check (preferred_units in ('metric', 'us')),
  theme text not null default 'light' check (theme in ('light', 'dark', 'system')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "Familjemedlemmar kan läsa profiler"
  on public.profiles
  for select
  to authenticated
  using (public.is_family_member());

create policy "Användare kan uppdatera sin egen profil"
  on public.profiles
  for update
  to authenticated
  using (public.is_family_member() and auth.uid() = user_id)
  with check (public.is_family_member() and auth.uid() = user_id);

-- Skapa profil automatiskt vid första inloggningen (endast för tillåtna e-postadresser)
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

  select display_name into v_name
  from public.allowed_users
  where email = v_email;

  if v_name is null then
    raise exception 'E-postadressen % har inte tillgång till Baards recept', v_email;
  end if;

  insert into public.profiles (user_id, email, display_name)
  values (new.id, v_email, v_name)
  on conflict (user_id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function public.handle_new_user();

-- 4. Recepttabeller (förberedda för Steg 2–4)
create table public.recipes (
  id uuid primary key default gen_random_uuid(),
  created_by uuid references auth.users (id) on delete set null,
  title text not null,
  category text not null check (
    category in ('Förrätt', 'Huvudrätt', 'Efterrätt', 'Snacks', 'Frukost', 'Bakning', 'Dryck', 'Tillbehör')
  ),
  tags text[] not null default '{}',
  servings integer not null default 4 check (servings between 1 and 24),
  prep_minutes integer check (prep_minutes >= 0),
  cook_minutes integer check (cook_minutes >= 0),
  source_name text,
  source_url text,
  image_path text,
  external_image_url text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.recipe_ingredients (
  id uuid primary key default gen_random_uuid(),
  recipe_id uuid not null references public.recipes (id) on delete cascade,
  group_name text,
  quantity numeric,
  quantity_max numeric,
  unit text,
  item text not null,
  note text,
  original_text text,
  aisle text,
  sort_order integer not null default 0
);

create table public.recipe_steps (
  id uuid primary key default gen_random_uuid(),
  recipe_id uuid not null references public.recipes (id) on delete cascade,
  step_number integer not null check (step_number >= 1),
  instruction text not null,
  duration_minutes integer check (duration_minutes >= 0),
  unique (recipe_id, step_number)
);

create table public.recipe_user_state (
  recipe_id uuid not null references public.recipes (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  rating integer check (rating between 1 and 5),
  tried boolean not null default false,
  personal_note text,
  updated_at timestamptz not null default now(),
  primary key (recipe_id, user_id)
);

create table public.cook_log (
  id uuid primary key default gen_random_uuid(),
  recipe_id uuid not null references public.recipes (id) on delete cascade,
  cooked_by uuid not null references auth.users (id) on delete cascade,
  cooked_at timestamptz not null default now()
);

-- 5. Inköpslista & delade cacher (förberedda för Steg 5)
create table public.aisle_cache (
  item_normalized text primary key,
  aisle text not null,
  updated_at timestamptz not null default now()
);

create table public.density_cache (
  item_normalized text primary key,
  grams_per_dl numeric not null check (grams_per_dl > 0),
  updated_at timestamptz not null default now()
);

create table public.shopping_items (
  id uuid primary key default gen_random_uuid(),
  item text not null,
  quantity numeric,
  unit text,
  aisle text not null default 'Övrigt',
  checked boolean not null default false,
  checked_by uuid references auth.users (id) on delete set null,
  added_by uuid references auth.users (id) on delete set null,
  recipe_id uuid references public.recipes (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Aktivera RLS och familjepolicyer på alla recept- och listtabeller
alter table public.recipes enable row level security;
alter table public.recipe_ingredients enable row level security;
alter table public.recipe_steps enable row level security;
alter table public.recipe_user_state enable row level security;
alter table public.cook_log enable row level security;
alter table public.aisle_cache enable row level security;
alter table public.density_cache enable row level security;
alter table public.shopping_items enable row level security;

create policy "Familjen har full åtkomst till recept"
  on public.recipes for all to authenticated
  using (public.is_family_member())
  with check (public.is_family_member());

create policy "Familjen har full åtkomst till ingredienser"
  on public.recipe_ingredients for all to authenticated
  using (public.is_family_member())
  with check (public.is_family_member());

create policy "Familjen har full åtkomst till steg"
  on public.recipe_steps for all to authenticated
  using (public.is_family_member())
  with check (public.is_family_member());

create policy "Familjen kan läsa allas betyg och provat-status"
  on public.recipe_user_state for select to authenticated
  using (public.is_family_member());

create policy "Familjemedlem kan ändra sitt eget betyg"
  on public.recipe_user_state for insert to authenticated
  with check (public.is_family_member() and auth.uid() = user_id);

create policy "Familjemedlem kan uppdatera sitt eget betyg"
  on public.recipe_user_state for update to authenticated
  using (public.is_family_member() and auth.uid() = user_id)
  with check (public.is_family_member() and auth.uid() = user_id);

create policy "Familjen kan läsa matlagningsloggen"
  on public.cook_log for select to authenticated
  using (public.is_family_member());

create policy "Familjemedlem kan logga egen matlagning"
  on public.cook_log for insert to authenticated
  with check (public.is_family_member() and auth.uid() = cooked_by);

create policy "Familjen kan läsa och uppdatera avdelningscache"
  on public.aisle_cache for all to authenticated
  using (public.is_family_member())
  with check (public.is_family_member());

create policy "Familjen kan läsa och uppdatera densitetscache"
  on public.density_cache for all to authenticated
  using (public.is_family_member())
  with check (public.is_family_member());

create policy "Familjen har full åtkomst till inköpslistan"
  on public.shopping_items for all to authenticated
  using (public.is_family_member())
  with check (public.is_family_member());

-- 6. Privat Storage-bucket för uppladdade receptbilder
insert into storage.buckets (id, name, public)
values ('recipe-images', 'recipe-images', false)
on conflict (id) do nothing;

create policy "Familjen kan läsa receptbilder"
  on storage.objects for select to authenticated
  using (bucket_id = 'recipe-images' and public.is_family_member());

create policy "Familjen kan ladda upp receptbilder"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'recipe-images' and public.is_family_member());

create policy "Familjen kan ta bort receptbilder"
  on storage.objects for delete to authenticated
  using (bucket_id = 'recipe-images' and public.is_family_member());
