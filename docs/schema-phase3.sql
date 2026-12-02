-- Depot Phase 3 Admin tables (SPEC §25.4–25.9)
-- Apply after schema-phase0.sql, schema-phase1.sql, schema-phase2.sql
-- company_settings already exists in phase0 (FNB, branding basics, PO flags)

-- Document numbering sequences (never reuse)
create table if not exists public.document_number_formats (
  id uuid primary key default gen_random_uuid(),
  doc_type text not null unique,
  format_pattern text not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id)
);

create table if not exists public.document_number_counters (
  id uuid primary key default gen_random_uuid(),
  doc_type text not null,
  site_id uuid references public.sites (id),
  next_value integer not null default 1 check (next_value > 0),
  unique (doc_type, site_id)
);

-- Chart of accounts
create table if not exists public.chart_of_accounts (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  account_type text not null check (account_type in ('asset', 'liability', 'equity', 'income', 'expense')),
  active boolean not null default true,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Bank recon match rules
create table if not exists public.bank_match_rules (
  id uuid primary key default gen_random_uuid(),
  pattern text not null,
  kind text not null check (kind in ('supplier', 'fee', 'reference')),
  note text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Monthly budgets per site / category
create table if not exists public.budgets (
  id uuid primary key default gen_random_uuid(),
  site_id uuid references public.sites (id),
  category text not null,
  year integer not null,
  month integer not null check (month between 1 and 12),
  amount numeric not null check (amount >= 0),
  version integer not null default 1,
  unique (site_id, category, year, month)
);

-- Notification templates (sending wired in Phase 5)
create table if not exists public.notification_templates (
  id uuid primary key default gen_random_uuid(),
  alert_type text not null,
  channel text not null check (channel in ('whatsapp', 'email', 'in_app')),
  subject text not null,
  body text not null,
  deep_link_path text,
  active boolean not null default true,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id),
  unique (alert_type, channel)
);

create table if not exists public.alert_defaults (
  id uuid primary key default gen_random_uuid(),
  near_expiry_days integer not null default 30,
  low_stock_notify_roles text[] not null default '{site_admin,supervisor}',
  approval_notify_roles text[] not null default '{owner,finance}',
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id)
);

-- Announcements (read receipts expanded in Phase 4)
create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null,
  site_id uuid references public.sites (id), -- null = all staff
  posted_by uuid not null references public.profiles (id),
  posted_at timestamptz not null default now()
);

create table if not exists public.announcement_reads (
  announcement_id uuid not null references public.announcements (id) on delete cascade,
  profile_id uuid not null references public.profiles (id),
  read_at timestamptz not null default now(),
  primary key (announcement_id, profile_id)
);

-- Backup status
create table if not exists public.backup_runs (
  id uuid primary key default gen_random_uuid(),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null check (status in ('success', 'failure', 'running')),
  failure_reason text,
  storage_path text
);

-- CSV import results
create table if not exists public.csv_import_results (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('users', 'schools', 'products', 'learner_counts', 'fnb_statement')),
  ran_at timestamptz not null default now(),
  ran_by uuid references public.profiles (id),
  rows_added integer not null default 0,
  rows_errors integer not null default 0,
  error_rows jsonb not null default '[]'::jsonb
);

-- Ensure audit_log stays insert-only (no UPDATE/DELETE for non-superuser)
-- RLS policies: Owner all sites; Site Admin own site; Finance no Admin audit access
do $$ begin
  alter table public.audit_log enable row level security;
exception when others then null; end $$;

drop policy if exists audit_log_select_admin on public.audit_log;
create policy audit_log_select_admin on public.audit_log
  for select to authenticated
  using (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid()
        and p.role in ('owner', 'site_admin')
        and (
          p.role = 'owner'
          or p.site_id is not distinct from audit_log.site_id
          or audit_log.site_id is null
        )
    )
  );

drop policy if exists audit_log_insert_authenticated on public.audit_log;
create policy audit_log_insert_authenticated on public.audit_log
  for insert to authenticated
  with check (actor_id = auth.uid());

-- No update/delete policies = immutable for authenticated roles
