-- Depot Phase 1 warehouse tables (SPEC §13–15, §17, §22)
-- Apply after schema-phase0.sql

do $$ begin
  create type public.receiving_status as enum (
    'open', 'in_progress', 'posted', 'cancelled'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.order_status as enum (
    'draft', 'ready', 'picking', 'short_pending', 'dispatched', 'cancelled'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.stock_take_type as enum ('cycle', 'month_end');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.stock_take_status as enum (
    'open', 'counting', 'variance_pending', 'posted', 'cancelled'
  );
exception when duplicate_object then null; end $$;

-- Public holidays (excluded from feeding-day calc)
create table if not exists public.public_holidays (
  id uuid primary key default gen_random_uuid(),
  holiday_date date not null unique,
  name text not null
);

-- Receiving / GRN sessions
create table if not exists public.receiving_sessions (
  id uuid primary key default gen_random_uuid(),
  site_id uuid not null references public.sites (id),
  number text not null,
  supplier_name text,
  po_id uuid references public.purchase_orders (id),
  delivery_note_path text,
  status public.receiving_status not null default 'open',
  version integer not null default 1,
  created_by uuid references public.profiles (id),
  posted_by uuid references public.profiles (id),
  posted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (site_id, number)
);

create index if not exists receiving_sessions_site_idx
  on public.receiving_sessions (site_id, created_at desc);

create table if not exists public.receiving_lines (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.receiving_sessions (id) on delete cascade,
  product_id uuid not null references public.products (id),
  barcode text,
  batch_code text,
  expiry_date date,
  qty numeric not null check (qty > 0),
  unit_cost numeric not null default 0,
  scan_id uuid,
  created_at timestamptz not null default now(),
  unique (session_id, product_id, expiry_date, batch_code)
);

create unique index if not exists receiving_lines_scan_id_uidx
  on public.receiving_lines (scan_id) where scan_id is not null;

-- School orders (auto-calculated) + pick/dispatch
create table if not exists public.school_orders (
  id uuid primary key default gen_random_uuid(),
  site_id uuid not null references public.sites (id),
  school_id uuid not null references public.schools (id),
  number text not null,
  period_start date not null,
  period_end date not null,
  feeding_days integer not null check (feeding_days >= 0),
  learner_count integer not null check (learner_count > 0),
  status public.order_status not null default 'draft',
  short_reason text,
  short_approved_by uuid references public.profiles (id),
  short_approved_at timestamptz,
  dispatched_at timestamptz,
  dispatched_by uuid references public.profiles (id),
  delivery_note_path text,
  pod_path text,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (site_id, number)
);

create index if not exists school_orders_site_idx on public.school_orders (site_id, status);
create index if not exists school_orders_school_idx on public.school_orders (school_id);

create table if not exists public.school_order_lines (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.school_orders (id) on delete cascade,
  product_id uuid not null references public.products (id),
  qty_ordered numeric not null check (qty_ordered >= 0),
  qty_picked numeric not null default 0 check (qty_picked >= 0),
  qty_dispatched numeric not null default 0 check (qty_dispatched >= 0),
  suggested_batch_id uuid references public.stock_batches (id),
  qty_change_reason text,
  qty_changed_by uuid references public.profiles (id),
  version integer not null default 1,
  unique (order_id, product_id)
);

create table if not exists public.pick_scans (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.school_orders (id) on delete cascade,
  line_id uuid not null references public.school_order_lines (id) on delete cascade,
  product_id uuid not null references public.products (id),
  batch_id uuid references public.stock_batches (id),
  qty numeric not null default 1 check (qty > 0),
  scan_id uuid not null,
  scanned_by uuid references public.profiles (id),
  scanned_at timestamptz not null default now(),
  unique (scan_id)
);

create table if not exists public.back_orders (
  id uuid primary key default gen_random_uuid(),
  site_id uuid not null references public.sites (id),
  school_id uuid not null references public.schools (id),
  source_order_id uuid not null references public.school_orders (id),
  status text not null default 'open',
  created_at timestamptz not null default now()
);

create table if not exists public.back_order_lines (
  id uuid primary key default gen_random_uuid(),
  back_order_id uuid not null references public.back_orders (id) on delete cascade,
  product_id uuid not null references public.products (id),
  qty numeric not null check (qty > 0)
);

-- Stock-takes
create table if not exists public.stock_takes (
  id uuid primary key default gen_random_uuid(),
  site_id uuid not null references public.sites (id),
  number text not null,
  take_type public.stock_take_type not null,
  status public.stock_take_status not null default 'open',
  version integer not null default 1,
  created_by uuid references public.profiles (id),
  approved_by uuid references public.profiles (id),
  approved_at timestamptz,
  posted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (site_id, number)
);

create table if not exists public.stock_take_lines (
  id uuid primary key default gen_random_uuid(),
  stock_take_id uuid not null references public.stock_takes (id) on delete cascade,
  product_id uuid not null references public.products (id),
  batch_id uuid references public.stock_batches (id),
  system_qty numeric not null default 0,
  counted_qty numeric,
  variance_qty numeric generated always as (coalesce(counted_qty, 0) - system_qty) stored,
  variance_reason text,
  unique (stock_take_id, product_id, batch_id)
);

-- RLS
alter table public.public_holidays enable row level security;
alter table public.receiving_sessions enable row level security;
alter table public.receiving_lines enable row level security;
alter table public.school_orders enable row level security;
alter table public.school_order_lines enable row level security;
alter table public.pick_scans enable row level security;
alter table public.back_orders enable row level security;
alter table public.back_order_lines enable row level security;
alter table public.stock_takes enable row level security;
alter table public.stock_take_lines enable row level security;

drop policy if exists holidays_select on public.public_holidays;
create policy holidays_select on public.public_holidays for select to authenticated using (true);
drop policy if exists holidays_write on public.public_holidays;
create policy holidays_write on public.public_holidays for all to authenticated
  using (public.is_owner()) with check (public.is_owner());

drop policy if exists receiving_select on public.receiving_sessions;
create policy receiving_select on public.receiving_sessions for select to authenticated
  using (public.can_access_site(site_id));
drop policy if exists receiving_write on public.receiving_sessions;
create policy receiving_write on public.receiving_sessions for all to authenticated
  using (public.is_owner() or (not public.is_finance() and site_id = public.user_site_id()))
  with check (public.is_owner() or (not public.is_finance() and site_id = public.user_site_id()));

drop policy if exists receiving_lines_select on public.receiving_lines;
create policy receiving_lines_select on public.receiving_lines for select to authenticated
  using (exists (select 1 from public.receiving_sessions s where s.id = session_id and public.can_access_site(s.site_id)));
drop policy if exists receiving_lines_write on public.receiving_lines;
create policy receiving_lines_write on public.receiving_lines for all to authenticated
  using (exists (select 1 from public.receiving_sessions s where s.id = session_id and (public.is_owner() or (not public.is_finance() and s.site_id = public.user_site_id()))))
  with check (exists (select 1 from public.receiving_sessions s where s.id = session_id and (public.is_owner() or (not public.is_finance() and s.site_id = public.user_site_id()))));

drop policy if exists school_orders_select on public.school_orders;
create policy school_orders_select on public.school_orders for select to authenticated
  using (public.can_access_site(site_id));
drop policy if exists school_orders_write on public.school_orders;
create policy school_orders_write on public.school_orders for all to authenticated
  using (public.is_owner() or (not public.is_finance() and site_id = public.user_site_id()))
  with check (public.is_owner() or (not public.is_finance() and site_id = public.user_site_id()));

drop policy if exists school_order_lines_select on public.school_order_lines;
create policy school_order_lines_select on public.school_order_lines for select to authenticated
  using (exists (select 1 from public.school_orders o where o.id = order_id and public.can_access_site(o.site_id)));
drop policy if exists school_order_lines_write on public.school_order_lines;
create policy school_order_lines_write on public.school_order_lines for all to authenticated
  using (exists (select 1 from public.school_orders o where o.id = order_id and (public.is_owner() or (not public.is_finance() and o.site_id = public.user_site_id()))))
  with check (exists (select 1 from public.school_orders o where o.id = order_id and (public.is_owner() or (not public.is_finance() and o.site_id = public.user_site_id()))));

drop policy if exists pick_scans_select on public.pick_scans;
create policy pick_scans_select on public.pick_scans for select to authenticated
  using (exists (select 1 from public.school_orders o where o.id = order_id and public.can_access_site(o.site_id)));
drop policy if exists pick_scans_write on public.pick_scans;
create policy pick_scans_write on public.pick_scans for all to authenticated
  using (exists (select 1 from public.school_orders o where o.id = order_id and (public.is_owner() or (not public.is_finance() and o.site_id = public.user_site_id()))))
  with check (exists (select 1 from public.school_orders o where o.id = order_id and (public.is_owner() or (not public.is_finance() and o.site_id = public.user_site_id()))));

drop policy if exists back_orders_select on public.back_orders;
create policy back_orders_select on public.back_orders for select to authenticated
  using (public.can_access_site(site_id));
drop policy if exists back_orders_write on public.back_orders;
create policy back_orders_write on public.back_orders for all to authenticated
  using (public.is_owner() or (not public.is_finance() and site_id = public.user_site_id()))
  with check (public.is_owner() or (not public.is_finance() and site_id = public.user_site_id()));

drop policy if exists back_order_lines_select on public.back_order_lines;
create policy back_order_lines_select on public.back_order_lines for select to authenticated
  using (exists (select 1 from public.back_orders b where b.id = back_order_id and public.can_access_site(b.site_id)));
drop policy if exists back_order_lines_write on public.back_order_lines;
create policy back_order_lines_write on public.back_order_lines for all to authenticated
  using (exists (select 1 from public.back_orders b where b.id = back_order_id and (public.is_owner() or (not public.is_finance() and b.site_id = public.user_site_id()))))
  with check (exists (select 1 from public.back_orders b where b.id = back_order_id and (public.is_owner() or (not public.is_finance() and b.site_id = public.user_site_id()))));

drop policy if exists stock_takes_select on public.stock_takes;
create policy stock_takes_select on public.stock_takes for select to authenticated
  using (public.can_access_site(site_id));
drop policy if exists stock_takes_write on public.stock_takes;
create policy stock_takes_write on public.stock_takes for all to authenticated
  using (public.is_owner() or (not public.is_finance() and site_id = public.user_site_id()))
  with check (public.is_owner() or (not public.is_finance() and site_id = public.user_site_id()));

drop policy if exists stock_take_lines_select on public.stock_take_lines;
create policy stock_take_lines_select on public.stock_take_lines for select to authenticated
  using (exists (select 1 from public.stock_takes t where t.id = stock_take_id and public.can_access_site(t.site_id)));
drop policy if exists stock_take_lines_write on public.stock_take_lines;
create policy stock_take_lines_write on public.stock_take_lines for all to authenticated
  using (exists (select 1 from public.stock_takes t where t.id = stock_take_id and (public.is_owner() or (not public.is_finance() and t.site_id = public.user_site_id()))))
  with check (exists (select 1 from public.stock_takes t where t.id = stock_take_id and (public.is_owner() or (not public.is_finance() and t.site_id = public.user_site_id()))));

-- Seed a few SA holidays for 2026 (example)
insert into public.public_holidays (holiday_date, name) values
  ('2026-01-01', 'New Year''s Day'),
  ('2026-03-21', 'Human Rights Day'),
  ('2026-04-10', 'Good Friday'),
  ('2026-04-13', 'Family Day'),
  ('2026-04-27', 'Freedom Day'),
  ('2026-05-01', 'Workers'' Day'),
  ('2026-06-16', 'Youth Day'),
  ('2026-08-09', 'National Women''s Day'),
  ('2026-09-24', 'Heritage Day'),
  ('2026-12-16', 'Day of Reconciliation'),
  ('2026-12-25', 'Christmas Day'),
  ('2026-12-26', 'Day of Goodwill')
on conflict (holiday_date) do nothing;
