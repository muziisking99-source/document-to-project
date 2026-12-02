import { useState } from "react";
import { toast } from "sonner";

import { StatusPill } from "@/components/depot/status-pill";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAccountingStore } from "@/hooks/use-accounting-store";
import { useDepotAuth } from "@/lib/depot-auth-context";
import { accountingActorFromSession } from "@/lib/depot-accounting/store";

export function AccountingIncomePage() {
  const session = useDepotAuth();
  const store = useAccountingStore();
  const actor = accountingActorFromSession(session);
  const [receiptAmounts, setReceiptAmounts] = useState<Record<string, string>>({});

  const debtors = store.debtorAgeing();

  return (
    <div className="depot-stagger space-y-4">
      <section className="glass-panel rounded-2xl p-4">
        <h1 className="text-lg font-semibold">Accounting · Department income</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          DOE / NSNP claims linked to dispatches, receipts, and debtor ageing (30 / 60 / 90+).
        </p>
      </section>

      <section className="glass-table overflow-hidden rounded-2xl">
        <div className="border-b border-border/70 px-4 py-3">
          <h2 className="text-sm font-semibold">Claims</h2>
        </div>
        <ul className="divide-y divide-border/60">
          {store.doeClaims.map((claim) => (
            <li key={claim.id} className="space-y-2 px-4 py-3 text-sm">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-medium">
                    {claim.number} · {claim.schoolName}
                  </p>
                  <p className="text-muted-foreground">
                    {claim.description} · R{claim.total.toFixed(2)} · received R{claim.amountReceived.toFixed(2)}
                  </p>
                </div>
                <StatusPill
                  tone={
                    claim.status === "paid"
                      ? "success"
                      : claim.status === "submitted" || claim.status === "partially_paid"
                        ? "pending"
                        : "muted"
                  }
                  label={claim.status.replace("_", " ")}
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {claim.status === "draft" && (
                  <Button
                    size="sm"
                    type="button"
                    onClick={() => {
                      try {
                        store.submitDoeClaim(actor, claim.id);
                        toast.success("Claim submitted to Department");
                      } catch (error) {
                        toast.error(error instanceof Error ? error.message : "Submit failed");
                      }
                    }}
                  >
                    Submit claim
                  </Button>
                )}
                {(claim.status === "submitted" || claim.status === "partially_paid") && (
                  <>
                    <Input
                      className="w-28"
                      placeholder="Amount"
                      value={receiptAmounts[claim.id] ?? ""}
                      onChange={(e) => setReceiptAmounts({ ...receiptAmounts, [claim.id]: e.target.value })}
                    />
                    <Button
                      size="sm"
                      variant="outline"
                      type="button"
                      onClick={() => {
                        try {
                          store.recordDoeReceipt(
                            actor,
                            claim.id,
                            Number(receiptAmounts[claim.id] ?? 0),
                            `RCT-${claim.number}`,
                            new Date().toISOString().slice(0, 10),
                          );
                          toast.success("Receipt recorded");
                          setReceiptAmounts({ ...receiptAmounts, [claim.id]: "" });
                        } catch (error) {
                          toast.error(error instanceof Error ? error.message : "Receipt failed");
                        }
                      }}
                    >
                      Record receipt
                    </Button>
                  </>
                )}
              </div>
            </li>
          ))}
          {store.doeClaims.length === 0 && (
            <li className="px-4 py-6 text-sm text-muted-foreground">
              No claims yet  they draft automatically when school orders are dispatched.
            </li>
          )}
        </ul>
      </section>

      <section className="glass-table overflow-hidden rounded-2xl">
        <div className="border-b border-border/70 px-4 py-3">
          <h2 className="text-sm font-semibold">Debtor ageing</h2>
        </div>
        <div className="overflow-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead>
              <tr className="border-b border-border/70 text-xs uppercase text-muted-foreground">
                <th className="px-4 py-3">Claim</th>
                <th className="px-4 py-3">Current</th>
                <th className="px-4 py-3">130</th>
                <th className="px-4 py-3">3160</th>
                <th className="px-4 py-3">61+</th>
                <th className="px-4 py-3">Total</th>
              </tr>
            </thead>
            <tbody>
              {debtors.map((row) => (
                <tr key={row.claimId} className="border-b border-border/50">
                  <td className="px-4 py-3">{row.label}</td>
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
      </section>
    </div>
  );
}
