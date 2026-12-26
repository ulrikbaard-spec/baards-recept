-- Publika delningslänkar för enskilda recept (dela smidigt mellan kokböcker).
-- Medlemmar i receptets kokbok kan skapa och stänga av länkar.
-- Publik läsning och kopiering till annan kokbok sker via Edge Function shared-recipe.

create table if not exists public.recipe_share_links (
  id uuid primary key default gen_random_uuid(),
  recipe_id uuid not null references public.recipes (id) on delete cascade,
  household_id uuid not null references public.households (id) on delete cascade,
  token text not null unique default encode(gen_random_bytes(18), 'hex'),
  created_by uuid references auth.users (id) on delete set null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_recipe_share_links_recipe
  on public.recipe_share_links (recipe_id, created_at desc);

alter table public.recipe_share_links enable row level security;

drop policy if exists "Medlemmar kan hantera delningslänkar i sin kokbok" on public.recipe_share_links;
create policy "Medlemmar kan hantera delningslänkar i sin kokbok"
  on public.recipe_share_links for all to authenticated
  using (public.is_household_member(household_id) or public.is_super_admin())
  with check (public.is_household_member(household_id) or public.is_super_admin());
