import type { DepotRole, SiteCode } from "@/lib/depot-demo-data";

export function canAccessAccounting(role: DepotRole) {
  return role === "owner" || role === "finance";
}

export function canApproveAsOwner(role: DepotRole) {
  return role === "owner";
}

export function canApproveAsFinance(role: DepotRole) {
  return role === "finance";
}

/** Payments always need two different people — Owner + Finance. */
export function canCompletePaymentDualApproval(params: {
  ownerApproverId: string | null;
  financeApproverId: string | null;
}) {
  if (!params.ownerApproverId || !params.financeApproverId) return false;
  return params.ownerApproverId !== params.financeApproverId;
}

export function assertDistinctApprovers(a: string, b: string) {
  if (a === b) throw new Error("Owner and Finance approvals must be two different people.");
}

export function threeWayMatch(params: {
  poQty: number;
  grnQty: number;
  invoiceQty: number;
  poUnitCost: number;
  invoiceUnitCost: number;
  qtyTolerance?: number;
  priceTolerance?: number;
}) {
  const qtyTol = params.qtyTolerance ?? 0;
  const priceTol = params.priceTolerance ?? 0.01;
  const qtyOk =
    Math.abs(params.poQty - params.grnQty) <= qtyTol &&
    Math.abs(params.grnQty - params.invoiceQty) <= qtyTol &&
    Math.abs(params.poQty - params.invoiceQty) <= qtyTol;
  const priceOk = Math.abs(params.poUnitCost - params.invoiceUnitCost) <= priceTol;
  if (qtyOk && priceOk) return { status: "matched" as const, reason: null };
  const reasons: string[] = [];
  if (!qtyOk) reasons.push(`Qty mismatch PO ${params.poQty} / GRN ${params.grnQty} / INV ${params.invoiceQty}`);
  if (!priceOk) reasons.push(`Price mismatch PO ${params.poUnitCost} vs INV ${params.invoiceUnitCost}`);
  return { status: "exception" as const, reason: reasons.join("; ") };
}

export function isInvoicePayable(params: {
  matchStatus: "unmatched" | "matched" | "exception" | "exception_approved";
}) {
  return params.matchStatus === "matched" || params.matchStatus === "exception_approved";
}

export function assertPeriodOpen(params: {
  locked: boolean;
  actorIsOwner: boolean;
  overrideReason?: string;
}) {
  if (!params.locked) return { ok: true as const, override: false };
  if (params.actorIsOwner && params.overrideReason?.trim()) {
    return { ok: true as const, override: true };
  }
  throw new Error("Period is locked. Only the Owner can post with a logged override reason.");
}

export function remittanceUsesPendingBank(params: {
  hasPendingBankChange: boolean;
}) {
  return params.hasPendingBankChange;
}

export function buildFnbBulkPaymentFile(
  lines: {
    accountName: string;
    accountNumber: string;
    branchCode: string;
    amount: number;
    reference: string;
  }[],
) {
  const header = "AccountName,AccountNumber,BranchCode,Amount,Reference";
  const rows = lines.map(
    (l) =>
      `"${l.accountName.replaceAll('"', "")}",${l.accountNumber},${l.branchCode},${l.amount.toFixed(2)},"${l.reference.replaceAll('"', "")}"`,
  );
  return [header, ...rows].join("\n");
}

export function suggestBankMatch(params: {
  lineAmount: number;
  lineReference: string;
  candidates: { id: string; amount: number; reference: string }[];
}) {
  const ref = params.lineReference.toLowerCase();
  const exact = params.candidates.find(
    (c) => Math.abs(c.amount - Math.abs(params.lineAmount)) < 0.01 && (ref.includes(c.reference.toLowerCase()) || c.reference.toLowerCase().includes(ref)),
  );
  if (exact) return { candidateId: exact.id, confidence: "high" as const };
  const amountOnly = params.candidates.find((c) => Math.abs(c.amount - Math.abs(params.lineAmount)) < 0.01);
  if (amountOnly) return { candidateId: amountOnly.id, confidence: "medium" as const };
  return { candidateId: null, confidence: "none" as const };
}

export function vat201Totals(
  invoices: { vatAmount: number; total: number; input: boolean }[],
) {
  const inputVat = invoices.filter((i) => i.input).reduce((s, i) => s + i.vatAmount, 0);
  const outputVat = invoices.filter((i) => !i.input).reduce((s, i) => s + i.vatAmount, 0);
  return {
    inputVat,
    outputVat,
    netVat: outputVat - inputVat,
  };
}

export function poNeedsSecondApprover(params: {
  requireTwo: boolean;
  approver1Id: string | null;
  approver2Id: string | null;
}) {
  if (!params.requireTwo) return Boolean(params.approver1Id);
  return Boolean(params.approver1Id && params.approver2Id && params.approver1Id !== params.approver2Id);
}

export function parseFnbCsv(text: string) {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];
  const rows = lines.slice(1);
  return rows.map((row, index) => {
    const cols = splitCsv(row);
    const txnDate = cols[0] ?? "2026-01-01";
    const description = cols[1] ?? `Line ${index + 1}`;
    const amount = Number(cols[2] ?? 0);
    const reference = cols[3] ?? "";
    return { txnDate, description, amount, reference };
  });
}

function splitCsv(line: string) {
  const out: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (const ch of line) {
    if (ch === '"') {
      inQuotes = !inQuotes;
      continue;
    }
    if (ch === "," && !inQuotes) {
      out.push(cur.trim());
      cur = "";
      continue;
    }
    cur += ch;
  }
  out.push(cur.trim());
  return out;
}

export type AccountingSite = SiteCode | "ALL";
