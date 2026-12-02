import type { DepotRole, SiteCode } from "@/lib/depot-demo-data";

export type CommentRecordType = "order" | "po" | "delivery" | "school" | "product" | "bank_line";

export function canViewRecordSite(params: {
  role: DepotRole;
  actorSite: SiteCode | null;
  recordSite: SiteCode | null;
}) {
  if (params.role === "owner" || params.role === "finance") return true;
  if (!params.recordSite) return params.role === "owner" || params.role === "finance";
  return params.actorSite === params.recordSite;
}

export function parseMentions(body: string) {
  const matches = body.matchAll(/@([A-Za-z][A-Za-z0-9._-]*)/g);
  return [...new Set([...matches].map((m) => m[1]!.toLowerCase()))];
}

export function requireReasonNote(reason: string | null | undefined) {
  if (!reason?.trim()) throw new Error("A reason note is required.");
  return reason.trim();
}

export function commentCannotBeDeleted() {
  return true;
}

export function deepLinkFor(recordType: CommentRecordType, recordId: string) {
  switch (recordType) {
    case "order":
      return `/picking?order=${recordId}`;
    case "po":
      return `/purchases?po=${recordId}`;
    case "delivery":
      return `/receiving?session=${recordId}`;
    case "school":
      return `/admin/schools?id=${recordId}`;
    case "product":
      return `/admin/products?id=${recordId}`;
    case "bank_line":
      return `/accounting/bank-recon?line=${recordId}`;
  }
}
