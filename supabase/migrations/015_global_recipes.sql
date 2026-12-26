-- Global receptdelning (anonym som standard) och spårning av ursprung för dubbletthantering.

alter table public.recipes
  add column if not exists is_global boolean not null default true,
  add column if not exists origin_recipe_id uuid references public.recipes (id) on delete set null;

create index if not exists idx_recipes_global_updated
  on public.recipes (updated_at desc)
  where is_global = true;

create index if not exists idx_recipes_origin_recipe_id
  on public.recipes (origin_recipe_id)
  where origin_recipe_id is not null;
