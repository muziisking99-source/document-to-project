import type { DepotRole, SiteCode } from "@/lib/depot-demo-data";
import { allowedInviteRoles, canAccessDepotPath, canChangeUserRole, canDisableUser } from "@/lib/depot-access";

export function canAccessAdmin(role: DepotRole) {
  return canAccessDepotPath(role, "/admin");
}

export function canEditBranding(role: DepotRole) {
  return role === "owner";
}

export function canLockPeriod(role: DepotRole) {
  return role === "owner";
}

export function canEditSharedProductCatalogue(role: DepotRole) {
  return role === "owner";
}

export function canEditSiteProductSettings(role: DepotRole) {
  return role === "owner" || role === "site_admin";
}

export function canManageNotificationsDefaults(role: DepotRole) {
  return role === "owner";
}

export function canPostAnnouncement(role: DepotRole, targetSite: SiteCode | "ALL") {
  if (role === "owner") return true;
  if (role === "site_admin") return targetSite !== "ALL";
  return false;
}

export function assertInviteAllowed(params: {
  actorRole: DepotRole;
  actorSite: SiteCode | null;
  inviteRole: DepotRole;
  inviteSite: SiteCode | null;
}) {
  const allowed = allowedInviteRoles(params.actorRole);
  if (!allowed.includes(params.inviteRole)) {
    throw new Error("You cannot invite that role.");
  }
  if (!canChangeUserRole(params.actorRole, params.inviteRole)) {
    throw new Error("Role change not allowed.");
  }
  if (params.actorRole === "site_admin") {
    if (!params.actorSite) throw new Error("Site Admin must have a home site.");
    if (params.inviteSite !== params.actorSite) {
      throw new Error("Site Admins can only invite users for their own warehouse.");
    }
    if (params.inviteRole !== "supervisor" && params.inviteRole !== "clerk_picker") {
      throw new Error("Site Admins may only invite Supervisors and Clerk/Pickers.");
    }
  }
  if (params.inviteRole === "owner" || params.inviteRole === "finance") {
    if (params.inviteSite !== null) throw new Error("Owner and Finance must be both-sites.");
  } else if (!params.inviteSite) {
    throw new Error("Warehouse staff require exactly one site.");
  }
}

export function assertCanDisableUser(params: { actorRole: DepotRole; targetRole: DepotRole; targetId: string; ownerId: string }) {
  if (params.targetId === params.ownerId || params.targetRole === "owner") {
    throw new Error("The Owner account cannot be disabled.");
  }
  if (!canDisableUser(params.targetRole)) throw new Error("Cannot disable this user.");
  if (params.actorRole === "site_admin") {
    if (params.targetRole !== "supervisor" && params.targetRole !== "clerk_picker") {
      throw new Error("Site Admins can only disable Supervisors and Clerk/Pickers.");
    }
  }
}

/** Audit is insert-only — there is no update/delete API by design (§25.9). */
export function auditIsImmutable() {
  return true;
}

export function exportAuditCsv(
  rows: {
    when: string;
    who: string;
    action: string;
    record: string;
    site: string;
  }[],
) {
  const header = "When,Who,Action,Record,Site";
  const body = rows.map(
    (r) =>
      `"${r.when.replaceAll('"', "")}","${r.who.replaceAll('"', "")}","${r.action.replaceAll('"', "")}","${r.record.replaceAll('"', "")}","${r.site.replaceAll('"', "")}"`,
  );
  return [header, ...body].join("\n");
}

export function parseProductCsv(text: string) {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return { rows: [] as { sku: string; name: string; category: string; unit: string; packSize: number; ration: number }[], errors: ["No data rows"] };
  const rows: { sku: string; name: string; category: string; unit: string; packSize: number; ration: number }[] = [];
  const errors: string[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i]!.split(",").map((c) => c.trim().replace(/^"|"$/g, ""));
    const sku = cols[0] ?? "";
    const name = cols[1] ?? "";
    if (!sku || !name) {
      errors.push(`Row ${i + 1}: sku and name required`);
      continue;
    }
    rows.push({
      sku,
      name,
      category: cols[2] || "Staples",
      unit: cols[3] || "unit",
      packSize: Number(cols[4] ?? 1) || 1,
      ration: Number(cols[5] ?? 0) || 0,
    });
  }
  return { rows, errors };
}
