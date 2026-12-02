import { describe, expect, it } from "vitest";

import { canAccessDepotPath, allowedInviteRoles } from "@/lib/depot-access";
import {
  assertInviteAllowed,
  auditIsImmutable,
  canEditBranding,
  canEditSharedProductCatalogue,
  canLockPeriod,
  exportAuditCsv,
} from "@/lib/depot-admin/rules";
import { adminActorFromSession, adminStore } from "@/lib/depot-admin/store";
import { accountingActorFromSession, accountingStore } from "@/lib/depot-accounting/store";
import { actorFromSession, warehouseStore } from "@/lib/depot-warehouse/store";
import { DEMO_PRODUCTS } from "@/lib/depot-demo-data";

const owner = adminActorFromSession({
  profile: { id: "user-001", full_name: "Muzaffar Mahomed", siteCode: null },
  role: "owner",
});
const finance = adminActorFromSession({
  profile: { id: "user-007", full_name: "Priya Naidoo", siteCode: null },
  role: "finance",
});
const elSiteAdmin = adminActorFromSession({
  profile: { id: "user-002", full_name: "Lindiwe Khumalo", siteCode: "EL" },
  role: "site_admin",
});
const whOwner = actorFromSession({
  profile: { id: "user-001", full_name: "Muzaffar Mahomed", siteCode: null },
  role: "owner",
  sessionId: "sess-owner",
});
const whSiteAdmin = actorFromSession({
  profile: { id: "user-002", full_name: "Lindiwe Khumalo", siteCode: "EL" },
  role: "site_admin",
  sessionId: "sess-sa",
});
const accOwner = accountingActorFromSession({
  profile: { id: "user-001", full_name: "Muzaffar Mahomed", siteCode: null },
  role: "owner",
});
const accFinance = accountingActorFromSession({
  profile: { id: "user-007", full_name: "Priya Naidoo", siteCode: null },
  role: "finance",
});

describe("depot admin access & invites", () => {
  it("blocks Finance from Admin paths", () => {
    expect(canAccessDepotPath("finance", "/admin")).toBe(false);
    expect(canAccessDepotPath("finance", "/admin/users")).toBe(false);
    expect(canAccessDepotPath("owner", "/admin")).toBe(true);
    expect(canAccessDepotPath("site_admin", "/admin/schools")).toBe(true);
  });

  it("limits Site Admin invites to supervisor and clerk_picker on own site", () => {
    expect(allowedInviteRoles("site_admin")).toEqual(["supervisor", "clerk_picker"]);
    expect(() =>
      assertInviteAllowed({
        actorRole: "site_admin",
        actorSite: "EL",
        inviteRole: "finance",
        inviteSite: null,
      }),
    ).toThrow(/cannot invite/i);
    expect(() =>
      assertInviteAllowed({
        actorRole: "site_admin",
        actorSite: "EL",
        inviteRole: "clerk_picker",
        inviteSite: "PE",
      }),
    ).toThrow(/own warehouse/i);
    expect(() =>
      assertInviteAllowed({
        actorRole: "site_admin",
        actorSite: "EL",
        inviteRole: "clerk_picker",
        inviteSite: "EL",
      }),
    ).not.toThrow();
  });

  it("rejects Finance calling Admin store", () => {
    expect(() =>
      adminStore.inviteUser(finance, {
        name: "X",
        email: "x@example.com",
        phone: "",
        role: "clerk_picker",
        site: "EL",
      }),
    ).toThrow(/cannot open Admin/i);
  });
});

describe("depot admin branding lock audit products", () => {
  it("restricts branding and period lock to Owner", () => {
    expect(canEditBranding("owner")).toBe(true);
    expect(canEditBranding("site_admin")).toBe(false);
    expect(canLockPeriod("finance")).toBe(false);
    expect(() => adminStore.updateBranding(elSiteAdmin, { companyName: "Hack" })).toThrow(/Owner/);
    expect(() => accountingStore.lockPeriod(accFinance, 2026, 2, "nope")).toThrow(/Owner/);
  });

  it("keeps audit immutable", () => {
    expect(auditIsImmutable()).toBe(true);
    expect(adminStore.auditMutable).toBe(false);
    expect(() => adminStore.deleteAuditEntry("x")).toThrow(/immutable/);
    expect(() => adminStore.updateAuditEntry("x", { action: "tamper" })).toThrow(/immutable/);
    const csv = exportAuditCsv([{ when: "t", who: "a", action: "b", record: "c", site: "EL" }]);
    expect(csv).toContain("When,Who,Action,Record,Site");
  });

  it("seeds 29 tender products and Owner-only shared ration edits", () => {
    expect(DEMO_PRODUCTS).toHaveLength(29);
    expect(warehouseStore.products.length).toBeGreaterThanOrEqual(29);
    expect(canEditSharedProductCatalogue("owner")).toBe(true);
    expect(canEditSharedProductCatalogue("site_admin")).toBe(false);
    const product = warehouseStore.products[0]!;
    expect(() =>
      warehouseStore.updateSharedProduct(whSiteAdmin, product.id, { rationPerLearnerPerDay: 0.99 }),
    ).toThrow(/Owner/);
    warehouseStore.setProductReorder(whSiteAdmin, product.id, "EL", 77);
    expect(product.reorderBySite.EL).toBe(77);
    warehouseStore.updateSharedProduct(whOwner, product.id, { rationPerLearnerPerDay: 0.051 });
    expect(product.rationPerLearnerPerDay).toBe(0.051);
  });

  it("keeps remittance on previous bank details while pending", () => {
    accountingStore.proposeBankChange(accOwner, "sup-2", {
      bankName: "FNB",
      branchCode: "210554",
      accountNumber: "62999888777",
      accountName: "PE Fresh NEW",
    });
    const supplier = accountingStore.suppliers.find((s) => s.id === "sup-2")!;
    expect(supplier.accountNumber).toBe("62800987654");
    expect(supplier.pendingBank?.status).toBe("pending");

    const po = accountingStore.createPurchaseOrder(accOwner, {
      site: "PE",
      supplierId: "sup-2",
      lines: [{ description: "Rice", qtyOrdered: 40, unitCost: 42 }],
    });
    accountingStore.approvePurchaseOrder(accOwner, po.id);
    const inv = accountingStore.createInvoice(accFinance, {
      site: "PE",
      supplierId: "sup-2",
      poId: po.id,
      grnId: "grn-demo-1",
      number: `INV-P3-${Date.now()}`,
      invoiceDate: "2026-02-20",
      lines: [{ description: "Rice", qty: 40, unitCost: 42 }],
    });
    inv.matchStatus = "matched";
    const run = accountingStore.createPaymentRun(accFinance, [inv.id]);
    expect(() => accountingStore.approvePaymentRun(accOwner, run.id)).toThrow(/Pending bank details/);
  });
});
