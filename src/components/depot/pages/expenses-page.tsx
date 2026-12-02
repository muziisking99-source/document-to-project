import { useRef, useState } from "react";
import { toast } from "sonner";

import { useDepotShell } from "@/components/depot/app-shell";
import { StatusPill } from "@/components/depot/status-pill";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAccountingStore } from "@/hooks/use-accounting-store";
import { useDepotAuth } from "@/lib/depot-auth-context";
import { accountingActorFromSession } from "@/lib/depot-accounting/store";
import type { SiteCode } from "@/lib/depot-demo-data";
import { uploadPickedFile } from "@/lib/depot-live/storage";

const CATEGORIES = ["Fuel", "Rent", "Wages", "Logistics", "Utilities", "Maintenance", "Other"];

export function ExpensesPage() {
  const session = useDepotAuth();
  const { siteScope } = useDepotShell();
  const store = useAccountingStore();
  const actor = accountingActorFromSession(session);
  const site: SiteCode = siteScope === "ALL" ? (session.profile.siteCode ?? "EL") : siteScope;
  const fileRef = useRef<HTMLInputElement>(null);

  const [category, setCategory] = useState("Fuel");
  const [description, setDescription] = useState("");
  const [supplierName, setSupplierName] = useState("");
  const [amount, setAmount] = useState("0");
  const [expenseDate, setExpenseDate] = useState(new Date().toISOString().slice(0, 10));
  const [attachmentPath, setAttachmentPath] = useState<string | null>(null);

  const rows = store.expenses.filter((e) => siteScope === "ALL" || e.site === siteScope);

  async function onPickFile(file: File | null) {
    if (!file) return;
    try {
      const path = await uploadPickedFile(site, "expenses", file);
      setAttachmentPath(path);
      toast.success("Document attached");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Upload failed");
    }
  }

  return (
    <div className="depot-stagger space-y-4">
      <section className="glass-panel rounded-2xl p-4">
        <h1 className="text-lg font-semibold">Expenses</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Capture warehouse expenses with VAT and supporting documents. Period locks apply.
        </p>
      </section>

      <section className="glass-panel grid gap-3 rounded-2xl p-4 md:grid-cols-2">
        <label className="space-y-1 text-sm">
          <span className="depot-field-label">Date</span>
          <Input type="date" value={expenseDate} onChange={(e) => setExpenseDate(e.target.value)} />
        </label>
        <label className="space-y-1 text-sm">
          <span className="depot-field-label">Category</span>
          <select
            className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1 text-sm md:col-span-2">
          <span className="depot-field-label">Description</span>
          <Input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What was this for?" />
        </label>
        <label className="space-y-1 text-sm">
          <span className="depot-field-label">Supplier / payee</span>
          <Input value={supplierName} onChange={(e) => setSupplierName(e.target.value)} />
        </label>
        <label className="space-y-1 text-sm">
          <span className="depot-field-label">Amount incl. VAT (R)</span>
          <Input type="number" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </label>
        <div className="flex flex-wrap items-end gap-2 md:col-span-2">
          <input
            ref={fileRef}
            type="file"
            className="hidden"
            accept="image/*,.pdf"
            onChange={(e) => onPickFile(e.target.files?.[0] ?? null)}
          />
          <Button type="button" variant="outline" onClick={() => fileRef.current?.click()}>
            Attach document
          </Button>
          {attachmentPath && <span className="text-xs text-muted-foreground">{attachmentPath}</span>}
          <Button
            type="button"
            onClick={() => {
              try {
                const exp = store.createExpense(actor, {
                  site,
                  expenseDate,
                  category,
                  description: description || category,
                  supplierName,
                  amountInclVat: Number(amount),
                  attachmentPath: attachmentPath ?? undefined,
                });
                toast.success(`Captured ${exp.number}`);
                setDescription("");
                setAmount("0");
                setAttachmentPath(null);
              } catch (error) {
                toast.error(error instanceof Error ? error.message : "Could not save expense");
              }
            }}
          >
            Save expense · {site}
          </Button>
        </div>
      </section>

      <section className="glass-table overflow-hidden rounded-2xl">
        <div className="border-b border-border/70 px-4 py-3">
          <h2 className="text-sm font-semibold">Expense register</h2>
        </div>
        <div className="overflow-auto">
          <table className="w-full min-w-[720px] text-left text-[15px]">
            <thead>
              <tr className="border-b border-border/70 text-xs uppercase text-muted-foreground">
                <th className="px-4 py-3">Number</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Total</th>
                <th className="px-4 py-3">VAT</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-b border-border/50">
                  <td className="px-4 py-3 font-medium">{row.number}</td>
                  <td className="px-4 py-3">{row.expenseDate}</td>
                  <td className="px-4 py-3">
                    {row.category}
                    <p className="text-xs text-muted-foreground">{row.description}</p>
                  </td>
                  <td className="px-4 py-3">R{row.total.toFixed(2)}</td>
                  <td className="px-4 py-3">R{row.vatAmount.toFixed(2)}</td>
                  <td className="px-4 py-3">
                    <StatusPill
                      tone={row.status === "paid" ? "success" : row.status === "approved" ? "pending" : "muted"}
                      label={row.status}
                    />
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1">
                      {row.status === "pending" && (
                        <Button
                          size="sm"
                          variant="outline"
                          type="button"
                          onClick={() => {
                            try {
                              store.approveExpense(actor, row.id);
                              toast.success("Approved");
                            } catch (error) {
                              toast.error(error instanceof Error ? error.message : "Failed");
                            }
                          }}
                        >
                          Approve
                        </Button>
                      )}
                      {row.status === "approved" && (
                        <Button
                          size="sm"
                          type="button"
                          onClick={() => {
                            try {
                              store.markExpensePaid(actor, row.id);
                              toast.success("Marked paid");
                            } catch (error) {
                              toast.error(error instanceof Error ? error.message : "Failed");
                            }
                          }}
                        >
                          Mark paid
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-6 text-sm text-muted-foreground">
                    No expenses yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
