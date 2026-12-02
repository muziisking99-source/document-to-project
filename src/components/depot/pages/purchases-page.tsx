import { useState } from "react";
import { toast } from "sonner";

import { useDepotShell } from "@/components/depot/app-shell";
import { CommentThread } from "@/components/depot/comment-thread";
import { StatusPill } from "@/components/depot/status-pill";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAccountingStore } from "@/hooks/use-accounting-store";
import { useOpsStore } from "@/hooks/use-ops-store";
import { useDepotAuth } from "@/lib/depot-auth-context";
import { accountingActorFromSession } from "@/lib/depot-accounting/store";
import { opsActorFromSession } from "@/lib/depot-ops/store";
import type { SiteCode } from "@/lib/depot-demo-data";

export function PurchasesPage() {
  const session = useDepotAuth();
  const { siteScope } = useDepotShell();
  const store = useAccountingStore();
  const ops = useOpsStore();
  const actor = accountingActorFromSession(session);
  const opsActor = opsActorFromSession(session);
  const site: SiteCode = siteScope === "ALL" ? (session.profile.siteCode ?? "EL") : siteScope;
  const [qty, setQty] = useState(40);
  const [cost, setCost] = useState(42);
  const orders = store.purchaseOrders.filter((p) => siteScope === "ALL" || p.site === siteScope);

  return (
    <div className="depot-page-in space-y-4">
      <section className="glass-panel rounded-2xl p-4">
        <h1 className="text-lg font-semibold">Purchases & Suppliers</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Warehouse POs with named approvers. Supplier bank dual-approval lives under Accounting for Finance.
        </p>
      </section>

      <section className="glass-panel rounded-2xl p-4 space-y-3">
        <h2 className="text-sm font-semibold">New PO · {site}</h2>
        <div className="flex flex-wrap gap-3">
          <label>
            <span className="depot-field-label">Qty</span>
            <Input type="number" value={qty} onChange={(e) => setQty(Number(e.target.value))} />
          </label>
          <label>
            <span className="depot-field-label">Unit cost</span>
            <Input type="number" value={cost} onChange={(e) => setCost(Number(e.target.value))} />
          </label>
          <Button
            type="button"
            onClick={() => {
              try {
                const po = store.createPurchaseOrder(actor, {
                  site,
                  supplierId: store.suppliers[0]!.id,
                  lines: [{ description: "Maize meal · 12.5 kg", qtyOrdered: qty, unitCost: cost }],
                });
                toast.success(`Created ${po.number}`);
              } catch (error) {
                toast.error(error instanceof Error ? error.message : "Create failed");
              }
            }}
          >
            Create PO
          </Button>
          <Button
            type="button"
            variant="outline"
            className="self-end"
            onClick={() => {
              try {
                const { po, lines } = ops.suggestReorderDraft(opsActor, site);
                toast.success(`Draft reorder ${po.number} · ${lines.length} lines · still needs approval`);
              } catch (error) {
                toast.error(error instanceof Error ? error.message : "Suggest failed");
              }
            }}
          >
            Suggest reorder draft
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          Reorder suggestions create a pending PO from stock vs demand — they never auto-approve.
        </p>
      </section>

      <section className="glass-table rounded-2xl overflow-hidden">
        <div className="border-b border-border/70 px-4 py-3 text-sm font-semibold">Purchase orders</div>
        <ul className="divide-y divide-border/60">
          {orders.map((po) => (
            <li key={po.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
              <div>
                <p className="font-medium">
                  {po.number} · {po.site}
                  {po.requireTwo ? " · two approvers" : ""}
                </p>
                <p className="text-muted-foreground">
                  Approvers: {po.approver1Id ?? "—"} / {po.approver2Id ?? "—"}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <StatusPill
                  tone={po.status === "approved" ? "success" : po.status === "pending" ? "pending" : "muted"}
                  label={po.status}
                />
                {po.status === "pending" && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      try {
                        store.approvePurchaseOrder(actor, po.id);
                        toast.success("PO approval recorded");
                      } catch (error) {
                        toast.error(error instanceof Error ? error.message : "Approval failed");
                      }
                    }}
                  >
                    Approve
                  </Button>
                )}
              </div>
            </li>
          ))}
          {orders.length === 0 && <li className="px-4 py-6 text-sm text-muted-foreground">No POs yet.</li>}
        </ul>
      </section>

      {orders[0] && <CommentThread recordType="po" recordId={orders[0].id} site={orders[0].site} />}
    </div>
  );
}
