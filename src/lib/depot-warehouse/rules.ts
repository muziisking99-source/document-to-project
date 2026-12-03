import type { SiteCode } from "@/lib/depot-demo-data";

/** Ignore duplicate keyboard-wedge scans within this window (§22). */
export const SCAN_DEBOUNCE_MS = 1000;

export function isDuplicateScan(params: {
  lastScanId: string | null;
  lastBarcode: string | null;
  lastAt: number | null;
  scanId: string;
  barcode: string;
  now?: number;
  windowMs?: number;
}) {
  const now = params.now ?? Date.now();
  const windowMs = params.windowMs ?? SCAN_DEBOUNCE_MS;
  if (params.scanId && params.lastScanId && params.scanId === params.lastScanId) return true;
  if (
    params.lastBarcode &&
    params.lastAt &&
    params.barcode === params.lastBarcode &&
    now - params.lastAt < windowMs
  ) {
    return true;
  }
  return false;
}

/** Round order qty up to pack size (§14). */
export function roundUpToPackSize(rawQty: number, packSize: number) {
  if (packSize <= 0) throw new Error("packSize must be > 0");
  if (rawQty <= 0) return 0;
  return Math.ceil(rawQty / packSize) * packSize;
}

/** Order qty = learners × ration × feeding days, then pack-round (§14). */
export function calculateOrderQty(params: {
  learners: number;
  rationPerLearnerPerDay: number;
  feedingDays: number;
  packSize: number;
}) {
  const raw = params.learners * params.rationPerLearnerPerDay * params.feedingDays;
  return roundUpToPackSize(raw, params.packSize);
}

export function countFeedingDays(params: {
  periodStart: string; // YYYY-MM-DD
  periodEnd: string;
  deliveryWeekdays: number[]; // 0=Sun..6=Sat matching Date.getDay()
  holidays: string[]; // YYYY-MM-DD
}) {
  const start = parseYmd(params.periodStart);
  const end = parseYmd(params.periodEnd);
  if (end < start) return 0;
  const holidaySet = new Set(params.holidays);
  let count = 0;
  for (let d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
    const ymd = toYmd(d);
    if (holidaySet.has(ymd)) continue;
    if (params.deliveryWeekdays.includes(d.getUTCDay())) count += 1;
  }
  return count;
}

const WEEKDAY_MAP: Record<string, number> = {
  sun: 0,
  mon: 1,
  tue: 2,
  wed: 3,
  thu: 4,
  fri: 5,
  sat: 6,
};

export function deliveryDaysToWeekdays(days: string[]) {
  return days
    .map((d) => WEEKDAY_MAP[d.slice(0, 3).toLowerCase()])
    .filter((n): n is number => n !== undefined);
}

/** True when expiryDate is strictly before today (YYYY-MM-DD). Null expiry is treated as not expired. */
export function isBatchExpired(expiryDate: string | null, today = new Date().toISOString().slice(0, 10)) {
  if (expiryDate === null) return false;
  return expiryDate < today;
}

/**
 * Suggest FIFO deductions: earliest expiry first, skipping expired batches by default
 * so expired food cannot be allocated to schools.
 */
export function suggestFifoBatch<T extends { id: string; qtyOnHand: number; expiryDate: string | null }>(
  batches: T[],
  qtyNeeded: number,
  opts?: { today?: string; includeExpired?: boolean },
) {
  const today = opts?.today ?? new Date().toISOString().slice(0, 10);
  const includeExpired = opts?.includeExpired ?? false;
  const available = batches
    .filter((b) => b.qtyOnHand > 0)
    .filter((b) => includeExpired || !isBatchExpired(b.expiryDate, today))
    .slice()
    .sort((a, b) => {
      if (a.expiryDate === null && b.expiryDate === null) return 0;
      if (a.expiryDate === null) return 1;
      if (b.expiryDate === null) return -1;
      return a.expiryDate.localeCompare(b.expiryDate);
    });
  const picks: { batchId: string; qty: number }[] = [];
  let remaining = qtyNeeded;
  for (const batch of available) {
    if (remaining <= 0) break;
    const take = Math.min(batch.qtyOnHand, remaining);
    picks.push({ batchId: batch.id, qty: take });
    remaining -= take;
  }
  return { picks, shortfall: Math.max(0, remaining) };
}

export function canClaimWork(params: {
  existingClaim: { claimedBy: string; status: "active" | "idle" | "released"; sessionId: string } | null;
  actorId: string;
  actorSessionId: string;
  actorCanTakeOver: boolean;
}) {
  if (!params.existingClaim || params.existingClaim.status === "released") {
    return { ok: true as const, mode: "new" as const };
  }
  if (params.existingClaim.claimedBy === params.actorId && params.existingClaim.sessionId === params.actorSessionId) {
    return { ok: true as const, mode: "same" as const };
  }
  if (params.existingClaim.claimedBy === params.actorId) {
    return { ok: false as const, reason: "Claimed on another device/session" as const };
  }
  if (params.actorCanTakeOver) {
    return { ok: true as const, mode: "takeover" as const };
  }
  return {
    ok: false as const,
    reason: `In progress by another user` as const,
  };
}

export function assertSiteIsolation(actorSite: SiteCode | null, recordSite: SiteCode, isOwnerOrFinance: boolean) {
  if (isOwnerOrFinance) return true;
  if (!actorSite) return false;
  return actorSite === recordSite;
}

export function canApproveShortPick(role: string) {
  return role === "owner" || role === "site_admin" || role === "supervisor";
}

export function canChangeOrderQty(role: string) {
  return canApproveShortPick(role);
}

export function canManageSchools(role: string) {
  return role === "owner" || role === "site_admin";
}

export function canTakeOverClaim(role: string) {
  return role === "owner" || role === "site_admin" || role === "supervisor";
}

/** §13 expiry validation helpers. */
export function expiryWarning(expiryDate: string, today = new Date().toISOString().slice(0, 10), nearDays = 30) {
  if (expiryDate < today) return { level: "expired" as const, message: "Expired stock — do not receive without supervisor override." };
  const near = new Date(today);
  near.setUTCDate(near.getUTCDate() + nearDays);
  const nearYmd = near.toISOString().slice(0, 10);
  if (expiryDate <= nearYmd) return { level: "near" as const, message: `Short-dated (within ${nearDays} days).` };
  return { level: "ok" as const, message: null };
}

export function isClaimStale(lastActivityAt: string, timeoutMinutes = 15, now = Date.now()) {
  const last = Date.parse(lastActivityAt);
  if (Number.isNaN(last)) return false;
  return now - last >= timeoutMinutes * 60_000;
}

export function buildBackOrderLines(
  lines: { productId: string; qtyOrdered: number; qtyPicked: number }[],
) {
  return lines
    .map((l) => ({ productId: l.productId, qty: l.qtyOrdered - l.qtyPicked }))
    .filter((l) => l.qty > 0);
}

export function applyDispatchToBatches<T extends { id: string; qtyOnHand: number; version: number }>(
  batches: T[],
  deductions: { batchId: string; qty: number }[],
): T[] {
  const next = batches.map((b) => ({ ...b }));
  const byId = new Map(next.map((b) => [b.id, b]));
  for (const d of deductions) {
    const batch = byId.get(d.batchId);
    if (!batch) throw new Error(`Batch ${d.batchId} not found`);
    if (batch.qtyOnHand < d.qty) throw new Error(`Only ${batch.qtyOnHand} left on batch ${d.batchId}`);
    batch.qtyOnHand -= d.qty;
    batch.version += 1;
  }
  return next;
}

function parseYmd(ymd: string) {
  const parts = ymd.split("-").map(Number);
  const y = parts[0] ?? 0;
  const m = parts[1] ?? 1;
  const d = parts[2] ?? 1;
  return new Date(Date.UTC(y, m - 1, d));
}

function toYmd(d: Date) {
  return d.toISOString().slice(0, 10);
}
