import { supabase } from "@/integrations/supabase/client";
import { setDepotLiveMode } from "@/lib/depot-live/mode";
import { adminStore } from "@/lib/depot-admin/store";
import { accountingStore } from "@/lib/depot-accounting/store";
import { warehouseStore } from "@/lib/depot-warehouse/store";
import type { DepotSession } from "@/lib/depot-warehouse/session";
import type { DemoSchool, DepotRole, SiteCode } from "@/lib/depot-demo-data";

const db = () => supabase as any;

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

  try {
    const { data: sites } = await db().from("sites").select("*");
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

    const { data: schools } = await db()
      .from("schools")
      .select("id, name, emis, area, site_id, learners, learner_count, frequency, delivery_days, status");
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

    const { data: products } = await db().from("products").select("*");
    const { data: siteSettings } = await db().from("product_site_settings").select("*, sites(code)");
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

    const { data: barcodes } = await db().from("product_barcodes").select("barcode, product_id");
    if (barcodes?.length) {
      warehouseStore.hydrateBarcodes(barcodes.map((b: any) => [b.barcode as string, b.product_id as string]));
      loaded["barcodes"] = barcodes.length;
    }

    const { data: unmapped } = await db()
      .from("unmapped_barcodes")
      .select("id, code, scanned_at, site_id, grn_id, sites(code)")
      .is("resolved_at", null);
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

    const { data: suppliers } = await db().from("suppliers").select("*");
    const { data: pendingBanks } = await db()
      .from("supplier_bank_detail_pending")
      .select("*")
      .eq("status", "pending");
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

    const { data: periods } = await db().from("accounting_periods").select("*");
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

    const { data: company } = await db().from("company_settings").select("*").limit(1).maybeSingle();
    if (company) {
      accountingStore.hydrateCompany({
        poRequireTwo: Boolean(company.po_require_two),
        fnbAccount: {
          accountName: company.fnb_account_name ?? accountingStore.fnbAccount.accountName,
          accountNumber: company.fnb_account_number ?? accountingStore.fnbAccount.accountNumber,
          branchCode: accountingStore.fnbAccount.branchCode,
        },
      });
      adminStore.hydrateBranding({
        companyName: company.company_name ?? adminStore.branding.companyName,
        vatNumber: company.vat_number ?? adminStore.branding.vatNumber,
        logoPath: company.logo_path,
      });
      loaded["company"] = 1;
    }

    const { data: profiles } = await db()
      .from("profiles")
      .select("id, full_name, email, phone, role, status, site_id, sites(code)");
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

    const { data: batches } = await db()
      .from("stock_batches")
      .select("id, site_id, product_id, batch_code, expiry_date, qty_on_hand, unit_cost, version");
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

    const { data: receiving } = await db()
      .from("receiving_sessions")
      .select("id, site_id, number, supplier_name, status, delivery_note_path, receiving_lines(*)")
      .order("created_at", { ascending: false })
      .limit(100);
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

    const { data: orders } = await db()
      .from("school_orders")
      .select(
        "id, site_id, school_id, number, period_start, period_end, feeding_days, learner_count, status, short_reason, pod_path, schools(name), school_order_lines(*)",
      )
      .order("created_at", { ascending: false })
      .limit(200);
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

    const { data: takes } = await db()
      .from("stock_takes")
      .select("id, site_id, number, take_type, status, stock_take_lines(*)")
      .order("created_at", { ascending: false })
      .limit(50);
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

    const { data: pos } = await db()
      .from("purchase_orders")
      .select("id, site_id, number, supplier_id, status, require_two, approver_1_id, approver_2_id, created_by, purchase_order_lines(*)")
      .order("created_at", { ascending: false })
      .limit(100);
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

    const { data: invoices } = await db()
      .from("supplier_invoices")
      .select("*, supplier_invoice_lines(*)")
      .order("created_at", { ascending: false })
      .limit(100);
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

    const { data: expenses } = await db().from("expenses").select("*").order("created_at", { ascending: false }).limit(200);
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
            };
          })
          .filter(Boolean) as any,
      );
      loaded["expenses"] = expenses.length;
    }

    const { data: doeClaims } = await db().from("doe_claims").select("*").order("created_at", { ascending: false }).limit(200);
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

    const { data: journals } = await db()
      .from("journal_entries")
      .select("*, journal_lines(*)")
      .order("created_at", { ascending: false })
      .limit(100);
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
  } catch (error) {
    console.warn("[depot-live] hydrate failed; keeping demo seed data", error);
    return { ok: false as const, mode: "live" as const, loaded, error };
  }

  return { ok: true as const, mode: "live" as const, loaded };
}
