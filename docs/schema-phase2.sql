-- Depot Phase 2 accounting tables (SPEC §12, §17, §24, §25.5–25.6)
-- Apply after schema-phase0.sql and schema-phase1.sql

do $$ begin
  create type public.invoice_match_status as enum (
    'unmatched', 'matched', 'exception', 'exception_approved'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.recon_line_status as enum (
    'unmatched', 'suggested', 'confirmed', 'ignored'
  );
exception when duplicate_object then null; end $$;

-- PO lines
create table if not exists public.purchase_order_lines (
  id uuid primary key default gen_random_uuid(),
  po_id uuid not null references public.purchase_orders (id) on delete cascade,
  product_id uuid references public.products (id),
  description text not null,
  qty_ordered numeric not null check (qty_ordered > 0),
  unit_cost numeric not null default 0 check (unit_cost >= 0),
  vat_rate numeric not null default 0.15
);

-- Named PO approver list (Owner maintains)
create table if not exists public.po_approver_list (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete restrict,
  active boolean not null default true,
  unique (profile_id)
);

-- Supplier invoices + three-way match
create table if not exists public.supplier_invoices (
  id uuid primary key default gen_random_uuid(),
  site_id uuid not null references public.sites (id),
  supplier_id uuid not null references public.suppliers (id),
  po_id uuid references public.purchase_orders (id),
  grn_id uuid references public.receiving_sessions (id),
  number text not null,
  invoice_date date not null,
  due_date date,
  subtotal numeric not null default 0,
  vat_amount numeric not null default 0,
  total numeric not null default 0,
  match_status public.invoice_match_status not null default 'unmatched',
  exception_reason text,
  exception_approved_by uuid references public.profiles (id),
  exception_approved_at timestamptz,
  attachment_path text,
  status public.approval_status not null default 'draft',
  period_year integer,
  period_month integer,
  version integer not null default 1,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (supplier_id, number)
);

create table if not exists public.supplier_invoice_lines (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.supplier_invoices (id) on delete cascade,
  description text not null,
  qty numeric not null,
  unit_cost numeric not null,
  vat_rate numeric not null default 0.15,
  po_line_id uuid references public.purchase_order_lines (id),
  grn_qty numeric,
  po_qty numeric
);

-- Payment run lines
create table if not exists public.payment_run_lines (
  id uuid primary key default gen_random_uuid(),
  payment_run_id uuid not null references public.payment_runs (id) on delete cascade,
  invoice_id uuid not null references public.supplier_invoices (id),
  amount numeric not null check (amount > 0),
  remittance_path text
);

alter table public.payment_runs
  add column if not exists attachment_path text,
  add column if not exists remittance_blocked_reason text,
  add column if not exists fnb_export_path text;

-- Bank statement import + recon
create table if not exists public.bank_statements (
  id uuid primary key default gen_random_uuid(),
  imported_at timestamptz not null default now(),
  imported_by uuid references public.profiles (id),
  filename text not null,
  row_count integer not null default 0
);

create table if not exists public.bank_statement_lines (
  id uuid primary key default gen_random_uuid(),
  statement_id uuid not null references public.bank_statements (id) on delete cascade,
  txn_date date not null,
  description text not null,
  amount numeric not null,
  reference text,
  status public.recon_line_status not null default 'unmatched',
  matched_payment_run_id uuid references public.payment_runs (id),
  matched_invoice_id uuid references public.supplier_invoices (id),
  confirmed_by uuid references public.profiles (id),
  confirmed_at timestamptz
);

create index if not exists bank_statement_lines_status_idx
  on public.bank_statement_lines (status);

-- VAT periods for VAT201
create table if not exists public.vat_periods (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  start_date date not null,
  end_date date not null,
  locked boolean not null default false
);

-- RLS
alter table public.purchase_order_lines enable row level security;
alter table public.po_approver_list enable row level security;
alter table public.supplier_invoices enable row level security;
alter table public.supplier_invoice_lines enable row level security;
alter table public.payment_run_lines enable row level security;
alter table public.bank_statements enable row level security;
alter table public.bank_statement_lines enable row level security;
alter table public.vat_periods enable row level security;

drop policy if exists pol_select on public.purchase_order_lines;
create policy pol_select on public.purchase_order_lines for select to authenticated
  using (exists (select 1 from public.purchase_orders p where p.id = po_id and public.can_access_site(p.site_id)));
drop policy if exists pol_write on public.purchase_order_lines;
create policy pol_write on public.purchase_order_lines for all to authenticated
  using (exists (select 1 from public.purchase_orders p where p.id = po_id and (public.is_owner() or public.is_finance() or p.site_id = public.user_site_id())))
  with check (exists (select 1 from public.purchase_orders p where p.id = po_id and (public.is_owner() or public.is_finance() or p.site_id = public.user_site_id())));

drop policy if exists po_approvers_select on public.po_approver_list;
create policy po_approvers_select on public.po_approver_list for select to authenticated
  using (public.is_owner() or public.is_finance() or public.is_site_admin());
drop policy if exists po_approvers_write on public.po_approver_list;
create policy po_approvers_write on public.po_approver_list for all to authenticated
  using (public.is_owner()) with check (public.is_owner());

drop policy if exists sinv_select on public.supplier_invoices;
create policy sinv_select on public.supplier_invoices for select to authenticated
  using (public.can_access_site(site_id));
drop policy if exists sinv_write on public.supplier_invoices;
create policy sinv_write on public.supplier_invoices for all to authenticated
  using (public.is_owner() or public.is_finance())
  with check (public.is_owner() or public.is_finance());

drop policy if exists sinvl_select on public.supplier_invoice_lines;
create policy sinvl_select on public.supplier_invoice_lines for select to authenticated
  using (exists (select 1 from public.supplier_invoices i where i.id = invoice_id and public.can_access_site(i.site_id)));
drop policy if exists sinvl_write on public.supplier_invoice_lines;
create policy sinvl_write on public.supplier_invoice_lines for all to authenticated
  using (exists (select 1 from public.supplier_invoices i where i.id = invoice_id and (public.is_owner() or public.is_finance())))
  with check (exists (select 1 from public.supplier_invoices i where i.id = invoice_id and (public.is_owner() or public.is_finance())));

drop policy if exists prl_select on public.payment_run_lines;
create policy prl_select on public.payment_run_lines for select to authenticated
  using (public.is_owner() or public.is_finance());
drop policy if exists prl_write on public.payment_run_lines;
create policy prl_write on public.payment_run_lines for all to authenticated
  using (public.is_owner() or public.is_finance())
  with check (public.is_owner() or public.is_finance());

drop policy if exists bank_stmt_select on public.bank_statements;
create policy bank_stmt_select on public.bank_statements for select to authenticated
  using (public.is_owner() or public.is_finance());
drop policy if exists bank_stmt_write on public.bank_statements;
create policy bank_stmt_write on public.bank_statements for all to authenticated
  using (public.is_owner() or public.is_finance())
  with check (public.is_owner() or public.is_finance());

drop policy if exists bank_line_select on public.bank_statement_lines;
create policy bank_line_select on public.bank_statement_lines for select to authenticated
  using (public.is_owner() or public.is_finance());
drop policy if exists bank_line_write on public.bank_statement_lines;
create policy bank_line_write on public.bank_statement_lines for all to authenticated
  using (public.is_owner() or public.is_finance())
  with check (public.is_owner() or public.is_finance());

drop policy if exists vat_periods_select on public.vat_periods;
create policy vat_periods_select on public.vat_periods for select to authenticated
  using (public.is_owner() or public.is_finance());
drop policy if exists vat_periods_write on public.vat_periods;
create policy vat_periods_write on public.vat_periods for all to authenticated
  using (public.is_owner()) with check (public.is_owner());

insert into public.vat_periods (code, start_date, end_date)
values ('2026-01', '2026-01-01', '2026-02-28'), ('2026-03', '2026-03-01', '2026-04-30')
on conflict (code) do nothing;
