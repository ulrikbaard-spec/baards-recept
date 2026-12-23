-- Lägg till valfri per-recept-inställning för standardantal portioner vid visning
alter table public.recipes
  add column if not exists display_servings integer
  check (display_servings is null or display_servings between 1 and 24);
