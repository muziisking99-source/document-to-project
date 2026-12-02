import { describe, expect, it } from "vitest";

import {
  planDeliveryRoute,
  recipientsForSiteAlert,
  renderTemplate,
  suggestReorderLines,
  suggestedPoStatus,
  profitabilityForSchool,
} from "@/lib/depot-ops/rules";
import { opsActorFromSession, opsStore } from "@/lib/depot-ops/store";
import { accountingStore } from "@/lib/depot-accounting/store";
import { warehouseStore } from "@/lib/depot-warehouse/store";

const owner = opsActorFromSession({
  profile: { id: "user-001", full_name: "Muzaffar Mahomed", siteCode: null },
  role: "owner",
});

describe("depot ops phase 5 rules", () => {
  it("plans route stops by area then name", () => {
    const ordered = planDeliveryRoute([
      { schoolId: "2", schoolName: "Beta", area: "B", orderId: null, orderNumber: null },
      { schoolId: "1", schoolName: "Alpha", area: "A", orderId: null, orderNumber: null },
      { schoolId: "3", schoolName: "Charlie", area: "A", orderId: null, orderNumber: null },
    ]);
    expect(ordered.map((s) => s.schoolName)).toEqual(["Alpha", "Charlie", "Beta"]);
  });

  it("suggests reorder lines and keeps suggested POs pending", () => {
    const lines = suggestReorderLines({
      products: [
        { id: "p1", name: "Meal", sku: "M", reorderPoint: 50, onHand: 10, demandQty: 40, unitCost: 42 },
        { id: "p2", name: "Oil", sku: "O", reorderPoint: 10, onHand: 100, demandQty: 0, unitCost: 40 },
      ],
    });
    expect(lines).toHaveLength(1);
    expect(lines[0]?.qtyOrdered).toBe(80);
    expect(suggestedPoStatus()).toBe("pending");

    // Force a shortage so the live store creates a draft
    for (const batch of warehouseStore.batches.filter((b) => b.site === "EL")) {
      batch.qtyOnHand = 0;
    }
    const product = warehouseStore.products[0]!;
    product.reorderBySite.EL = 999;

    const before = accountingStore.purchaseOrders.length;
    const { po } = opsStore.suggestReorderDraft(owner, "EL");
    expect(accountingStore.purchaseOrders.length).toBeGreaterThan(before);
    expect(po.status).toBe("pending");
    expect(po.approver1Id).toBeNull();
  });

  it("scopes WhatsApp/email recipients to the right site", () => {
    const users = [
      { id: "1", site: "EL" as const, role: "clerk_picker", status: "active", email: "el@x", phone: "1" },
      { id: "2", site: "PE" as const, role: "clerk_picker", status: "active", email: "pe@x", phone: "2" },
      { id: "3", site: null, role: "owner", status: "active", email: "o@x", phone: "3" },
    ];
    const elOnly = recipientsForSiteAlert({ users, site: "EL" });
    expect(elOnly.map((u) => u.id).sort()).toEqual(["1", "3"]);
    const body = renderTemplate("Low {{product}} at {{site}}", { product: "Rice", site: "EL" });
    expect(body).toBe("Low Rice at EL");
  });

  it("computes school profitability margin", () => {
    const row = profitabilityForSchool({
      schoolId: "s1",
      schoolName: "Test",
      site: "EL",
      foodCost: 1000,
      deliveryCost: 200,
      departmentIncome: 1500,
    });
    expect(row.margin).toBe(300);
    expect(row.marginPct).toBeCloseTo(0.2);
  });

  it("plans a printable route sheet for a site", () => {
    const plan = opsStore.planRoute(owner, "EL", "2026-03-10");
    expect(plan.stops.length).toBeGreaterThan(0);
    expect(plan.sheetHtml).toContain("Delivery route");
    expect(plan.sheetHtml).toContain("Driver sign");
  });

  it("does not send PE-only alerts to EL clerks", () => {
    const msgs = opsStore.sendAlert({
      alertType: "low_stock",
      site: "PE",
      channel: "email",
      vars: { product: "Beans" },
    });
    expect(msgs.every((m) => m.site === "PE")).toBe(true);
    expect(msgs.some((m) => m.to.includes("andile"))).toBe(false);
  });
});
