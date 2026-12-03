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

type Mode = "fnb" | "approvers" | "periods" | "chart" | "rules";
type FnbStep = "view" | "edit" | "review";

const MODES: { id: Mode; label: string }[] = [
  { id: "fnb", label: "1. FNB account" },
  { id: "approvers", label: "2. Approvers" },
  { id: "periods", label: "3. Period lock" },
  { id: "chart", label: "4. Chart" },
  { id: "rules", label: "5. Budgets & rules" },
];

const FNB_STEPS: { id: FnbStep; label: string }[] = [
  { id: "view", label: "Current" },
  { id: "edit", label: "Edit" },
  { id: "review", label: "Review & save" },
];

function errMsg(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

const periodCode = (p: { year: number; month: number }) => `${p.year}-${String(p.month).padStart(2, "0")}`;

export function AdminAccountingPage() {
  const session = useDepotAuth();
  const store = useAccountingStore();
  const actor = accountingActorFromSession(session);
  const isOwner = session.role === "owner";

  const [mode, setMode] = useState<Mode>("fnb");
  const [fnbStep, setFnbStep] = useState<FnbStep>("view");
  const [fnb, setFnb] = useState(store.fnbAccount);

  const [lockReason, setLockReason] = useState("");
  const [selectedPeriod, setSelectedPeriod] = useState(
    () => store.periods[store.periods.length - 1] ?? { year: 2026, month: 3 },
  );

  if (!isOwner) {
    return (
      <div className="depot-stagger space-y-4">
        <section className="glass-panel space-y-3 rounded-xl p-4">
          <h1 className="text-lg font-semibold">Admin · Accounting setup</h1>
          <AdminTabs />
          <p className="text-sm text-muted-foreground">
            Only the Owner uses this Admin tab. Site Admins have no accounting setup access.
          </p>
        </section>
      </div>
    );
  }

  const periodRow = store.periods.find((p) => p.year === selectedPeriod.year && p.month === selectedPeriod.month);
  const lockedCount = store.periods.filter((p) => p.locked).length;
  const fnbValid = Boolean(fnb.accountName.trim() && fnb.accountNumber.trim() && fnb.branchCode.trim());
  const fnbDirty =
    fnb.accountName !== store.fnbAccount.accountName ||
    fnb.accountNumber !== store.fnbAccount.accountNumber ||
    fnb.branchCode !== store.fnbAccount.branchCode;

  const approverCandidates = DEMO_USERS.filter(
    (u) => u.status === "active" && (u.role === "finance" || u.role === "site_admin" || u.role === "owner"),
  );

  function saveFnb() {
    try {
      store.updateFnbAccount(actor, {
        ...fnb,
        accountName: fnb.accountName.trim(),
        accountNumber: fnb.accountNumber.trim(),
        branchCode: fnb.branchCode.trim(),
      });
      toast.success("FNB account updated");
      setFnbStep("view");
    } catch (error) {
      toast.error(errMsg(error, "Save failed"));
    }
  }

  function runLock(lock: boolean) {
    try {
      if (lock) store.lockPeriod(actor, selectedPeriod.year, selectedPeriod.month, lockReason);
      else store.unlockPeriod(actor, selectedPeriod.year, selectedPeriod.month, lockReason);
      toast.success(lock ? "Period locked" : "Period unlocked");
      setLockReason("");
    } catch (error) {
      toast.error(errMsg(error, lock ? "Lock failed" : "Unlock failed"));
    }
  }

  return (
    <div className="depot-stagger space-y-4 pb-28">
      <section className="glass-panel rounded-xl p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-3">
            <h1 className="text-lg font-semibold">Admin · Accounting setup</h1>
            <AdminTabs />
            <p className="text-sm text-muted-foreground">
              Owner full access: FNB account, approvers, period lock. Payment dual-approval stays locked on.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-sm">
            <StatusPill tone="success" label="Payment dual-approval locked on" />
            <StatusPill tone={lockedCount ? "danger" : "muted"} label={`${lockedCount} periods locked`} />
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

      {mode === "fnb" && (
        <>
          <ol className="flex flex-wrap gap-2 px-1">
            {FNB_STEPS.map((s, idx) => {
              const current = FNB_STEPS.findIndex((x) => x.id === fnbStep);
              const active = s.id === fnbStep;
              const passed = idx < current;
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

          {fnbStep === "view" && (
            <section className="glass-panel space-y-3 rounded-xl p-4">
              <h2 className="text-sm font-semibold">FNB account (shared)</h2>
              <p className="text-sm text-muted-foreground">Used for remittances, payment exports and bank recon.</p>
              <dl className="grid gap-2 text-sm sm:grid-cols-3">
                <div className="rounded-lg border border-border/70 px-3 py-2">
                  <dt className="text-xs uppercase text-muted-foreground">Name</dt>
                  <dd className="font-medium">{store.fnbAccount.accountName}</dd>
                </div>
                <div className="rounded-lg border border-border/70 px-3 py-2">
                  <dt className="text-xs uppercase text-muted-foreground">Account</dt>
                  <dd className="font-medium">{store.fnbAccount.accountNumber}</dd>
                </div>
                <div className="rounded-lg border border-border/70 px-3 py-2">
                  <dt className="text-xs uppercase text-muted-foreground">Branch</dt>
                  <dd className="font-medium">{store.fnbAccount.branchCode}</dd>
                </div>
              </dl>
              <Button
                type="button"
                onClick={() => {
                  setFnb(store.fnbAccount);
                  setFnbStep("edit");
                }}
              >
                Edit account
              </Button>
            </section>
          )}

          {fnbStep === "edit" && (
            <section className="glass-panel depot-panel-in space-y-3 rounded-xl p-4">
              <h2 className="text-sm font-semibold">Edit FNB account</h2>
              <div className="grid gap-3 md:grid-cols-3">
                <label className="space-y-1 text-sm">
                  <span className="depot-field-label">Account name</span>
                  <Input
                    value={fnb.accountName}
                    onChange={(e) => setFnb({ ...fnb, accountName: e.target.value })}
                    placeholder="Account name"
                  />
                </label>
                <label className="space-y-1 text-sm">
                  <span className="depot-field-label">Account number</span>
                  <Input
                    value={fnb.accountNumber}
                    onChange={(e) => setFnb({ ...fnb, accountNumber: e.target.value })}
                    placeholder="Account number"
                  />
                </label>
                <label className="space-y-1 text-sm">
                  <span className="depot-field-label">Branch code</span>
                  <Input
                    value={fnb.branchCode}
                    onChange={(e) => setFnb({ ...fnb, branchCode: e.target.value })}
                    placeholder="Branch code"
                  />
                </label>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" onClick={() => setFnbStep("view")}>
                  Cancel
                </Button>
                <Button type="button" disabled={!fnbValid || !fnbDirty} onClick={() => setFnbStep("review")}>
                  Review
                </Button>
              </div>
            </section>
          )}

          {fnbStep === "review" && (
            <section className="glass-panel depot-panel-in space-y-3 rounded-xl p-4">
              <h2 className="text-lg font-semibold">Review &amp; save</h2>
              <div className="grid gap-3 text-sm sm:grid-cols-2">
                <div className="rounded-lg border border-border/70 p-3">
                  <p className="text-xs uppercase text-muted-foreground">Current</p>
                  <p className="mt-2 font-medium">{store.fnbAccount.accountName}</p>
                  <p className="text-muted-foreground">
                    {store.fnbAccount.accountNumber} · {store.fnbAccount.branchCode}
                  </p>
                </div>
                <div className="rounded-lg border border-depot-warning/40 bg-depot-warning-soft p-3">
                  <p className="text-xs uppercase text-depot-warning">New</p>
                  <p className="mt-2 font-medium">{fnb.accountName.trim()}</p>
                  <p className="text-muted-foreground">
                    {fnb.accountNumber.trim()} · {fnb.branchCode.trim()}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" onClick={() => setFnbStep("edit")}>
                  Back
                </Button>
                <Button type="button" onClick={saveFnb}>
                  Save FNB
                </Button>
              </div>
            </section>
          )}
        </>
      )}

      {mode === "approvers" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <section className="glass-panel space-y-3 rounded-xl p-4">
            <h2 className="text-sm font-semibold">Payment dual approval</h2>
            <p className="text-sm text-muted-foreground">
              Always Owner + Finance, two different people. This cannot be turned off.
            </p>
            <StatusPill tone="success" label="locked on" />
          </section>

          <section className="glass-panel space-y-3 rounded-xl p-4">
            <h2 className="text-sm font-semibold">PO approvers</h2>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={store.poRequireTwo}
                onChange={(e) => {
                  try {
                    store.setPoRequireTwo(actor, e.target.checked);
                    toast.success(e.target.checked ? "Two PO approvers required" : "One PO approver");
                  } catch (error) {
                    toast.error(errMsg(error, "Update failed"));
                  }
                }}
              />
              Require two named PO approvers
            </label>
            <div className="space-y-1">
              {approverCandidates.map((u) => (
                <label key={u.id} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={store.poApproverIds.includes(u.id)}
                    onChange={(e) => {
                      const next = e.target.checked
                        ? [...store.poApproverIds, u.id]
                        : store.poApproverIds.filter((id) => id !== u.id);
                      try {
                        store.setPoApprovers(actor, next);
                      } catch (error) {
                        toast.error(errMsg(error, "Update failed"));
                      }
                    }}
                  />
                  {u.name}
                </label>
              ))}
            </div>
          </section>
        </div>
      )}

      {mode === "periods" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <section className="glass-table rounded-xl p-4">
            <h2 className="text-sm font-semibold">Accounting periods</h2>
            <ul className="mt-3 space-y-2 text-sm">
              {store.periods.map((p) => {
                const active = selectedPeriod.year === p.year && selectedPeriod.month === p.month;
                return (
                  <li key={periodCode(p)}>
                    <button
                      type="button"
                      className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left ${
                        active ? "border-primary bg-primary/10" : "border-border"
                      }`}
                      onClick={() => setSelectedPeriod(p)}
                    >
                      <span>{periodCode(p)}</span>
                      <StatusPill tone={p.locked ? "danger" : "success"} label={p.locked ? "locked" : "open"} />
                    </button>
                  </li>
                );
              })}
              {store.periods.length === 0 && <li className="text-muted-foreground">No periods yet.</li>}
            </ul>
          </section>

          <section className="glass-panel space-y-3 rounded-xl p-4">
            <h2 className="text-sm font-semibold">{periodCode(selectedPeriod)}</h2>
            {periodRow?.lockReason && (
              <p className="text-sm text-muted-foreground">Reason on file: {periodRow.lockReason}</p>
            )}
            <label className="block">
              <span className="depot-field-label">Lock / unlock reason</span>
              <Input value={lockReason} onChange={(e) => setLockReason(e.target.value)} placeholder="Required" />
            </label>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" onClick={() => runLock(true)}>
                Lock period
              </Button>
              <Button type="button" variant="outline" onClick={() => runLock(false)}>
                Unlock period
              </Button>
            </div>
          </section>
        </div>
      )}

      {mode === "chart" && (
        <section className="glass-table rounded-xl p-4">
          <h2 className="text-sm font-semibold">Chart of accounts</h2>
          <p className="mt-1 text-sm text-muted-foreground">Read-only here. Finance and Owner edit the chart in Accounting · Setup.</p>
          <ul className="mt-3 max-h-[480px] space-y-2 overflow-auto text-sm">
            {store.chartOfAccounts.map((a) => (
              <li
                key={a.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 px-3 py-2"
              >
                <span>
                  <span className="font-medium">
                    {a.code} · {a.name}
                  </span>
                  <span className="text-muted-foreground"> · {a.type}</span>
                </span>
                <StatusPill tone={a.active ? "success" : "muted"} label={a.active ? "active" : "off"} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {mode === "rules" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <section className="glass-panel space-y-3 rounded-xl p-4">
            <h2 className="text-sm font-semibold">Budgets</h2>
            <ul className="max-h-[420px] space-y-2 overflow-auto text-sm">
              {store.budgets.map((b) => (
                <li key={b.id} className="rounded-lg border border-border/70 px-3 py-2">
                  {b.site} · {b.category} · {b.year}-{String(b.month).padStart(2, "0")}: R
                  {b.amount.toLocaleString()}
                </li>
              ))}
              {store.budgets.length === 0 && <li className="text-muted-foreground">No budgets yet.</li>}
            </ul>
          </section>

          <section className="glass-panel space-y-3 rounded-xl p-4">
            <h2 className="text-sm font-semibold">Bank recon match rules</h2>
            <ul className="max-h-[420px] space-y-2 overflow-auto text-sm">
              {store.matchRules.map((r) => (
                <li key={r.id} className="rounded-lg border border-border/70 px-3 py-2">
                  <span className="font-medium">{r.kind}</span>
                  <span className="text-muted-foreground">
                    {" "}
                    · {r.pattern} · {r.note}
                  </span>
                </li>
              ))}
              {store.matchRules.length === 0 && <li className="text-muted-foreground">No rules yet.</li>}
            </ul>
          </section>
        </div>
      )}
    </div>
  );
}
