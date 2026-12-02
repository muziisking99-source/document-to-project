# School Food Warehouse — Stock Control App (SPEC)

**Owner:** Muzaffar  
**Context:** Government tender to supply food to schools. One major warehouse.  
**Goal:** Phone-friendly, secure app to capture stock **in** (with documents) and stock **out**, with proper stock control and level access.  
**Status:** Draft — awaiting confirmation before build.

---

## 1. Principles

- **Laptop first** (mainly used on laptops), responsive so it still works on phones.
- **Two warehouses** (East London, PE) — see section 15.
- **Secure by default:** authenticated users only; role-based access; full audit trail; document storage.
- **Stock never lies:** every quantity change is a recorded movement linked to a person, time, and (where relevant) a document.

---

## 2. Roles (level access)

| Role | Can do |
|------|--------|
| **Viewer** | See stock levels, movements, documents (read-only). |
| **Warehouse clerk** | Create inbound / outbound drafts; upload documents; submit for approval (if approvals on). |
| **Warehouse supervisor** | Approve / reject movements; adjust stock with reason; manage products. |
| **Admin** | Manage users & roles; configure products/units; export reports; system settings. |

Suggested v1: start with **Clerk**, **Supervisor**, **Admin** (Viewer optional). **Clerks post live** (confirmed). Supervisors handle adjustments and stock overrides with reason. The live role list and permissions matrix (Owner, Site Admin, Supervisor, Clerk/Picker, Finance) are in section 25, approved 24 November 2026. Finance works only in the Accounting module (§12) and has no Admin access (decided 24 November 2026).

---

## 3. Core flows

### 3.1 Stock in (inbound)

1. Clerk starts **Goods Received** note.
2. Capture: supplier / source, date/time, reference (delivery note / invoice / GRN number).
3. **Upload document(s)** (photo or PDF of delivery note / invoice). Required for inbound.
4. Line items: product, quantity, unit, optional batch/lot, optional expiry.
5. Submit → stock levels increase immediately (live post). Document required.
6. Audit: who, when, doc links, before/after qty per line.

### 3.2 Stock out (outbound)

1. Clerk starts **Dispatch / Issue** note.
2. Capture: destination (school / route / order ref), date/time, reason.
3. Line items: product, quantity, unit (must not exceed available stock unless supervisor override with reason).
4. Optional: upload dispatch note / POD later.
5. Submit → stock levels decrease immediately (live post). Cannot exceed available stock unless supervisor override with reason.
6. Same audit trail.

### 3.3 Stock control

- Live **on-hand quantity** per product (and batch if used).
- Low-stock alerts (threshold per product).
- Adjustments only by Supervisor+ with mandatory reason (damage, count correction, etc.).
- No delete of historical movements; void / reverse with a linked counter-movement.

---

## 4. Data model (v1)

- **Users** — auth, role.
- **Products** — name, SKU/code, unit (kg, bag, crate…), low-stock threshold, active flag.
- **Documents** — file, type, linked to movement, uploaded_by, timestamp.
- **Movements** — type (IN / OUT / ADJUST), status (draft / posted / void), refs, lines, actor, timestamps.
- **Stock balances** — derived from posted movements (or maintained transactionally).

---

## 5. Security

- Login required (email/password or SSO later). Session timeout.
- HTTPS only. File uploads scanned / type-limited (PDF, JPG, PNG); size capped.
- Role checks on every API action.
- Immutable audit log (who did what).
- Soft-delete only; no silent stock edits.
- Hosting and data residency: confirm SA / tender requirements before go-live.

---

## 6. Phone UX (v1 screens)

1. Login  
2. Home — stock summary + quick **Receive** / **Dispatch**  
3. Receive flow (camera for document + lines)  
4. Dispatch flow  
5. Stock list / search + product detail (history)  
6. Adjustments / overrides (supervisor)  
7. Admin — users, products, exports  

Offline capture (queue when no signal) is **nice-to-have**, not v1 unless you need it.

---

## 7. Suggested stack (for App Developer / cloud agent)

- Next.js + TypeScript, mobile-responsive UI  
- Auth: Clerk or Supabase Auth  
- DB: Postgres (Neon/Supabase)  
- Files: S3-compatible (or Supabase Storage)  
- Deploy: Vercel (or similar)  

Exact stack can follow what App Developer prefers.

---

## 8. Out of scope (v1)

- Multi-warehouse, fleet/route planning, school meal menus, invoicing, tender bid docs.  
- Excel financial models → **Financial Analyst** bot handles those separately.

---

## 9. Decisions (confirmed Nov 2, 2026)

1. **Inbound documents:** required before stock posts.  
2. **Approvals:** clerks **post live** (no supervisor gate on every movement). Supervisors still handle adjustments and overrides.  
3. **Batches / expiry:** yes — track batch/lot and expiry on lines where relevant.  
4. **Destinations:** fixed **school list** (not free text).  
5. Still open: who is Admin vs Supervisor on day one; any SA data-hosting constraint for the tender.

---

## 10. Next steps

1. Hand build to **App Developer** when Muzaffar says go (cloud agent + private repo).  
2. Seed school list + product list from his data.  
3. Excel / tender calcs stay with **Financial Analyst**.

---

## 11. Multi-site (added Nov 23, 2026)

- Two warehouses: **East London** and **Port Elizabeth (PE)**, one shared app.
- Stock, staff and schools are per site; no transfers (see section 15).

## 12. Accounting module (decided Nov 23, 2026)

**Decisions:** app is the **standalone books** (no Sage/Xero); **VAT registered** (input + output VAT, VAT201 support); bank = **FNB**; track **money in** (Department payments) and **money out**. Everything tagged by warehouse/site.

Built on double-entry: chart of accounts, every transaction posts balanced journal lines.

1. **Suppliers**: supplier accounts, creditor ledger, ageing, statements. Owner and Finance add, edit and disable suppliers here. A change to bank, branch code, account number or account name is saved as a **pending change**; the old details stay in force until the **Owner** and **Finance** (two different people) have both approved it. Finance gives their approval on this Accounting screen. The Owner may approve here or from Admin (§25.5). Until both approvals are in, payment runs and remittances use the previous bank details. The app will not export an FNB payment file, or print a remittance, to a pending account.
2. **Purchase orders**: per warehouse; approval required; link to GRN on receipt. A PO needs **one named approver** from the list the Owner maintains (the list may include Finance and Site Admins). The Owner can optionally require two different named people (decided 24 November 2026).
3. **Supplier invoices**: captured against PO + GRN (three-way match: ordered / received / billed), input VAT split.
4. **Payments & remittances**: select invoices to pay, **dual approval** (always the Owner and Finance — two different people; this cannot be turned down to a single approver), generate remittance advice PDF for supplier, allocate to invoices.
5. **Expenses**: monthly expenses to expense accounts (rent, fuel, wages, logistics etc.), with documents, VAT, payment.
6. **Income (Department)**: customer account for the Department; invoices/claims for deliveries (linked to dispatches), receipts, debtor ledger, output VAT.
7. **Bank recon (FNB)**: import FNB statement CSV; auto-suggest matches to payments/receipts; confirm; show unreconciled difference until balanced; bank charges/interest captured from statement.
8. **Reports**: trial balance, P&L and balance sheet (per site + combined), creditor/debtor ageing, VAT report, stock valuation.

**Further decisions (Nov 23, 2026):** one shared FNB account for both warehouses (transactions tagged by site); standard SA chart of accounts (seeded, editable); stock valued **FIFO** (batch-level cost, links to batch/expiry tracking); Department payment method **TBC** — build income flexible to support both per-delivery invoices and monthly claims.

**Further decisions (Nov 24, 2026):** Finance works **only** inside the Accounting module and has **no Admin access** (they do not see Admin in the sidebar). So that they can still do their job, this module also includes: supplier records and bank-detail approvals (as above); **accounting setup** they may edit (chart of accounts, VAT rates and periods, bank recon match rules, budgets); a view of who the PO and payment approvers are and whether a period is locked (they cannot change the approver lists, the payment dual-approval rule, or lock/unlock a period — only the Owner can, from Admin §25.6); and an **accounting audit** view (read-only entries for suppliers and bank-detail changes, invoices, payments, bank recon, VAT, budgets, journals and statements, both sites, filterable and exportable). The full Admin audit log stays in Admin (§25.9) for the Owner and, site-scoped, Site Admins. The shared FNB account details are visible here for remittances and recon; only the Owner can change that account.

## 13. Receiving with barcode scanning (decided Nov 23, 2026)

- Hardware: **handheld Bluetooth/USB barcode scanner** (keyboard-wedge input) on phone/desktop; scan field always focused, auto-submit on Enter.
- Barcode types on stock: **unknown** — accept any 1D/2D code; map barcode → product (one product can have several barcodes). Unknown barcode → supervisor links it to a product on the spot.
- Flow: open GRN (against PO) → photo of delivery note → scan item → product fills in → clerk **types expiry** (and qty) per batch → line added. Re-scan same product + same expiry increments qty.
- Expiry validation: required; warn if expired or very short-dated.
- No label printing.

## 14. Dispatch to schools (decided Nov 23, 2026)

- **Schools master data:** name, serving warehouse (East London / PE), learner count, delivery frequency (**twice weekly / weekly / fortnightly / monthly**, plus delivery days), contact.
- **Ration table:** per product, qty **per learner per feeding day**. Order qty = learners x ration x feeding days in the delivery period (school calendar / public holidays excluded), rounded up to pack size.
- **Auto order generation** per school per schedule; supervisor review list.
- **Picking:** picker selects school -> pick list with qty -> must **scan each product** while picking (wrong item blocked, count tracked); FIFO suggests earliest-expiry batch.
- **Quantity changes:** only supervisors can change calculated quantities (with reason).
- **Short stock:** supervisor approves short dispatch; balance becomes a **back-order** for the next delivery.
- **Completion:** stock reduces only when order completed/confirmed; posts cost of sales (FIFO) and feeds Department billing.
- **Delivery note:** printable PDF for driver + school to sign (POD); signed copy can be photographed and uploaded.

## 15. Sites & staff (decided Nov 23, 2026)

- Two warehouses with **separate staff**: clerks, pickers and supervisors are tied to ONE site and only see/act on that site's stock, POs, GRNs and dispatches.
- **Accounts/finance person** works across **both** sites (all-site access to accounting; can view stock for both). They work only in the Accounting module and have **no Admin access** (decided 24 November 2026).
- Muzaffar (owner/Admin) sees everything; combined + per-site reporting.
- **No inter-warehouse transfers**: EL and PE stock are fully separate.

## 16. Remaining decisions (Nov 23, 2026)

- **Offline:** signal unknown — build online-first, but design scan/pick screens so an offline queue can be added if site tests show poor signal.
- **Logistics company:** no login; signed delivery note (photo upload) is the POD.
- **Hosting:** no SA data-hosting requirement from the tender (POPIA good practice still applies).
- **Timeline:** live **within a month** (~late Dec 2026).
- Still needed before go: named Admin/Supervisors per site, school list (learners, site, frequency), product list + ration per learner per day, pack sizes.

**Update (Nov 23):** each school is linked to ONE warehouse (the closer site); a site's pickers only see orders for its own schools. Users, schools and learner counts will be added later by Admin through in-app screens (plus CSV import), not seeded at build.

## 17. Additional features (approved Nov 23, 2026)

1. **Stock-takes:** weekly cycle counts (app picks products) + full month-end count; variances need supervisor approval and auto-post to the books.
2. **Expiry management:** near-expiry alerts (e.g. 30 days); write-off flow for expired/damaged stock posting the loss.
3. **Returns:** supplier returns (damaged/short) with credit notes; school refusals on delivery returned to stock or written off.
4. **Supplier price history:** price stored per PO line; flag increases vs tender pricing.
5. **Recall traceability:** batch -> schools that received it report.
6. **Month-end close:** lock periods after reconciliation; reopen only by the Owner with reason.
7. **Department reporting:** monthly reports (meals served per school, deliveries made); match tender template when provided.
8. **Backups & exports:** daily automatic backups; one-click Excel export of all data.

Deferred: two-factor login for finance/approvers (later).

## 18. Visual design (chosen Nov 23, 2026; glass look locked in same day)
- **Final look: Look A layout in a cool frosted-glass style.** Laptop-first, with a left sidebar menu and a site switch (East London / PE) in the top bar; responsive down to phones.
- **Glass:** sidebar, top bar and KPI cards are translucent white (about 0.36-0.40) with backdrop-filter blur(~30px) and saturate, a bright 1px edge, a top-left sheen, an inset highlight and a soft drop shadow. Tables are more opaque (about 0.64-0.66) for all-day readability.
- **Colour:** a cool neutral background with soft lavender/periwinkle, blue-grey and faint teal shapes behind the panels; no orange/peach wash. Deep green is the only accent (logo, primary buttons, active nav, Received bars, progress fills, success pills). Amber and red are for warnings and money owed only.
- **Fallback:** a solid-panel style for low-end laptops and the reduced-transparency setting, since blur is GPU-heavy.
- **Reference mockups (1440×900):** operational screens `design/desktop-A-glass-1.png` (Dashboard), `-2` (Receiving), `-3` (Picking); Admin screens `design/desktop-A-glass-admin-1.png` (Admin home), `-2` (Users & roles), `-3` (Schools). HTML sources sit beside them. Earlier look and layout passes are archived as desktop-A-glass-{green,neutral,peach,v1}-*.

### 18.1 Animations & transitions (decided Nov 23, 2026)
- **Style: smooth and fast.** Every transition uses an ease-out curve and finishes in 150–250 ms. Nothing blocks input, so scanning never waits for an animation.
- **Scan feedback:** a valid scan gives a green flash, a tick and a short beep. An unknown code or over-quantity scan gives a red shake and an error tone.
- **Progress:** pick and receive progress bars fill smoothly as each scan comes in.
- **Navigation:** pages fade and slide in slightly. Detail panels slide in from the right, and modals scale and fade in.
- **Lists & toasts:** new or updated table rows get a brief highlight. Success and warning toasts slide in at the corner.
- **Loading:** skeleton placeholders instead of spinners.
- **Dashboard:** numbers count up when the page loads.
- **Accessibility:** when the system is set to reduce motion, the movement is turned off and the colour and sound feedback stays.
- **Implementation hint:** CSS transitions plus a light animation library (e.g. Framer Motion). Animate transform and opacity only, so it stays smooth on office laptops.

### 18.2 Spacing, flow and design tighten-ups (approved Nov 23, 2026)

These are the AD-1 pass, applied to the locked operational screens (`design/desktop-A-glass-{1,2,3}`) and carried into the Admin mockups (`design/desktop-A-glass-admin-{1,2,3}`).

- **Spacing scale:** 8, 16 and 24 px. Panel corners 16 px. Do not invent a new rhythm.
- **Type:** Source Sans 3. Table body 15 px, table headers 12 px uppercase. KPI labels 13 px, KPI numbers 32 px. Row height about 44 px (8 px cell padding around 28 px status pills).
- **Warehouse switch:** East London / Port Elizabeth segmented control lives in the top bar, not the sidebar. The sidebar keeps the main menu (Dashboard, Receiving, Dispatch / Picking, Stock, Purchases & Suppliers, Expenses, Bank Recon, Reports, Admin) with Admin at the bottom, above the signed-in user.
- **Needs-your-attention strip:** a compact strip at the top of the dashboard for items that need action (approvals waiting, short picks, near-expiry, unmapped barcodes, and the like). One glance, then a click through to the list.
- **Clickable KPI cards:** each card is a shortcut to the filtered list behind the number, with a clear chevron.
- **Scan, count, steps and sticky finish:** on Receiving and Picking the scan box stays focused, a step indicator shows progress, counts update as scans come in, and the finish / confirm action stays in a sticky bottom bar so it is never off-screen mid-scan.
- **Row actions:** tables that need them show compact action buttons on the row (edit, and so on), not only a click-through.
- **Status pills:** every status uses an icon, a text label, a colour and a border, so colour is never the only signal (colour-blind safe). Green = active / success / received; blue = pending / invited; grey = disabled / off; amber = warning / near-expiry; red = short pick / error / unpaid.
- **Empty states:** when a list has nothing to show, a short friendly message sits in the panel (for example "No returns today") — never a blank glass card.
- **Denser dashboard:** approvals waiting and low-stock lists stay visible with the attention strip and KPIs; do not push them below the fold on a 1440×900 laptop screen.
- **Charts:** labels are large enough to read at a glance; do not use tiny legend text.
- **Search:** the top bar includes a search field (users, schools, POs and the like), which also feeds the Ctrl+K command bar in §19.

## 19. More features (approved Nov 23, 2026)
- **Delivery route planning:** group each day's schools by area into a sensible drop order, with a printable route sheet for the driver.
- **Learner count updates:** a quick edit screen plus a per-term CSV upload; future orders recalculate from the new counts.
- **Reorder suggestions:** a draft PO suggested from upcoming school orders vs current stock and reorder points; it still needs the normal PO approval.
- **Audit trail:** every change to quantities, prices, approvals and master data is logged with user, time, old value and new value. It's read-only and exportable for tender audits.
- **Notifications:** WhatsApp and/or email alerts for approvals waiting, low stock and expiring items; per-user settings.
- **Profitability per school and per site:** cost to feed (FIFO stock cost plus delivery) vs Department income.
- **Keyboard shortcuts and a command bar:** Ctrl+K to jump to any school, product, PO or page; shortcuts for common actions.
- **Dark mode:** a dark version of the glass look that users can switch to.
- Not included: supplier scorecards.

## 20. iOS compatibility (Nov 23, 2026)
- Web app (PWA), not an App Store app. It runs in Safari on iPhone and iPad and can be installed with Add to Home Screen.
- Glass: include the `-webkit-backdrop-filter` prefix alongside `backdrop-filter`.
- Bluetooth keyboard-wedge scanners pair with iOS. A camera barcode scan is a fallback, and the camera is used for the signed delivery note photo.
- Push notifications only for an installed PWA on iOS 16.4+. WhatsApp/email alerts cover all devices.
- iOS limits background work and offline storage; this is acceptable because the app is online-first.
- QA: test in Safari on iPhone and iPad as well as Chrome/Edge on laptops.
- **Update:** staff will use Chrome on their iOS devices. Chrome on iOS uses Apple's WebKit engine, so it behaves like Safari, and the same notes apply. Add to Home Screen works from Chrome's share menu on iOS 16.4+. QA should test Chrome on iPhone and iPad.

## 21. Performance (approved Nov 23, 2026)
**Must-have for launch**
- **Instant scans:** optimistic UI updates the screen immediately on scan and saves in the background, with no network wait for pickers or receivers.
- **Database indexes:** on barcode, batch, expiry date, site, school and date columns from day one.
- **Weak-signal handling:** small payloads, automatic retry with backoff on dropped requests, and a clear "saving / saved / retrying" indicator so no scan is lost silently.
- **Lighter glass:** backdrop blur only on the sidebar, top bar and cards, never on tables or long lists; automatic solid-panel fallback on low-end devices and with reduced transparency.

**After launch (as data grows)**
- Paginated and virtualised tables for large lists.
- Per-route code splitting, with charts and PDF generation lazy-loaded.
- Device caching of products, schools and barcode maps, fetching only changes.
- Pre-computed heavy reports (month-end, profitability).
- Background jobs for PDFs, CSV imports, bank recon matching and notifications.
- Performance budget tested on a mid-range laptop and an iPhone (Chrome), plus slow-page monitoring in production.

- Not included: hosting region close to SA (Muzaffar chose not to set this as a requirement).

## 22. Concurrent work & locking (decided Nov 23, 2026)
- **Claiming work:** picking orders, receiving sessions (per PO/delivery) and stock-take counts are claimed by one user when started. Others see "In progress by <name> since <time>" and cannot scan into it.
- **Hand-over:** only a Supervisor can take over or release a claimed task. The take-over is logged in the audit trail with the reason, and the original user's screen switches to read-only immediately.
- **Stale claims:** a claim with no activity for 15 minutes (configurable) shows as idle, and a Supervisor can release it in one click. It is never auto-released mid-scan.
- **Editing records** (POs, school master data, prices, products, bank recon lines, journals): version check on save (optimistic locking). If someone else saved first, the user sees what changed and must review before saving; no silent overwrite.
- **Live presence:** the record header shows who else is viewing or editing ("Thabo is also viewing this PO").
- **Stock integrity:** every stock movement is an atomic database transaction with row locking on the batch. Stock can never go negative, and two pickers cannot take the same last units; the second gets "only X left" instantly.
- **Duplicate scans:** the same barcode scanned twice within ~1s on one device is ignored as a double-read. Each scan has a unique ID so retries on weak signal are never counted twice (idempotent saves).
- **Approvals:** a PO, payment or short-pick approval can only be actioned once. If two approvers act at the same time the first wins and the second sees "Already approved by <name>". Dual-approval items still require two different people.
- **Live updates:** lists and dashboards refresh in real time (websocket/subscription) when someone else changes a record, so nobody works from stale data.
- **Same user on two devices:** allowed, but a claimed task is tied to the session that claimed it; the other device is read-only for that task.

## 23. Internal communication (approved Nov 23, 2026)
- **Comments on records:** a comment thread on every order, PO, delivery, school, product and bank line, kept permanently with the record.
- **@mentions:** tag a colleague; they get an in-app notification plus WhatsApp/email with a deep link to the record.
- **Notes on exceptions:** short picks, write-offs and quantity changes require a reason note, shown to the approver before they approve.
- **Shift handover notes:** a per-site end-of-shift note shown on the next shift's dashboard until acknowledged.
- **Announcements:** admins post site-wide or all-staff notices, pinned on the dashboard until read (read receipts tracked).
- **Notification inbox:** a bell icon with mentions, approvals and alerts in one place, with read/unread status and per-user notification settings.
- **Scope & audit:** visibility follows site access (the accounts person sees both sites); all comments and notes are kept in the audit trail and cannot be deleted, only edited with history.
- Not included: driver/school issue logging against delivery notes, and live one-to-one chat.

## 24. Accounting improvements (approved Nov 23, 2026)
- **Three-way matching:** a supplier invoice is payable only when the PO, goods received (GRN) and invoice agree; price or quantity differences are flagged for approval before payment.
- **Smarter bank recon:** match rules learned from past matches (supplier names, references, bank fees) auto-suggest or auto-match repeat FNB lines; the user confirms.
- **Payment runs:** select due invoices, get dual approval (Muzaffar plus the finance person), and export an FNB bulk payment file; remittances are emailed automatically after payment.
- **VAT201 report:** output and input VAT per VAT period, ready for the SARS return, with flags for supplier invoices missing a VAT number or valid tax invoice details.
- **Debtors tracking:** Department receivables aged 30/60/90+ days, with status for each claim or invoice.
- **Cash flow forecast:** upcoming supplier payments against expected Department income, by week and month.
- **Budgets:** a monthly budget per expense category and per site, compared with actual spend, with variance highlighting.
- **Document attachments:** supplier invoice PDFs and receipt photos attached to each transaction, viewable at audit.
- **Financial statements:** income statement, balance sheet and trial balance per site and combined, exportable (PDF/Excel) for the accountant.
- **Locked periods:** closed months are locked; posting into them needs Muzaffar's override, which is logged in the audit trail.

**Update (24 November 2026):** Finance has no Admin access. They approve supplier bank-detail changes, edit accounting setup (except period lock / unlock and the payment dual-approval rule), and view the accounting audit from the Accounting module (§12). Purchase orders need one named approver unless the Owner requires two (§12, §25.6). Payments still always need Muzaffar plus Finance.

## 25. Admin section (approved 24 November 2026)

Admin is the place where the Owner and Site Admins set up the people, schools, products, suppliers, books and documents the rest of the app uses. It is not a day-to-day receiving or picking screen. This section is the final admin spec; the locked glass mockups are `design/desktop-A-glass-admin-1.png` (home), `-2` (Users & roles) and `-3` (Schools), with HTML beside them. Tabs that do not yet have a mockup follow the same layout, spacing and style (§18 and §18.2).

**Who can open it**
- **Owner (Muzaffar):** every Admin tab, both sites, combined and per-site.
- **Site Admin:** Admin for their own site only. They cannot open or change the other warehouse, and they cannot lock periods or change company branding, VAT registration or the FNB account.
- **Finance, Supervisor, Clerk/Picker and any other warehouse staff do not see Admin** in the sidebar. Finance works only in the Accounting module (§12, §24) and has **no Admin access at all** (decided 24 November 2026).

**Layout (all Admin screens)**
- Same chrome as the operational screens: cool glass, deep-green accent only, 8/16/24 spacing, 15 px tables, icon status pills, and the East London / Port Elizabeth switch in the top bar (§18, §18.2).
- Left sidebar with **Admin** as the active item. The signed-in person’s name, role and avatar sit at the bottom of the sidebar.
- Top bar: page title (for example “Admin · Schools”), the warehouse switch, a search field (“Search users, schools, POs”), the date, and the notification bell (§23).
- **Tab sub-nav** under the top bar, in this order: Overview, Users & roles, Sites, Schools, Products & barcodes, Suppliers, Accounting setup, Notifications, Documents & branding, Audit log & data. The active tab is marked like the other selected controls (filled chip with a deep-green underline).
- Typical content layout: a toolbar (filters and primary actions), a table, and — when a row is selected — a right-hand edit panel. Clicking a row opens that panel; a green bar on the left of the row shows which record is selected. Saves use the version check in §22 (if someone else saved first, the user must review the difference; no silent overwrite). The header shows who else is viewing the same record.
- Site names may be abbreviated **EL** / **PE** in tight tables; the edit panel and the Admin home recent-changes list use the full name. Example data in mockups is labelled as example data.

**Site scoping (applies to every Admin tab)**
- Clerks, pickers, supervisors and Site Admins are tied to **one** site and only see and change that site’s stock, POs, GRNs, dispatches, users and schools (§15). There are no inter-warehouse transfers.
- Finance works across both sites, but only inside the Accounting module — not in Admin. The Owner sees everything.
- The top-bar warehouse switch filters lists to that site. The Owner can also use an “All sites” filter on Admin list screens. A Site Admin’s switch is locked to their own warehouse. Finance’s all-sites view lives in Accounting (§12).
- Every admin change is tagged with the site it belongs to (or “both sites” where that is the truth, for example an Owner or Finance user record).

**25.1 Users & roles**

Reference mockup: `design/desktop-A-glass-admin-2.png`.

**Screen**
- Toolbar filters: **Site** (All sites / East London / Port Elizabeth), **Role** (All roles, plus each role below), **Status** (All statuses / Active / Invited / Disabled).
- Primary actions: **Import CSV** and **Add user**.
- User table columns: Name, Role, Site, Status, Last login, Actions (edit, and a shortcut to reset password). Status pills: Active (green, check), Invited (blue, envelope), Disabled (grey, minus). Invited and never-logged-in users show an em dash for last login.
- Footer example: a count of users and the rule “never delete — disable instead”.
- Selecting a row opens the **Edit user** side panel (or **Add user** when creating). Fields: Name; Role; Site; Email / phone (both can be stored; at least one is required); Last login (read-only, including the device if known, for example “warehouse tablet”); a **Two-step login** switch that is visible but reserved and kept off (§17, deferred). Actions in the panel: Reset password, Force sign-out, Disable user (or Re-enable if already disabled), and Save.
- Below the fields, a **Permissions** checklist for the user’s role, so the admin can see what that role is allowed to do before saving. It is a view of the role matrix, not a per-user override in v1 (a user’s access comes from their role and site).

**Roles (this is the live list; it replaces the earlier Clerk / Supervisor / Admin / Viewer draft in section 2)**

| Role | Site | Typical work |
|------|------|----------------|
| **Owner** | Both sites | Muzaffar. Sees everything; the only person who can lock or unlock a period; one of the two approvers on payments and on supplier bank-detail changes. |
| **Site Admin** | One site | Runs their warehouse: users for that site, schools, site settings, barcode mapping, announcements for that site, and PO approval if they are set as a PO approver. |
| **Supervisor** | One site | Approves shorts, stock adjustments, stock-take variances and quantity changes; can take over a claimed pick or receiving session (§22); can map an unknown barcode during receiving (§13). Does not open Admin. |
| **Clerk / Picker** | One site | Receives stock, picks and dispatches for their site. Does not approve, and does not open Admin. |
| **Finance** | Both sites | Books, suppliers, bank recon, VAT, payments (the second approver with the Owner), statements and the accounting audit. Works only in the Accounting module (§12); no Admin access. |

**Permissions matrix**

“Own site” means the action is allowed only on that person’s warehouse. Payments and supplier bank-detail changes always need two different people (dual approval); one person cannot approve both sides.

| Action | Owner | Site Admin | Supervisor | Clerk/Picker | Finance |
|--------|-------|------------|------------|--------------|---------|
| Open Admin | Yes | Yes, own site | No | No | No |
| View stock | Yes | Own site | Own site | Own site | Yes, both sites (view) |
| Receive stock | Yes | Own site | Own site | Own site | No |
| Pick / dispatch | Yes | Own site | Own site | Own site | No |
| Approve short picks | Yes | Own site | Own site | No | No |
| Change calculated order quantities | Yes | Own site | Own site | No | No |
| Stock adjustments and write-offs | Yes | Own site | Own site | No | No |
| Approve stock-take variances | Yes | Own site | Own site | No | No |
| Take over or release a claimed task | Yes | Own site | Own site | No | No |
| Map an unknown barcode | Yes | Own site | Own site (on the floor) | No | No |
| Approve purchase orders | Yes | If named as a PO approver | No | No | If named as a PO approver |
| Approve payments | Yes, as one of two | No | No | No | Yes, as one of two |
| Bank recon | Yes | No | No | No | Yes |
| Manage schools | Yes | Own site | No | No | No |
| Manage users | Yes | Own site only (see rules below) | No | No | No |
| Manage products and rations | Yes | Reorder points and barcode maps for their site; not the shared ration | No | No | No |
| Manage suppliers and creditor details | Yes (Admin or Accounting) | View suppliers used by their site | No | No | Yes, in Accounting only |
| Propose or approve supplier bank-detail changes | Yes, as one of two (Admin or Accounting) | No | No | No | Yes, as one of two, in Accounting only |
| Accounting setup | Yes (this Admin tab, full access) | No | No | No | Yes, in Accounting only, except period lock / unlock and the payment dual-approval rule |
| Period lock and unlock | Yes, only the Owner, with a reason | No | No | No | No |
| Notifications defaults and announcements | Yes, all-staff or a site | Own site announcements | No | No | Own alert preferences only |
| Documents & branding | Yes | No | No | No | No |
| View and export the audit log | Yes, the full Admin log | Own site | No | No | Accounting audit only, in Accounting, both sites |
| Backups and full data export | Yes | No | No | No | No |

Finance’s “Yes” cells for suppliers, bank-detail approval, accounting setup and audit are **Accounting-module screens** (§12), not Admin tabs.

**Rules and validation**
- Users are **never deleted**. Disable (and re-enable) only. A disabled user cannot sign in; their history, comments and audit entries stay. The user table and the edit panel both say this.
- There is a single Owner account (Muzaffar). It cannot be disabled or have its role changed from this screen. There is **no hand-over process** (decided 24 November 2026).
- Name is required. Email and/or phone is required (the invite is sent to whichever is provided; both may be stored). Email and phone must be unique.
- Role is required and must be one of the five roles above. Site is required: exactly one warehouse for Site Admin, Supervisor and Clerk/Picker; “Both sites” only for Owner and Finance.
- A Site Admin can add, edit, invite, disable and re-enable **Supervisors and Clerk/Pickers** for **their own site only** (decided 24 November 2026). They cannot create, edit or disable the Owner, a Finance user or another Site Admin, cannot grant “both sites”, and cannot move a user to the other warehouse.
- **Add user** creates an invite (status Invited) until the person accepts and sets a password. Pending invites can be resent or cancelled from this screen (the Admin home also lists them).
- **Import CSV** accepts name, email/phone, role and site. The result (how many added, how many errors) is shown and stored under Audit log & data. Existing users are matched on email or phone and are **not** silently overwritten; duplicates are reported as errors to fix.
- Reset password sends a reset link or one-time code and is logged. Force sign-out ends every session immediately and is logged.
- Last login and, where known, the device are visible but not editable.
- The two-step login switch is reserved for later and stays off in v1.

**Audit:** every invite, accept, edit, role or site change, disable, re-enable, password reset, force sign-out, failed CSV row and successful import is written to the audit log with old and new values, who and when.

**25.2 Sites**

There is no separate mockup yet; use the same tab layout, table-plus-panel pattern and typography as Users and Schools.

- v1 has exactly two warehouses: **East London (EL)** and **Port Elizabeth (PE)**. Admins do not add or delete sites. A site can be marked inactive only by the Owner, and only if it has no open picks, receipts or unpaid bills — this is a guarded action with a reason.
- Record fields: official name, short code (EL / PE), address, contact, and active flag.
- **Per-site settings** (Site Admin for their site; Owner for either): default feeding days, picking cut-off time, stale-claim timeout (default 15 minutes, §22), and any site letterhead address that Documents & branding should use.
- Document and transaction numbers carry the site prefix (for example PO-EL-0001, GRN-EL-019) — formats are set in §25.8.
- Stock, staff and schools stay on their site. The app never offers an inter-warehouse transfer (§15).
- The top-bar warehouse switch is the same control used everywhere else in the app.
- **Audit:** changes to name, address, contact or settings are logged with old and new values. Deactivating a site is logged with the reason.

**25.3 Schools**

Reference mockup: `design/desktop-A-glass-admin-3.png`. Learner counts feed the ration calculation and auto order generation in §14 and the per-term updates in §19.

**Screen**
- Toolbar filters: **Site** (All sites / East London / Port Elizabeth) and **Frequency** (All / twice weekly / weekly / fortnightly / monthly).
- Primary actions: **Import CSV**, **Update learner counts (term)**, and **Add school**.
- School table columns: School, EMIS, Area, Site, Learners, Frequency, Days, Status (Active / Disabled pills).
- Footer: a count of schools and of learners, labelled as example data on the mockup.
- Selecting a row opens the **Edit school** side panel. Fields: Name; EMIS; Site; Area / address; Contact (name and phone); Learners (current count); Frequency; Delivery days. Actions: Disable school (or Re-enable) and Save.
- **Learner-count history** in the same panel, most recent first. Each row shows the term (for example T4 2026), the count, the date of the change and who made it. This history is what the ration calculation reads; it is not a free-text note.

**Rules and validation**
- Name, EMIS number, area/address, contact, site, learner count, frequency and at least the delivery days that match the frequency are required.
- EMIS is unique in the app (a school is not loaded twice). It is a numeric South African EMIS number.
- Each school is linked to **exactly one** warehouse — the closer site (§14, §16). After a school has posted dispatches, changing its site is blocked on this screen. The Owner may override with a written reason; that override is logged (decided 24 November 2026). Ordinary edits (contact, days, learner count) stay open.
- Learner count is a whole number greater than zero.
- Frequency is one of: twice weekly, weekly, fortnightly, monthly. Delivery days must be consistent with the frequency (weekly = one weekday, twice weekly = two weekdays, and so on).
- Schools are never deleted; they are disabled. A disabled school is hidden from new auto-orders and picking, but its past deliveries, comments (§23) and learner history stay.
- A Site Admin can add, edit and disable schools for their own site only. Finance cannot. The Owner can manage both sites.
- **Import CSV** loads the school list (name, EMIS, area, contact, site, learners, frequency, delivery days). Duplicates are matched on EMIS and reported, not silently overwritten. Results are stored under Audit log & data.
- **Update learner counts (term)** is the per-term path in §19: a quick edit on one school, or a CSV for the term (EMIS + new count). New counts apply to **future** generated orders. An order that is already claimed or in progress is not silently recalculated (§22); a supervisor still has to review a quantity change, with a reason.
- Each learner-count change appends a history row (term, count, who, when). Older terms are kept; they are not overwritten.
- School records have a comment thread (§23). @mentions notify the colleague.

**Audit:** add, edit, disable, re-enable, site-override, CSV import and every learner-count change (old count, new count, term) are logged.

**25.4 Products, rations & barcodes**

No dedicated mockup yet; same Admin layout, with a products table, a barcode map and an unknown-barcode queue (also reached from the Overview KPIs and from Receiving).

**Products**
- The catalogue is the tender food list (29 lines). Fields: name, category, unit, pack size, quantity per learner per feeding day (the ration), reorder point **per site**, VAT status, and expiry tracking on or off.
- The product name, unit, pack size, ration and VAT status are **shared** across both warehouses (one tender). Reorder points are per site. A site may not invent its own ration. Only the Owner changes a ration, pack size or VAT flag; Site Admins set reorder points for their site and can disable a product **at their site** if it is not issued there (the product remains on the shared list).
- Changing a ration is logged and applies to future auto-orders only, in the same way as a learner-count change.
- **Import CSV** is how the 29 tender lines are loaded (and later updated). Duplicates are matched on product code/name and reported; existing issued products are not silently overwritten. Results go to Audit log & data.

**Barcodes**
- Any 1D/2D code can be mapped to a product and pack size (§13). One product may have several barcodes.
- Unknown barcodes scanned at receiving land in an **unmapped barcodes** queue (code, date and time, GRN, who scanned, site). From Admin, or on the floor by a Supervisor or Site Admin during receiving, the code is linked to a product and pack size and leaves the queue.
- Mapping a barcode that already belongs to another product is blocked until the old link is removed, and that change is logged.

**Who:** Owner manages the shared catalogue and rations. Site Admin manages reorder points and barcode maps for their site. Supervisor maps unknown codes during receiving. Clerk/Picker and Finance do not.

**Audit:** product edits, ration changes, reorder-point changes, CSV imports, barcode maps and unmaps are logged with old and new values. Product records have a comment thread (§23).

**25.5 Suppliers**

No dedicated mockup yet; same Admin layout, with a supplier table and an edit panel that includes bank details and their approval status.

**Fields**
- Name, VAT number, contact, address, payment terms, products supplied, and bank details (bank, branch code, account number, account name).
- The supplier record is the creditor account used by the books (§12). Comments sit on the supplier and on bank-detail changes (§23). Attachments (for example a bank confirmation letter) can be stored with the record (§24).

**Bank-detail changes (dual approval — this is to prevent payment fraud)**
- A change to bank, branch code, account number or account name is **not** applied when it is typed. It is saved as a **pending change** (old values stay in force).
- Two **different** people must approve it: the **Owner** and **Finance**. A Site Admin cannot propose or approve bank-detail changes. The person who typed the change cannot be the only approver; both Owner and Finance still have to confirm, and they cannot be the same login.
- **Where they approve:** Finance always approves from the Accounting module (§12) — they have no Admin access. The Owner may propose or approve from this Admin tab or from Accounting. Notifications in the bell inbox and by WhatsApp/email (§23, §25.7) deep-link Finance to the Accounting supplier screen, and the Owner to either place.
- Until both approvals are in, payment runs and remittances (§24) use the **previous** bank details. The app will not export an FNB payment file, or print a remittance, to a pending account.
- If either approver rejects the change, it is dropped and the old details remain. A new change can be proposed later.
- Every proposal, approval, rejection and final apply is written to the audit log with old values, new values, who and when. The edit panel shows this history.

**Other rules**
- VAT numbers are checked for a valid South African format where possible; a missing VAT number on a VAT invoice is also flagged later in the VAT201 report (§24).
- The Owner can add, edit and disable suppliers from this Admin tab or from Accounting. Finance does the same work only in Accounting (§12). Site Admins can view the suppliers used by their site. Suppliers are disabled, not deleted, so the creditor history remains.
- **Audit:** as above, plus ordinary field edits (name, terms, contacts).

**25.6 Accounting setup**

Ties into the standalone books in §12, month-end close in §17, and the improvements in §24 (three-way match, payment runs, VAT201, budgets, locked periods, statements). No dedicated mockup yet; same Admin layout, grouped into clear sub-panels rather than one long form.

**What is set up here**
- **Chart of accounts:** the seeded standard South African chart, editable (add, rename, deactivate; do not delete an account that has postings).
- **VAT:** registration is on; rates and VAT periods used by the VAT201 report (§24).
- **FNB account:** the one shared bank account for both warehouses; transactions are still tagged by site (§12). Account name and number used on remittances and the bank recon.
- **Bank recon match rules:** the learned and manual rules in §24 (supplier names, references, bank fees) can be reviewed and adjusted here.
- **Budgets:** monthly budget per expense category and per site, compared with actuals in the books (§24).
- **Approvers:** who may approve purchase orders, and who may approve payments, per site or for both. The Owner maintains this list.
  - **Payments** always need two different people. The default is the Owner (Muzaffar) and Finance. This dual-approval rule cannot be turned down to a single approver.
  - **Purchase orders** need at least one person from the named PO approver list (the mockup example is Finance and Site Admin). The Owner can require two PO approvers; if that box is on, two different named people must approve.
- **Period lock and unlock:** closed months are locked after reconciliation so nothing new can be posted into them (§17, §24). **Only the Owner** can lock or unlock, and must give a reason. Unlocking a closed period is rare and is always logged. Finance can see the lock status in Accounting (§12) but cannot toggle it. Site Admins cannot.

**Who:** the Owner has full access on this Admin tab. Finance does not use this tab (no Admin access). They edit the chart, VAT periods, match rules and budgets, and can view approvers and lock status, in the Accounting module (§12). They still cannot change the payment dual-approval rule or lock/unlock periods. Site Admins do not use this tab.

**Audit:** every setup change, approver change, lock and unlock (with reason) is logged with old and new values.

**25.7 Notifications & communication**

Ties into alert preferences in §19 and the inbox, announcements, @mentions and handover notes in §23.

**What is set up here**
- WhatsApp and email sending settings, plus the templates for each alert type (approvals waiting, low stock, near-expiry, unmapped barcodes, pending invites, supplier bank-detail approvals, period lock, @mentions, announcements). Templates include a deep link to the record.
- **Default alert rules:** for example the low-stock threshold behaviour, the near-expiry window (default 30 days, §17), and who is notified for approvals (PO, payment, short pick, bank-detail change). Users can still narrow their own notification settings from the bell inbox (§23); they cannot subscribe themselves to another site’s alerts.
- **Announcements:** the Owner can post all-staff or per-site notices; a Site Admin can post for their own site. Notices are pinned on the dashboard until read, with read receipts (§23).
- Shift handover notes stay a per-site operational feature (§23); Admin only needs to know they follow site access.

**Who:** Owner for defaults, templates and all-staff announcements. Site Admin for their site’s announcements. Finance and other users manage only their own alert preferences from the bell inbox (§23), not this Admin tab. Messages never go to staff on the wrong site.

**Audit:** changes to templates, default rules and sending settings, and each announcement (who posted, which site, when it was read), are logged. Comments and notes themselves stay on their records and in the audit trail, and cannot be deleted (§23).

**25.8 Documents & branding**

- Company name, logo, VAT number and letterhead addresses (a shared head-office block, plus a per-site address if set under §25.2) are applied to delivery notes, purchase orders, remittances, invoices/claims, and route sheets (§14, §19, §24).
- **Numbering formats** per document type, with the site prefix, for example PO-EL-0001, GRN-PE-021, INV-EL-0040. Numbers are allocated in order and are never reused, including on voided documents.
- Logo and name also appear in the app sidebar (the Depot mark in the mockups is the placeholder).
- **Who:** only the Owner can change the legal name, logo, VAT number, addresses and numbering. Site Admins do not edit branding. Finance has no access to this tab.
- **Audit:** every branding and numbering change is logged with old and new values (and a record of a new logo file).

**25.9 Audit log & data**

This is the searchable, read-only trail required by §5 and §19, and it also holds backup status, data exports and import results.

**Audit log**
- Columns and filters: when, who, action, record (type and identity), site, and old and new values. Filter by user, site, record type and date range. Full-text search over the action and record.
- It includes, at least: stock quantity and price changes; approvals and rejections (POs, payments, shorts, bank-detail changes); master-data edits (users, schools, learner counts, products, rations, barcodes, suppliers, sites, branding, accounting setup); period lock and unlock; claimed-task take-overs (§22); disable/re-enable of users and schools; password resets and force sign-outs; comments and reason notes (§23), including edits to a comment (the original wording is kept).
- The log cannot be edited or deleted, not even by the Owner. It can be **exported to CSV** (and is included in the Excel data export below).
- Site Admins see their site’s entries only. The Owner sees both sites. Finance does not use this Admin tab; they have an accounting audit view in the Accounting module (§12) covering books, suppliers, bank-detail approvals, invoices, payments, bank recon, VAT, budgets, journals and statements for both sites. That view does not include user management, schools or other non-financial admin entries.

**Backups, exports and imports**
- Daily automatic backups, with a status (last successful run, any failure) on this screen (§17).
- One-click Excel export of all data the person’s role may see (§17). The Owner can export everything from this tab; a Site Admin’s export is limited to their site. Finance exports the books and supplier records from the Accounting module, not from Admin.
- A list of CSV imports (users, schools, term learner counts, products, FNB statements) with time, who ran them, how many rows were added, and how many errors, plus a way to download the error rows.

**25.10 Admin dashboard (Overview tab)**

Reference mockup: `design/desktop-A-glass-admin-1.png`. This is the first tab, labelled **Overview**.

**Screen**
- A **site counts** card for East London and one for Port Elizabeth. Each card shows active users, schools and products for that site. A Site Admin sees only their own card; the Owner sees both.
- Clickable KPI cards: **Unmapped codes** (count, and the line “In the receiving queue”) and **Pending invites** (count, “Not yet accepted”). Each card opens the matching tab or queue (§18.2).
- **Unmapped barcodes** list: the code, when it was scanned, the GRN and who scanned it, with a chevron through to mapping (§25.4). A “Map from receiving” hint points back to the floor flow in §13.
- **Pending invites** list: name, role, site, date the invite was sent, and an Invited pill. The footer points to Users & roles to resend or cancel (§25.1).
- **Recent admin changes** table: When, Who, Action, Record, Site (the mockup shows the last seven days). This is a short view of §25.9; a link or the Audit log tab opens the full trail.
- Empty states use the same friendly pattern as §18.2 (for example if there are no unmapped codes, say so clearly).

**Scope:** every number and row follows the same site rules as the rest of Admin. The top-bar warehouse switch filters this dashboard like any other screen.

