-- Depot Phase 0 schema (SPEC §11–15, §22, §25)
-- Applied via Lovable query_database while credits block send_message.
-- When Lovable credits return, ask Lovable to reconcile this into drizzle migrations.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
do $$ begin
  create type public.app_role as enum (
    'owner', 'site_admin', 'supervisor', 'clerk_picker', 'finance'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.profile_status as enum ('active', 'invited', 'disabled');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.entity_status as enum ('active', 'disabled');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.delivery_frequency as enum (
    'twice_weekly', 'weekly', 'fortnightly', 'monthly'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.movement_type as enum ('IN', 'OUT', 'ADJUST');
exception when duplicate_object then null; end $$;
-- NOTE: no TRANSFER — inter-warehouse transfers are forbidden (§15)

do $$ begin
  create type public.movement_status as enum ('draft', 'posted', 'void');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.claimable_type as enum ('receiving', 'picking', 'stock_take');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.claim_status as enum ('active', 'idle', 'released');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.bank_change_status as enum ('pending', 'approved', 'rejected');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.approval_status as enum (
    'draft', 'pending', 'approved', 'rejected', 'paid', 'cancelled'
  );
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------------
-- Sites
-- ---------------------------------------------------------------------------
create table if not exists public.sites (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code in ('EL', 'PE')),
  name text not null,
  address text,
  contact text,
  active boolean not null default true,
  default_feeding_days integer,
  picking_cutoff_time time,
  stale_claim_timeout_minutes integer not null default 15,
  letterhead_address text,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Profiles (auth.users link; soft-disable only)
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete restrict,
  full_name text not null,
  email text,
  phone text,
  role public.app_role not null,
  site_id uuid references public.sites (id),
  status public.profile_status not null default 'invited',
  last_login_at timestamptz,
  last_login_device text,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_email_unique unique (email),
  constraint profiles_phone_unique unique (phone),
  constraint profiles_contact_required check (email is not null or phone is not null),
  constraint profiles_site_by_role check (
    (role in ('owner', 'finance') and site_id is null)
    or (role in ('site_admin', 'supervisor', 'clerk_picker') and site_id is not null)
  )
);

create index if not exists profiles_site_id_idx on public.profiles (site_id);
create index if not exists profiles_role_idx on public.profiles (role);
create index if not exists profiles_status_idx on public.profiles (status);

-- ---------------------------------------------------------------------------
-- Schools
-- ---------------------------------------------------------------------------
create table if not exists public.schools (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  emis text not null unique,
  site_id uuid not null references public.sites (id),
  area text not null,
  contact_name text not null,
  contact_phone text not null,
  learner_count integer not null check (learner_count > 0),
  frequency public.delivery_frequency not null,
  delivery_days text[] not null default '{}',
  status public.entity_status not null default 'active',
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists schools_site_id_idx on public.schools (site_id);
create index if not exists schools_status_idx on public.schools (status);
create index if not exists schools_frequency_idx on public.schools (frequency);

create table if not exists public.school_learner_history (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete restrict,
  term text not null,
  learner_count integer not null check (learner_count > 0),
  changed_by uuid references public.profiles (id),
  changed_at timestamptz not null default now()
);

create index if not exists school_learner_history_school_idx
  on public.school_learner_history (school_id, changed_at desc);

-- ---------------------------------------------------------------------------
-- Products, barcodes, unmapped queue
-- ---------------------------------------------------------------------------
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  category text,
  unit text not null,
  pack_size numeric not null check (pack_size > 0),
  ration_per_learner_per_day numeric not null default 0 check (ration_per_learner_per_day >= 0),
  vat_status text not null default 'standard',
  track_expiry boolean not null default true,
  active boolean not null default true,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.product_site_settings (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete restrict,
  site_id uuid not null references public.sites (id) on delete restrict,
  reorder_point numeric not null default 0 check (reorder_point >= 0),
  disabled_at_site boolean not null default false,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (product_id, site_id)
);

create index if not exists product_site_settings_site_idx
  on public.product_site_settings (site_id);

create table if not exists public.product_barcodes (
  id uuid primary key default gen_random_uuid(),
  barcode text not null unique,
  product_id uuid not null references public.products (id) on delete restrict,
  pack_size numeric,
  site_id uuid references public.sites (id),
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id)
);

create index if not exists product_barcodes_product_idx on public.product_barcodes (product_id);
create index if not exists product_barcodes_barcode_idx on public.product_barcodes (barcode);

create table if not exists public.unmapped_barcodes (
  id uuid primary key default gen_random_uuid(),
  code text not null,
  scanned_at timestamptz not null default now(),
  site_id uuid not null references public.sites (id),
  scanned_by uuid references public.profiles (id),
  grn_id uuid,
  resolved_at timestamptz,
  resolved_product_id uuid references public.products (id)
);

create index if not exists unmapped_barcodes_site_idx on public.unmapped_barcodes (site_id, scanned_at desc);
create index if not exists unmapped_barcodes_open_idx on public.unmapped_barcodes (site_id) where resolved_at is null;

-- ---------------------------------------------------------------------------
-- Stock (FIFO batches + movements; no transfers)
-- ---------------------------------------------------------------------------
create table if not exists public.stock_batches (
  id uuid primary key default gen_random_uuid(),
  site_id uuid not null references public.sites (id),
  product_id uuid not null references public.products (id),
  batch_code text,
  expiry_date date,
  qty_on_hand numeric not null default 0 check (qty_on_hand >= 0),
  unit_cost numeric not null default 0 check (unit_cost >= 0),
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists stock_batches_site_product_idx
  on public.stock_batches (site_id, product_id);
create index if not exists stock_batches_expiry_idx
  on public.stock_batches (expiry_date);
create index if not exists stock_batches_batch_idx
  on public.stock_batches (batch_code);

create table if not exists public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  site_id uuid not null references public.sites (id),
  type public.movement_type not null,
  status public.movement_status not null default 'draft',
  reference text,
  school_id uuid references public.schools (id),
  supplier_id uuid,
  notes text,
  document_path text,
  actor_id uuid references public.profiles (id),
  posted_at timestamptz,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists stock_movements_site_idx on public.stock_movements (site_id, created_at desc);
create index if not exists stock_movements_school_idx on public.stock_movements (school_id);
create index if not exists stock_movements_posted_idx on public.stock_movements (posted_at);

create table if not exists public.stock_movement_lines (
  id uuid primary key default gen_random_uuid(),
  movement_id uuid not null references public.stock_movements (id) on delete cascade,
  product_id uuid not null references public.products (id),
  batch_id uuid references public.stock_batches (id),
  qty numeric not null check (qty <> 0),
  unit text,
  qty_before numeric,
  qty_after numeric,
  expiry_date date,
  batch_code text,
  scan_id uuid,
  created_at timestamptz not null default now()
);

create unique index if not exists stock_movement_lines_scan_id_uidx
  on public.stock_movement_lines (scan_id) where scan_id is not null;
create index if not exists stock_movement_lines_movement_idx
  on public.stock_movement_lines (movement_id);
create index if not exists stock_movement_lines_product_idx
  on public.stock_movement_lines (product_id);

-- ---------------------------------------------------------------------------
-- Work claims (§22)
-- ---------------------------------------------------------------------------
create table if not exists public.work_claims (
  id uuid primary key default gen_random_uuid(),
  claimable_type public.claimable_type not null,
  claimable_id uuid not null,
  site_id uuid not null references public.sites (id),
  claimed_by uuid not null references public.profiles (id),
  session_id text not null,
  claimed_at timestamptz not null default now(),
  last_activity_at timestamptz not null default now(),
  status public.claim_status not null default 'active',
  takeover_by uuid references public.profiles (id),
  takeover_at timestamptz,
  takeover_reason text,
  released_at timestamptz,
  unique (claimable_type, claimable_id, status)
);

-- Allow only one active claim per work item (partial unique)
drop index if exists work_claims_active_unique;
create unique index work_claims_active_unique
  on public.work_claims (claimable_type, claimable_id)
  where status = 'active';

create index if not exists work_claims_site_idx on public.work_claims (site_id);
create index if not exists work_claims_claimed_by_idx on public.work_claims (claimed_by);

-- ---------------------------------------------------------------------------
-- Audit log (append-only)
-- ---------------------------------------------------------------------------
create table if not exists public.audit_log (
  id uuid primary key default gen_random_uuid(),
  occurred_at timestamptz not null default now(),
  actor_id uuid references public.profiles (id),
  action text not null,
  record_type text not null,
  record_id text,
  site_id uuid references public.sites (id),
  old_values jsonb,
  new_values jsonb
);

create index if not exists audit_log_occurred_idx on public.audit_log (occurred_at desc);
create index if not exists audit_log_site_idx on public.audit_log (site_id);
create index if not exists audit_log_record_idx on public.audit_log (record_type, record_id);
create index if not exists audit_log_actor_idx on public.audit_log (actor_id);

-- ---------------------------------------------------------------------------
-- Suppliers + bank-detail dual approval (§12, §25.5)
-- ---------------------------------------------------------------------------
create table if not exists public.suppliers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  vat_number text,
  contact text,
  address text,
  payment_terms text,
  status public.entity_status not null default 'active',
  bank_name text,
  branch_code text,
  account_number text,
  account_name text,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.supplier_bank_detail_pending (
  id uuid primary key default gen_random_uuid(),
  supplier_id uuid not null references public.suppliers (id) on delete restrict,
  old_bank_name text,
  old_branch_code text,
  old_account_number text,
  old_account_name text,
  new_bank_name text not null,
  new_branch_code text not null,
  new_account_number text not null,
  new_account_name text not null,
  proposed_by uuid not null references public.profiles (id),
  proposed_at timestamptz not null default now(),
  owner_approved_by uuid references public.profiles (id),
  owner_approved_at timestamptz,
  finance_approved_by uuid references public.profiles (id),
  finance_approved_at timestamptz,
  status public.bank_change_status not null default 'pending',
  rejected_by uuid references public.profiles (id),
  rejected_at timestamptz,
  reject_reason text,
  constraint bank_dual_approvers_distinct check (
    owner_approved_by is null
    or finance_approved_by is null
    or owner_approved_by <> finance_approved_by
  )
);

create index if not exists supplier_bank_pending_supplier_idx
  on public.supplier_bank_detail_pending (supplier_id, status);

-- ---------------------------------------------------------------------------
-- Accounting setup stubs (§12, §25.6)
-- ---------------------------------------------------------------------------
create table if not exists public.company_settings (
  id uuid primary key default gen_random_uuid(),
  company_name text,
  vat_number text,
  logo_path text,
  fnb_account_name text,
  fnb_account_number text,
  po_require_two boolean not null default false,
  payment_dual_approval_locked boolean not null default true,
  version integer not null default 1,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id)
);

create table if not exists public.accounting_periods (
  id uuid primary key default gen_random_uuid(),
  year integer not null,
  month integer not null check (month between 1 and 12),
  locked boolean not null default false,
  locked_at timestamptz,
  locked_by uuid references public.profiles (id),
  lock_reason text,
  unlocked_at timestamptz,
  unlocked_by uuid references public.profiles (id),
  unlock_reason text,
  unique (year, month)
);

create table if not exists public.purchase_orders (
  id uuid primary key default gen_random_uuid(),
  site_id uuid not null references public.sites (id),
  number text not null,
  supplier_id uuid references public.suppliers (id),
  status public.approval_status not null default 'draft',
  require_two boolean not null default false,
  approver_1_id uuid references public.profiles (id),
  approver_1_at timestamptz,
  approver_2_id uuid references public.profiles (id),
  approver_2_at timestamptz,
  version integer not null default 1,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (site_id, number),
  constraint po_approvers_distinct check (
    approver_1_id is null or approver_2_id is null or approver_1_id <> approver_2_id
  )
);

create index if not exists purchase_orders_site_idx on public.purchase_orders (site_id);

create table if not exists public.payment_runs (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  status public.approval_status not null default 'draft',
  owner_approver_id uuid references public.profiles (id),
  owner_approved_at timestamptz,
  finance_approver_id uuid references public.profiles (id),
  finance_approved_at timestamptz,
  exported_at timestamptz,
  version integer not null default 1,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint payment_dual_approvers_distinct check (
    owner_approver_id is null
    or finance_approver_id is null
    or owner_approver_id <> finance_approver_id
  )
);

-- ---------------------------------------------------------------------------
-- Scan idempotency helper table (§22)
-- ---------------------------------------------------------------------------
create table if not exists public.scan_events (
  id uuid primary key,
  site_id uuid not null references public.sites (id),
  device_id text,
  barcode text,
  actor_id uuid references public.profiles (id),
  created_at timestamptz not null default now()
);

create index if not exists scan_events_created_idx on public.scan_events (created_at desc);
create index if not exists scan_events_site_idx on public.scan_events (site_id);

-- ---------------------------------------------------------------------------
-- RLS helpers
-- ---------------------------------------------------------------------------
create or replace function public.current_profile()
returns public.profiles
language sql
stable
security definer
set search_path = public
as $$
  select * from public.profiles where id = auth.uid();
$$;

create or replace function public.is_owner()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'owner' and status = 'active'
  );
$$;

create or replace function public.is_finance()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'finance' and status = 'active'
  );
$$;

create or replace function public.user_site_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select site_id from public.profiles where id = auth.uid();
$$;

create or replace function public.can_access_site(p_site_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    public.is_owner()
    or public.is_finance()
    or public.user_site_id() = p_site_id;
$$;

create or replace function public.is_site_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'site_admin' and status = 'active'
  );
$$;

create or replace function public.is_supervisor_or_above()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid()
      and status = 'active'
      and role in ('owner', 'site_admin', 'supervisor')
  );
$$;

-- Prevent hard deletes on audit_log
create or replace function public.deny_audit_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception 'audit_log is append-only';
end;
$$;

drop trigger if exists audit_log_no_update on public.audit_log;
create trigger audit_log_no_update
  before update on public.audit_log
  for each row execute function public.deny_audit_mutation();

drop trigger if exists audit_log_no_delete on public.audit_log;
create trigger audit_log_no_delete
  before delete on public.audit_log
  for each row execute function public.deny_audit_mutation();

-- Owner profile cannot be disabled
create or replace function public.protect_owner_profile()
returns trigger
language plpgsql
as $$
begin
  if old.role = 'owner' and (new.role is distinct from 'owner' or new.status = 'disabled') then
    raise exception 'Owner account cannot be disabled or have its role changed';
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_protect_owner on public.profiles;
create trigger profiles_protect_owner
  before update on public.profiles
  for each row execute function public.protect_owner_profile();

-- ---------------------------------------------------------------------------
-- Enable RLS
-- ---------------------------------------------------------------------------
alter table public.sites enable row level security;
alter table public.profiles enable row level security;
alter table public.schools enable row level security;
alter table public.school_learner_history enable row level security;
alter table public.products enable row level security;
alter table public.product_site_settings enable row level security;
alter table public.product_barcodes enable row level security;
alter table public.unmapped_barcodes enable row level security;
alter table public.stock_batches enable row level security;
alter table public.stock_movements enable row level security;
alter table public.stock_movement_lines enable row level security;
alter table public.work_claims enable row level security;
alter table public.audit_log enable row level security;
alter table public.suppliers enable row level security;
alter table public.supplier_bank_detail_pending enable row level security;
alter table public.company_settings enable row level security;
alter table public.accounting_periods enable row level security;
alter table public.purchase_orders enable row level security;
alter table public.payment_runs enable row level security;
alter table public.scan_events enable row level security;

-- ---------------------------------------------------------------------------
-- Policies (drop/recreate for idempotency)
-- ---------------------------------------------------------------------------

-- sites: everyone authenticated can read accessible sites; owner manages
drop policy if exists sites_select on public.sites;
create policy sites_select on public.sites for select to authenticated
  using (public.is_owner() or public.is_finance() or id = public.user_site_id());

drop policy if exists sites_update_owner on public.sites;
create policy sites_update_owner on public.sites for update to authenticated
  using (public.is_owner()) with check (public.is_owner());

-- profiles
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (
    public.is_owner()
    or id = auth.uid()
    or (public.is_site_admin() and site_id = public.user_site_id())
  );

drop policy if exists profiles_insert on public.profiles;
create policy profiles_insert on public.profiles for insert to authenticated
  with check (
    public.is_owner()
    or (
      public.is_site_admin()
      and site_id = public.user_site_id()
      and role in ('supervisor', 'clerk_picker')
    )
  );

drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update to authenticated
  using (
    public.is_owner()
    or id = auth.uid()
    or (
      public.is_site_admin()
      and site_id = public.user_site_id()
      and role in ('supervisor', 'clerk_picker')
    )
  )
  with check (
    public.is_owner()
    or id = auth.uid()
    or (
      public.is_site_admin()
      and site_id = public.user_site_id()
      and role in ('supervisor', 'clerk_picker')
    )
  );

-- schools
drop policy if exists schools_select on public.schools;
create policy schools_select on public.schools for select to authenticated
  using (public.can_access_site(site_id));

drop policy if exists schools_write on public.schools;
create policy schools_write on public.schools for all to authenticated
  using (
    public.is_owner()
    or (public.is_site_admin() and site_id = public.user_site_id())
  )
  with check (
    public.is_owner()
    or (public.is_site_admin() and site_id = public.user_site_id())
  );

drop policy if exists school_hist_select on public.school_learner_history;
create policy school_hist_select on public.school_learner_history for select to authenticated
  using (
    exists (
      select 1 from public.schools s
      where s.id = school_id and public.can_access_site(s.site_id)
    )
  );

drop policy if exists school_hist_write on public.school_learner_history;
create policy school_hist_write on public.school_learner_history for insert to authenticated
  with check (
    exists (
      select 1 from public.schools s
      where s.id = school_id
        and (public.is_owner() or (public.is_site_admin() and s.site_id = public.user_site_id()))
    )
  );

-- products: readable by authenticated; owner writes shared catalogue
drop policy if exists products_select on public.products;
create policy products_select on public.products for select to authenticated using (true);

drop policy if exists products_write_owner on public.products;
create policy products_write_owner on public.products for all to authenticated
  using (public.is_owner()) with check (public.is_owner());

drop policy if exists product_site_select on public.product_site_settings;
create policy product_site_select on public.product_site_settings for select to authenticated
  using (public.can_access_site(site_id));

drop policy if exists product_site_write on public.product_site_settings;
create policy product_site_write on public.product_site_settings for all to authenticated
  using (
    public.is_owner()
    or (public.is_site_admin() and site_id = public.user_site_id())
  )
  with check (
    public.is_owner()
    or (public.is_site_admin() and site_id = public.user_site_id())
  );

drop policy if exists barcodes_select on public.product_barcodes;
create policy barcodes_select on public.product_barcodes for select to authenticated using (true);

drop policy if exists barcodes_write on public.product_barcodes;
create policy barcodes_write on public.product_barcodes for all to authenticated
  using (public.is_owner() or public.is_site_admin() or public.is_supervisor_or_above())
  with check (public.is_owner() or public.is_site_admin() or public.is_supervisor_or_above());

drop policy if exists unmapped_select on public.unmapped_barcodes;
create policy unmapped_select on public.unmapped_barcodes for select to authenticated
  using (public.can_access_site(site_id));

drop policy if exists unmapped_write on public.unmapped_barcodes;
create policy unmapped_write on public.unmapped_barcodes for all to authenticated
  using (public.can_access_site(site_id))
  with check (public.can_access_site(site_id));

-- stock: finance can SELECT both sites; ops write own site only (finance no write)
drop policy if exists batches_select on public.stock_batches;
create policy batches_select on public.stock_batches for select to authenticated
  using (public.can_access_site(site_id));

drop policy if exists batches_write on public.stock_batches;
create policy batches_write on public.stock_batches for all to authenticated
  using (
    public.is_owner()
    or (
      not public.is_finance()
      and site_id = public.user_site_id()
    )
  )
  with check (
    public.is_owner()
    or (
      not public.is_finance()
      and site_id = public.user_site_id()
    )
  );

drop policy if exists movements_select on public.stock_movements;
create policy movements_select on public.stock_movements for select to authenticated
  using (public.can_access_site(site_id));

drop policy if exists movements_write on public.stock_movements;
create policy movements_write on public.stock_movements for all to authenticated
  using (
    public.is_owner()
    or (not public.is_finance() and site_id = public.user_site_id())
  )
  with check (
    public.is_owner()
    or (not public.is_finance() and site_id = public.user_site_id())
  );

drop policy if exists movement_lines_select on public.stock_movement_lines;
create policy movement_lines_select on public.stock_movement_lines for select to authenticated
  using (
    exists (
      select 1 from public.stock_movements m
      where m.id = movement_id and public.can_access_site(m.site_id)
    )
  );

drop policy if exists movement_lines_write on public.stock_movement_lines;
create policy movement_lines_write on public.stock_movement_lines for all to authenticated
  using (
    exists (
      select 1 from public.stock_movements m
      where m.id = movement_id
        and (public.is_owner() or (not public.is_finance() and m.site_id = public.user_site_id()))
    )
  )
  with check (
    exists (
      select 1 from public.stock_movements m
      where m.id = movement_id
        and (public.is_owner() or (not public.is_finance() and m.site_id = public.user_site_id()))
    )
  );

-- work claims
drop policy if exists claims_select on public.work_claims;
create policy claims_select on public.work_claims for select to authenticated
  using (public.can_access_site(site_id));

drop policy if exists claims_write on public.work_claims;
create policy claims_write on public.work_claims for all to authenticated
  using (
    public.is_owner()
    or (not public.is_finance() and site_id = public.user_site_id())
  )
  with check (
    public.is_owner()
    or (not public.is_finance() and site_id = public.user_site_id())
  );

-- audit_log: insert + select; no update/delete (trigger + no policies)
drop policy if exists audit_select on public.audit_log;
create policy audit_select on public.audit_log for select to authenticated
  using (
    public.is_owner()
    or public.is_finance()
    or site_id = public.user_site_id()
    or site_id is null
  );

drop policy if exists audit_insert on public.audit_log;
create policy audit_insert on public.audit_log for insert to authenticated
  with check (true);

-- suppliers: owner + finance write; site staff read
drop policy if exists suppliers_select on public.suppliers;
create policy suppliers_select on public.suppliers for select to authenticated using (true);

drop policy if exists suppliers_write on public.suppliers;
create policy suppliers_write on public.suppliers for all to authenticated
  using (public.is_owner() or public.is_finance())
  with check (public.is_owner() or public.is_finance());

drop policy if exists bank_pending_select on public.supplier_bank_detail_pending;
create policy bank_pending_select on public.supplier_bank_detail_pending for select to authenticated
  using (public.is_owner() or public.is_finance());

drop policy if exists bank_pending_write on public.supplier_bank_detail_pending;
create policy bank_pending_write on public.supplier_bank_detail_pending for all to authenticated
  using (public.is_owner() or public.is_finance())
  with check (public.is_owner() or public.is_finance());

-- company settings / periods: owner full; finance select (+ limited later in app)
drop policy if exists company_select on public.company_settings;
create policy company_select on public.company_settings for select to authenticated
  using (public.is_owner() or public.is_finance());

drop policy if exists company_write on public.company_settings;
create policy company_write on public.company_settings for all to authenticated
  using (public.is_owner()) with check (public.is_owner());

drop policy if exists periods_select on public.accounting_periods;
create policy periods_select on public.accounting_periods for select to authenticated
  using (public.is_owner() or public.is_finance());

drop policy if exists periods_write on public.accounting_periods;
create policy periods_write on public.accounting_periods for all to authenticated
  using (public.is_owner()) with check (public.is_owner());

drop policy if exists po_select on public.purchase_orders;
create policy po_select on public.purchase_orders for select to authenticated
  using (public.can_access_site(site_id));

drop policy if exists po_write on public.purchase_orders;
create policy po_write on public.purchase_orders for all to authenticated
  using (
    public.is_owner()
    or public.is_finance()
    or (not public.is_finance() and site_id = public.user_site_id())
  )
  with check (
    public.is_owner()
    or public.is_finance()
    or site_id = public.user_site_id()
  );

drop policy if exists payment_runs_select on public.payment_runs;
create policy payment_runs_select on public.payment_runs for select to authenticated
  using (public.is_owner() or public.is_finance());

drop policy if exists payment_runs_write on public.payment_runs;
create policy payment_runs_write on public.payment_runs for all to authenticated
  using (public.is_owner() or public.is_finance())
  with check (public.is_owner() or public.is_finance());

drop policy if exists scan_events_select on public.scan_events;
create policy scan_events_select on public.scan_events for select to authenticated
  using (public.can_access_site(site_id));

drop policy if exists scan_events_insert on public.scan_events;
create policy scan_events_insert on public.scan_events for insert to authenticated
  with check (
    public.is_owner()
    or (not public.is_finance() and site_id = public.user_site_id())
  );

-- ---------------------------------------------------------------------------
-- Seed sites + company settings
-- ---------------------------------------------------------------------------
insert into public.sites (code, name, active)
values
  ('EL', 'East London', true),
  ('PE', 'Port Elizabeth', true)
on conflict (code) do nothing;

insert into public.company_settings (company_name, po_require_two, payment_dual_approval_locked)
select 'Depot', false, true
where not exists (select 1 from public.company_settings);

-- Storage bucket for documents (POD / GRN photos)
insert into storage.buckets (id, name, public)
values ('documents', 'documents', false)
on conflict (id) do nothing;
