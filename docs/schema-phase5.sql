-- Depot Phase 5 post-launch (SPEC §19, §21)
-- Apply after schema-phase0..phase4.sql

create table if not exists public.delivery_routes (
  id uuid primary key default gen_random_uuid(),
  site_id uuid not null references public.sites (id),
  route_date date not null,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  sheet_html text
);

create table if not exists public.delivery_route_stops (
  id uuid primary key default gen_random_uuid(),
  route_id uuid not null references public.delivery_routes (id) on delete cascade,
  school_id uuid not null references public.schools (id),
  stop_order integer not null,
  order_id uuid,
  unique (route_id, stop_order)
);

create index if not exists delivery_routes_site_date_idx
  on public.delivery_routes (site_id, route_date desc);

-- Outbound notification log (WhatsApp/email send results)
create table if not exists public.outbound_messages (
  id uuid primary key default gen_random_uuid(),
  channel text not null check (channel in ('whatsapp', 'email')),
  to_address text not null,
  subject text,
  body text not null,
  site_id uuid references public.sites (id),
  alert_type text not null,
  status text not null check (status in ('queued', 'sent', 'failed')),
  created_at timestamptz not null default now(),
  error text
);

create index if not exists outbound_messages_created_idx
  on public.outbound_messages (created_at desc);

-- Pre-computed profitability snapshots
create table if not exists public.profitability_snapshots (
  id uuid primary key default gen_random_uuid(),
  computed_at timestamptz not null default now(),
  site_id uuid references public.sites (id),
  school_id uuid references public.schools (id),
  food_cost numeric not null default 0,
  delivery_cost numeric not null default 0,
  department_income numeric not null default 0,
  margin numeric not null default 0
);

create index if not exists profitability_snapshots_site_idx
  on public.profitability_snapshots (site_id, computed_at desc);

-- Background job runs
create table if not exists public.job_runs (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('pdf', 'csv_import', 'bank_recon', 'notification', 'report_precompute')),
  status text not null check (status in ('queued', 'running', 'done', 'failed')),
  detail text,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);

-- Device cache metadata (products / schools / barcodes sync watermark)
create table if not exists public.client_cache_watermarks (
  profile_id uuid not null references public.profiles (id) on delete cascade,
  cache_kind text not null check (cache_kind in ('products', 'schools', 'barcodes')),
  watermark timestamptz not null default now(),
  primary key (profile_id, cache_kind)
);
