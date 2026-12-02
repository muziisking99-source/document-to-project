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

/**
 * When the user is on a live Supabase session, pull master data into the demo stores
 * so UI keeps working while writes also go through persist helpers.
 */
export async function hydrateDepotFromLive(session: DepotSession) {
  setDepotLiveMode(session.mode);
  if (session.mode !== "live") return { ok: true as const, mode: "demo" as const, loaded: {} };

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
      .select("id, name, emis, area, site_id, learners, frequency, delivery_days, status");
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
            learners: Number(s.learners) || 0,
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
  } catch (error) {
    console.warn("[depot-live] hydrate failed; keeping demo seed data", error);
    return { ok: false as const, mode: "live" as const, loaded, error };
  }

  return { ok: true as const, mode: "live" as const, loaded };
}
