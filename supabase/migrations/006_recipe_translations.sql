-- Baards recept – Steg 6: Cachade AI-översättningar av recept

create table if not exists public.recipe_translations (
  recipe_id uuid not null references public.recipes (id) on delete cascade,
  target_lang text not null default 'sv',
  title text not null,
  notes text,
  ingredients jsonb not null default '[]'::jsonb,
  steps jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  primary key (recipe_id, target_lang)
);

alter table public.recipe_translations enable row level security;

create policy "Familjen har full åtkomst till översättningar"
  on public.recipe_translations for all to authenticated
  using (public.is_family_member())
  with check (public.is_family_member());
