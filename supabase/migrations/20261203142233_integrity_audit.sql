-- Intégrité des affectations de paiement (vérifiée en fin de transaction)
create function private.check_allocation() returns trigger
language plpgsql set search_path = '' as $$
declare
  p public.payment_transactions;
  v_allocated numeric(12, 2);
  v_target numeric(12, 2);
  v_paid numeric(12, 2);
  v_apartment uuid;
begin
  select * into p from public.payment_transactions where id = new.payment_id;
  if p.status = 'cancelled' then
    raise exception 'Impossible d''affecter un paiement annulé';
  end if;

  select coalesce(sum(amount), 0) into v_allocated
    from public.payment_allocations where payment_id = new.payment_id;
  if v_allocated > p.amount then
    raise exception 'Les affectations (% DH) dépassent le paiement (% DH)', v_allocated, p.amount;
  end if;

  if new.due_id is not null then
    select d.amount + coalesce((select sum(a.amount) from public.contribution_adjustments a where a.due_id = d.id), 0),
           d.apartment_id
      into v_target, v_apartment
      from public.contribution_dues d where d.id = new.due_id;
    select coalesce(sum(pa.amount), 0) into v_paid
      from public.payment_allocations pa
      join public.payment_transactions pt on pt.id = pa.payment_id
     where pa.due_id = new.due_id and pt.status <> 'cancelled';
  else
    select c.amount, c.apartment_id into v_target, v_apartment
      from public.project_contributions c where c.id = new.project_contribution_id;
    select coalesce(sum(pa.amount), 0) into v_paid
      from public.payment_allocations pa
      join public.payment_transactions pt on pt.id = pa.payment_id
     where pa.project_contribution_id = new.project_contribution_id and pt.status <> 'cancelled';
  end if;

  if v_apartment <> p.apartment_id then
    raise exception 'Affectation refusée : l''échéance appartient à un autre appartement';
  end if;
  if v_paid > v_target then
    raise exception 'Affectation refusée : montant supérieur au reste dû (% DH payés pour % DH dus)', v_paid, v_target;
  end if;
  return null;
end $$;

create constraint trigger payment_allocations_integrity after insert on public.payment_allocations
  deferrable initially deferred
  for each row execute function private.check_allocation();

-- Une régularisation ne peut pas rendre une échéance négative
create function private.check_adjustment() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_total numeric(12, 2);
begin
  select d.amount + coalesce(sum(a.amount), 0) into v_total
    from public.contribution_dues d
    left join public.contribution_adjustments a on a.due_id = d.id
   where d.id = new.due_id
   group by d.amount;
  if v_total < 0 then
    raise exception 'Régularisation refusée : le montant dû deviendrait négatif';
  end if;
  return null;
end $$;
create constraint trigger contribution_adjustments_integrity after insert on public.contribution_adjustments
  deferrable initially deferred
  for each row execute function private.check_adjustment();

-- Journal d'audit : qui, quand, quoi (avant / après)
create table public.audit_logs (
  id bigint generated always as identity primary key,
  occurred_at timestamptz not null default now(),
  actor_id uuid,
  actor_role text,
  action text not null check (action in ('INSERT', 'UPDATE', 'DELETE')),
  table_name text not null,
  record_id text,
  old_data jsonb,
  new_data jsonb
);
create index audit_logs_record on public.audit_logs (table_name, record_id);
create index audit_logs_time on public.audit_logs (occurred_at desc);
create trigger audit_logs_immutable before update or delete on public.audit_logs
  for each row execute function private.forbid_change();

create function private.audit_row() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_old jsonb;
  v_new jsonb;
  v_claims jsonb := nullif(current_setting('request.jwt.claims', true), '')::jsonb;
begin
  if tg_op in ('UPDATE', 'DELETE') then
    v_old := to_jsonb(old) - 'token_hash';
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    v_new := to_jsonb(new) - 'token_hash';
  end if;
  if tg_op = 'UPDATE' and (v_old - 'updated_at') = (v_new - 'updated_at') then
    return null;
  end if;
  insert into public.audit_logs (actor_id, actor_role, action, table_name, record_id, old_data, new_data)
  values (
    auth.uid(),
    coalesce(v_claims ->> 'role', current_user),
    tg_op,
    tg_table_name,
    coalesce(v_new ->> 'id', v_old ->> 'id', v_new ->> 'user_id', v_old ->> 'user_id'),
    v_old,
    v_new
  );
  return null;
end $$;

do $$
declare
  t text;
begin
  foreach t in array array[
    'buildings', 'apartments', 'admin_users', 'portal_tokens', 'contribution_rules', 'fiber_subscriptions',
    'contribution_periods', 'contribution_dues', 'contribution_adjustments', 'payment_transactions',
    'payment_allocations', 'expense_categories', 'suppliers', 'recurring_expenses', 'recurring_occurrences',
    'projects', 'project_quotes', 'project_calls', 'project_contributions', 'expenses', 'budgets',
    'budget_lines', 'cash_accounts', 'cash_movements', 'documents', 'announcements'
  ] loop
    execute format(
      'create trigger %I after insert or update or delete on public.%I for each row execute function private.audit_row()',
      t || '_audit', t
    );
  end loop;
end $$;

-- Solde de caisse vérifiable à partir du journal
create view public.cash_balance with (security_invoker = true) as
select
  a.id as cash_account_id,
  a.name,
  a.opening_balance,
  a.opening_date,
  coalesce(sum(m.amount) filter (where m.direction = 'in'), 0)::numeric(12, 2) as total_in,
  coalesce(sum(m.amount) filter (where m.direction = 'out'), 0)::numeric(12, 2) as total_out,
  (a.opening_balance + coalesce(sum(case when m.direction = 'in' then m.amount else -m.amount end), 0))::numeric(12, 2) as balance
from public.cash_accounts a
left join public.cash_movements m on m.cash_account_id = a.id
group by a.id;
