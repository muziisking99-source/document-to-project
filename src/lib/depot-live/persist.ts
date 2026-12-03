import { supabase } from "@/integrations/supabase/client";
import { isDepotLive } from "@/lib/depot-live/mode";
import { syncStatusStore } from "@/lib/depot-live/sync-status";
import type { SiteCode } from "@/lib/depot-demo-data";

const db = () => supabase as any;

function reportPersistError(area: string, error: unknown) {
  console.warn(`[depot-live] ${area} persist failed`, error);
  syncStatusStore.reportPersistFailure(area, error);
}

const siteIdCache = new Map<SiteCode, string>();

export async function resolveSiteId(siteCode: SiteCode): Promise<string | null> {
  if (!isDepotLive()) return null;
  const cached = siteIdCache.get(siteCode);
  if (cached) return cached;
  const { data } = await db().from("sites").select("id").eq("code", siteCode).maybeSingle();
  if (data?.id) siteIdCache.set(siteCode, data.id);
  return data?.id ?? null;
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

/** Only persist rows whose ids are real UUIDs (live mode creates UUID ids). */
function canPersistId(id: string) {
  return isUuid(id);
}

export async function persistAuditLog(entry: {
  actorId: string;
  action: string;
  recordType: string;
  recordId: string;
  siteCode: SiteCode | null;
  oldValues: Record<string, unknown> | null;
  newValues: Record<string, unknown> | null;
}) {
  if (!isDepotLive()) return;
  try {
    const siteId = entry.siteCode ? await resolveSiteId(entry.siteCode) : null;
    await db().from("audit_log").insert({
      actor_id: isUuid(entry.actorId) ? entry.actorId : null,
      action: entry.action,
      record_type: entry.recordType,
      record_id: entry.recordId,
      site_id: siteId,
      old_values: entry.oldValues,
      new_values: entry.newValues,
    });
  } catch (error) {
    reportPersistError('audit', error);
  }
}

export async function persistSchoolUpsert(school: {
  id: string;
  name: string;
  emis: string;
  area: string;
  site: SiteCode;
  learners: number;
  frequency: string;
  days: string[];
  status: string;
  contactName?: string;
  contactPhone?: string;
}) {
  if (!isDepotLive()) return;
  try {
    const siteId = await resolveSiteId(school.site);
    if (!siteId) return;
    const row: Record<string, unknown> = {
      name: school.name,
      emis: school.emis,
      area: school.area,
      site_id: siteId,
      learner_count: school.learners,
      learners: school.learners,
      frequency: school.frequency,
      delivery_days: school.days,
      status: school.status,
      contact_name: school.contactName ?? "School contact",
      contact_phone: school.contactPhone ?? "0000000000",
    };
    if (canPersistId(school.id)) row["id"] = school.id;
    await db().from("schools").upsert(row, { onConflict: "emis" });
  } catch (error) {
    reportPersistError('school', error);
  }
}

export async function persistComment(row: {
  id: string;
  recordType: string;
  recordId: string;
  body: string;
  authorId: string;
  siteCode: SiteCode | null;
  parentId: string | null;
}) {
  if (!isDepotLive() || !canPersistId(row.id)) return;
  try {
    const siteId = row.siteCode ? await resolveSiteId(row.siteCode) : null;
    await db().from("record_comments").upsert({
      id: row.id,
      record_type: row.recordType,
      record_id: row.recordId,
      body: row.body,
      author_id: isUuid(row.authorId) ? row.authorId : null,
      site_id: siteId,
      parent_id: row.parentId && canPersistId(row.parentId) ? row.parentId : null,
    });
  } catch (error) {
    reportPersistError('comment', error);
  }
}

export async function persistInboxItem(row: {
  id: string;
  userId: string;
  kind: string;
  title: string;
  body: string;
  deepLink: string;
  siteCode: SiteCode | null;
}) {
  if (!isDepotLive() || !canPersistId(row.id) || !isUuid(row.userId)) return;
  try {
    const siteId = row.siteCode ? await resolveSiteId(row.siteCode) : null;
    await db().from("inbox_notifications").insert({
      id: row.id,
      user_id: row.userId,
      kind: row.kind,
      title: row.title,
      body: row.body,
      deep_link: row.deepLink,
      site_id: siteId,
      read_at: null,
    });
  } catch (error) {
    reportPersistError('inbox', error);
  }
}

export async function persistReceivingSession(session: {
  id: string;
  site: SiteCode;
  number: string;
  supplierName: string;
  status: string;
  deliveryNotePath: string | null;
  lines: {
    id: string;
    productId: string;
    barcode: string | null;
    batchCode: string;
    expiryDate: string;
    qty: number;
  }[];
  createdBy?: string;
}) {
  if (!isDepotLive() || !canPersistId(session.id)) return;
  try {
    const siteId = await resolveSiteId(session.site);
    if (!siteId) return;
    await db().from("receiving_sessions").upsert({
      id: session.id,
      site_id: siteId,
      number: session.number,
      supplier_name: session.supplierName,
      status: session.status,
      delivery_note_path: session.deliveryNotePath,
      created_by: session.createdBy && isUuid(session.createdBy) ? session.createdBy : null,
      posted_at: session.status === "posted" ? new Date().toISOString() : null,
      updated_at: new Date().toISOString(),
    });
    for (const line of session.lines) {
      if (!canPersistId(line.productId)) continue;
      await db().from("receiving_lines").upsert(
        {
          id: canPersistId(line.id) ? line.id : undefined,
          session_id: session.id,
          product_id: line.productId,
          barcode: line.barcode,
          batch_code: line.batchCode,
          expiry_date: line.expiryDate,
          qty: line.qty,
          unit_cost: 40,
        },
        { onConflict: "session_id,product_id,expiry_date,batch_code" },
      );
    }
  } catch (error) {
    reportPersistError('receiving', error);
  }
}

export async function persistStockBatch(batch: {
  id: string;
  site: SiteCode;
  productId: string;
  batchCode: string;
  expiryDate: string | null;
  qtyOnHand: number;
  unitCost: number;
  version: number;
}) {
  if (!isDepotLive() || !canPersistId(batch.id) || !canPersistId(batch.productId)) return;
  try {
    const siteId = await resolveSiteId(batch.site);
    if (!siteId) return;
    await db().from("stock_batches").upsert({
      id: batch.id,
      site_id: siteId,
      product_id: batch.productId,
      batch_code: batch.batchCode,
      expiry_date: batch.expiryDate,
      qty_on_hand: batch.qtyOnHand,
      unit_cost: batch.unitCost,
      version: batch.version,
      updated_at: new Date().toISOString(),
    });
  } catch (error) {
    reportPersistError('batch', error);
  }
}

export async function persistMovement(movement: {
  id: string;
  site: SiteCode;
  type: "IN" | "OUT" | "ADJUST";
  reference: string;
  whoId?: string;
  lines: { productId: string; qty: number; batchId: string | null }[];
}) {
  if (!isDepotLive() || !canPersistId(movement.id)) return;
  try {
    const siteId = await resolveSiteId(movement.site);
    if (!siteId) return;
    await db().from("stock_movements").upsert({
      id: movement.id,
      site_id: siteId,
      type: movement.type,
      status: "posted",
      reference: movement.reference,
      actor_id: movement.whoId && isUuid(movement.whoId) ? movement.whoId : null,
      posted_at: new Date().toISOString(),
    });
    for (const line of movement.lines) {
      if (!canPersistId(line.productId)) continue;
      await db().from("stock_movement_lines").insert({
        movement_id: movement.id,
        product_id: line.productId,
        batch_id: line.batchId && canPersistId(line.batchId) ? line.batchId : null,
        qty: movement.type === "OUT" ? -Math.abs(line.qty) : line.qty,
      });
    }
  } catch (error) {
    reportPersistError('movement', error);
  }
}

export async function persistSchoolOrder(order: {
  id: string;
  site: SiteCode;
  schoolId: string;
  number: string;
  periodStart: string;
  periodEnd: string;
  feedingDays: number;
  learnerCount: number;
  status: string;
  shortReason: string | null;
  deliveryNotePath?: string | null;
  podPath: string | null;
  lines: {
    id: string;
    productId: string;
    qtyOrdered: number;
    qtyPicked: number;
    suggestedBatchId: string | null;
    qtyChangeReason: string | null;
  }[];
}) {
  if (!isDepotLive() || !canPersistId(order.id) || !canPersistId(order.schoolId)) return;
  try {
    const siteId = await resolveSiteId(order.site);
    if (!siteId) return;
    await db().from("school_orders").upsert({
      id: order.id,
      site_id: siteId,
      school_id: order.schoolId,
      number: order.number,
      period_start: order.periodStart,
      period_end: order.periodEnd,
      feeding_days: order.feedingDays,
      learner_count: order.learnerCount,
      status: order.status,
      short_reason: order.shortReason,
      delivery_note_path: order.deliveryNotePath ?? null,
      pod_path: order.podPath,
      dispatched_at: order.status === "dispatched" ? new Date().toISOString() : null,
      updated_at: new Date().toISOString(),
    });
    for (const line of order.lines) {
      if (!canPersistId(line.productId)) continue;
      await db().from("school_order_lines").upsert(
        {
          id: canPersistId(line.id) ? line.id : undefined,
          order_id: order.id,
          product_id: line.productId,
          qty_ordered: line.qtyOrdered,
          qty_picked: line.qtyPicked,
          qty_dispatched: order.status === "dispatched" ? line.qtyPicked : 0,
          suggested_batch_id:
            line.suggestedBatchId && canPersistId(line.suggestedBatchId) ? line.suggestedBatchId : null,
          qty_change_reason: line.qtyChangeReason,
        },
        { onConflict: "order_id,product_id" },
      );
    }
  } catch (error) {
    reportPersistError('school order', error);
  }
}

export async function persistStockTake(take: {
  id: string;
  site: SiteCode;
  number: string;
  takeType: "cycle" | "month_end";
  status: string;
  createdBy?: string;
  lines: {
    id: string;
    productId: string;
    batchId: string | null;
    systemQty: number;
    countedQty: number | null;
  }[];
}) {
  if (!isDepotLive() || !canPersistId(take.id)) return;
  try {
    const siteId = await resolveSiteId(take.site);
    if (!siteId) return;
    await db().from("stock_takes").upsert({
      id: take.id,
      site_id: siteId,
      number: take.number,
      take_type: take.takeType,
      status: take.status,
      created_by: take.createdBy && isUuid(take.createdBy) ? take.createdBy : null,
      posted_at: take.status === "posted" ? new Date().toISOString() : null,
      updated_at: new Date().toISOString(),
    });
    for (const line of take.lines) {
      if (!canPersistId(line.productId)) continue;
      await db().from("stock_take_lines").upsert(
        {
          id: canPersistId(line.id) ? line.id : undefined,
          stock_take_id: take.id,
          product_id: line.productId,
          batch_id: line.batchId && canPersistId(line.batchId) ? line.batchId : null,
          system_qty: line.systemQty,
          counted_qty: line.countedQty,
        },
        { onConflict: "stock_take_id,product_id,batch_id" },
      );
    }
  } catch (error) {
    reportPersistError('stock-take', error);
  }
}

export async function persistWorkClaim(claim: {
  claimableType: string;
  claimableId: string;
  site: SiteCode;
  claimedBy: string;
  sessionId: string;
  status: string;
  claimedAt: string;
  lastActivityAt: string;
  takeoverReason?: string;
}) {
  if (!isDepotLive() || !canPersistId(claim.claimableId) || !isUuid(claim.claimedBy)) return;
  try {
    const siteId = await resolveSiteId(claim.site);
    if (!siteId) return;
    if (claim.status === "released") {
      await db()
        .from("work_claims")
        .update({
          status: "released",
          released_at: new Date().toISOString(),
          last_activity_at: claim.lastActivityAt,
          takeover_reason: claim.takeoverReason ?? null,
        })
        .eq("claimable_type", claim.claimableType)
        .eq("claimable_id", claim.claimableId)
        .eq("status", "active");
      return;
    }
    await db().from("work_claims").upsert(
      {
        claimable_type: claim.claimableType,
        claimable_id: claim.claimableId,
        site_id: siteId,
        claimed_by: claim.claimedBy,
        session_id: claim.sessionId,
        status: claim.status,
        claimed_at: claim.claimedAt,
        last_activity_at: claim.lastActivityAt,
        takeover_reason: claim.takeoverReason ?? null,
      },
      { onConflict: "claimable_type,claimable_id,status" },
    );
  } catch (error) {
    reportPersistError('claim', error);
  }
}

export async function persistPurchaseOrder(po: {
  id: string;
  site: SiteCode;
  number: string;
  supplierId: string;
  status: string;
  requireTwo: boolean;
  approver1Id: string | null;
  approver2Id: string | null;
  createdBy: string;
  lines: { id: string; description: string; qtyOrdered: number; unitCost: number; vatRate: number }[];
}) {
  if (!isDepotLive() || !canPersistId(po.id) || !canPersistId(po.supplierId)) return;
  try {
    const siteId = await resolveSiteId(po.site);
    if (!siteId) return;
    await db().from("purchase_orders").upsert({
      id: po.id,
      site_id: siteId,
      number: po.number,
      supplier_id: po.supplierId,
      status: po.status,
      require_two: po.requireTwo,
      created_by: isUuid(po.createdBy) ? po.createdBy : null,
      updated_at: new Date().toISOString(),
    });
    for (const line of po.lines) {
      await db().from("purchase_order_lines").upsert({
        id: canPersistId(line.id) ? line.id : undefined,
        po_id: po.id,
        description: line.description,
        qty_ordered: line.qtyOrdered,
        unit_cost: line.unitCost,
        vat_rate: line.vatRate,
      });
    }
  } catch (error) {
    reportPersistError('PO', error);
  }
}

export async function persistSupplierInvoice(invoice: {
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
  matchStatus: string;
  exceptionReason: string | null;
  attachmentPath: string | null;
  status: string;
  periodYear: number;
  periodMonth: number;
  lines: {
    id: string;
    description: string;
    qty: number;
    unitCost: number;
    vatRate: number;
    poQty: number;
    grnQty: number;
  }[];
}) {
  if (!isDepotLive() || !canPersistId(invoice.id) || !canPersistId(invoice.supplierId)) return;
  try {
    const siteId = await resolveSiteId(invoice.site);
    if (!siteId) return;
    await db().from("supplier_invoices").upsert({
      id: invoice.id,
      site_id: siteId,
      supplier_id: invoice.supplierId,
      po_id: invoice.poId && canPersistId(invoice.poId) ? invoice.poId : null,
      grn_id: invoice.grnId && canPersistId(invoice.grnId) ? invoice.grnId : null,
      number: invoice.number,
      invoice_date: invoice.invoiceDate,
      subtotal: invoice.subtotal,
      vat_amount: invoice.vatAmount,
      total: invoice.total,
      match_status: invoice.matchStatus,
      exception_reason: invoice.exceptionReason,
      attachment_path: invoice.attachmentPath,
      status: invoice.status,
      period_year: invoice.periodYear,
      period_month: invoice.periodMonth,
      updated_at: new Date().toISOString(),
    });
    for (const line of invoice.lines) {
      await db().from("supplier_invoice_lines").upsert({
        id: canPersistId(line.id) ? line.id : undefined,
        invoice_id: invoice.id,
        description: line.description,
        qty: line.qty,
        unit_cost: line.unitCost,
        vat_rate: line.vatRate,
        po_qty: line.poQty,
        grn_qty: line.grnQty,
      });
    }
  } catch (error) {
    reportPersistError('invoice', error);
  }
}

export async function persistPaymentRun(run: {
  id: string;
  number: string;
  status: string;
  ownerApproverId: string | null;
  financeApproverId: string | null;
  invoiceIds: string[];
  /** Invoice id → amount. Required for live persist (DB rejects amount <= 0). */
  lineAmounts?: Record<string, number>;
  attachmentPath: string | null;
  fnbExport: string | null;
  remittanceBlockedReason: string | null;
}) {
  if (!isDepotLive() || !canPersistId(run.id)) return;
  try {
    await db().from("payment_runs").upsert({
      id: run.id,
      number: run.number,
      status: run.status,
      owner_approver_id: run.ownerApproverId && isUuid(run.ownerApproverId) ? run.ownerApproverId : null,
      finance_approver_id: run.financeApproverId && isUuid(run.financeApproverId) ? run.financeApproverId : null,
      attachment_path: run.attachmentPath,
      fnb_export_path: run.fnbExport ? `inline:${run.number}.csv` : null,
      remittance_blocked_reason: run.remittanceBlockedReason,
      updated_at: new Date().toISOString(),
    });
    for (const invoiceId of run.invoiceIds) {
      if (!canPersistId(invoiceId)) continue;
      const amount = run.lineAmounts?.[invoiceId] ?? 0;
      if (amount <= 0) continue;
      await db().from("payment_run_lines").upsert(
        {
          payment_run_id: run.id,
          invoice_id: invoiceId,
          amount,
        },
        { onConflict: "payment_run_id,invoice_id" },
      );
    }
  } catch (error) {
    reportPersistError('payment run', error);
  }
}

export async function persistBankStatement(params: {
  id: string;
  filename: string;
  importedBy?: string;
  lines: {
    id: string;
    txnDate: string;
    description: string;
    amount: number;
    reference: string;
    status: string;
    suggestedPaymentRunId: string | null;
  }[];
}) {
  if (!isDepotLive() || !canPersistId(params.id)) return;
  try {
    await db().from("bank_statements").upsert({
      id: params.id,
      filename: params.filename,
      row_count: params.lines.length,
      imported_by: params.importedBy && isUuid(params.importedBy) ? params.importedBy : null,
      imported_at: new Date().toISOString(),
    });
    for (const line of params.lines) {
      if (!canPersistId(line.id)) continue;
      await db().from("bank_statement_lines").upsert({
        id: line.id,
        statement_id: params.id,
        txn_date: line.txnDate,
        description: line.description,
        amount: line.amount,
        reference: line.reference || null,
        status: line.status,
        matched_payment_run_id:
          line.suggestedPaymentRunId && canPersistId(line.suggestedPaymentRunId)
            ? line.suggestedPaymentRunId
            : null,
      });
    }
  } catch (error) {
    reportPersistError('bank statement', error);
  }
}

export async function persistBankLineMatch(line: {
  id: string;
  status: string;
  suggestedPaymentRunId: string | null;
  confirmedBy?: string;
}) {
  if (!isDepotLive() || !canPersistId(line.id)) return;
  try {
    await db()
      .from("bank_statement_lines")
      .update({
        status: line.status,
        matched_payment_run_id:
          line.suggestedPaymentRunId && canPersistId(line.suggestedPaymentRunId)
            ? line.suggestedPaymentRunId
            : null,
        confirmed_by: line.confirmedBy && isUuid(line.confirmedBy) ? line.confirmedBy : null,
        confirmed_at: line.status === "confirmed" ? new Date().toISOString() : null,
      })
      .eq("id", line.id);
  } catch (error) {
    reportPersistError('bank line match', error);
  }
}

export async function persistBarcodeMapping(params: {
  barcode: string;
  productId: string;
  site?: SiteCode;
  createdBy?: string;
}) {
  if (!isDepotLive() || !canPersistId(params.productId)) return;
  try {
    const siteId = params.site ? await resolveSiteId(params.site) : null;
    await db().from("product_barcodes").upsert(
      {
        barcode: params.barcode,
        product_id: params.productId,
        site_id: siteId,
        created_by: params.createdBy && isUuid(params.createdBy) ? params.createdBy : null,
      },
      { onConflict: "barcode" },
    );
  } catch (error) {
    reportPersistError('barcode mapping', error);
  }
}

export async function persistUnmappedBarcode(row: {
  id: string;
  code: string;
  site: SiteCode;
  scannedAt: string;
  receipt: string;
  scannedBy?: string;
}) {
  if (!isDepotLive() || !canPersistId(row.id)) return;
  try {
    const siteId = await resolveSiteId(row.site);
    if (!siteId) return;
    await db().from("unmapped_barcodes").upsert({
      id: row.id,
      code: row.code,
      site_id: siteId,
      scanned_at: row.scannedAt,
      scanned_by: row.scannedBy && isUuid(row.scannedBy) ? row.scannedBy : null,
      grn_id: row.receipt && canPersistId(row.receipt) ? row.receipt : null,
    });
  } catch (error) {
    reportPersistError('unmapped barcode', error);
  }
}

export async function resolveUnmappedBarcode(params: {
  id: string;
  productId: string;
}) {
  if (!isDepotLive() || !canPersistId(params.id) || !canPersistId(params.productId)) return;
  try {
    await db()
      .from("unmapped_barcodes")
      .update({
        resolved_at: new Date().toISOString(),
        resolved_product_id: params.productId,
      })
      .eq("id", params.id);
  } catch (error) {
    reportPersistError("unmapped barcode resolve", error);
  }
}

export async function persistExpense(expense: {
  id: string;
  site: SiteCode;
  number: string;
  expenseDate: string;
  category: string;
  accountCode: string;
  description: string;
  supplierName: string | null;
  subtotal: number;
  vatAmount: number;
  total: number;
  vatRate: number;
  attachmentPath: string | null;
  status: string;
  periodYear: number;
  periodMonth: number;
  createdBy?: string;
}) {
  if (!isDepotLive() || !canPersistId(expense.id)) return;
  try {
    const siteId = await resolveSiteId(expense.site);
    if (!siteId) return;
    await db().from("expenses").upsert({
      id: expense.id,
      site_id: siteId,
      number: expense.number,
      expense_date: expense.expenseDate,
      category: expense.category,
      account_code: expense.accountCode,
      description: expense.description,
      supplier_name: expense.supplierName,
      subtotal: expense.subtotal,
      vat_amount: expense.vatAmount,
      total: expense.total,
      vat_rate: expense.vatRate,
      attachment_path: expense.attachmentPath,
      status: expense.status,
      period_year: expense.periodYear,
      period_month: expense.periodMonth,
      created_by: expense.createdBy && isUuid(expense.createdBy) ? expense.createdBy : null,
      updated_at: new Date().toISOString(),
    });
  } catch (error) {
    reportPersistError('expense', error);
  }
}

export async function persistDoeClaim(claim: {
  id: string;
  site: SiteCode;
  schoolId: string | null;
  schoolOrderId: string | null;
  number: string;
  claimDate: string;
  dueDate: string | null;
  description: string;
  learnerCount: number | null;
  feedingDays: number | null;
  ratePerLearnerDay: number;
  subtotal: number;
  vatAmount: number;
  total: number;
  amountReceived: number;
  status: string;
  attachmentPath: string | null;
  createdBy?: string;
}) {
  if (!isDepotLive() || !canPersistId(claim.id)) return;
  try {
    const siteId = await resolveSiteId(claim.site);
    if (!siteId) return;
    await db().from("doe_claims").upsert({
      id: claim.id,
      site_id: siteId,
      school_id: claim.schoolId && canPersistId(claim.schoolId) ? claim.schoolId : null,
      school_order_id: claim.schoolOrderId && canPersistId(claim.schoolOrderId) ? claim.schoolOrderId : null,
      number: claim.number,
      claim_date: claim.claimDate,
      due_date: claim.dueDate,
      description: claim.description,
      learner_count: claim.learnerCount,
      feeding_days: claim.feedingDays,
      rate_per_learner_day: claim.ratePerLearnerDay,
      subtotal: claim.subtotal,
      vat_amount: claim.vatAmount,
      total: claim.total,
      amount_received: claim.amountReceived,
      status: claim.status,
      attachment_path: claim.attachmentPath,
      created_by: claim.createdBy && isUuid(claim.createdBy) ? claim.createdBy : null,
      updated_at: new Date().toISOString(),
    });
  } catch (error) {
    reportPersistError('DOE claim', error);
  }
}

export async function persistDoeReceipt(receipt: {
  id: string;
  claimId: string;
  receiptDate: string;
  amount: number;
  reference: string | null;
  createdBy?: string;
}) {
  if (!isDepotLive() || !canPersistId(receipt.id) || !canPersistId(receipt.claimId)) return;
  try {
    await db().from("doe_receipts").insert({
      id: receipt.id,
      claim_id: receipt.claimId,
      receipt_date: receipt.receiptDate,
      amount: receipt.amount,
      reference: receipt.reference,
      created_by: receipt.createdBy && isUuid(receipt.createdBy) ? receipt.createdBy : null,
    });
  } catch (error) {
    reportPersistError('DOE receipt', error);
  }
}

export async function persistJournal(entry: {
  id: string;
  site: SiteCode | null;
  number: string;
  entryDate: string;
  memo: string;
  status: string;
  createdBy?: string;
  lines: { accountCode: string; description: string; debit: number; credit: number }[];
}) {
  if (!isDepotLive() || !canPersistId(entry.id)) return;
  try {
    const siteId = entry.site ? await resolveSiteId(entry.site) : null;
    await db().from("journal_entries").upsert({
      id: entry.id,
      site_id: siteId,
      number: entry.number,
      entry_date: entry.entryDate,
      memo: entry.memo,
      status: entry.status,
      created_by: entry.createdBy && isUuid(entry.createdBy) ? entry.createdBy : null,
    });
    await db().from("journal_lines").delete().eq("journal_id", entry.id);
    for (const line of entry.lines) {
      await db().from("journal_lines").insert({
        journal_id: entry.id,
        account_code: line.accountCode,
        description: line.description,
        debit: line.debit,
        credit: line.credit,
      });
    }
  } catch (error) {
    reportPersistError('journal', error);
  }
}

export async function persistStaffInvite(invite: {
  id: string;
  email: string | null;
  phone: string | null;
  fullName: string;
  role: string;
  site: SiteCode | null;
  status: string;
  invitedBy?: string;
}) {
  if (!isDepotLive() || !canPersistId(invite.id)) return;
  try {
    const siteId = invite.site ? await resolveSiteId(invite.site) : null;
    await db().from("staff_invites").upsert({
      id: invite.id,
      email: invite.email,
      phone: invite.phone,
      full_name: invite.fullName,
      role: invite.role,
      site_id: siteId,
      status: invite.status,
      invited_by: invite.invitedBy && isUuid(invite.invitedBy) ? invite.invitedBy : null,
    });
  } catch (error) {
    reportPersistError('invite', error);
  }
}

export async function persistOutboundMessage(row: {
  id: string;
  channel: "whatsapp" | "email";
  toAddress: string;
  subject: string | null;
  body: string;
  alertType: string;
  site: SiteCode | null;
  status: "queued" | "sent" | "failed";
  error?: string | null;
}) {
  if (!isDepotLive() || !canPersistId(row.id)) return;
  try {
    const siteId = row.site ? await resolveSiteId(row.site) : null;
    await db().from("outbound_messages").upsert({
      id: row.id,
      channel: row.channel,
      to_address: row.toAddress,
      subject: row.subject,
      body: row.body,
      alert_type: row.alertType,
      site_id: siteId,
      status: row.status,
      error: row.error ?? null,
    });
  } catch (error) {
    reportPersistError('outbound', error);
  }
}

export async function persistSupplier(supplier: {
  id: string;
  name: string;
  vatNumber: string;
  bankName: string;
  branchCode: string;
  accountNumber: string;
  accountName: string;
  status: string;
}) {
  if (!isDepotLive() || !canPersistId(supplier.id)) return;
  try {
    await db().from("suppliers").upsert({
      id: supplier.id,
      name: supplier.name,
      vat_number: supplier.vatNumber,
      bank_name: supplier.bankName,
      branch_code: supplier.branchCode,
      account_number: supplier.accountNumber,
      account_name: supplier.accountName,
      status: supplier.status,
    });
  } catch (error) {
    reportPersistError('supplier', error);
  }
}

export async function persistProduct(product: {
  id: string;
  sku: string;
  name: string;
  category: string;
  unit: string;
  packSize: number;
  rationPerLearnerPerDay: number;
  vatStatus: string;
  trackExpiry: boolean;
  reorderBySite: Record<SiteCode, number>;
  disabledAtSite: Record<SiteCode, boolean>;
}) {
  if (!isDepotLive() || !canPersistId(product.id)) return;
  try {
    await db().from("products").upsert({
      id: product.id,
      code: product.sku,
      name: product.name,
      category: product.category,
      unit: product.unit,
      pack_size: product.packSize,
      ration_per_learner_per_day: product.rationPerLearnerPerDay,
      vat_status: product.vatStatus,
      track_expiry: product.trackExpiry,
    });
    for (const site of ["EL", "PE"] as SiteCode[]) {
      const siteId = await resolveSiteId(site);
      if (!siteId) continue;
      await db().from("product_site_settings").upsert(
        {
          product_id: product.id,
          site_id: siteId,
          reorder_point: product.reorderBySite[site],
          disabled_at_site: product.disabledAtSite[site],
        },
        { onConflict: "product_id,site_id" },
      );
    }
  } catch (error) {
    reportPersistError('product', error);
  }
}
