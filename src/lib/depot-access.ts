import type { DepotRole, SiteCode, SiteScope } from "@/lib/depot-demo-data";

export function isDepotRole(value: string | null | undefined): value is DepotRole {
  return value === "owner" || value === "site_admin" || value === "supervisor" || value === "clerk_picker" || value === "finance";
}

export function canAccessDepotPath(role: DepotRole, pathname: string) {
  const isAdminPath = pathname === "/admin" || pathname.startsWith("/admin/");
  const isAccountingPath = pathname === "/accounting" || pathname.startsWith("/accounting/");
  const financeOpsPaths = pathname === "/expenses" || pathname.startsWith("/expenses");

  if (isAdminPath) return role === "owner" || role === "site_admin";
  if (isAccountingPath) return role === "owner" || role === "finance";
  if (role === "finance") return financeOpsPaths;
  return true;
}

export function availableSiteScopes(role: DepotRole, homeSite: SiteCode | null): SiteScope[] {
  if (role === "owner" || role === "finance") return ["ALL", "EL", "PE"];
  return homeSite ? [homeSite] : [];
}

export function isWarehouseSwitchLocked(role: DepotRole) {
  return role === "site_admin" || role === "supervisor" || role === "clerk_picker";
}

export function canChangeUserRole(actorRole: DepotRole, targetRole: DepotRole) {
  if (targetRole === "owner") return false;
  if (actorRole === "owner") return true;
  return actorRole === "site_admin" && (targetRole === "supervisor" || targetRole === "clerk_picker");
}

export function canDisableUser(targetRole: DepotRole) {
  return targetRole !== "owner";
}

export function allowedInviteRoles(actorRole: DepotRole): DepotRole[] {
  if (actorRole === "owner") return ["site_admin", "supervisor", "clerk_picker", "finance"];
  if (actorRole === "site_admin") return ["supervisor", "clerk_picker"];
  return [];
}

export function isSiteInScope(scope: SiteScope, site: SiteCode) {
  return scope === "ALL" || scope === site;
}