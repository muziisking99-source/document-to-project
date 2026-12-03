import type { DepotRole, SiteCode, SiteScope } from "@/lib/depot-demo-data";

export function isDepotRole(value: string | null | undefined): value is DepotRole {
  return value === "owner" || value === "site_admin" || value === "supervisor" || value === "clerk_picker" || value === "finance";
}

const FINANCE_PATHS = new Set([
  "/expenses",
  "/accounting",
  "/accounting/suppliers",
  "/accounting/invoices",
  "/accounting/payments",
  "/accounting/income",
  "/accounting/books",
  "/accounting/bank-recon",
  "/accounting/setup",
  "/accounting/audit",
]);

const CLERK_BLOCKED = new Set([
  "/purchases",
  "/expenses",
  "/bank-recon",
  "/reports",
  "/accounting",
  "/accounting/suppliers",
  "/accounting/invoices",
  "/accounting/payments",
  "/accounting/income",
  "/accounting/books",
  "/accounting/bank-recon",
  "/accounting/setup",
  "/accounting/audit",
  "/admin",
]);

export function canAccessDepotPath(role: DepotRole, pathname: string) {
  const isAdminPath = pathname === "/admin" || pathname.startsWith("/admin/");
  const isAccountingPath = pathname === "/accounting" || pathname.startsWith("/accounting/");
  const isExpenses = pathname === "/expenses" || pathname.startsWith("/expenses");
  const isFinanceOpsDup = pathname === "/bank-recon" || pathname.startsWith("/bank-recon");

  if (isAdminPath) return role === "owner" || role === "site_admin";
  if (isAccountingPath) return role === "owner" || role === "finance";
  if (isFinanceOpsDup) return role === "owner" || role === "finance";
  if (role === "finance") return isExpenses || FINANCE_PATHS.has(pathname);
  if (role === "clerk_picker") {
    if (CLERK_BLOCKED.has(pathname) || isAccountingPath || isAdminPath) return false;
    return true;
  }
  if (role === "supervisor") {
    if (isAccountingPath || isAdminPath || isFinanceOpsDup) return false;
    return true;
  }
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
