-- Catégories, fournisseurs, dépenses, récurrentes, budgets, caisse unique
create table public.expense_categories (
  id uuid primary key default gen_random_uuid(),
  building_id uuid not null references public.buildings (id),
  name text not null check (length(btrim(name)) > 0),
  default_axis public.analytic_axis not null default 'syndic',
  sort_order smallint not null default 0,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  unique (building_id, name)
);

create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  building_id uuid not null references public.buildings (id),
  name text not null check (length(btrim(name)) > 0),
  phone text,
  email text,
  notes text,
  created_at timestamptz not null default now()
);
create unique index suppliers_name on public.suppliers (building_id, lower(name));

create table public.recurring_expenses (
  id uuid primary key default gen_random_uuid(),
  building_id uuid not null references public.buildings (id),
  label text not null check (length(btrim(label)) > 0),
  amount numeric(12, 2) not null check (amount > 0),
  category_id uuid not null references public.expense_categories (id),
  supplier_id uuid references public.suppliers (id),
  axis public.analytic_axis not null,
  frequency public.recurring_frequency not null,
  start_date date not null,
  end_date date check (end_date >= start_date),
  active boolean not null default true,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger recurring_expenses_touch before update on public.recurring_expenses
  for each row execute function private.touch_updated_at();

-- Échéance prévisionnelle : ne débite jamais la caisse
create table public.recurring_occurrences (
  id uuid primary key default gen_random_uuid(),
  recurring_id uuid not null references public.recurring_expenses (id),
  due_date date not null,
  amount numeric(12, 2) not null check (amount > 0),
  status public.occurrence_status not null default 'planned',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (recurring_id, due_date)
);
create index recurring_occurrences_due on public.recurring_occurrences (due_date) where status = 'planned';
create trigger recurring_occurrences_touch before update on public.recurring_occurrences
  for each row execute function private.touch_updated_at();

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  building_id uuid not null references public.buildings (id),
  title text not null check (length(btrim(title)) > 0),
  description text,
  status public.project_status not null default 'planned',
  progress smallint not null default 0 check (progress between 0 and 100),
  budget numeric(12, 2) not null default 0 check (budget >= 0),
  start_date date,
  end_date date check (end_date >= start_date),
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger projects_touch before update on public.projects
  for each row execute function private.touch_updated_at();

create table public.project_quotes (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id),
  supplier_id uuid references public.suppliers (id),
  label text not null,
  amount numeric(12, 2) not null check (amount > 0),
  quote_date date,
  accepted boolean not null default false,
  created_by uuid,
  created_at timestamptz not null default now()
);
create index project_quotes_project on public.project_quotes (project_id);

-- Appel de fonds exceptionnel, distinct des cotisations mensuelles
create table public.project_calls (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id),
  title text not null check (length(btrim(title)) > 0),
  total_amount numeric(12, 2) not null check (total_amount > 0),
  split_rule public.split_rule not null,
  due_date date not null,
  created_by uuid,
  created_at timestamptz not null default now(),
  cancelled_at timestamptz,
  cancelled_by uuid
);
create index project_calls_project on public.project_calls (project_id);

create table public.project_contributions (
  id uuid primary key default gen_random_uuid(),
  call_id uuid not null references public.project_calls (id),
  apartment_id uuid not null references public.apartments (id),
  amount numeric(12, 2) not null check (amount >= 0),
  created_at timestamptz not null default now(),
  unique (call_id, apartment_id)
);
create trigger project_contributions_immutable before update or delete on public.project_contributions
  for each row execute function private.forbid_change();

alter table public.payment_allocations
  add constraint payment_allocations_project_contribution_fk
  foreign key (project_contribution_id) references public.project_contributions (id);
create index payment_allocations_contribution on public.payment_allocations (project_contribution_id);

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  building_id uuid not null references public.buildings (id),
  label text not null check (length(btrim(label)) > 0),
  amount numeric(12, 2) not null check (amount > 0),
  expense_date date not null,
  category_id uuid not null references public.expense_categories (id),
  axis public.analytic_axis not null,
  supplier_id uuid references public.suppliers (id),
  method public.payment_method not null default 'cash',
  reference text,
  comment text,
  project_id uuid references public.projects (id),
  recurring_occurrence_id uuid unique references public.recurring_occurrences (id),
  status public.expense_status not null default 'draft',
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
create index expenses_date on public.expenses (expense_date desc);
create index expenses_category on public.expenses (category_id);
create index expenses_project on public.expenses (project_id);

create function private.guard_expense_update() returns trigger
language plpgsql set search_path = '' as $$
declare
  status_cols text[] := array['status', 'validated_by', 'validated_at', 'cancelled_by', 'cancelled_at', 'cancel_reason'];
begin
  if old.status = 'draft' then
    return new; -- un brouillon reste modifiable
  end if;
  if (to_jsonb(new) - status_cols) is distinct from (to_jsonb(old) - status_cols) then
    raise exception 'Une dépense validée ne peut pas être modifiée : annulez-la et ressaisissez-la'
      using errcode = '42501';
  end if;
  if old.status = 'cancelled' and new.status <> 'cancelled' then
    raise exception 'Une dépense annulée ne peut pas être réactivée' using errcode = '42501';
  end if;
  if old.status = 'validated' and new.status = 'draft' then
    raise exception 'Une dépense validée ne peut pas redevenir un brouillon' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger expenses_guard before update on public.expenses
  for each row execute function private.guard_expense_update();
create function private.guard_expense_delete() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.status <> 'draft' then
    raise exception 'Seul un brouillon de dépense peut être supprimé' using errcode = '42501';
  end if;
  return old;
end $$;
create trigger expenses_no_delete before delete on public.expenses
  for each row execute function private.guard_expense_delete();

create table public.budgets (
  id uuid primary key default gen_random_uuid(),
  building_id uuid not null references public.buildings (id),
  year smallint not null check (year between 2020 and 2100),
  notes text,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (building_id, year)
);
create trigger budgets_touch before update on public.budgets
  for each row execute function private.touch_updated_at();

-- month null = ligne annuelle ; 1..12 = ligne mensuelle
create table public.budget_lines (
  id uuid primary key default gen_random_uuid(),
  budget_id uuid not null references public.budgets (id) on delete cascade,
  category_id uuid not null references public.expense_categories (id),
  month smallint check (month between 1 and 12),
  amount numeric(12, 2) not null check (amount >= 0),
  updated_at timestamptz not null default now(),
  unique nulls not distinct (budget_id, category_id, month)
);
create trigger budget_lines_touch before update on public.budget_lines
  for each row execute function private.touch_updated_at();

-- Caisse unique de l'immeuble
create table public.cash_accounts (
  id uuid primary key default gen_random_uuid(),
  building_id uuid not null unique references public.buildings (id),
  name text not null,
  opening_balance numeric(12, 2) not null default 0,
  opening_date date not null,
  created_at timestamptz not null default now()
);
create trigger cash_accounts_no_delete before delete on public.cash_accounts
  for each row execute function private.forbid_change();

-- Journal de caisse : écriture seule, corrections par contrepassation
create table public.cash_movements (
  id uuid primary key default gen_random_uuid(),
  cash_account_id uuid not null references public.cash_accounts (id),
  movement_date date not null,
  direction public.movement_direction not null,
  amount numeric(12, 2) not null check (amount > 0),
  kind public.movement_kind not null,
  axis public.analytic_axis not null,
  source_type text not null check (source_type in ('payment', 'expense', 'other_income', 'adjustment', 'reversal')),
  source_id uuid,
  reverses_id uuid unique references public.cash_movements (id),
  description text not null,
  created_by uuid,
  created_at timestamptz not null default now(),
  check ((kind = 'reversal') = (reverses_id is not null)),
  check (source_type in ('other_income', 'adjustment') or source_id is not null or reverses_id is not null)
);
create index cash_movements_date on public.cash_movements (movement_date desc);
create index cash_movements_source on public.cash_movements (source_type, source_id);
-- Un même paiement / une même dépense ne peut créer qu'un seul mouvement d'origine
create unique index cash_movements_one_per_source on public.cash_movements (source_type, source_id)
  where kind <> 'reversal' and source_id is not null;
create trigger cash_movements_immutable before update or delete on public.cash_movements
  for each row execute function private.forbid_change();

create function private.check_reversal() returns trigger
language plpgsql set search_path = '' as $$
declare
  orig public.cash_movements;
begin
  if new.reverses_id is null then
    return new;
  end if;
  select * into orig from public.cash_movements where id = new.reverses_id;
  if orig.kind = 'reversal' then
    raise exception 'Impossible de contrepasser une contrepassation';
  end if;
  if orig.direction = new.direction or orig.amount <> new.amount or orig.cash_account_id <> new.cash_account_id
     or orig.axis <> new.axis then
    raise exception 'Contrepassation incohérente : même montant, même axe, sens opposé requis';
  end if;
  return new;
end $$;
create trigger cash_movements_check_reversal before insert on public.cash_movements
  for each row execute function private.check_reversal();

create table public.documents (
  id uuid primary key default gen_random_uuid(),
  building_id uuid not null references public.buildings (id),
  entity_type text not null check (entity_type in ('expense', 'project', 'project_quote', 'payment', 'other')),
  entity_id uuid,
  storage_path text not null unique,
  file_name text not null,
  mime_type text not null,
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 10485760),
  uploaded_by uuid,
  created_at timestamptz not null default now(),
  -- Soft delete justifié : un justificatif comptable doit rester traçable
  deleted_at timestamptz
);
create index documents_entity on public.documents (entity_type, entity_id);

create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  building_id uuid not null references public.buildings (id),
  title text not null check (length(btrim(title)) > 0),
  body text not null,
  published_at timestamptz,
  expires_at timestamptz,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger announcements_touch before update on public.announcements
  for each row execute function private.touch_updated_at();
