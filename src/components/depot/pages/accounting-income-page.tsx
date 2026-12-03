import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { useDepotShell } from "@/components/depot/app-shell";
import { StatusPill } from "@/components/depot/status-pill";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAccountingStore } from "@/hooks/use-accounting-store";
import { useDepotAuth } from "@/lib/depot-auth-context";
import { accountingActorFromSession } from "@/lib/depot-accounting/store";

type Mode = "claims" | "receipts" | "ageing";
type StatusFilter = "all" | "draft" | "submitted" | "partially_paid" | "paid";

const MODES: { id: Mode; label: string }[] = [
  { id: "claims", label: "1. Claims" },
  { id: "receipts", label: "2. Receipts" },
  { id: "ageing", label: "3. Debtor ageing" },
];

export function AccountingIncomePage() {
  const session = useDepotAuth();
  const { siteScope } = useDepotShell();
  const store = useAccountingStore();
  const actor = accountingActorFromSession(session);
  const canManage = session.role === "owner" || session.role === "finance";

  const [mode, setMode] = useState<Mode>("claims");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [receiptAmount, setReceiptAmount] = useState("");
  const [receiptRef, setReceiptRef] = useState("");
  const [receiptDate, setReceiptDate] = useState(() => new Date().toISOString().slice(0, 10));

  const claims = store.doeClaims.filter((c) => siteScope === "ALL" || c.site === siteScope);
  const filtered = claims.filter((c) => (statusFilter === "all" ? true : c.status === statusFilter));
  const selected = claims.find((c) => c.id === selectedId) ?? null;
  const openForReceipt = claims.filter((c) => c.status === "submitted" || c.status === "partially_paid");
  const debtors = store.debtorAgeing();

  const summary = useMemo(() => {
    const draft = claims.filter((c) => c.status === "draft").length;
    const outstanding = claims
      .filter((c) => c.status === "submitted" || c.status === "partially_paid")
      .reduce((s, c) => s + (c.total - c.amountReceived), 0);
    const received = claims.reduce((s, c) => s + c.amountReceived, 0);
    const claimed = claims.reduce((s, c) => s + c.total, 0);
    return { draft, outstanding, received, claimed, count: claims.length };
  }, [claims]);

  useEffect(() => {
    if (!selectedId && filtered[0]) setSelectedId(filtered[0].id);
  }, [filtered, selectedId]);

  useEffect(() => {
    if (selected && (selected.status === "submitted" || selected.status === "partially_paid")) {
      const due = Math.max(0, selected.total - selected.amountReceived);
      setReceiptAmount(String(due));
      setReceiptRef(`RCT-${selected.number}`);
    }
  }, [selected?.id, selected?.status, selected?.amountReceived, selected?.total]);

  function statusTone(status: string) {
    if (status === "paid") return "success" as const;
    if (status === "submitted" || status === "partially_paid") return "pending" as const;
    if (status === "cancelled") return "danger" as const;
    return "muted" as const;
  }

  function submitClaim(id: string) {
    try {
      store.submitDoeClaim(actor, id);
      toast.success("Claim submitted to Department");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Submit failed");
    }
  }

  function recordReceipt() {
    if (!selected) return;
    try {
      store.recordDoeReceipt(
        actor,
        selected.id,
        Number(receiptAmount),
        receiptRef.trim() || `RCT-${selected.number}`,
        receiptDate,
      );
      toast.success("Receipt recorded");
      setReceiptAmount("");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Receipt failed");
    }
  }

  return (
    <div className="depot-stagger space-y-4 pb-28">
      <section className="glass-panel rounded-xl p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold tracking-tight">Accounting · Department income</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              DOE / NSNP claims from dispatches → submit → record receipts → watch debtor ageing.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-sm">
            <StatusPill tone="muted" label={`${summary.count} claims`} />
            <StatusPill tone={summary.draft ? "pending" : "muted"} label={`${summary.draft} draft`} />
            <StatusPill
              tone={summary.outstanding ? "warning" : "success"}
              label={`R ${summary.outstanding.toFixed(0)} outstanding`}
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
                {m.id === "receipts" && openForReceipt.length > 0 ? ` (${openForReceipt.length})` : ""}
              </button>
            </li>
          ))}
        </ol>
      </section>

      {mode === "claims" && (
        <div className="grid gap-4 lg:grid-cols-[1fr_1.2fr]">
          <section className="glass-table rounded-xl p-4">
            <h2 className="text-sm font-semibold">
              Claims · {siteScope === "ALL" ? "all sites" : siteScope}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Drafted automatically when school orders are dispatched.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {(
                [
                  ["all", "All"],
                  ["draft", "Draft"],
                  ["submitted", "Submitted"],
                  ["partially_paid", "Partial"],
                  ["paid", "Paid"],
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
              {filtered.map((claim) => (
                <li key={claim.id}>
                  <button
                    type="button"
                    className={`w-full rounded-lg border px-3 py-3 text-left text-sm ${
                      selected?.id === claim.id
                        ? "border-primary bg-primary/10"
                        : "border-border hover:border-primary/40"
                    }`}
                    onClick={() => setSelectedId(claim.id)}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium">{claim.number}</span>
                      <StatusPill tone={statusTone(claim.status)} label={claim.status.replaceAll("_", " ")} />
                    </div>
                    <p className="mt-1 text-muted-foreground">
                      {claim.schoolName} · R {claim.total.toFixed(2)}
                    </p>
                  </button>
                </li>
              ))}
              {filtered.length === 0 && (
                <p className="px-1 py-4 text-sm text-muted-foreground">
                  No claims for this filter. Dispatch school orders to draft claims.
                </p>
              )}
            </ul>
          </section>

          <section className="glass-panel depot-panel-in rounded-xl p-4">
            {!selected ? (
              <p className="text-sm text-muted-foreground">Select a claim to review and submit.</p>
            ) : (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold">{selected.number}</h2>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {selected.schoolName} · {selected.site} · {selected.claimDate}
                    </p>
                  </div>
                  <StatusPill tone={statusTone(selected.status)} label={selected.status.replaceAll("_", " ")} />
                </div>

                <p className="mt-4 text-sm">{selected.description}</p>

                <dl className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
                  <div className="rounded-lg border border-border/70 px-3 py-2">
                    <dt className="text-xs uppercase text-muted-foreground">Learners / days</dt>
                    <dd className="font-medium">
                      {selected.learnerCount ?? "—"} · {selected.feedingDays ?? "—"} days
                    </dd>
                  </div>
                  <div className="rounded-lg border border-border/70 px-3 py-2">
                    <dt className="text-xs uppercase text-muted-foreground">Rate</dt>
                    <dd className="font-medium">R {selected.ratePerLearnerDay.toFixed(2)} / learner-day</dd>
                  </div>
                  <div className="rounded-lg border border-border/70 px-3 py-2">
                    <dt className="text-xs uppercase text-muted-foreground">Claim total</dt>
                    <dd className="font-medium">R {selected.total.toFixed(2)}</dd>
                  </div>
                  <div className="rounded-lg border border-border/70 px-3 py-2">
                    <dt className="text-xs uppercase text-muted-foreground">Received</dt>
                    <dd className="font-medium">R {selected.amountReceived.toFixed(2)}</dd>
                  </div>
                </dl>

                {selected.dueDate && (
                  <p className="mt-3 text-sm text-muted-foreground">Due {selected.dueDate}</p>
                )}

                {selected.status === "draft" && canManage && (
                  <div className="mt-4">
                    <Button type="button" onClick={() => submitClaim(selected.id)}>
                      Submit claim to Department
                    </Button>
                  </div>
                )}

                {(selected.status === "submitted" || selected.status === "partially_paid") && (
                  <div className="mt-4">
                    <Button type="button" variant="outline" onClick={() => setMode("receipts")}>
                      Record a receipt
                    </Button>
                  </div>
                )}

                {selected.status === "paid" && (
                  <p className="mt-4 rounded-xl border border-border/70 bg-muted/30 p-3 text-sm text-muted-foreground">
                    Fully received.
                  </p>
                )}
              </>
            )}
          </section>
        </div>
      )}

      {mode === "receipts" && (
        <div className="grid gap-4 lg:grid-cols-[1fr_1.2fr]">
          <section className="glass-table rounded-xl p-4">
            <h2 className="text-sm font-semibold">Open claims · awaiting payment</h2>
            <ul className="mt-3 max-h-[480px] space-y-2 overflow-auto">
              {openForReceipt.map((claim) => (
                <li key={claim.id}>
                  <button
                    type="button"
                    className={`w-full rounded-lg border px-3 py-3 text-left text-sm ${
                      selected?.id === claim.id ? "border-primary bg-primary/10" : "border-border"
                    }`}
                    onClick={() => setSelectedId(claim.id)}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium">{claim.number}</span>
                      <StatusPill tone="pending" label={claim.status.replaceAll("_", " ")} />
                    </div>
                    <p className="mt-1 text-muted-foreground">
                      {claim.schoolName} · due R {(claim.total - claim.amountReceived).toFixed(2)}
                    </p>
                  </button>
                </li>
              ))}
              {openForReceipt.length === 0 && (
                <p className="px-1 py-4 text-sm text-muted-foreground">
                  Nothing awaiting receipt. Submit draft claims first.
                </p>
              )}
            </ul>

            {store.doeReceipts.length > 0 && (
              <div className="mt-4 border-t border-border/70 pt-4">
                <h3 className="text-xs font-bold uppercase text-muted-foreground">Recent receipts</h3>
                <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
                  {store.doeReceipts.slice(0, 6).map((r) => (
                    <li key={r.id}>
                      {r.receiptDate} · {r.reference ?? r.claimId} · R {r.amount.toFixed(2)}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          <section className="glass-panel rounded-xl p-4">
            {!selected || (selected.status !== "submitted" && selected.status !== "partially_paid") ? (
              <p className="text-sm text-muted-foreground">Select an open claim to record a Department receipt.</p>
            ) : !canManage ? (
              <p className="text-sm text-muted-foreground">Only Owner or Finance can record receipts.</p>
            ) : (
              <div className="space-y-4">
                <div>
                  <h2 className="text-lg font-semibold">{selected.number}</h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {selected.schoolName} · outstanding R{" "}
                    {(selected.total - selected.amountReceived).toFixed(2)}
                  </p>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block">
                    <span className="depot-field-label">Amount received (R)</span>
                    <Input
                      type="number"
                      step="0.01"
                      min={0}
                      value={receiptAmount}
                      onChange={(e) => setReceiptAmount(e.target.value)}
                    />
                  </label>
                  <label className="block">
                    <span className="depot-field-label">Receipt date</span>
                    <Input type="date" value={receiptDate} onChange={(e) => setReceiptDate(e.target.value)} />
                  </label>
                  <label className="block sm:col-span-2">
                    <span className="depot-field-label">Reference</span>
                    <Input
                      value={receiptRef}
                      onChange={(e) => setReceiptRef(e.target.value)}
                      placeholder="Bank / DOE reference"
                    />
                  </label>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() =>
                      setReceiptAmount(String(Math.max(0, selected.total - selected.amountReceived)))
                    }
                  >
                    Fill outstanding
                  </Button>
                  <Button type="button" onClick={recordReceipt}>
                    Record receipt
                  </Button>
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {mode === "ageing" && (
        <section className="glass-table overflow-hidden rounded-xl">
          <div className="border-b border-border/70 px-4 py-3">
            <h2 className="text-sm font-semibold">Debtor ageing · Department</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Submitted and partially paid claims by age bucket (current / 30 / 60 / 90+).
            </p>
          </div>
          <div className="overflow-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead>
                <tr className="border-b border-border/70 text-xs uppercase text-muted-foreground">
                  <th className="px-4 py-3">Claim</th>
                  <th className="px-4 py-3">Current</th>
                  <th className="px-4 py-3">1–30</th>
                  <th className="px-4 py-3">31–60</th>
                  <th className="px-4 py-3">61+</th>
                  <th className="px-4 py-3">Total</th>
                </tr>
              </thead>
              <tbody>
                {debtors.map((row) => (
                  <tr key={row.claimId} className="border-b border-border/50">
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        className="text-left font-medium hover:underline"
                        onClick={() => {
                          setSelectedId(row.claimId);
                          setMode("claims");
                        }}
                      >
                        {row.label}
                      </button>
                    </td>
                    <td className="px-4 py-3">R{row.current.toFixed(0)}</td>
                    <td className="px-4 py-3">R{row.d30.toFixed(0)}</td>
                    <td className="px-4 py-3">R{row.d60.toFixed(0)}</td>
                    <td className="px-4 py-3">R{row.d90.toFixed(0)}</td>
                    <td className="px-4 py-3 font-semibold">R{row.total.toFixed(0)}</td>
                  </tr>
                ))}
                {debtors.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-4 py-6 text-muted-foreground">
                      No outstanding Department debtors.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="border-t border-border/70 px-4 py-3 text-sm">
            Claimed R {summary.claimed.toFixed(2)} · Received R {summary.received.toFixed(2)} · Outstanding R{" "}
            {summary.outstanding.toFixed(2)}
          </div>
        </section>
      )}
    </div>
  );
}
