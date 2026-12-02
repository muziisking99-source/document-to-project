-- After creating Auth users in Supabase Dashboard (or invite email),
-- paste their auth.users UUIDs below and run.

-- Example:
-- insert into public.profiles (id, full_name, email, role, site_id, status)
-- select
--   '<auth-user-uuid>'::uuid,
--   'Muzaffar Owner',
--   'owner@example.com',
--   'owner'::public.app_role,
--   null,
--   'active'::public.profile_status
-- where not exists (select 1 from public.profiles where email = 'owner@example.com');

-- Site-scoped staff need site_id from sites:
-- select id, code from public.sites;

-- Pending invites created from Admin · Users land in public.staff_invites.
-- Accept flow: create auth user with that email, then insert matching profiles row
-- and update staff_invites.status = 'accepted'.
