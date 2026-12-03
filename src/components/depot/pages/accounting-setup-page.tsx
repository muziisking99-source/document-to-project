import { useMemo, useState } from "react";
import { toast } from "sonner";

import { StatusPill } from "@/components/depot/status-pill";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAccountingStore } from "@/hooks/use-accounting-store";
import { useAdminStore } from "@/hooks/use-admin-store";
import { useDepotAuth } from "@/lib/depot-auth-context";
import { accountingActorFromSession } from "@/lib/depot-accounting/store";
import type { SiteCode } from "@/lib/depot-demo-data";

type Mode = "approvals" | "periods" | "chart" | "rules" | "vat";

const MODES: { id: Mode; label: string }[] = [
  { id: "approvals", label: "1. Approvals" },
  { id: "periods", label: "2. Periods" },
  { id: "chart", label: "3. Chart" },
  { id: "rules", label: "4. Rules & budgets" },
  { id: "vat", label: "5. VAT201" },
];

export function AccountingSetupPage() {
  const session = useDepotAuth();
  const store = useAccountingStore();
  const admin = useAdminStore();
  const actor = accountingActorFromSession(session);
  const isOwner = session.role === "owner";
  const canEdit = session.role === "owner" || session.role === "finance";

  const [mode, setMode] = useState<Mode>("approvals");
  const [lockReason, setLockReason] = useState("");
  const [selectedPeriod, setSelectedPeriod] = useState(
    () => store.periods[store.periods.length - 1] ?? { year: 2026, month: 3 },
  );
  const [newAccount, setNewAccount] = useState({
    code: "",
    name: "",
    type: "expense" as "asset" | "liability" | "equity" | "income" | "expense",
  });
  const [ruleForm, setRuleForm] = useState({ pattern: "", kind: "reference" as const, note: "" });
  const [budgetForm, setBudgetForm] = useState({
    site: "EL" as SiteCode,
    category: "Warehouse expenses",
    year: 2026,
    month: 3,
    amount: "10000",
  });
  const [vatPeriod, setVatPeriod] = useState(() => {
    const p = store.periods[store.periods.length - 1];
    return p ? `${p.year}-${String(p.month).padStart(2, "0")}` : "2026-03";
  });

  const vat = store.vat201(vatPeriod);
  const nameById = useMemo(() => new Map(admin.users.map((u) => [u.id, u.name])), [admin.users]);

  return (
    <div className="depot-stagger space-y-4 pb-28">
      <section className="glass-panel rounded-xl p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold tracking-tight">Accounting · Setup</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Finance may edit chart, VAT, match rules and budgets. Period lock and payment dual-approval rules
              stay Owner-controlled.
            </p>
          </div>
          <StatusPill tone="success" label="Payment dual-approval locked on" />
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

      {mode === "approvals" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <section className="glass-panel rounded-xl p-4 space-y-3">
            <h2 className="text-sm font-semibold">Payment dual approval</h2>
            <p className="text-sm text-muted-foreground">
              Always Owner + Finance, two different people. This cannot be turned off.
            </p>
            <StatusPill tone="success" label="locked on" />
          </section>

          <section className="glass-panel rounded-xl p-4 space-y-3">
            <h2 className="text-sm font-semibold">PO approvers</h2>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={store.poRequireTwo}
                disabled={!isOwner}
                onChange={(e) => {
                  if (!isOwner) return;
                  try {
                    store.setPoRequireTwo(actor, e.target.checked);
                    toast.success(e.target.checked ? "Two PO approvers required" : "One PO approver");
                  } catch (error) {
                    toast.error(error instanceof Error ? error.message : "Update failed");
                  }
                }}
              />
              Require two named PO approvers {isOwner ? "" : "(Owner only)"}
            </label>
            <ul className="space-y-1 text-sm text-muted-foreground">
              {store.poApproverIds.map((id) => (
                <li key={id}>{nameById.get(id) ?? id}</li>
              ))}
              {store.poApproverIds.length === 0 && (
                <li>No named list yet — Owner / Finance / Site Admin can still approve if allowed.</li>
              )}
            </ul>
          </section>

          <section className="glass-panel rounded-xl p-4 lg:col-span-2">
            <h2 className="text-sm font-semibold">FNB operating account</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Read-only here for Finance. Used for remittances and recon.
            </p>
            <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-3">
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
          </section>
        </div>
      )}

      {mode === "periods" && (
        <div className="grid gap-4 lg:grid-cols-[1fr_1fr]">
          <section className="glass-table rounded-xl p-4">
            <h2 className="text-sm font-semibold">Accounting periods</h2>
            <ul className="mt-3 space-y-2">
              {store.periods.map((p) => {
                const active = selectedPeriod.year === p.year && selectedPeriod.month === p.month;
                return (
                  <li key={`${p.year}-${p.month}`}>
                    <button
                      type="button"
                      className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-sm ${
                        active ? "border-primary bg-primary/10" : "border-border"
                      }`}
                      onClick={() => setSelectedPeriod(p)}
                    >
                      <span>
                        {p.year}-{String(p.month).padStart(2, "0")}
                      </span>
                      <StatusPill tone={p.locked ? "danger" : "success"} label={p.locked ? "locked" : "open"} />
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>

          <section className="glass-panel rounded-xl p-4 space-y-3">
            <h2 className="text-sm font-semibold">
              {selectedPeriod.year}-{String(selectedPeriod.month).padStart(2, "0")}
            </h2>
            {selectedPeriod.lockReason && (
              <p className="text-sm text-muted-foreground">Reason on file: {selectedPeriod.lockReason}</p>
            )}
            {isOwner ? (
              <>
                <label className="block">
                  <span className="depot-field-label">Lock / unlock reason</span>
                  <Input
                    value={lockReason}
                    onChange={(e) => setLockReason(e.target.value)}
                    placeholder="Required"
                  />
                </label>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      try {
                        store.lockPeriod(actor, selectedPeriod.year, selectedPeriod.month, lockReason);
                        toast.success("Period locked");
                        setLockReason("");
                      } catch (error) {
                        toast.error(error instanceof Error ? error.message : "Lock failed");
                      }
                    }}
                  >
                    Lock period
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      try {
                        store.unlockPeriod(actor, selectedPeriod.year, selectedPeriod.month, lockReason);
                        toast.success("Period unlocked");
                        setLockReason("");
                      } catch (error) {
                        toast.error(error instanceof Error ? error.message : "Unlock failed");
                      }
                    }}
                  >
                    Unlock period
                  </Button>
                </div>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">Finance can view lock status only. Owner locks/unlocks.</p>
            )}
          </section>
        </div>
      )}

      {mode === "chart" && (
        <div className="grid gap-4 lg:grid-cols-[1.2fr_0.8fr]">
          <section className="glass-table rounded-xl p-4">
            <h2 className="text-sm font-semibold">Chart of accounts</h2>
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
                  <div className="flex items-center gap-2">
                    <StatusPill tone={a.active ? "success" : "muted"} label={a.active ? "active" : "off"} />
                    {canEdit && a.active && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          try {
                            store.deactivateChartAccount(actor, a.id);
                            toast.success("Deactivated");
                          } catch (error) {
                            toast.error(error instanceof Error ? error.message : "Failed");
                          }
                        }}
                      >
                        Deactivate
                      </Button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </section>

          <section className="glass-panel rounded-xl p-4 space-y-3">
            <h2 className="text-sm font-semibold">Add account</h2>
            {!canEdit ? (
              <p className="text-sm text-muted-foreground">Only Owner or Finance can edit the chart.</p>
            ) : (
              <>
                <Input
                  placeholder="Code"
                  value={newAccount.code}
                  onChange={(e) => setNewAccount({ ...newAccount, code: e.target.value })}
                />
                <Input
                  placeholder="Name"
                  value={newAccount.name}
                  onChange={(e) => setNewAccount({ ...newAccount, name: e.target.value })}
                />
                <select
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  value={newAccount.type}
                  onChange={(e) =>
                    setNewAccount({
                      ...newAccount,
                      type: e.target.value as typeof newAccount.type,
                    })
                  }
                >
                  <option value="asset">Asset</option>
                  <option value="liability">Liability</option>
                  <option value="equity">Equity</option>
                  <option value="income">Income</option>
                  <option value="expense">Expense</option>
                </select>
                <Button
                  type="button"
                  onClick={() => {
                    try {
                      store.upsertChartAccount(actor, {
                        code: newAccount.code.trim(),
                        name: newAccount.name.trim(),
                        type: newAccount.type,
                      });
                      toast.success("Account added");
                      setNewAccount({ code: "", name: "", type: "expense" });
                    } catch (error) {
                      toast.error(error instanceof Error ? error.message : "Add failed");
                    }
                  }}
                >
                  Add account
                </Button>
              </>
            )}
          </section>
        </div>
      )}

      {mode === "rules" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <section className="glass-panel rounded-xl p-4 space-y-3">
            <h2 className="text-sm font-semibold">Bank recon match rules</h2>
            <ul className="max-h-48 space-y-2 overflow-auto text-sm">
              {store.matchRules.map((r) => (
                <li key={r.id} className="rounded-lg border border-border/70 px-3 py-2">
                  <span className="font-medium">{r.kind}</span>
                  <span className="text-muted-foreground">
                    {" "}
                    · {r.pattern} · {r.note}
                  </span>
                </li>
              ))}
            </ul>
            {canEdit && (
              <div className="space-y-2 border-t border-border/70 pt-3">
                <Input
                  placeholder="Pattern"
                  value={ruleForm.pattern}
                  onChange={(e) => setRuleForm({ ...ruleForm, pattern: e.target.value })}
                />
                <Input
                  placeholder="Note"
                  value={ruleForm.note}
                  onChange={(e) => setRuleForm({ ...ruleForm, note: e.target.value })}
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    try {
                      store.upsertMatchRule(actor, {
                        pattern: ruleForm.pattern.trim() || "DOE",
                        kind: "reference",
                        note: ruleForm.note.trim() || "Department receipt",
                      });
                      toast.success("Rule added");
                      setRuleForm({ pattern: "", kind: "reference", note: "" });
                    } catch (error) {
                      toast.error(error instanceof Error ? error.message : "Failed");
                    }
                  }}
                >
                  Add match rule
                </Button>
              </div>
            )}
          </section>

          <section className="glass-panel rounded-xl p-4 space-y-3">
            <h2 className="text-sm font-semibold">Budgets</h2>
            <ul className="max-h-48 space-y-2 overflow-auto text-sm">
              {store.budgets.map((b) => (
                <li key={b.id} className="rounded-lg border border-border/70 px-3 py-2">
                  {b.site} · {b.category} · {b.year}-{String(b.month).padStart(2, "0")}: R
                  {b.amount.toLocaleString()}
                </li>
              ))}
              {store.budgets.length === 0 && (
                <p className="text-muted-foreground">No budgets yet.</p>
              )}
            </ul>
            {canEdit && (
              <div className="space-y-2 border-t border-border/70 pt-3">
                <div className="grid gap-2 sm:grid-cols-2">
                  <select
                    className="flex h-10 rounded-md border border-input bg-background px-3 text-sm"
                    value={budgetForm.site}
                    onChange={(e) => setBudgetForm({ ...budgetForm, site: e.target.value as SiteCode })}
                  >
                    <option value="EL">East London</option>
                    <option value="PE">Port Elizabeth</option>
                  </select>
                  <Input
                    placeholder="Category"
                    value={budgetForm.category}
                    onChange={(e) => setBudgetForm({ ...budgetForm, category: e.target.value })}
                  />
                  <Input
                    type="number"
                    placeholder="Amount"
                    value={budgetForm.amount}
                    onChange={(e) => setBudgetForm({ ...budgetForm, amount: e.target.value })}
                  />
                </div>
                <Button
                  type="button"
                  onClick={() => {
                    try {
                      store.upsertBudget(actor, {
                        site: budgetForm.site,
                        category: budgetForm.category.trim() || "Warehouse expenses",
                        year: budgetForm.year,
                        month: budgetForm.month,
                        amount: Number(budgetForm.amount) || 0,
                      });
                      toast.success("Budget saved");
                    } catch (error) {
                      toast.error(error instanceof Error ? error.message : "Failed");
                    }
                  }}
                >
                  Save budget
                </Button>
              </div>
            )}
          </section>
        </div>
      )}

      {mode === "vat" && (
        <section className="glass-panel space-y-4 rounded-xl p-4">
          <div>
            <h2 className="text-sm font-semibold">VAT201</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Input VAT from supplier invoices in the period. Missing supplier VAT numbers are flagged.
            </p>
          </div>
          <label className="block max-w-xs">
            <span className="depot-field-label">Period</span>
            <select
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              value={vatPeriod}
              onChange={(e) => setVatPeriod(e.target.value)}
            >
              {store.periods.map((p) => {
                const code = `${p.year}-${String(p.month).padStart(2, "0")}`;
                return (
                  <option key={code} value={code}>
                    {code}
                    {p.locked ? " · locked" : ""}
                  </option>
                );
              })}
            </select>
          </label>
          <div className="grid gap-3 sm:grid-cols-4">
            {[
              { label: "Invoices", value: String(vat.invoiceCount) },
              { label: "Input VAT", value: `R${vat.inputVat.toFixed(2)}` },
              { label: "Output VAT", value: `R${vat.outputVat.toFixed(2)}` },
              { label: "Net", value: `R${vat.netVat.toFixed(2)}` },
            ].map((card) => (
              <div key={card.label} className="rounded-lg border border-border p-3">
                <p className="text-xs text-muted-foreground">{card.label}</p>
                <p className="mt-1 text-2xl font-bold">{card.value}</p>
              </div>
            ))}
          </div>
          {vat.missingVatFlags.length > 0 && (
            <p className="text-sm text-depot-warning">
              Suppliers missing VAT number: {vat.missingVatFlags.join(", ")}
            </p>
          )}
          <div>
            <h3 className="text-xs font-bold uppercase text-muted-foreground">VAT rates</h3>
            <ul className="mt-2 space-y-1 text-sm">
              {store.vatRates.map((r) => (
                <li key={r.id}>
                  {r.name}: {(r.rate * 100).toFixed(0)}%{r.active ? "" : " (inactive)"}
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}
    </div>
  );
}
