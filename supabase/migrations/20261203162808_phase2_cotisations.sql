-- Phase 2 : fibre, tarifs, génération mensuelle, paiements, affectations, avances, annulations, portail

-- ---------------------------------------------------------------------------
-- Horloge métier (fuseau Africa/Casablanca). Le paramètre imm31.today n'est
-- utilisable que par une session SQL directe (tests) : l'API ne peut pas le définir.
create function private.today() returns date
language sql stable set search_path = '' as $$
  select coalesce(nullif(current_setting('imm31.today', true), '')::date,
                  (now() at time zone 'Africa/Casablanca')::date);
$$;

-- ---------------------------------------------------------------------------
-- Numéro de reçu séquentiel, attribué à l'enregistrement
alter table public.payment_transactions add column receipt_no integer generated always as identity unique;

-- Un paiement peut produire un mouvement de caisse par axe analytique
drop index public.cash_movements_one_per_source;
create unique index cash_movements_one_per_source on public.cash_movements (source_type, source_id, axis)
  where kind <> 'reversal' and source_id is not null;

-- ---------------------------------------------------------------------------
-- Tarifs : pas de suppression, seule la clôture (effective_to) est permise
create function private.guard_rule_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (to_jsonb(new) - 'effective_to') is distinct from (to_jsonb(old) - 'effective_to') or old.effective_to is not null then
    raise exception 'Un tarif ne se modifie pas : créez un nouveau tarif avec une date d''effet' using errcode = '42501';
  end if;
  if exists (select 1 from public.contribution_dues d join public.contribution_periods p on p.id = d.period_id
              where d.rule_id = new.id and p.month >= new.effective_to) then
    raise exception 'Clôture refusée : des échéances ont déjà été générées avec ce tarif après le %', new.effective_to
      using errcode = '42501';
  end if;
  return new;
end $$;
create trigger contribution_rules_guard before update on public.contribution_rules
  for each row execute function private.guard_rule_update();
create trigger contribution_rules_no_delete before delete on public.contribution_rules
  for each row execute function private.forbid_change();

-- Fibre : seule la clôture d'un abonnement ouvert est permise, jamais avant un mois déjà facturé
create function private.guard_fiber_update() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_last date;
begin
  if (to_jsonb(new) - array['end_date', 'ended_by', 'ended_at']) is distinct from
     (to_jsonb(old) - array['end_date', 'ended_by', 'ended_at']) or old.end_date is not null or new.end_date is null then
    raise exception 'Un abonnement fibre ne se modifie pas : il se clôture, puis un nouvel abonnement peut être créé'
      using errcode = '42501';
  end if;
  select max(p.month) into v_last from public.contribution_dues d
    join public.contribution_periods p on p.id = d.period_id
   where d.fiber_subscription_id = new.id;
  if v_last is not null and new.end_date <= v_last then
    raise exception 'Désactivation rétroactive refusée : la fibre est déjà facturée pour %', to_char(v_last, 'MM/YYYY')
      using errcode = '42501';
  end if;
  return new;
end $$;
create trigger fiber_subscriptions_guard before update on public.fiber_subscriptions
  for each row execute function private.guard_fiber_update();

-- ---------------------------------------------------------------------------
-- Vues de suivi (security_invoker : la RLS des tables s'applique)
create view public.due_balances with (security_invoker = true) as
with base as (
  select d.id as due_id, d.apartment_id, a.number as apartment_number, p.month, d.component,
         d.amount, d.due_date, d.late_from,
         coalesce((select sum(x.amount) from public.contribution_adjustments x where x.due_id = d.id), 0) as adjustments,
         coalesce((select sum(pa.amount) from public.payment_allocations pa
                     join public.payment_transactions pt on pt.id = pa.payment_id
                    where pa.due_id = d.id and pt.status = 'validated'), 0) as paid
    from public.contribution_dues d
    join public.contribution_periods p on p.id = d.period_id
    join public.apartments a on a.id = d.apartment_id
)
select due_id, apartment_id, apartment_number, month, component, amount, due_date, late_from,
       adjustments::numeric(12, 2) as adjustments,
       (amount + adjustments)::numeric(12, 2) as amount_due,
       paid::numeric(12, 2) as paid,
       (amount + adjustments - paid)::numeric(12, 2) as remaining,
       case
         when amount + adjustments - paid <= 0 then 'paid'
         when private.today() >= late_from then 'late'
         when paid > 0 then 'partial'
         else 'due'
       end as status
  from base;

create view public.apartment_balances with (security_invoker = true) as
select a.id as apartment_id, a.number, a.owner_name, a.phone,
       coalesce(d.amount_due, 0)::numeric(12, 2) as total_due,
       coalesce(d.paid, 0)::numeric(12, 2) as total_allocated,
       coalesce(d.remaining, 0)::numeric(12, 2) as outstanding,
       coalesce(d.arrears, 0)::numeric(12, 2) as arrears,
       coalesce(d.late_count, 0)::integer as late_count,
       coalesce(p.received, 0)::numeric(12, 2) as total_received,
       (coalesce(p.received, 0) - coalesce(p.allocated, 0))::numeric(12, 2) as credit
  from public.apartments a
  left join (
    select apartment_id, sum(amount_due) as amount_due, sum(paid) as paid, sum(remaining) as remaining,
           sum(remaining) filter (where status = 'late') as arrears,
           count(*) filter (where status = 'late') as late_count
      from public.due_balances group by apartment_id
  ) d on d.apartment_id = a.id
  left join (
    select pt.apartment_id, sum(pt.amount) as received,
           sum((select coalesce(sum(pa.amount), 0) from public.payment_allocations pa where pa.payment_id = pt.id)) as allocated
      from public.payment_transactions pt where pt.status = 'validated' group by pt.apartment_id
  ) p on p.apartment_id = a.id;

grant select on public.due_balances, public.apartment_balances to authenticated;

-- ---------------------------------------------------------------------------
-- Affectation automatique des avances (paiements non entièrement affectés)
-- Ordre : paiements les plus anciens d'abord, échéances les plus anciennes, syndic avant fibre.
create function private.apply_credit(p_apartment uuid, p_actor uuid) returns numeric
language plpgsql security definer set search_path = '' as $$
declare
  pay record;
  due record;
  v_left numeric(12, 2);
  v_take numeric(12, 2);
  v_total numeric(12, 2) := 0;
begin
  for pay in
    select pt.id, pt.amount - coalesce((select sum(pa.amount) from public.payment_allocations pa where pa.payment_id = pt.id), 0) as left_amount
      from public.payment_transactions pt
     where pt.apartment_id = p_apartment and pt.status = 'validated'
     order by pt.paid_on, pt.created_at, pt.id
  loop
    continue when pay.left_amount <= 0;
    v_left := pay.left_amount;
    for due in
      select db.due_id, db.remaining from public.due_balances db
       where db.apartment_id = p_apartment and db.remaining > 0
       order by db.month, db.component
    loop
      exit when v_left <= 0;
      v_take := least(v_left, due.remaining);
      insert into public.payment_allocations (payment_id, due_id, amount, created_by)
      values (pay.id, due.due_id, v_take, p_actor);
      v_left := v_left - v_take;
      v_total := v_total + v_take;
    end loop;
  end loop;
  return v_total;
end $$;

-- ---------------------------------------------------------------------------
-- Génération d'un mois : idempotente, montants figés au tarif en vigueur
create function private.generate_month(p_month date, p_actor uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_building public.buildings;
  v_period uuid;
  v_rule public.contribution_rules;
  v_count integer := 0;
  v_n integer;
  ap record;
begin
  if p_month is null or extract(day from p_month) <> 1 then
    raise exception 'Le mois doit être le 1er du mois';
  end if;
  select * into v_building from public.buildings limit 1;
  if p_month < v_building.contributions_start then
    raise exception 'Les cotisations commencent en %', to_char(v_building.contributions_start, 'MM/YYYY');
  end if;

  insert into public.contribution_periods (building_id, month, generated_by)
  values (v_building.id, p_month, p_actor)
  on conflict (building_id, month) do nothing;
  select id into v_period from public.contribution_periods where building_id = v_building.id and month = p_month;

  -- Syndic : obligatoire pour les 15 appartements
  select * into v_rule from public.contribution_rules
   where building_id = v_building.id and component = 'syndic'
     and effective_from <= p_month and (effective_to is null or effective_to > p_month);
  if v_rule.id is null then
    raise exception 'Aucun tarif syndic en vigueur pour %', to_char(p_month, 'MM/YYYY');
  end if;
  insert into public.contribution_dues (period_id, apartment_id, component, amount, due_date, late_from, rule_id, created_by)
  select v_period, a.id, 'syndic', v_rule.amount,
         p_month + (v_building.due_day - 1), p_month + (v_building.late_from_day - 1), v_rule.id, p_actor
    from public.apartments a where a.building_id = v_building.id
  on conflict (apartment_id, period_id, component) do nothing;
  get diagnostics v_n = row_count;
  v_count := v_count + v_n;

  -- Fibre : uniquement les abonnements actifs le 1er du mois
  select * into v_rule from public.contribution_rules
   where building_id = v_building.id and component = 'fibre'
     and effective_from <= p_month and (effective_to is null or effective_to > p_month);
  if v_rule.id is null then
    if exists (select 1 from public.fiber_subscriptions f where f.start_date <= p_month and (f.end_date is null or f.end_date > p_month)) then
      raise exception 'Aucun tarif fibre en vigueur pour %', to_char(p_month, 'MM/YYYY');
    end if;
  else
    insert into public.contribution_dues (period_id, apartment_id, component, amount, due_date, late_from, rule_id,
                                          fiber_subscription_id, created_by)
    select v_period, f.apartment_id, 'fibre', v_rule.amount,
           p_month + (v_building.due_day - 1), p_month + (v_building.late_from_day - 1), v_rule.id, f.id, p_actor
      from public.fiber_subscriptions f
     where f.start_date <= p_month and (f.end_date is null or f.end_date > p_month)
    on conflict (apartment_id, period_id, component) do nothing;
    get diagnostics v_n = row_count;
    v_count := v_count + v_n;
  end if;

  -- Les avances existantes couvrent automatiquement les nouvelles échéances
  for ap in select id from public.apartments where building_id = v_building.id order by number for update loop
    perform private.apply_credit(ap.id, p_actor);
  end loop;
  return v_count;
end $$;

-- Rattrapage : génère tous les mois manquants jusqu'au mois courant (appel planifié quotidien)
create function private.ensure_periods() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_start date;
  v_month date;
  v_count integer := 0;
begin
  select contributions_start into v_start from public.buildings limit 1;
  v_month := v_start;
  while v_month <= date_trunc('month', private.today())::date loop
    if not exists (select 1 from public.contribution_periods where month = v_month) then
      v_count := v_count + private.generate_month(v_month, null);
    end if;
    v_month := (v_month + interval '1 month')::date;
  end loop;
  return v_count;
end $$;

create function public.admin_generate_month(p_month date) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_month date := date_trunc('month', p_month)::date;
begin
  perform private.require_admin();
  if v_month > (date_trunc('month', private.today()) + interval '1 month')::date then
    raise exception 'Impossible de générer au-delà du mois prochain';
  end if;
  return private.generate_month(v_month, auth.uid());
end $$;

-- ---------------------------------------------------------------------------
-- Tarifs historisés
create function public.admin_set_rule(p_component public.component_type, p_amount numeric, p_effective_from date)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_building uuid;
  v_id uuid;
begin
  perform private.require_admin();
  if p_amount is null or p_amount <= 0 or p_amount <> round(p_amount, 2) then
    raise exception 'Montant invalide';
  end if;
  if extract(day from p_effective_from) <> 1 then
    raise exception 'La date d''effet doit être le 1er du mois';
  end if;
  if exists (select 1 from public.contribution_periods where month >= p_effective_from) then
    raise exception 'Changement rétroactif refusé : des échéances existent déjà à partir de %', to_char(p_effective_from, 'MM/YYYY');
  end if;
  select id into v_building from public.buildings limit 1;
  update public.contribution_rules set effective_to = p_effective_from
   where building_id = v_building and component = p_component and effective_to is null and effective_from < p_effective_from;
  insert into public.contribution_rules (building_id, component, amount, effective_from, created_by)
  values (v_building, p_component, p_amount, p_effective_from, auth.uid())
  returning id into v_id;
  return v_id;
end $$;

-- ---------------------------------------------------------------------------
-- Fibre : activation / désactivation, jamais rétroactives
create function public.admin_set_fiber(p_apartment_number integer, p_active boolean, p_date date, p_note text default null)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_apartment uuid;
  v_sub public.fiber_subscriptions;
begin
  perform private.require_admin();
  select id into v_apartment from public.apartments where number = p_apartment_number for update;
  if v_apartment is null then
    raise exception 'Appartement % inconnu', p_apartment_number;
  end if;
  if p_date is null or p_date < private.today() then
    raise exception 'La date ne peut pas être dans le passé (aucun changement rétroactif)';
  end if;
  select * into v_sub from public.fiber_subscriptions where apartment_id = v_apartment and end_date is null;

  if p_active then
    if v_sub.id is not null then
      raise exception 'La fibre est déjà active pour cet appartement';
    end if;
    insert into public.fiber_subscriptions (apartment_id, start_date, note, created_by)
    values (v_apartment, p_date, nullif(btrim(p_note), ''), auth.uid())
    returning * into v_sub;
  else
    if v_sub.id is null then
      raise exception 'Aucun abonnement fibre actif pour cet appartement';
    end if;
    if p_date <= v_sub.start_date then
      raise exception 'La date de fin doit être postérieure au début de l''abonnement';
    end if;
    update public.fiber_subscriptions set end_date = p_date, ended_by = auth.uid(), ended_at = now()
     where id = v_sub.id returning * into v_sub;
  end if;
  return v_sub.id;
end $$;

-- ---------------------------------------------------------------------------
-- Encaissement : validé en une étape, idempotent, affecté et tracé en caisse
create function public.admin_record_payment(
  p_apartment_number integer,
  p_amount numeric,
  p_paid_on date,
  p_method public.payment_method,
  p_idempotency_key uuid,
  p_reference text default null,
  p_note text default null,
  p_allocations jsonb default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_apartment public.apartments;
  v_existing public.payment_transactions;
  v_payment public.payment_transactions;
  v_account public.cash_accounts;
  v_alloc jsonb;
  v_syndic numeric(12, 2);
  v_fibre numeric(12, 2);
  v_rest numeric(12, 2);
begin
  perform private.require_admin();
  if p_idempotency_key is null then
    raise exception 'Clé d''idempotence manquante';
  end if;

  select * into v_existing from public.payment_transactions where idempotency_key = p_idempotency_key;
  if v_existing.id is not null then
    return jsonb_build_object('payment_id', v_existing.id, 'receipt_no', v_existing.receipt_no, 'duplicate', true);
  end if;

  select * into v_apartment from public.apartments where number = p_apartment_number for update;
  if v_apartment.id is null then
    raise exception 'Appartement % inconnu', p_apartment_number;
  end if;
  if p_amount is null or p_amount <= 0 or p_amount <> round(p_amount, 2) then
    raise exception 'Montant invalide';
  end if;
  select * into v_account from public.cash_accounts where building_id = v_apartment.building_id;
  if p_paid_on is null or p_paid_on > private.today() then
    raise exception 'La date de paiement ne peut pas être dans le futur';
  end if;
  if p_paid_on < v_account.opening_date then
    raise exception 'La date de paiement est antérieure à l''ouverture de la caisse (%)', to_char(v_account.opening_date, 'DD/MM/YYYY');
  end if;

  insert into public.payment_transactions (building_id, apartment_id, amount, paid_on, method, reference, note, status,
                                           idempotency_key, created_by, validated_by, validated_at)
  values (v_apartment.building_id, v_apartment.id, p_amount, p_paid_on, p_method, nullif(btrim(p_reference), ''),
          nullif(btrim(p_note), ''), 'validated', p_idempotency_key, auth.uid(), auth.uid(), now())
  returning * into v_payment;

  -- Affectations explicites (prioritaires), puis le reste en FIFO
  if p_allocations is not null and jsonb_typeof(p_allocations) = 'array' then
    for v_alloc in select * from jsonb_array_elements(p_allocations) loop
      insert into public.payment_allocations (payment_id, due_id, amount, created_by)
      values (v_payment.id, (v_alloc ->> 'due_id')::uuid, (v_alloc ->> 'amount')::numeric, auth.uid());
    end loop;
    set constraints public.payment_allocations_integrity immediate;
    set constraints public.payment_allocations_integrity deferred;
  end if;
  perform private.apply_credit(v_apartment.id, auth.uid());

  -- Caisse : un mouvement par axe ; la part non affectée est une avance (axe divers)
  select coalesce(sum(pa.amount) filter (where d.component = 'syndic'), 0),
         coalesce(sum(pa.amount) filter (where d.component = 'fibre'), 0)
    into v_syndic, v_fibre
    from public.payment_allocations pa join public.contribution_dues d on d.id = pa.due_id
   where pa.payment_id = v_payment.id;
  v_rest := p_amount - v_syndic - v_fibre;

  insert into public.cash_movements (cash_account_id, movement_date, direction, amount, kind, axis, source_type, source_id,
                                     description, created_by)
  select v_account.id, p_paid_on, 'in', m.amount, 'contribution_payment', m.axis::public.analytic_axis, 'payment', v_payment.id,
         format('Paiement appt %s — reçu n° %s%s', v_apartment.number, v_payment.receipt_no, m.label), auth.uid()
    from (values (v_syndic, 'syndic', ' (syndic)'), (v_fibre, 'fibre', ' (fibre)'), (v_rest, 'divers', ' (avance)')) as m(amount, axis, label)
   where m.amount > 0;

  return jsonb_build_object('payment_id', v_payment.id, 'receipt_no', v_payment.receipt_no, 'duplicate', false,
                            'allocated', v_syndic + v_fibre, 'credit', v_rest);
end $$;

-- Annulation : le paiement reste visible (statut annulé), la caisse est contrepassée
create function public.admin_cancel_payment(p_payment_id uuid, p_reason text) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_payment public.payment_transactions;
  v_count integer;
begin
  perform private.require_admin();
  if p_reason is null or length(btrim(p_reason)) < 3 then
    raise exception 'Motif d''annulation obligatoire';
  end if;
  select * into v_payment from public.payment_transactions where id = p_payment_id;
  if v_payment.id is null then
    raise exception 'Paiement introuvable';
  end if;
  perform 1 from public.apartments where id = v_payment.apartment_id for update;
  select * into v_payment from public.payment_transactions where id = p_payment_id for update;
  if v_payment.status = 'cancelled' then
    raise exception 'Ce paiement est déjà annulé';
  end if;

  update public.payment_transactions
     set status = 'cancelled', cancelled_by = auth.uid(), cancelled_at = now(), cancel_reason = btrim(p_reason)
   where id = p_payment_id;

  insert into public.cash_movements (cash_account_id, movement_date, direction, amount, kind, axis, source_type, source_id,
                                     reverses_id, description, created_by)
  select m.cash_account_id, private.today(), 'out', m.amount, 'reversal', m.axis, 'reversal', p_payment_id, m.id,
         format('Contrepassation — %s — motif : %s', m.description, btrim(p_reason)), auth.uid()
    from public.cash_movements m
   where m.source_type = 'payment' and m.source_id = p_payment_id and m.kind <> 'reversal'
     and not exists (select 1 from public.cash_movements r where r.reverses_id = m.id);
  get diagnostics v_count = row_count;

  -- Les échéances rouvertes peuvent être couvertes par d'autres avances
  perform private.apply_credit(v_payment.apartment_id, auth.uid());
  return v_count;
end $$;

-- Régularisation d'une échéance (remise ou majoration), motivée et tracée
create function public.admin_adjust_due(p_due_id uuid, p_amount numeric, p_reason text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_due public.due_balances;
  v_id uuid;
begin
  perform private.require_admin();
  if p_amount is null or p_amount = 0 or p_amount <> round(p_amount, 2) then
    raise exception 'Montant de régularisation invalide';
  end if;
  if p_reason is null or length(btrim(p_reason)) < 3 then
    raise exception 'Motif de régularisation obligatoire';
  end if;
  select * into v_due from public.due_balances where due_id = p_due_id;
  if v_due.due_id is null then
    raise exception 'Échéance introuvable';
  end if;
  perform 1 from public.apartments where id = v_due.apartment_id for update;
  if v_due.amount_due + p_amount < v_due.paid then
    raise exception 'Régularisation refusée : le montant dû deviendrait inférieur au montant déjà payé (% DH)', v_due.paid;
  end if;
  insert into public.contribution_adjustments (due_id, amount, reason, created_by)
  values (p_due_id, p_amount, btrim(p_reason), auth.uid())
  returning id into v_id;
  perform private.apply_credit(v_due.apartment_id, auth.uid());
  return v_id;
end $$;

-- ---------------------------------------------------------------------------
-- Portail : résolution du jeton commune (limitation, journalisation)
create function private.portal_resolve(p_token text, p_client text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_client bytea := case when p_client is null then null else private.hash_text(p_client) end;
  v_token public.portal_tokens;
begin
  if (select count(*) from public.portal_access_log
       where not success and attempted_at > now() - interval '1 minute') >= 100
     or (v_client is not null and (select count(*) from public.portal_access_log
       where client_hash = v_client and not success and attempted_at > now() - interval '15 minutes') >= 10) then
    return jsonb_build_object('error', 'rate_limited');
  end if;
  if p_token is not null and p_token ~ '^[A-Za-z0-9_-]{43}$' then
    select * into v_token from public.portal_tokens
     where token_hash = private.hash_text(p_token) and revoked_at is null;
  end if;
  if v_token.id is null then
    insert into public.portal_access_log (client_hash, success) values (v_client, false);
    return jsonb_build_object('error', 'invalid');
  end if;
  insert into public.portal_access_log (client_hash, token_id, success) values (v_client, v_token.id, true);
  return jsonb_build_object('apartment_id', v_token.apartment_id);
end $$;

drop function public.portal_situation(text, text);
create function public.portal_situation(p_token text, p_client text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_auth jsonb := private.portal_resolve(p_token, p_client);
  v_apartment public.apartments;
  v_building public.buildings;
  v_today date := private.today();
  v_balance public.apartment_balances;
begin
  if v_auth ? 'error' then
    return v_auth;
  end if;
  select * into v_apartment from public.apartments where id = (v_auth ->> 'apartment_id')::uuid;
  select * into v_building from public.buildings where id = v_apartment.building_id;
  select * into v_balance from public.apartment_balances where apartment_id = v_apartment.id;

  return jsonb_build_object(
    'building', jsonb_build_object('name', v_building.name, 'currency', v_building.currency),
    'today', v_today,
    'apartment', jsonb_build_object(
      'number', v_apartment.number,
      'owner_name', v_apartment.owner_name,
      'fiber_active', exists (
        select 1 from public.fiber_subscriptions f
         where f.apartment_id = v_apartment.id and f.start_date <= v_today and (f.end_date is null or f.end_date > v_today)
      )
    ),
    'summary', jsonb_build_object(
      'outstanding', v_balance.outstanding,
      'arrears', v_balance.arrears,
      'late_count', v_balance.late_count,
      'credit', v_balance.credit,
      'total_received', v_balance.total_received
    ),
    'dues', coalesce((
      select jsonb_agg(jsonb_build_object(
               'month', d.month, 'component', d.component, 'amount_due', d.amount_due, 'paid', d.paid,
               'remaining', d.remaining, 'status', d.status, 'late_from', d.late_from)
             order by d.month desc, d.component)
        from public.due_balances d
       where d.apartment_id = v_apartment.id and d.month >= (date_trunc('month', v_today) - interval '23 months')
    ), '[]'::jsonb),
    'payments', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', p.id, 'receipt_no', p.receipt_no, 'paid_on', p.paid_on, 'amount', p.amount, 'method', p.method)
             order by p.paid_on desc, p.receipt_no desc)
        from (select * from public.payment_transactions
               where apartment_id = v_apartment.id and status = 'validated'
               order by paid_on desc, receipt_no desc limit 50) p
    ), '[]'::jsonb),
    'cash_balance', (select balance from public.cash_balance limit 1)
  );
end $$;

-- Données d'un reçu, limitées au paiement validé de l'appartement du jeton
create function public.portal_receipt(p_token text, p_payment_id uuid, p_client text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_auth jsonb := private.portal_resolve(p_token, p_client);
  v_payment public.payment_transactions;
begin
  if v_auth ? 'error' then
    return v_auth;
  end if;
  select * into v_payment from public.payment_transactions
   where id = p_payment_id and apartment_id = (v_auth ->> 'apartment_id')::uuid and status = 'validated';
  if v_payment.id is null then
    return jsonb_build_object('error', 'not_found');
  end if;
  return private.receipt_data(v_payment.id);
end $$;

-- Contenu d'un reçu (commun admin / portail)
create function private.receipt_data(p_payment_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'receipt_no', p.receipt_no, 'status', p.status, 'paid_on', p.paid_on, 'amount', p.amount, 'method', p.method,
    'reference', p.reference, 'validated_at', p.validated_at, 'cancelled_at', p.cancelled_at,
    'building', b.name, 'apartment_number', a.number, 'owner_name', a.owner_name,
    'allocations', coalesce((
      select jsonb_agg(jsonb_build_object('month', per.month, 'component', d.component, 'amount', pa.amount)
                       order by per.month, d.component)
        from public.payment_allocations pa
        join public.contribution_dues d on d.id = pa.due_id
        join public.contribution_periods per on per.id = d.period_id
       where pa.payment_id = p.id), '[]'::jsonb),
    'unallocated', p.amount - coalesce((select sum(amount) from public.payment_allocations where payment_id = p.id), 0)
  )
    from public.payment_transactions p
    join public.apartments a on a.id = p.apartment_id
    join public.buildings b on b.id = p.building_id
   where p.id = p_payment_id;
$$;

create function public.admin_receipt(p_payment_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return private.receipt_data(p_payment_id);
end $$;

-- ---------------------------------------------------------------------------
-- Droits d'exécution : explicites et minimaux
revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.is_admin() to authenticated;
-- Les vues de suivi (security_invoker) calculent les retards avec la date métier
grant execute on function private.today() to authenticated;
revoke execute on function public.admin_generate_month(date) from public, anon;
revoke execute on function public.admin_set_rule(public.component_type, numeric, date) from public, anon;
revoke execute on function public.admin_set_fiber(integer, boolean, date, text) from public, anon;
revoke execute on function public.admin_record_payment(integer, numeric, date, public.payment_method, uuid, text, text, jsonb) from public, anon;
revoke execute on function public.admin_cancel_payment(uuid, text) from public, anon;
revoke execute on function public.admin_adjust_due(uuid, numeric, text) from public, anon;
revoke execute on function public.admin_receipt(uuid) from public, anon;
revoke execute on function public.portal_situation(text, text) from public, authenticated;
revoke execute on function public.portal_receipt(text, uuid, text) from public, authenticated;
grant execute on function public.admin_generate_month(date) to authenticated;
grant execute on function public.admin_set_rule(public.component_type, numeric, date) to authenticated;
grant execute on function public.admin_set_fiber(integer, boolean, date, text) to authenticated;
grant execute on function public.admin_record_payment(integer, numeric, date, public.payment_method, uuid, text, text, jsonb) to authenticated;
grant execute on function public.admin_cancel_payment(uuid, text) to authenticated;
grant execute on function public.admin_adjust_due(uuid, numeric, text) to authenticated;
grant execute on function public.admin_receipt(uuid) to authenticated;
grant execute on function public.portal_situation(text, text) to anon;
grant execute on function public.portal_receipt(text, uuid, text) to anon;

-- ---------------------------------------------------------------------------
-- Génération automatique : tâche quotidienne idempotente (si pg_cron est disponible)
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    execute 'create extension if not exists pg_cron';
    perform cron.schedule('imm31-generation-mensuelle', '15 0 * * *', 'select private.ensure_periods()');
  end if;
end $$;
