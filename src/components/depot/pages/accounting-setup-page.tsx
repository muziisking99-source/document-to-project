import { useState } from "react";
import { toast } from "sonner";

import { StatusPill } from "@/components/depot/status-pill";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAccountingStore } from "@/hooks/use-accounting-store";
import { useDepotAuth } from "@/lib/depot-auth-context";
import { accountingActorFromSession } from "@/lib/depot-accounting/store";
import { DEMO_USERS } from "@/lib/depot-demo-data";

export function AccountingSetupPage() {
  const session = useDepotAuth();
  const store = useAccountingStore();
  const actor = accountingActorFromSession(session);
  const [lockReason, setLockReason] = useState("");
  const [vatPeriod, setVatPeriod] = useState("2026-03");
  const vat = store.vat201(vatPeriod);
  const isOwner = session.role === "owner";

  return (
    <div className="depot-page-in space-y-4">
      <section className="glass-panel rounded-2xl p-4">
        <h1 className="text-lg font-semibold">Accounting · Setup</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Finance can view approvers and lock status. Only the Owner locks/unlocks periods or changes the PO two-approver flag. Payment dual-approval cannot be reduced to one person.
        </p>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="glass-panel rounded-2xl p-4 space-y-3">
          <h2 className="text-sm font-semibold">Approvals</h2>
          <p className="text-sm">Payment dual-approval: <StatusPill tone="success" label="locked on" /></p>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={store.poRequireTwo}
              disabled={!isOwner}
              onChange={(e) => {
                try {
                  store.setPoRequireTwo(actor, e.target.checked);
                } catch (error) {
                  toast.error(error instanceof Error ? error.message : "Update failed");
                }
              }}
            />
            Require two named PO approvers
          </label>
          {isOwner && (
            <div className="space-y-2">
              <p className="depot-field-label">PO approver list</p>
              {DEMO_USERS.filter((u) => u.status === "active" && (u.role === "finance" || u.role === "site_admin" || u.role === "owner")).map(
                (u) => (
                  <label key={u.id} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={store.poApproverIds.includes(u.id)}
                      onChange={(e) => {
                        const next = e.target.checked
                          ? [...store.poApproverIds, u.id]
                          : store.poApproverIds.filter((id) => id !== u.id);
                        store.setPoApprovers(actor, next);
                      }}
                    />
                    {u.name} · {u.role}
                  </label>
                ),
              )}
            </div>
          )}
        </section>

        <section className="glass-panel rounded-2xl p-4 space-y-3">
          <h2 className="text-sm font-semibold">Period lock</h2>
          <ul className="space-y-2 text-sm">
            {store.periods.map((p) => (
              <li key={`${p.year}-${p.month}`} className="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2">
                <span>
                  {p.year}-{String(p.month).padStart(2, "0")}
                </span>
                <StatusPill tone={p.locked ? "danger" : "success"} label={p.locked ? "locked" : "open"} />
              </li>
            ))}
          </ul>
          {isOwner ? (
            <>
              <Input value={lockReason} onChange={(e) => setLockReason(e.target.value)} placeholder="Reason (required)" />
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    try {
                      store.lockPeriod(actor, 2026, 3, lockReason);
                      toast.success("March 2026 locked");
                    } catch (error) {
                      toast.error(error instanceof Error ? error.message : "Lock failed");
                    }
                  }}
                >
                  Lock Mar 2026
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    try {
                      store.unlockPeriod(actor, 2026, 3, lockReason);
                      toast.success("March 2026 unlocked");
                    } catch (error) {
                      toast.error(error instanceof Error ? error.message : "Unlock failed");
                    }
                  }}
                >
                  Unlock Mar 2026
                </Button>
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">Finance can view lock status only.</p>
          )}
        </section>
      </div>

      <section className="glass-panel rounded-2xl p-4 space-y-3">
        <h2 className="text-sm font-semibold">VAT201</h2>
        <label>
          <span className="depot-field-label">VAT period</span>
          <Input value={vatPeriod} onChange={(e) => setVatPeriod(e.target.value)} placeholder="YYYY-MM" />
        </label>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-lg border border-border p-3">
            <p className="text-xs text-muted-foreground">Input VAT</p>
            <p className="text-2xl font-bold">R{vat.inputVat.toFixed(2)}</p>
          </div>
          <div className="rounded-lg border border-border p-3">
            <p className="text-xs text-muted-foreground">Output VAT</p>
            <p className="text-2xl font-bold">R{vat.outputVat.toFixed(2)}</p>
          </div>
          <div className="rounded-lg border border-border p-3">
            <p className="text-xs text-muted-foreground">Net</p>
            <p className="text-2xl font-bold">R{vat.netVat.toFixed(2)}</p>
          </div>
        </div>
        <p className="text-sm text-muted-foreground">{vat.invoiceCount} invoices in period</p>
      </section>
    </div>
  );
}
