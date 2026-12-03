-- Démarrage validé : cotisations dues à partir de janvier 2027, caisse ouverte à 0 DH au 1er janvier 2027
alter table public.buildings
  add column contributions_start date not null default date '2027-01-01'
  check (extract(day from contributions_start) = 1);

update public.contribution_rules set effective_from = date '2027-01-01'
 where effective_from = date '2026-01-01' and effective_to is null;

update public.cash_accounts set opening_date = date '2027-01-01', opening_balance = 0
 where opening_date = date '2026-01-01'
   and not exists (select 1 from public.cash_movements);
