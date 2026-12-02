import { useState } from "react";
import { toast } from "sonner";

import { StatusPill } from "@/components/depot/status-pill";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAccountingStore } from "@/hooks/use-accounting-store";
import { useDepotAuth } from "@/lib/depot-auth-context";
import { useDepotShell } from "@/components/depot/app-shell";
import { accountingActorFromSession } from "@/lib/depot-accounting/store";
import type { SiteCode } from "@/lib/depot-demo-data";

export function AccountingInvoicesPage() {
  const session = useDepotAuth();
  const { siteScope } = useDepotShell();
  const store = useAccountingStore();
  const actor = accountingActorFromSession(session);
  const site: SiteCode = siteScope === "ALL" ? "EL" : siteScope;
  const [number, setNumber] = useState(`INV-${Date.now().toString().slice(-5)}`);
  const [qty, setQty] = useState(40);
  const [unitCost, setUnitCost] = useState(42);
  const [poId, setPoId] = useState(store.purchaseOrders[0]?.id ?? "");
  const [grnId, setGrnId] = useState(store.grns[0]?.id ?? "");
  const [attachment, setAttachment] = useState<string | null>(null);

  const invoices = store.invoices.filter((i) => siteScope === "ALL" || i.site === siteScope);

  return (
    <div className="depot-stagger space-y-4">
      <section className="glass-panel rounded-2xl p-4">
        <h1 className="text-lg font-semibold">Accounting · Invoices</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Three-way match: PO / GRN / invoice. Payable only when matched or exception approved.
        </p>
      </section>

      <section className="glass-panel rounded-2xl p-4 space-y-3">
        <h2 className="text-sm font-semibold">Capture supplier invoice</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <label>
            <span className="depot-field-label">Invoice number</span>
            <Input value={number} onChange={(e) => setNumber(e.target.value)} />
          </label>
          <label>
            <span className="depot-field-label">Qty</span>
            <Input type="number" value={qty} onChange={(e) => setQty(Number(e.target.value))} />
          </label>
          <label>
            <span className="depot-field-label">Unit cost</span>
            <Input type="number" value={unitCost} onChange={(e) => setUnitCost(Number(e.target.value))} />
          </label>
          <label>
            <span className="depot-field-label">PO</span>
            <select
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              value={poId}
              onChange={(e) => setPoId(e.target.value)}
            >
              <option value="">Select PO</option>
              {store.purchaseOrders.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.number} · {p.status}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className="depot-field-label">GRN</span>
            <select
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              value={grnId}
              onChange={(e) => setGrnId(e.target.value)}
            >
              {store.grns.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.number}
                </option>
              ))}
            </select>
          </label>
          <label className="inline-flex cursor-pointer items-center rounded-md border border-border px-3 text-sm">
            Attach invoice PDF
            <input
              type="file"
              accept="application/pdf,image/*"
              className="hidden"
              onChange={(e) => setAttachment(e.target.files?.[0] ? `inv/${e.target.files[0].name}` : null)}
            />
          </label>
        </div>
        {attachment && <p className="text-sm text-muted-foreground">Attached: {attachment}</p>}
        <Button
          type="button"
          onClick={() => {
            try {
              if (!poId) throw new Error("Create/select a PO first (Purchases or generate below).");
              const inv = store.createInvoice(actor, {
                site,
                supplierId: store.suppliers[0]!.id,
                poId,
                grnId,
                number,
                invoiceDate: new Date().toISOString().slice(0, 10),
                lines: [{ description: "Maize meal · 12.5 kg", qty, unitCost }],
                attachmentPath: attachment ?? undefined,
              });
              toast.success(`Captured ${inv.number} · ${inv.matchStatus}`);
            } catch (error) {
              toast.error(error instanceof Error ? error.message : "Capture failed");
            }
          }}
        >
          Capture invoice
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            try {
              const po = store.createPurchaseOrder(actor, {
                site,
                supplierId: store.suppliers[0]!.id,
                lines: [{ description: "Maize meal · 12.5 kg", qtyOrdered: 40, unitCost: 42 }],
              });
              store.approvePurchaseOrder(actor, po.id);
              if (po.requireTwo) {
                toast.message("PO needs a second named approver");
              }
              setPoId(po.id);
              toast.success(`PO ${po.number} ready`);
            } catch (error) {
              toast.error(error instanceof Error ? error.message : "PO failed");
            }
          }}
        >
          Quick-create & approve PO (demo)
        </Button>
      </section>

      <section className="glass-table rounded-2xl overflow-hidden">
        <div className="border-b border-border/70 px-4 py-3">
          <h2 className="text-sm font-semibold">Invoices</h2>
        </div>
        <ul className="divide-y divide-border/60">
          {invoices.map((inv) => (
            <li key={inv.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
              <div>
                <p className="font-medium">
                  {inv.number} · R{inv.total.toFixed(2)}
                </p>
                <p className="text-muted-foreground">
                  {inv.site} · VAT R{inv.vatAmount.toFixed(2)}
                  {inv.exceptionReason ? ` · ${inv.exceptionReason}` : ""}
                  {inv.attachmentPath ? ` · ${inv.attachmentPath}` : ""}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <StatusPill
                  tone={
                    inv.matchStatus === "matched" || inv.matchStatus === "exception_approved"
                      ? "success"
                      : inv.matchStatus === "exception"
                        ? "warning"
                        : "muted"
                  }
                  label={inv.matchStatus.replace("_", " ")}
                />
                {inv.matchStatus === "exception" && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      try {
                        store.approveInvoiceException(actor, inv.id);
                        toast.success("Exception approved  invoice payable");
                      } catch (error) {
                        toast.error(error instanceof Error ? error.message : "Approval failed");
                      }
                    }}
                  >
                    Approve exception
                  </Button>
                )}
              </div>
            </li>
          ))}
          {invoices.length === 0 && <li className="px-4 py-6 text-sm text-muted-foreground">No invoices yet.</li>}
        </ul>
      </section>
    </div>
  );
}
