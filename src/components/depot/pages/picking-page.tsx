import { useMemo, useState } from "react";
import { toast } from "sonner";

import { useDepotShell } from "@/components/depot/app-shell";
import { ClaimControls } from "@/components/depot/claim-controls";
import { CommentThread } from "@/components/depot/comment-thread";
import { ScanField } from "@/components/depot/scan-field";
import { StatusPill } from "@/components/depot/status-pill";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useWarehouseStore } from "@/hooks/use-warehouse-store";
import { useDepotAuth } from "@/lib/depot-auth-context";
import { canChangeOrderQty } from "@/lib/depot-warehouse/rules";
import { actorFromSession } from "@/lib/depot-warehouse/store";
import type { SiteCode } from "@/lib/depot-demo-data";

export function PickingPage() {
  const session = useDepotAuth();
  const { siteScope, role } = useDepotShell();
  const store = useWarehouseStore();
  const actor = actorFromSession(session);
  const site: SiteCode = siteScope === "ALL" ? (session.profile.siteCode ?? "EL") : siteScope;

  const [activeId, setActiveId] = useState<string | null>(null);
  const [shortReason, setShortReason] = useState("");
  const [qtyReason, setQtyReason] = useState("");
  const [periodStart, setPeriodStart] = useState("2026-03-02");
  const [periodEnd, setPeriodEnd] = useState("2026-03-06");

  const orders = store.orders.filter((o) => siteScope === "ALL" || o.site === siteScope);
  const active = orders.find((o) => o.id === activeId) ?? orders[0] ?? null;
  const claim = active
    ? store.claims.find(
        (c) =>
          c.claimableType === "picking" &&
          c.claimableId === active.id &&
          (c.status === "active" || c.status === "idle"),
      )
    : null;
  const canEditQty = canChangeOrderQty(role);

  const progress = useMemo(() => {
    if (!active) return { picked: 0, ordered: 0 };
    return {
      picked: active.lines.reduce((s, l) => s + l.qtyPicked, 0),
      ordered: active.lines.reduce((s, l) => s + l.qtyOrdered, 0),
    };
  }, [active]);

  function generate() {
    try {
      const created = store.generateSchoolOrders(actor, site, periodStart, periodEnd);
      toast.success(`Generated ${created.length} school orders`);
      if (created[0]) setActiveId(created[0].id);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Generate failed");
    }
  }

  function onScan(code: string) {
    if (!active) return;
    try {
      if (!claim || claim.claimedBy !== actor.id) store.claim(actor, "picking", active.id, active.site);
      const result = store.scanPick(actor, active.id, code);
      if (result.ignored) {
        toast.message("Duplicate scan ignored");
        return;
      }
      if ("wrongItem" in result && result.wrongItem) {
        toast.error(result.message);
        return;
      }
      toast.success("Pick counted");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Scan failed");
    }
  }

  async function printDeliveryNote() {
    if (!active?.deliveryNoteHtml) {
      toast.error("Dispatch first to create the delivery note");
      return;
    }
    try {
      const { jsPDF } = await import("jspdf");
      const doc = new jsPDF();
      doc.setFontSize(16);
      doc.text("Depot delivery note", 14, 20);
      doc.setFontSize(11);
      doc.text(`${active.number} · ${active.schoolName} · ${active.site}`, 14, 30);
      doc.text(`Learners ${active.learnerCount} · Feeding days ${active.feedingDays}`, 14, 38);
      let y = 50;
      doc.text("Product", 14, y);
      doc.text("Qty", 150, y);
      y += 8;
      for (const line of active.lines.filter((l) => l.qtyPicked > 0)) {
        const product = store.products.find((p) => p.id === line.productId);
        doc.text(product?.name.slice(0, 50) ?? line.productId, 14, y);
        doc.text(String(line.qtyPicked), 150, y);
        y += 8;
        if (y > 270) {
          doc.addPage();
          y = 20;
        }
      }
      doc.text("School signature: ____________________", 14, y + 16);
      doc.text("Driver signature: ____________________", 14, y + 28);
      doc.save(`${active.number}.pdf`);
      window.open(URL.createObjectURL(doc.output("blob")), "_blank");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "PDF failed");
    }
  }

  async function uploadPod(file: File | null) {
    if (!active || !file) return;
    try {
      const { uploadPickedFile } = await import("@/lib/depot-live/storage");
      const path = await uploadPickedFile(active.site, "pods", file);
      store.uploadPod(actor, active.id, path);
      toast.success("POD uploaded");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "POD upload failed");
    }
  }

  return (
    <div className="depot-stagger space-y-4 pb-24">
      <section className="glass-panel rounded-2xl p-4">
        <div className="flex flex-wrap items-end gap-3">
          <label>
            <span className="depot-field-label">Period start</span>
            <Input type="date" value={periodStart} onChange={(e) => setPeriodStart(e.target.value)} />
          </label>
          <label>
            <span className="depot-field-label">Period end</span>
            <Input type="date" value={periodEnd} onChange={(e) => setPeriodEnd(e.target.value)} />
          </label>
          <Button type="button" onClick={generate}>
            Auto-generate school orders · {site}
          </Button>
        </div>
        <p className="mt-3 text-sm text-muted-foreground">
          Qty = learners × ration × feeding days (holidays excluded), rounded up to pack size. Stock falls only on dispatch.
        </p>
      </section>

      <div className="grid gap-4 lg:grid-cols-[1fr_1.3fr]">
        <section className="glass-table rounded-2xl p-4">
          <h2 className="text-sm font-semibold">Orders</h2>
          <ul className="mt-3 max-h-[420px] space-y-2 overflow-auto">
            {orders.map((order) => (
              <li key={order.id}>
                <button
                  type="button"
                  className={`w-full rounded-lg border px-3 py-2 text-left text-sm ${active?.id === order.id ? "border-primary bg-primary/10" : "border-border"}`}
                  onClick={() => setActiveId(order.id)}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium">{order.number}</span>
                    <StatusPill
                      tone={
                        order.status === "dispatched"
                          ? "success"
                          : order.status === "short_pending"
                            ? "warning"
                            : order.status === "picking"
                              ? "pending"
                              : "muted"
                      }
                      label={order.status.replace("_", " ")}
                    />
                  </div>
                  <p className="text-muted-foreground">{order.schoolName}</p>
                </button>
              </li>
            ))}
            {orders.length === 0 && <p className="text-sm text-muted-foreground">No orders yet for this site.</p>}
          </ul>
        </section>

        <section key={active?.id ?? "no-order"} className="glass-panel depot-panel-in rounded-2xl p-4">
          {!active ? (
            <p className="text-sm text-muted-foreground">Select or generate an order to pick.</p>
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold">{active.number}</h2>
                  <p className="text-sm text-muted-foreground">
                    {active.schoolName} · {active.learnerCount} learners · {active.feedingDays} feeding days
                  </p>
                </div>
              </div>

              <div className="mt-4">
                <ClaimControls
                  session={session}
                  claim={claim}
                  claimableType="picking"
                  claimableId={active.id}
                  site={active.site}
                />
              </div>

              <div className="mt-4">
                <ScanField onScan={onScan} disabled={active.status === "dispatched"} />
                <div className="mt-3 h-2 overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full bg-primary transition-all duration-200"
                    style={{ width: `${progress.ordered ? Math.min(100, (progress.picked / progress.ordered) * 100) : 0}%` }}
                  />
                </div>
                <p className="mt-2 text-sm text-muted-foreground">
                  {progress.picked} / {progress.ordered} units picked
                </p>
              </div>

              {canEditQty && active.status !== "dispatched" && (
                <div className="mt-4 rounded-xl border border-border/70 p-3">
                  <label className="block">
                    <span className="depot-field-label">Qty change reason (shown to approver / audit)</span>
                    <Input
                      value={qtyReason}
                      onChange={(e) => setQtyReason(e.target.value)}
                      placeholder="Required when changing calculated quantities"
                    />
                  </label>
                </div>
              )}

              <div className="mt-4 space-y-2">
                {active.lines.map((line) => {
                  const product = store.products.find((p) => p.id === line.productId);
                  const batch = store.batches.find((b) => b.id === line.suggestedBatchId);
                  return (
                    <div key={line.id} className="rounded-lg border border-border/70 bg-background/45 px-3 py-2 text-sm">
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-medium">{product?.name}</p>
                        <p>
                          {line.qtyPicked}/{line.qtyOrdered}
                        </p>
                      </div>
                      <p className="text-muted-foreground">
                        FIFO batch {batch?.batchCode ?? ""} · exp {batch?.expiryDate ?? ""}
                      </p>
                      {line.qtyChangeReason && (
                        <p className="mt-1 text-depot-warning">Changed: {line.qtyChangeReason}</p>
                      )}
                      {canEditQty && active.status !== "dispatched" && (
                        <div className="mt-2 flex items-center gap-2">
                          <Input
                            type="number"
                            className="w-24"
                            defaultValue={line.qtyOrdered}
                            onBlur={(e) => {
                              const next = Number(e.target.value);
                              if (next === line.qtyOrdered) return;
                              try {
                                store.changeOrderQty(actor, active.id, line.id, next, qtyReason);
                                toast.success("Quantity updated");
                              } catch (error) {
                                toast.error(error instanceof Error ? error.message : "Qty change failed");
                                e.target.value = String(line.qtyOrdered);
                              }
                            }}
                          />
                          <span className="text-xs text-muted-foreground">ordered qty</span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {active.status === "short_pending" && active.shortReason && (
                <div className="mt-4 rounded-xl border border-depot-warning/30 bg-depot-warning-soft p-3 text-sm text-depot-warning">
                  Short-pick reason for approver: {active.shortReason}
                </div>
              )}

              {active.status !== "dispatched" && (
                <div className="mt-4 space-y-2 rounded-xl border border-border/70 p-3">
                  <label className="block">
                    <span className="depot-field-label">Short-pick reason</span>
                    <Input value={shortReason} onChange={(e) => setShortReason(e.target.value)} placeholder="Required for short dispatch" />
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        try {
                          store.requestShortPick(actor, active.id, shortReason);
                          toast.message("Waiting for supervisor approval");
                        } catch (error) {
                          toast.error(error instanceof Error ? error.message : "Request failed");
                        }
                      }}
                    >
                      Request short pick
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        try {
                          store.approveShortPick(actor, active.id);
                          toast.success("Short approved · back-order created · dispatched");
                        } catch (error) {
                          toast.error(error instanceof Error ? error.message : "Approval failed");
                        }
                      }}
                    >
                      Supervisor approve short
                    </Button>
                    <Button
                      type="button"
                      onClick={() => {
                        try {
                          store.completeDispatch(actor, active.id);
                          toast.success("Dispatched  stock reduced");
                        } catch (error) {
                          toast.error(error instanceof Error ? error.message : "Dispatch failed");
                        }
                      }}
                    >
                      Complete dispatch
                    </Button>
                  </div>
                </div>
              )}

              {active.status === "dispatched" && (
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button type="button" onClick={printDeliveryNote}>
                    Open / print delivery note PDF
                  </Button>
                  <label className="inline-flex cursor-pointer items-center rounded-md border border-border px-3 py-2 text-sm">
                    Upload POD photo
                    <input
                      type="file"
                      accept="image/*,application/pdf"
                      className="hidden"
                      onChange={(e) => uploadPod(e.target.files?.[0] ?? null)}
                    />
                  </label>
                  {active.podPath && <StatusPill tone="success" label={`POD ${active.podPath}`} />}
                </div>
              )}

              <div className="mt-4">
                <h3 className="text-xs font-bold uppercase text-muted-foreground">Audit</h3>
                <ul className="mt-2 space-y-1 text-sm">
                  {active.audit.map((a, i) => (
                    <li key={`${a.at}-${i}`} className="text-muted-foreground">
                      {new Date(a.at).toLocaleString()} · {a.who} · {a.action}
                    </li>
                  ))}
                </ul>
              </div>
            </>
          )}
        </section>
      </div>

      {active && <CommentThread recordType="order" recordId={active.id} site={active.site} />}

      <section className="glass-table rounded-2xl p-4">
        <h2 className="text-sm font-semibold">Back-orders</h2>
        {store.backOrders.filter((b) => siteScope === "ALL" || b.site === siteScope).length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">No back-orders.</p>
        ) : (
          <ul className="mt-2 space-y-2 text-sm">
            {store.backOrders
              .filter((b) => siteScope === "ALL" || b.site === siteScope)
              .map((b) => (
                <li key={b.id} className="rounded-lg border border-border/70 px-3 py-2">
                  {b.id} · from {b.sourceOrderId} · {b.lines.length} lines
                </li>
              ))}
          </ul>
        )}
      </section>
    </div>
  );
}
