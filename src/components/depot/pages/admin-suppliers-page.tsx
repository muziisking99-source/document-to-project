import { useState } from "react";
import { toast } from "sonner";

import { AdminTabs } from "@/components/depot/admin-tabs";
import { StatusPill } from "@/components/depot/status-pill";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAccountingStore } from "@/hooks/use-accounting-store";
import { useDepotAuth } from "@/lib/depot-auth-context";
import { accountingActorFromSession } from "@/lib/depot-accounting/store";

export function AdminSuppliersPage() {
  const session = useDepotAuth();
  const store = useAccountingStore();
  const actor = accountingActorFromSession(session);
  const isOwner = session.role === "owner";
  const [selectedId, setSelectedId] = useState(store.suppliers[0]?.id ?? "");
  const selected = store.suppliers.find((s) => s.id === selectedId) ?? null;
  const [bank, setBank] = useState({ bankName: "", branchCode: "", accountNumber: "", accountName: "" });

  if (!isOwner && session.role !== "site_admin") {
    return (
      <div className="depot-stagger">
        <p className="text-sm text-muted-foreground">No access.</p>
      </div>
    );
  }

  return (
    <div className="depot-stagger space-y-4">
      <section className="glass-panel space-y-3 rounded-2xl p-4">
        <h1 className="text-lg font-semibold">Admin · Suppliers</h1>
        <AdminTabs />
        <p className="text-sm text-muted-foreground">
          Owner may propose/approve bank changes here. Finance approves only in Accounting. Site Admins view only.
        </p>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="glass-table overflow-hidden rounded-2xl">
          <ul className="divide-y divide-border/60">
            {store.suppliers.map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  className={`flex w-full items-center justify-between px-4 py-3 text-left text-sm ${
                    selectedId === s.id ? "bg-accent/50" : ""
                  }`}
                  onClick={() => setSelectedId(s.id)}
                >
                  <span>
                    <span className="block font-medium">{s.name}</span>
                    <span className="text-muted-foreground">VAT {s.vatNumber || ""}</span>
                  </span>
                  <StatusPill tone={s.status === "active" ? "success" : "muted"} label={s.status} />
                </button>
              </li>
            ))}
          </ul>
        </section>

        <section className="glass-panel space-y-3 rounded-2xl p-4">
          {selected && (
            <>
              <h2 className="text-sm font-semibold">{selected.name}</h2>
              <p className="text-sm text-muted-foreground">
                {selected.bankName} · {selected.branchCode} · {selected.accountNumber}
              </p>
              <p className="text-sm">{selected.accountName}</p>
              {selected.pendingBank && (
                <div className="rounded-lg border border-border p-3 text-sm">
                  <p className="font-medium">Pending bank change</p>
                  <p>
                    {selected.pendingBank.newAccountName} · {selected.pendingBank.newAccountNumber}
                  </p>
                  <p className="text-muted-foreground">
                    Owner: {selected.pendingBank.ownerApprovedBy ?? ""} · Finance:{" "}
                    {selected.pendingBank.financeApprovedBy ?? ""}
                  </p>
                  {isOwner && selected.pendingBank.status === "pending" && (
                    <Button
                      type="button"
                      size="sm"
                      className="mt-2"
                      onClick={() => {
                        try {
                          store.approveBankChange(actor, selected.id);
                          toast.success("Owner approval recorded");
                        } catch (error) {
                          toast.error(error instanceof Error ? error.message : "Failed");
                        }
                      }}
                    >
                      Approve as Owner
                    </Button>
                  )}
                </div>
              )}
              {isOwner && (
                <div className="space-y-2 border-t border-border pt-3">
                  <p className="text-sm font-semibold">Propose bank change</p>
                  <Input placeholder="Bank" value={bank.bankName} onChange={(e) => setBank({ ...bank, bankName: e.target.value })} />
                  <Input placeholder="Branch" value={bank.branchCode} onChange={(e) => setBank({ ...bank, branchCode: e.target.value })} />
                  <Input placeholder="Account number" value={bank.accountNumber} onChange={(e) => setBank({ ...bank, accountNumber: e.target.value })} />
                  <Input placeholder="Account name" value={bank.accountName} onChange={(e) => setBank({ ...bank, accountName: e.target.value })} />
                  <Button
                    type="button"
                    onClick={() => {
                      try {
                        store.proposeBankChange(actor, selected.id, bank);
                        toast.success("Pending change saved  old details stay in force");
                        setBank({ bankName: "", branchCode: "", accountNumber: "", accountName: "" });
                      } catch (error) {
                        toast.error(error instanceof Error ? error.message : "Failed");
                      }
                    }}
                  >
                    Propose change
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      store.setSupplierStatus(actor, selected.id, selected.status === "active" ? "disabled" : "active");
                      toast.success(selected.status === "active" ? "Supplier disabled" : "Supplier re-enabled");
                    }}
                  >
                    {selected.status === "active" ? "Disable" : "Re-enable"}
                  </Button>
                </div>
              )}
              {!isOwner && (
                <p className="text-sm text-muted-foreground">View only for Site Admin. Bank changes need Owner + Finance.</p>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
