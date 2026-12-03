-- IMMEUBLE 31 — Phase 1 : extensions, schéma privé, types énumérés
create extension if not exists pgcrypto with schema extensions;
create extension if not exists btree_gist with schema extensions;

-- Schéma non exposé par l'API : fonctions internes (contrôles, triggers)
create schema if not exists private;
revoke all on schema private from public;

create type public.component_type as enum ('syndic', 'fibre');
create type public.apartment_status as enum ('owner_occupied', 'rented', 'vacant');
create type public.payment_method as enum ('cash', 'transfer', 'cheque', 'deposit', 'other');
create type public.payment_status as enum ('pending', 'validated', 'cancelled');
create type public.expense_status as enum ('draft', 'validated', 'cancelled');
create type public.analytic_axis as enum ('syndic', 'fibre', 'travaux', 'divers');
create type public.movement_direction as enum ('in', 'out');
create type public.movement_kind as enum (
  'contribution_payment', 'project_payment', 'other_income', 'expense', 'reversal', 'adjustment'
);
create type public.recurring_frequency as enum ('monthly', 'quarterly', 'semiannual', 'annual');
create type public.occurrence_status as enum ('planned', 'paid', 'skipped');
create type public.project_status as enum ('planned', 'quoting', 'in_progress', 'done', 'cancelled');
create type public.split_rule as enum ('equal', 'weights', 'manual');

-- Mise à jour automatique de updated_at
create function private.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- Interdiction absolue de modifier / supprimer (journaux financiers, audit)
create function private.forbid_change() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'Opération interdite : % est en écriture seule (utiliser une contrepassation)', tg_table_name
    using errcode = '42501';
end $$;
