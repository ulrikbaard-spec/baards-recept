-- Krypterade tredjepartsintegrationer per kokbok (t.ex. OurGroceries).
-- Endast åtkomlig för servern (Edge Functions via service_role); inga klient-policies.

create table if not exists public.household_integrations (
  household_id uuid not null references public.households (id) on delete cascade,
  provider text not null check (provider in ('ourgroceries')),
  account_label text not null,
  encrypted_credentials text not null,
  default_list_name text,
  updated_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (household_id, provider)
);

alter table public.household_integrations enable row level security;
