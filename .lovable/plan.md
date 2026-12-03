# Depot backend hardening

## Feasibility with current credits

The workspace currently has 17.52 spendable Cloud credits and the daily chat allowance is available. Items 1–3 are feasible, and most of item 4 is feasible within the current balance; actual runtime usage can vary. The optional offline queue is excluded. No git history will be rewritten.

- **1. Approval and period-lock enforcement:** Yes.
- **2. Stock-batch optimistic concurrency:** Yes.
- **3. Database-issued document numbers:** Yes.
- **4. Auth administration:** Invite, resend, password reset, disable/re-enable, and role/site changes can be wired securely. A true global forced sign-out is not available through the current session model: the Auth Admin sign-out call needs the target user’s JWT, while this app only has the current administrator’s token. The existing stub will not claim success; the control will clearly disclose this limitation.

## Verified current state

- Approval and write permissions currently rely on broad row-level `ALL` policies; approval checks live in client-side stores.
- Role and site authority currently come from `profiles.role` and `profiles.site_id`; the self-profile update policy is not column-scoped. There is no `user_roles` table.
- The existing `document_number_counters` table is empty, no PostgreSQL sequences are configured, and the app still generates several numbers with client-side counts or timestamps.
- Auth Admin controls currently log success locally instead of calling Auth. The database currently has zero Auth users and zero profile rows, so no first Owner account exists to migrate.
- No custom sender domain is configured; the plan uses built-in Auth email delivery. Email-based invites and recovery are assumed; phone-only authentication would require SMS configuration.

## Implementation

1. **Secure role and site authority.** Add a protected `user_roles` table holding each user’s role and site assignment. Move authorization helpers and site-scope checks to this table, restrict writes to approved server/database actions, and remove role/site authority from editable profile data. Update the session and user-list mapping to read the protected assignment.
2. **Enforce business approvals in the database.** Add authenticated transaction RPCs and transition guards for short-pick approval, stock-take variance approval, expense approval, supplier-bank dual approval, payment-run dual approval, PO approval, and period lock/unlock. Enforce site scope, the existing Owner/Finance/Supervisor rules, requester ≠ approver, distinct Owner/Finance approvals, valid state transitions, and required reasons for period changes. Capture the short-pick requester explicitly.
3. **Reject stale stock writes.** Route every `stock_batches.qty_on_hand` change through an atomic compare-and-increment operation using the expected `version`. Increment on success and return a clear stale-write conflict without changing stock on mismatch; refresh the affected record in the UI.
4. **Allocate document numbers atomically.** Reuse `document_number_counters` with a database helper that locks and increments the `(document type, site)` counter. Initialize from existing records, preserve current formats, add appropriate uniqueness protection, and replace client-side numbering for GRN, school orders, stock takes, POs, invoices, expenses, and payment runs.
5. **Wire Auth actions.** Add protected server functions that verify the caller’s role before using the server-only Auth Admin client. Connect invite/resend/recovery, account disable/re-enable, and role/site changes; write audit entries and keep role changes out of Auth metadata. Leave true global forced sign-out explicitly unsupported rather than simulating it.
6. **Verify.** Add regression checks for self-approval rejection, distinct dual approvers, site/role boundaries, locked periods, stale stock versions, and unique concurrent numbering. Run affected tests and preview checks; address existing type errors where needed to obtain a valid verification result.

## Schema migrations to apply through Lovable Cloud

1. **Role/site authority migration:** Create `public.user_roles` with explicit grants, RLS, and protected read/write policies; update authorization helper functions and profile write rules; move role/site data out of profiles. No current profile rows need backfill. Include the invited-user activation lifecycle only if the existing Auth setup needs it.
2. **Approval and stock migration:** Add short-pick requester tracking, approval/period RPCs and transition guards, segregation-of-duties checks, and compare-and-increment protection for stock batches. Restrict direct writes that could bypass these rules.
3. **Document-number migration:** Secure the existing counter table, add the atomic number-allocation helper and grants, seed counters from current maximum numbers, and add unique indexes where compatible with current records. No counter rows or target document rows were returned during inspection.

## Needed before first Owner provisioning

The original brief names Muzaffar but supplies no email address, and there are currently no Auth users. Please provide the email address for the initial Owner invite when approving the plan; I will not guess or assign another account.
