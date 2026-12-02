import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAccountingStore } from "@/hooks/use-accounting-store";
import { useDepotAuth } from "@/lib/depot-auth-context";
import { accountingActorFromSession } from "@/lib/depot-accounting/store";
import type { SiteCode } from "@/lib/depot-demo-data";

export function AccountingBooksPage() {
  const session = useDepotAuth();
  const store = useAccountingStore();
  const actor = accountingActorFromSession(session);
  const creditors = store.creditorAgeing();
  const [memo, setMemo] = useState("");
  const [debitCode, setDebitCode] = useState("5100");
  const [creditCode, setCreditCode] = useState("1000");
  const [amount, setAmount] = useState("0");
  const [site, setSite] = useState<SiteCode | "">("");
  const [statementSupplierId, setStatementSupplierId] = useState(store.suppliers[0]?.id ?? "");

  return (
    <div className="depot-stagger space-y-4">
      <section className="glass-panel rounded-2xl p-4">
        <h1 className="text-lg font-semibold">Accounting · Books</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Manual journals, creditor ageing, and supplier statements. Remittances print from Payments.
        </p>
      </section>

      <section className="glass-panel space-y-3 rounded-2xl p-4">
        <h2 className="text-sm font-semibold">Post journal</h2>
        <div className="grid gap-2 md:grid-cols-2">
          <Input value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="Memo" />
          <select
            className="flex h-10 rounded-md border border-input bg-background px-3 text-sm"
            value={site}
            onChange={(e) => setSite(e.target.value as SiteCode | "")}
          >
            <option value="">Both sites / company</option>
            <option value="EL">East London</option>
            <option value="PE">Port Elizabeth</option>
          </select>
          <Input value={debitCode} onChange={(e) => setDebitCode(e.target.value)} placeholder="Debit account" />
          <Input value={creditCode} onChange={(e) => setCreditCode(e.target.value)} placeholder="Credit account" />
          <Input type="number" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Amount" />
        </div>
        <Button
          type="button"
          onClick={() => {
            try {
              const amt = Number(amount);
              const entry = store.postJournal(actor, {
                site: site || null,
                entryDate: new Date().toISOString().slice(0, 10),
                memo: memo || "Manual journal",
                lines: [
                  { accountCode: debitCode, description: memo, debit: amt, credit: 0 },
                  { accountCode: creditCode, description: memo, debit: 0, credit: amt },
                ],
              });
              toast.success(`Posted ${entry.number}`);
              setMemo("");
              setAmount("0");
            } catch (error) {
              toast.error(error instanceof Error ? error.message : "Journal failed");
            }
          }}
        >
          Post balanced journal
        </Button>
        <ul className="space-y-2 text-sm">
          {store.journals.slice(0, 8).map((j) => (
            <li key={j.id} className="rounded-lg border border-border/70 px-3 py-2">
              <p className="font-medium">
                {j.number} · {j.entryDate}
              </p>
              <p className="text-muted-foreground">{j.memo}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="glass-table overflow-hidden rounded-2xl">
        <div className="border-b border-border/70 px-4 py-3">
          <h2 className="text-sm font-semibold">Creditor ageing</h2>
        </div>
        <div className="overflow-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead>
              <tr className="border-b border-border/70 text-xs uppercase text-muted-foreground">
                <th className="px-4 py-3">Supplier</th>
                <th className="px-4 py-3">Current</th>
                <th className="px-4 py-3">3160</th>
                <th className="px-4 py-3">6190</th>
                <th className="px-4 py-3">90+</th>
                <th className="px-4 py-3">Total</th>
              </tr>
            </thead>
            <tbody>
              {creditors.map((row) => (
                <tr key={row.supplierId} className="border-b border-border/50">
                  <td className="px-4 py-3">{row.supplierName}</td>
                  <td className="px-4 py-3">R{row.current.toFixed(0)}</td>
                  <td className="px-4 py-3">R{row.d30.toFixed(0)}</td>
                  <td className="px-4 py-3">R{row.d60.toFixed(0)}</td>
                  <td className="px-4 py-3">R{row.d90.toFixed(0)}</td>
                  <td className="px-4 py-3 font-semibold">R{row.total.toFixed(0)}</td>
                </tr>
              ))}
              {creditors.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-muted-foreground">
                    No open supplier invoices.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="glass-panel space-y-3 rounded-2xl p-4">
        <h2 className="text-sm font-semibold">Supplier statement</h2>
        <select
          className="flex h-10 w-full max-w-md rounded-md border border-input bg-background px-3 text-sm"
          value={statementSupplierId}
          onChange={(e) => setStatementSupplierId(e.target.value)}
        >
          {store.suppliers.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            try {
              const stmt = store.supplierStatement(statementSupplierId);
              const html = `<!doctype html><html><body style="font-family:Segoe UI,sans-serif;padding:24px">
                <h1>Supplier statement · ${stmt.supplier.name}</h1>
                <p>Open balance: R${stmt.balance.toFixed(2)}</p>
                <ul>${stmt.invoices.map((i) => `<li>${i.number} · ${i.invoiceDate} · R${i.total.toFixed(2)} · ${i.status}</li>`).join("")}</ul>
              </body></html>`;
              const w = window.open("", "_blank");
              if (w) {
                w.document.write(html);
                w.document.close();
                w.print();
              }
            } catch (error) {
              toast.error(error instanceof Error ? error.message : "Statement failed");
            }
          }}
        >
          Print statement
        </Button>
      </section>
    </div>
  );
}
