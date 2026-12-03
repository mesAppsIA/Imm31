-- Tarifs historisés, abonnements fibre, échéances, paiements, affectations
create table public.contribution_rules (
  id uuid primary key default gen_random_uuid(),
  building_id uuid not null references public.buildings (id),
  component public.component_type not null,
  amount numeric(12, 2) not null check (amount > 0),
  effective_from date not null check (extract(day from effective_from) = 1),
  effective_to date check (effective_to > effective_from and extract(day from effective_to) = 1),
  created_by uuid,
  created_at timestamptz not null default now(),
  -- Pas deux tarifs actifs en même temps pour une composante
  exclude using gist (
    building_id with =, component with =, daterange(effective_from, effective_to, '[)') with &&
  )
);

create table public.fiber_subscriptions (
  id uuid primary key default gen_random_uuid(),
  apartment_id uuid not null references public.apartments (id),
  start_date date not null,
  end_date date check (end_date > start_date),
  note text,
  created_by uuid,
  created_at timestamptz not null default now(),
  ended_by uuid,
  ended_at timestamptz,
  exclude using gist (apartment_id with =, daterange(start_date, end_date, '[)') with &&)
);
create trigger fiber_subscriptions_no_delete before delete on public.fiber_subscriptions
  for each row execute function private.forbid_change();

create table public.contribution_periods (
  id uuid primary key default gen_random_uuid(),
  building_id uuid not null references public.buildings (id),
  month date not null check (extract(day from month) = 1),
  generated_at timestamptz not null default now(),
  generated_by uuid,
  unique (building_id, month)
);
create trigger contribution_periods_no_delete before delete on public.contribution_periods
  for each row execute function private.forbid_change();

-- Échéance : montant figé à la génération (aucune modification rétroactive)
create table public.contribution_dues (
  id uuid primary key default gen_random_uuid(),
  period_id uuid not null references public.contribution_periods (id),
  apartment_id uuid not null references public.apartments (id),
  component public.component_type not null,
  amount numeric(12, 2) not null check (amount > 0),
  due_date date not null,
  late_from date not null check (late_from >= due_date),
  rule_id uuid not null references public.contribution_rules (id),
  fiber_subscription_id uuid references public.fiber_subscriptions (id),
  created_by uuid,
  created_at timestamptz not null default now(),
  unique (apartment_id, period_id, component),
  check ((component = 'fibre') = (fiber_subscription_id is not null))
);
create index contribution_dues_period on public.contribution_dues (period_id);
create trigger contribution_dues_immutable before update or delete on public.contribution_dues
  for each row execute function private.forbid_change();

-- Régularisation explicite d'une échéance (remise, correction), jamais de modification silencieuse
create table public.contribution_adjustments (
  id uuid primary key default gen_random_uuid(),
  due_id uuid not null references public.contribution_dues (id),
  amount numeric(12, 2) not null check (amount <> 0),
  reason text not null check (length(btrim(reason)) > 2),
  created_by uuid,
  created_at timestamptz not null default now()
);
create index contribution_adjustments_due on public.contribution_adjustments (due_id);
create trigger contribution_adjustments_immutable before update or delete on public.contribution_adjustments
  for each row execute function private.forbid_change();

create table public.payment_transactions (
  id uuid primary key default gen_random_uuid(),
  building_id uuid not null references public.buildings (id),
  apartment_id uuid not null references public.apartments (id),
  amount numeric(12, 2) not null check (amount > 0),
  paid_on date not null,
  method public.payment_method not null,
  reference text,
  note text,
  status public.payment_status not null default 'pending',
  -- Protection contre la double soumission
  idempotency_key uuid not null unique,
  created_by uuid,
  created_at timestamptz not null default now(),
  validated_by uuid,
  validated_at timestamptz,
  cancelled_by uuid,
  cancelled_at timestamptz,
  cancel_reason text,
  check (status <> 'validated' or validated_at is not null),
  check (status <> 'cancelled' or (cancelled_at is not null and cancel_reason is not null))
);
create index payment_transactions_apartment on public.payment_transactions (apartment_id, paid_on desc);

create table public.payment_allocations (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references public.payment_transactions (id),
  due_id uuid references public.contribution_dues (id),
  project_contribution_id uuid, -- FK ajoutée avec les projets
  amount numeric(12, 2) not null check (amount > 0),
  created_by uuid,
  created_at timestamptz not null default now(),
  check (num_nonnulls(due_id, project_contribution_id) = 1)
);
create index payment_allocations_payment on public.payment_allocations (payment_id);
create index payment_allocations_due on public.payment_allocations (due_id);
create trigger payment_allocations_immutable before update or delete on public.payment_allocations
  for each row execute function private.forbid_change();

-- Un paiement : pas de suppression ; seules les transitions de statut sont permises
create function private.guard_payment_update() returns trigger
language plpgsql set search_path = '' as $$
declare
  status_cols text[] := array['status', 'validated_by', 'validated_at', 'cancelled_by', 'cancelled_at', 'cancel_reason'];
begin
  if (to_jsonb(new) - status_cols) is distinct from (to_jsonb(old) - status_cols) then
    raise exception 'Un paiement enregistré ne peut pas être modifié : annulez-le et ressaisissez-le'
      using errcode = '42501';
  end if;
  if old.status = 'cancelled' and new.status <> 'cancelled' then
    raise exception 'Un paiement annulé ne peut pas être réactivé' using errcode = '42501';
  end if;
  if old.status = 'validated' and new.status = 'pending' then
    raise exception 'Un paiement validé ne peut pas revenir en attente' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger payment_transactions_guard before update on public.payment_transactions
  for each row execute function private.guard_payment_update();
create trigger payment_transactions_no_delete before delete on public.payment_transactions
  for each row execute function private.forbid_change();
