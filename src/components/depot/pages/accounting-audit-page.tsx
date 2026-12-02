import { useAccountingStore } from "@/hooks/use-accounting-store";

export function AccountingAuditPage() {
  const store = useAccountingStore();
  return (
    <div className="depot-page-in space-y-4">
      <section className="glass-panel rounded-2xl p-4">
        <h1 className="text-lg font-semibold">Accounting · Audit</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Read-only accounting trail for both sites (suppliers, bank changes, invoices, payments, recon, VAT, locks).
        </p>
      </section>
      <section className="glass-table rounded-2xl overflow-hidden">
        <ul className="divide-y divide-border/60">
          {store.audit.map((row) => (
            <li key={row.id} className="px-4 py-3 text-sm">
              <p className="font-medium">
                {row.action} · {row.record}
              </p>
              <p className="text-muted-foreground">
                {new Date(row.at).toLocaleString()} · {row.who}
              </p>
            </li>
          ))}
          {store.audit.length === 0 && (
            <li className="px-4 py-6 text-sm text-muted-foreground">No accounting entries yet.</li>
          )}
        </ul>
      </section>
    </div>
  );
}
