-- Phase 3 : dépenses, autres mouvements de caisse, dépenses récurrentes, budgets, journal financier

-- ---------------------------------------------------------------------------
-- Une occurrence récurrente peut être repayée si la dépense précédente a été annulée
alter table public.expenses drop constraint expenses_recurring_occurrence_id_key;
create unique index expenses_one_per_occurrence on public.expenses (recurring_occurrence_id)
  where recurring_occurrence_id is not null and status <> 'cancelled';

-- Mouvements saisis directement (autres recettes, écarts de caisse) : protection contre la double soumission
alter table public.cash_movements add column idempotency_key uuid unique;
-- Ordre d'écriture strict du journal (plusieurs mouvements peuvent partager le même horodatage de transaction)
alter table public.cash_movements add column seq bigint generated always as identity unique;

-- Récurrence : la fréquence et la date de départ ne changent plus une fois des occurrences planifiées
create function private.guard_recurring_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (new.frequency is distinct from old.frequency or new.start_date is distinct from old.start_date
      or new.building_id is distinct from old.building_id)
     and exists (select 1 from public.recurring_occurrences where recurring_id = old.id) then
    raise exception 'Fréquence et date de départ non modifiables : arrêtez cette récurrence et créez-en une nouvelle'
      using errcode = '42501';
  end if;
  return new;
end $$;
create trigger recurring_expenses_guard before update on public.recurring_expenses
  for each row execute function private.guard_recurring_update();
create trigger recurring_expenses_no_delete before delete on public.recurring_expenses
  for each row execute function private.forbid_change();
create trigger recurring_occurrences_no_delete before delete on public.recurring_occurrences
  for each row execute function private.forbid_change();

-- ---------------------------------------------------------------------------
-- Contrôles communs
create function private.check_movement_date(p_date date) returns void
language plpgsql stable set search_path = '' as $$
declare
  v_opening date;
begin
  select opening_date into v_opening from public.cash_accounts limit 1;
  if p_date is null or p_date > private.today() then
    raise exception 'La date ne peut pas être dans le futur';
  end if;
  if p_date < v_opening then
    raise exception 'La date est antérieure à l''ouverture de la caisse (%)', to_char(v_opening, 'DD/MM/YYYY');
  end if;
end $$;

create function private.check_amount(p_amount numeric) returns void
language plpgsql immutable set search_path = '' as $$
begin
  if p_amount is null or p_amount <= 0 or p_amount <> round(p_amount, 2) or p_amount >= 10000000000 then
    raise exception 'Montant invalide';
  end if;
end $$;

-- Passe une dépense validée en caisse (un seul mouvement d'origine par dépense)
create function private.post_expense(p_expense public.expenses, p_actor uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.cash_movements (cash_account_id, movement_date, direction, amount, kind, axis, source_type, source_id,
                                     description, created_by)
  select a.id, p_expense.expense_date, 'out', p_expense.amount, 'expense', p_expense.axis, 'expense', p_expense.id,
         format('Dépense — %s', p_expense.label), p_actor
    from public.cash_accounts a where a.building_id = p_expense.building_id;
  if p_expense.recurring_occurrence_id is not null then
    update public.recurring_occurrences set status = 'paid' where id = p_expense.recurring_occurrence_id;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Dépenses
create function public.admin_record_expense(
  p_label text,
  p_amount numeric,
  p_expense_date date,
  p_category_id uuid,
  p_idempotency_key uuid,
  p_axis public.analytic_axis default null,
  p_supplier_id uuid default null,
  p_method public.payment_method default 'cash',
  p_reference text default null,
  p_comment text default null,
  p_validate boolean default true,
  p_occurrence_id uuid default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_existing public.expenses;
  v_category public.expense_categories;
  v_occ public.recurring_occurrences;
  v_exp public.expenses;
begin
  perform private.require_admin();
  if p_idempotency_key is null then
    raise exception 'Clé d''idempotence manquante';
  end if;
  select * into v_existing from public.expenses where idempotency_key = p_idempotency_key;
  if v_existing.id is not null then
    return jsonb_build_object('expense_id', v_existing.id, 'status', v_existing.status, 'duplicate', true);
  end if;
  if p_label is null or length(btrim(p_label)) < 2 then
    raise exception 'Libellé obligatoire';
  end if;
  perform private.check_amount(p_amount);
  perform private.check_movement_date(p_expense_date);
  select * into v_category from public.expense_categories where id = p_category_id;
  if v_category.id is null then
    raise exception 'Catégorie inconnue';
  end if;
  if v_category.archived_at is not null then
    raise exception 'Catégorie archivée';
  end if;
  if p_supplier_id is not null and not exists (select 1 from public.suppliers where id = p_supplier_id) then
    raise exception 'Fournisseur inconnu';
  end if;
  if p_occurrence_id is not null then
    select * into v_occ from public.recurring_occurrences where id = p_occurrence_id for update;
    if v_occ.id is null then
      raise exception 'Échéance récurrente inconnue';
    end if;
    if v_occ.status <> 'planned' then
      raise exception 'Cette échéance récurrente n''est plus à payer';
    end if;
  end if;
  -- Verrou de caisse : sérialise les écritures
  perform 1 from public.cash_accounts where building_id = v_category.building_id for update;

  insert into public.expenses (building_id, label, amount, expense_date, category_id, axis, supplier_id, method, reference,
                               comment, recurring_occurrence_id, status, idempotency_key, created_by, validated_by, validated_at)
  values (v_category.building_id, btrim(p_label), p_amount, p_expense_date, p_category_id,
          coalesce(p_axis, v_category.default_axis), p_supplier_id, coalesce(p_method, 'cash'), nullif(btrim(p_reference), ''),
          nullif(btrim(p_comment), ''), p_occurrence_id, case when p_validate then 'validated' else 'draft' end::public.expense_status,
          p_idempotency_key, auth.uid(),
          case when p_validate then auth.uid() end, case when p_validate then now() end)
  returning * into v_exp;

  if p_validate then
    perform private.post_expense(v_exp, auth.uid());
  end if;
  return jsonb_build_object('expense_id', v_exp.id, 'status', v_exp.status, 'duplicate', false);
end $$;

create function public.admin_validate_expense(p_expense_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_exp public.expenses;
begin
  perform private.require_admin();
  select * into v_exp from public.expenses where id = p_expense_id for update;
  if v_exp.id is null then
    raise exception 'Dépense introuvable';
  end if;
  if v_exp.status <> 'draft' then
    raise exception 'Seul un brouillon peut être validé';
  end if;
  perform private.check_movement_date(v_exp.expense_date);
  if v_exp.recurring_occurrence_id is not null
     and (select status from public.recurring_occurrences where id = v_exp.recurring_occurrence_id) <> 'planned' then
    raise exception 'Cette échéance récurrente n''est plus à payer';
  end if;
  perform 1 from public.cash_accounts where building_id = v_exp.building_id for update;
  update public.expenses set status = 'validated', validated_by = auth.uid(), validated_at = now()
   where id = p_expense_id returning * into v_exp;
  perform private.post_expense(v_exp, auth.uid());
end $$;

-- Brouillon : suppression autorisée (aucun impact comptable)
create function public.admin_delete_expense_draft(p_expense_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  delete from public.expenses where id = p_expense_id and status = 'draft';
  if not found then
    raise exception 'Seul un brouillon peut être supprimé';
  end if;
end $$;

-- Annulation d'une dépense validée : contrepassation traçable
create function public.admin_cancel_expense(p_expense_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_exp public.expenses;
begin
  perform private.require_admin();
  if p_reason is null or length(btrim(p_reason)) < 3 then
    raise exception 'Motif d''annulation obligatoire';
  end if;
  select * into v_exp from public.expenses where id = p_expense_id for update;
  if v_exp.id is null then
    raise exception 'Dépense introuvable';
  end if;
  if v_exp.status <> 'validated' then
    raise exception 'Seule une dépense validée peut être annulée (un brouillon se supprime)';
  end if;
  update public.expenses set status = 'cancelled', cancelled_by = auth.uid(), cancelled_at = now(), cancel_reason = btrim(p_reason)
   where id = p_expense_id;
  insert into public.cash_movements (cash_account_id, movement_date, direction, amount, kind, axis, source_type, source_id,
                                     reverses_id, description, created_by)
  select m.cash_account_id, private.today(), 'in', m.amount, 'reversal', m.axis, 'reversal', p_expense_id, m.id,
         format('Contrepassation — %s — motif : %s', m.description, btrim(p_reason)), auth.uid()
    from public.cash_movements m
   where m.source_type = 'expense' and m.source_id = p_expense_id and m.kind <> 'reversal'
     and not exists (select 1 from public.cash_movements r where r.reverses_id = m.id);
  if v_exp.recurring_occurrence_id is not null then
    update public.recurring_occurrences set status = 'planned' where id = v_exp.recurring_occurrence_id;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Autres mouvements : recette diverse ou écart de caisse constaté
create function public.admin_record_cash_movement(
  p_kind public.movement_kind,
  p_direction public.movement_direction,
  p_amount numeric,
  p_date date,
  p_axis public.analytic_axis,
  p_description text,
  p_idempotency_key uuid
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  perform private.require_admin();
  if p_idempotency_key is null then
    raise exception 'Clé d''idempotence manquante';
  end if;
  select id into v_id from public.cash_movements where idempotency_key = p_idempotency_key;
  if v_id is not null then
    return v_id;
  end if;
  if p_kind not in ('other_income', 'adjustment') then
    raise exception 'Type de mouvement non autorisé ici';
  end if;
  if p_kind = 'other_income' and p_direction <> 'in' then
    raise exception 'Une recette est une entrée';
  end if;
  if p_description is null or length(btrim(p_description)) < 3 then
    raise exception 'Libellé obligatoire';
  end if;
  perform private.check_amount(p_amount);
  perform private.check_movement_date(p_date);
  perform 1 from public.cash_accounts for update;
  insert into public.cash_movements (cash_account_id, movement_date, direction, amount, kind, axis, source_type,
                                     description, idempotency_key, created_by)
  select a.id, p_date, p_direction, p_amount, p_kind, coalesce(p_axis, 'divers'), p_kind::text,
         btrim(p_description), p_idempotency_key, auth.uid()
    from public.cash_accounts a limit 1
  returning id into v_id;
  return v_id;
end $$;

create function public.admin_reverse_movement(p_movement_id uuid, p_reason text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_m public.cash_movements;
  v_id uuid;
begin
  perform private.require_admin();
  if p_reason is null or length(btrim(p_reason)) < 3 then
    raise exception 'Motif obligatoire';
  end if;
  select * into v_m from public.cash_movements where id = p_movement_id for update;
  if v_m.id is null then
    raise exception 'Mouvement introuvable';
  end if;
  if v_m.kind not in ('other_income', 'adjustment') then
    raise exception 'Ce mouvement se corrige depuis son paiement ou sa dépense d''origine';
  end if;
  if exists (select 1 from public.cash_movements where reverses_id = v_m.id) then
    raise exception 'Ce mouvement est déjà contrepassé';
  end if;
  insert into public.cash_movements (cash_account_id, movement_date, direction, amount, kind, axis, source_type, reverses_id,
                                     description, created_by)
  values (v_m.cash_account_id, private.today(), case when v_m.direction = 'in' then 'out' else 'in' end::public.movement_direction,
          v_m.amount, 'reversal', v_m.axis, 'reversal', v_m.id,
          format('Contrepassation — %s — motif : %s', v_m.description, btrim(p_reason)), auth.uid())
  returning id into v_id;
  return v_id;
end $$;

-- ---------------------------------------------------------------------------
-- Dépenses récurrentes : planification (prévisionnel, jamais de débit de caisse)
create function private.plan_recurring(p_until date) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := private.today();
  v_n integer;
begin
  -- Les échéances futures d'une récurrence arrêtée sont abandonnées (jamais supprimées)
  update public.recurring_occurrences o set status = 'skipped'
    from public.recurring_expenses r
   where o.recurring_id = r.id and o.status = 'planned' and o.due_date >= v_today
     and (not r.active or (r.end_date is not null and o.due_date > r.end_date));
  -- Les échéances futures suivent le montant en vigueur
  update public.recurring_occurrences o set amount = r.amount
    from public.recurring_expenses r
   where o.recurring_id = r.id and o.status = 'planned' and o.due_date >= v_today and r.active and o.amount <> r.amount;

  insert into public.recurring_occurrences (recurring_id, due_date, amount)
  select r.id, s.d, r.amount
    from public.recurring_expenses r
    cross join lateral (
      select (r.start_date + make_interval(months => n * case r.frequency
                when 'monthly' then 1 when 'quarterly' then 3 when 'semiannual' then 6 else 12 end))::date as d
        from generate_series(0, 1200) n
    ) s
   where r.active and s.d <= p_until and (r.end_date is null or s.d <= r.end_date)
  on conflict (recurring_id, due_date) do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

create function public.admin_plan_recurring() returns integer
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return private.plan_recurring(private.today() + 90);
end $$;

create function public.admin_skip_occurrence(p_occurrence_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  update public.recurring_occurrences set status = 'skipped' where id = p_occurrence_id and status = 'planned';
  if not found then
    raise exception 'Seule une échéance prévue peut être ignorée';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Vues : journal de caisse (solde cumulé) et consommation des budgets
create view public.cash_journal with (security_invoker = true) as
select m.id, m.seq, m.movement_date, m.direction, m.amount, m.kind, m.axis, m.source_type, m.source_id, m.reverses_id,
       m.description, m.created_at, m.created_by,
       exists (select 1 from public.cash_movements r where r.reverses_id = m.id) as reversed,
       (a.opening_balance + sum(case when m.direction = 'in' then m.amount else -m.amount end)
          over (order by m.movement_date, m.seq))::numeric(12, 2) as balance_after
  from public.cash_movements m
  join public.cash_accounts a on a.id = m.cash_account_id;

create view public.budget_consumption with (security_invoker = true) as
with lines as (
  select b.year, l.category_id, l.month, l.amount from public.budget_lines l join public.budgets b on b.id = l.budget_id
),
annual as (
  select year, category_id,
         coalesce(max(amount) filter (where month is null), sum(amount) filter (where month is not null)) as budget
    from lines group by year, category_id
),
spent as (
  select extract(year from expense_date)::integer as year, extract(month from expense_date)::integer as month,
         category_id, sum(amount) as amount
    from public.expenses where status = 'validated' group by 1, 2, 3
),
rows as (
  select a.year::integer, null::integer as month, a.category_id, a.budget,
         coalesce((select sum(s.amount) from spent s where s.year = a.year and s.category_id = a.category_id), 0) as spent
    from annual a
  union all
  select l.year::integer, l.month::integer, l.category_id, l.amount,
         coalesce((select s.amount from spent s where s.year = l.year and s.month = l.month and s.category_id = l.category_id), 0)
    from lines l where l.month is not null
)
select r.year, r.month, r.category_id, c.name as category_name, r.budget::numeric(12, 2) as budget,
       r.spent::numeric(12, 2) as spent,
       case when r.budget > 0 then round(r.spent * 100 / r.budget, 1) end as percent,
       case
         when r.budget = 0 and r.spent > 0 then 'over'
         when r.budget = 0 then 'ok'
         when r.spent >= r.budget then 'over'
         when r.spent >= r.budget * 0.9 then 'critical'
         when r.spent >= r.budget * 0.75 then 'warning'
         else 'ok'
       end as alert
  from rows r join public.expense_categories c on c.id = r.category_id;

grant select on public.cash_journal, public.budget_consumption to authenticated;

-- ---------------------------------------------------------------------------
-- Droits d'exécution
revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.is_admin() to authenticated;
grant execute on function private.today() to authenticated;
do $$
declare
  f text;
begin
  foreach f in array array[
    'public.admin_record_expense(text, numeric, date, uuid, uuid, public.analytic_axis, uuid, public.payment_method, text, text, boolean, uuid)',
    'public.admin_validate_expense(uuid)',
    'public.admin_delete_expense_draft(uuid)',
    'public.admin_cancel_expense(uuid, text)',
    'public.admin_record_cash_movement(public.movement_kind, public.movement_direction, numeric, date, public.analytic_axis, text, uuid)',
    'public.admin_reverse_movement(uuid, text)',
    'public.admin_plan_recurring()',
    'public.admin_skip_occurrence(uuid)'
  ] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

-- Planification quotidienne des dépenses récurrentes (horizon 90 jours)
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('imm31-recurrentes', '20 0 * * *', 'select private.plan_recurring(private.today() + 90)');
  end if;
end $$;
