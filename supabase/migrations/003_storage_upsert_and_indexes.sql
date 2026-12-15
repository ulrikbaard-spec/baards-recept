-- Baards recept – Steg 3b: Storage UPDATE-policy (krävs för upsert), skärpt is_family_member och index

create or replace function public.is_family_member()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select (select auth.uid()) is not null
    and exists (
      select 1
      from public.allowed_users au
      where au.email = lower(coalesce(auth.jwt() ->> 'email', ''))
    );
$$;

drop policy if exists "Familjen kan uppdatera receptbilder" on storage.objects;
create policy "Familjen kan uppdatera receptbilder"
  on storage.objects for update to authenticated
  using (bucket_id = 'recipe-images' and public.is_family_member())
  with check (bucket_id = 'recipe-images' and public.is_family_member());

create index if not exists idx_recipes_created_at
  on public.recipes (created_at desc);

create index if not exists idx_recipe_ingredients_recipe_id
  on public.recipe_ingredients (recipe_id, sort_order);

create index if not exists idx_recipe_steps_recipe_id
  on public.recipe_steps (recipe_id, step_number);

create index if not exists idx_cook_log_recipe_id
  on public.cook_log (recipe_id, cooked_at desc);

create index if not exists idx_shopping_items_checked
  on public.shopping_items (checked, created_at desc);
