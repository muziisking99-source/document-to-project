import { describe, expect, it } from "vitest";

import {
  assertPeriodOpen,
  buildFnbBulkPaymentFile,
  canCompletePaymentDualApproval,
  isInvoicePayable,
  parseFnbCsv,
  poNeedsSecondApprover,
  remittanceUsesPendingBank,
  threeWayMatch,
  vat201Totals,
} from "@/lib/depot-accounting/rules";
import { accountingActorFromSession, accountingStore } from "@/lib/depot-accounting/store";

const owner = accountingActorFromSession({
  profile: { id: "user-001", full_name: "Muzaffar Mahomed", siteCode: null },
  role: "owner",
});
const finance = accountingActorFromSession({
  profile: { id: "user-007", full_name: "Priya Naidoo", siteCode: null },
  role: "finance",
});

describe("depot accounting rules", () => {
  it("requires two different people for payment dual approval", () => {
    expect(
      canCompletePaymentDualApproval({
        ownerApproverId: "user-001",
        financeApproverId: "user-007",
      }),
    ).toBe(true);
    expect(
      canCompletePaymentDualApproval({
        ownerApproverId: "user-001",
        financeApproverId: "user-001",
      }),
    ).toBe(false);
    expect(
      canCompletePaymentDualApproval({
        ownerApproverId: "user-001",
        financeApproverId: null,
      }),
    ).toBe(false);
  });

  it("blocks payable invoices until match or exception approval", () => {
    expect(isInvoicePayable({ matchStatus: "exception" })).toBe(false);
    expect(isInvoicePayable({ matchStatus: "matched" })).toBe(true);
    expect(isInvoicePayable({ matchStatus: "exception_approved" })).toBe(true);
  });

  it("flags three-way match qty and price exceptions", () => {
    expect(
      threeWayMatch({
        poQty: 40,
        grnQty: 40,
        invoiceQty: 40,
        poUnitCost: 42,
        invoiceUnitCost: 42,
      }).status,
    ).toBe("matched");
    const mismatch = threeWayMatch({
      poQty: 40,
      grnQty: 38,
      invoiceQty: 40,
      poUnitCost: 42,
      invoiceUnitCost: 50,
    });
    expect(mismatch.status).toBe("exception");
    expect(mismatch.reason).toMatch(/Qty mismatch/);
    expect(mismatch.reason).toMatch(/Price mismatch/);
  });

  it("rejects posts in a locked period unless Owner override with reason", () => {
    expect(() =>
      assertPeriodOpen({ locked: true, actorIsOwner: false }),
    ).toThrow(/Period is locked/);
    expect(() =>
      assertPeriodOpen({ locked: true, actorIsOwner: true }),
    ).toThrow(/Period is locked/);
    expect(
      assertPeriodOpen({ locked: true, actorIsOwner: true, overrideReason: "Year-end adjustment" }),
    ).toEqual({ ok: true, override: true });
  });

  it("keeps remittances on previous bank details while change is pending", () => {
    expect(remittanceUsesPendingBank({ hasPendingBankChange: true })).toBe(true);
    expect(remittanceUsesPendingBank({ hasPendingBankChange: false })).toBe(false);
  });

  it("builds FNB bulk file and parses statement CSV", () => {
    const file = buildFnbBulkPaymentFile([
      {
        accountName: 'Eastern "Cape" Foods',
        accountNumber: "62800123456",
        branchCode: "250655",
        amount: 1932,
        reference: "PAY-0001-INV",
      },
    ]);
    expect(file).toContain("AccountName,AccountNumber,BranchCode,Amount,Reference");
    expect(file).toContain("62800123456,250655,1932.00");

    const rows = parseFnbCsv(`Date,Description,Amount,Reference
2026-03-10,EFT,-1932.00,PAY-0001
2026-03-11,FEE,-45.00,FEE`);
    expect(rows).toHaveLength(2);
    expect(rows[0]?.amount).toBe(-1932);
  });

  it("requires distinct second PO approver when flag is on", () => {
    expect(
      poNeedsSecondApprover({
        requireTwo: false,
        approver1Id: "a",
        approver2Id: null,
      }),
    ).toBe(true);
    expect(
      poNeedsSecondApprover({
        requireTwo: true,
        approver1Id: "a",
        approver2Id: "a",
      }),
    ).toBe(false);
    expect(
      poNeedsSecondApprover({
        requireTwo: true,
        approver1Id: "a",
        approver2Id: "b",
      }),
    ).toBe(true);
  });

  it("computes VAT201 input net", () => {
    expect(
      vat201Totals([
        { vatAmount: 150, total: 1150, input: true },
        { vatAmount: 50, total: 350, input: false },
      ]),
    ).toEqual({ inputVat: 150, outputVat: 50, netVat: -100 });
  });
});

describe("depot accounting store integration", () => {
  it("blocks payment run for unmatched invoice and dual-approves with FNB export", () => {
    const po = accountingStore.createPurchaseOrder(owner, {
      site: "EL",
      supplierId: "sup-1",
      lines: [{ description: "Maize meal · 12.5 kg", qtyOrdered: 40, unitCost: 42 }],
    });
    accountingStore.approvePurchaseOrder(owner, po.id);

    const exceptionInvoice = accountingStore.createInvoice(finance, {
      site: "EL",
      supplierId: "sup-1",
      poId: po.id,
      grnId: "grn-demo-1",
      number: `INV-EX-${Date.now()}`,
      invoiceDate: "2026-03-05",
      lines: [{ description: "Maize meal · 12.5 kg", qty: 41, unitCost: 42 }],
    });
    expect(exceptionInvoice.matchStatus).toBe("exception");
    expect(() => accountingStore.createPaymentRun(finance, [exceptionInvoice.id])).toThrow(/not payable/);

    accountingStore.approveInvoiceException(owner, exceptionInvoice.id, "Accepted variance for test");
    const run = accountingStore.createPaymentRun(finance, [exceptionInvoice.id]);
    accountingStore.approvePaymentRun(finance, run.id);
    expect(run.status).toBe("pending");
    expect(run.financeApproverId).toBe(finance.id);

    const paid = accountingStore.approvePaymentRun(owner, run.id);
    expect(paid.status).toBe("paid");
    expect(paid.fnbExport).toContain("62800123456");
    expect(paid.fnbExport).toContain(exceptionInvoice.number);
  });

  it("rejects the same person approving both Owner and Finance sides", () => {
    const po = accountingStore.createPurchaseOrder(owner, {
      site: "EL",
      supplierId: "sup-1",
      lines: [{ description: "Oil · 5 L", qtyOrdered: 10, unitCost: 80 }],
    });
    accountingStore.approvePurchaseOrder(owner, po.id);
    const inv = accountingStore.createInvoice(finance, {
      site: "EL",
      supplierId: "sup-1",
      poId: po.id,
      grnId: "grn-demo-1",
      number: `INV-DUAL-${Date.now()}`,
      invoiceDate: "2026-02-10",
      lines: [{ description: "Oil · 5 L", qty: 40, unitCost: 42 }],
    });
    // Force matched for payable path
    inv.matchStatus = "matched";
    inv.exceptionReason = null;
    const run = accountingStore.createPaymentRun(finance, [inv.id]);
    accountingStore.approvePaymentRun(owner, run.id);
    expect(() => accountingStore.approvePaymentRun(owner, run.id)).toThrow(/already approved|different people/i);
  });

  it("blocks remittance when supplier bank change is pending", () => {
    const po = accountingStore.createPurchaseOrder(owner, {
      site: "EL",
      supplierId: "sup-1",
      lines: [{ description: "Beans · 5 kg", qtyOrdered: 40, unitCost: 42 }],
    });
    accountingStore.approvePurchaseOrder(owner, po.id);
    const inv = accountingStore.createInvoice(finance, {
      site: "EL",
      supplierId: "sup-1",
      poId: po.id,
      grnId: "grn-demo-1",
      number: `INV-BANK-${Date.now()}`,
      invoiceDate: "2026-02-12",
      lines: [{ description: "Beans · 5 kg", qty: 40, unitCost: 42 }],
    });
    inv.matchStatus = "matched";
    accountingStore.proposeBankChange(finance, "sup-1", {
      bankName: "FNB",
      branchCode: "250655",
      accountNumber: "62999999999",
      accountName: "Eastern Cape Foods NEW",
    });
    const run = accountingStore.createPaymentRun(finance, [inv.id]);
    expect(() => accountingStore.approvePaymentRun(owner, run.id)).toThrow(/Pending bank details/);
  });

  it("locks period posts and allows Owner override with reason", () => {
    accountingStore.lockPeriod(owner, 2026, 1, "Month-end close");
    expect(() =>
      accountingStore.createInvoice(finance, {
        site: "EL",
        supplierId: "sup-1",
        poId: accountingStore.purchaseOrders[0]!.id,
        grnId: "grn-demo-1",
        number: `INV-LOCK-${Date.now()}`,
        invoiceDate: "2026-01-15",
        lines: [{ description: "Maize meal · 12.5 kg", qty: 40, unitCost: 42 }],
      }),
    ).toThrow(/Period is locked/);

    const overridden = accountingStore.createInvoice(owner, {
      site: "EL",
      supplierId: "sup-1",
      poId: accountingStore.purchaseOrders[0]!.id,
      grnId: "grn-demo-1",
      number: `INV-OVR-${Date.now()}`,
      invoiceDate: "2026-01-15",
      lines: [{ description: "Maize meal · 12.5 kg", qty: 40, unitCost: 42 }],
      overrideReason: "Late supplier invoice after close",
    });
    expect(overridden.id).toBeTruthy();
    accountingStore.unlockPeriod(owner, 2026, 1, "Reopen for correction");
  });

  it("imports FNB CSV and confirms suggested matches", () => {
    const paidRun = accountingStore.paymentRuns.find((r) => r.status === "paid");
    expect(paidRun).toBeDefined();
    const csv = `Date,Description,Amount,Reference
2026-03-10,EFT PAYMENT,-${(paidRun!.invoiceIds.reduce((s, id) => s + (accountingStore.invoices.find((i) => i.id === id)?.total ?? 0), 0)).toFixed(2)},${paidRun!.number}`;
    const lines = accountingStore.importFnbCsv(finance, "fnb.csv", csv);
    expect(lines[0]?.status).toBe("suggested");
    accountingStore.confirmBankMatch(finance, lines[0]!.id);
    expect(lines[0]?.status).toBe("confirmed");
  });

  it("requires two named PO approvers when Owner enables the flag", () => {
    accountingStore.setPoRequireTwo(owner, true);
    const po = accountingStore.createPurchaseOrder(owner, {
      site: "PE",
      supplierId: "sup-2",
      lines: [{ description: "Rice · 10 kg", qtyOrdered: 20, unitCost: 55 }],
    });
    expect(po.requireTwo).toBe(true);
    accountingStore.approvePurchaseOrder(owner, po.id);
    expect(po.status).toBe("pending");
    expect(() => accountingStore.approvePurchaseOrder(owner, po.id)).toThrow(/different person/);
    accountingStore.approvePurchaseOrder(finance, po.id);
    expect(po.status).toBe("approved");
    accountingStore.setPoRequireTwo(owner, false);
  });
});
