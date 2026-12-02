import { useState } from "react";
import { toast } from "sonner";

import { StatusPill } from "@/components/depot/status-pill";
import { Button } from "@/components/ui/button";
import { useAccountingStore } from "@/hooks/use-accounting-store";
import { useDepotAuth } from "@/lib/depot-auth-context";
import { accountingActorFromSession } from "@/lib/depot-accounting/store";
import { isInvoicePayable } from "@/lib/depot-accounting/rules";

export function AccountingPaymentsPage() {
  const session = useDepotAuth();
  const store = useAccountingStore();
  const actor = accountingActorFromSession(session);
  const payable = store.invoices.filter((i) => isInvoicePayable({ matchStatus: i.matchStatus }) && i.status !== "paid");
  const [selected, setSelected] = useState<string[]>([]);

  function toggle(id: string) {
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  return (
    <div className="depot-page-in space-y-4">
      <section className="glass-panel rounded-2xl p-4">
        <h1 className="text-lg font-semibold">Accounting · Payments</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Dual approval is locked on: Owner + Finance must be two different people. FNB export uses only approved bank details.
        </p>
      </section>

      <section className="glass-table rounded-2xl p-4">
        <h2 className="text-sm font-semibold">Payable invoices</h2>
        <ul className="mt-3 space-y-2">
          {payable.map((inv) => (
            <li key={inv.id}>
              <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-border px-3 py-2 text-sm">
                <input type="checkbox" checked={selected.includes(inv.id)} onChange={() => toggle(inv.id)} />
                <span className="flex-1">
                  {inv.number} · R{inv.total.toFixed(2)} · {inv.matchStatus}
                </span>
              </label>
            </li>
          ))}
          {payable.length === 0 && <p className="text-sm text-muted-foreground">No payable invoices (match or approve exceptions first).</p>}
        </ul>
        <Button
          type="button"
          className="mt-3"
          onClick={() => {
            try {
              const run = store.createPaymentRun(actor, selected);
              setSelected([]);
              toast.success(`Created ${run.number}`);
            } catch (error) {
              toast.error(error instanceof Error ? error.message : "Create failed");
            }
          }}
        >
          Create payment run
        </Button>
      </section>

      <section className="glass-table rounded-2xl p-4">
        <h2 className="text-sm font-semibold">Payment runs</h2>
        <ul className="mt-3 space-y-3">
          {store.paymentRuns.map((run) => (
            <li key={run.id} className="rounded-lg border border-border px-3 py-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-medium">{run.number}</p>
                  <p className="text-muted-foreground">
                    Owner: {run.ownerApproverId ?? "—"} · Finance: {run.financeApproverId ?? "—"}
                  </p>
                  {run.remittanceBlockedReason && (
                    <p className="text-depot-danger">{run.remittanceBlockedReason}</p>
                  )}
                </div>
                <StatusPill
                  tone={run.status === "paid" ? "success" : run.status === "pending" ? "pending" : "muted"}
                  label={run.status}
                />
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    try {
                      const updated = store.approvePaymentRun(actor, run.id);
                      toast.success(
                        updated.status === "paid"
                          ? "Dual approved — FNB file ready"
                          : `Recorded ${session.role} approval`,
                      );
                    } catch (error) {
                      toast.error(error instanceof Error ? error.message : "Approval failed");
                    }
                  }}
                >
                  Approve as {session.role}
                </Button>
                {run.fnbExport && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const blob = new Blob([run.fnbExport!], { type: "text/csv" });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement("a");
                      a.href = url;
                      a.download = `${run.number}-fnb.csv`;
                      a.click();
                      URL.revokeObjectURL(url);
                    }}
                  >
                    Download FNB bulk file
                  </Button>
                )}
                {(run.status === "paid" || run.status === "approved") && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      try {
                        const html = store.remittanceHtml(run.id);
                        const w = window.open("", "_blank");
                        if (w) {
                          w.document.write(html);
                          w.document.close();
                          w.focus();
                          w.print();
                        }
                        toast.success("Remittance opened for print / PDF");
                      } catch (error) {
                        toast.error(error instanceof Error ? error.message : "Remittance blocked");
                      }
                    }}
                  >
                    Print remittance PDF
                  </Button>
                )}
              </div>
            </li>
          ))}
          {store.paymentRuns.length === 0 && <p className="text-sm text-muted-foreground">No payment runs yet.</p>}
        </ul>
      </section>
    </div>
  );
}
