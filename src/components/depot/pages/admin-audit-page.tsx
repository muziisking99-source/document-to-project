import { useMemo, useState } from "react";
import { toast } from "sonner";

import { AdminTabs } from "@/components/depot/admin-tabs";
import { useDepotShell } from "@/components/depot/app-shell";
import { StatusPill } from "@/components/depot/status-pill";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAdminStore } from "@/hooks/use-admin-store";
import { useAccountingStore } from "@/hooks/use-accounting-store";
import { useWarehouseStore } from "@/hooks/use-warehouse-store";
import { isSiteInScope } from "@/lib/depot-access";
import { SITE_NAMES, type SiteCode } from "@/lib/depot-demo-data";
import { exportAuditCsv } from "@/lib/depot-admin/rules";
import { VirtualList } from "@/lib/depot-perf/virtual-list";

type Mode = "browse" | "export";
type Source = "admin" | "warehouse" | "accounting";

const MODES: { id: Mode; label: string }[] = [
  { id: "browse", label: "1. Browse" },
  { id: "export", label: "2. Export CSV" },
];

const SOURCE_FILTERS = [
  { id: "all", label: "All" },
  { id: "admin", label: "Admin" },
  { id: "warehouse", label: "Warehouse" },
  { id: "accounting", label: "Accounting" },
] as const;

type SourceFilter = (typeof SOURCE_FILTERS)[number]["id"];

type Row = {
  key: string;
  source: Source;
  when: string;
  who: string;
  action: string;
  record: string;
  site: SiteCode | null;
  siteLabel: string;
};

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function AdminAuditPage() {
  const { siteScope, role } = useDepotShell();
  const admin = useAdminStore();
  const warehouse = useWarehouseStore();
  const accounting = useAccountingStore();
  const [mode, setMode] = useState<Mode>("browse");
  const [q, setQ] = useState("");
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>("all");
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const all = useMemo<Row[]>(
    () => [
      ...admin.audit.map((a, i) => ({
        key: `admin:${i}`,
        source: "admin" as const,
        when: a.occurredAt,
        who: a.who,
        action: a.action,
        record: a.record,
        site: (a.site === "ALL" || !a.site ? null : a.site) as SiteCode | null,
        siteLabel: a.site === "ALL" || !a.site ? "All sites" : SITE_NAMES[a.site],
      })),
      ...warehouse.auditLog.map((a, i) => ({
        key: `warehouse:${i}`,
        source: "warehouse" as const,
        when: a.occurredAt,
        who: a.actorName,
        action: a.action,
        record: `${a.recordType}:${a.recordId}`,
        site: a.site,
        siteLabel: a.site ? SITE_NAMES[a.site] : "All sites",
      })),
      ...accounting.audit.map((a, i) => ({
        key: `accounting:${i}`,
        source: "accounting" as const,
        when: a.at,
        who: a.who,
        action: a.action,
        record: a.record,
        site: null as SiteCode | null,
        siteLabel: "All sites",
      })),
    ],
    [admin.audit, warehouse.auditLog, accounting.audit],
  );

  const rows = useMemo(
    () =>
      all
        .filter((r) => siteScope === "ALL" || !r.site || isSiteInScope(siteScope, r.site))
        .filter((r) => sourceFilter === "all" || r.source === sourceFilter)
        .filter((r) => {
          if (!q.trim()) return true;
          const hay = `${r.who} ${r.action} ${r.record}`.toLowerCase();
          return hay.includes(q.trim().toLowerCase());
        })
        .sort((a, b) => b.when.localeCompare(a.when)),
    [all, siteScope, sourceFilter, q],
  );

  const selected = rows.find((r) => r.key === selectedKey) ?? rows[0] ?? null;

  const people = useMemo(() => {
    const byWho = new Map<string, number>();
    for (const r of rows) byWho.set(r.who, (byWho.get(r.who) ?? 0) + 1);
    return [...byWho.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  }, [rows]);

  function downloadCsv() {
    const csv = exportAuditCsv(
      rows.map((r) => ({
        when: r.when,
        who: r.who,
        action: r.action,
        record: r.record,
        site: r.siteLabel,
      })),
    );
    download(new Blob([csv], { type: "text/csv" }), "depot-audit.csv");
    toast.success("CSV exported");
  }

  function downloadExcelish() {
    // Demo: tab-separated for Excel; full xlsx is Phase 5 polish
    const header = "When\tWho\tAction\tRecord\tSite";
    const body = rows.map((r) => `${r.when}\t${r.who}\t${r.action}\t${r.record}\t${r.siteLabel}`).join("\n");
    download(new Blob([[header, body].join("\n")], { type: "application/vnd.ms-excel" }), "depot-export.xls");
    toast.success(role === "owner" ? "Full export downloaded" : "Site-scoped export downloaded");
  }

  const sourceChips = (
    <div className="flex flex-wrap gap-2">
      {SOURCE_FILTERS.map((f) => (
        <button
          key={f.id}
          type="button"
          className={`rounded-full border px-3 py-1 text-xs ${
            sourceFilter === f.id ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground"
          }`}
          onClick={() => setSourceFilter(f.id)}
        >
          {f.label}
        </button>
      ))}
    </div>
  );

  return (
    <div className="depot-stagger space-y-4">
      <section className="glass-panel space-y-3 rounded-xl p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-lg font-semibold">Admin · Audit log & data</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Immutable trail. Site Admins see their site only. Finance uses Accounting · Audit instead.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-sm">
            <StatusPill tone="muted" label={`${all.length} entries`} />
            <StatusPill tone="pending" label={`${rows.length} shown`} />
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

      {mode === "browse" && (
        <div className="grid gap-4 lg:grid-cols-[1.2fr_0.8fr]">
          <section className="glass-table overflow-hidden rounded-xl">
            <div className="space-y-3 border-b border-border/70 px-4 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold">Audit entries ({rows.length})</h2>
                <Button type="button" size="sm" variant="outline" onClick={() => setMode("export")}>
                  Export
                </Button>
              </div>
              <Input
                className="h-9"
                placeholder="Search action, record, who…"
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
              {sourceChips}
            </div>
            {rows.length === 0 ? (
              <p className="px-4 py-6 text-sm text-muted-foreground">No entries match this filter.</p>
            ) : (
              <VirtualList
                items={rows}
                rowHeight={64}
                height={480}
                renderRow={(r) => (
                  <button
                    type="button"
                    className={`block h-16 w-full border-b border-border/60 px-4 text-left text-sm ${
                      selected?.key === r.key ? "bg-accent/50" : ""
                    }`}
                    onClick={() => setSelectedKey(r.key)}
                  >
                    <p className="truncate font-medium">{r.action}</p>
                    <p className="truncate text-muted-foreground">
                      {new Date(r.when).toLocaleString()} · {r.who} · {r.siteLabel}
                    </p>
                  </button>
                )}
              />
            )}
          </section>

          <section className="glass-panel space-y-3 rounded-xl p-4 text-sm">
            {!selected ? (
              <p className="text-muted-foreground">Select an entry for detail.</p>
            ) : (
              <>
                <h2 className="text-lg font-semibold">{selected.action}</h2>
                <dl className="space-y-2">
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">When</dt>
                    <dd>{new Date(selected.when).toLocaleString()}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">Who</dt>
                    <dd>{selected.who}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">Record</dt>
                    <dd className="text-right">{selected.record}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">Site</dt>
                    <dd>{selected.siteLabel}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">Source</dt>
                    <dd className="capitalize">{selected.source}</dd>
                  </div>
                </dl>
              </>
            )}
          </section>
        </div>
      )}

      {mode === "export" && (
        <div className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-2">
            <section className="glass-panel space-y-3 rounded-xl p-4">
              <h2 className="text-sm font-semibold">Export filtered audit</h2>
              <p className="text-sm text-muted-foreground">
                Uses the same search and source filter as Browse. Currently {rows.length} row
                {rows.length === 1 ? "" : "s"}.
              </p>
              <Input
                className="h-9"
                placeholder="Search action, record, who…"
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
              {sourceChips}
              <div className="flex flex-wrap gap-2">
                <Button type="button" onClick={downloadCsv} disabled={rows.length === 0}>
                  Download CSV
                </Button>
                <Button type="button" variant="outline" onClick={downloadExcelish} disabled={rows.length === 0}>
                  Excel export
                </Button>
              </div>
            </section>

            <section className="glass-table rounded-xl p-4">
              <h2 className="text-sm font-semibold">Activity by person</h2>
              <ul className="mt-3 space-y-2 text-sm">
                {people.map(([who, n]) => (
                  <li
                    key={who}
                    className="flex items-center justify-between rounded-lg border border-border/70 px-3 py-2"
                  >
                    <span>{who}</span>
                    <span className="text-muted-foreground">{n}</span>
                  </li>
                ))}
                {people.length === 0 && <li className="text-muted-foreground">No audit entries in this filter.</li>}
              </ul>
            </section>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <section className="glass-panel space-y-2 rounded-xl p-4 text-sm">
              <h2 className="font-semibold">Backup status</h2>
              <p>
                Last success:{" "}
                {admin.backup.lastSuccessAt ? new Date(admin.backup.lastSuccessAt).toLocaleString() : "—"}
              </p>
              <p>
                Last failure:{" "}
                {admin.backup.lastFailureAt
                  ? `${new Date(admin.backup.lastFailureAt).toLocaleString()} · ${admin.backup.lastFailureReason}`
                  : "None"}
              </p>
            </section>

            <section className="glass-table overflow-hidden rounded-xl">
              <div className="border-b border-border/70 px-4 py-3 text-sm font-semibold">CSV import results</div>
              <ul className="divide-y divide-border/60">
                {admin.importResults.map((r) => (
                  <li key={r.id} className="px-4 py-3 text-sm">
                    <p className="font-medium">
                      {r.kind} · +{r.added} · {r.errors} errors
                    </p>
                    <p className="text-muted-foreground">
                      {new Date(r.at).toLocaleString()} · {r.who}
                    </p>
                  </li>
                ))}
                {admin.importResults.length === 0 && (
                  <li className="px-4 py-6 text-sm text-muted-foreground">No imports recorded yet.</li>
                )}
              </ul>
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
