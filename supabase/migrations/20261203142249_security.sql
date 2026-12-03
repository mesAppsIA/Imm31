-- Sécurité : RLS sur toutes les tables, droits minimaux, aucun accès anonyme

create function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admin_users where user_id = (select auth.uid()));
$$;

-- Fonctions : aucun droit d'exécution par défaut
revoke execute on all functions in schema public from public, anon, authenticated;
revoke execute on all functions in schema private from public, anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
alter default privileges in schema private revoke execute on functions from public, anon, authenticated;
-- Le droit EXECUTE accordé à PUBLIC est global : il faut le retirer hors schéma
alter default privileges revoke execute on functions from public;

grant usage on schema private to authenticated;
grant execute on function private.is_admin() to authenticated;

-- Tables : on repart de zéro
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;

-- Lecture réservée à l'administrateur (RLS) ; le rôle anonyme n'a aucun droit
grant select on all tables in schema public to authenticated;

do $$
declare
  t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy %I on public.%I for select to authenticated using ((select private.is_admin()))',
      t || '_admin_read', t
    );
  end loop;
end $$;

-- Écritures directes autorisées uniquement pour les données non financières.
-- Toute écriture financière passe par des fonctions transactionnelles (phases 2 et 3).
grant update (owner_name, phone, email, status, share_weight, notes) on public.apartments to authenticated;
grant insert (building_id, name, default_axis, sort_order) on public.expense_categories to authenticated;
grant update (name, default_axis, sort_order, archived_at) on public.expense_categories to authenticated;
grant insert, update on public.suppliers to authenticated;
grant insert, update on public.projects to authenticated;
grant insert, update on public.project_quotes to authenticated;
grant insert, update, delete on public.announcements to authenticated;
grant insert, update on public.recurring_expenses to authenticated;
grant insert (building_id, year, notes) on public.budgets to authenticated;
grant update (notes) on public.budgets to authenticated;
grant insert, update (amount), delete on public.budget_lines to authenticated;
grant insert, update (file_name, deleted_at) on public.documents to authenticated;

do $$
declare
  r record;
begin
  for r in
    select * from (values
      ('apartments', 'update'),
      ('expense_categories', 'insert'), ('expense_categories', 'update'),
      ('suppliers', 'insert'), ('suppliers', 'update'),
      ('projects', 'insert'), ('projects', 'update'),
      ('project_quotes', 'insert'), ('project_quotes', 'update'),
      ('announcements', 'insert'), ('announcements', 'update'), ('announcements', 'delete'),
      ('recurring_expenses', 'insert'), ('recurring_expenses', 'update'),
      ('budgets', 'insert'), ('budgets', 'update'),
      ('budget_lines', 'insert'), ('budget_lines', 'update'), ('budget_lines', 'delete'),
      ('documents', 'insert'), ('documents', 'update')
    ) as v(tbl, op)
  loop
    if r.op = 'insert' then
      execute format('create policy %I on public.%I for insert to authenticated with check ((select private.is_admin()))',
        r.tbl || '_admin_insert', r.tbl);
    elsif r.op = 'update' then
      execute format('create policy %I on public.%I for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()))',
        r.tbl || '_admin_update', r.tbl);
    else
      execute format('create policy %I on public.%I for delete to authenticated using ((select private.is_admin()))',
        r.tbl || '_admin_delete', r.tbl);
    end if;
  end loop;
end $$;

grant select on public.cash_balance to authenticated;

-- Stockage privé des justificatifs (URLs signées uniquement)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('documents', 'documents', false, 10485760,
        array['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic'])
on conflict (id) do update set public = false;

create policy documents_admin_read on storage.objects for select to authenticated
  using (bucket_id = 'documents' and (select private.is_admin()));
create policy documents_admin_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'documents' and (select private.is_admin()));
create policy documents_admin_update on storage.objects for update to authenticated
  using (bucket_id = 'documents' and (select private.is_admin()));
