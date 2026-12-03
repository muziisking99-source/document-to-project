import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { useDepotShell } from "@/components/depot/app-shell";
import { ClaimControls } from "@/components/depot/claim-controls";
import { StatusPill } from "@/components/depot/status-pill";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useWarehouseStore } from "@/hooks/use-warehouse-store";
import { useDepotAuth } from "@/lib/depot-auth-context";
import { VirtualList } from "@/lib/depot-perf/virtual-list";
import { canApproveShortPick, isBatchExpired } from "@/lib/depot-warehouse/rules";
import { actorFromSession } from "@/lib/depot-warehouse/store";
import type { SiteCode } from "@/lib/depot-demo-data";

type Mode = "levels" | "stock-take" | "adjust" | "history";
type TakeStep = "select" | "count" | "review" | "done";

const MODES: { id: Mode; label: string }[] = [
  { id: "levels", label: "1. Levels" },
  { id: "stock-take", label: "2. Stock-take" },
  { id: "adjust", label: "3. Adjust" },
  { id: "history", label: "4. History" },
];

const TAKE_STEPS: { id: TakeStep; label: string }[] = [
  { id: "select", label: "Start / resume" },
  { id: "count", label: "Count" },
  { id: "review", label: "Review variances" },
  { id: "done", label: "Posted" },
];

type StockFilter = "all" | "low" | "near" | "expired";

export function StockPage() {
  const session = useDepotAuth();
  const { siteScope, role } = useDepotShell();
  const store = useWarehouseStore();
  const actor = actorFromSession(session);
  const site: SiteCode = siteScope === "ALL" ? (session.profile.siteCode ?? "EL") : siteScope;
  const canAdjust = canApproveShortPick(role);

  const [mode, setMode] = useState<Mode>("levels");
  const [stockQuery, setStockQuery] = useState("");
  const [filter, setFilter] = useState<StockFilter>("all");
  const [selectedBatchId, setSelectedBatchId] = useState<string | null>(null);

  const [activeTakeId, setActiveTakeId] = useState<string | null>(null);
  const [takeStep, setTakeStep] = useState<TakeStep>("select");

  const [adjustBatchId, setAdjustBatchId] = useState<string | null>(null);
  const [adjustQty, setAdjustQty] = useState("");
  const [adjustReason, setAdjustReason] = useState("");

  const today = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const nearExpiryCutoff = useMemo(() => {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() + 30);
    return d.toISOString().slice(0, 10);
  }, []);

  const allStock = store.stockForSite(siteScope);

  const stock = useMemo(() => {
    const q = stockQuery.trim().toLowerCase();
    return allStock.filter((row) => {
      if (q) {
        const hit =
          row.product.name.toLowerCase().includes(q) ||
          row.batchCode.toLowerCase().includes(q) ||
          row.product.sku.toLowerCase().includes(q);
        if (!hit) return false;
      }
      const expired = isBatchExpired(row.expiryDate, today);
      const near =
        Boolean(row.expiryDate) && !expired && row.expiryDate! <= nearExpiryCutoff;
      const onHandForProduct = allStock
        .filter((b) => b.productId === row.productId && b.site === row.site)
        .reduce((s, b) => s + b.qtyOnHand, 0);
      const reorder = row.product.reorderBySite[row.site] ?? 0;
      const low = onHandForProduct <= reorder;
      if (filter === "expired") return expired;
      if (filter === "near") return near;
      if (filter === "low") return low;
      return true;
    });
  }, [allStock, stockQuery, filter, today, nearExpiryCutoff]);

  const summary = useMemo(() => {
    const expired = allStock.filter((b) => isBatchExpired(b.expiryDate, today)).length;
    const near = allStock.filter(
      (b) => b.expiryDate && !isBatchExpired(b.expiryDate, today) && b.expiryDate <= nearExpiryCutoff,
    ).length;
    const productKeys = new Set<string>();
    let low = 0;
    for (const row of allStock) {
      const key = `${row.site}:${row.productId}`;
      if (productKeys.has(key)) continue;
      productKeys.add(key);
      const onHand = allStock
        .filter((b) => b.productId === row.productId && b.site === row.site)
        .reduce((s, b) => s + b.qtyOnHand, 0);
      if (onHand <= (row.product.reorderBySite[row.site] ?? 0)) low += 1;
    }
    return { batches: allStock.length, expired, near, low };
  }, [allStock, today, nearExpiryCutoff]);

  const movements = store.movements.filter((m) => siteScope === "ALL" || m.site === siteScope);
  const takes = store.stockTakes.filter((t) => siteScope === "ALL" || t.site === siteScope);
  const openTakes = takes.filter((t) => t.status !== "posted");
  const activeTake = takes.find((t) => t.id === activeTakeId) ?? null;

  const claim = activeTake
    ? store.claims.find(
        (c) =>
          c.claimableType === "stock_take" &&
          c.claimableId === activeTake.id &&
          (c.status === "active" || c.status === "idle"),
      )
    : null;
  const heldByMe =
    Boolean(claim) && claim!.claimedBy === actor.id && claim!.sessionId === actor.sessionId;
  const heldByOther =
    Boolean(claim) && claim!.claimedBy !== actor.id && (claim!.status === "active" || claim!.status === "idle");
  const showClaimPanel = heldByOther || (Boolean(claim) && claim!.status === "idle" && !heldByMe);

  const selectedBatch = allStock.find((b) => b.id === selectedBatchId) ?? null;
  const adjustTarget =
    allStock.find((b) => b.id === adjustBatchId) ??
    selectedBatch ??
    null;

  const takeProgress = useMemo(() => {
    if (!activeTake) return { counted: 0, total: 0, variances: 0 };
    const counted = activeTake.lines.filter((l) => l.countedQty !== null).length;
    const variances = activeTake.lines.filter(
      (l) => l.countedQty !== null && l.countedQty !== l.systemQty,
    ).length;
    return { counted, total: activeTake.lines.length, variances };
  }, [activeTake]);

  useEffect(() => {
    if (!activeTake) {
      if (mode === "stock-take") setTakeStep("select");
      return;
    }
    if (activeTake.status === "posted") setTakeStep("done");
    else if (activeTake.status === "variance_pending") setTakeStep("review");
    else if (takeStep === "select") setTakeStep("count");
  }, [activeTake?.id, activeTake?.status, mode]);

  function ensureTakeClaimed(takeId: string, takeSite: SiteCode) {
    const existing = store.claims.find(
      (c) =>
        c.claimableType === "stock_take" &&
        c.claimableId === takeId &&
        (c.status === "active" || c.status === "idle"),
    );
    if (existing && existing.claimedBy === actor.id && existing.sessionId === actor.sessionId) return;
    if (existing && existing.claimedBy !== actor.id) {
      throw new Error(`In progress by ${existing.claimedByName}`);
    }
    store.claim(actor, "stock_take", takeId, takeSite);
  }

  function startTake(takeType: "cycle" | "month_end") {
    try {
      const take = store.startStockTake(actor, site, takeType);
      store.claim(actor, "stock_take", take.id, site);
      setActiveTakeId(take.id);
      setTakeStep("count");
      setMode("stock-take");
      toast.success(`Started ${take.number}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not start stock-take");
    }
  }

  function resumeTake(id: string) {
    const take = store.stockTakes.find((t) => t.id === id);
    if (!take) return;
    setActiveTakeId(id);
    try {
      if (take.status !== "posted") {
        ensureTakeClaimed(take.id, take.site);
        toast.success(`Working ${take.number}`);
      }
      setTakeStep(
        take.status === "posted" ? "done" : take.status === "variance_pending" ? "review" : "count",
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not open stock-take");
      setTakeStep("count");
    }
  }

  function postAdjust() {
    if (!adjustTarget) {
      toast.error("Select a batch first");
      return;
    }
    try {
      const { variance } = store.adjustBatch(actor, adjustTarget.id, Number(adjustQty), adjustReason);
      toast.success(`Adjusted by ${variance > 0 ? "+" : ""}${variance}`);
      setAdjustReason("");
      setAdjustQty(String(Number(adjustQty)));
      setSelectedBatchId(adjustTarget.id);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Adjustment failed");
    }
  }

  return (
    <div className="depot-stagger space-y-4 pb-28">
      <section className="glass-panel rounded-xl p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold tracking-tight">Warehouse stock</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Check levels, run a stock-take, adjust with a reason, then review movement history.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-sm">
            <StatusPill tone="muted" label={`${summary.batches} batches`} />
            <StatusPill tone={summary.low ? "warning" : "muted"} label={`${summary.low} low`} />
            <StatusPill tone={summary.near ? "warning" : "muted"} label={`${summary.near} near expiry`} />
            <StatusPill tone={summary.expired ? "danger" : "muted"} label={`${summary.expired} expired`} />
          </div>
        </div>

        <ol className="mt-4 flex flex-wrap gap-2">
          {MODES.map((m) => {
            const active = m.id === mode;
            return (
              <li key={m.id}>
                <button
                  type="button"
                  className={`inline-flex rounded-full border px-3 py-1 text-xs font-medium ${
                    active
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border/60 text-muted-foreground hover:border-border hover:text-foreground"
                  }`}
                  onClick={() => setMode(m.id)}
                >
                  {m.label}
                </button>
              </li>
            );
          })}
        </ol>
      </section>

      {mode === "levels" && (
        <div className="grid gap-4 lg:grid-cols-[1.4fr_0.8fr]">
          <section className="glass-table overflow-hidden rounded-xl">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 px-4 py-3">
              <h2 className="text-sm font-semibold">Live stock by batch ({stock.length})</h2>
              <Input
                className="h-9 max-w-xs"
                placeholder="Search product, SKU, batch…"
                value={stockQuery}
                onChange={(e) => setStockQuery(e.target.value)}
              />
            </div>
            <div className="flex flex-wrap gap-2 border-b border-border/70 px-4 py-2">
              {(
                [
                  ["all", "All"],
                  ["low", "Low stock"],
                  ["near", "Near expiry"],
                  ["expired", "Expired"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  className={`rounded-full border px-3 py-1 text-xs ${
                    filter === id ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground"
                  }`}
                  onClick={() => setFilter(id)}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-5 gap-2 border-b border-border/70 px-4 py-2 text-xs uppercase text-muted-foreground">
              <span>Product</span>
              <span>Site</span>
              <span>Batch</span>
              <span>Expiry</span>
              <span>On hand</span>
            </div>
            <VirtualList
              items={stock}
              rowHeight={48}
              height={420}
              renderRow={(row) => {
                const expired = isBatchExpired(row.expiryDate, today);
                const near =
                  Boolean(row.expiryDate) && !expired && row.expiryDate! <= nearExpiryCutoff;
                const selected = selectedBatchId === row.id;
                return (
                  <button
                    type="button"
                    className={`grid h-12 w-full grid-cols-5 items-center gap-2 border-b border-border/50 px-4 text-left text-[15px] ${
                      selected ? "bg-primary/10" : "hover:bg-muted/40"
                    }`}
                    onClick={() => {
                      setSelectedBatchId(row.id);
                      setAdjustBatchId(row.id);
                      setAdjustQty(String(row.qtyOnHand));
                    }}
                  >
                    <span className="truncate">{row.product.name}</span>
                    <span>{row.site}</span>
                    <span className="truncate">{row.batchCode}</span>
                    <span>
                      {expired ? (
                        <StatusPill tone="danger" label={row.expiryDate ?? "expired"} />
                      ) : near ? (
                        <StatusPill tone="warning" label={row.expiryDate!} />
                      ) : (
                        row.expiryDate ?? "—"
                      )}
                    </span>
                    <span className="font-semibold">{row.qtyOnHand}</span>
                  </button>
                );
              }}
            />
          </section>

          <section className="glass-panel rounded-xl p-4">
            {!selectedBatch ? (
              <p className="text-sm text-muted-foreground">Select a batch to see detail and recent movements.</p>
            ) : (
              <>
                <h2 className="text-lg font-semibold">{selectedBatch.product.name}</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  {selectedBatch.batchCode} · {selectedBatch.site} · SKU {selectedBatch.product.sku}
                </p>
                <dl className="mt-4 space-y-2 text-sm">
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">On hand</dt>
                    <dd className="font-semibold">{selectedBatch.qtyOnHand}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">Expiry</dt>
                    <dd>{selectedBatch.expiryDate ?? "—"}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">Reorder point</dt>
                    <dd>{selectedBatch.product.reorderBySite[selectedBatch.site]}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">Unit cost</dt>
                    <dd>R {selectedBatch.unitCost.toFixed(2)}</dd>
                  </div>
                </dl>
                <div className="mt-4 flex flex-wrap gap-2">
                  {canAdjust && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        setAdjustBatchId(selectedBatch.id);
                        setAdjustQty(String(selectedBatch.qtyOnHand));
                        setMode("adjust");
                      }}
                    >
                      Adjust / write off
                    </Button>
                  )}
                  <Button type="button" variant="outline" onClick={() => setMode("history")}>
                    View history
                  </Button>
                </div>
                <h3 className="mt-6 text-xs font-bold uppercase text-muted-foreground">Recent for this product</h3>
                <ul className="mt-2 space-y-2 text-sm">
                  {movements
                    .filter((m) => m.lines.some((l) => l.productId === selectedBatch.productId))
                    .slice(0, 6)
                    .map((m) => (
                      <li key={m.id} className="rounded-lg border border-border/70 px-3 py-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium">
                            {m.type} · {m.reference}
                          </span>
                          <StatusPill
                            tone={m.type === "IN" ? "success" : m.type === "OUT" ? "pending" : "warning"}
                            label={m.type}
                          />
                        </div>
                        <p className="text-muted-foreground">
                          {new Date(m.at).toLocaleString()} · {m.who}
                        </p>
                      </li>
                    ))}
                  {movements.filter((m) => m.lines.some((l) => l.productId === selectedBatch.productId))
                    .length === 0 && <p className="text-muted-foreground">No movements yet for this product.</p>}
                </ul>
              </>
            )}
          </section>
        </div>
      )}

      {mode === "stock-take" && (
        <>
          <ol className="flex flex-wrap gap-2 px-1">
            {TAKE_STEPS.map((s) => {
              const active = s.id === takeStep;
              const doneIdx = TAKE_STEPS.findIndex((x) => x.id === takeStep);
              const thisIdx = TAKE_STEPS.findIndex((x) => x.id === s.id);
              const passed = thisIdx < doneIdx;
              return (
                <li key={s.id}>
                  <span
                    className={`inline-flex rounded-full border px-3 py-1 text-xs font-medium ${
                      active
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

          {showClaimPanel && activeTake && activeTake.status !== "posted" && (
            <ClaimControls
              session={session}
              claim={claim}
              claimableType="stock_take"
              claimableId={activeTake.id}
              site={activeTake.site}
            />
          )}

          {takeStep === "select" && (
            <div className="grid gap-4 lg:grid-cols-[1fr_1fr]">
              <section className="glass-panel rounded-xl p-4">
                <h2 className="text-sm font-semibold">Start a count · {site}</h2>
                <p className="mt-2 text-sm text-muted-foreground">
                  Cycle counts sample batches; month-end counts everything on hand. Variances need a different
                  supervisor to approve.
                </p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button type="button" onClick={() => startTake("cycle")}>
                    Start cycle count
                  </Button>
                  <Button type="button" variant="outline" onClick={() => startTake("month_end")}>
                    Start month-end count
                  </Button>
                </div>
              </section>
              <section className="glass-table rounded-xl p-4">
                <h2 className="text-sm font-semibold">Open stock-takes</h2>
                <ul className="mt-3 space-y-2">
                  {openTakes.map((take) => (
                    <li key={take.id}>
                      <button
                        type="button"
                        className="min-h-11 w-full rounded-lg border border-border px-3 py-2 text-left text-sm hover:border-primary/50"
                        onClick={() => resumeTake(take.id)}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium">{take.number}</span>
                          <StatusPill
                            tone={take.status === "variance_pending" ? "warning" : "pending"}
                            label={take.status.replace("_", " ")}
                          />
                        </div>
                        <p className="text-muted-foreground">
                          {take.takeType.replace("_", " ")} · {take.lines.length} lines
                        </p>
                      </button>
                    </li>
                  ))}
                  {openTakes.length === 0 && (
                    <p className="text-sm text-muted-foreground">No open stock-takes. Start one to begin.</p>
                  )}
                </ul>
                {takes.some((t) => t.status === "posted") && (
                  <div className="mt-4">
                    <h3 className="text-xs font-bold uppercase text-muted-foreground">Recently posted</h3>
                    <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
                      {takes
                        .filter((t) => t.status === "posted")
                        .slice(0, 4)
                        .map((t) => (
                          <li key={t.id}>
                            <button type="button" className="hover:text-foreground" onClick={() => resumeTake(t.id)}>
                              {t.number} · {t.takeType.replace("_", " ")}
                            </button>
                          </li>
                        ))}
                    </ul>
                  </div>
                )}
              </section>
            </div>
          )}

          {activeTake && takeStep === "count" && (
            <section className="glass-panel depot-panel-in rounded-xl p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold">{activeTake.number}</h2>
                  <p className="text-sm text-muted-foreground">
                    {activeTake.takeType.replace("_", " ")} · enter physical counts per batch
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setActiveTakeId(null);
                    setTakeStep("select");
                  }}
                >
                  Change count
                </Button>
              </div>

              <div className="mt-4">
                <div className="h-2 overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full bg-primary transition-all duration-200"
                    style={{
                      width: `${takeProgress.total ? Math.min(100, (takeProgress.counted / takeProgress.total) * 100) : 0}%`,
                    }}
                  />
                </div>
                <p className="mt-2 text-sm text-muted-foreground">
                  {takeProgress.counted}/{takeProgress.total} lines counted
                </p>
              </div>

              <div className="mt-4 space-y-2">
                {activeTake.lines.map((line) => {
                  const product = store.products.find((p) => p.id === line.productId);
                  const batch = store.batches.find((b) => b.id === line.batchId);
                  const variance = line.countedQty === null ? null : line.countedQty - line.systemQty;
                  return (
                    <div
                      key={line.id}
                      className="flex flex-wrap items-center gap-3 rounded-lg border border-border/70 bg-background/45 px-3 py-2 text-sm"
                    >
                      <div className="min-w-[12rem] flex-1">
                        <p className="font-medium">{product?.name}</p>
                        <p className="text-muted-foreground">
                          {batch?.batchCode ?? "—"} · system {line.systemQty}
                          {variance !== null ? ` · variance ${variance > 0 ? "+" : ""}${variance}` : ""}
                        </p>
                      </div>
                      <label className="block">
                        <span className="depot-field-label">Counted</span>
                        <Input
                          type="number"
                          className="h-11 w-28"
                          disabled={Boolean(heldByOther)}
                          value={line.countedQty ?? ""}
                          onChange={(e) => {
                            const raw = e.target.value;
                            try {
                              ensureTakeClaimed(activeTake.id, activeTake.site);
                              store.setStockTakeCount(
                                actor,
                                activeTake.id,
                                line.id,
                                raw === "" ? null : Number(raw),
                              );
                            } catch (error) {
                              toast.error(error instanceof Error ? error.message : "Count failed");
                            }
                          }}
                        />
                      </label>
                      <Button
                        type="button"
                        variant="outline"
                        disabled={Boolean(heldByOther)}
                        onClick={() => {
                          try {
                            ensureTakeClaimed(activeTake.id, activeTake.site);
                            store.setStockTakeCount(actor, activeTake.id, line.id, line.systemQty);
                          } catch (error) {
                            toast.error(error instanceof Error ? error.message : "Count failed");
                          }
                        }}
                      >
                        Match system
                      </Button>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {activeTake && takeStep === "review" && (
            <section className="glass-panel depot-panel-in rounded-xl p-4">
              <h2 className="text-lg font-semibold">Review variances · {activeTake.number}</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {takeProgress.variances === 0
                  ? "No variances — submit, then a supervisor can post (no stock change)."
                  : `${takeProgress.variances} line(s) differ from system qty. Supervisor approval posts adjustments.`}
              </p>

              <ul className="mt-4 space-y-2 text-sm">
                {activeTake.lines.map((line) => {
                  const product = store.products.find((p) => p.id === line.productId);
                  const variance = (line.countedQty ?? line.systemQty) - line.systemQty;
                  const changed = variance !== 0;
                  return (
                    <li
                      key={line.id}
                      className={`flex items-center justify-between rounded-lg border px-3 py-2 ${
                        changed ? "border-depot-warning/40 bg-depot-warning-soft" : "border-border/70"
                      }`}
                    >
                      <span>{product?.name}</span>
                      <span>
                        counted {line.countedQty ?? "—"} / system {line.systemQty}
                        {changed ? ` (${variance > 0 ? "+" : ""}${variance})` : ""}
                      </span>
                    </li>
                  );
                })}
              </ul>

              <div className="mt-4 flex flex-wrap gap-2">
                <Button type="button" variant="outline" onClick={() => setTakeStep("count")}>
                  Back to counting
                </Button>
                {activeTake.status !== "variance_pending" && (
                  <Button
                    type="button"
                    onClick={() => {
                      try {
                        ensureTakeClaimed(activeTake.id, activeTake.site);
                        store.submitStockTakeVariances(actor, activeTake.id);
                        toast.message("Waiting for supervisor approval");
                        setTakeStep("review");
                      } catch (error) {
                        toast.error(error instanceof Error ? error.message : "Submit failed");
                      }
                    }}
                  >
                    Submit for approval
                  </Button>
                )}
                {canAdjust && activeTake.status === "variance_pending" && (
                  <Button
                    type="button"
                    onClick={() => {
                      if (!window.confirm(`Approve and post variances for ${activeTake.number}?`)) return;
                      try {
                        store.approveStockTake(actor, activeTake.id);
                        toast.success("Variances posted to stock");
                        setTakeStep("done");
                      } catch (error) {
                        toast.error(error instanceof Error ? error.message : "Approval failed");
                      }
                    }}
                  >
                    Supervisor approve &amp; post
                  </Button>
                )}
                {activeTake.status === "variance_pending" && !canAdjust && (
                  <p className="text-sm text-muted-foreground">Submitted — waiting for a supervisor.</p>
                )}
              </div>
            </section>
          )}

          {activeTake && takeStep === "done" && (
            <section className="glass-panel depot-panel-in rounded-xl p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold">{activeTake.number} posted</h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Stock levels updated from the approved count. Start another count when ready.
                  </p>
                </div>
                <StatusPill tone="success" label="posted" />
              </div>
              <div className="mt-4">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setActiveTakeId(null);
                    setTakeStep("select");
                  }}
                >
                  Back to stock-takes
                </Button>
              </div>
            </section>
          )}

          {activeTake && takeStep === "count" && (
            <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border/70 bg-background/95 px-4 py-3 backdrop-blur supports-[backdrop-filter]:bg-background/80">
              <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-muted-foreground">
                  {takeProgress.counted}/{takeProgress.total} counted
                  {heldByMe ? " · claimed by you" : ""}
                </p>
                <Button
                  type="button"
                  disabled={takeProgress.counted < takeProgress.total}
                  onClick={() => setTakeStep("review")}
                >
                  Done counting · review variances
                </Button>
              </div>
            </div>
          )}
        </>
      )}

      {mode === "adjust" && (
        <div className="grid gap-4 lg:grid-cols-[1fr_1fr]">
          <section className="glass-table rounded-xl p-4">
            <h2 className="text-sm font-semibold">Choose a batch</h2>
            {!canAdjust ? (
              <p className="mt-3 text-sm text-muted-foreground">
                Only supervisors can adjust or write off stock. Use a stock-take for counted corrections.
              </p>
            ) : (
              <ul className="mt-3 max-h-[420px] space-y-2 overflow-auto">
                {allStock.map((row) => (
                  <li key={row.id}>
                    <button
                      type="button"
                      className={`w-full rounded-lg border px-3 py-2 text-left text-sm ${
                        adjustTarget?.id === row.id ? "border-primary bg-primary/10" : "border-border"
                      }`}
                      onClick={() => {
                        setAdjustBatchId(row.id);
                        setAdjustQty(String(row.qtyOnHand));
                      }}
                    >
                      <p className="font-medium">{row.product.name}</p>
                      <p className="text-muted-foreground">
                        {row.batchCode} · on hand {row.qtyOnHand}
                        {row.expiryDate ? ` · exp ${row.expiryDate}` : ""}
                      </p>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="glass-panel rounded-xl p-4">
            <h2 className="text-sm font-semibold">Adjust / write off</h2>
            {!canAdjust ? null : !adjustTarget ? (
              <p className="mt-3 text-sm text-muted-foreground">Select a batch, set the new on-hand qty, and give a reason.</p>
            ) : (
              <div className="mt-3 space-y-3">
                <p className="text-sm">
                  <span className="font-medium">{adjustTarget.product.name}</span>
                  <span className="text-muted-foreground">
                    {" "}
                    · {adjustTarget.batchCode} · currently {adjustTarget.qtyOnHand}
                  </span>
                </p>
                <label className="block">
                  <span className="depot-field-label">New on-hand quantity</span>
                  <Input
                    type="number"
                    min={0}
                    value={adjustQty}
                    onChange={(e) => setAdjustQty(e.target.value)}
                  />
                </label>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="outline" onClick={() => setAdjustQty("0")}>
                    Write off all (0)
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setAdjustQty(String(adjustTarget.qtyOnHand))}
                  >
                    Reset to current
                  </Button>
                </div>
                <label className="block">
                  <span className="depot-field-label">Reason (required)</span>
                  <Input
                    value={adjustReason}
                    onChange={(e) => setAdjustReason(e.target.value)}
                    placeholder="e.g. Damaged bags · expired write-off · count correction"
                  />
                </label>
                <Button type="button" onClick={postAdjust}>
                  Post adjustment
                </Button>
              </div>
            )}
          </section>
        </div>
      )}

      {mode === "history" && (
        <section className="glass-table rounded-xl p-4">
          <h2 className="text-sm font-semibold">Stock movements</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Every receive, dispatch and adjustment for this warehouse.
          </p>
          <div className="mt-3">
            {movements.length === 0 ? (
              <p className="text-sm text-muted-foreground">No movements yet.</p>
            ) : (
              <VirtualList
                items={movements}
                rowHeight={72}
                height={480}
                renderRow={(m) => (
                  <div className="px-0.5 py-1 text-sm">
                    <div className="rounded-lg border border-border/70 px-3 py-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium">
                          {m.type} · {m.reference}
                        </span>
                        <StatusPill
                          tone={m.type === "IN" ? "success" : m.type === "OUT" ? "pending" : "warning"}
                          label={m.type}
                        />
                      </div>
                      <p className="text-muted-foreground">
                        {m.site} · {m.who} · {new Date(m.at).toLocaleString()} ·{" "}
                        {m.lines.reduce((s, l) => s + l.qty, 0)} units · {m.lines.length} line
                        {m.lines.length === 1 ? "" : "s"}
                      </p>
                    </div>
                  </div>
                )}
              />
            )}
          </div>
        </section>
      )}
    </div>
  );
}
