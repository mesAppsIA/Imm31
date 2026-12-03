-- Immeuble, appartements, administrateurs, liens privés
create table public.buildings (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) > 0),
  currency char(3) not null default 'MAD' check (currency = 'MAD'),
  timezone text not null default 'Africa/Casablanca' check (timezone = 'Africa/Casablanca'),
  apartment_count smallint not null default 15 check (apartment_count = 15),
  due_day smallint not null default 1 check (due_day between 1 and 28),
  late_from_day smallint not null default 10 check (late_from_day between 1 and 28),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (late_from_day >= due_day)
);
-- Un seul immeuble
create unique index buildings_singleton on public.buildings ((true));

create table public.apartments (
  id uuid primary key default gen_random_uuid(),
  building_id uuid not null references public.buildings (id),
  number smallint not null check (number between 1 and 15),
  owner_name text,
  phone text,
  email text,
  status public.apartment_status not null default 'owner_occupied',
  share_weight numeric(9, 4) check (share_weight > 0),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (building_id, number)
);

create table public.admin_users (
  user_id uuid primary key references auth.users (id) on delete cascade,
  building_id uuid not null references public.buildings (id),
  display_name text,
  created_at timestamptz not null default now()
);

create table public.portal_tokens (
  id uuid primary key default gen_random_uuid(),
  apartment_id uuid not null references public.apartments (id),
  token_hash bytea not null unique check (octet_length(token_hash) = 32),
  created_at timestamptz not null default now(),
  created_by uuid,
  revoked_at timestamptz,
  revoked_by uuid
);
-- Un seul lien actif par appartement
create unique index portal_tokens_one_active on public.portal_tokens (apartment_id) where revoked_at is null;

-- Journal des accès au portail (limitation des tentatives, audit des accès)
create table public.portal_access_log (
  id bigint generated always as identity primary key,
  attempted_at timestamptz not null default now(),
  client_hash bytea,
  token_id uuid references public.portal_tokens (id),
  success boolean not null
);
create index portal_access_log_client on public.portal_access_log (client_hash, attempted_at desc);
create index portal_access_log_time on public.portal_access_log (attempted_at desc) where not success;

create trigger buildings_touch before update on public.buildings
  for each row execute function private.touch_updated_at();
create trigger apartments_touch before update on public.apartments
  for each row execute function private.touch_updated_at();
create trigger apartments_no_delete before delete on public.apartments
  for each row execute function private.forbid_change();
create trigger buildings_no_delete before delete on public.buildings
  for each row execute function private.forbid_change();
create trigger portal_tokens_no_delete before delete on public.portal_tokens
  for each row execute function private.forbid_change();
