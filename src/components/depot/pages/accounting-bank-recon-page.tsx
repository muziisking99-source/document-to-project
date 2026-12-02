import { useState } from "react";
import { toast } from "sonner";

import { CommentThread } from "@/components/depot/comment-thread";
import { StatusPill } from "@/components/depot/status-pill";
import { Button } from "@/components/ui/button";
import { useAccountingStore } from "@/hooks/use-accounting-store";
import { useDepotAuth } from "@/lib/depot-auth-context";
import { accountingActorFromSession } from "@/lib/depot-accounting/store";

const SAMPLE_CSV = `Date,Description,Amount,Reference
2026-03-10,EFT PAYMENT,-4830.00,PAY-0001
2026-03-11,BANK CHARGE,-45.00,FEE
2026-03-12,DEPARTMENT RECEIPT,12000.00,DOE-CLAIM`;

export function AccountingBankReconPage() {
  const session = useDepotAuth();
  const store = useAccountingStore();
  const actor = accountingActorFromSession(session);
  const [csv, setCsv] = useState(SAMPLE_CSV);

  return (
    <div className="depot-stagger space-y-4">
      <section className="glass-panel rounded-2xl p-4">
        <h1 className="text-lg font-semibold">Bank Recon · FNB</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Import FNB statement CSV, auto-suggest matches to payment runs, then confirm.
        </p>
      </section>

      <section className="glass-panel rounded-2xl p-4 space-y-3">
        <label className="block">
          <span className="depot-field-label">CSV (Date,Description,Amount,Reference)</span>
          <textarea
            className="mt-1 min-h-32 w-full rounded-md border border-input bg-background p-3 font-mono text-sm"
            value={csv}
            onChange={(e) => setCsv(e.target.value)}
          />
        </label>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            onClick={() => {
              try {
                const rows = store.importFnbCsv(actor, "fnb-statement.csv", csv);
                toast.success(`Imported ${rows.length} lines`);
              } catch (error) {
                toast.error(error instanceof Error ? error.message : "Import failed");
              }
            }}
          >
            Import statement
          </Button>
          <label className="inline-flex cursor-pointer items-center rounded-md border border-border px-3 py-2 text-sm">
            Upload CSV file
            <input
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const text = await file.text();
                setCsv(text);
              }}
            />
          </label>
        </div>
      </section>

      <section className="glass-table rounded-2xl overflow-hidden">
        <div className="border-b border-border/70 px-4 py-3">
          <h2 className="text-sm font-semibold">Statement lines</h2>
        </div>
        <ul className="divide-y divide-border/60">
          {store.bankLines.map((line) => (
            <li key={line.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
              <div>
                <p className="font-medium">
                  {line.txnDate} · {line.description} · R{line.amount.toFixed(2)}
                </p>
                <p className="text-muted-foreground">
                  {line.reference || ""}
                  {line.suggestedPaymentRunId ? ` · suggested ${line.suggestedPaymentRunId}` : ""}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <StatusPill
                  tone={
                    line.status === "confirmed"
                      ? "success"
                      : line.status === "suggested"
                        ? "pending"
                        : "muted"
                  }
                  label={line.status}
                />
                {line.status === "suggested" && (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      try {
                        store.confirmBankMatch(actor, line.id);
                        toast.success("Match confirmed");
                      } catch (error) {
                        toast.error(error instanceof Error ? error.message : "Confirm failed");
                      }
                    }}
                  >
                    Confirm match
                  </Button>
                )}
              </div>
            </li>
          ))}
          {store.bankLines.length === 0 && (
            <li className="px-4 py-6 text-sm text-muted-foreground">No statement lines imported.</li>
          )}
        </ul>
      </section>

      {store.bankLines[0] && (
        <CommentThread recordType="bank_line" recordId={store.bankLines[0].id} site={null} />
      )}
    </div>
  );
}
