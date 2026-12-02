import { useMemo, useState } from "react";
import { toast } from "sonner";

import { AdminTabs } from "@/components/depot/admin-tabs";
import { useDepotShell } from "@/components/depot/app-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAdminStore } from "@/hooks/use-admin-store";
import { useAccountingStore } from "@/hooks/use-accounting-store";
import { useWarehouseStore } from "@/hooks/use-warehouse-store";
import { isSiteInScope } from "@/lib/depot-access";
import { SITE_NAMES, type SiteCode } from "@/lib/depot-demo-data";
import { exportAuditCsv } from "@/lib/depot-admin/rules";
import { VirtualList } from "@/lib/depot-perf/virtual-list";

export function AdminAuditPage() {
  const { siteScope, role } = useDepotShell();
  const admin = useAdminStore();
  const warehouse = useWarehouseStore();
  const accounting = useAccountingStore();
  const [q, setQ] = useState("");

  const rows = useMemo(() => {
    const merged = [
      ...admin.audit.map((a) => ({
        when: a.occurredAt,
        who: a.who,
        action: a.action,
        record: a.record,
        site: (a.site === "ALL" || !a.site ? null : a.site) as SiteCode | null,
        siteLabel: a.site === "ALL" || !a.site ? "All sites" : SITE_NAMES[a.site],
      })),
      ...warehouse.auditLog.map((a) => ({
        when: a.occurredAt,
        who: a.actorName,
        action: a.action,
        record: `${a.recordType}:${a.recordId}`,
        site: a.site,
        siteLabel: a.site ? SITE_NAMES[a.site] : "All sites",
      })),
      ...accounting.audit.map((a) => ({
        when: a.at,
        who: a.who,
        action: a.action,
        record: a.record,
        site: null as SiteCode | null,
        siteLabel: "All sites",
      })),
    ]
      .filter((r) => siteScope === "ALL" || !r.site || isSiteInScope(siteScope, r.site))
      .filter((r) => {
        if (!q.trim()) return true;
        const hay = `${r.who} ${r.action} ${r.record}`.toLowerCase();
        return hay.includes(q.trim().toLowerCase());
      })
      .sort((a, b) => b.when.localeCompare(a.when));
    return merged;
  }, [admin.audit, warehouse.auditLog, accounting.audit, siteScope, q]);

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
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "depot-audit.csv";
    a.click();
    URL.revokeObjectURL(url);
    toast.success("CSV exported");
  }

  function downloadExcelish() {
    // Demo: tab-separated for Excel; full xlsx is Phase 5 polish
    const header = "When\tWho\tAction\tRecord\tSite";
    const body = rows.map((r) => `${r.when}\t${r.who}\t${r.action}\t${r.record}\t${r.siteLabel}`).join("\n");
    const blob = new Blob([[header, body].join("\n")], { type: "application/vnd.ms-excel" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "depot-export.xls";
    a.click();
    URL.revokeObjectURL(url);
    toast.success(role === "owner" ? "Full export downloaded" : "Site-scoped export downloaded");
  }

  return (
    <div className="depot-stagger space-y-4">
      <section className="glass-panel space-y-3 rounded-2xl p-4">
        <h1 className="text-lg font-semibold">Admin · Audit log & data</h1>
        <AdminTabs />
        <p className="text-sm text-muted-foreground">
          Immutable trail. Site Admins see their site only. Finance uses Accounting · Audit instead.
        </p>
        <div className="flex flex-wrap gap-2">
          <Input className="max-w-xs" placeholder="Search action or record" value={q} onChange={(e) => setQ(e.target.value)} />
          <Button type="button" variant="outline" onClick={downloadCsv}>
            Export CSV
          </Button>
          <Button type="button" variant="outline" onClick={downloadExcelish}>
            Excel export
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              try {
                admin.deleteAuditEntry("any");
              } catch (error) {
                toast.error(error instanceof Error ? error.message : "Blocked");
              }
            }}
          >
            Try delete entry
          </Button>
        </div>
      </section>

      <section className="glass-panel space-y-2 rounded-2xl p-4 text-sm">
        <h2 className="font-semibold">Backup status</h2>
        <p>Last success: {admin.backup.lastSuccessAt ? new Date(admin.backup.lastSuccessAt).toLocaleString() : ""}</p>
        <p>
          Last failure:{" "}
          {admin.backup.lastFailureAt
            ? `${new Date(admin.backup.lastFailureAt).toLocaleString()} · ${admin.backup.lastFailureReason}`
            : "None"}
        </p>
      </section>

      <section className="glass-table overflow-hidden rounded-2xl">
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

      <section className="glass-table overflow-hidden rounded-2xl">
        <div className="border-b border-border/70 px-4 py-3 text-sm font-semibold">Audit entries ({rows.length})</div>
        <VirtualList
          items={rows}
          rowHeight={56}
          height={480}
          renderRow={(r) => (
            <div className="grid h-14 items-center gap-1 border-b border-border/60 px-4 text-sm sm:grid-cols-5">
              <span className="text-muted-foreground">{new Date(r.when).toLocaleString()}</span>
              <span>{r.who}</span>
              <span>{r.action}</span>
              <span className="truncate">{r.record}</span>
              <span className="text-muted-foreground">{r.siteLabel}</span>
            </div>
          )}
        />
      </section>
    </div>
  );
}
