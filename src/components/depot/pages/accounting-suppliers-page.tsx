import { useState } from "react";
import { toast } from "sonner";

import { StatusPill } from "@/components/depot/status-pill";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAccountingStore } from "@/hooks/use-accounting-store";
import { useDepotAuth } from "@/lib/depot-auth-context";
import { accountingActorFromSession } from "@/lib/depot-accounting/store";

export function AccountingSuppliersPage() {
  const session = useDepotAuth();
  const store = useAccountingStore();
  const actor = accountingActorFromSession(session);
  const [selectedId, setSelectedId] = useState(store.suppliers[0]?.id ?? "");
  const selected = store.suppliers.find((s) => s.id === selectedId) ?? null;
  const [bankForm, setBankForm] = useState({
    bankName: "",
    branchCode: "",
    accountNumber: "",
    accountName: "",
  });

  return (
    <div className="depot-page-in space-y-4">
      <section className="glass-panel rounded-2xl p-4">
        <h1 className="text-lg font-semibold">Accounting · Suppliers</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Finance works here (not Admin). Bank-detail changes need Owner + Finance dual approval; payments keep old details until both approve.
        </p>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="glass-table rounded-2xl p-4">
          <h2 className="text-sm font-semibold">Suppliers</h2>
          <ul className="mt-3 space-y-2">
            {store.suppliers.map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  className={`w-full rounded-lg border px-3 py-2 text-left text-sm ${selectedId === s.id ? "border-primary bg-primary/10" : "border-border"}`}
                  onClick={() => {
                    setSelectedId(s.id);
                    setBankForm({
                      bankName: s.bankName,
                      branchCode: s.branchCode,
                      accountNumber: s.accountNumber,
                      accountName: s.accountName,
                    });
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium">{s.name}</span>
                    {s.pendingBank?.status === "pending" ? (
                      <StatusPill tone="warning" label="bank pending" />
                    ) : (
                      <StatusPill tone="success" label={s.status} />
                    )}
                  </div>
                  <p className="text-muted-foreground">VAT {s.vatNumber}</p>
                </button>
              </li>
            ))}
          </ul>
        </section>

        <section className="glass-panel rounded-2xl p-4">
          {!selected ? (
            <p className="text-sm text-muted-foreground">Select a supplier.</p>
          ) : (
            <div className="space-y-3">
              <h2 className="font-semibold">{selected.name}</h2>
              <p className="text-sm text-muted-foreground">
                Current bank: {selected.accountName} · {selected.bankName} {selected.accountNumber} ({selected.branchCode})
              </p>
              {selected.pendingBank?.status === "pending" && (
                <div className="rounded-lg border border-depot-warning/30 bg-depot-warning-soft p-3 text-sm">
                  Pending change to {selected.pendingBank.newAccountName} / {selected.pendingBank.newAccountNumber}
                  <div className="mt-2 flex gap-2">
                    <StatusPill
                      tone={selected.pendingBank.ownerApprovedBy ? "success" : "pending"}
                      label={selected.pendingBank.ownerApprovedBy ? "Owner approved" : "Awaiting Owner"}
                    />
                    <StatusPill
                      tone={selected.pendingBank.financeApprovedBy ? "success" : "pending"}
                      label={selected.pendingBank.financeApprovedBy ? "Finance approved" : "Awaiting Finance"}
                    />
                  </div>
                  <Button
                    type="button"
                    className="mt-3"
                    onClick={() => {
                      try {
                        store.approveBankChange(actor, selected.id);
                        toast.success("Bank approval recorded");
                      } catch (error) {
                        toast.error(error instanceof Error ? error.message : "Approval failed");
                      }
                    }}
                  >
                    Approve bank change as {session.role}
                  </Button>
                </div>
              )}
              <div className="grid gap-2">
                <Input
                  placeholder="Bank name"
                  value={bankForm.bankName}
                  onChange={(e) => setBankForm({ ...bankForm, bankName: e.target.value })}
                />
                <Input
                  placeholder="Branch code"
                  value={bankForm.branchCode}
                  onChange={(e) => setBankForm({ ...bankForm, branchCode: e.target.value })}
                />
                <Input
                  placeholder="Account number"
                  value={bankForm.accountNumber}
                  onChange={(e) => setBankForm({ ...bankForm, accountNumber: e.target.value })}
                />
                <Input
                  placeholder="Account name"
                  value={bankForm.accountName}
                  onChange={(e) => setBankForm({ ...bankForm, accountName: e.target.value })}
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    try {
                      store.proposeBankChange(actor, selected.id, bankForm);
                      toast.message("Bank change pending dual approval");
                    } catch (error) {
                      toast.error(error instanceof Error ? error.message : "Propose failed");
                    }
                  }}
                >
                  Propose bank-detail change
                </Button>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
