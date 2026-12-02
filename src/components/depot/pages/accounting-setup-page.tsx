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
  const [newAccount, setNewAccount] = useState({ code: "", name: "" });
  const [budgetAmount, setBudgetAmount] = useState(10000);
  const vat = store.vat201(vatPeriod);
  const isOwner = session.role === "owner";

  return (
    <div className="depot-page-in space-y-4">
      <section className="glass-panel rounded-2xl p-4">
        <h1 className="text-lg font-semibold">Accounting · Setup</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Finance may edit chart, VAT periods, match rules and budgets. No period lock toggle, payment-rule change, or FNB account edit here.
        </p>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="glass-panel space-y-3 rounded-2xl p-4">
          <h2 className="text-sm font-semibold">Approvals (view)</h2>
          <p className="text-sm">
            Payment dual-approval: <StatusPill tone="success" label="locked on" />
          </p>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={store.poRequireTwo} disabled={!isOwner} readOnly={!isOwner} onChange={(e) => isOwner && store.setPoRequireTwo(actor, e.target.checked)} />
            Require two named PO approvers {isOwner ? "" : "(Owner only)"}
          </label>
          {!isOwner && (
            <ul className="text-sm text-muted-foreground">
              {store.poApproverIds.map((id) => {
                const u = DEMO_USERS.find((x) => x.id === id);
                return <li key={id}>{u?.name ?? id}</li>;
              })}
              {store.poApproverIds.length === 0 && <li>No named PO approvers yet</li>}
            </ul>
          )}
          <p className="text-sm">
            FNB (read-only for Finance): {store.fnbAccount.accountName} · {store.fnbAccount.accountNumber}
          </p>
        </section>

        <section className="glass-panel space-y-3 rounded-2xl p-4">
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
                <Button type="button" variant="outline" onClick={() => { try { store.lockPeriod(actor, 2026, 3, lockReason); toast.success("Locked"); } catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); } }}>
                  Lock Mar 2026
                </Button>
                <Button type="button" variant="outline" onClick={() => { try { store.unlockPeriod(actor, 2026, 3, lockReason); toast.success("Unlocked"); } catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); } }}>
                  Unlock Mar 2026
                </Button>
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">Finance can view lock status only.</p>
          )}
        </section>
      </div>

      <section className="glass-panel space-y-3 rounded-2xl p-4">
        <h2 className="text-sm font-semibold">Chart of accounts</h2>
        <ul className="max-h-40 space-y-1 overflow-auto text-sm">
          {store.chartOfAccounts.map((a) => (
            <li key={a.id} className="flex items-center justify-between gap-2">
              <span>
                {a.code} · {a.name} ({a.type})
              </span>
              {a.active && (
                <Button type="button" size="sm" variant="ghost" onClick={() => { store.deactivateChartAccount(actor, a.id); toast.success("Deactivated"); }}>
                  Deactivate
                </Button>
              )}
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-2">
          <Input className="max-w-[8rem]" placeholder="Code" value={newAccount.code} onChange={(e) => setNewAccount({ ...newAccount, code: e.target.value })} />
          <Input className="max-w-xs" placeholder="Name" value={newAccount.name} onChange={(e) => setNewAccount({ ...newAccount, name: e.target.value })} />
          <Button
            type="button"
            onClick={() => {
              store.upsertChartAccount(actor, { code: newAccount.code, name: newAccount.name, type: "expense" });
              toast.success("Account added");
              setNewAccount({ code: "", name: "" });
            }}
          >
            Add account
          </Button>
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="glass-panel space-y-3 rounded-2xl p-4">
          <h2 className="text-sm font-semibold">Bank recon match rules</h2>
          <ul className="space-y-1 text-sm">
            {store.matchRules.map((r) => (
              <li key={r.id}>
                {r.kind}: {r.pattern} — {r.note}
              </li>
            ))}
          </ul>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              store.upsertMatchRule(actor, { pattern: "DOE", kind: "reference", note: "Department receipt" });
              toast.success("Rule added");
            }}
          >
            Add DOE rule
          </Button>
        </section>

        <section className="glass-panel space-y-3 rounded-2xl p-4">
          <h2 className="text-sm font-semibold">Budgets</h2>
          <ul className="space-y-1 text-sm">
            {store.budgets.map((b) => (
              <li key={b.id}>
                {b.site} · {b.category}: R{b.amount.toLocaleString()}
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            <Input type="number" className="max-w-[10rem]" value={budgetAmount} onChange={(e) => setBudgetAmount(Number(e.target.value))} />
            <Button
              type="button"
              onClick={() => {
                store.upsertBudget(actor, {
                  site: "EL",
                  category: "Warehouse expenses",
                  year: 2026,
                  month: 3,
                  amount: budgetAmount,
                });
                toast.success("Budget saved");
              }}
            >
              Add EL expense budget
            </Button>
          </div>
        </section>
      </div>

      <section className="glass-panel space-y-3 rounded-2xl p-4">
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
