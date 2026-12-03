import { supabase } from "@/integrations/supabase/client";
import { setDepotLiveMode } from "@/lib/depot-live/mode";
import { syncStatusStore } from "@/lib/depot-live/sync-status";
import { adminStore } from "@/lib/depot-admin/store";
import { accountingStore } from "@/lib/depot-accounting/store";
import { warehouseStore } from "@/lib/depot-warehouse/store";
import type { DepotSession } from "@/lib/depot-warehouse/session";
import type { DemoSchool, DepotRole, SiteCode } from "@/lib/depot-demo-data";

const db = () => supabase as any;

async function fetchTable(label: string, query: PromiseLike<{ data: any; error: any }>) {
  const { data, error } = await query;
  if (error) {
    console.warn(`[depot-live] hydrate ${label} failed`, error);
    throw Object.assign(new Error(`${label}: ${error.message ?? "query failed"}`), { cause: error });
  }
  return data;
}

function asSiteCode(code: string | null | undefined): SiteCode | null {
  return code === "EL" || code === "PE" ? code : null;
}

type HydrateResult =
  | { ok: true; mode: "demo" | "live"; loaded: Record<string, number> }
  | { ok: false; mode: "live"; loaded: Record<string, number>; error: unknown };

let hydrateCacheKey: string | null = null;
let hydrateCachePromise: Promise<HydrateResult> | null = null;

/** Clear cache after sign-out or forced refresh. */
export function clearDepotHydrateCache() {
  hydrateCacheKey = null;
  hydrateCachePromise = null;
}

/**
 * When the user is on a live Supabase session, pull master data into the demo stores
 * so UI keeps working while writes also go through persist helpers.
 * Cached per user so `_app` beforeLoad does not re-block every navigation.
 */
export async function hydrateDepotFromLive(session: DepotSession): Promise<HydrateResult> {
  setDepotLiveMode(session.mode);
  if (session.mode !== "live") return { ok: true as const, mode: "demo" as const, loaded: {} };

  const key = session.profile.id;
  if (hydrateCachePromise && hydrateCacheKey === key) {
    return hydrateCachePromise;
  }
  hydrateCacheKey = key;
  hydrateCachePromise = runHydrate(session);
  return hydrateCachePromise;
}

async function runHydrate(session: DepotSession): Promise<HydrateResult> {
  const loaded: Record<string, number> = {};
  syncStatusStore.clearHydrateError();

  try {
    const sites = await fetchTable("sites", db().from("sites").select("*"));
    if (sites?.length) {
      adminStore.hydrateSites(
        sites.map((s: any) => ({
          code: s.code as SiteCode,
          name: s.name,
          address: s.address ?? "",
          contact: s.contact ?? "",
          active: s.active !== false,
          defaultFeedingDays: s.default_feeding_days ?? 5,
          pickingCutoffTime: s.picking_cutoff_time ?? "14:00",
          staleClaimTimeoutMinutes: s.stale_claim_timeout_minutes ?? 15,
          letterheadAddress: s.letterhead_address ?? "",
        })),
      );
      loaded["sites"] = sites.length;
    }

    const siteById = new Map<string, SiteCode>();
    for (const s of sites ?? []) {
      const code = asSiteCode(s.code);
      if (code) siteById.set(s.id, code);
    }

    const [
      schools,
      products,
      siteSettings,
      barcodes,
      unmapped,
      suppliers,
      pendingBanks,
      periods,
      company,
      profiles,
      batches,
      receiving,
      orders,
      takes,
      pos,
      invoices,
      expenses,
      doeClaims,
      journals,
      paymentRuns,
      bankLines,
      movements,
      claims,
    ] = await Promise.all([
      fetchTable(
        "schools",
        db()
          .from("schools")
          .select("id, name, emis, area, site_id, learners, learner_count, frequency, delivery_days, status"),
      ),
      fetchTable("products", db().from("products").select("*")),
      fetchTable("product_site_settings", db().from("product_site_settings").select("*, sites(code)")),
      fetchTable("product_barcodes", db().from("product_barcodes").select("barcode, product_id")),
      fetchTable(
        "unmapped_barcodes",
        db().from("unmapped_barcodes").select("id, code, scanned_at, site_id, grn_id, sites(code)").is("resolved_at", null),
      ),
      fetchTable("suppliers", db().from("suppliers").select("*")),
      fetchTable(
        "supplier_bank_detail_pending",
        db().from("supplier_bank_detail_pending").select("*").eq("status", "pending"),
      ),
      fetchTable("accounting_periods", db().from("accounting_periods").select("*")),
      fetchTable("company_settings", db().from("company_settings").select("*").limit(1).maybeSingle()),
      fetchTable(
        "profiles",
        db().from("profiles").select("id, full_name, email, phone, role, status, site_id, sites(code)"),
      ),
      fetchTable(
        "stock_batches",
        db()
          .from("stock_batches")
          .select("id, site_id, product_id, batch_code, expiry_date, qty_on_hand, unit_cost, version"),
      ),
      fetchTable(
        "receiving_sessions",
        db()
          .from("receiving_sessions")
          .select("id, site_id, number, supplier_name, status, delivery_note_path, receiving_lines(*)")
          .order("created_at", { ascending: false })
          .limit(100),
      ),
      fetchTable(
        "school_orders",
        db()
          .from("school_orders")
          .select(
            "id, site_id, school_id, number, period_start, period_end, feeding_days, learner_count, status, short_reason, pod_path, schools(name), school_order_lines(*)",
          )
          .order("created_at", { ascending: false })
          .limit(200),
      ),
      fetchTable(
        "stock_takes",
        db()
          .from("stock_takes")
          .select("id, site_id, number, take_type, status, created_by, stock_take_lines(*)")
          .order("created_at", { ascending: false })
          .limit(50),
      ),
      fetchTable(
        "purchase_orders",
        db()
          .from("purchase_orders")
          .select(
            "id, site_id, number, supplier_id, status, require_two, approver_1_id, approver_2_id, created_by, purchase_order_lines(*)",
          )
          .order("created_at", { ascending: false })
          .limit(100),
      ),
      fetchTable(
        "supplier_invoices",
        db()
          .from("supplier_invoices")
          .select("*, supplier_invoice_lines(*)")
          .order("created_at", { ascending: false })
          .limit(100),
      ),
      fetchTable(
        "expenses",
        db().from("expenses").select("*").order("created_at", { ascending: false }).limit(200),
      ),
      fetchTable(
        "doe_claims",
        db().from("doe_claims").select("*").order("created_at", { ascending: false }).limit(200),
      ),
      fetchTable(
        "journal_entries",
        db()
          .from("journal_entries")
          .select("*, journal_lines(*)")
          .order("created_at", { ascending: false })
          .limit(100),
      ),
      fetchTable(
        "payment_runs",
        db()
          .from("payment_runs")
          .select("*, payment_run_lines(*)")
          .order("updated_at", { ascending: false })
          .limit(100),
      ),
      fetchTable(
        "bank_statement_lines",
        db()
          .from("bank_statement_lines")
          .select("id, txn_date, description, amount, reference, status, matched_payment_run_id")
          .order("txn_date", { ascending: false })
          .limit(500),
      ),
      fetchTable(
        "stock_movements",
        db()
          .from("stock_movements")
          .select("id, site_id, type, reference, created_at, actor_id, stock_movement_lines(*)")
          .order("created_at", { ascending: false })
          .limit(200),
      ),
      fetchTable(
        "work_claims",
        db()
          .from("work_claims")
          .select(
            "id, claimable_type, claimable_id, site_id, claimed_by, session_id, claimed_at, last_activity_at, status, profiles:claimed_by(full_name)",
          )
          .eq("status", "active")
          .limit(200),
      ),
    ]);

    // company may be a single object from maybeSingle
    const companyRow = company && !Array.isArray(company) ? company : null;

    if (schools?.length) {
      const mapped: DemoSchool[] = schools
        .map((s: any) => {
          const site = siteById.get(s.site_id);
          if (!site) return null;
          return {
            id: s.id,
            name: s.name,
            emis: String(s.emis),
            area: s.area ?? "",
            site,
            learners: Number(s.learners ?? s.learner_count) || 0,
            frequency: s.frequency,
            days: Array.isArray(s.delivery_days) ? s.delivery_days : ["Mon"],
            status: s.status === "disabled" ? "disabled" : "active",
            history: [],
          } satisfies DemoSchool;
        })
        .filter(Boolean);
      warehouseStore.hydrateSchools(mapped as DemoSchool[]);
      loaded["schools"] = mapped.length;
    }
    if (products?.length) {
      warehouseStore.hydrateProducts(
        products.map((p: any) => {
          const reorderBySite: Record<SiteCode, number> = { EL: 20, PE: 20 };
          const disabledAtSite: Record<SiteCode, boolean> = { EL: false, PE: false };
          for (const ss of siteSettings ?? []) {
            if (ss.product_id !== p.id) continue;
            const code = asSiteCode(ss.sites?.code);
            if (!code) continue;
            reorderBySite[code] = Number(ss.reorder_point) || 0;
            disabledAtSite[code] = Boolean(ss.disabled_at_site);
          }
          return {
            id: p.id,
            sku: p.code,
            name: p.name,
            category: p.category ?? "Staples",
            unit: p.unit,
            packSize: Number(p.pack_size) || 1,
            rationPerLearnerPerDay: Number(p.ration_per_learner_per_day) || 0,
            vatStatus: (p.vat_status as "standard" | "zero" | "exempt") ?? "standard",
            trackExpiry: p.track_expiry !== false,
            reorderBySite,
            disabledAtSite,
          };
        }),
      );
      loaded["products"] = products.length;
    }
    if (barcodes?.length) {
      warehouseStore.hydrateBarcodes(barcodes.map((b: any) => [b.barcode as string, b.product_id as string]));
      loaded["barcodes"] = barcodes.length;
    }
    if (unmapped) {
      warehouseStore.hydrateUnmapped(
        unmapped.map((u: any) => ({
          id: u.id,
          code: u.code,
          site: (asSiteCode(u.sites?.code) ?? "EL") as SiteCode,
          scannedAt: u.scanned_at,
          receipt: u.grn_id ?? "GRN",
        })),
      );
      loaded["unmapped"] = unmapped.length;
    }
    if (suppliers?.length) {
      accountingStore.hydrateSuppliers(
        suppliers.map((s: any) => {
          const pending = (pendingBanks ?? []).find((p: any) => p.supplier_id === s.id) ?? null;
          return {
            id: s.id,
            name: s.name,
            vatNumber: s.vat_number ?? "",
            bankName: s.bank_name ?? "",
            branchCode: s.branch_code ?? "",
            accountNumber: s.account_number ?? "",
            accountName: s.account_name ?? "",
            status: s.status === "disabled" ? "disabled" : "active",
            pendingBank: pending
              ? {
                  newBankName: pending.new_bank_name,
                  newBranchCode: pending.new_branch_code,
                  newAccountNumber: pending.new_account_number,
                  newAccountName: pending.new_account_name,
                  proposedBy: pending.proposed_by,
                  ownerApprovedBy: pending.owner_approved_by,
                  financeApprovedBy: pending.finance_approved_by,
                  status: "pending" as const,
                }
              : null,
          };
        }),
      );
      loaded["suppliers"] = suppliers.length;
    }
    if (periods?.length) {
      accountingStore.hydratePeriods(
        periods.map((p: any) => ({
          year: p.year,
          month: p.month,
          locked: Boolean(p.locked),
          lockReason: p.lock_reason,
        })),
      );
      loaded["periods"] = periods.length;
    }
    if (companyRow) {
      accountingStore.hydrateCompany({
        poRequireTwo: Boolean(companyRow.po_require_two),
        fnbAccount: {
          accountName: companyRow.fnb_account_name ?? accountingStore.fnbAccount.accountName,
          accountNumber: companyRow.fnb_account_number ?? accountingStore.fnbAccount.accountNumber,
          branchCode: accountingStore.fnbAccount.branchCode,
        },
      });
      adminStore.hydrateBranding({
        companyName: companyRow.company_name ?? adminStore.branding.companyName,
        vatNumber: companyRow.vat_number ?? adminStore.branding.vatNumber,
        logoPath: companyRow.logo_path,
      });
      loaded["company"] = 1;
    }
    if (profiles?.length) {
      adminStore.hydrateUsers(
        profiles.map((p: any) => ({
          id: p.id,
          name: p.full_name,
          role: p.role as DepotRole,
          site: asSiteCode(p.sites?.code),
          email: p.email ?? "",
          phone: p.phone ?? "",
          status: p.status,
          lastLogin: "—",
          device: "—",
          twoFactorReserved: false,
        })),
      );
      loaded["profiles"] = profiles.length;
    }
    if (batches?.length) {
      warehouseStore.hydrateBatches(
        batches
          .map((b: any) => {
            const site = siteById.get(b.site_id);
            if (!site) return null;
            return {
              id: b.id,
              site,
              productId: b.product_id,
              batchCode: b.batch_code ?? "",
              expiryDate: b.expiry_date,
              qtyOnHand: Number(b.qty_on_hand) || 0,
              unitCost: Number(b.unit_cost) || 0,
              version: Number(b.version) || 1,
            };
          })
          .filter(Boolean) as any,
      );
      loaded["batches"] = batches.length;
    }
    if (receiving?.length) {
      warehouseStore.hydrateReceiving(
        receiving
          .map((r: any) => {
            const site = siteById.get(r.site_id);
            if (!site) return null;
            return {
              id: r.id,
              site,
              number: r.number,
              supplierName: r.supplier_name ?? "",
              status: r.status,
              deliveryNotePath: r.delivery_note_path,
              lines: (r.receiving_lines ?? []).map((l: any) => ({
                id: l.id,
                productId: l.product_id,
                barcode: l.barcode,
                batchCode: l.batch_code ?? "",
                expiryDate: l.expiry_date ?? "",
                qty: Number(l.qty) || 0,
                scanIds: [],
              })),
            };
          })
          .filter(Boolean) as any,
      );
      loaded["receiving"] = receiving.length;
    }
    if (orders?.length) {
      warehouseStore.hydrateOrders(
        orders
          .map((o: any) => {
            const site = siteById.get(o.site_id);
            if (!site) return null;
            return {
              id: o.id,
              site,
              schoolId: o.school_id,
              schoolName: o.schools?.name ?? "School",
              number: o.number,
              periodStart: o.period_start,
              periodEnd: o.period_end,
              feedingDays: Number(o.feeding_days) || 0,
              learnerCount: Number(o.learner_count) || 0,
              status: o.status,
              shortReason: o.short_reason,
              shortRequestedBy: null,
              deliveryNoteHtml: null,
              podPath: o.pod_path,
              audit: [],
              lines: (o.school_order_lines ?? []).map((l: any) => ({
                id: l.id,
                productId: l.product_id,
                qtyOrdered: Number(l.qty_ordered) || 0,
                qtyPicked: Number(l.qty_picked) || 0,
                suggestedBatchId: l.suggested_batch_id,
                qtyChangeReason: l.qty_change_reason,
              })),
            };
          })
          .filter(Boolean) as any,
      );
      loaded["orders"] = orders.length;
    }
    if (takes?.length) {
      warehouseStore.hydrateStockTakes(
        takes
          .map((t: any) => {
            const site = siteById.get(t.site_id);
            if (!site) return null;
            return {
              id: t.id,
              site,
              number: t.number,
              takeType: t.take_type,
              status: t.status,
              countedBy: t.created_by ?? null,
              lines: (t.stock_take_lines ?? []).map((l: any) => ({
                id: l.id,
                productId: l.product_id,
                batchId: l.batch_id,
                systemQty: Number(l.system_qty) || 0,
                countedQty: l.counted_qty === null ? null : Number(l.counted_qty),
              })),
            };
          })
          .filter(Boolean) as any,
      );
      loaded["stockTakes"] = takes.length;
    }
    if (pos?.length) {
      accountingStore.hydratePurchaseOrders(
        pos
          .map((p: any) => {
            const site = siteById.get(p.site_id);
            if (!site) return null;
            return {
              id: p.id,
              site,
              number: p.number,
              supplierId: p.supplier_id,
              status: p.status,
              requireTwo: Boolean(p.require_two),
              approver1Id: p.approver_1_id,
              approver2Id: p.approver_2_id,
              createdBy: p.created_by ?? "",
              lines: (p.purchase_order_lines ?? []).map((l: any) => ({
                id: l.id,
                description: l.description,
                qtyOrdered: Number(l.qty_ordered) || 0,
                unitCost: Number(l.unit_cost) || 0,
                vatRate: Number(l.vat_rate) || 0.15,
              })),
            };
          })
          .filter(Boolean) as any,
      );
      loaded["purchaseOrders"] = pos.length;
    }
    if (invoices?.length) {
      accountingStore.hydrateInvoices(
        invoices
          .map((i: any) => {
            const site = siteById.get(i.site_id);
            if (!site) return null;
            return {
              id: i.id,
              site,
              supplierId: i.supplier_id,
              poId: i.po_id,
              grnId: i.grn_id,
              number: i.number,
              invoiceDate: i.invoice_date,
              subtotal: Number(i.subtotal) || 0,
              vatAmount: Number(i.vat_amount) || 0,
              total: Number(i.total) || 0,
              matchStatus: i.match_status,
              exceptionReason: i.exception_reason,
              exceptionApprovedBy: i.exception_approved_by,
              attachmentPath: i.attachment_path,
              status: i.status,
              periodYear: i.period_year ?? 2026,
              periodMonth: i.period_month ?? 1,
              lines: (i.supplier_invoice_lines ?? []).map((l: any) => ({
                id: l.id,
                description: l.description,
                qty: Number(l.qty) || 0,
                unitCost: Number(l.unit_cost) || 0,
                vatRate: Number(l.vat_rate) || 0.15,
                poQty: Number(l.po_qty) || 0,
                grnQty: Number(l.grn_qty) || 0,
              })),
            };
          })
          .filter(Boolean) as any,
      );
      loaded["invoices"] = invoices.length;
    }
    if (expenses?.length) {
      accountingStore.hydrateExpenses(
        expenses
          .map((e: any) => {
            const site = siteById.get(e.site_id);
            if (!site) return null;
            return {
              id: e.id,
              site,
              number: e.number,
              expenseDate: e.expense_date,
              category: e.category,
              accountCode: e.account_code,
              description: e.description,
              supplierName: e.supplier_name,
              subtotal: Number(e.subtotal) || 0,
              vatAmount: Number(e.vat_amount) || 0,
              total: Number(e.total) || 0,
              vatRate: Number(e.vat_rate) || 0.15,
              attachmentPath: e.attachment_path,
              status: e.status,
              periodYear: e.period_year ?? 2026,
              periodMonth: e.period_month ?? 1,
              createdBy: e.created_by ?? null,
            };
          })
          .filter(Boolean) as any,
      );
      loaded["expenses"] = expenses.length;
    }
    if (doeClaims?.length) {
      const schoolNameById = new Map(warehouseStore.schools.map((s) => [s.id, s.name]));
      accountingStore.hydrateDoeClaims(
        doeClaims
          .map((c: any) => {
            const site = siteById.get(c.site_id);
            if (!site) return null;
            return {
              id: c.id,
              site,
              schoolId: c.school_id,
              schoolOrderId: c.school_order_id,
              schoolName: schoolNameById.get(c.school_id) ?? "Department",
              number: c.number,
              claimDate: c.claim_date,
              dueDate: c.due_date,
              description: c.description,
              learnerCount: c.learner_count,
              feedingDays: c.feeding_days,
              ratePerLearnerDay: Number(c.rate_per_learner_day) || 4.5,
              subtotal: Number(c.subtotal) || 0,
              vatAmount: Number(c.vat_amount) || 0,
              total: Number(c.total) || 0,
              amountReceived: Number(c.amount_received) || 0,
              status: c.status,
              attachmentPath: c.attachment_path,
            };
          })
          .filter(Boolean) as any,
      );
      loaded["doeClaims"] = doeClaims.length;
    }
    if (journals?.length) {
      accountingStore.hydrateJournals(
        journals.map((j: any) => ({
          id: j.id,
          site: j.site_id ? siteById.get(j.site_id) ?? null : null,
          number: j.number,
          entryDate: j.entry_date,
          memo: j.memo,
          status: j.status,
          lines: (j.journal_lines ?? []).map((l: any) => ({
            accountCode: l.account_code,
            description: l.description ?? "",
            debit: Number(l.debit) || 0,
            credit: Number(l.credit) || 0,
          })),
        })),
      );
      loaded["journals"] = journals.length;
    }
    if (paymentRuns?.length) {
      accountingStore.hydratePaymentRuns(
        paymentRuns.map((r: any) => ({
          id: r.id,
          number: r.number,
          status: r.status,
          ownerApproverId: r.owner_approver_id,
          financeApproverId: r.finance_approver_id,
          invoiceIds: (r.payment_run_lines ?? []).map((l: any) => l.invoice_id as string),
          attachmentPath: r.attachment_path,
          fnbExport: r.fnb_export_path,
          remittanceBlockedReason: r.remittance_blocked_reason,
        })),
      );
      loaded["paymentRuns"] = paymentRuns.length;
    }
    if (bankLines?.length) {
      accountingStore.hydrateBankLines(
        bankLines.map((l: any) => ({
          id: l.id,
          txnDate: l.txn_date,
          description: l.description ?? "",
          amount: Number(l.amount) || 0,
          reference: l.reference ?? "",
          status: l.status,
          suggestedPaymentRunId: l.matched_payment_run_id,
        })),
      );
      loaded["bankLines"] = bankLines.length;
    }
    if (movements?.length) {
      const profileName = new Map(adminStore.users.map((u) => [u.id, u.name]));
      warehouseStore.hydrateMovements(
        movements
          .map((m: any) => {
            const site = siteById.get(m.site_id);
            if (!site) return null;
            return {
              id: m.id,
              site,
              type: m.type,
              reference: m.reference ?? "",
              at: m.created_at,
              who: profileName.get(m.actor_id) ?? "Staff",
              lines: (m.stock_movement_lines ?? []).map((l: any) => ({
                productId: l.product_id,
                qty: Number(l.qty) || 0,
                batchId: l.batch_id,
              })),
            };
          })
          .filter(Boolean) as any,
      );
      loaded["movements"] = movements.length;
    }
    if (claims?.length) {
      warehouseStore.hydrateClaims(
        claims
          .map((c: any) => {
            const site = siteById.get(c.site_id);
            if (!site) return null;
            return {
              claimableType: c.claimable_type,
              claimableId: c.claimable_id,
              site,
              claimedBy: c.claimed_by,
              claimedByName: c.profiles?.full_name ?? "Staff",
              sessionId: c.session_id,
              claimedAt: c.claimed_at,
              lastActivityAt: c.last_activity_at,
              status: c.status,
            };
          })
          .filter(Boolean) as any,
      );
      loaded["claims"] = claims.length;
    }
  } catch (error) {
    console.warn("[depot-live] hydrate failed; keeping demo seed data", error);
    syncStatusStore.reportHydrateFailure(error);
    return { ok: false as const, mode: "live" as const, loaded, error };
  }

  return { ok: true as const, mode: "live" as const, loaded };
}
