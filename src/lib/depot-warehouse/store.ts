import { DEMO_PRODUCTS, DEMO_SCHOOLS, type DemoSchool, type DepotRole, type SiteCode } from "@/lib/depot-demo-data";
import {
  applyDispatchToBatches,
  assertSiteIsolation,
  buildBackOrderLines,
  calculateOrderQty,
  canApproveShortPick,
  canChangeOrderQty,
  canClaimWork,
  canManageSchools,
  canTakeOverClaim,
  countFeedingDays,
  deliveryDaysToWeekdays,
  isClaimStale,
  isDuplicateScan,
  suggestFifoBatch,
} from "@/lib/depot-warehouse/rules";
import { depotId } from "@/lib/depot-live/ids";
import {
  persistAuditLog,
  persistBarcodeMapping,
  persistMovement,
  persistReceivingSession,
  persistSchoolOrder,
  persistSchoolUpsert,
  persistStockBatch,
  persistStockTake,
  persistUnmappedBarcode,
  persistWorkClaim,
  persistProduct,
  resolveUnmappedBarcode,
} from "@/lib/depot-live/persist";

export type ProductRecord = {
  id: string;
  sku: string;
  name: string;
  category: string;
  unit: string;
  packSize: number;
  rationPerLearnerPerDay: number;
  vatStatus: "standard" | "zero" | "exempt";
  trackExpiry: boolean;
  reorderBySite: Record<SiteCode, number>;
  disabledAtSite: Record<SiteCode, boolean>;
};

export type BatchRecord = {
  id: string;
  site: SiteCode;
  productId: string;
  batchCode: string;
  expiryDate: string | null;
  qtyOnHand: number;
  unitCost: number;
  version: number;
};

export type ReceivingLine = {
  id: string;
  productId: string;
  barcode: string | null;
  batchCode: string;
  expiryDate: string;
  qty: number;
  scanIds: string[];
};

export type ReceivingSession = {
  id: string;
  site: SiteCode;
  number: string;
  supplierName: string;
  status: "open" | "in_progress" | "posted";
  lines: ReceivingLine[];
  deliveryNotePath: string | null;
};

export type OrderLine = {
  id: string;
  productId: string;
  qtyOrdered: number;
  qtyPicked: number;
  suggestedBatchId: string | null;
  qtyChangeReason: string | null;
};

export type SchoolOrder = {
  id: string;
  site: SiteCode;
  schoolId: string;
  schoolName: string;
  number: string;
  periodStart: string;
  periodEnd: string;
  feedingDays: number;
  learnerCount: number;
  status: "draft" | "ready" | "picking" | "short_pending" | "dispatched";
  lines: OrderLine[];
  shortReason: string | null;
  shortRequestedBy: string | null;
  deliveryNoteHtml: string | null;
  podPath: string | null;
  audit: { at: string; action: string; who: string }[];
};

export type WorkClaim = {
  claimableType: "receiving" | "picking" | "stock_take";
  claimableId: string;
  site: SiteCode;
  claimedBy: string;
  claimedByName: string;
  sessionId: string;
  status: "active" | "idle" | "released";
  claimedAt: string;
  lastActivityAt: string;
  takeoverReason?: string;
};

export type AuditEntry = {
  id: string;
  occurredAt: string;
  actorId: string;
  actorName: string;
  action: string;
  recordType: string;
  recordId: string;
  site: SiteCode | null;
  oldValues: Record<string, unknown> | null;
  newValues: Record<string, unknown> | null;
};

export type StockTake = {
  id: string;
  site: SiteCode;
  number: string;
  takeType: "cycle" | "month_end";
  status: "open" | "counting" | "variance_pending" | "posted";
  countedBy: string | null;
  lines: {
    id: string;
    productId: string;
    batchId: string | null;
    systemQty: number;
    countedQty: number | null;
  }[];
};

export type UnmappedBarcode = {
  id: string;
  code: string;
  site: SiteCode;
  scannedAt: string;
  receipt: string;
};

export type Movement = {
  id: string;
  site: SiteCode;
  type: "IN" | "OUT" | "ADJUST";
  reference: string;
  at: string;
  who: string;
  lines: { productId: string; qty: number; batchId: string | null }[];
};

export type BackOrder = {
  id: string;
  site: SiteCode;
  schoolId: string;
  sourceOrderId: string;
  lines: { productId: string; qty: number }[];
};

type Actor = { id: string; name: string; role: DepotRole; siteCode: SiteCode | null; sessionId: string };

const HOLIDAYS_2026 = [
  "2026-01-01",
  "2026-03-21",
  "2026-04-10",
  "2026-04-13",
  "2026-04-27",
  "2026-05-01",
  "2026-06-16",
  "2026-08-09",
  "2026-09-24",
  "2026-12-16",
  "2026-12-25",
  "2026-12-26",
];

function uid(prefix: string) {
  return depotId(prefix);
}

function nowIso() {
  return new Date().toISOString();
}

function createSeedProducts(): ProductRecord[] {
  return DEMO_PRODUCTS.map((p, i) => ({
    id: `prod-${i + 1}`,
    sku: p.sku,
    name: p.name,
    category: p.category,
    unit: p.unit,
    packSize: p.packSize,
    rationPerLearnerPerDay: p.ration,
    vatStatus: p.vatStatus,
    trackExpiry: p.category !== "Bakery",
    reorderBySite: { EL: p.reorderEL, PE: p.reorderPE },
    disabledAtSite: { EL: false, PE: false },
  }));
}

function createSeedBatches(products: ProductRecord[]): BatchRecord[] {
  const out: BatchRecord[] = [];
  for (const site of ["EL", "PE"] as SiteCode[]) {
    for (const product of products) {
      out.push({
        id: uid("batch"),
        site,
        productId: product.id,
        batchCode: `${site}-${product.sku}-A`,
        expiryDate: "2027-06-30",
        qtyOnHand: site === "EL" ? 80 : 60,
        unitCost: 42,
        version: 1,
      });
      out.push({
        id: uid("batch"),
        site,
        productId: product.id,
        batchCode: `${site}-${product.sku}-B`,
        expiryDate: "2027-09-30",
        qtyOnHand: site === "EL" ? 40 : 30,
        unitCost: 44,
        version: 1,
      });
    }
  }
  return out;
}

class DepotWarehouseStore {
  products = createSeedProducts();
  batches = createSeedBatches(this.products);
  schools: DemoSchool[] = DEMO_SCHOOLS.map((s) => ({
    ...s,
    days: [...s.days],
    history: s.history.map((h) => ({ ...h })),
  }));
  receiving: ReceivingSession[] = [];
  orders: SchoolOrder[] = [];
  claims: WorkClaim[] = [];
  stockTakes: StockTake[] = [];
  unmapped: UnmappedBarcode[] = [
    { id: uid("unmap"), code: "EX-EL-00482", site: "EL", scannedAt: nowIso(), receipt: "GRN-EL-019" },
    { id: uid("unmap"), code: "EX-PE-00211", site: "PE", scannedAt: nowIso(), receipt: "GRN-PE-014" },
  ];
  movements: Movement[] = [];
  backOrders: BackOrder[] = [];
  auditLog: AuditEntry[] = [];
  barcodeMap = new Map<string, string>(
    this.products.flatMap((p) => [
      [`BC-${p.sku}`, p.id],
      [p.sku, p.id],
    ]),
  );
  private lastScan: { scanId: string; barcode: string; at: number } | null = null;
  private listeners = new Set<() => void>();
  private version = 0;

  getVersion = () => this.version;

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  private emit() {
    this.version += 1;
    this.listeners.forEach((fn) => fn());
  }

  private appendAudit(entry: Omit<AuditEntry, "id" | "occurredAt">) {
    const row: AuditEntry = {
      id: uid("aud"),
      occurredAt: nowIso(),
      ...entry,
    };
    this.auditLog.unshift(row);
    void persistAuditLog({
      actorId: entry.actorId.startsWith("user-") ? entry.actorId : entry.actorId,
      action: entry.action,
      recordType: entry.recordType,
      recordId: entry.recordId,
      siteCode: entry.site,
      oldValues: entry.oldValues,
      newValues: { ...(entry.newValues ?? {}), actorName: entry.actorName },
    });
    return row;
  }

  hydrateSchools(schools: DemoSchool[]) {
    this.schools = schools.map((s) => ({ ...s, days: [...s.days], history: s.history.map((h) => ({ ...h })) }));
    this.emit();
  }

  hydrateProducts(products: ProductRecord[]) {
    this.products = products;
    this.emit();
  }

  hydrateBarcodes(pairs: [string, string][]) {
    this.barcodeMap = new Map(pairs);
    this.emit();
  }

  hydrateUnmapped(rows: UnmappedBarcode[]) {
    this.unmapped = rows;
    this.emit();
  }

  hydrateBatches(batches: BatchRecord[]) {
    this.batches = batches;
    this.emit();
  }

  hydrateReceiving(sessions: ReceivingSession[]) {
    this.receiving = sessions;
    this.emit();
  }

  hydrateOrders(orders: SchoolOrder[]) {
    this.orders = orders;
    this.emit();
  }

  hydrateStockTakes(takes: StockTake[]) {
    this.stockTakes = takes;
    this.emit();
  }

  hydrateMovements(movements: Movement[]) {
    this.movements = movements;
    this.emit();
  }

  hydrateClaims(claims: WorkClaim[]) {
    this.claims = claims;
    this.emit();
  }

  /** Bulk learner CSV: EMIS,learners[,term] */
  importLearnerCsv(actor: Actor, csvText: string, defaultTerm = `Term update · ${new Date().toLocaleDateString("en-ZA")}`) {
    if (!canManageSchools(actor.role)) throw new Error("Only Owner or Site Admin can import learner counts.");
    const lines = csvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    let updated = 0;
    for (const line of lines) {
      if (/^emis/i.test(line)) continue;
      const [emis, learnersRaw, term] = line.split(",").map((c) => c.trim());
      const school = this.schools.find((s) => s.emis === emis);
      if (!school) continue;
      this.ensureSite(actor, school.site);
      const learners = Number(learnersRaw);
      if (!learners || learners <= 0) continue;
      if (school.learners !== learners) {
        school.history.unshift({
          term: term || defaultTerm,
          count: learners,
          changedBy: actor.name,
          date: new Date().toLocaleDateString("en-ZA"),
        });
        school.learners = learners;
        void persistSchoolUpsert(school);
        updated += 1;
      }
    }
    this.appendAudit({
      actorId: actor.id,
      actorName: actor.name,
      action: "learner_csv_import",
      recordType: "school",
      recordId: "bulk",
      site: actor.siteCode,
      oldValues: null,
      newValues: { updated },
    });
    this.emit();
    return updated;
  }

  refreshClaimActivity(type: WorkClaim["claimableType"], id: string) {
    const claim = this.claims.find((c) => c.claimableType === type && c.claimableId === id && c.status === "active");
    if (claim) {
      claim.lastActivityAt = nowIso();
      if (claim.status === "idle") claim.status = "active";
    }
  }

  markStaleClaims(timeoutMinutes = 15) {
    let changed = false;
    for (const claim of this.claims) {
      if (claim.status === "active" && isClaimStale(claim.lastActivityAt, timeoutMinutes)) {
        claim.status = "idle";
        changed = true;
      }
    }
    if (changed) this.emit();
  }

  private ensureSite(actor: Actor, site: SiteCode) {
    const ok = assertSiteIsolation(actor.siteCode, site, actor.role === "owner" || actor.role === "finance");
    if (!ok) throw new Error("You cannot access the other warehouse.");
  }

  stockForSite(site: SiteCode | "ALL") {
    return this.batches
      .filter((b) => site === "ALL" || b.site === site)
      .map((b) => {
        const product = this.products.find((p) => p.id === b.productId)!;
        return { ...b, product };
      });
  }

  createReceiving(actor: Actor, site: SiteCode, supplierName: string) {
    this.ensureSite(actor, site);
    if (actor.role === "finance") throw new Error("Finance cannot receive stock.");
    const n = this.receiving.filter((r) => r.site === site).length + 1;
    const session: ReceivingSession = {
      id: uid("grn"),
      site,
      number: `GRN-${site}-${String(n).padStart(4, "0")}`,
      supplierName,
      status: "open",
      lines: [],
      deliveryNotePath: null,
    };
    this.receiving.unshift(session);
    void persistReceivingSession({ ...session, createdBy: actor.id });
    this.emit();
    return session;
  }

  claim(actor: Actor, type: WorkClaim["claimableType"], id: string, site: SiteCode, takeoverReason?: string) {
    this.ensureSite(actor, site);
    this.markStaleClaims();
    const existing =
      this.claims.find((c) => c.claimableType === type && c.claimableId === id && (c.status === "active" || c.status === "idle")) ??
      null;
    const decision = canClaimWork({
      existingClaim: existing,
      actorId: actor.id,
      actorSessionId: actor.sessionId,
      actorCanTakeOver: canTakeOverClaim(actor.role),
    });
    if (!decision.ok) throw new Error(decision.reason);
    if (decision.mode === "takeover" && existing) {
      if (!takeoverReason?.trim()) throw new Error("Take-over needs a reason.");
      existing.status = "released";
      existing.takeoverReason = takeoverReason;
      this.appendAudit({
        actorId: actor.id,
        actorName: actor.name,
        action: "claim_takeover",
        recordType: type,
        recordId: id,
        site,
        oldValues: { claimedBy: existing.claimedBy, sessionId: existing.sessionId },
        newValues: { claimedBy: actor.id, reason: takeoverReason },
      });
    }
    if (decision.mode !== "same") {
      this.claims.push({
        claimableType: type,
        claimableId: id,
        site,
        claimedBy: actor.id,
        claimedByName: actor.name,
        sessionId: actor.sessionId,
        status: "active",
        claimedAt: nowIso(),
        lastActivityAt: nowIso(),
        takeoverReason: decision.mode === "takeover" ? takeoverReason : undefined,
      });
      if (decision.mode === "new") {
        this.appendAudit({
          actorId: actor.id,
          actorName: actor.name,
          action: "claim_start",
          recordType: type,
          recordId: id,
          site,
          oldValues: null,
          newValues: { claimedBy: actor.id },
        });
      }
    } else if (existing) {
      existing.lastActivityAt = nowIso();
      existing.status = "active";
    }
    const active = this.claims.find((c) => c.claimableType === type && c.claimableId === id && c.status === "active");
    if (active) void persistWorkClaim(active);
    this.emit();
  }

  releaseClaim(actor: Actor, type: WorkClaim["claimableType"], id: string, reason: string) {
    if (!canTakeOverClaim(actor.role) && !this.claims.some((c) => c.claimableType === type && c.claimableId === id && c.claimedBy === actor.id && c.status === "active")) {
      throw new Error("Only the claim holder or a supervisor can release this claim.");
    }
    if (!reason.trim()) throw new Error("Release needs a reason.");
    const claim = this.claims.find((c) => c.claimableType === type && c.claimableId === id && (c.status === "active" || c.status === "idle"));
    if (!claim) throw new Error("No active claim to release.");
    this.ensureSite(actor, claim.site);
    if (claim.claimedBy !== actor.id && !canTakeOverClaim(actor.role)) {
      throw new Error("Only the claim holder or a supervisor can release this claim.");
    }
    claim.status = "released";
    void persistWorkClaim({ ...claim, takeoverReason: reason });
    this.appendAudit({
      actorId: actor.id,
      actorName: actor.name,
      action: "claim_release",
      recordType: type,
      recordId: id,
      site: claim.site,
      oldValues: { claimedBy: claim.claimedBy },
      newValues: { reason },
    });
    this.emit();
  }

  attachReceivingDeliveryNote(actor: Actor, sessionId: string, path: string) {
    const session = this.receiving.find((r) => r.id === sessionId);
    if (!session) throw new Error("Receiving session not found");
    this.ensureSite(actor, session.site);
    session.deliveryNotePath = path;
    this.appendAudit({
      actorId: actor.id,
      actorName: actor.name,
      action: "receiving_delivery_note",
      recordType: "receiving_session",
      recordId: sessionId,
      site: session.site,
      oldValues: null,
      newValues: { path },
    });
    void persistReceivingSession({ ...session, createdBy: actor.id });
    this.emit();
  }

  upsertSchool(
    actor: Actor,
    input: {
      id?: string;
      name: string;
      emis: string;
      area: string;
      site: SiteCode;
      learners: number;
      frequency: DemoSchool["frequency"];
      days: string[];
      contactName?: string;
      contactPhone?: string;
    },
  ) {
    if (!canManageSchools(actor.role)) throw new Error("Only Owner or Site Admin can manage schools.");
    this.ensureSite(actor, input.site);
    if (actor.role === "site_admin" && actor.siteCode !== input.site) {
      throw new Error("Site Admins can only manage schools for their warehouse.");
    }
    if (!input.name.trim() || !input.emis.trim() || input.learners <= 0 || input.days.length === 0) {
      throw new Error("Name, EMIS, learners and delivery days are required.");
    }
    const existing = input.id ? this.schools.find((s) => s.id === input.id) : this.schools.find((s) => s.emis === input.emis);
    if (existing && !input.id && existing.emis === input.emis) {
      throw new Error("EMIS already exists — edit the school instead of creating a duplicate.");
    }
    if (existing) {
      const old = { ...existing, days: [...existing.days] };
      if (existing.site !== input.site) {
        throw new Error("Changing a school’s site is blocked after setup (Owner override is Phase 3).");
      }
      existing.name = input.name;
      existing.area = input.area;
      existing.frequency = input.frequency;
      existing.days = [...input.days];
      if (existing.learners !== input.learners) {
        existing.history.unshift({
          term: `Update · ${new Date().toLocaleDateString("en-ZA")}`,
          count: input.learners,
          changedBy: actor.name,
          date: new Date().toLocaleDateString("en-ZA"),
        });
        existing.learners = input.learners;
      }
      this.appendAudit({
        actorId: actor.id,
        actorName: actor.name,
        action: "school_update",
        recordType: "school",
        recordId: existing.id,
        site: existing.site,
        oldValues: { name: old.name, learners: old.learners, days: old.days },
        newValues: { name: existing.name, learners: existing.learners, days: existing.days },
      });
      void persistSchoolUpsert(existing);
      this.emit();
      return existing;
    }
    const school: DemoSchool = {
      id: uid("school"),
      name: input.name,
      emis: input.emis,
      area: input.area,
      site: input.site,
      learners: input.learners,
      frequency: input.frequency,
      days: [...input.days],
      status: "active",
      history: [
        {
          term: `Created · ${new Date().toLocaleDateString("en-ZA")}`,
          count: input.learners,
          changedBy: actor.name,
          date: new Date().toLocaleDateString("en-ZA"),
        },
      ],
    };
    this.schools.unshift(school);
    this.appendAudit({
      actorId: actor.id,
      actorName: actor.name,
      action: "school_create",
      recordType: "school",
      recordId: school.id,
      site: school.site,
      oldValues: null,
      newValues: { name: school.name, emis: school.emis, learners: school.learners },
    });
    void persistSchoolUpsert(school);
    this.emit();
    return school;
  }

  setSchoolStatus(actor: Actor, schoolId: string, status: "active" | "disabled") {
    if (!canManageSchools(actor.role)) throw new Error("Only Owner or Site Admin can disable schools.");
    const school = this.schools.find((s) => s.id === schoolId);
    if (!school) throw new Error("School not found");
    this.ensureSite(actor, school.site);
    const old = school.status;
    school.status = status;
    this.appendAudit({
      actorId: actor.id,
      actorName: actor.name,
      action: status === "disabled" ? "school_disable" : "school_enable",
      recordType: "school",
      recordId: school.id,
      site: school.site,
      oldValues: { status: old },
      newValues: { status },
    });
    this.emit();
  }

  private requireClaim(actor: Actor, type: WorkClaim["claimableType"], id: string) {
    const claim = this.claims.find((c) => c.claimableType === type && c.claimableId === id && c.status === "active");
    if (!claim) throw new Error("Claim this work before scanning.");
    if (claim.claimedBy !== actor.id || claim.sessionId !== actor.sessionId) {
      throw new Error(`In progress by ${claim.claimedByName}`);
    }
  }

  scanReceive(actor: Actor, sessionId: string, barcode: string, expiryDate: string, qty = 1) {
    const session = this.receiving.find((r) => r.id === sessionId);
    if (!session) throw new Error("Receiving session not found");
    this.ensureSite(actor, session.site);
    this.requireClaim(actor, "receiving", sessionId);

    const scanId = crypto.randomUUID();
    if (
      isDuplicateScan({
        lastScanId: this.lastScan?.scanId ?? null,
        lastBarcode: this.lastScan?.barcode ?? null,
        lastAt: this.lastScan?.at ?? null,
        scanId,
        barcode,
      })
    ) {
      return { ignored: true as const, reason: "duplicate" as const };
    }

    // Treat rapid re-entry of same barcode as double-read using wall clock after first accepted.
    const productId = this.barcodeMap.get(barcode);
    if (!productId) {
      const unmapped = {
        id: uid("unmap"),
        code: barcode,
        site: session.site,
        scannedAt: nowIso(),
        receipt: session.id,
      };
      this.unmapped.unshift(unmapped);
      void persistUnmappedBarcode({ ...unmapped, scannedBy: actor.id });
      this.lastScan = { scanId, barcode, at: Date.now() };
      this.emit();
      return { ignored: false as const, unknown: true as const };
    }

    const existing = session.lines.find(
      (l) => l.productId === productId && l.expiryDate === expiryDate,
    );
    if (existing) {
      existing.qty += qty;
      existing.scanIds.push(scanId);
    } else {
      session.lines.push({
        id: uid("rline"),
        productId,
        barcode,
        batchCode: `${session.site}-${expiryDate}`,
        expiryDate,
        qty,
        scanIds: [scanId],
      });
    }
    session.status = "in_progress";
    this.refreshClaimActivity("receiving", sessionId);
    this.lastScan = { scanId, barcode, at: Date.now() };
    void persistReceivingSession({ ...session, createdBy: actor.id });
    this.emit();
    return { ignored: false as const, unknown: false as const, productId };
  }

  /** Explicit debounce helper used when the same barcode is re-scanned within 1s. */
  noteScanTiming(barcode: string, scanId: string) {
    const dup = isDuplicateScan({
      lastScanId: this.lastScan?.scanId ?? null,
      lastBarcode: this.lastScan?.barcode ?? null,
      lastAt: this.lastScan?.at ?? null,
      scanId,
      barcode,
    });
    if (!dup) this.lastScan = { scanId, barcode, at: Date.now() };
    return dup;
  }

  /** Add a product line without a barcode scan (multi-item deliveries from a DN). */
  addReceivingLine(
    actor: Actor,
    sessionId: string,
    input: { productId: string; qty: number; expiryDate: string; barcode?: string | null },
  ) {
    const session = this.receiving.find((r) => r.id === sessionId);
    if (!session) throw new Error("Receiving session not found");
    this.ensureSite(actor, session.site);
    this.requireClaim(actor, "receiving", sessionId);
    if (session.status === "posted") throw new Error("This GRN is already posted.");
    if (!this.products.some((p) => p.id === input.productId)) throw new Error("Product not found");
    if (!(input.qty > 0)) throw new Error("Quantity must be greater than zero.");
    if (!input.expiryDate) throw new Error("Expiry date is required.");

    const existing = session.lines.find(
      (l) => l.productId === input.productId && l.expiryDate === input.expiryDate,
    );
    if (existing) {
      existing.qty += input.qty;
    } else {
      session.lines.push({
        id: uid("rline"),
        productId: input.productId,
        barcode: input.barcode ?? null,
        batchCode: `${session.site}-${input.expiryDate}`,
        expiryDate: input.expiryDate,
        qty: input.qty,
        scanIds: [],
      });
    }
    session.status = "in_progress";
    this.refreshClaimActivity("receiving", sessionId);
    void persistReceivingSession({ ...session, createdBy: actor.id });
    this.emit();
    return session;
  }

  updateReceivingLine(
    actor: Actor,
    sessionId: string,
    lineId: string,
    patch: { qty?: number; expiryDate?: string },
  ) {
    const session = this.receiving.find((r) => r.id === sessionId);
    if (!session) throw new Error("Receiving session not found");
    this.ensureSite(actor, session.site);
    this.requireClaim(actor, "receiving", sessionId);
    if (session.status === "posted") throw new Error("This GRN is already posted.");
    const line = session.lines.find((l) => l.id === lineId);
    if (!line) throw new Error("Line not found");
    if (typeof patch.qty === "number") {
      if (patch.qty <= 0) throw new Error("Quantity must be greater than zero.");
      line.qty = patch.qty;
    }
    if (typeof patch.expiryDate === "string") {
      if (!patch.expiryDate) throw new Error("Expiry date is required.");
      line.expiryDate = patch.expiryDate;
      line.batchCode = `${session.site}-${patch.expiryDate}`;
    }
    this.refreshClaimActivity("receiving", sessionId);
    void persistReceivingSession({ ...session, createdBy: actor.id });
    this.emit();
    return line;
  }

  removeReceivingLine(actor: Actor, sessionId: string, lineId: string) {
    const session = this.receiving.find((r) => r.id === sessionId);
    if (!session) throw new Error("Receiving session not found");
    this.ensureSite(actor, session.site);
    this.requireClaim(actor, "receiving", sessionId);
    if (session.status === "posted") throw new Error("This GRN is already posted.");
    const before = session.lines.length;
    session.lines = session.lines.filter((l) => l.id !== lineId);
    if (session.lines.length === before) throw new Error("Line not found");
    this.refreshClaimActivity("receiving", sessionId);
    void persistReceivingSession({ ...session, createdBy: actor.id });
    this.emit();
  }

  postReceiving(actor: Actor, sessionId: string) {
    const session = this.receiving.find((r) => r.id === sessionId);
    if (!session) throw new Error("Receiving session not found");
    this.ensureSite(actor, session.site);
    this.requireClaim(actor, "receiving", sessionId);
    if (!session.lines.length) throw new Error("Add at least one line before posting.");

    for (const line of session.lines) {
      let batch = this.batches.find(
        (b) =>
          b.site === session.site &&
          b.productId === line.productId &&
          b.expiryDate === line.expiryDate &&
          b.batchCode === line.batchCode,
      );
      if (!batch) {
        batch = {
          id: uid("batch"),
          site: session.site,
          productId: line.productId,
          batchCode: line.batchCode,
          expiryDate: line.expiryDate,
          qtyOnHand: 0,
          unitCost: 40,
          version: 1,
        };
        this.batches.push(batch);
      }
      batch.qtyOnHand += line.qty;
      batch.version += 1;
    }

    const movement: Movement = {
      id: uid("mv"),
      site: session.site,
      type: "IN",
      reference: session.number,
      at: nowIso(),
      who: actor.name,
      lines: session.lines.map((l) => ({ productId: l.productId, qty: l.qty, batchId: null })),
    };
    this.movements.unshift(movement);
    session.status = "posted";
    const claim = this.claims.find((c) => c.claimableType === "receiving" && c.claimableId === sessionId && c.status === "active");
    if (claim) {
      claim.status = "released";
      void persistWorkClaim(claim);
    }
    this.appendAudit({
      actorId: actor.id,
      actorName: actor.name,
      action: "receiving_posted",
      recordType: "receiving_session",
      recordId: session.id,
      site: session.site,
      oldValues: null,
      newValues: { number: session.number, lines: session.lines.length },
    });
    for (const batch of this.batches.filter((b) => session.lines.some((l) => l.productId === b.productId && l.expiryDate === b.expiryDate && b.site === session.site))) {
      void persistStockBatch(batch);
    }
    void persistReceivingSession({ ...session, createdBy: actor.id });
    void persistMovement({ ...movement, whoId: actor.id });
    // Feed Accounting three-way match with posted GRN summary
    void import("@/lib/depot-accounting/store").then(({ accountingStore }) => {
      accountingStore.grns.unshift({
        id: session.id,
        site: session.site,
        number: session.number,
        supplierName: session.supplierName,
        lines: session.lines.map((l) => {
          const product = this.products.find((p) => p.id === l.productId);
          return { description: product?.name ?? l.productId, qty: l.qty };
        }),
      });
    });
    this.emit();
    return session;
  }

  generateSchoolOrders(actor: Actor, site: SiteCode, periodStart: string, periodEnd: string) {
    this.ensureSite(actor, site);
    if (actor.role === "finance") throw new Error("Finance cannot generate school orders.");
    const schools = this.schools.filter((s) => s.site === site && s.status === "active");
    const created: SchoolOrder[] = [];
    for (const school of schools) {
      const already = this.orders.some(
        (o) =>
          o.schoolId === school.id &&
          o.periodStart === periodStart &&
          o.periodEnd === periodEnd &&
          o.status !== "dispatched",
      );
      if (already) continue;
      const feedingDays = countFeedingDays({
        periodStart,
        periodEnd,
        deliveryWeekdays: deliveryDaysToWeekdays(school.days),
        holidays: HOLIDAYS_2026,
      });
      if (feedingDays === 0) continue;
      const n = this.orders.filter((o) => o.site === site).length + 1;
      const lines: OrderLine[] = this.products.map((product) => {
        const qtyOrdered = calculateOrderQty({
          learners: school.learners,
          rationPerLearnerPerDay: product.rationPerLearnerPerDay,
          feedingDays,
          packSize: product.packSize,
        });
        const fifo = suggestFifoBatch(
          this.batches.filter((b) => b.site === site && b.productId === product.id),
          qtyOrdered,
        );
        return {
          id: uid("oline"),
          productId: product.id,
          qtyOrdered,
          qtyPicked: 0,
          suggestedBatchId: fifo.picks[0]?.batchId ?? null,
          qtyChangeReason: null,
        };
      });
      const order: SchoolOrder = {
        id: uid("ord"),
        site,
        schoolId: school.id,
        schoolName: school.name,
        number: `ORD-${site}-${String(n).padStart(4, "0")}`,
        periodStart,
        periodEnd,
        feedingDays,
        learnerCount: school.learners,
        status: "ready",
        lines,
        shortReason: null,
        shortRequestedBy: null,
        deliveryNoteHtml: null,
        podPath: null,
        audit: [{ at: nowIso(), action: "Generated order", who: actor.name }],
      };
      this.orders.unshift(order);
      created.push(order);
      void persistSchoolOrder(order);
    }
    this.emit();
    return created;
  }

  changeOrderQty(actor: Actor, orderId: string, lineId: string, qty: number, reason: string) {
    if (!canChangeOrderQty(actor.role)) throw new Error("Only supervisors and above can change quantities.");
    if (!reason.trim()) throw new Error("A reason is required.");
    if (qty < 0) throw new Error("Quantity cannot be negative.");
    const order = this.orders.find((o) => o.id === orderId);
    if (!order) throw new Error("Order not found");
    this.ensureSite(actor, order.site);
    const line = order.lines.find((l) => l.id === lineId);
    if (!line) throw new Error("Line not found");
    const oldQty = line.qtyOrdered;
    line.qtyOrdered = qty;
    line.qtyChangeReason = reason;
    order.audit.push({ at: nowIso(), action: `Qty change on line (${reason})`, who: actor.name });
    this.appendAudit({
      actorId: actor.id,
      actorName: actor.name,
      action: "order_qty_change",
      recordType: "school_order_line",
      recordId: lineId,
      site: order.site,
      oldValues: { qtyOrdered: oldQty },
      newValues: { qtyOrdered: qty, reason, orderId },
    });
    void persistSchoolOrder(order);
    this.emit();
  }

  scanPick(actor: Actor, orderId: string, barcode: string) {
    const order = this.orders.find((o) => o.id === orderId);
    if (!order) throw new Error("Order not found");
    this.ensureSite(actor, order.site);
    this.requireClaim(actor, "picking", orderId);
    if (order.status !== "ready" && order.status !== "picking") throw new Error("Order is not pickable.");

    const scanId = crypto.randomUUID();
    if (
      isDuplicateScan({
        lastScanId: this.lastScan?.scanId ?? null,
        lastBarcode: this.lastScan?.barcode ?? null,
        lastAt: this.lastScan?.at ?? null,
        scanId,
        barcode,
      })
    ) {
      return { ignored: true as const };
    }

    const productId = this.barcodeMap.get(barcode);
    if (!productId) return { ignored: false as const, wrongItem: true as const, message: "Unknown barcode" as const };
    const line = order.lines.find((l) => l.productId === productId);
    if (!line) return { ignored: false as const, wrongItem: true as const, message: "Wrong item for this order" as const };
    if (line.qtyPicked >= line.qtyOrdered) {
      return { ignored: false as const, wrongItem: true as const, message: "Quantity already complete for this item" as const };
    }

    line.qtyPicked += 1;
    order.status = "picking";
    this.refreshClaimActivity("picking", orderId);
    this.lastScan = { scanId, barcode, at: Date.now() };
    void persistSchoolOrder(order);
    this.emit();
    return { ignored: false as const, wrongItem: false as const, line };
  }

  /** Confirm packs for a pick-list line after the product is identified (scan or select). */
  addPickQty(actor: Actor, orderId: string, lineId: string, qty: number) {
    const order = this.orders.find((o) => o.id === orderId);
    if (!order) throw new Error("Order not found");
    this.ensureSite(actor, order.site);
    this.requireClaim(actor, "picking", orderId);
    if (order.status !== "ready" && order.status !== "picking") throw new Error("Order is not pickable.");
    const line = order.lines.find((l) => l.id === lineId);
    if (!line) throw new Error("Line not found");
    const n = Math.floor(Number(qty));
    if (!Number.isFinite(n) || n <= 0) throw new Error("Enter a pack count greater than zero.");
    const remaining = line.qtyOrdered - line.qtyPicked;
    if (remaining <= 0) throw new Error("Quantity already complete for this item");
    const add = Math.min(n, remaining);
    line.qtyPicked += add;
    order.status = "picking";
    this.refreshClaimActivity("picking", orderId);
    void persistSchoolOrder(order);
    this.emit();
    return { line, added: add };
  }

  requestShortPick(actor: Actor, orderId: string, reason: string) {
    if (!reason.trim()) throw new Error("A reason note is required for short picks.");
    const order = this.orders.find((o) => o.id === orderId);
    if (!order) throw new Error("Order not found");
    this.ensureSite(actor, order.site);
    this.requireClaim(actor, "picking", orderId);
    order.shortReason = reason.trim();
    order.shortRequestedBy = actor.id;
    order.status = "short_pending";
    order.audit.push({ at: nowIso(), action: `Short pick requested: ${reason}`, who: actor.name });
    void persistSchoolOrder(order);
    void import("@/lib/depot-comms/store").then(({ commsStore }) => {
      void import("@/lib/depot-admin/store").then(({ adminStore }) => {
        const recipients = adminStore.users.filter(
          (u) =>
            u.status === "active" &&
            (u.role === "supervisor" || u.role === "site_admin" || u.role === "owner") &&
            (u.site === null || u.site === order.site),
        );
        for (const user of recipients) {
          if (user.id === actor.id) continue;
          commsStore.pushInbox({
            userId: user.id,
            kind: "approval",
            title: `Short pick approval · ${order.number}`,
            body: order.shortReason ?? reason,
            deepLink: `/picking?focus=${order.id}`,
            site: order.site,
          });
        }
      });
    });
    this.emit();
  }

  approveShortPick(actor: Actor, orderId: string) {
    if (!canApproveShortPick(actor.role)) throw new Error("Supervisor approval required for short picks.");
    const order = this.orders.find((o) => o.id === orderId);
    if (!order) throw new Error("Order not found");
    this.ensureSite(actor, order.site);
    if (order.status !== "short_pending") throw new Error("No short pick waiting.");
    if (order.shortRequestedBy && order.shortRequestedBy === actor.id) {
      throw new Error("You cannot approve a short pick you requested.");
    }
    const backLines = buildBackOrderLines(order.lines);
    if (backLines.length) {
      this.backOrders.unshift({
        id: uid("bo"),
        site: order.site,
        schoolId: order.schoolId,
        sourceOrderId: order.id,
        lines: backLines,
      });
    }
    order.audit.push({ at: nowIso(), action: "Short pick approved; back-order created", who: actor.name });
    this.emit();
    return this.completeDispatch(actor, orderId, { afterShort: true });
  }

  completeDispatch(actor: Actor, orderId: string, opts?: { afterShort?: boolean }) {
    const order = this.orders.find((o) => o.id === orderId);
    if (!order) throw new Error("Order not found");
    this.ensureSite(actor, order.site);
    if (!opts?.afterShort) this.requireClaim(actor, "picking", orderId);
    if (order.status === "dispatched") throw new Error("Already dispatched");

    const shortfall = order.lines.some((l) => l.qtyPicked < l.qtyOrdered);
    if ((shortfall || order.status === "short_pending") && !opts?.afterShort) {
      throw new Error("Short pick needs supervisor approval first.");
    }

    const deductions: { batchId: string; qty: number }[] = [];
    const today = new Date().toISOString().slice(0, 10);
    for (const line of order.lines) {
      if (line.qtyPicked <= 0) continue;
      const siteBatches = this.batches.filter((b) => b.site === order.site && b.productId === line.productId);
      const fifo = suggestFifoBatch(siteBatches, line.qtyPicked, { today });
      if (fifo.shortfall > 0) {
        const withExpired = suggestFifoBatch(siteBatches, line.qtyPicked, { today, includeExpired: true });
        if (withExpired.shortfall === 0 && withExpired.picks.some((p) => {
          const batch = siteBatches.find((b) => b.id === p.batchId);
          return batch?.expiryDate != null && batch.expiryDate < today;
        })) {
          throw new Error("Cannot dispatch expired stock. Quarantine or adjust batches first.");
        }
        throw new Error("Not enough batch stock to dispatch.");
      }
      deductions.push(...fifo.picks);
    }

    this.batches = applyDispatchToBatches(this.batches, deductions);
    const movement: Movement = {
      id: uid("mv"),
      site: order.site,
      type: "OUT",
      reference: order.number,
      at: nowIso(),
      who: actor.name,
      lines: order.lines
        .filter((l) => l.qtyPicked > 0)
        .map((l) => ({ productId: l.productId, qty: l.qtyPicked, batchId: l.suggestedBatchId })),
    };
    this.movements.unshift(movement);

    order.status = "dispatched";
    order.deliveryNoteHtml = this.buildDeliveryNote(order);
    order.audit.push({ at: nowIso(), action: "Dispatched; stock reduced (FIFO)", who: actor.name });
    const claim = this.claims.find((c) => c.claimableType === "picking" && c.claimableId === orderId && c.status === "active");
    if (claim) {
      claim.status = "released";
      void persistWorkClaim(claim);
    }
    this.appendAudit({
      actorId: actor.id,
      actorName: actor.name,
      action: "dispatch_completed",
      recordType: "school_order",
      recordId: order.id,
      site: order.site,
      oldValues: null,
      newValues: { number: order.number, deductions: deductions.length },
    });
    for (const d of deductions) {
      const batch = this.batches.find((b) => b.id === d.batchId);
      if (batch) void persistStockBatch(batch);
    }
    void persistSchoolOrder(order);
    void persistMovement({ ...movement, whoId: actor.id });
    // Auto-create DOE claim draft from dispatch (department income)
    void import("@/lib/depot-accounting/store").then(({ accountingStore }) => {
      try {
        accountingStore.createDoeClaimFromDispatch(
          { id: actor.id, name: actor.name, role: actor.role, siteCode: actor.siteCode },
          {
            site: order.site,
            schoolId: order.schoolId,
            schoolOrderId: order.id,
            schoolName: order.schoolName,
            learnerCount: order.learnerCount,
            feedingDays: order.feedingDays,
          },
        );
      } catch {
        /* finance-only in live books; warehouse still dispatches */
      }
    });
    this.emit();
    return order;
  }

  uploadPod(actor: Actor, orderId: string, path: string) {
    const order = this.orders.find((o) => o.id === orderId);
    if (!order) throw new Error("Order not found");
    this.ensureSite(actor, order.site);
    order.podPath = path;
    order.audit.push({ at: nowIso(), action: "POD uploaded", who: actor.name });
    void persistSchoolOrder(order);
    this.emit();
  }

  mapUnmappedBarcode(actor: Actor, unmappedId: string, productId: string) {
    if (!(actor.role === "owner" || actor.role === "site_admin" || actor.role === "supervisor")) {
      throw new Error("Only supervisors and above can map barcodes.");
    }
    const row = this.unmapped.find((u) => u.id === unmappedId);
    if (!row) throw new Error("Unmapped code not found");
    this.ensureSite(actor, row.site);
    if (this.barcodeMap.has(row.code) && this.barcodeMap.get(row.code) !== productId) {
      throw new Error("Barcode already mapped to another product. Remove the old link first.");
    }
    const existingOwner = [...this.barcodeMap.entries()].find(([code, pid]) => code === row.code && pid !== productId);
    if (existingOwner) throw new Error("Barcode already mapped to another product. Remove the old link first.");
    this.barcodeMap.set(row.code, productId);
    this.unmapped = this.unmapped.filter((u) => u.id !== unmappedId);
    this.appendAudit({
      actorId: actor.id,
      actorName: actor.name,
      action: "barcode_map",
      recordType: "barcode",
      recordId: row.code,
      site: row.site,
      oldValues: null,
      newValues: { productId },
    });
    void persistBarcodeMapping({
      barcode: row.code,
      productId,
      site: row.site,
      createdBy: actor.id,
    });
    void resolveUnmappedBarcode({ id: unmappedId, productId });
    this.emit();
  }

  updateSharedProduct(
    actor: Actor,
    productId: string,
    patch: Partial<Pick<ProductRecord, "name" | "packSize" | "rationPerLearnerPerDay" | "vatStatus" | "trackExpiry" | "category">>,
  ) {
    if (actor.role !== "owner") throw new Error("Only the Owner changes shared ration, pack size or VAT.");
    const product = this.products.find((p) => p.id === productId);
    if (!product) throw new Error("Product not found");
    const old = {
      name: product.name,
      packSize: product.packSize,
      rationPerLearnerPerDay: product.rationPerLearnerPerDay,
      vatStatus: product.vatStatus,
    };
    Object.assign(product, patch);
    this.appendAudit({
      actorId: actor.id,
      actorName: actor.name,
      action: "product_shared_update",
      recordType: "product",
      recordId: product.id,
      site: null,
      oldValues: old,
      newValues: patch,
    });
    void persistProduct(product);
    this.emit();
  }

  setProductReorder(actor: Actor, productId: string, site: SiteCode, reorderPoint: number) {
    if (actor.role !== "owner" && actor.role !== "site_admin") {
      throw new Error("Only Owner or Site Admin set reorder points.");
    }
    this.ensureSite(actor, site);
    const product = this.products.find((p) => p.id === productId);
    if (!product) throw new Error("Product not found");
    const old = product.reorderBySite[site];
    product.reorderBySite[site] = reorderPoint;
    this.appendAudit({
      actorId: actor.id,
      actorName: actor.name,
      action: "product_reorder",
      recordType: "product",
      recordId: product.id,
      site,
      oldValues: { reorder: old },
      newValues: { reorder: reorderPoint },
    });
    this.emit();
  }

  setProductDisabledAtSite(actor: Actor, productId: string, site: SiteCode, disabled: boolean) {
    if (actor.role !== "owner" && actor.role !== "site_admin") {
      throw new Error("Only Owner or Site Admin can disable a product at a site.");
    }
    this.ensureSite(actor, site);
    const product = this.products.find((p) => p.id === productId);
    if (!product) throw new Error("Product not found");
    const old = product.disabledAtSite[site];
    product.disabledAtSite[site] = disabled;
    this.appendAudit({
      actorId: actor.id,
      actorName: actor.name,
      action: disabled ? "product_disable_site" : "product_enable_site",
      recordType: "product",
      recordId: product.id,
      site,
      oldValues: { disabled: old },
      newValues: { disabled },
    });
    this.emit();
  }

  unmapBarcode(actor: Actor, barcode: string) {
    if (actor.role !== "owner" && actor.role !== "site_admin") {
      throw new Error("Only Owner or Site Admin can unmap barcodes.");
    }
    const productId = this.barcodeMap.get(barcode);
    if (!productId) throw new Error("Barcode not mapped");
    this.barcodeMap.delete(barcode);
    this.appendAudit({
      actorId: actor.id,
      actorName: actor.name,
      action: "barcode_unmap",
      recordType: "barcode",
      recordId: barcode,
      site: actor.siteCode,
      oldValues: { productId },
      newValues: null,
    });
    this.emit();
  }

  importProductsCsv(actor: Actor, csvText: string) {
    if (actor.role !== "owner") throw new Error("Only the Owner imports the shared tender catalogue.");
    const lines = csvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    let added = 0;
    const errors: string[] = [];
    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i]!.split(",").map((c) => c.trim().replace(/^"|"$/g, ""));
      const sku = cols[0] ?? "";
      const name = cols[1] ?? "";
      if (!sku || !name) {
        errors.push(`Row ${i + 1}: sku and name required`);
        continue;
      }
      if (this.products.some((p) => p.sku === sku || p.name === name)) {
        errors.push(`Row ${i + 1}: duplicate ${sku} — not overwritten`);
        continue;
      }
      this.products.push({
        id: uid("prod"),
        sku,
        name,
        category: cols[2] || "Staples",
        unit: cols[3] || "unit",
        packSize: Number(cols[4] ?? 1) || 1,
        rationPerLearnerPerDay: Number(cols[5] ?? 0) || 0,
        vatStatus: "standard",
        trackExpiry: true,
        reorderBySite: { EL: 20, PE: 20 },
        disabledAtSite: { EL: false, PE: false },
      });
      added += 1;
    }
    this.appendAudit({
      actorId: actor.id,
      actorName: actor.name,
      action: "product_csv_import",
      recordType: "product",
      recordId: "catalogue",
      site: null,
      oldValues: null,
      newValues: { added, errors: errors.length },
    });
    this.emit();
    return { added, errors };
  }

  /** Supervisor+ qty correction or write-off with mandatory reason (§3.3 / §17). */
  adjustBatch(actor: Actor, batchId: string, newQty: number, reason: string) {
    if (!canApproveShortPick(actor.role)) {
      throw new Error("Only supervisors can adjust or write off stock.");
    }
    if (!reason.trim()) throw new Error("A reason is required for stock adjustments.");
    const qty = Math.floor(Number(newQty));
    if (!Number.isFinite(qty) || qty < 0) throw new Error("On-hand quantity cannot be negative.");
    const batch = this.batches.find((b) => b.id === batchId);
    if (!batch) throw new Error("Batch not found");
    this.ensureSite(actor, batch.site);
    if (qty === batch.qtyOnHand) throw new Error("Quantity is unchanged.");
    const oldQty = batch.qtyOnHand;
    const variance = qty - oldQty;
    batch.qtyOnHand = qty;
    batch.version += 1;
    const movement: Movement = {
      id: uid("mv"),
      site: batch.site,
      type: "ADJUST",
      reference: `ADJ-${batch.batchCode}`,
      at: nowIso(),
      who: actor.name,
      lines: [{ productId: batch.productId, qty: variance, batchId: batch.id }],
    };
    this.movements.unshift(movement);
    this.appendAudit({
      actorId: actor.id,
      actorName: actor.name,
      action: "stock_adjust",
      recordType: "stock_batch",
      recordId: batch.id,
      site: batch.site,
      oldValues: { qtyOnHand: oldQty },
      newValues: { qtyOnHand: qty, reason: reason.trim(), variance },
    });
    void persistStockBatch(batch);
    void persistMovement({ ...movement, whoId: actor.id });
    this.emit();
    return { batch, variance, movement };
  }

  startStockTake(actor: Actor, site: SiteCode, takeType: "cycle" | "month_end") {
    this.ensureSite(actor, site);
    const n = this.stockTakes.filter((t) => t.site === site).length + 1;
    const siteBatches = this.batches.filter((b) => b.site === site);
    const chosen =
      takeType === "month_end"
        ? siteBatches
        : siteBatches.filter((_, i) => i % 3 === n % 3).slice(0, 8);
    const take: StockTake = {
      id: uid("st"),
      site,
      number: `ST-${site}-${String(n).padStart(4, "0")}`,
      takeType,
      status: "counting",
      countedBy: actor.id,
      lines: chosen.map((b) => ({
        id: uid("stl"),
        productId: b.productId,
        batchId: b.id,
        systemQty: b.qtyOnHand,
        countedQty: null,
      })),
    };
    this.stockTakes.unshift(take);
    void persistStockTake({ ...take, createdBy: actor.id });
    this.emit();
    return take;
  }

  setStockTakeCount(actor: Actor, takeId: string, lineId: string, counted: number | null) {
    const take = this.stockTakes.find((t) => t.id === takeId);
    if (!take) throw new Error("Stock-take not found");
    this.ensureSite(actor, take.site);
    this.requireClaim(actor, "stock_take", takeId);
    const line = take.lines.find((l) => l.id === lineId);
    if (!line) throw new Error("Line not found");
    line.countedQty = counted;
    this.refreshClaimActivity("stock_take", takeId);
    void persistStockTake({ ...take, createdBy: actor.id });
    this.emit();
  }

  submitStockTakeVariances(actor: Actor, takeId: string) {
    const take = this.stockTakes.find((t) => t.id === takeId);
    if (!take) throw new Error("Stock-take not found");
    this.ensureSite(actor, take.site);
    this.requireClaim(actor, "stock_take", takeId);
    if (take.lines.some((l) => l.countedQty === null)) {
      throw new Error("Count every line before submitting variances.");
    }
    take.status = "variance_pending";
    take.countedBy = actor.id;
    void persistStockTake({ ...take, createdBy: actor.id });
    this.emit();
  }

  approveStockTake(actor: Actor, takeId: string) {
    if (!canApproveShortPick(actor.role)) throw new Error("Supervisor approval required for variances.");
    const take = this.stockTakes.find((t) => t.id === takeId);
    if (!take) throw new Error("Stock-take not found");
    this.ensureSite(actor, take.site);
    if (take.status !== "variance_pending") {
      throw new Error("Submit variances for approval before posting.");
    }
    if (take.countedBy && take.countedBy === actor.id) {
      throw new Error("You cannot approve a stock-take you counted.");
    }
    for (const line of take.lines) {
      if (line.countedQty === null || !line.batchId) continue;
      const batch = this.batches.find((b) => b.id === line.batchId);
      if (!batch) continue;
      const variance = line.countedQty - line.systemQty;
      if (variance === 0) continue;
      batch.qtyOnHand = line.countedQty;
      batch.version += 1;
      void persistStockBatch(batch);
      const movement: Movement = {
        id: uid("mv"),
        site: take.site,
        type: "ADJUST",
        reference: take.number,
        at: nowIso(),
        who: actor.name,
        lines: [{ productId: line.productId, qty: variance, batchId: batch.id }],
      };
      this.movements.unshift(movement);
      void persistMovement({ ...movement, whoId: actor.id });
    }
    take.status = "posted";
    const claim = this.claims.find((c) => c.claimableType === "stock_take" && c.claimableId === takeId && c.status === "active");
    if (claim) {
      claim.status = "released";
      void persistWorkClaim(claim);
    }
    void persistStockTake({ ...take, createdBy: actor.id });
    this.emit();
  }

  buildDeliveryNote(order: SchoolOrder) {
    const rows = order.lines
      .filter((l) => l.qtyPicked > 0)
      .map((l) => {
        const product = this.products.find((p) => p.id === l.productId)!;
        return `<tr><td>${product.name}</td><td>${l.qtyPicked}</td><td>${product.unit}</td></tr>`;
      })
      .join("");
    return `<!doctype html><html><head><title>${order.number}</title>
      <style>body{font-family:Arial,sans-serif;padding:24px}table{width:100%;border-collapse:collapse;margin-top:16px}
      th,td{border:1px solid #ccc;padding:8px;text-align:left}h1{color:#0B5E38}</style></head>
      <body><h1>Depot delivery note</h1>
      <p><strong>${order.number}</strong> · ${order.schoolName} · ${order.site}</p>
      <p>Learners: ${order.learnerCount} · Feeding days: ${order.feedingDays}</p>
      <table><thead><tr><th>Product</th><th>Qty</th><th>Unit</th></tr></thead>
      <tbody>${rows}</tbody></table>
      <p style="margin-top:48px">School signature: ______________________</p>
      <p>Driver signature: ______________________</p>
      </body></html>`;
  }
}

export const warehouseStore = new DepotWarehouseStore();

export function actorFromSession(session: {
  profile: { id: string; full_name: string; siteCode: SiteCode | null };
  role: DepotRole;
  sessionId: string;
}): Actor {
  return {
    id: session.profile.id,
    name: session.profile.full_name,
    role: session.role,
    siteCode: session.profile.siteCode,
    sessionId: session.sessionId,
  };
}
