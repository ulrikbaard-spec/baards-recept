-- Baards recept – Vardagsplanering: Veckomeny och familjens önskelista i realtid

create table if not exists public.meal_plan_entries (
  id uuid primary key default gen_random_uuid(),
  week_start date not null,
  day_of_week smallint not null check (day_of_week between 0 and 6),
  recipe_id uuid references public.recipes (id) on delete set null,
  custom_title text,
  servings smallint not null default 4 check (servings between 1 and 20),
  note text,
  added_by_email text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint meal_plan_recipe_or_title check (
    recipe_id is not null or (custom_title is not null and length(trim(custom_title)) > 0)
  )
);

create index if not exists meal_plan_entries_week_day_idx
  on public.meal_plan_entries (week_start, day_of_week);

create index if not exists meal_plan_entries_recipe_id_idx
  on public.meal_plan_entries (recipe_id);

create table if not exists public.meal_wishes (
  id uuid primary key default gen_random_uuid(),
  week_start date not null,
  recipe_id uuid not null references public.recipes (id) on delete cascade,
  user_email text not null,
  created_at timestamptz not null default now(),
  unique (week_start, recipe_id, user_email)
);

create index if not exists meal_wishes_week_start_idx
  on public.meal_wishes (week_start);

alter table public.meal_plan_entries enable row level security;
alter table public.meal_wishes enable row level security;

create policy "Familjen har full åtkomst till veckomenyn"
  on public.meal_plan_entries for all to authenticated
  using (public.is_family_member())
  with check (public.is_family_member());

create policy "Familjen har full åtkomst till veckans önskelista"
  on public.meal_wishes for all to authenticated
  using (public.is_family_member())
  with check (public.is_family_member());

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'meal_plan_entries'
  ) then
    alter publication supabase_realtime add table public.meal_plan_entries;
  end if;

  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'meal_wishes'
  ) then
    alter publication supabase_realtime add table public.meal_wishes;
  end if;
end $$;
