import { useMemo, useState } from "react";
import { toast } from "sonner";

import { StatusPill } from "@/components/depot/status-pill";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAccountingStore } from "@/hooks/use-accounting-store";

type Mode = "browse" | "export";

const MODES: { id: Mode; label: string }[] = [
  { id: "browse", label: "1. Browse" },
  { id: "export", label: "2. Export" },
];

const ACTION_FILTERS = [
  { id: "all", label: "All" },
  { id: "supplier", label: "Suppliers" },
  { id: "bank", label: "Bank" },
  { id: "invoice", label: "Invoices" },
  { id: "payment", label: "Payments" },
  { id: "fnb", label: "Recon" },
  { id: "period", label: "Periods" },
  { id: "doe", label: "Income" },
  { id: "journal", label: "Journals" },
] as const;

function matchesFilter(action: string, filter: string) {
  if (filter === "all") return true;
  const a = action.toLowerCase();
  if (filter === "supplier") return a.includes("supplier") || a.includes("bank_change");
  if (filter === "bank") return a.includes("bank");
  if (filter === "invoice") return a.includes("invoice");
  if (filter === "payment") return a.includes("payment");
  if (filter === "fnb") return a.includes("fnb") || a.includes("bank_match") || a.includes("recon");
  if (filter === "period") return a.includes("period") || a.includes("lock");
  if (filter === "doe") return a.includes("doe");
  if (filter === "journal") return a.includes("journal") || a.includes("budget") || a.includes("chart");
  return true;
}

export function AccountingAuditPage() {
  const store = useAccountingStore();
  const [mode, setMode] = useState<Mode>("browse");
  const [query, setQuery] = useState("");
  const [actionFilter, setActionFilter] = useState<(typeof ACTION_FILTERS)[number]["id"]>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return store.audit.filter((row) => {
      if (!matchesFilter(row.action, actionFilter)) return false;
      if (!q) return true;
      return (
        row.action.toLowerCase().includes(q) ||
        row.record.toLowerCase().includes(q) ||
        row.who.toLowerCase().includes(q)
      );
    });
  }, [store.audit, query, actionFilter]);

  const selected = store.audit.find((r) => r.id === selectedId) ?? filtered[0] ?? null;

  const counts = useMemo(() => {
    const byWho = new Map<string, number>();
    for (const row of store.audit) {
      byWho.set(row.who, (byWho.get(row.who) ?? 0) + 1);
    }
    return {
      total: store.audit.length,
      shown: filtered.length,
      people: [...byWho.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5),
    };
  }, [store.audit, filtered.length]);

  function exportCsv() {
    const header = "At,Who,Action,Record\n";
    const rows = filtered.map(
      (r) =>
        `"${r.at}","${r.who.replaceAll('"', '""')}","${r.action.replaceAll('"', '""')}","${r.record.replaceAll('"', '""')}"`,
    );
    const blob = new Blob([header + rows.join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `depot-accounting-audit-${actionFilter}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${rows.length} rows`);
  }

  return (
    <div className="depot-stagger space-y-4 pb-28">
      <section className="glass-panel rounded-xl p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold tracking-tight">Accounting · Audit</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Read-only trail for both sites — suppliers, bank changes, invoices, payments, recon, VAT and locks.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-sm">
            <StatusPill tone="muted" label={`${counts.total} entries`} />
            <StatusPill tone="pending" label={`${counts.shown} shown`} />
          </div>
        </div>

        <ol className="mt-4 flex flex-wrap gap-2">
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
          <section className="glass-table rounded-xl p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">Audit log</h2>
              <Button type="button" size="sm" variant="outline" onClick={() => setMode("export")}>
                Export
              </Button>
            </div>
            <Input
              className="mt-3 h-9"
              placeholder="Search action, record, who…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <div className="mt-3 flex flex-wrap gap-2">
              {ACTION_FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  className={`rounded-full border px-3 py-1 text-xs ${
                    actionFilter === f.id
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border text-muted-foreground"
                  }`}
                  onClick={() => setActionFilter(f.id)}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <ul className="mt-3 max-h-[520px] space-y-2 overflow-auto">
              {filtered.map((row) => (
                <li key={row.id}>
                  <button
                    type="button"
                    className={`w-full rounded-lg border px-3 py-3 text-left text-sm ${
                      selected?.id === row.id
                        ? "border-primary bg-primary/10"
                        : "border-border hover:border-primary/40"
                    }`}
                    onClick={() => setSelectedId(row.id)}
                  >
                    <p className="font-medium">{row.action}</p>
                    <p className="mt-1 text-muted-foreground">
                      {new Date(row.at).toLocaleString()} · {row.who}
                    </p>
                  </button>
                </li>
              ))}
              {filtered.length === 0 && (
                <p className="px-1 py-4 text-sm text-muted-foreground">No entries match this filter.</p>
              )}
            </ul>
          </section>

          <section className="glass-panel rounded-xl p-4">
            {!selected ? (
              <p className="text-sm text-muted-foreground">Select an entry for detail.</p>
            ) : (
              <div className="space-y-3 text-sm">
                <h2 className="text-lg font-semibold">{selected.action}</h2>
                <dl className="space-y-2">
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">When</dt>
                    <dd>{new Date(selected.at).toLocaleString()}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">Who</dt>
                    <dd>{selected.who}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">Record</dt>
                    <dd className="text-right">{selected.record}</dd>
                  </div>
                </dl>
                <p className="rounded-lg border border-border/70 bg-muted/30 p-3 text-muted-foreground">
                  Accounting audit is read-only. The full Admin audit (users, schools, etc.) lives under Admin ·
                  Audit.
                </p>
              </div>
            )}
          </section>
        </div>
      )}

      {mode === "export" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <section className="glass-panel rounded-xl p-4 space-y-3">
            <h2 className="text-sm font-semibold">Export filtered CSV</h2>
            <p className="text-sm text-muted-foreground">
              Uses the same search and action filter as Browse. Currently {filtered.length} row
              {filtered.length === 1 ? "" : "s"}.
            </p>
            <div className="flex flex-wrap gap-2">
              {ACTION_FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  className={`rounded-full border px-3 py-1 text-xs ${
                    actionFilter === f.id
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border text-muted-foreground"
                  }`}
                  onClick={() => setActionFilter(f.id)}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <Button type="button" onClick={exportCsv} disabled={filtered.length === 0}>
              Download CSV
            </Button>
          </section>

          <section className="glass-table rounded-xl p-4">
            <h2 className="text-sm font-semibold">Activity by person</h2>
            <ul className="mt-3 space-y-2 text-sm">
              {counts.people.map(([who, n]) => (
                <li
                  key={who}
                  className="flex items-center justify-between rounded-lg border border-border/70 px-3 py-2"
                >
                  <span>{who}</span>
                  <span className="text-muted-foreground">{n}</span>
                </li>
              ))}
              {counts.people.length === 0 && (
                <p className="text-muted-foreground">No accounting audit entries yet.</p>
              )}
            </ul>
          </section>
        </div>
      )}
    </div>
  );
}
