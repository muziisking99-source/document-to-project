import { useState } from "react";
import { toast } from "sonner";

import { AdminTabs } from "@/components/depot/admin-tabs";
import { StatusPill } from "@/components/depot/status-pill";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAccountingStore } from "@/hooks/use-accounting-store";
import { useDepotAuth } from "@/lib/depot-auth-context";
import { accountingActorFromSession } from "@/lib/depot-accounting/store";
import { DEMO_USERS } from "@/lib/depot-demo-data";

export function AdminAccountingPage() {
  const session = useDepotAuth();
  const store = useAccountingStore();
  const actor = accountingActorFromSession(session);
  const isOwner = session.role === "owner";
  const [lockReason, setLockReason] = useState("");
  const [fnb, setFnb] = useState(store.fnbAccount);

  if (!isOwner) {
    return (
      <div className="depot-stagger space-y-4">
        <section className="glass-panel space-y-3 rounded-2xl p-4">
          <h1 className="text-lg font-semibold">Admin · Accounting setup</h1>
          <AdminTabs />
          <p className="text-sm text-muted-foreground">Only the Owner uses this Admin tab. Site Admins have no accounting setup access.</p>
        </section>
      </div>
    );
  }

  return (
    <div className="depot-stagger space-y-4">
      <section className="glass-panel space-y-3 rounded-2xl p-4">
        <h1 className="text-lg font-semibold">Admin · Accounting setup</h1>
        <AdminTabs />
        <p className="text-sm text-muted-foreground">
          Owner full access: FNB account, approvers, period lock. Payment dual-approval stays locked on.
        </p>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="glass-panel space-y-3 rounded-2xl p-4">
          <h2 className="text-sm font-semibold">FNB account (shared)</h2>
          <Input value={fnb.accountName} onChange={(e) => setFnb({ ...fnb, accountName: e.target.value })} placeholder="Account name" />
          <Input value={fnb.accountNumber} onChange={(e) => setFnb({ ...fnb, accountNumber: e.target.value })} placeholder="Account number" />
          <Input value={fnb.branchCode} onChange={(e) => setFnb({ ...fnb, branchCode: e.target.value })} placeholder="Branch code" />
          <Button
            type="button"
            onClick={() => {
              store.updateFnbAccount(actor, fnb);
              toast.success("FNB account updated");
            }}
          >
            Save FNB
          </Button>
        </section>

        <section className="glass-panel space-y-3 rounded-2xl p-4">
          <h2 className="text-sm font-semibold">Approvals</h2>
          <p className="text-sm">
            Payment dual-approval: <StatusPill tone="success" label="locked on" />
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              try {
                store.setPaymentDualApproval(actor, false);
              } catch (error) {
                toast.error(error instanceof Error ? error.message : "Blocked");
              }
            }}
          >
            Try turn off dual approval
          </Button>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={store.poRequireTwo}
              onChange={(e) => store.setPoRequireTwo(actor, e.target.checked)}
            />
            Require two named PO approvers
          </label>
          <div className="space-y-1">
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
                  {u.name}
                </label>
              ),
            )}
          </div>
        </section>

        <section className="glass-panel space-y-3 rounded-2xl p-4">
          <h2 className="text-sm font-semibold">Period lock</h2>
          <ul className="space-y-2 text-sm">
            {store.periods.map((p) => (
              <li key={`${p.year}-${p.month}`} className="flex items-center justify-between rounded-lg border border-border px-3 py-2">
                <span>
                  {p.year}-{String(p.month).padStart(2, "0")}
                </span>
                <StatusPill tone={p.locked ? "danger" : "success"} label={p.locked ? "locked" : "open"} />
              </li>
            ))}
          </ul>
          <Input value={lockReason} onChange={(e) => setLockReason(e.target.value)} placeholder="Reason (required)" />
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                try {
                  store.lockPeriod(actor, 2026, 3, lockReason);
                  toast.success("Locked");
                } catch (error) {
                  toast.error(error instanceof Error ? error.message : "Failed");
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
                  toast.success("Unlocked");
                } catch (error) {
                  toast.error(error instanceof Error ? error.message : "Failed");
                }
              }}
            >
              Unlock Mar 2026
            </Button>
          </div>
        </section>

        <section className="glass-panel space-y-3 rounded-2xl p-4">
          <h2 className="text-sm font-semibold">Chart of accounts</h2>
          <ul className="max-h-48 space-y-1 overflow-auto text-sm">
            {store.chartOfAccounts.map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-2">
                <span>
                  {a.code} · {a.name}
                </span>
                <StatusPill tone={a.active ? "success" : "muted"} label={a.active ? "active" : "off"} />
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section className="glass-panel space-y-3 rounded-2xl p-4">
        <h2 className="text-sm font-semibold">Budgets & match rules</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <ul className="space-y-1 text-sm">
            {store.budgets.map((b) => (
              <li key={b.id}>
                {b.site} · {b.category} · {b.year}-{b.month}: R{b.amount.toLocaleString()}
              </li>
            ))}
          </ul>
          <ul className="space-y-1 text-sm">
            {store.matchRules.map((r) => (
              <li key={r.id}>
                {r.kind}: {r.pattern}  {r.note}
              </li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
}
