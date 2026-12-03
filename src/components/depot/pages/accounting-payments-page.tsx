import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { StatusPill } from "@/components/depot/status-pill";
import { Button } from "@/components/ui/button";
import { useAccountingStore } from "@/hooks/use-accounting-store";
import { useDepotAuth } from "@/lib/depot-auth-context";
import { accountingActorFromSession } from "@/lib/depot-accounting/store";
import { isInvoicePayable } from "@/lib/depot-accounting/rules";

type Mode = "runs" | "create" | "approvals";
type CreateStep = "select" | "review" | "done";

const MODES: { id: Mode; label: string }[] = [
  { id: "runs", label: "1. Runs" },
  { id: "create", label: "2. Create run" },
  { id: "approvals", label: "3. Approvals" },
];

const CREATE_STEPS: { id: CreateStep; label: string }[] = [
  { id: "select", label: "Select invoices" },
  { id: "review", label: "Review" },
  { id: "done", label: "Created" },
];

function downloadText(filename: string, content: string, type = "text/csv") {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function printHtml(html: string) {
  const w = window.open("", "_blank");
  if (!w) {
    toast.error("Pop-up blocked — allow pop-ups to print remittance");
    return;
  }
  w.document.write(html);
  w.document.close();
  w.focus();
  w.print();
}

export function AccountingPaymentsPage() {
  const session = useDepotAuth();
  const store = useAccountingStore();
  const actor = accountingActorFromSession(session);
  const canManage = session.role === "owner" || session.role === "finance";

  const [mode, setMode] = useState<Mode>("runs");
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [createStep, setCreateStep] = useState<CreateStep>("select");
  const [selectedInvoiceIds, setSelectedInvoiceIds] = useState<string[]>([]);
  const [lastCreatedId, setLastCreatedId] = useState<string | null>(null);

  const lockedOnRun = useMemo(() => {
    const ids = new Set<string>();
    for (const run of store.paymentRuns) {
      if (run.status === "pending" || run.status === "approved") {
        for (const id of run.invoiceIds) ids.add(id);
      }
    }
    return ids;
  }, [store.paymentRuns]);

  const payable = useMemo(
    () =>
      store.invoices.filter(
        (i) =>
          isInvoicePayable({ matchStatus: i.matchStatus }) &&
          i.status !== "paid" &&
          !lockedOnRun.has(i.id),
      ),
    [store.invoices, lockedOnRun],
  );

  const runs = store.paymentRuns;
  const selectedRun = runs.find((r) => r.id === selectedRunId) ?? null;
  const pendingRuns = runs.filter((r) => r.status === "pending");

  const summary = useMemo(() => {
    const pending = pendingRuns.length;
    const paid = runs.filter((r) => r.status === "paid").length;
    const payableTotal = payable.reduce((s, i) => s + i.total, 0);
    return { pending, paid, payableCount: payable.length, payableTotal };
  }, [pendingRuns.length, runs, payable]);

  const createTotal = useMemo(
    () =>
      selectedInvoiceIds.reduce((sum, id) => {
        const inv = store.invoices.find((i) => i.id === id);
        return sum + (inv?.total ?? 0);
      }, 0),
    [selectedInvoiceIds, store.invoices],
  );

  useEffect(() => {
    if (!selectedRunId && runs[0]) setSelectedRunId(runs[0].id);
  }, [runs, selectedRunId]);

  function toggleInvoice(id: string) {
    setSelectedInvoiceIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  function runTone(status: string) {
    if (status === "paid") return "success" as const;
    if (status === "pending") return "pending" as const;
    if (status === "approved") return "warning" as const;
    return "muted" as const;
  }

  function createRun() {
    try {
      if (!canManage) throw new Error("Only Owner or Finance can create payment runs.");
      const run = store.createPaymentRun(actor, selectedInvoiceIds);
      setSelectedInvoiceIds([]);
      setSelectedRunId(run.id);
      setLastCreatedId(run.id);
      setCreateStep("done");
      toast.success(`Created ${run.number} · waiting for dual approval`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Create failed");
    }
  }

  function approveRun(runId: string) {
    try {
      const updated = store.approvePaymentRun(actor, runId);
      toast.success(
        updated.status === "paid"
          ? "Dual approved · FNB file ready"
          : `Recorded ${session.role} approval`,
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Approval failed");
    }
  }

  function downloadFnb(runId: string) {
    const run = store.paymentRuns.find((r) => r.id === runId);
    if (!run?.fnbExport) {
      toast.error("FNB file not ready yet");
      return;
    }
    downloadText(`${run.number}-fnb.csv`, run.fnbExport);
    toast.success("FNB bulk file downloaded");
  }

  function printRemittance(runId: string) {
    try {
      const html = store.remittanceHtml(runId);
      printHtml(html);
      toast.success("Remittance opened for print / PDF");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Remittance blocked");
    }
  }

  function runInvoices(run: (typeof runs)[number]) {
    return run.invoiceIds
      .map((id) => store.invoices.find((i) => i.id === id))
      .filter(Boolean) as typeof store.invoices;
  }

  function runAmount(run: (typeof runs)[number]) {
    return runInvoices(run).reduce((s, i) => s + i.total, 0);
  }

  return (
    <div className="depot-stagger space-y-4 pb-28">
      <section className="glass-panel rounded-xl p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold tracking-tight">Accounting · Payments</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Dual approval is locked on: Owner + Finance must be two different people. FNB export uses only
              approved bank details.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-sm">
            <StatusPill tone="muted" label={`${summary.payableCount} payable`} />
            <StatusPill tone={summary.pending ? "pending" : "muted"} label={`${summary.pending} awaiting`} />
            <StatusPill tone="success" label={`${summary.paid} paid`} />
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
                {m.id === "approvals" && pendingRuns.length > 0 ? ` (${pendingRuns.length})` : ""}
              </button>
            </li>
          ))}
        </ol>
      </section>

      {mode === "runs" && (
        <div className="grid gap-4 lg:grid-cols-[1fr_1.2fr]">
          <section className="glass-table rounded-xl p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">Payment runs</h2>
              {canManage && (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    setCreateStep("select");
                    setSelectedInvoiceIds([]);
                    setMode("create");
                  }}
                >
                  New payment run
                </Button>
              )}
            </div>
            <ul className="mt-3 max-h-[520px] space-y-2 overflow-auto">
              {runs.map((run) => (
                <li key={run.id}>
                  <button
                    type="button"
                    className={`w-full rounded-lg border px-3 py-3 text-left text-sm ${
                      selectedRun?.id === run.id
                        ? "border-primary bg-primary/10"
                        : "border-border hover:border-primary/40"
                    }`}
                    onClick={() => setSelectedRunId(run.id)}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium">{run.number}</span>
                      <StatusPill tone={runTone(run.status)} label={run.status} />
                    </div>
                    <p className="mt-1 text-muted-foreground">
                      {run.invoiceIds.length} invoice{run.invoiceIds.length === 1 ? "" : "s"} · R{" "}
                      {runAmount(run).toFixed(2)}
                    </p>
                  </button>
                </li>
              ))}
              {runs.length === 0 && (
                <p className="px-1 py-4 text-sm text-muted-foreground">
                  No payment runs yet. Create one from payable invoices.
                </p>
              )}
            </ul>
          </section>

          <section className="glass-panel depot-panel-in rounded-xl p-4">
            {!selectedRun ? (
              <p className="text-sm text-muted-foreground">Select a run to approve, export FNB, or print remittance.</p>
            ) : (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold">{selectedRun.number}</h2>
                    <p className="mt-1 text-sm text-muted-foreground">
                      Total R {runAmount(selectedRun).toFixed(2)} · {selectedRun.invoiceIds.length} invoices
                    </p>
                  </div>
                  <StatusPill tone={runTone(selectedRun.status)} label={selectedRun.status} />
                </div>

                <dl className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
                  <div className="rounded-lg border border-border/70 px-3 py-2">
                    <dt className="text-xs uppercase text-muted-foreground">Owner</dt>
                    <dd className="font-medium">
                      {selectedRun.ownerApproverId ? "Approved" : "Awaiting"}
                    </dd>
                  </div>
                  <div className="rounded-lg border border-border/70 px-3 py-2">
                    <dt className="text-xs uppercase text-muted-foreground">Finance</dt>
                    <dd className="font-medium">
                      {selectedRun.financeApproverId ? "Approved" : "Awaiting"}
                    </dd>
                  </div>
                </dl>

                {selectedRun.remittanceBlockedReason && (
                  <p className="mt-3 text-sm text-depot-danger">{selectedRun.remittanceBlockedReason}</p>
                )}

                <h3 className="mt-4 text-xs font-bold uppercase text-muted-foreground">Invoices</h3>
                <ul className="mt-2 space-y-2 text-sm">
                  {runInvoices(selectedRun).map((inv) => {
                    const supplier = store.suppliers.find((s) => s.id === inv.supplierId);
                    return (
                      <li
                        key={inv.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 px-3 py-2"
                      >
                        <span>
                          {inv.number}
                          <span className="text-muted-foreground"> · {supplier?.name ?? "Supplier"}</span>
                        </span>
                        <span>R {inv.total.toFixed(2)}</span>
                      </li>
                    );
                  })}
                </ul>

                <div className="mt-4 flex flex-wrap gap-2">
                  {selectedRun.status === "pending" && canManage && (
                    <Button type="button" onClick={() => approveRun(selectedRun.id)}>
                      Approve as {session.role}
                    </Button>
                  )}
                  {selectedRun.fnbExport && (
                    <Button type="button" variant="outline" onClick={() => downloadFnb(selectedRun.id)}>
                      Download FNB bulk file
                    </Button>
                  )}
                  {(selectedRun.status === "paid" || selectedRun.status === "approved") && (
                    <Button type="button" variant="outline" onClick={() => printRemittance(selectedRun.id)}>
                      Print remittance PDF
                    </Button>
                  )}
                  {selectedRun.status === "pending" && (
                    <Button type="button" variant="outline" onClick={() => setMode("approvals")}>
                      Open approvals
                    </Button>
                  )}
                </div>
              </>
            )}
          </section>
        </div>
      )}

      {mode === "create" && (
        <>
          {!canManage ? (
            <section className="glass-panel rounded-xl p-4 text-sm text-muted-foreground">
              Only Owner and Finance can create payment runs.
            </section>
          ) : (
            <>
              <ol className="flex flex-wrap gap-2 px-1">
                {CREATE_STEPS.map((s) => {
                  const active = s.id === createStep;
                  const doneIdx = CREATE_STEPS.findIndex((x) => x.id === createStep);
                  const thisIdx = CREATE_STEPS.findIndex((x) => x.id === s.id);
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

              {createStep === "select" && (
                <section className="glass-panel rounded-xl p-4">
                  <h2 className="text-sm font-semibold">Select payable invoices</h2>
                  <p className="mt-2 text-sm text-muted-foreground">
                    Only matched (or exception-approved) invoices that are not already on a run. Total available: R{" "}
                    {summary.payableTotal.toFixed(2)}.
                  </p>
                  <ul className="mt-4 max-h-[420px] space-y-2 overflow-auto">
                    {payable.map((inv) => {
                      const supplier = store.suppliers.find((s) => s.id === inv.supplierId);
                      const bankPending = supplier?.pendingBank?.status === "pending";
                      return (
                        <li key={inv.id}>
                          <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-border px-3 py-3 text-sm hover:border-primary/40">
                            <input
                              type="checkbox"
                              className="mt-1"
                              checked={selectedInvoiceIds.includes(inv.id)}
                              onChange={() => toggleInvoice(inv.id)}
                            />
                            <span className="flex-1">
                              <span className="font-medium">{inv.number}</span>
                              <span className="text-muted-foreground">
                                {" "}
                                · {supplier?.name ?? "Supplier"} · {inv.site}
                              </span>
                              <span className="mt-1 block text-muted-foreground">
                                R {inv.total.toFixed(2)} · {inv.matchStatus.replaceAll("_", " ")}
                                {bankPending ? " · bank change pending (payments keep old details)" : ""}
                              </span>
                            </span>
                          </label>
                        </li>
                      );
                    })}
                    {payable.length === 0 && (
                      <p className="text-sm text-muted-foreground">
                        No payable invoices. Match or approve invoice exceptions first.
                      </p>
                    )}
                  </ul>
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                    <p className="text-sm text-muted-foreground">
                      {selectedInvoiceIds.length} selected · R {createTotal.toFixed(2)}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <Button type="button" variant="outline" onClick={() => setMode("runs")}>
                        Cancel
                      </Button>
                      <Button
                        type="button"
                        disabled={selectedInvoiceIds.length === 0}
                        onClick={() => setCreateStep("review")}
                      >
                        Review run
                      </Button>
                    </div>
                  </div>
                </section>
              )}

              {createStep === "review" && (
                <section className="glass-panel depot-panel-in rounded-xl p-4">
                  <h2 className="text-lg font-semibold">Review payment run</h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    After create, Owner and Finance must both approve (different people) before the FNB file is
                    generated.
                  </p>
                  <ul className="mt-4 space-y-2 text-sm">
                    {selectedInvoiceIds.map((id) => {
                      const inv = store.invoices.find((i) => i.id === id);
                      if (!inv) return null;
                      const supplier = store.suppliers.find((s) => s.id === inv.supplierId);
                      return (
                        <li
                          key={id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 px-3 py-2"
                        >
                          <span>
                            {inv.number}
                            <span className="text-muted-foreground"> · {supplier?.name}</span>
                          </span>
                          <span>R {inv.total.toFixed(2)}</span>
                        </li>
                      );
                    })}
                  </ul>
                  <p className="mt-4 text-sm font-semibold">Total R {createTotal.toFixed(2)}</p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Button type="button" variant="outline" onClick={() => setCreateStep("select")}>
                      Back
                    </Button>
                    <Button type="button" onClick={createRun}>
                      Create payment run
                    </Button>
                  </div>
                </section>
              )}

              {createStep === "done" && (
                <section className="glass-panel depot-panel-in rounded-xl p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 className="text-lg font-semibold">Run created</h2>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {lastCreatedId
                          ? store.paymentRuns.find((r) => r.id === lastCreatedId)?.number
                          : "Payment run"}{" "}
                        is pending dual approval.
                      </p>
                    </div>
                    <StatusPill tone="pending" label="pending" />
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Button
                      type="button"
                      onClick={() => {
                        if (lastCreatedId) setSelectedRunId(lastCreatedId);
                        setMode("approvals");
                      }}
                    >
                      Go to approvals
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        if (lastCreatedId) setSelectedRunId(lastCreatedId);
                        setMode("runs");
                      }}
                    >
                      View in runs
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        setCreateStep("select");
                        setSelectedInvoiceIds([]);
                      }}
                    >
                      Create another
                    </Button>
                  </div>
                </section>
              )}
            </>
          )}
        </>
      )}

      {mode === "approvals" && (
        <div className="grid gap-4 lg:grid-cols-[1fr_1.2fr]">
          <section className="glass-table rounded-xl p-4">
            <h2 className="text-sm font-semibold">Awaiting dual approval</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Owner and Finance each approve once. When both are in, invoices are marked paid and the FNB file is
              ready.
            </p>
            <ul className="mt-3 max-h-[480px] space-y-2 overflow-auto">
              {pendingRuns.map((run) => (
                <li key={run.id}>
                  <button
                    type="button"
                    className={`w-full rounded-lg border px-3 py-3 text-left text-sm ${
                      selectedRun?.id === run.id ? "border-primary bg-primary/10" : "border-border"
                    }`}
                    onClick={() => setSelectedRunId(run.id)}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium">{run.number}</span>
                      <StatusPill tone="pending" label="pending" />
                    </div>
                    <p className="mt-1 text-muted-foreground">
                      Owner {run.ownerApproverId ? "✓" : "—"} · Finance {run.financeApproverId ? "✓" : "—"} · R{" "}
                      {runAmount(run).toFixed(2)}
                    </p>
                  </button>
                </li>
              ))}
              {pendingRuns.length === 0 && (
                <p className="px-1 py-4 text-sm text-muted-foreground">Nothing waiting for approval.</p>
              )}
            </ul>
          </section>

          <section className="glass-panel rounded-xl p-4">
            {!selectedRun || selectedRun.status !== "pending" ? (
              <p className="text-sm text-muted-foreground">Select a pending run to record your approval.</p>
            ) : (
              <div className="space-y-4">
                <div>
                  <h2 className="text-lg font-semibold">{selectedRun.number}</h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    R {runAmount(selectedRun).toFixed(2)} · signed in as {session.role}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <StatusPill
                    tone={selectedRun.ownerApproverId ? "success" : "pending"}
                    label={selectedRun.ownerApproverId ? "Owner approved" : "Awaiting Owner"}
                  />
                  <StatusPill
                    tone={selectedRun.financeApproverId ? "success" : "pending"}
                    label={selectedRun.financeApproverId ? "Finance approved" : "Awaiting Finance"}
                  />
                </div>

                <ul className="space-y-2 text-sm">
                  {runInvoices(selectedRun).map((inv) => {
                    const supplier = store.suppliers.find((s) => s.id === inv.supplierId);
                    return (
                      <li
                        key={inv.id}
                        className="flex justify-between gap-2 rounded-lg border border-border/70 px-3 py-2"
                      >
                        <span>
                          {inv.number} · {supplier?.name}
                        </span>
                        <span>R {inv.total.toFixed(2)}</span>
                      </li>
                    );
                  })}
                </ul>

                {canManage ? (
                  <Button type="button" onClick={() => approveRun(selectedRun.id)}>
                    Approve as {session.role}
                  </Button>
                ) : (
                  <p className="text-sm text-muted-foreground">Only Owner or Finance can approve payment runs.</p>
                )}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
