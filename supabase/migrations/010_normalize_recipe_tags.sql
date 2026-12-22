-- Normalisera alla recepttaggar till trimmade gemener utan dubbletter
create or replace function public.normalize_recipe_tags_array(tag_list text[])
returns text[]
language plpgsql
immutable
as $$
declare
  result text[] := '{}';
  raw_tag text;
  cleaned text;
begin
  if tag_list is null then
    return '{}';
  end if;

  foreach raw_tag in array tag_list loop
    cleaned := lower(btrim(regexp_replace(coalesce(raw_tag, ''), '\s+', ' ', 'g')));
    if cleaned <> '' and not (cleaned = any(result)) then
      result := array_append(result, cleaned);
    end if;
  end loop;

  return result;
end;
$$;

update public.recipes
set tags = public.normalize_recipe_tags_array(tags)
where tags is distinct from public.normalize_recipe_tags_array(tags);

create or replace function public.recipes_normalize_tags_trigger()
returns trigger
language plpgsql
as $$
begin
  new.tags := public.normalize_recipe_tags_array(new.tags);
  return new;
end;
$$;

drop trigger if exists trg_recipes_normalize_tags on public.recipes;
create trigger trg_recipes_normalize_tags
  before insert or update of tags on public.recipes
  for each row
  execute function public.recipes_normalize_tags_trigger();

alter table public.recipes
  drop constraint if exists recipes_tags_normalized_check;

alter table public.recipes
  add constraint recipes_tags_normalized_check
  check (tags = public.normalize_recipe_tags_array(tags)) not valid;

alter table public.recipes
  validate constraint recipes_tags_normalized_check;
