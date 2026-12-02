-- Depot Phase 6 — close feature gaps (expenses, DOE income, journals, invites, storage)
-- Apply after schema-phase0..5. Safe to re-run.

-- ---------------------------------------------------------------------------
-- Column aliases / compatibility (hydrate used "learners")
-- ---------------------------------------------------------------------------
alter table public.schools
  add column if not exists learners integer;

update public.schools
set learners = coalesce(learners, learner_count)
where learners is null;

alter table public.schools
  alter column learners set default 0;

-- ---------------------------------------------------------------------------
-- Expenses (§12.5)
-- ---------------------------------------------------------------------------
do $$ begin
  create type public.expense_status as enum (
    'draft', 'pending', 'approved', 'paid', 'cancelled'
  );
exception when duplicate_object then null; end $$;

create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  site_id uuid not null references public.sites (id),
  number text not null,
  expense_date date not null,
  category text not null,
  account_code text not null default '5100',
  description text not null,
  supplier_name text,
  subtotal numeric not null default 0 check (subtotal >= 0),
  vat_amount numeric not null default 0 check (vat_amount >= 0),
  total numeric not null default 0 check (total >= 0),
  vat_rate numeric not null default 0.15,
  attachment_path text,
  status public.expense_status not null default 'draft',
  period_year integer,
  period_month integer,
  created_by uuid references public.profiles (id),
  approved_by uuid references public.profiles (id),
  paid_at timestamptz,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (site_id, number)
);

create index if not exists expenses_site_idx on public.expenses (site_id, expense_date desc);
create index if not exists expenses_status_idx on public.expenses (status);

-- ---------------------------------------------------------------------------
-- Department income / debtors (§12.6, §24)
-- ---------------------------------------------------------------------------
do $$ begin
  create type public.doe_claim_status as enum (
    'draft', 'submitted', 'partially_paid', 'paid', 'cancelled'
  );
exception when duplicate_object then null; end $$;

create table if not exists public.doe_claims (
  id uuid primary key default gen_random_uuid(),
  site_id uuid not null references public.sites (id),
  school_id uuid references public.schools (id),
  school_order_id uuid references public.school_orders (id),
  number text not null,
  claim_date date not null,
  due_date date,
  description text not null,
  learner_count integer,
  feeding_days integer,
  rate_per_learner_day numeric not null default 4.5,
  subtotal numeric not null default 0,
  vat_amount numeric not null default 0,
  total numeric not null default 0,
  amount_received numeric not null default 0,
  status public.doe_claim_status not null default 'draft',
  attachment_path text,
  created_by uuid references public.profiles (id),
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (site_id, number)
);

create index if not exists doe_claims_site_idx on public.doe_claims (site_id, claim_date desc);
create index if not exists doe_claims_status_idx on public.doe_claims (status);

create table if not exists public.doe_receipts (
  id uuid primary key default gen_random_uuid(),
  claim_id uuid not null references public.doe_claims (id) on delete cascade,
  receipt_date date not null,
  amount numeric not null check (amount > 0),
  reference text,
  bank_line_id uuid,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now()
);

create index if not exists doe_receipts_claim_idx on public.doe_receipts (claim_id);

-- ---------------------------------------------------------------------------
-- Manual journals (double-entry stub for books)
-- ---------------------------------------------------------------------------
create table if not exists public.journal_entries (
  id uuid primary key default gen_random_uuid(),
  site_id uuid references public.sites (id),
  number text not null,
  entry_date date not null,
  memo text not null,
  status text not null default 'posted' check (status in ('draft', 'posted', 'void')),
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  unique (number)
);

create table if not exists public.journal_lines (
  id uuid primary key default gen_random_uuid(),
  journal_id uuid not null references public.journal_entries (id) on delete cascade,
  account_code text not null,
  description text,
  debit numeric not null default 0 check (debit >= 0),
  credit numeric not null default 0 check (credit >= 0),
  check (debit = 0 or credit = 0)
);

create index if not exists journal_lines_journal_idx on public.journal_lines (journal_id);

-- ---------------------------------------------------------------------------
-- Staff invites (pending until auth user is created)
-- ---------------------------------------------------------------------------
create table if not exists public.staff_invites (
  id uuid primary key default gen_random_uuid(),
  email text,
  phone text,
  full_name text not null,
  role public.app_role not null,
  site_id uuid references public.sites (id),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'cancelled')),
  invited_by uuid references public.profiles (id),
  invite_token text not null default encode(gen_random_bytes(16), 'hex'),
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  constraint staff_invites_contact check (email is not null or phone is not null)
);

create index if not exists staff_invites_status_idx on public.staff_invites (status);

-- ---------------------------------------------------------------------------
-- Storage buckets for DN / POD / invoices / expenses
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values
  ('depot-docs', 'depot-docs', false)
on conflict (id) do nothing;

drop policy if exists depot_docs_select on storage.objects;
create policy depot_docs_select on storage.objects for select to authenticated
  using (bucket_id = 'depot-docs');

drop policy if exists depot_docs_insert on storage.objects;
create policy depot_docs_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'depot-docs');

drop policy if exists depot_docs_update on storage.objects;
create policy depot_docs_update on storage.objects for update to authenticated
  using (bucket_id = 'depot-docs');

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.expenses enable row level security;
alter table public.doe_claims enable row level security;
alter table public.doe_receipts enable row level security;
alter table public.journal_entries enable row level security;
alter table public.journal_lines enable row level security;
alter table public.staff_invites enable row level security;

drop policy if exists expenses_select on public.expenses;
create policy expenses_select on public.expenses for select to authenticated
  using (public.can_access_site(site_id) or public.is_finance() or public.is_owner());
drop policy if exists expenses_write on public.expenses;
create policy expenses_write on public.expenses for all to authenticated
  using (public.is_owner() or public.is_finance() or (public.is_site_admin() and site_id = public.user_site_id()))
  with check (public.is_owner() or public.is_finance() or (public.is_site_admin() and site_id = public.user_site_id()));

drop policy if exists doe_select on public.doe_claims;
create policy doe_select on public.doe_claims for select to authenticated
  using (public.can_access_site(site_id) or public.is_finance() or public.is_owner());
drop policy if exists doe_write on public.doe_claims;
create policy doe_write on public.doe_claims for all to authenticated
  using (public.is_owner() or public.is_finance())
  with check (public.is_owner() or public.is_finance());

drop policy if exists doe_rcpt_select on public.doe_receipts;
create policy doe_rcpt_select on public.doe_receipts for select to authenticated
  using (exists (
    select 1 from public.doe_claims c where c.id = claim_id
      and (public.can_access_site(c.site_id) or public.is_finance() or public.is_owner())
  ));
drop policy if exists doe_rcpt_write on public.doe_receipts;
create policy doe_rcpt_write on public.doe_receipts for all to authenticated
  using (public.is_owner() or public.is_finance())
  with check (public.is_owner() or public.is_finance());

drop policy if exists journal_select on public.journal_entries;
create policy journal_select on public.journal_entries for select to authenticated
  using (public.is_owner() or public.is_finance());
drop policy if exists journal_write on public.journal_entries;
create policy journal_write on public.journal_entries for all to authenticated
  using (public.is_owner() or public.is_finance())
  with check (public.is_owner() or public.is_finance());

drop policy if exists journal_lines_select on public.journal_lines;
create policy journal_lines_select on public.journal_lines for select to authenticated
  using (exists (
    select 1 from public.journal_entries j where j.id = journal_id
      and (public.is_owner() or public.is_finance())
  ));
drop policy if exists journal_lines_write on public.journal_lines;
create policy journal_lines_write on public.journal_lines for all to authenticated
  using (public.is_owner() or public.is_finance())
  with check (public.is_owner() or public.is_finance());

drop policy if exists invites_select on public.staff_invites;
create policy invites_select on public.staff_invites for select to authenticated
  using (public.is_owner() or public.is_site_admin());
drop policy if exists invites_write on public.staff_invites;
create policy invites_write on public.staff_invites for all to authenticated
  using (public.is_owner() or public.is_site_admin())
  with check (public.is_owner() or public.is_site_admin());

-- Unique helper for payment run lines (idempotent upserts from the app)
do $$ begin
  alter table public.payment_run_lines
    add constraint payment_run_lines_run_invoice_uidx unique (payment_run_id, invoice_id);
exception when duplicate_object then null;
when others then null;
end $$;

-- ---------------------------------------------------------------------------
-- Seed note: create auth users in Supabase Auth UI, then insert profiles.
-- Example (replace UUIDs with real auth.users ids after signup):
--
-- insert into public.profiles (id, full_name, email, role, site_id, status)
-- values
--   ('<owner-uuid>', 'Muzaffar Owner', 'owner@depot.local', 'owner', null, 'active');
-- ---------------------------------------------------------------------------
