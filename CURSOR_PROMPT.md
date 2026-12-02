# Cursor prompt — finish the Depot warehouse app

After Lovable has created the GitHub repo from `LOVABLE_PROMPT.md`, open that repo in Cursor and paste **Prompt 1** as the first agent message. Copy `/workspace/school-food-warehouse/SPEC.md` into the repo as `docs/SPEC.md` first (or tell the agent the path if it is already there). After each phase, paste the matching follow-up prompt.

---

## Prompt 1 (paste this)

You are continuing the **full build** of **Depot**, a laptop-first school-food warehouse app (East London and Port Elizabeth) on the repo Lovable scaffolded. I will work with you in Cursor one phase at a time.

**Source of truth:** `docs/SPEC.md`. If that file is missing, stop and ask me to add it (I will copy the spec in). Do not invent product behaviour that contradicts the spec. The live roles and permissions are in §25 (Owner, Site Admin, Supervisor, Clerk/Picker, Finance). Finance has **no Admin access** and works only in the Accounting module (§12, §15). Section 2’s older role names are superseded.

**Stack (do not change):** React + Vite + TypeScript + Tailwind CSS + shadcn/ui + Supabase (Auth, Postgres, Storage). React Router. Not Next.js. Keep TypeScript strict.

**Design:** the locked cool-glass look in §18, §18.1 and §18.2 is final. Do not redesign, restyle, or add a new palette. Deep green `#0B5E38` is the only accent; amber/red are for warnings and money owed only. Keep Source Sans 3, 8/16/24 spacing, 15 px tables, icon status pills, warehouse switch in the top bar, 150–250 ms ease-out motion, reduced-motion and solid-panel fallback, and `-webkit-backdrop-filter`. Chrome-on-iOS / PWA notes in §20 still apply.

**Engineering rules**
- Plain-language commit messages (what changed and why), one logical change per commit.
- Every schema change is a new Supabase migration. Never edit an already-applied migration. Ask me before any **destructive** migration (drop column/table, rewrite data, force lock).
- RLS on every table: staff see only their site; Finance both sites in Accounting only; Owner sees all. No inter-warehouse stock transfers.
- Optimistic locking via `version` on editable records (§22): on conflict, show what changed and require review — never silent overwrite.
- Scans are idempotent (unique scan id; ignore double-reads within ~1 s) (§22).
- Append-only `audit_log` on every write (who, what, when, old/new, site). Nobody can edit or delete it, including the Owner (§25.9).
- Users and schools are never hard-deleted, only disabled (§25).
- Payments always need two different people (Owner + Finance). POs need one named approver unless the Owner requires two (§12, §25.6). Supplier bank-detail changes stay pending until Owner and Finance both approve; Finance approves in Accounting, not Admin (§12, §25.5).
- Add or extend automated tests for these business rules (site isolation, no transfers, dual approval, disable-not-delete, version conflicts, idempotent scans, period lock).
- Leave or add `TODO(cursor):` only for work that belongs to a later phase. Do not stub something this phase asked you to finish.

**First, before any feature work, audit the skeleton**
1. Confirm `docs/SPEC.md` is present; if not, stop.
2. Compare the repo (routes, schema, RLS, UI, seed) to the spec. List gaps and mismatches.
3. Search the repo for every `TODO(cursor):` and group them by phase below.
4. Fix schema, indexes, constraints, and RLS so they match the spec (including `version`, claims, bank-detail pending rows, payment dual-approval columns, `po_require_two`, soft-disable, audit_log insert-only). Then stop and show me the audit: what Lovable got right, what you fixed, what remains per phase. Wait for me to start Phase 1.

**Phased plan (build only the phase I ask for)**

**Phase 1 — Core warehouse (launch)**  
Deliver: receiving with keyboard-wedge scanners, batch/expiry, unknown-barcode queue (§13); live stock and movements; cycle + month-end stock-takes with supervisor-approved variances (§17); school master data already in Admin, plus auto-calculated school orders (learners × ration × feeding days, pack-size rounding, holidays excluded) (§14, §19); picking with work claims, scan-each-item, FIFO batch suggestion, supervisor quantity changes with reason (§14, §22); short picks + back-orders (§14); dispatch completion (stock falls only then); printable delivery-note PDFs and POD photo upload (§14).  
Accept: a clerk at one site cannot see or alter the other site’s stock or orders; scans never double-count; claimed picks cannot be scanned by a second user; short pick needs supervisor approval and creates a back-order; completing a dispatch reduces the correct batch and is audited; delivery note PDF opens/prints. Refs: §13–15, §17, §22.

**Phase 2 — Accounting launch set**  
Deliver: POs with named approvers and optional two-approver flag (§12, §25.6); supplier invoices with three-way match (PO / GRN / invoice) and exception approval (§24); payment runs with dual approval (Owner + Finance, cannot reduce to one) and an FNB bulk-payment file export; remittances must not use pending bank details (§12, §24, §25.5); VAT201 report for a VAT period (§24); period lock/unlock (Owner only, with reason) (§17, §24, §25.6); document attachments on invoices/payments (§24); FNB statement CSV import and bank recon with confirmable matches (§12, §24). Finance does this in Accounting routes, not Admin.  
Accept: a single person cannot approve both sides of a payment or a bank-detail change; a payable invoice is blocked when the three-way match fails; a locked period rejects new posts except Owner override (logged); exported FNB file uses only approved bank details. Refs: §12, §17, §24, §25.5–25.6.

**Phase 3 — Rest of Admin**  
Deliver: Products & barcodes (shared 29-line catalogue, per-site reorder points, barcode map, unmapped queue, CSV) (§25.4); Suppliers with dual bank-detail approval (Owner in Admin or Accounting; Finance in Accounting only) (§25.5); Accounting setup in Admin for Owner (chart, VAT, FNB account, match rules, budgets, approvers, period lock) and the Finance-facing setup in Accounting (no lock toggle, no payment-rule change, no FNB account edit) (§25.6, §12); notification defaults/templates (no WhatsApp/email sending yet) (§25.7); documents & branding and numbering prefixes (§25.8); full Admin audit log + CSV/Excel export + backup status and import-result list (§25.9, §17). Keep Overview, Users, and Schools consistent with the mockups and §25.1–25.3.  
Accept: Finance still cannot open Admin; Site Admins stay on their site and can invite only Supervisors and Clerk/Pickers; bank-detail payments still use old details until both approvals; Owner-only period lock; audit log is immutable. Refs: §25, §12, §17.

**Phase 4 — Internal communication**  
Deliver: comment threads on orders, POs, deliveries, schools, products and bank lines; @mentions with in-app notification + deep link; required reason notes on shorts, write-offs and quantity changes, shown to the approver; per-site shift handover notes on the next dashboard until acknowledged; announcements (Owner all-staff or a site; Site Admin own site) with read receipts; bell inbox (mentions, approvals, alerts, read/unread, per-user preferences) (§23). No WhatsApp/email send in this phase.  
Accept: visibility follows site access; comments cannot be deleted, only edited with history, and land in the audit trail; Finance sees both sites’ accounting records, not Admin. Refs: §23, §25.7.

**Phase 5 — Post-launch**  
Deliver: delivery route planning and printable route sheet (§19); reorder-suggestion draft POs that still need normal PO approval (§19); WhatsApp and/or email sending for the templates from Phase 3 (§19, §25.7); profitability per school and per site (§19); wire Ctrl+K search (§19); dark-mode glass variant (§19); performance items in §21 (after-launch list: virtualised tables, code splitting, caching, pre-computed reports, background jobs, budgets). Instant scans, indexes, weak-signal retry and lighter glass should already be in place from earlier phases; close any gaps.  
Accept: route sheets print; suggested POs cannot bypass approval; notifications actually send to the right site; dark mode keeps the glass rules; no third warehouse or visual redesign. Refs: §19, §21, §25.7.

**How to work**
- Do the audit first, then only the phase I name.
- After each phase: stop, summarize what shipped, tests run, spec sections covered, remaining `TODO(cursor):`, and any decision you need from me.
- Ask before destructive migrations.
- Do not start Phase 5 work during Phases 1–4 except tiny hooks that later phases need (for example a notification row, not an email provider).

---

## Phase follow-ups (paste after Prompt 1, one at a time)

**Start Phase 1**  
Audit is done. Build Phase 1 only (receiving/scanners/batches/expiry, stock, stock-takes, auto-calculated school orders, picking with claims, short picks/back-orders, dispatch, delivery-note PDFs and POD upload) per `docs/SPEC.md` §13–15, §17, §22 and Prompt 1. Keep the locked glass look. Add migrations + RLS + tests. Then stop and summarize.

**Start Phase 2**  
Build Phase 2 only (POs/approvals, three-way invoice match, dual-approval payment runs + FNB bulk file, VAT201, period lock, attachments, bank recon) per §12, §17, §24, §25.5–25.6. Finance works in Accounting routes, not Admin. Then stop and summarize.

**Start Phase 3**  
Build Phase 3 only (Admin products/barcodes, suppliers with dual bank-detail approval, accounting setup, notification templates, branding, audit log/exports/backups) per §25 and §12. Finance still has no Admin access. Then stop and summarize.

**Start Phase 4**  
Build Phase 4 only (comments, @mentions, reason notes, handover notes, announcements, inbox) per §23 and §25.7. No WhatsApp/email sending yet. Then stop and summarize.

**Start Phase 5**  
Build Phase 5 only (route planning, reorder suggestions, WhatsApp/email sending, profitability, Ctrl+K, dark mode, remaining §21 performance work) per §19, §21, §25.7. Then stop and summarize.
