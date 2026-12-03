import { describe, expect, it } from "vitest";

import {
  applyDispatchToBatches,
  assertSiteIsolation,
  buildBackOrderLines,
  calculateOrderQty,
  canApproveShortPick,
  canClaimWork,
  canManageSchools,
  countFeedingDays,
  deliveryDaysToWeekdays,
  expiryWarning,
  isBatchExpired,
  isClaimStale,
  isDuplicateScan,
  roundUpToPackSize,
  suggestFifoBatch,
} from "@/lib/depot-warehouse/rules";
import { actorFromSession, warehouseStore } from "@/lib/depot-warehouse/store";

describe("depot warehouse rules", () => {
  it("rounds up to pack size", () => {
    expect(roundUpToPackSize(23, 10)).toBe(30);
    expect(calculateOrderQty({ learners: 100, rationPerLearnerPerDay: 0.05, feedingDays: 2, packSize: 12.5 })).toBe(12.5);
  });

  it("excludes holidays from feeding days", () => {
    const days = countFeedingDays({
      periodStart: "2026-12-14",
      periodEnd: "2026-12-18",
      deliveryWeekdays: [1, 2, 3, 4, 5],
      holidays: ["2026-12-16"],
    });
    expect(days).toBe(4);
    expect(deliveryDaysToWeekdays(["Mon", "Wed"])).toEqual([1, 3]);
  });

  it("suggests FIFO earliest expiry first", () => {
    const result = suggestFifoBatch(
      [
        { id: "b2", qtyOnHand: 5, expiryDate: "2026-09-01" },
        { id: "b1", qtyOnHand: 5, expiryDate: "2026-06-01" },
      ],
      7,
      { today: "2026-03-01" },
    );
    expect(result.picks).toEqual([
      { batchId: "b1", qty: 5 },
      { batchId: "b2", qty: 2 },
    ]);
    expect(result.shortfall).toBe(0);
  });

  it("skips expired batches from FIFO by default", () => {
    expect(isBatchExpired("2020-01-01", "2026-03-01")).toBe(true);
    expect(isBatchExpired(null, "2026-03-01")).toBe(false);
    const result = suggestFifoBatch(
      [
        { id: "expired", qtyOnHand: 20, expiryDate: "2025-01-01" },
        { id: "good", qtyOnHand: 5, expiryDate: "2026-09-01" },
      ],
      5,
      { today: "2026-03-01" },
    );
    expect(result.picks).toEqual([{ batchId: "good", qty: 5 }]);
    expect(result.shortfall).toBe(0);
  });

  it("reports shortfall when only expired stock remains", () => {
    const result = suggestFifoBatch(
      [{ id: "expired", qtyOnHand: 20, expiryDate: "2025-01-01" }],
      5,
      { today: "2026-03-01" },
    );
    expect(result.picks).toEqual([]);
    expect(result.shortfall).toBe(5);
    const withExpired = suggestFifoBatch(
      [{ id: "expired", qtyOnHand: 20, expiryDate: "2025-01-01" }],
      5,
      { today: "2026-03-01", includeExpired: true },
    );
    expect(withExpired.picks).toEqual([{ batchId: "expired", qty: 5 }]);
  });

  it("ignores duplicate scans within 1s and same scan id", () => {
    expect(
      isDuplicateScan({
        lastScanId: "s1",
        lastBarcode: "X",
        lastAt: 1000,
        scanId: "s1",
        barcode: "X",
        now: 1500,
      }),
    ).toBe(true);
    expect(
      isDuplicateScan({
        lastScanId: "s1",
        lastBarcode: "X",
        lastAt: 1000,
        scanId: "s2",
        barcode: "X",
        now: 1500,
      }),
    ).toBe(true);
    expect(
      isDuplicateScan({
        lastScanId: "s1",
        lastBarcode: "X",
        lastAt: 1000,
        scanId: "s2",
        barcode: "X",
        now: 2500,
      }),
    ).toBe(false);
  });

  it("blocks second user from claiming active pick", () => {
    const blocked = canClaimWork({
      existingClaim: { claimedBy: "a", status: "active", sessionId: "s1" },
      actorId: "b",
      actorSessionId: "s2",
      actorCanTakeOver: false,
    });
    expect(blocked.ok).toBe(false);
  });

  it("enforces site isolation for clerks", () => {
    expect(assertSiteIsolation("EL", "PE", false)).toBe(false);
    expect(assertSiteIsolation("EL", "EL", false)).toBe(true);
    expect(assertSiteIsolation(null, "EL", true)).toBe(true);
  });

  it("builds back-order lines from short picks", () => {
    expect(
      buildBackOrderLines([
        { productId: "p1", qtyOrdered: 10, qtyPicked: 7 },
        { productId: "p2", qtyOrdered: 5, qtyPicked: 5 },
      ]),
    ).toEqual([{ productId: "p1", qty: 3 }]);
  });

  it("reduces batch qty on dispatch and refuses negatives", () => {
    const next = applyDispatchToBatches(
      [
        { id: "b1", qtyOnHand: 10, version: 1 },
        { id: "b2", qtyOnHand: 3, version: 1 },
      ],
      [{ batchId: "b1", qty: 4 }],
    );
    expect(next.find((b) => b.id === "b1")?.qtyOnHand).toBe(6);
    expect(() =>
      applyDispatchToBatches([{ id: "b1", qtyOnHand: 2, version: 1 }], [{ batchId: "b1", qty: 5 }]),
    ).toThrow(/Only 2 left/);
  });

  it("requires supervisor for short pick approval", () => {
    expect(canApproveShortPick("clerk_picker")).toBe(false);
    expect(canApproveShortPick("supervisor")).toBe(true);
  });

  it("flags expired and near-expiry dates", () => {
    expect(expiryWarning("2020-01-01", "2026-03-01").level).toBe("expired");
    expect(expiryWarning("2026-03-15", "2026-03-01", 30).level).toBe("near");
    expect(expiryWarning("2026-12-01", "2026-03-01", 30).level).toBe("ok");
  });

  it("detects stale claims after timeout", () => {
    expect(isClaimStale(new Date(Date.now() - 16 * 60_000).toISOString(), 15)).toBe(true);
    expect(isClaimStale(new Date().toISOString(), 15)).toBe(false);
  });

  it("limits school management to owner/site admin", () => {
    expect(canManageSchools("clerk_picker")).toBe(false);
    expect(canManageSchools("site_admin")).toBe(true);
  });
});

describe("depot warehouse store integration", () => {
  const elClerk = actorFromSession({
    profile: { id: "user-005", full_name: "Andile Nkosi", siteCode: "EL" },
    role: "clerk_picker",
    sessionId: "sess-el-1",
  });
  const elClerk2 = actorFromSession({
    profile: { id: "user-005b", full_name: "Second EL Clerk", siteCode: "EL" },
    role: "clerk_picker",
    sessionId: "sess-el-2",
  });
  const elSupervisor = actorFromSession({
    profile: { id: "user-004", full_name: "Nomsa Dlamini", siteCode: "EL" },
    role: "supervisor",
    sessionId: "sess-sup-1",
  });
  const elSiteAdmin = actorFromSession({
    profile: { id: "user-002", full_name: "Lindiwe Khumalo", siteCode: "EL" },
    role: "site_admin",
    sessionId: "sess-admin-1",
  });

  it("blocks EL clerk from PE receiving", () => {
    expect(() => warehouseStore.createReceiving(elClerk, "PE", "Supplier")).toThrow(/other warehouse/);
  });

  it("prevents second user scanning a claimed pick and supports short+dispatch audit", () => {
    const orders = warehouseStore.generateSchoolOrders(elClerk, "EL", "2026-03-02", "2026-03-06");
    const order = orders[0];
    expect(order).toBeDefined();
    if (!order) throw new Error("expected order");
    warehouseStore.claim(elClerk, "picking", order.id, "EL");
    expect(() => warehouseStore.claim(elClerk2, "picking", order.id, "EL")).toThrow(/In progress/);

    const product = warehouseStore.products[0];
    expect(product).toBeDefined();
    if (!product) throw new Error("expected product");
    const barcode = [...warehouseStore.barcodeMap.entries()].find(([, id]) => id === product.id)?.[0];
    expect(barcode).toBeTruthy();
    const line = order.lines.find((l) => l.productId === product.id);
    expect(line).toBeDefined();
    if (!line || !barcode) throw new Error("expected line/barcode");
    // pick fewer than ordered
    warehouseStore.scanPick(elClerk, order.id, barcode);
    expect(line.qtyPicked).toBe(1);

    warehouseStore.requestShortPick(elClerk, order.id, "Van full");
    expect(() => warehouseStore.completeDispatch(elClerk, order.id)).toThrow(/supervisor/i);

    const beforeBo = warehouseStore.backOrders.length;
    const dispatched = warehouseStore.approveShortPick(elSupervisor, order.id);
    expect(dispatched.status).toBe("dispatched");
    expect(warehouseStore.backOrders.length).toBeGreaterThan(beforeBo);
    expect(dispatched.deliveryNoteHtml).toContain(order.number);
    expect(dispatched.audit.some((a) => a.action.includes("Dispatched"))).toBe(true);
    expect(warehouseStore.movements.some((m) => m.reference === order.number && m.type === "OUT")).toBe(true);
    expect(warehouseStore.auditLog.some((a) => a.action === "dispatch_completed")).toBe(true);
  });

  it("supports supervisor qty change with reason and school disable", () => {
    const orders = warehouseStore.generateSchoolOrders(elClerk, "EL", "2026-03-09", "2026-03-13");
    const order = orders[0];
    expect(order).toBeDefined();
    if (!order) throw new Error("expected order");
    const line = order.lines[0];
    expect(line).toBeDefined();
    if (!line) throw new Error("expected line");
    expect(() => warehouseStore.changeOrderQty(elClerk, order.id, line.id, 1, "too much")).toThrow(/supervisors/i);
    warehouseStore.changeOrderQty(elSupervisor, order.id, line.id, line.qtyOrdered + 1, "Extra feeding day");
    expect(line.qtyChangeReason).toBe("Extra feeding day");
    expect(warehouseStore.auditLog.some((a) => a.action === "order_qty_change")).toBe(true);

    const school = warehouseStore.schools.find((s) => s.site === "EL" && s.status === "active");
    expect(school).toBeDefined();
    if (!school) throw new Error("expected school");
    expect(() => warehouseStore.setSchoolStatus(elSupervisor, school.id, "disabled")).toThrow(/Owner or Site Admin/i);
    warehouseStore.setSchoolStatus(elSiteAdmin, school.id, "disabled");
    expect(school.status).toBe("disabled");
  });

  it("allows supervisor take-over of an active claim with reason", () => {
    const session = warehouseStore.createReceiving(elClerk, "EL", "Test Co");
    warehouseStore.claim(elClerk, "receiving", session.id, "EL");
    expect(() => warehouseStore.claim(elSupervisor, "receiving", session.id, "EL")).toThrow(/reason/i);
    warehouseStore.claim(elSupervisor, "receiving", session.id, "EL", "Clerk went to lunch");
    const active = warehouseStore.claims.find(
      (c) => c.claimableType === "receiving" && c.claimableId === session.id && c.status === "active",
    );
    expect(active?.claimedBy).toBe(elSupervisor.id);
    expect(warehouseStore.auditLog.some((a) => a.action === "claim_takeover")).toBe(true);
  });
});
