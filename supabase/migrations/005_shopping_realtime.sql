-- Baards recept – Steg 5: Recepttitel på inköpsvaror och Supabase Realtime

alter table public.shopping_items
  add column if not exists recipe_title text;

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'shopping_items'
  ) then
    alter publication supabase_realtime add table public.shopping_items;
  end if;
end $$;
