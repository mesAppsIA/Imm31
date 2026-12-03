-- Table unique contenant l'état de l'application (petit volume : 15 appartements)
create table if not exists public.syndic_state (
  id integer primary key,
  version integer not null default 0,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

-- Accès uniquement via la clé service_role côté serveur
alter table public.syndic_state enable row level security;
