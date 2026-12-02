-- Depot Phase 4 internal communication (SPEC §23, §25.7)
-- Apply after schema-phase0..phase3.sql
-- No WhatsApp/email send providers here (Phase 5)

create table if not exists public.record_comments (
  id uuid primary key default gen_random_uuid(),
  record_type text not null check (record_type in ('order', 'po', 'delivery', 'school', 'product', 'bank_line')),
  record_id text not null,
  site_id uuid references public.sites (id),
  body text not null,
  author_id uuid not null references public.profiles (id),
  parent_id uuid references public.record_comments (id),
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  -- soft history of edits kept in comment_edit_history; no DELETE allowed via RLS
  version integer not null default 1
);

create index if not exists record_comments_record_idx
  on public.record_comments (record_type, record_id, created_at desc);

create table if not exists public.comment_edit_history (
  id uuid primary key default gen_random_uuid(),
  comment_id uuid not null references public.record_comments (id) on delete restrict,
  body text not null,
  edited_by uuid not null references public.profiles (id),
  edited_at timestamptz not null default now()
);

create table if not exists public.comment_mentions (
  comment_id uuid not null references public.record_comments (id) on delete cascade,
  mentioned_profile_id uuid not null references public.profiles (id),
  primary key (comment_id, mentioned_profile_id)
);

create table if not exists public.inbox_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('mention', 'approval', 'alert', 'announcement', 'handover')),
  title text not null,
  body text not null,
  deep_link text not null,
  site_id uuid references public.sites (id),
  created_at timestamptz not null default now(),
  read_at timestamptz
);

create index if not exists inbox_notifications_user_idx
  on public.inbox_notifications (user_id, created_at desc);

create table if not exists public.inbox_preferences (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  mentions boolean not null default true,
  approvals boolean not null default true,
  alerts boolean not null default true,
  announcements boolean not null default true,
  updated_at timestamptz not null default now()
);

create table if not exists public.shift_handover_notes (
  id uuid primary key default gen_random_uuid(),
  site_id uuid not null references public.sites (id),
  body text not null,
  from_profile_id uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  acknowledged_by uuid references public.profiles (id),
  acknowledged_at timestamptz
);

create index if not exists shift_handover_pending_idx
  on public.shift_handover_notes (site_id, created_at desc)
  where acknowledged_at is null;

-- Immutable comments: insert + update only (edit history), no delete for authenticated
do $$ begin
  alter table public.record_comments enable row level security;
exception when others then null; end $$;

drop policy if exists record_comments_select on public.record_comments;
create policy record_comments_select on public.record_comments
  for select to authenticated
  using (true);

drop policy if exists record_comments_insert on public.record_comments;
create policy record_comments_insert on public.record_comments
  for insert to authenticated
  with check (author_id = auth.uid());

drop policy if exists record_comments_update on public.record_comments;
create policy record_comments_update on public.record_comments
  for update to authenticated
  using (author_id = auth.uid() or exists (
    select 1 from public.profiles p where p.id = auth.uid() and p.role = 'owner'
  ));

-- No delete policy for comments

do $$ begin
  alter table public.inbox_notifications enable row level security;
exception when others then null; end $$;

drop policy if exists inbox_select_own on public.inbox_notifications;
create policy inbox_select_own on public.inbox_notifications
  for select to authenticated
  using (user_id = auth.uid());

drop policy if exists inbox_update_own on public.inbox_notifications;
create policy inbox_update_own on public.inbox_notifications
  for update to authenticated
  using (user_id = auth.uid());

drop policy if exists inbox_insert_authenticated on public.inbox_notifications;
create policy inbox_insert_authenticated on public.inbox_notifications
  for insert to authenticated
  with check (true);
