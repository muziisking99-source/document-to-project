import { beforeEach, describe, expect, it, vi } from "vitest";

import { canAccessDepotPath } from "@/lib/depot-access";
import { syncStatusStore } from "@/lib/depot-live/sync-status";
import { clearDemoSession, readDemoSession, startDemoSession } from "@/lib/depot-warehouse/session";
import { isBatchExpired, suggestFifoBatch } from "@/lib/depot-warehouse/rules";

describe("role path access", () => {
  it("hides finance pages from clerks and pickers", () => {
    expect(canAccessDepotPath("clerk_picker", "/purchases")).toBe(false);
    expect(canAccessDepotPath("clerk_picker", "/expenses")).toBe(false);
    expect(canAccessDepotPath("clerk_picker", "/bank-recon")).toBe(false);
    expect(canAccessDepotPath("clerk_picker", "/reports")).toBe(false);
    expect(canAccessDepotPath("clerk_picker", "/accounting/invoices")).toBe(false);
    expect(canAccessDepotPath("clerk_picker", "/receiving")).toBe(true);
    expect(canAccessDepotPath("clerk_picker", "/picking")).toBe(true);
  });

  it("shows expenses to finance and blocks warehouse ops", () => {
    expect(canAccessDepotPath("finance", "/expenses")).toBe(true);
    expect(canAccessDepotPath("finance", "/accounting/payments")).toBe(true);
    expect(canAccessDepotPath("finance", "/receiving")).toBe(false);
    expect(canAccessDepotPath("finance", "/admin")).toBe(false);
  });

  it("allows owner across operations, accounting and admin", () => {
    expect(canAccessDepotPath("owner", "/dashboard")).toBe(true);
    expect(canAccessDepotPath("owner", "/accounting/bank-recon")).toBe(true);
    expect(canAccessDepotPath("owner", "/admin/users")).toBe(true);
  });
});

describe("FIFO expiry safety", () => {
  it("never allocates expired batches by default", () => {
    expect(isBatchExpired("2020-01-01", "2026-03-01")).toBe(true);
    const result = suggestFifoBatch(
      [
        { id: "old", qtyOnHand: 50, expiryDate: "2025-01-01" },
        { id: "fresh", qtyOnHand: 10, expiryDate: "2026-12-01" },
      ],
      8,
      { today: "2026-03-01" },
    );
    expect(result.picks.map((p) => p.batchId)).toEqual(["fresh"]);
    expect(result.shortfall).toBe(0);
  });
});

describe("demo session helpers", () => {
  beforeEach(() => {
    clearDemoSession();
  });

  it("starts and clears a demo session in localStorage", () => {
    const session = startDemoSession("user-001");
    expect(session?.mode).toBe("demo");
    expect(readDemoSession()?.profile.id).toBe(session?.profile.id);
    clearDemoSession();
    expect(readDemoSession()).toBeNull();
  });
});

describe("sync status reporting", () => {
  beforeEach(() => {
    syncStatusStore.clearFailures();
    syncStatusStore.clearHydrateError();
  });

  it("records persist and hydrate failures for the UI badge", () => {
    syncStatusStore.reportPersistFailure("school order", new Error("network down"));
    expect(syncStatusStore.failures).toHaveLength(1);
    expect(syncStatusStore.retryHint()?.area).toBe("school order");

    syncStatusStore.reportHydrateFailure(new Error("sites: query failed"));
    expect(syncStatusStore.hydrateError).toContain("sites");
  });
});

describe("loadDepotSession precedence", () => {
  it("prefers a live supabase session over leftover demo session", async () => {
    startDemoSession("user-001");
    vi.resetModules();
    vi.doMock("@/integrations/supabase/client", () => ({
      supabase: {
        auth: {
          getSession: async () => ({
            data: {
              session: { user: { id: "live-user", email: "live@depot.test" } },
            },
          }),
        },
        from: () => ({
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  id: "live-user",
                  full_name: "Live User",
                  email: "live@depot.test",
                  phone: null,
                  role: "owner",
                  site_id: null,
                  status: "active",
                  sites: { code: null },
                },
                error: null,
              }),
            }),
          }),
        }),
      },
    }));

    const { loadDepotSession, readDemoSession: readDemo } = await import("@/lib/depot-warehouse/session");
    const session = await loadDepotSession();
    expect(session?.mode).toBe("live");
    expect(session?.profile.id).toBe("live-user");
    expect(readDemo()).toBeNull();
    vi.doUnmock("@/integrations/supabase/client");
    vi.resetModules();
  });
});
