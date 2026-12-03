import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";

import { AdminTabs } from "@/components/depot/admin-tabs";
import { useDepotShell } from "@/components/depot/app-shell";
import { StatusPill } from "@/components/depot/status-pill";
import { useAdminStore } from "@/hooks/use-admin-store";
import { useWarehouseStore } from "@/hooks/use-warehouse-store";
import { isSiteInScope } from "@/lib/depot-access";
import { SITE_NAMES } from "@/lib/depot-demo-data";

type Mode = "kpis" | "attention" | "recent";

const MODES: { id: Mode; label: string }[] = [
  { id: "kpis", label: "1. Sites KPIs" },
  { id: "attention", label: "2. Needs attention" },
  { id: "recent", label: "3. Recent changes" },
];

export function AdminOverviewPage() {
  const { siteScope, role } = useDepotShell();
  const admin = useAdminStore();
  const warehouse = useWarehouseStore();
  const [mode, setMode] = useState<Mode>("kpis");
  const [attentionKey, setAttentionKey] = useState<string | null>(null);
  const [recentKey, setRecentKey] = useState<string | null>(null);

  const sites = (["EL", "PE"] as const).filter((s) => siteScope === "ALL" || isSiteInScope(siteScope, s));
  const unmapped = warehouse.unmapped.filter((u) => siteScope === "ALL" || isSiteInScope(siteScope, u.site));
  const invites = admin
    .pendingInvites()
    .filter((u) => siteScope === "ALL" || u.site === null || isSiteInScope(siteScope, u.site));

  const recent = useMemo(
    () =>
      [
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
        .slice(0, 12)
        .map((r, i) => ({ ...r, key: `${r.when}-${i}` })),
    [admin.audit, warehouse.auditLog],
  );

  const attentionItems = useMemo(
    () => [
      ...unmapped.map((u) => ({ key: `unmapped:${u.id}`, kind: "unmapped" as const, unmapped: u })),
      ...invites.map((u) => ({ key: `invite:${u.id}`, kind: "invite" as const, invite: u })),
    ],
    [unmapped, invites],
  );
  const selectedAttention = attentionItems.find((i) => i.key === attentionKey) ?? attentionItems[0] ?? null;
  const selectedRecent = recent.find((r) => r.key === recentKey) ?? recent[0] ?? null;
  const attentionCount = unmapped.length + invites.length;

  return (
    <div className="depot-stagger space-y-4">
      <section className="glass-panel space-y-3 rounded-xl p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-lg font-semibold">Admin · Overview</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Site-scoped KPIs for {role === "site_admin" ? "your warehouse" : "both warehouses"}.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-sm">
            <StatusPill
              tone={attentionCount > 0 ? "warning" : "success"}
              label={attentionCount > 0 ? `${attentionCount} need attention` : "All clear"}
            />
          </div>
        </div>
        <AdminTabs />
        <ol className="flex flex-wrap gap-2">
          {MODES.map((m) => (
            <li key={m.id}>
              <button
                type="button"
                className={`inline-flex rounded-full border px-3 py-1 text-xs font-medium ${
                  mode === m.id
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border/60 text-muted-foreground hover:border-border hover:text-foreground"
                }`}
                onClick={() => setMode(m.id)}
              >
                {m.label}
              </button>
            </li>
          ))}
        </ol>
      </section>

      {mode === "kpis" && (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            {sites.map((code) => {
              const users = admin.users.filter(
                (u) => u.status === "active" && (u.site === code || u.site === null),
              ).length;
              const schools = warehouse.schools.filter((s) => s.site === code && s.status === "active").length;
              const products = warehouse.products.filter((p) => !p.disabledAtSite[code]).length;
              return (
                <section key={code} className="glass-panel rounded-xl p-4">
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
            <button
              type="button"
              className="glass-panel block rounded-xl p-4 text-left transition-colors hover:bg-accent/40"
              onClick={() => setMode("attention")}
            >
              <p className="text-xs font-bold uppercase text-muted-foreground">Unmapped codes</p>
              <p className="mt-1 text-3xl font-bold">{unmapped.length}</p>
              <p className="text-sm text-muted-foreground">In the receiving queue · see Needs attention</p>
            </button>
            <button
              type="button"
              className="glass-panel block rounded-xl p-4 text-left transition-colors hover:bg-accent/40"
              onClick={() => setMode("attention")}
            >
              <p className="text-xs font-bold uppercase text-muted-foreground">Pending invites</p>
              <p className="mt-1 text-3xl font-bold">{invites.length}</p>
              <p className="text-sm text-muted-foreground">Not yet accepted · see Needs attention</p>
            </button>
          </div>
        </div>
      )}

      {mode === "attention" && (
        <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
          <section className="glass-table overflow-hidden rounded-xl">
            <div className="border-b border-border/70 px-4 py-3 text-sm font-semibold">
              Unmapped barcodes & pending invites ({attentionItems.length})
            </div>
            <ul className="divide-y divide-border/60">
              {attentionItems.map((item) => (
                <li key={item.key}>
                  <button
                    type="button"
                    className={`flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-sm ${
                      selectedAttention?.key === item.key ? "bg-accent/50" : ""
                    }`}
                    onClick={() => setAttentionKey(item.key)}
                  >
                    {item.kind === "unmapped" ? (
                      <>
                        <span>
                          <span className="block font-medium">{item.unmapped.code}</span>
                          <span className="text-muted-foreground">
                            {item.unmapped.receipt} · {SITE_NAMES[item.unmapped.site]}
                          </span>
                        </span>
                        <StatusPill tone="warning" label="Unmapped" />
                      </>
                    ) : (
                      <>
                        <span>
                          <span className="block font-medium">{item.invite.name}</span>
                          <span className="text-muted-foreground">
                            {item.invite.role} · {item.invite.site ? SITE_NAMES[item.invite.site] : "Both sites"}
                          </span>
                        </span>
                        <StatusPill tone="pending" label="Invited" />
                      </>
                    )}
                  </button>
                </li>
              ))}
              {attentionItems.length === 0 && (
                <li className="px-4 py-6 text-sm text-muted-foreground">
                  No unmapped codes or pending invites in this scope.
                </li>
              )}
            </ul>
          </section>

          <section className="glass-panel space-y-3 rounded-xl p-4 text-sm">
            {!selectedAttention ? (
              <p className="text-muted-foreground">Nothing needs attention right now.</p>
            ) : selectedAttention.kind === "unmapped" ? (
              <>
                <h2 className="text-lg font-semibold">{selectedAttention.unmapped.code}</h2>
                <dl className="space-y-2">
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">Receipt</dt>
                    <dd>{selectedAttention.unmapped.receipt}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">Site</dt>
                    <dd>{SITE_NAMES[selectedAttention.unmapped.site]}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">Scanned</dt>
                    <dd>{new Date(selectedAttention.unmapped.scannedAt).toLocaleString()}</dd>
                  </div>
                </dl>
                <Link to="/admin/products" className="inline-block font-semibold text-primary">
                  Map this code →
                </Link>
              </>
            ) : (
              <>
                <h2 className="text-lg font-semibold">{selectedAttention.invite.name}</h2>
                <dl className="space-y-2">
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">Role</dt>
                    <dd>{selectedAttention.invite.role}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">Site</dt>
                    <dd>
                      {selectedAttention.invite.site ? SITE_NAMES[selectedAttention.invite.site] : "Both sites"}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">Status</dt>
                    <dd>
                      <StatusPill tone="pending" label="Invited" />
                    </dd>
                  </div>
                </dl>
                <Link to="/admin/users" className="inline-block font-semibold text-primary">
                  Manage users →
                </Link>
              </>
            )}
          </section>
        </div>
      )}

      {mode === "recent" && (
        <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
          <section className="glass-table overflow-hidden rounded-xl">
            <div className="flex items-center justify-between border-b border-border/70 px-4 py-3">
              <h2 className="text-sm font-semibold">Recent admin changes</h2>
              <Link to="/admin/audit" className="text-sm font-semibold text-primary">
                Full audit →
              </Link>
            </div>
            <ul className="divide-y divide-border/60">
              {recent.map((r) => (
                <li key={r.key}>
                  <button
                    type="button"
                    className={`w-full px-4 py-3 text-left text-sm ${
                      selectedRecent?.key === r.key ? "bg-accent/50" : ""
                    }`}
                    onClick={() => setRecentKey(r.key)}
                  >
                    <p className="font-medium">{r.action}</p>
                    <p className="text-muted-foreground">
                      {new Date(r.when).toLocaleString()} · {r.who}
                    </p>
                  </button>
                </li>
              ))}
              {recent.length === 0 && (
                <li className="px-4 py-6 text-sm text-muted-foreground">No recent changes yet.</li>
              )}
            </ul>
          </section>

          <section className="glass-panel space-y-3 rounded-xl p-4 text-sm">
            {!selectedRecent ? (
              <p className="text-muted-foreground">Select a change for detail.</p>
            ) : (
              <>
                <h2 className="text-lg font-semibold">{selectedRecent.action}</h2>
                <dl className="space-y-2">
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">When</dt>
                    <dd>{new Date(selectedRecent.when).toLocaleString()}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">Who</dt>
                    <dd>{selectedRecent.who}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">Record</dt>
                    <dd className="text-right">{selectedRecent.record}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">Site</dt>
                    <dd>{selectedRecent.site}</dd>
                  </div>
                </dl>
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
