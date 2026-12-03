import { useEffect, useMemo, useState } from "react";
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

type Step = "select" | "pick" | "review" | "done";

const STEPS: { id: Step; label: string }[] = [
  { id: "select", label: "1. Select school" },
  { id: "pick", label: "2. Pick products" },
  { id: "review", label: "3. Review & dispatch" },
  { id: "done", label: "4. Delivery note" },
];

export function PickingPage() {
  const session = useDepotAuth();
  const { siteScope, role } = useDepotShell();
  const store = useWarehouseStore();
  const actor = actorFromSession(session);
  const site: SiteCode = siteScope === "ALL" ? (session.profile.siteCode ?? "EL") : siteScope;

  const [activeId, setActiveId] = useState<string | null>(null);
  const [step, setStep] = useState<Step>("select");
  const [shortReason, setShortReason] = useState("");
  const [qtyReason, setQtyReason] = useState("");
  const [focusLineId, setFocusLineId] = useState<string | null>(null);
  const [packCount, setPackCount] = useState("1");
  const [showGenerate, setShowGenerate] = useState(false);
  const [periodStart, setPeriodStart] = useState(() => {
    const d = new Date();
    const day = d.getDay();
    const monday = new Date(d);
    monday.setDate(d.getDate() - ((day + 6) % 7));
    return monday.toISOString().slice(0, 10);
  });
  const [periodEnd, setPeriodEnd] = useState(() => {
    const d = new Date();
    const day = d.getDay();
    const friday = new Date(d);
    friday.setDate(d.getDate() - ((day + 6) % 7) + 4);
    return friday.toISOString().slice(0, 10);
  });

  const openOrders = store.orders.filter(
    (o) =>
      (siteScope === "ALL" || o.site === siteScope) &&
      o.status !== "dispatched" &&
      o.status !== "draft",
  );
  const recentDispatched = store.orders
    .filter((o) => (siteScope === "ALL" || o.site === siteScope) && o.status === "dispatched")
    .slice(0, 6);

  const active = store.orders.find((o) => o.id === activeId) ?? null;
  const claim = active
    ? store.claims.find(
        (c) =>
          c.claimableType === "picking" &&
          c.claimableId === active.id &&
          (c.status === "active" || c.status === "idle"),
      )
    : null;

  const heldByMe =
    Boolean(claim) && claim!.claimedBy === actor.id && claim!.sessionId === actor.sessionId;
  const heldByOther =
    Boolean(claim) && claim!.claimedBy !== actor.id && (claim!.status === "active" || claim!.status === "idle");
  const showClaimPanel = heldByOther || (Boolean(claim) && claim!.status === "idle" && !heldByMe);

  const canEditQty = canChangeOrderQty(role);
  const canApproveShort = role === "owner" || role === "site_admin" || role === "supervisor";

  const progress = useMemo(() => {
    if (!active) return { picked: 0, ordered: 0, completeLines: 0, totalLines: 0, shortfall: false };
    const picked = active.lines.reduce((s, l) => s + l.qtyPicked, 0);
    const ordered = active.lines.reduce((s, l) => s + l.qtyOrdered, 0);
    const completeLines = active.lines.filter((l) => l.qtyPicked >= l.qtyOrdered).length;
    const shortfall = active.lines.some((l) => l.qtyPicked < l.qtyOrdered);
    return { picked, ordered, completeLines, totalLines: active.lines.length, shortfall };
  }, [active]);

  const focusLine = active?.lines.find((l) => l.id === focusLineId) ?? null;
  const demoBarcode = useMemo(() => {
    const first = active?.lines[0];
    if (!first) return "BC-TND-MEAL-125";
    const product = store.products.find((p) => p.id === first.productId);
    return product ? `BC-${product.sku}` : "BC-TND-MEAL-125";
  }, [active, store.products]);

  useEffect(() => {
    if (!active) {
      setStep("select");
      return;
    }
    if (active.status === "dispatched") {
      setStep("done");
      return;
    }
    if (active.status === "short_pending") {
      setStep("review");
      return;
    }
    if (step === "select") setStep("pick");
  }, [active?.id, active?.status]);

  function ensureClaimed(orderId: string, orderSite: SiteCode) {
    const existing = store.claims.find(
      (c) =>
        c.claimableType === "picking" &&
        c.claimableId === orderId &&
        (c.status === "active" || c.status === "idle"),
    );
    if (existing && existing.claimedBy === actor.id && existing.sessionId === actor.sessionId) return;
    if (existing && existing.claimedBy !== actor.id) {
      throw new Error(`In progress by ${existing.claimedByName}`);
    }
    store.claim(actor, "picking", orderId, orderSite);
  }

  function selectOrder(id: string) {
    const row = store.orders.find((o) => o.id === id);
    if (!row) return;
    setActiveId(id);
    setFocusLineId(null);
    setShortReason(row.shortReason ?? "");
    try {
      if (row.status !== "dispatched") {
        ensureClaimed(row.id, row.site);
        toast.success(`Working ${row.number}`);
      }
      setStep(row.status === "dispatched" ? "done" : row.status === "short_pending" ? "review" : "pick");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not open order");
      setStep("pick");
    }
  }

  function generate() {
    try {
      const created = store.generateSchoolOrders(actor, site, periodStart, periodEnd);
      toast.success(`Generated ${created.length} school orders`);
      if (created[0]) selectOrder(created[0].id);
      setShowGenerate(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Generate failed");
    }
  }

  function onScan(code: string) {
    if (!active) return;
    try {
      ensureClaimed(active.id, active.site);
      const result = store.scanPick(actor, active.id, code);
      if (result.ignored) {
        toast.message("Duplicate scan ignored");
        return { ignored: true as const };
      }
      if ("wrongItem" in result && result.wrongItem) {
        toast.error(result.message);
        return { wrongItem: true as const, message: result.message };
      }
      if ("line" in result && result.line) {
        setFocusLineId(result.line.id);
        const remaining = result.line.qtyOrdered - result.line.qtyPicked;
        setPackCount(String(Math.max(1, remaining)));
        toast.success("Product matched · add pack count if needed");
      }
      return result;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Scan failed");
      throw error;
    }
  }

  function addPacks() {
    if (!active || !focusLine) {
      toast.error("Scan or select a product line first");
      return;
    }
    try {
      ensureClaimed(active.id, active.site);
      const { added, line } = store.addPickQty(actor, active.id, focusLine.id, Number(packCount));
      toast.success(`Added ${added} pack${added === 1 ? "" : "s"}`);
      const remaining = line.qtyOrdered - line.qtyPicked;
      setPackCount(String(Math.max(1, remaining || 1)));
      if (remaining <= 0) {
        const next = active.lines.find((l) => l.qtyPicked < l.qtyOrdered);
        setFocusLineId(next?.id ?? line.id);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not add packs");
    }
  }

  async function printDeliveryNote() {
    if (!active) return;
    if (active.status !== "dispatched") {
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

  function dispatchFull() {
    if (!active) return;
    if (progress.shortfall) {
      toast.error("Not all lines are complete — request a short pick, or finish picking");
      return;
    }
    if (!window.confirm(`Dispatch ${active.number} to ${active.schoolName} and reduce stock?`)) return;
    try {
      ensureClaimed(active.id, active.site);
      store.completeDispatch(actor, active.id);
      toast.success("Dispatched · stock reduced");
      setStep("done");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Dispatch failed");
    }
  }

  function requestShort() {
    if (!active) return;
    try {
      ensureClaimed(active.id, active.site);
      store.requestShortPick(actor, active.id, shortReason);
      toast.message("Waiting for supervisor approval");
      setStep("review");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Request failed");
    }
  }

  function approveShort() {
    if (!active) return;
    try {
      store.approveShortPick(actor, active.id);
      toast.success("Short approved · back-order created · dispatched");
      setStep("done");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Approval failed");
    }
  }

  return (
    <div className="depot-stagger space-y-4 pb-28">
      <section className="glass-panel rounded-xl p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold tracking-tight">Dispatch to schools</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              One school order at a time: select → pick every product → dispatch → print note &amp; POD.
            </p>
          </div>
          {active && (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setActiveId(null);
                setStep("select");
                setFocusLineId(null);
              }}
            >
              Change school
            </Button>
          )}
        </div>

        <ol className="mt-4 flex flex-wrap gap-2">
          {STEPS.map((s) => {
            const activeStep = s.id === step;
            const doneIdx = STEPS.findIndex((x) => x.id === step);
            const thisIdx = STEPS.findIndex((x) => x.id === s.id);
            const passed = thisIdx < doneIdx;
            return (
              <li key={s.id}>
                <span
                  className={`inline-flex rounded-full border px-3 py-1 text-xs font-medium ${
                    activeStep
                      ? "border-primary bg-primary/10 text-primary"
                      : passed
                        ? "border-border bg-muted/60 text-foreground"
                        : "border-border/60 text-muted-foreground"
                  }`}
                >
                  {s.label}
                </span>
              </li>
            );
          })}
        </ol>
      </section>

      {showClaimPanel && active && active.status !== "dispatched" && (
        <ClaimControls
          session={session}
          claim={claim}
          claimableType="picking"
          claimableId={active.id}
          site={active.site}
        />
      )}

      {step === "select" && (
        <div className="grid gap-4 lg:grid-cols-[1.2fr_0.8fr]">
          <section className="glass-table rounded-xl p-4">
            <h2 className="text-sm font-semibold">Open school orders · {site}</h2>
            <ul className="mt-3 max-h-[480px] space-y-2 overflow-auto">
              {openOrders.map((order) => (
                <li key={order.id}>
                  <button
                    type="button"
                    className="w-full rounded-lg border border-border px-3 py-3 text-left text-sm transition hover:border-primary/50 hover:bg-primary/5"
                    onClick={() => selectOrder(order.id)}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium">{order.schoolName}</span>
                      <StatusPill
                        tone={
                          order.status === "short_pending"
                            ? "warning"
                            : order.status === "picking"
                              ? "pending"
                              : "muted"
                        }
                        label={order.status.replace("_", " ")}
                      />
                    </div>
                    <p className="mt-1 text-muted-foreground">
                      {order.number} · {order.learnerCount} learners · {order.feedingDays} days ·{" "}
                      {order.lines.length} products
                    </p>
                  </button>
                </li>
              ))}
              {openOrders.length === 0 && (
                <p className="text-sm text-muted-foreground">
                  No open orders for this site. Generate the period list first (supervisors), then pick.
                </p>
              )}
            </ul>
          </section>

          <div className="space-y-4">
            <section className="glass-panel rounded-xl p-4">
              <button
                type="button"
                className="flex w-full items-center justify-between text-left text-sm font-semibold"
                onClick={() => setShowGenerate((v) => !v)}
              >
                Generate period orders
                <span className="text-muted-foreground">{showGenerate ? "Hide" : "Show"}</span>
              </button>
              {showGenerate && (
                <div className="mt-3 space-y-3">
                  <p className="text-sm text-muted-foreground">
                    Builds pick lists from learner counts × rations × feeding days (pack-rounded). Stock only
                    drops when you dispatch.
                  </p>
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
                      Generate · {site}
                    </Button>
                  </div>
                </div>
              )}
            </section>

            <section className="glass-table rounded-xl p-4">
              <h2 className="text-sm font-semibold">Recently dispatched</h2>
              <ul className="mt-2 space-y-2 text-sm">
                {recentDispatched.map((o) => (
                  <li key={o.id}>
                    <button
                      type="button"
                      className="w-full rounded-lg border border-border/70 px-3 py-2 text-left hover:bg-muted/40"
                      onClick={() => selectOrder(o.id)}
                    >
                      {o.schoolName} · {o.number}
                    </button>
                  </li>
                ))}
                {recentDispatched.length === 0 && (
                  <p className="text-muted-foreground">Nothing dispatched yet.</p>
                )}
              </ul>
            </section>

            <section className="glass-table rounded-xl p-4">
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
        </div>
      )}

      {active && step === "pick" && (
        <section key={active.id} className="glass-panel depot-panel-in rounded-xl p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold">{active.schoolName}</h2>
              <p className="text-sm text-muted-foreground">
                {active.number} · {active.learnerCount} learners · {active.feedingDays} feeding days
              </p>
            </div>
            <StatusPill
              tone={active.status === "picking" ? "pending" : "muted"}
              label={active.status.replace("_", " ")}
            />
          </div>

          <div className="mt-4">
            <div className="h-2 overflow-hidden rounded-full bg-muted">
              <div
                className="h-full bg-primary transition-all duration-200"
                style={{
                  width: `${progress.ordered ? Math.min(100, (progress.picked / progress.ordered) * 100) : 0}%`,
                }}
              />
            </div>
            <p className="mt-2 text-sm text-muted-foreground">
              {progress.completeLines}/{progress.totalLines} products done · {progress.picked}/
              {progress.ordered} packs
            </p>
          </div>

          <div className="mt-4 rounded-xl border border-border/70 bg-background/45 p-3">
            <p className="text-sm font-medium">Scan to identify a product on this order</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Demo barcode for the first line: <span className="font-mono">{demoBarcode}</span>
            </p>
            <div className="mt-3">
              <ScanField onScan={onScan} disabled={Boolean(heldByOther)} />
            </div>
          </div>

          {focusLine && (
            <div className="mt-4 rounded-xl border border-primary/30 bg-primary/5 p-3">
              <p className="text-sm font-medium">
                Count packs · {store.products.find((p) => p.id === focusLine.productId)?.name}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Ordered {focusLine.qtyOrdered} · already picked {focusLine.qtyPicked} · remaining{" "}
                {Math.max(0, focusLine.qtyOrdered - focusLine.qtyPicked)}
              </p>
              <div className="mt-3 flex flex-wrap items-end gap-2">
                <label>
                  <span className="depot-field-label">Packs to add</span>
                  <Input
                    type="number"
                    min={1}
                    className="w-28"
                    value={packCount}
                    onChange={(e) => setPackCount(e.target.value)}
                  />
                </label>
                <Button type="button" onClick={addPacks} disabled={Boolean(heldByOther)}>
                  Add to pick
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={Boolean(heldByOther)}
                  onClick={() => {
                    const remaining = focusLine.qtyOrdered - focusLine.qtyPicked;
                    if (remaining <= 0) return;
                    try {
                      ensureClaimed(active.id, active.site);
                      const { added, line } = store.addPickQty(actor, active.id, focusLine.id, remaining);
                      toast.success(`Added ${added} pack${added === 1 ? "" : "s"}`);
                      setPackCount("1");
                      const next = active.lines.find((l) => l.id !== line.id && l.qtyPicked < l.qtyOrdered);
                      setFocusLineId(next?.id ?? line.id);
                    } catch (error) {
                      toast.error(error instanceof Error ? error.message : "Could not add packs");
                    }
                  }}
                >
                  Fill remaining
                </Button>
              </div>
            </div>
          )}

          {canEditQty && (
            <div className="mt-4 rounded-xl border border-border/70 p-3">
              <label className="block">
                <span className="depot-field-label">Qty change reason (supervisor)</span>
                <Input
                  value={qtyReason}
                  onChange={(e) => setQtyReason(e.target.value)}
                  placeholder="Required when changing calculated quantities"
                />
              </label>
            </div>
          )}

          <div className="mt-4 space-y-2">
            <h3 className="text-xs font-bold uppercase text-muted-foreground">Pick list</h3>
            {active.lines.map((line) => {
              const product = store.products.find((p) => p.id === line.productId);
              const batch = store.batches.find((b) => b.id === line.suggestedBatchId);
              const done = line.qtyPicked >= line.qtyOrdered;
              const selected = focusLineId === line.id;
              return (
                <button
                  key={line.id}
                  type="button"
                  className={`w-full rounded-lg border px-3 py-2 text-left text-sm ${
                    selected
                      ? "border-primary bg-primary/10"
                      : done
                        ? "border-border/50 bg-muted/30"
                        : "border-border/70 bg-background/45"
                  }`}
                  onClick={() => {
                    setFocusLineId(line.id);
                    setPackCount(String(Math.max(1, line.qtyOrdered - line.qtyPicked || 1)));
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-medium">{product?.name}</p>
                    <p className={done ? "text-primary" : ""}>
                      {line.qtyPicked}/{line.qtyOrdered}
                    </p>
                  </div>
                  <p className="text-muted-foreground">
                    FIFO {batch?.batchCode ?? "?"} · exp {batch?.expiryDate ?? "?"}
                    {product ? ` · scan BC-${product.sku}` : ""}
                  </p>
                  {line.qtyChangeReason && (
                    <p className="mt-1 text-depot-warning">Changed: {line.qtyChangeReason}</p>
                  )}
                  {canEditQty && (
                    <div
                      className="mt-2 flex items-center gap-2"
                      onClick={(e) => e.stopPropagation()}
                      onKeyDown={(e) => e.stopPropagation()}
                    >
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
                </button>
              );
            })}
          </div>
        </section>
      )}

      {active && step === "review" && (
        <section className="glass-panel depot-panel-in rounded-xl p-4">
          <h2 className="text-lg font-semibold">Review before dispatch</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {active.schoolName} · {active.number}. Stock reduces only when you confirm dispatch.
          </p>

          <ul className="mt-4 space-y-2 text-sm">
            {active.lines.map((line) => {
              const product = store.products.find((p) => p.id === line.productId);
              const short = line.qtyPicked < line.qtyOrdered;
              return (
                <li
                  key={line.id}
                  className={`flex items-center justify-between rounded-lg border px-3 py-2 ${
                    short ? "border-depot-warning/40 bg-depot-warning-soft" : "border-border/70"
                  }`}
                >
                  <span>{product?.name}</span>
                  <span>
                    {line.qtyPicked}/{line.qtyOrdered}
                    {short ? " · short" : ""}
                  </span>
                </li>
              );
            })}
          </ul>

          {!progress.shortfall && active.status !== "short_pending" && (
            <div className="mt-4 rounded-xl border border-primary/30 bg-primary/5 p-3 text-sm">
              All products picked. Ready to dispatch to the school.
            </div>
          )}

          {(progress.shortfall || active.status === "short_pending") && (
            <div className="mt-4 space-y-3 rounded-xl border border-depot-warning/30 bg-depot-warning-soft p-3">
              <p className="text-sm text-depot-warning">
                Some lines are short. A supervisor must approve; the balance becomes a back-order.
              </p>
              {active.shortReason && (
                <p className="text-sm">Reason on file: {active.shortReason}</p>
              )}
              {active.status !== "short_pending" && (
                <label className="block">
                  <span className="depot-field-label">Short-pick reason</span>
                  <Input
                    value={shortReason}
                    onChange={(e) => setShortReason(e.target.value)}
                    placeholder="e.g. Only 12 bags maize left on floor"
                  />
                </label>
              )}
              <div className="flex flex-wrap gap-2">
                {active.status !== "short_pending" && (
                  <Button type="button" variant="outline" onClick={requestShort}>
                    Request short pick
                  </Button>
                )}
                {canApproveShort && active.status === "short_pending" && (
                  <Button type="button" onClick={approveShort}>
                    Supervisor approve short &amp; dispatch
                  </Button>
                )}
              </div>
            </div>
          )}

          <div className="mt-4 flex flex-wrap gap-2">
            <Button type="button" variant="outline" onClick={() => setStep("pick")}>
              Back to picking
            </Button>
            {!progress.shortfall && (
              <Button type="button" onClick={dispatchFull}>
                Confirm dispatch · reduce stock
              </Button>
            )}
          </div>
        </section>
      )}

      {active && step === "done" && (
        <section className="glass-panel depot-panel-in rounded-xl p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold">{active.schoolName}</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {active.number} · dispatched · print the note for the driver, then upload the signed POD.
              </p>
            </div>
            <StatusPill tone="success" label="dispatched" />
          </div>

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
            {active.podPath && <StatusPill tone="success" label="POD on file" />}
          </div>

          <ul className="mt-4 space-y-2 text-sm">
            {active.lines
              .filter((l) => l.qtyPicked > 0)
              .map((line) => {
                const product = store.products.find((p) => p.id === line.productId);
                return (
                  <li key={line.id} className="flex justify-between rounded-lg border border-border/70 px-3 py-2">
                    <span>{product?.name}</span>
                    <span>{line.qtyPicked}</span>
                  </li>
                );
              })}
          </ul>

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

          <div className="mt-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setActiveId(null);
                setStep("select");
              }}
            >
              Dispatch next school
            </Button>
          </div>
        </section>
      )}

      {active && <CommentThread recordType="order" recordId={active.id} site={active.site} />}

      {active && step === "pick" && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border/70 bg-background/95 px-4 py-3 backdrop-blur supports-[backdrop-filter]:bg-background/80">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">
              {progress.completeLines}/{progress.totalLines} products · {progress.picked}/{progress.ordered}{" "}
              packs
            </p>
            <Button type="button" onClick={() => setStep("review")} disabled={progress.picked <= 0}>
              Done picking · review &amp; dispatch
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
