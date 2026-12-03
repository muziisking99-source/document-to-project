import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  ArrowDownToLine,
  Bell,
  BookOpenCheck,
  Boxes,
  Building2,
  ChevronDown,
  CircleDollarSign,
  ClipboardList,
  CreditCard,
  FileBarChart,
  FileText,
  LayoutDashboard,
  LogOut,
  Map,
  Menu,
  Moon,
  PackageOpen,
  ReceiptText,
  Search,
  Settings2,
  ShieldCheck,
  ShoppingCart,
  Sun,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { canAccessDepotPath, availableSiteScopes, isWarehouseSwitchLocked } from "@/lib/depot-access";
import { ROLE_LABELS, SITE_NAMES, type DepotRole, type SiteCode, type SiteScope } from "@/lib/depot-demo-data";
import { supabase } from "@/integrations/supabase/client";
import { clearDepotHydrateCache } from "@/lib/depot-live/hydrate";
import { resetDepotStores } from "@/lib/depot-live/reset-stores";
import { clearDemoSession } from "@/lib/depot-warehouse/session";
import { useCommsStore } from "@/hooks/use-comms-store";
import { useWarehouseStore } from "@/hooks/use-warehouse-store";
import { useAccountingStore } from "@/hooks/use-accounting-store";
import { useAdminStore } from "@/hooks/use-admin-store";
import { useSyncStatusStore } from "@/hooks/use-sync-status-store";
import { useDepotAuth } from "@/lib/depot-auth-context";
import { commsActorFromSession } from "@/lib/depot-comms/store";

export interface AuthenticatedProfile {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  site_id: string | null;
  status: string;
  two_factor_reserved: boolean;
  siteCode: SiteCode | null;
}

interface DepotShellValue {
  profile: AuthenticatedProfile;
  role: DepotRole;
  siteScope: SiteScope;
  setSiteScope: (scope: SiteScope) => void;
  searchTerm: string;
}

const DepotShellContext = createContext<DepotShellValue | null>(null);

export function useDepotShell() {
  const context = useContext(DepotShellContext);
  if (!context) throw new Error("Depot page content must be rendered inside the app shell.");
  return context;
}

const OPERATIONS_LINKS = [
  { label: "Dashboard", path: "/dashboard", icon: LayoutDashboard, roles: ["owner", "site_admin", "supervisor", "clerk_picker"] },
  { label: "Receiving", path: "/receiving", icon: ArrowDownToLine, roles: ["owner", "site_admin", "supervisor", "clerk_picker"] },
  { label: "Dispatch / Picking", path: "/picking", icon: PackageOpen, roles: ["owner", "site_admin", "supervisor", "clerk_picker"] },
  { label: "Stock", path: "/stock", icon: Boxes, roles: ["owner", "site_admin", "supervisor", "clerk_picker"] },
  { label: "Purchases & Suppliers", path: "/purchases", icon: ShoppingCart, roles: ["owner", "site_admin", "supervisor"] },
  { label: "Expenses", path: "/expenses", icon: ReceiptText, roles: ["owner", "site_admin", "finance"] },
  { label: "Routes", path: "/routes", icon: Map, roles: ["owner", "site_admin", "supervisor", "clerk_picker"] },
  { label: "Reports", path: "/reports", icon: FileBarChart, roles: ["owner", "site_admin", "supervisor"] },
] as const;

const ACCOUNTING_LINKS = [
  { label: "Accounting · Suppliers", path: "/accounting/suppliers", icon: Building2 },
  { label: "Accounting · Invoices", path: "/accounting/invoices", icon: FileText },
  { label: "Accounting · Payments", path: "/accounting/payments", icon: CreditCard },
  { label: "Accounting · Income", path: "/accounting/income", icon: ReceiptText },
  { label: "Accounting · Books", path: "/accounting/books", icon: FileBarChart },
  { label: "Accounting · Bank Recon", path: "/accounting/bank-recon", icon: CircleDollarSign },
  { label: "Accounting · Setup", path: "/accounting/setup", icon: Settings2 },
  { label: "Accounting · Audit", path: "/accounting/audit", icon: ShieldCheck },
] as const;

const PAGE_TITLES: Record<string, string> = {
  "/dashboard": "Dashboard",
  "/receiving": "Receiving",
  "/picking": "Dispatch / Picking",
  "/stock": "Stock",
  "/purchases": "Purchases & Suppliers",
  "/expenses": "Expenses",
  "/bank-recon": "Bank Recon",
  "/routes": "Delivery routes",
  "/reports": "Reports",
  "/accounting/suppliers": "Accounting · Suppliers",
  "/accounting/invoices": "Accounting · Invoices",
  "/accounting/payments": "Accounting · Payments",
  "/accounting/income": "Accounting · Income",
  "/accounting/books": "Accounting · Books",
  "/accounting/bank-recon": "Accounting · Bank Recon",
  "/accounting/setup": "Accounting · Setup",
  "/accounting/audit": "Accounting · Audit",
  "/admin": "Admin · Overview",
  "/admin/users": "Admin · Users",
  "/admin/sites": "Admin · Sites",
  "/admin/schools": "Admin · Schools",
  "/admin/products": "Admin · Products",
  "/admin/suppliers": "Admin · Suppliers",
  "/admin/accounting": "Admin · Accounting",
  "/admin/notifications": "Admin · Notifications",
  "/admin/branding": "Admin · Branding",
  "/admin/audit": "Admin · Audit",
};

function displayDate() {
  return new Intl.DateTimeFormat("en-ZA", {
    timeZone: "Africa/Johannesburg",
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(new Date());
}

function initials(name: string) {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

function isActivePath(currentPath: string, linkPath: string) {
  return currentPath === linkPath || currentPath.startsWith(`${linkPath}/`);
}

export function AppShell({
  children,
  profile,
  role,
}: {
  children: ReactNode;
  profile: AuthenticatedProfile;
  role: DepotRole;
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const session = useDepotAuth();
  const comms = useCommsStore();
  const warehouse = useWarehouseStore();
  const accounting = useAccountingStore();
  const admin = useAdminStore();
  const syncStatus = useSyncStatusStore();
  const syncFailure = syncStatus.retryHint();
  const commsActor = commsActorFromSession(session);
  const unread = comms.unreadCount(profile.id);
  const myInbox = comms.inboxFor(profile.id).slice(0, 8);
  const prefs = comms.prefsFor(profile.id);
  const [siteScope, setSiteScope] = useState<SiteScope>(() => availableSiteScopes(role, profile.siteCode)[0] ?? "ALL");
  const [searchTerm, setSearchTerm] = useState("");
  const [commandOpen, setCommandOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [darkMode, setDarkMode] = useState(() => {
    if (typeof window === "undefined") return false;
    return window.localStorage.getItem("depot.theme") === "dark";
  });

  useEffect(() => {
    document.documentElement.classList.toggle("dark", darkMode);
    window.localStorage.setItem("depot.theme", darkMode ? "dark" : "light");
  }, [darkMode]);

  useEffect(() => {
    if (syncFailure) {
      toast.error(`Not synced · ${syncFailure.area}`, { id: "depot-sync-failure" });
    }
  }, [syncFailure?.id]);
  const siteScopes = availableSiteScopes(role, profile.siteCode);
  const switchLocked = isWarehouseSwitchLocked(role);
  const path = location.pathname;
  const pageTitle = PAGE_TITLES[path] ?? "Depot";

  const visibleOperations = OPERATIONS_LINKS.filter((item) => (item.roles as readonly DepotRole[]).includes(role));
  const visibleAccounting = role === "owner" || role === "finance" ? ACCOUNTING_LINKS : [];
  const visibleAdmin = role === "owner" || role === "site_admin";
  const contextValue = useMemo(
    () => ({ profile, role, siteScope, setSiteScope, searchTerm }),
    [profile, role, siteScope, searchTerm],
  );

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setCommandOpen(true);
      }
      if (event.key === "Escape") {
        setCommandOpen(false);
        setNotificationsOpen(false);
        setMobileNavOpen(false);
      }
    };
    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, []);

  useEffect(() => {
    setMobileNavOpen(false);
  }, [path]);

  async function signOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    clearDemoSession();
    clearDepotHydrateCache();
    resetDepotStores();
    const { error } = await supabase.auth.signOut();
    if (error) toast.error("You could not be signed out. Please try again.");
    await navigate({ to: "/login", replace: true });
  }

  const q = searchTerm.trim().toLowerCase();
  const searchItems = [...visibleOperations, ...visibleAccounting].filter((item) =>
    !q || item.label.toLowerCase().includes(q),
  );
  const schoolHits = warehouse.schools
    .filter((s) => !q || s.name.toLowerCase().includes(q) || s.emis.includes(q))
    .slice(0, 6);
  const productHits = warehouse.products
    .filter((p) => !q || p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q))
    .slice(0, 6);
  const poHits = accounting.purchaseOrders
    .filter((p) => !q || p.number.toLowerCase().includes(q))
    .slice(0, 6);
  const orderHits = warehouse.orders
    .filter((o) => !q || o.number.toLowerCase().includes(q) || o.schoolName.toLowerCase().includes(q))
    .slice(0, 6);
  const invoiceHits = accounting.invoices
    .filter((i) => !q || i.number.toLowerCase().includes(q))
    .slice(0, 6);
  const supplierHits = accounting.suppliers
    .filter((s) => !q || s.name.toLowerCase().includes(q))
    .slice(0, 6);
  const barcodeHits = [...warehouse.barcodeMap.entries()]
    .filter(([code]) => !!q && code.toLowerCase().includes(q))
    .slice(0, 6);
  const userHits = admin.users
    .filter((u) => !q || u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q))
    .slice(0, 6);
  const actionHits = [
    { label: "New GRN", path: "/receiving", roles: ["owner", "site_admin", "supervisor", "clerk_picker"] },
    { label: "Start pick", path: "/picking", roles: ["owner", "site_admin", "supervisor", "clerk_picker"] },
    { label: "Open expenses", path: "/expenses", roles: ["owner", "site_admin", "finance"] },
  ].filter((a) => a.roles.includes(role) && (!q || a.label.toLowerCase().includes(q)));
  const canOpenAdmin = role === "owner" || role === "site_admin";

  return (
    <DepotShellContext.Provider value={contextValue}>
      <div className="relative min-h-screen">
        <div className="depot-backdrop" aria-hidden="true" />
        {mobileNavOpen && (
          <button
            type="button"
            className="depot-drawer-overlay lg:hidden"
            aria-label="Close navigation"
            onClick={() => setMobileNavOpen(false)}
          />
        )}
        <div className="flex min-h-screen gap-3 p-3 max-lg:p-2">
          <aside
            className={`depot-sidebar glass-panel flex shrink-0 flex-col rounded-xl p-3 ${mobileNavOpen ? "is-open" : ""} lg:sticky lg:top-3 lg:h-[calc(100dvh-24px)]`}
            aria-label="Main navigation"
          >
            <div className="flex items-center justify-between gap-2 px-2 pb-4 pt-1">
              <Link to="/dashboard" className="flex min-w-0 items-center gap-2.5" aria-label="Depot dashboard">
                <img src="/depot-icon.svg" alt="" className="h-9 w-9 shrink-0" />
                <span className="min-w-0">
                  <span className="block text-lg font-bold tracking-tight leading-5">Depot</span>
                  <span className="mt-0.5 block text-[11px] font-medium uppercase tracking-wider text-muted-foreground">Stock control</span>
                </span>
              </Link>
              <Button
                variant="ghost"
                size="icon"
                className="lg:hidden"
                aria-label="Close navigation"
                onClick={() => setMobileNavOpen(false)}
              >
                <X />
              </Button>
            </div>

            <nav className="depot-soft-scrollbar flex-1 space-y-0.5 overflow-y-auto" aria-label="Depot sections">
              {visibleOperations.length > 0 && (
                <p className="depot-section-label px-2.5 pb-1.5 !text-muted-foreground">Operations</p>
              )}
              {visibleOperations.map((item) => {
                const Icon = item.icon;
                const active = isActivePath(path, item.path);
                return (
                  <Link
                    key={item.path}
                    to={item.path}
                    aria-current={active ? "page" : undefined}
                    className={`depot-nav-link flex min-h-11 cursor-pointer items-center gap-2.5 rounded-md px-2.5 text-[13px] font-semibold transition-colors ${active ? "is-active" : "text-muted-foreground hover:bg-accent hover:text-foreground"}`}
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="min-w-0 truncate">{item.label}</span>
                  </Link>
                );
              })}

              {visibleAccounting.length > 0 && (
                <div className={`${visibleOperations.length ? "mt-4 border-t pt-3" : ""} space-y-0.5 border-border/60`}>
                  <p className="depot-section-label px-2.5 pb-1.5 !text-muted-foreground">Accounting</p>
                  {visibleAccounting.map((item) => {
                    const Icon = item.icon;
                    const active = isActivePath(path, item.path);
                    return (
                      <Link
                        key={item.path}
                        to={item.path}
                        aria-current={active ? "page" : undefined}
                        className={`depot-nav-link flex min-h-11 cursor-pointer items-center gap-2.5 rounded-md px-2.5 text-[13px] font-semibold transition-colors ${active ? "is-active" : "text-muted-foreground hover:bg-accent hover:text-foreground"}`}
                      >
                        <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span className="min-w-0 truncate">{item.label.replace("Accounting · ", "")}</span>
                      </Link>
                    );
                  })}
                </div>
              )}

              {visibleAdmin && (
                <div className="mt-4 border-t border-border/60 pt-3">
                  <p className="depot-section-label px-2.5 pb-1.5 !text-muted-foreground">Administration</p>
                  <Link
                    to="/admin"
                    aria-current={path.startsWith("/admin") ? "page" : undefined}
                    className={`depot-nav-link flex min-h-11 cursor-pointer items-center gap-2.5 rounded-md px-2.5 text-[13px] font-semibold transition-colors ${path.startsWith("/admin") ? "is-active" : "text-muted-foreground hover:bg-accent hover:text-foreground"}`}
                  >
                    <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Admin</span>
                  </Link>
                </div>
              )}
            </nav>

            <div className="mt-3 border-t border-border/60 pt-3">
              <div className="flex min-w-0 items-center gap-2.5 px-1.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-xs font-bold text-primary">
                  {initials(profile.full_name)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-semibold">{profile.full_name}</span>
                  <span className="block truncate text-[11px] text-muted-foreground">{ROLE_LABELS[role]}</span>
                </span>
                <Button variant="ghost" size="icon" aria-label="Sign out" title="Sign out" onClick={signOut}>
                  <LogOut />
                </Button>
              </div>
            </div>
          </aside>

          <div className="depot-main flex min-h-[calc(100dvh-24px)] flex-col gap-3 max-lg:min-h-[calc(100dvh-16px)]">
            <header className="glass-panel flex min-h-[64px] flex-wrap items-center justify-between gap-3 rounded-xl px-3 py-2.5 lg:px-4">
              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                <Button
                  variant="ghost"
                  size="icon"
                  className="shrink-0 lg:hidden"
                  aria-label="Open navigation"
                  onClick={() => setMobileNavOpen(true)}
                >
                  <Menu />
                </Button>
                <div className="min-w-0">
                  <h1 className="truncate text-base font-bold tracking-tight leading-5">{pageTitle}</h1>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    Eastern Cape · {session.mode === "live" ? "Live" : "Example data"}
                  </p>
                </div>
              </div>

              <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:flex-nowrap">
                {(syncStatus.failures.length > 0 || syncStatus.hydrateError) && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-9 border-depot-warning/40 text-depot-warning"
                    onClick={() => {
                      syncStatus.clearFailures();
                      syncStatus.clearHydrateError();
                      clearDepotHydrateCache();
                      toast.message("Retry sync on next navigation");
                    }}
                  >
                    Not synced
                  </Button>
                )}
                <Select value={siteScope} onValueChange={(value) => setSiteScope(value as SiteScope)} disabled={switchLocked}>
                  <SelectTrigger aria-label="Selected warehouse" className="h-9 w-full min-w-[160px] bg-muted/60 sm:w-[180px]">
                    <Building2 className="mr-2 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {siteScopes.map((scope) => (
                      <SelectItem key={scope} value={scope}>
                        {scope === "ALL" ? "All warehouses" : SITE_NAMES[scope]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <div className="relative hidden w-[210px] md:block">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                  <Input
                    value={searchTerm}
                    onChange={(event) => setSearchTerm(event.target.value)}
                    onFocus={() => setCommandOpen(true)}
                    placeholder="Search schools, POs…"
                    aria-label="Search users, schools, and purchase orders"
                    className="h-9 bg-muted/60 pl-9"
                  />
                </div>
                <span className="hidden whitespace-nowrap px-2 text-sm font-medium text-muted-foreground xl:block">{displayDate()}</span>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={darkMode ? "Switch to light mode" : "Switch to dark mode"}
                  title={darkMode ? "Light mode" : "Dark mode"}
                  onClick={() => setDarkMode((v) => !v)}
                >
                  {darkMode ? <Sun /> : <Moon />}
                </Button>
                <div className="relative">
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
                    title="Notifications"
                    onClick={() => setNotificationsOpen((open) => !open)}
                    className="relative min-h-11 min-w-11"
                  >
                    <Bell />
                    {unread > 0 && (
                      <span className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-depot-warning px-1 text-[10px] font-bold text-white">
                        {unread > 9 ? "9+" : unread}
                      </span>
                    )}
                  </Button>
                  {notificationsOpen && (
                    <div className="glass-panel absolute right-0 top-12 z-30 w-[min(360px,calc(100vw-32px))] rounded-xl p-4">
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-bold">Inbox</p>
                        <div className="flex items-center gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              comms.markAllRead(commsActor);
                              toast.success("Marked all read");
                            }}
                          >
                            Mark all read
                          </Button>
                          <Button variant="ghost" size="icon" aria-label="Close notifications" onClick={() => setNotificationsOpen(false)}>
                            <X />
                          </Button>
                        </div>
                      </div>
                      <ul className="mt-3 max-h-64 space-y-2 overflow-auto text-sm">
                        {myInbox.map((item) => (
                          <li key={item.id} className={`rounded-lg border border-border px-3 py-2 ${item.readAt ? "opacity-70" : ""}`}>
                            <p className="font-medium">{item.title}</p>
                            <p className="text-muted-foreground line-clamp-2">{item.body}</p>
                            <div className="mt-1 flex flex-wrap gap-2">
                              <Link
                                to={item.deepLink as any}
                                className="text-xs font-semibold text-primary"
                                onClick={() => {
                                  comms.markRead(commsActor, item.id);
                                  setNotificationsOpen(false);
                                }}
                              >
                                Open
                              </Link>
                              {!item.readAt && (
                                <button
                                  type="button"
                                  className="text-xs text-muted-foreground"
                                  onClick={() => comms.markRead(commsActor, item.id)}
                                >
                                  Mark read
                                </button>
                              )}
                            </div>
                          </li>
                        ))}
                        {myInbox.length === 0 && (
                          <li className="text-muted-foreground">No notifications yet.</li>
                        )}
                      </ul>
                      <div className="mt-3 border-t border-border pt-3 text-xs">
                        <p className="mb-2 font-semibold">My alert preferences</p>
                        {(
                          [
                            ["mentions", "Mentions"],
                            ["approvals", "Approvals"],
                            ["alerts", "Alerts"],
                            ["announcements", "Announcements"],
                          ] as const
                        ).map(([key, label]) => (
                          <label key={key} className="mr-3 inline-flex items-center gap-1">
                            <input
                              type="checkbox"
                              checked={prefs[key]}
                              onChange={(e) => comms.setPrefs(commsActor, { [key]: e.target.checked })}
                            />
                            {label}
                          </label>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </header>

            <main className="depot-page-in flex-1 pb-6" key={path}>
              {children}
            </main>
            <footer className="px-2 pb-1 text-right text-xs text-muted-foreground">Depot · South Africa</footer>
          </div>
        </div>

        {commandOpen && (
          <div className="depot-command-overlay" role="presentation" onClick={() => setCommandOpen(false)}>
            <section
              className="depot-command-dialog glass-panel rounded-xl p-4"
              role="dialog"
              aria-modal="true"
              aria-labelledby="depot-command-title"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h2 id="depot-command-title" className="font-bold">Command bar</h2>
                  <p className="mt-1 text-sm text-muted-foreground">Jump to pages, schools, products, POs or users · Ctrl+K</p>
                </div>
                <Button variant="ghost" size="icon" aria-label="Close search" onClick={() => setCommandOpen(false)}><X /></Button>
              </div>
              <Input
                autoFocus
                value={searchTerm}
                onChange={(event) => setSearchTerm(event.target.value)}
                placeholder="Search schools, products, POs, users, pages"
                aria-label="Global search"
                className="mt-4 bg-background/70"
              />
              <div className="depot-panel-in mt-3 max-h-[50vh] space-y-3 overflow-y-auto">
                {actionHits.length > 0 && (
                  <div>
                    <p className="px-3 pb-1 text-[11px] font-bold uppercase text-muted-foreground">Actions</p>
                    {actionHits.map((item) => (
                      <Link
                        key={item.path + item.label}
                        to={item.path}
                        onClick={() => setCommandOpen(false)}
                        className="flex min-h-11 items-center rounded-lg px-3 text-sm font-semibold hover:bg-accent"
                      >
                        {item.label}
                      </Link>
                    ))}
                  </div>
                )}
                <div>
                  <p className="px-3 pb-1 text-[11px] font-bold uppercase text-muted-foreground">Pages</p>
                  {searchItems.map((item) => {
                    const Icon = item.icon;
                    return (
                      <Link
                        key={item.path}
                        to={item.path}
                        onClick={() => setCommandOpen(false)}
                        className="flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-semibold hover:bg-accent"
                      >
                        <Icon className="h-4 w-4 text-primary" aria-hidden="true" />
                        {item.label}
                      </Link>
                    );
                  })}
                </div>
                {schoolHits.length > 0 && (
                  <div>
                    <p className="px-3 pb-1 text-[11px] font-bold uppercase text-muted-foreground">Schools</p>
                    {schoolHits.map((s) => (
                      <Link
                        key={s.id}
                        to={canOpenAdmin ? "/admin/schools" : "/picking"}
                        search={canOpenAdmin ? ({ focus: s.id } as any) : undefined}
                        onClick={() => setCommandOpen(false)}
                        className="flex min-h-11 items-center rounded-lg px-3 text-sm hover:bg-accent"
                      >
                        {s.name} · {s.site}
                      </Link>
                    ))}
                  </div>
                )}
                {productHits.length > 0 && (
                  <div>
                    <p className="px-3 pb-1 text-[11px] font-bold uppercase text-muted-foreground">Products</p>
                    {productHits.map((p) => (
                      <Link
                        key={p.id}
                        to={canOpenAdmin ? "/admin/products" : "/stock"}
                        search={canOpenAdmin ? ({ focus: p.id } as any) : undefined}
                        onClick={() => setCommandOpen(false)}
                        className="flex min-h-11 items-center rounded-lg px-3 text-sm hover:bg-accent"
                      >
                        {p.name}
                      </Link>
                    ))}
                  </div>
                )}
                {orderHits.length > 0 && (
                  <div>
                    <p className="px-3 pb-1 text-[11px] font-bold uppercase text-muted-foreground">Orders</p>
                    {orderHits.map((o) => (
                      <Link
                        key={o.id}
                        to="/picking"
                        onClick={() => setCommandOpen(false)}
                        className="flex min-h-11 items-center rounded-lg px-3 text-sm hover:bg-accent"
                      >
                        {o.number} · {o.schoolName}
                      </Link>
                    ))}
                  </div>
                )}
                {poHits.length > 0 && (
                  <div>
                    <p className="px-3 pb-1 text-[11px] font-bold uppercase text-muted-foreground">Purchase orders</p>
                    {poHits.map((p) => (
                      <Link
                        key={p.id}
                        to="/purchases"
                        onClick={() => setCommandOpen(false)}
                        className="flex min-h-11 items-center rounded-lg px-3 text-sm hover:bg-accent"
                      >
                        {p.number} · {p.site} · {p.status}
                      </Link>
                    ))}
                  </div>
                )}
                {invoiceHits.length > 0 && (role === "owner" || role === "finance") && (
                  <div>
                    <p className="px-3 pb-1 text-[11px] font-bold uppercase text-muted-foreground">Invoices</p>
                    {invoiceHits.map((i) => (
                      <Link
                        key={i.id}
                        to="/accounting/invoices"
                        onClick={() => setCommandOpen(false)}
                        className="flex min-h-11 items-center rounded-lg px-3 text-sm hover:bg-accent"
                      >
                        {i.number} · R{i.total.toFixed(0)}
                      </Link>
                    ))}
                  </div>
                )}
                {supplierHits.length > 0 && (role === "owner" || role === "finance") && (
                  <div>
                    <p className="px-3 pb-1 text-[11px] font-bold uppercase text-muted-foreground">Suppliers</p>
                    {supplierHits.map((s) => (
                      <Link
                        key={s.id}
                        to="/accounting/suppliers"
                        onClick={() => setCommandOpen(false)}
                        className="flex min-h-11 items-center rounded-lg px-3 text-sm hover:bg-accent"
                      >
                        {s.name}
                      </Link>
                    ))}
                  </div>
                )}
                {barcodeHits.length > 0 && (
                  <div>
                    <p className="px-3 pb-1 text-[11px] font-bold uppercase text-muted-foreground">Barcodes</p>
                    {barcodeHits.map(([code, productId]) => {
                      const product = warehouse.products.find((p) => p.id === productId);
                      return (
                        <Link
                          key={code}
                          to="/stock"
                          onClick={() => setCommandOpen(false)}
                          className="flex min-h-11 items-center rounded-lg px-3 text-sm hover:bg-accent"
                        >
                          {code} · {product?.name ?? productId}
                        </Link>
                      );
                    })}
                  </div>
                )}
                {userHits.length > 0 && canOpenAdmin && (
                  <div>
                    <p className="px-3 pb-1 text-[11px] font-bold uppercase text-muted-foreground">Users</p>
                    {userHits.map((u) => (
                      <Link
                        key={u.id}
                        to="/admin/users"
                        onClick={() => setCommandOpen(false)}
                        className="flex min-h-11 items-center rounded-lg px-3 text-sm hover:bg-accent"
                      >
                        {u.name} · {u.role}
                      </Link>
                    ))}
                  </div>
                )}
                {searchItems.length === 0 &&
                  actionHits.length === 0 &&
                  schoolHits.length === 0 &&
                  productHits.length === 0 &&
                  poHits.length === 0 &&
                  orderHits.length === 0 &&
                  invoiceHits.length === 0 &&
                  supplierHits.length === 0 &&
                  barcodeHits.length === 0 &&
                  userHits.length === 0 && (
                  <p className="px-3 py-5 text-sm text-muted-foreground">No matches.</p>
                )}
              </div>
            </section>
          </div>
        )}
      </div>
    </DepotShellContext.Provider>
  );
}

export function canShellAccessPath(role: DepotRole, pathname: string) {
  return canAccessDepotPath(role, pathname);
}