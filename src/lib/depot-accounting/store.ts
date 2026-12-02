import type { DepotRole, SiteCode } from "@/lib/depot-demo-data";
import {
  assertDistinctApprovers,
  assertPeriodOpen,
  buildFnbBulkPaymentFile,
  canCompletePaymentDualApproval,
  isInvoicePayable,
  parseFnbCsv,
  poNeedsSecondApprover,
  remittanceUsesPendingBank,
  suggestBankMatch,
  threeWayMatch,
  vat201Totals,
} from "@/lib/depot-accounting/rules";

export type Supplier = {
  id: string;
  name: string;
  vatNumber: string;
  bankName: string;
  branchCode: string;
  accountNumber: string;
  accountName: string;
  status: "active" | "disabled";
  pendingBank: {
    newBankName: string;
    newBranchCode: string;
    newAccountNumber: string;
    newAccountName: string;
    proposedBy: string;
    ownerApprovedBy: string | null;
    financeApprovedBy: string | null;
    status: "pending" | "approved" | "rejected";
  } | null;
};

export type PurchaseOrder = {
  id: string;
  site: SiteCode;
  number: string;
  supplierId: string;
  status: "draft" | "pending" | "approved" | "rejected";
  requireTwo: boolean;
  approver1Id: string | null;
  approver2Id: string | null;
  lines: { id: string; description: string; qtyOrdered: number; unitCost: number; vatRate: number }[];
  createdBy: string;
};

export type GrnSummary = {
  id: string;
  site: SiteCode;
  number: string;
  supplierName: string;
  lines: { description: string; qty: number }[];
};

export type SupplierInvoice = {
  id: string;
  site: SiteCode;
  supplierId: string;
  poId: string | null;
  grnId: string | null;
  number: string;
  invoiceDate: string;
  subtotal: number;
  vatAmount: number;
  total: number;
  matchStatus: "unmatched" | "matched" | "exception" | "exception_approved";
  exceptionReason: string | null;
  exceptionApprovedBy: string | null;
  attachmentPath: string | null;
  status: "draft" | "pending" | "approved" | "paid";
  lines: { id: string; description: string; qty: number; unitCost: number; vatRate: number; poQty: number; grnQty: number }[];
  periodYear: number;
  periodMonth: number;
};

export type PaymentRun = {
  id: string;
  number: string;
  status: "draft" | "pending" | "approved" | "paid";
  ownerApproverId: string | null;
  financeApproverId: string | null;
  invoiceIds: string[];
  attachmentPath: string | null;
  fnbExport: string | null;
  remittanceBlockedReason: string | null;
};

export type PeriodLock = {
  year: number;
  month: number;
  locked: boolean;
  lockReason: string | null;
};

export type BankLine = {
  id: string;
  txnDate: string;
  description: string;
  amount: number;
  reference: string;
  status: "unmatched" | "suggested" | "confirmed" | "ignored";
  suggestedPaymentRunId: string | null;
};

export type AccountingAudit = {
  id: string;
  at: string;
  who: string;
  action: string;
  record: string;
};

type Actor = { id: string; name: string; role: DepotRole; siteCode: SiteCode | null };

function uid(prefix: string) {
  return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
}

function nowIso() {
  return new Date().toISOString();
}

export type ChartAccount = {
  id: string;
  code: string;
  name: string;
  type: "asset" | "liability" | "equity" | "income" | "expense";
  active: boolean;
};

export type BankMatchRule = {
  id: string;
  pattern: string;
  kind: "supplier" | "fee" | "reference";
  note: string;
};

export type BudgetLine = {
  id: string;
  site: SiteCode | "ALL";
  category: string;
  year: number;
  month: number;
  amount: number;
};

export type FnbAccount = {
  accountName: string;
  accountNumber: string;
  branchCode: string;
};

class DepotAccountingStore {
  poRequireTwo = false;
  paymentDualApprovalLocked = true;
  fnbAccount: FnbAccount = {
    accountName: "Depot School Food Warehousing",
    accountNumber: "62800011122",
    branchCode: "250655",
  };
  chartOfAccounts: ChartAccount[] = [
    { id: "coa-1", code: "1000", name: "Bank — FNB", type: "asset", active: true },
    { id: "coa-2", code: "1200", name: "Inventory", type: "asset", active: true },
    { id: "coa-3", code: "2000", name: "Accounts payable", type: "liability", active: true },
    { id: "coa-4", code: "2200", name: "VAT control", type: "liability", active: true },
    { id: "coa-5", code: "4000", name: "DOE claim income", type: "income", active: true },
    { id: "coa-6", code: "5000", name: "Food purchases", type: "expense", active: true },
    { id: "coa-7", code: "5100", name: "Warehouse expenses", type: "expense", active: true },
  ];
  vatRates = [{ id: "vat-std", name: "Standard", rate: 0.15, active: true }];
  matchRules: BankMatchRule[] = [
    { id: "mr-1", pattern: "BANK CHARGE", kind: "fee", note: "FNB fees" },
    { id: "mr-2", pattern: "Eastern Cape", kind: "supplier", note: "EC Foods" },
  ];
  budgets: BudgetLine[] = [
    { id: "bud-1", site: "EL", category: "Food purchases", year: 2026, month: 3, amount: 250000 },
    { id: "bud-2", site: "PE", category: "Food purchases", year: 2026, month: 3, amount: 220000 },
  ];
  suppliers: Supplier[] = [
    {
      id: "sup-1",
      name: "Eastern Cape Foods",
      vatNumber: "4123456789",
      bankName: "FNB",
      branchCode: "250655",
      accountNumber: "62800123456",
      accountName: "Eastern Cape Foods Pty Ltd",
      status: "active",
      pendingBank: null,
    },
    {
      id: "sup-2",
      name: "PE Fresh Produce",
      vatNumber: "4987654321",
      bankName: "FNB",
      branchCode: "210554",
      accountNumber: "62800987654",
      accountName: "PE Fresh Produce",
      status: "active",
      pendingBank: null,
    },
  ];
  poApproverIds: string[] = [];
  purchaseOrders: PurchaseOrder[] = [];
  grns: GrnSummary[] = [
    {
      id: "grn-demo-1",
      site: "EL",
      number: "GRN-EL-0001",
      supplierName: "Eastern Cape Foods",
      lines: [{ description: "Maize meal · 12.5 kg", qty: 40 }],
    },
  ];
  invoices: SupplierInvoice[] = [];
  paymentRuns: PaymentRun[] = [];
  periods: PeriodLock[] = [
    { year: 2026, month: 1, locked: false, lockReason: null },
    { year: 2026, month: 2, locked: false, lockReason: null },
    { year: 2026, month: 3, locked: false, lockReason: null },
  ];
  bankLines: BankLine[] = [];
  audit: AccountingAudit[] = [];
  private listeners = new Set<() => void>();

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  private emit() {
    this.listeners.forEach((fn) => fn());
  }

  private log(actor: Actor, action: string, record: string) {
    this.audit.unshift({ id: uid("aa"), at: nowIso(), who: actor.name, action, record });
    void import("@/lib/depot-live/persist").then(({ persistAuditLog }) =>
      persistAuditLog({
        actorId: actor.id,
        action,
        recordType: "accounting",
        recordId: record,
        siteCode: actor.siteCode,
        oldValues: null,
        newValues: { who: actor.name },
      }),
    );
  }

  hydrateSuppliers(rows: Supplier[]) {
    this.suppliers = rows;
    this.emit();
  }

  hydratePeriods(rows: PeriodLock[]) {
    this.periods = rows;
    this.emit();
  }

  hydrateCompany(input: { poRequireTwo?: boolean; fnbAccount?: FnbAccount }) {
    if (typeof input.poRequireTwo === "boolean") this.poRequireTwo = input.poRequireTwo;
    if (input.fnbAccount) this.fnbAccount = { ...input.fnbAccount };
    this.emit();
  }

  private ensureAccounting(actor: Actor) {
    if (actor.role !== "owner" && actor.role !== "finance") {
      throw new Error("Only Owner and Finance can manage Accounting.");
    }
  }

  private periodFor(dateYmd: string) {
    const [y, m] = dateYmd.split("-").map(Number);
    return this.periods.find((p) => p.year === y && p.month === m) ?? null;
  }

  private assertCanPost(actor: Actor, dateYmd: string, overrideReason?: string) {
    const period = this.periodFor(dateYmd);
    if (!period) return;
    assertPeriodOpen({
      locked: period.locked,
      actorIsOwner: actor.role === "owner",
      overrideReason,
    });
  }

  setPoRequireTwo(actor: Actor, value: boolean) {
    if (actor.role !== "owner") throw new Error("Only the Owner can change PO two-approver setting.");
    this.poRequireTwo = value;
    this.log(actor, "po_require_two", String(value));
    this.emit();
  }

  /** Dual-approval for payments cannot be turned off (§25.6). */
  setPaymentDualApproval(_actor: Actor, _value: boolean): never {
    throw new Error("Payment dual-approval cannot be turned off.");
  }

  updateFnbAccount(actor: Actor, next: FnbAccount) {
    if (actor.role !== "owner") throw new Error("Only the Owner can edit the shared FNB account.");
    this.fnbAccount = { ...next };
    this.log(actor, "fnb_account_update", next.accountNumber);
    this.emit();
  }

  upsertChartAccount(actor: Actor, input: { id?: string; code: string; name: string; type: ChartAccount["type"] }) {
    this.ensureAccounting(actor);
    if (input.id) {
      const row = this.chartOfAccounts.find((a) => a.id === input.id);
      if (!row) throw new Error("Account not found");
      row.code = input.code;
      row.name = input.name;
      row.type = input.type;
      this.log(actor, "coa_update", `${row.code} ${row.name}`);
    } else {
      this.chartOfAccounts.push({
        id: uid("coa"),
        code: input.code,
        name: input.name,
        type: input.type,
        active: true,
      });
      this.log(actor, "coa_add", `${input.code} ${input.name}`);
    }
    this.emit();
  }

  deactivateChartAccount(actor: Actor, accountId: string) {
    this.ensureAccounting(actor);
    const row = this.chartOfAccounts.find((a) => a.id === accountId);
    if (!row) throw new Error("Account not found");
    row.active = false;
    this.log(actor, "coa_deactivate", `${row.code} ${row.name}`);
    this.emit();
  }

  upsertMatchRule(actor: Actor, input: { id?: string; pattern: string; kind: BankMatchRule["kind"]; note: string }) {
    this.ensureAccounting(actor);
    if (input.id) {
      const row = this.matchRules.find((r) => r.id === input.id);
      if (!row) throw new Error("Rule not found");
      Object.assign(row, { pattern: input.pattern, kind: input.kind, note: input.note });
      this.log(actor, "match_rule_update", input.pattern);
    } else {
      this.matchRules.push({ id: uid("mr"), ...input });
      this.log(actor, "match_rule_add", input.pattern);
    }
    this.emit();
  }

  upsertBudget(
    actor: Actor,
    input: { id?: string; site: SiteCode | "ALL"; category: string; year: number; month: number; amount: number },
  ) {
    this.ensureAccounting(actor);
    if (input.id) {
      const row = this.budgets.find((b) => b.id === input.id);
      if (!row) throw new Error("Budget not found");
      Object.assign(row, input);
      this.log(actor, "budget_update", `${input.category} ${input.site}`);
    } else {
      this.budgets.push({ id: uid("bud"), ...input });
      this.log(actor, "budget_add", `${input.category} ${input.site}`);
    }
    this.emit();
  }

  setSupplierStatus(actor: Actor, supplierId: string, status: "active" | "disabled") {
    this.ensureAccounting(actor);
    const supplier = this.suppliers.find((s) => s.id === supplierId);
    if (!supplier) throw new Error("Supplier not found");
    supplier.status = status;
    this.log(actor, status === "disabled" ? "supplier_disable" : "supplier_enable", supplier.name);
    this.emit();
  }

  upsertSupplier(
    actor: Actor,
    input: {
      id?: string;
      name: string;
      vatNumber: string;
      bankName: string;
      branchCode: string;
      accountNumber: string;
      accountName: string;
    },
  ) {
    this.ensureAccounting(actor);
    if (input.id) {
      const supplier = this.suppliers.find((s) => s.id === input.id);
      if (!supplier) throw new Error("Supplier not found");
      supplier.name = input.name;
      supplier.vatNumber = input.vatNumber;
      this.log(actor, "supplier_update", supplier.name);
      this.emit();
      return supplier;
    }
    const supplier: Supplier = {
      id: uid("sup"),
      name: input.name,
      vatNumber: input.vatNumber,
      bankName: input.bankName,
      branchCode: input.branchCode,
      accountNumber: input.accountNumber,
      accountName: input.accountName,
      status: "active",
      pendingBank: null,
    };
    this.suppliers.unshift(supplier);
    this.log(actor, "supplier_create", supplier.name);
    this.emit();
    return supplier;
  }

  setPoApprovers(actor: Actor, profileIds: string[]) {
    if (actor.role !== "owner") throw new Error("Only the Owner maintains the PO approver list.");
    this.poApproverIds = [...profileIds];
    this.log(actor, "po_approver_list", profileIds.join(","));
    this.emit();
  }

  proposeBankChange(
    actor: Actor,
    supplierId: string,
    next: { bankName: string; branchCode: string; accountNumber: string; accountName: string },
  ) {
    this.ensureAccounting(actor);
    const supplier = this.suppliers.find((s) => s.id === supplierId);
    if (!supplier) throw new Error("Supplier not found");
    supplier.pendingBank = {
      newBankName: next.bankName,
      newBranchCode: next.branchCode,
      newAccountNumber: next.accountNumber,
      newAccountName: next.accountName,
      proposedBy: actor.id,
      ownerApprovedBy: null,
      financeApprovedBy: null,
      status: "pending",
    };
    this.log(actor, "bank_change_proposed", supplier.name);
    this.emit();
  }

  approveBankChange(actor: Actor, supplierId: string) {
    this.ensureAccounting(actor);
    const supplier = this.suppliers.find((s) => s.id === supplierId);
    if (!supplier?.pendingBank || supplier.pendingBank.status !== "pending") {
      throw new Error("No pending bank change");
    }
    const pending = supplier.pendingBank;
    if (actor.role === "owner") {
      if (pending.financeApprovedBy === actor.id) throw new Error("Owner and Finance must be different people.");
      pending.ownerApprovedBy = actor.id;
    } else if (actor.role === "finance") {
      if (pending.ownerApprovedBy === actor.id) throw new Error("Owner and Finance must be different people.");
      pending.financeApprovedBy = actor.id;
    } else {
      throw new Error("Only Owner or Finance can approve bank changes.");
    }
    if (pending.ownerApprovedBy && pending.financeApprovedBy) {
      assertDistinctApprovers(pending.ownerApprovedBy, pending.financeApprovedBy);
      supplier.bankName = pending.newBankName;
      supplier.branchCode = pending.newBranchCode;
      supplier.accountNumber = pending.newAccountNumber;
      supplier.accountName = pending.newAccountName;
      pending.status = "approved";
      this.log(actor, "bank_change_applied", supplier.name);
    } else {
      this.log(actor, "bank_change_partial_approval", supplier.name);
    }
    this.emit();
  }

  createPurchaseOrder(
    actor: Actor,
    input: {
      site: SiteCode;
      supplierId: string;
      lines: { description: string; qtyOrdered: number; unitCost: number }[];
      overrideReason?: string;
    },
  ) {
    if (actor.role === "finance") {
      // Finance may create POs if named; allow Owner/site staff too for warehouse POs
    }
    if (actor.role !== "owner" && actor.role !== "finance" && actor.role !== "site_admin" && actor.role !== "supervisor") {
      throw new Error("Not allowed to create purchase orders.");
    }
    if (actor.siteCode && actor.siteCode !== input.site && actor.role !== "owner" && actor.role !== "finance") {
      throw new Error("You cannot create a PO for the other warehouse.");
    }
    this.assertCanPost(actor, new Date().toISOString().slice(0, 10), input.overrideReason);
    const n = this.purchaseOrders.filter((p) => p.site === input.site).length + 1;
    const po: PurchaseOrder = {
      id: uid("po"),
      site: input.site,
      number: `PO-${input.site}-${String(n).padStart(4, "0")}`,
      supplierId: input.supplierId,
      status: "pending",
      requireTwo: this.poRequireTwo,
      approver1Id: null,
      approver2Id: null,
      lines: input.lines.map((l) => ({
        id: uid("pol"),
        description: l.description,
        qtyOrdered: l.qtyOrdered,
        unitCost: l.unitCost,
        vatRate: 0.15,
      })),
      createdBy: actor.id,
    };
    this.purchaseOrders.unshift(po);
    this.log(actor, "po_created", po.number);
    this.emit();
    return po;
  }

  approvePurchaseOrder(actor: Actor, poId: string) {
    const po = this.purchaseOrders.find((p) => p.id === poId);
    if (!po) throw new Error("PO not found");
    if (po.status === "approved") throw new Error(`Already approved`);
    const named = this.poApproverIds.length === 0 || this.poApproverIds.includes(actor.id) || actor.role === "owner";
    if (!named && actor.role !== "finance" && actor.role !== "site_admin") {
      throw new Error("You are not on the PO approver list.");
    }
    if (!po.approver1Id) {
      po.approver1Id = actor.id;
    } else if (po.requireTwo && !po.approver2Id) {
      if (po.approver1Id === actor.id) throw new Error("Second PO approver must be a different person.");
      po.approver2Id = actor.id;
    } else {
      throw new Error("Already approved by another user.");
    }
    if (
      poNeedsSecondApprover({
        requireTwo: po.requireTwo,
        approver1Id: po.approver1Id,
        approver2Id: po.approver2Id,
      })
    ) {
      po.status = "approved";
    }
    this.log(actor, "po_approved", po.number);
    this.emit();
    return po;
  }

  createInvoice(
    actor: Actor,
    input: {
      site: SiteCode;
      supplierId: string;
      poId: string;
      grnId: string;
      number: string;
      invoiceDate: string;
      lines: { description: string; qty: number; unitCost: number }[];
      attachmentPath?: string;
      overrideReason?: string;
    },
  ) {
    this.ensureAccounting(actor);
    this.assertCanPost(actor, input.invoiceDate, input.overrideReason);
    const po = this.purchaseOrders.find((p) => p.id === input.poId);
    const grn = this.grns.find((g) => g.id === input.grnId);
    if (!po || !grn) throw new Error("PO and GRN are required for three-way match.");
    const lines = input.lines.map((l, i) => {
      const poLine = po.lines[i] ?? po.lines[0];
      const grnLine = grn.lines[i] ?? grn.lines[0];
      return {
        id: uid("il"),
        description: l.description,
        qty: l.qty,
        unitCost: l.unitCost,
        vatRate: 0.15,
        poQty: poLine?.qtyOrdered ?? 0,
        grnQty: grnLine?.qty ?? 0,
      };
    });
    const match = threeWayMatch({
      poQty: lines[0]?.poQty ?? 0,
      grnQty: lines[0]?.grnQty ?? 0,
      invoiceQty: lines[0]?.qty ?? 0,
      poUnitCost: po.lines[0]?.unitCost ?? 0,
      invoiceUnitCost: lines[0]?.unitCost ?? 0,
    });
    const subtotal = lines.reduce((s, l) => s + l.qty * l.unitCost, 0);
    const vatAmount = lines.reduce((s, l) => s + l.qty * l.unitCost * l.vatRate, 0);
    const [year, month] = input.invoiceDate.split("-").map(Number);
    const invoice: SupplierInvoice = {
      id: uid("inv"),
      site: input.site,
      supplierId: input.supplierId,
      poId: input.poId,
      grnId: input.grnId,
      number: input.number,
      invoiceDate: input.invoiceDate,
      subtotal,
      vatAmount,
      total: subtotal + vatAmount,
      matchStatus: match.status,
      exceptionReason: match.reason,
      exceptionApprovedBy: null,
      attachmentPath: input.attachmentPath ?? null,
      status: "pending",
      lines,
      periodYear: year ?? 2026,
      periodMonth: month ?? 1,
    };
    this.invoices.unshift(invoice);
    this.log(actor, "invoice_captured", `${invoice.number} · ${invoice.matchStatus}`);
    this.emit();
    return invoice;
  }

  approveInvoiceException(actor: Actor, invoiceId: string) {
    this.ensureAccounting(actor);
    const invoice = this.invoices.find((i) => i.id === invoiceId);
    if (!invoice) throw new Error("Invoice not found");
    if (invoice.matchStatus !== "exception") throw new Error("Invoice has no match exception.");
    invoice.matchStatus = "exception_approved";
    invoice.exceptionApprovedBy = actor.id;
    this.log(actor, "invoice_exception_approved", invoice.number);
    this.emit();
  }

  createPaymentRun(actor: Actor, invoiceIds: string[]) {
    this.ensureAccounting(actor);
    if (!invoiceIds.length) throw new Error("Select at least one invoice.");
    for (const id of invoiceIds) {
      const inv = this.invoices.find((i) => i.id === id);
      if (!inv) throw new Error("Invoice not found");
      if (!isInvoicePayable({ matchStatus: inv.matchStatus })) {
        throw new Error(`Invoice ${inv.number} is not payable until three-way match passes or exception is approved.`);
      }
    }
    const n = this.paymentRuns.length + 1;
    const run: PaymentRun = {
      id: uid("pay"),
      number: `PAY-${String(n).padStart(4, "0")}`,
      status: "pending",
      ownerApproverId: null,
      financeApproverId: null,
      invoiceIds: [...invoiceIds],
      attachmentPath: null,
      fnbExport: null,
      remittanceBlockedReason: null,
    };
    this.paymentRuns.unshift(run);
    this.log(actor, "payment_run_created", run.number);
    this.emit();
    return run;
  }

  approvePaymentRun(actor: Actor, runId: string) {
    this.ensureAccounting(actor);
    if (!this.paymentDualApprovalLocked) {
      throw new Error("Payment dual-approval cannot be turned off.");
    }
    const run = this.paymentRuns.find((r) => r.id === runId);
    if (!run) throw new Error("Payment run not found");

    // Remittance / export must not use pending bank details
    for (const invoiceId of run.invoiceIds) {
      const inv = this.invoices.find((i) => i.id === invoiceId);
      const supplier = this.suppliers.find((s) => s.id === inv?.supplierId);
      if (supplier && remittanceUsesPendingBank({ hasPendingBankChange: supplier.pendingBank?.status === "pending" })) {
        run.remittanceBlockedReason = `Pending bank details on ${supplier.name} — use previous account until both approve.`;
        this.emit();
        throw new Error(run.remittanceBlockedReason);
      }
    }

    if (actor.role === "owner") {
      if (run.financeApproverId === actor.id) throw new Error("Owner and Finance must be different people.");
      if (run.ownerApproverId) throw new Error("Owner already approved.");
      run.ownerApproverId = actor.id;
    } else if (actor.role === "finance") {
      if (run.ownerApproverId === actor.id) throw new Error("Owner and Finance must be different people.");
      if (run.financeApproverId) throw new Error("Finance already approved.");
      run.financeApproverId = actor.id;
    } else {
      throw new Error("Only Owner or Finance can approve payments.");
    }

    this.log(actor, "payment_partial_approval", run.number);

    if (
      canCompletePaymentDualApproval({
        ownerApproverId: run.ownerApproverId,
        financeApproverId: run.financeApproverId,
      })
    ) {
      assertDistinctApprovers(run.ownerApproverId!, run.financeApproverId!);
      run.status = "approved";
      const exportLines = run.invoiceIds.map((invoiceId) => {
        const inv = this.invoices.find((i) => i.id === invoiceId)!;
        const supplier = this.suppliers.find((s) => s.id === inv.supplierId)!;
        // Always current (approved) bank details — never pending
        return {
          accountName: supplier.accountName,
          accountNumber: supplier.accountNumber,
          branchCode: supplier.branchCode,
          amount: inv.total,
          reference: `${run.number}-${inv.number}`,
        };
      });
      run.fnbExport = buildFnbBulkPaymentFile(exportLines);
      for (const invoiceId of run.invoiceIds) {
        const inv = this.invoices.find((i) => i.id === invoiceId);
        if (inv) inv.status = "paid";
      }
      run.status = "paid";
      this.log(actor, "payment_dual_approved_exported", run.number);
    }
    this.emit();
    return run;
  }

  lockPeriod(actor: Actor, year: number, month: number, reason: string) {
    if (actor.role !== "owner") throw new Error("Only the Owner can lock a period.");
    if (!reason.trim()) throw new Error("Lock reason is required.");
    const period = this.periods.find((p) => p.year === year && p.month === month);
    if (!period) throw new Error("Period not found");
    period.locked = true;
    period.lockReason = reason;
    this.log(actor, "period_locked", `${year}-${month}: ${reason}`);
    this.emit();
  }

  unlockPeriod(actor: Actor, year: number, month: number, reason: string) {
    if (actor.role !== "owner") throw new Error("Only the Owner can unlock a period.");
    if (!reason.trim()) throw new Error("Unlock reason is required.");
    const period = this.periods.find((p) => p.year === year && p.month === month);
    if (!period) throw new Error("Period not found");
    period.locked = false;
    period.lockReason = reason;
    this.log(actor, "period_unlocked", `${year}-${month}: ${reason}`);
    this.emit();
  }

  vat201(periodCode: string) {
    const [y, m] = periodCode.split("-").map(Number);
    const rows = this.invoices
      .filter((i) => i.periodYear === y && i.periodMonth === (m ?? i.periodMonth))
      .map((i) => ({ vatAmount: i.vatAmount, total: i.total, input: true }));
    return {
      periodCode,
      ...vat201Totals(rows),
      invoiceCount: rows.length,
      missingVatFlags: this.suppliers.filter((s) => !s.vatNumber).map((s) => s.name),
    };
  }

  importFnbCsv(actor: Actor, filename: string, csvText: string) {
    this.ensureAccounting(actor);
    const parsed = parseFnbCsv(csvText);
    const created = parsed.map((row) => {
      const line: BankLine = {
        id: uid("bnk"),
        txnDate: row.txnDate,
        description: row.description,
        amount: row.amount,
        reference: row.reference,
        status: "unmatched",
        suggestedPaymentRunId: null,
      };
      const suggestion = suggestBankMatch({
        lineAmount: row.amount,
        lineReference: row.reference || row.description,
        candidates: this.paymentRuns
          .filter((p) => p.status === "paid" || p.status === "approved")
          .map((p) => ({
            id: p.id,
            amount: p.invoiceIds.reduce((s, id) => s + (this.invoices.find((i) => i.id === id)?.total ?? 0), 0),
            reference: p.number,
          })),
      });
      if (suggestion.candidateId) {
        line.status = "suggested";
        line.suggestedPaymentRunId = suggestion.candidateId;
      }
      return line;
    });
    this.bankLines.unshift(...created);
    this.log(actor, "fnb_csv_imported", `${filename} · ${created.length} rows`);
    this.emit();
    return created;
  }

  confirmBankMatch(actor: Actor, lineId: string) {
    this.ensureAccounting(actor);
    const line = this.bankLines.find((l) => l.id === lineId);
    if (!line) throw new Error("Bank line not found");
    if (!line.suggestedPaymentRunId) throw new Error("No suggested match to confirm.");
    line.status = "confirmed";
    this.log(actor, "bank_match_confirmed", line.reference || line.description);
    this.emit();
  }
}

export const accountingStore = new DepotAccountingStore();

export function accountingActorFromSession(session: {
  profile: { id: string; full_name: string; siteCode: SiteCode | null };
  role: DepotRole;
}): Actor {
  return {
    id: session.profile.id,
    name: session.profile.full_name,
    role: session.role,
    siteCode: session.profile.siteCode,
  };
}
