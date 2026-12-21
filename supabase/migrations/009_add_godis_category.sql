-- Lägg till receptkategorin "Godis" i recipes_category_check
alter table public.recipes
  drop constraint if exists recipes_category_check;

alter table public.recipes
  add constraint recipes_category_check
  check (
    category in (
      'Förrätt',
      'Huvudrätt',
      'Efterrätt',
      'Snacks',
      'Frukost',
      'Bakning',
      'Godis',
      'Dryck',
      'Tillbehör'
    )
  ) not valid;

alter table public.recipes
  validate constraint recipes_category_check;
