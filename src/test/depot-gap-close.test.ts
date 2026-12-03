import { beforeEach, describe, expect, it } from "vitest";

import { accountingStore } from "@/lib/depot-accounting/store";
import { warehouseStore, actorFromSession } from "@/lib/depot-warehouse/store";
import { setDepotLiveMode } from "@/lib/depot-live/mode";
import { canAccessDepotPath } from "@/lib/depot-access";

const finance = {
  id: "user-finance",
  name: "Finance",
  role: "finance" as const,
  siteCode: null as null,
};

const owner = {
  id: "user-owner",
  name: "Owner",
  role: "owner" as const,
  siteCode: null as null,
};

describe("gap close: expenses, DOE, books, access", () => {
  beforeEach(() => {
    setDepotLiveMode("demo");
  });

  it("lets finance open expenses and accounting income/books", () => {
    expect(canAccessDepotPath("finance", "/expenses")).toBe(true);
    expect(canAccessDepotPath("finance", "/accounting/income")).toBe(true);
    expect(canAccessDepotPath("finance", "/accounting/books")).toBe(true);
    expect(canAccessDepotPath("finance", "/receiving")).toBe(false);
  });

  it("captures expenses with VAT split", () => {
    const before = accountingStore.expenses.length;
    const exp = accountingStore.createExpense(owner, {
      site: "EL",
      expenseDate: "2026-03-15",
      category: "Fuel",
      description: "Test fuel",
      amountInclVat: 115,
    });
    expect(accountingStore.expenses.length).toBe(before + 1);
    expect(exp.vatAmount).toBeCloseTo(15, 1);
    expect(exp.subtotal).toBeCloseTo(100, 1);
  });

  it("posts balanced journals and rejects unbalanced", () => {
    expect(() =>
      accountingStore.postJournal(finance, {
        site: "EL",
        entryDate: "2026-03-15",
        memo: "bad",
        lines: [
          { accountCode: "5100", description: "x", debit: 10, credit: 0 },
          { accountCode: "1000", description: "x", debit: 0, credit: 5 },
        ],
      }),
    ).toThrow(/balance/i);

    const j = accountingStore.postJournal(finance, {
      site: null,
      entryDate: "2026-03-15",
      memo: "ok",
      lines: [
        { accountCode: "5100", description: "x", debit: 10, credit: 0 },
        { accountCode: "1000", description: "x", debit: 0, credit: 10 },
      ],
    });
    expect(j.number).toMatch(/^JNL-/);
  });

  it("creates DOE claim from dispatch helper and ages debtors", () => {
    const claim = accountingStore.createDoeClaimFromDispatch(owner, {
      site: "EL",
      schoolId: "school-001",
      schoolOrderId: `ord-test-${crypto.randomUUID().slice(0, 6)}`,
      schoolName: "Test School",
      learnerCount: 100,
      feedingDays: 5,
      ratePerLearnerDay: 4.5,
    });
    expect(claim.total).toBe(2250);
    accountingStore.submitDoeClaim(finance, claim.id);
    const ageing = accountingStore.debtorAgeing();
    expect(ageing.some((a) => a.claimId === claim.id)).toBe(true);
  });

  it("imports learner CSV", () => {
    const session = {
      profile: { id: "user-001", full_name: "Owner", siteCode: null as null },
      role: "owner" as const,
    };
    const actor = actorFromSession(session);
    const school = warehouseStore.schools.find((s) => s.emis === "900000001");
    expect(school).toBeTruthy();
    const updated = warehouseStore.importLearnerCsv(actor, "emis,learners,term\n900000001,999,Term 4");
    expect(updated).toBeGreaterThanOrEqual(1);
    expect(warehouseStore.schools.find((s) => s.emis === "900000001")?.learners).toBe(999);
  });

  it("builds remittance html after dual approval path fields exist", () => {
    const inv = accountingStore.createInvoice(finance, {
      site: "EL",
      supplierId: accountingStore.suppliers[0]!.id,
      poId: accountingStore.createPurchaseOrder(owner, {
        site: "EL",
        supplierId: accountingStore.suppliers[0]!.id,
        lines: [{ description: "Maize", qtyOrdered: 10, unitCost: 40 }],
      }).id,
      grnId: accountingStore.grns[0]!.id,
      number: `INV-GAP-${Date.now()}`,
      invoiceDate: "2026-03-10",
      lines: [{ description: "Maize", qty: 10, unitCost: 40 }],
    });
    if (inv.matchStatus === "exception") {
      accountingStore.approveInvoiceException(finance, inv.id, "Qty variance accepted for gap-close test");
    }
    const run = accountingStore.createPaymentRun(finance, [inv.id]);
    // Owner + finance distinct
    accountingStore.approvePaymentRun(owner, run.id);
    accountingStore.approvePaymentRun(finance, run.id);
    const html = accountingStore.remittanceHtml(run.id);
    expect(html).toContain("Remittance advice");
    expect(html).toContain(inv.number);
  });
});
