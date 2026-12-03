import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { CommentThread } from "@/components/depot/comment-thread";
import { StatusPill } from "@/components/depot/status-pill";
import { Button } from "@/components/ui/button";
import { useAccountingStore } from "@/hooks/use-accounting-store";
import { useDepotAuth } from "@/lib/depot-auth-context";
import { accountingActorFromSession } from "@/lib/depot-accounting/store";

type Mode = "lines" | "import" | "summary";
type StatusFilter = "all" | "unmatched" | "suggested" | "confirmed" | "ignored";
type ImportStep = "paste" | "preview" | "done";

const MODES: { id: Mode; label: string }[] = [
  { id: "lines", label: "1. Lines" },
  { id: "import", label: "2. Import" },
  { id: "summary", label: "3. Summary" },
];

const IMPORT_STEPS: { id: ImportStep; label: string }[] = [
  { id: "paste", label: "Paste / upload" },
  { id: "preview", label: "Preview" },
  { id: "done", label: "Imported" },
];

const SAMPLE_CSV = `Date,Description,Amount,Reference
2026-03-10,EFT PAYMENT,-4830.00,PAY-0001
2026-03-11,BANK CHARGE,-45.00,FEE
2026-03-12,DEPARTMENT RECEIPT,12000.00,DOE-CLAIM`;

function previewCsvRows(csv: string) {
  return csv
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(1)
    .map((row) => {
      const cols = row.split(",");
      return {
        txnDate: cols[0] ?? "",
        description: cols[1] ?? "",
        amount: Number(cols[2] ?? 0),
        reference: cols[3] ?? "",
      };
    });
}

export function AccountingBankReconPage() {
  const session = useDepotAuth();
  const store = useAccountingStore();
  const actor = accountingActorFromSession(session);
  const canManage = session.role === "owner" || session.role === "finance";

  const [mode, setMode] = useState<Mode>("lines");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [importStep, setImportStep] = useState<ImportStep>("paste");
  const [csv, setCsv] = useState(SAMPLE_CSV);
  const [filename, setFilename] = useState("fnb-statement.csv");
  const [lastImported, setLastImported] = useState(0);

  const lines = store.bankLines;
  const filtered = lines.filter((l) => (statusFilter === "all" ? true : l.status === statusFilter));
  const selected = lines.find((l) => l.id === selectedId) ?? null;
  const previewRows = useMemo(() => previewCsvRows(csv), [csv]);

  const summary = useMemo(() => {
    const unmatched = lines.filter((l) => l.status === "unmatched").length;
    const suggested = lines.filter((l) => l.status === "suggested").length;
    const confirmed = lines.filter((l) => l.status === "confirmed").length;
    const ignored = lines.filter((l) => l.status === "ignored").length;
    const net = lines.reduce((s, l) => s + l.amount, 0);
    return { unmatched, suggested, confirmed, ignored, total: lines.length, net };
  }, [lines]);

  useEffect(() => {
    if (!selectedId && filtered[0]) setSelectedId(filtered[0].id);
  }, [filtered, selectedId]);

  function statusTone(status: string) {
    if (status === "confirmed") return "success" as const;
    if (status === "suggested") return "pending" as const;
    if (status === "ignored") return "muted" as const;
    return "warning" as const;
  }

  function runImport() {
    try {
      const rows = store.importFnbCsv(actor, filename || "fnb-statement.csv", csv);
      setLastImported(rows.length);
      setImportStep("done");
      if (rows[0]) setSelectedId(rows[0].id);
      toast.success(`Imported ${rows.length} lines`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Import failed");
    }
  }

  return (
    <div className="depot-stagger space-y-4 pb-28">
      <section className="glass-panel rounded-xl p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold tracking-tight">Bank recon · FNB</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Import the statement, review suggested matches to payment runs, then confirm.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-sm">
            <StatusPill tone="muted" label={`${summary.total} lines`} />
            <StatusPill tone={summary.suggested ? "pending" : "muted"} label={`${summary.suggested} suggested`} />
            <StatusPill
              tone={summary.unmatched ? "warning" : "success"}
              label={`${summary.unmatched} unmatched`}
            />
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

      {mode === "lines" && (
        <div className="grid gap-4 lg:grid-cols-[1fr_1.2fr]">
          <section className="glass-table rounded-xl p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">Statement lines</h2>
              {canManage && (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    setImportStep("paste");
                    setMode("import");
                  }}
                >
                  Import CSV
                </Button>
              )}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {(
                [
                  ["all", "All"],
                  ["suggested", "Suggested"],
                  ["unmatched", "Unmatched"],
                  ["confirmed", "Confirmed"],
                  ["ignored", "Ignored"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  className={`rounded-full border px-3 py-1 text-xs ${
                    statusFilter === id
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border text-muted-foreground"
                  }`}
                  onClick={() => setStatusFilter(id)}
                >
                  {label}
                </button>
              ))}
            </div>
            <ul className="mt-3 max-h-[520px] space-y-2 overflow-auto">
              {filtered.map((line) => (
                <li key={line.id}>
                  <button
                    type="button"
                    className={`w-full rounded-lg border px-3 py-3 text-left text-sm ${
                      selected?.id === line.id
                        ? "border-primary bg-primary/10"
                        : "border-border hover:border-primary/40"
                    }`}
                    onClick={() => setSelectedId(line.id)}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium">{line.txnDate}</span>
                      <StatusPill tone={statusTone(line.status)} label={line.status} />
                    </div>
                    <p className="mt-1 text-muted-foreground">
                      {line.description} · R {line.amount.toFixed(2)}
                    </p>
                  </button>
                </li>
              ))}
              {filtered.length === 0 && (
                <p className="px-1 py-4 text-sm text-muted-foreground">
                  No lines for this filter. Import an FNB statement to begin.
                </p>
              )}
            </ul>
          </section>

          <section className="glass-panel depot-panel-in rounded-xl p-4">
            {!selected ? (
              <p className="text-sm text-muted-foreground">Select a statement line to review the match.</p>
            ) : (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold">{selected.description}</h2>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {selected.txnDate} · {selected.reference || "No reference"}
                    </p>
                  </div>
                  <StatusPill tone={statusTone(selected.status)} label={selected.status} />
                </div>

                <dl className="mt-4 space-y-2 text-sm">
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">Amount</dt>
                    <dd className="font-semibold">R {selected.amount.toFixed(2)}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">Suggested payment run</dt>
                    <dd>
                      {selected.suggestedPaymentRunId
                        ? store.paymentRuns.find((p) => p.id === selected.suggestedPaymentRunId)?.number ??
                          selected.suggestedPaymentRunId
                        : "—"}
                    </dd>
                  </div>
                </dl>

                {selected.status === "suggested" && canManage && (
                  <div className="mt-4">
                    <Button
                      type="button"
                      onClick={() => {
                        try {
                          store.confirmBankMatch(actor, selected.id);
                          toast.success("Match confirmed");
                        } catch (error) {
                          toast.error(error instanceof Error ? error.message : "Confirm failed");
                        }
                      }}
                    >
                      Confirm match
                    </Button>
                  </div>
                )}

                {selected.status === "unmatched" && (
                  <p className="mt-4 rounded-xl border border-border/70 bg-muted/30 p-3 text-sm text-muted-foreground">
                    No payment run matched automatically. Check the reference or add a match rule under Setup.
                  </p>
                )}

                <div className="mt-4">
                  <CommentThread recordType="bank_line" recordId={selected.id} site={null} />
                </div>
              </>
            )}
          </section>
        </div>
      )}

      {mode === "import" && (
        <>
          {!canManage ? (
            <section className="glass-panel rounded-xl p-4 text-sm text-muted-foreground">
              Only Owner and Finance can import FNB statements.
            </section>
          ) : (
            <>
              <ol className="flex flex-wrap gap-2 px-1">
                {IMPORT_STEPS.map((s) => {
                  const active = s.id === importStep;
                  const doneIdx = IMPORT_STEPS.findIndex((x) => x.id === importStep);
                  const thisIdx = IMPORT_STEPS.findIndex((x) => x.id === s.id);
                  const passed = thisIdx < doneIdx;
                  return (
                    <li key={s.id}>
                      <span
                        className={`inline-flex rounded-full border px-3 py-1 text-xs font-medium ${
                          active
                            ? "border-primary bg-primary/10 text-primary"
                            : passed
                              ? "border-border bg-muted/60 text-foreground"
                              : "border-border/60 text-muted-foreground"
                        }`}
                      >
                        {s.label}
                      </span>
                    </li>
                  );
                })}
              </ol>

              {importStep === "paste" && (
                <section className="glass-panel rounded-xl p-4 space-y-3">
                  <h2 className="text-sm font-semibold">Paste or upload FNB CSV</h2>
                  <p className="text-sm text-muted-foreground">
                    Columns: Date, Description, Amount, Reference. Duplicate rows are skipped.
                  </p>
                  <label className="block">
                    <span className="depot-field-label">Filename</span>
                    <input
                      className="mt-1 flex h-10 w-full max-w-md rounded-md border border-input bg-background px-3 text-sm"
                      value={filename}
                      onChange={(e) => setFilename(e.target.value)}
                    />
                  </label>
                  <label className="block">
                    <span className="depot-field-label">CSV</span>
                    <textarea
                      className="mt-1 min-h-40 w-full rounded-md border border-input bg-background p-3 font-mono text-sm"
                      value={csv}
                      onChange={(e) => setCsv(e.target.value)}
                    />
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <label className="inline-flex cursor-pointer items-center rounded-md border border-border px-3 py-2 text-sm">
                      Upload CSV file
                      <input
                        type="file"
                        accept=".csv,text/csv"
                        className="hidden"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          setFilename(file.name);
                          setCsv(await file.text());
                        }}
                      />
                    </label>
                    <Button type="button" variant="outline" onClick={() => setCsv(SAMPLE_CSV)}>
                      Load sample
                    </Button>
                    <Button
                      type="button"
                      disabled={previewRows.length === 0}
                      onClick={() => setImportStep("preview")}
                    >
                      Preview {previewRows.length} rows
                    </Button>
                  </div>
                </section>
              )}

              {importStep === "preview" && (
                <section className="glass-panel depot-panel-in rounded-xl p-4">
                  <h2 className="text-lg font-semibold">Preview import</h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {filename} · {previewRows.length} data rows
                  </p>
                  <ul className="mt-4 max-h-[360px] space-y-2 overflow-auto text-sm">
                    {previewRows.map((row, i) => (
                      <li
                        key={`${row.txnDate}-${i}`}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 px-3 py-2"
                      >
                        <span>
                          {row.txnDate} · {row.description}
                          <span className="text-muted-foreground"> · {row.reference || "—"}</span>
                        </span>
                        <span>R {row.amount.toFixed(2)}</span>
                      </li>
                    ))}
                  </ul>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Button type="button" variant="outline" onClick={() => setImportStep("paste")}>
                      Back
                    </Button>
                    <Button type="button" onClick={runImport}>
                      Import statement
                    </Button>
                  </div>
                </section>
              )}

              {importStep === "done" && (
                <section className="glass-panel depot-panel-in rounded-xl p-4">
                  <h2 className="text-lg font-semibold">Import complete</h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Added {lastImported} line{lastImported === 1 ? "" : "s"}. Suggested matches are ready to confirm.
                  </p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Button
                      type="button"
                      onClick={() => {
                        setStatusFilter("suggested");
                        setMode("lines");
                      }}
                    >
                      Review suggested matches
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        setImportStep("paste");
                      }}
                    >
                      Import another
                    </Button>
                  </div>
                </section>
              )}
            </>
          )}
        </>
      )}

      {mode === "summary" && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[
            { label: "Total lines", value: String(summary.total), tone: "muted" as const },
            { label: "Suggested", value: String(summary.suggested), tone: "pending" as const },
            { label: "Confirmed", value: String(summary.confirmed), tone: "success" as const },
            { label: "Unmatched", value: String(summary.unmatched), tone: "warning" as const },
            { label: "Ignored", value: String(summary.ignored), tone: "muted" as const },
            { label: "Net movement", value: `R ${summary.net.toFixed(0)}`, tone: "muted" as const },
          ].map((card) => (
            <div key={card.label} className="glass-panel rounded-xl p-4">
              <p className="text-xs text-muted-foreground">{card.label}</p>
              <p className="mt-1 text-2xl font-bold">{card.value}</p>
              <div className="mt-2">
                <StatusPill tone={card.tone} label={card.label} />
              </div>
            </div>
          ))}
          <section className="glass-panel rounded-xl p-4 sm:col-span-2 lg:col-span-3">
            <h2 className="text-sm font-semibold">FNB account</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              {store.fnbAccount.accountName} · Acc {store.fnbAccount.accountNumber} · Branch{" "}
              {store.fnbAccount.branchCode}
            </p>
            <p className="mt-2 text-sm text-muted-foreground">
              Match rules live under Accounting · Setup. Only Owner can change the bank account in Admin.
            </p>
          </section>
        </div>
      )}
    </div>
  );
}
