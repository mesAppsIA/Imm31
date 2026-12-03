-- Données initiales : immeuble, 15 appartements, catégories, tarifs, caisse unique
-- (idempotent : peut être rejoué sans doublon)
insert into public.buildings (name) values ('IMMEUBLE 31') on conflict do nothing;

insert into public.apartments (building_id, number)
select b.id, n from public.buildings b, generate_series(1, 15) n
on conflict (building_id, number) do nothing;

insert into public.expense_categories (building_id, name, default_axis, sort_order)
select b.id, c.name, c.axis::public.analytic_axis, c.ord
  from public.buildings b,
  (values ('Nettoyage', 'syndic', 1), ('Électricité', 'syndic', 2), ('Eau', 'syndic', 3),
          ('Fibre', 'fibre', 4), ('Ascenseur', 'syndic', 5), ('Gardiennage', 'syndic', 6),
          ('Maintenance', 'syndic', 7), ('Réparations', 'syndic', 8), ('Travaux', 'travaux', 9),
          ('Divers', 'divers', 10)) as c(name, axis, ord)
on conflict (building_id, name) do nothing;

-- Tarifs de référence (date d'effet à confirmer : début des cotisations)
insert into public.contribution_rules (building_id, component, amount, effective_from)
select b.id, r.component::public.component_type, r.amount, date '2026-01-01'
  from public.buildings b, (values ('syndic', 200.00), ('fibre', 100.00)) as r(component, amount)
 where not exists (select 1 from public.contribution_rules);

insert into public.cash_accounts (building_id, name, opening_balance, opening_date)
select b.id, 'Caisse IMMEUBLE 31', 0, date '2026-01-01' from public.buildings b
on conflict (building_id) do nothing;
