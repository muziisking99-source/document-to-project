import { Link } from "@tanstack/react-router";

import { AdminTabs } from "@/components/depot/admin-tabs";
import { useDepotShell } from "@/components/depot/app-shell";
import { StatusPill } from "@/components/depot/status-pill";
import { useAdminStore } from "@/hooks/use-admin-store";
import { useWarehouseStore } from "@/hooks/use-warehouse-store";
import { isSiteInScope } from "@/lib/depot-access";
import { SITE_NAMES } from "@/lib/depot-demo-data";

export function AdminOverviewPage() {
  const { siteScope, role } = useDepotShell();
  const admin = useAdminStore();
  const warehouse = useWarehouseStore();

  const sites = (["EL", "PE"] as const).filter((s) => siteScope === "ALL" || isSiteInScope(siteScope, s));
  const unmapped = warehouse.unmapped.filter((u) => siteScope === "ALL" || isSiteInScope(siteScope, u.site));
  const invites = admin.pendingInvites().filter((u) => siteScope === "ALL" || u.site === null || isSiteInScope(siteScope, u.site));
  const recent = [
    ...admin.audit.map((a) => ({
      when: a.occurredAt,
      who: a.who,
      action: a.action,
      record: a.record,
      site: a.site === "ALL" || !a.site ? "All sites" : SITE_NAMES[a.site],
    })),
    ...warehouse.auditLog.map((a) => ({
      when: a.occurredAt,
      who: a.actorName,
      action: a.action,
      record: `${a.recordType} · ${a.recordId}`,
      site: a.site ? SITE_NAMES[a.site] : "All sites",
    })),
  ]
    .sort((a, b) => b.when.localeCompare(a.when))
    .slice(0, 12);

  return (
    <div className="depot-stagger space-y-4">
      <section className="glass-panel space-y-3 rounded-2xl p-4">
        <h1 className="text-lg font-semibold">Admin · Overview</h1>
        <AdminTabs />
        <p className="text-sm text-muted-foreground">
          Site-scoped KPIs for {role === "site_admin" ? "your warehouse" : "both warehouses"}.
        </p>
      </section>

      <div className="grid gap-4 sm:grid-cols-2">
        {sites.map((code) => {
          const users = admin.users.filter((u) => u.status === "active" && (u.site === code || u.site === null)).length;
          const schools = warehouse.schools.filter((s) => s.site === code && s.status === "active").length;
          const products = warehouse.products.filter((p) => !p.disabledAtSite[code]).length;
          return (
            <section key={code} className="glass-panel rounded-2xl p-4">
              <h2 className="text-sm font-semibold">{SITE_NAMES[code]}</h2>
              <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
                <div>
                  <dt className="text-xs text-muted-foreground">Users</dt>
                  <dd className="text-2xl font-bold">{users}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Schools</dt>
                  <dd className="text-2xl font-bold">{schools}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Products</dt>
                  <dd className="text-2xl font-bold">{products}</dd>
                </div>
              </dl>
            </section>
          );
        })}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Link to="/admin/products" className="glass-panel block rounded-2xl p-4 transition-colors hover:bg-accent/40">
          <p className="text-xs font-bold uppercase text-muted-foreground">Unmapped codes</p>
          <p className="mt-1 text-3xl font-bold">{unmapped.length}</p>
          <p className="text-sm text-muted-foreground">In the receiving queue</p>
        </Link>
        <Link to="/admin/users" className="glass-panel block rounded-2xl p-4 transition-colors hover:bg-accent/40">
          <p className="text-xs font-bold uppercase text-muted-foreground">Pending invites</p>
          <p className="mt-1 text-3xl font-bold">{invites.length}</p>
          <p className="text-sm text-muted-foreground">Not yet accepted</p>
        </Link>
      </div>

      <section className="glass-table overflow-hidden rounded-2xl">
        <div className="border-b border-border/70 px-4 py-3 text-sm font-semibold">Unmapped barcodes</div>
        <ul className="divide-y divide-border/60">
          {unmapped.map((u) => (
            <li key={u.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
              <div>
                <p className="font-medium">{u.code}</p>
                <p className="text-muted-foreground">
                  {u.receipt} · {SITE_NAMES[u.site]} · {new Date(u.scannedAt).toLocaleString()}
                </p>
              </div>
              <Link to="/admin/products" className="text-sm font-semibold text-primary">
                Map ?
              </Link>
            </li>
          ))}
          {unmapped.length === 0 && (
            <li className="px-4 py-6 text-sm text-muted-foreground">No unmapped codes in this scope.</li>
          )}
        </ul>
      </section>

      <section className="glass-table overflow-hidden rounded-2xl">
        <div className="border-b border-border/70 px-4 py-3 text-sm font-semibold">Pending invites</div>
        <ul className="divide-y divide-border/60">
          {invites.map((u) => (
            <li key={u.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
              <div>
                <p className="font-medium">{u.name}</p>
                <p className="text-muted-foreground">
                  {u.role} · {u.site ? SITE_NAMES[u.site] : "Both sites"}
                </p>
              </div>
              <StatusPill tone="pending" label="Invited" />
            </li>
          ))}
          {invites.length === 0 && (
            <li className="px-4 py-6 text-sm text-muted-foreground">No pending invites.</li>
          )}
        </ul>
      </section>

      <section className="glass-table overflow-hidden rounded-2xl">
        <div className="flex items-center justify-between border-b border-border/70 px-4 py-3">
          <h2 className="text-sm font-semibold">Recent admin changes</h2>
          <Link to="/admin/audit" className="text-sm font-semibold text-primary">
            Full audit ?
          </Link>
        </div>
        <ul className="divide-y divide-border/60">
          {recent.map((r, i) => (
            <li key={`${r.when}-${i}`} className="grid gap-1 px-4 py-3 text-sm sm:grid-cols-5">
              <span className="text-muted-foreground">{new Date(r.when).toLocaleString()}</span>
              <span>{r.who}</span>
              <span>{r.action}</span>
              <span className="truncate">{r.record}</span>
              <span className="text-muted-foreground">{r.site}</span>
            </li>
          ))}
          {recent.length === 0 && (
            <li className="px-4 py-6 text-sm text-muted-foreground">No recent changes yet.</li>
          )}
        </ul>
      </section>
    </div>
  );
}
