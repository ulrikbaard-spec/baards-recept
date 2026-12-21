-- Baards recept – Egna samlingar/kokböcker och borttagning av matlagningslogg

create table if not exists public.collections (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  created_by_email text not null,
  created_at timestamptz not null default now()
);

create unique index if not exists collections_name_lower_idx
  on public.collections ((lower(trim(name))));

create table if not exists public.recipe_collections (
  collection_id uuid not null references public.collections (id) on delete cascade,
  recipe_id uuid not null references public.recipes (id) on delete cascade,
  added_at timestamptz not null default now(),
  primary key (collection_id, recipe_id)
);

create index if not exists recipe_collections_recipe_id_idx
  on public.recipe_collections (recipe_id);

alter table public.collections enable row level security;
alter table public.recipe_collections enable row level security;

create policy "Familjen har full åtkomst till samlingar"
  on public.collections for all to authenticated
  using (public.is_family_member())
  with check (public.is_family_member());

create policy "Familjen har full åtkomst till receptkopplingar i samlingar"
  on public.recipe_collections for all to authenticated
  using (public.is_family_member())
  with check (public.is_family_member());

create policy "Familjen kan ta bort matlagningsloggar"
  on public.cook_log for delete to authenticated
  using (public.is_family_member());
