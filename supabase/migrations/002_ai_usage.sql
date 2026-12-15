-- Baards recept – Steg 3: Loggning av receptimporter och AI-kostnad

create table public.ai_usage (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete set null,
  user_email text,
  source_type text not null check (source_type in ('url', 'photo', 'pdf', 'text')),
  used_ai boolean not null default false,
  model text,
  prompt_tokens integer,
  output_tokens integer,
  estimated_cost_sek numeric(10, 4),
  created_at timestamptz not null default now()
);

alter table public.ai_usage enable row level security;

create policy "Familjemedlemmar kan läsa AI-användning"
  on public.ai_usage
  for select
  to authenticated
  using (public.is_family_member());
