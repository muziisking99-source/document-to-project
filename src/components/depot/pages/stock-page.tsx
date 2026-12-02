import { useState } from "react";
import { toast } from "sonner";

import { useDepotShell } from "@/components/depot/app-shell";
import { StatusPill } from "@/components/depot/status-pill";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useWarehouseStore } from "@/hooks/use-warehouse-store";
import { useDepotAuth } from "@/lib/depot-auth-context";
import { VirtualList } from "@/lib/depot-perf/virtual-list";
import { actorFromSession } from "@/lib/depot-warehouse/store";
import type { SiteCode } from "@/lib/depot-demo-data";

export function StockPage() {
  const session = useDepotAuth();
  const { siteScope } = useDepotShell();
  const store = useWarehouseStore();
  const actor = actorFromSession(session);
  const site: SiteCode = siteScope === "ALL" ? (session.profile.siteCode ?? "EL") : siteScope;
  const [activeTakeId, setActiveTakeId] = useState<string | null>(null);

  const stock = store.stockForSite(siteScope);
  const movements = store.movements.filter((m) => siteScope === "ALL" || m.site === siteScope);
  const takes = store.stockTakes.filter((t) => siteScope === "ALL" || t.site === siteScope);
  const activeTake = takes.find((t) => t.id === activeTakeId) ?? takes[0] ?? null;

  return (
    <div className="depot-stagger space-y-4">
      <section className="flex flex-wrap gap-2">
        <Button
          type="button"
          onClick={() => {
            try {
              const take = store.startStockTake(actor, site, "cycle");
              store.claim(actor, "stock_take", take.id, site);
              setActiveTakeId(take.id);
              toast.success(`Started cycle count ${take.number}`);
            } catch (error) {
              toast.error(error instanceof Error ? error.message : "Could not start stock-take");
            }
          }}
        >
          Start cycle count · {site}
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            try {
              const take = store.startStockTake(actor, site, "month_end");
              store.claim(actor, "stock_take", take.id, site);
              setActiveTakeId(take.id);
              toast.success(`Started month-end ${take.number}`);
            } catch (error) {
              toast.error(error instanceof Error ? error.message : "Could not start stock-take");
            }
          }}
        >
          Start month-end count
        </Button>
      </section>

      <section className="glass-table overflow-hidden rounded-2xl">
        <div className="border-b border-border/70 px-4 py-3">
          <h2 className="text-sm font-semibold">Live stock by batch ({stock.length})</h2>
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
          height={360}
          renderRow={(row) => (
            <div className="grid h-12 grid-cols-5 items-center gap-2 border-b border-border/50 px-4 text-[15px]">
              <span className="truncate">{row.product.name}</span>
              <span>{row.site}</span>
              <span className="truncate">{row.batchCode}</span>
              <span>
                {row.expiryDate && row.expiryDate < "2026-04-01" ? (
                  <StatusPill tone="warning" label={row.expiryDate} />
                ) : (
                  row.expiryDate ?? "?"
                )}
              </span>
              <span className="font-semibold">{row.qtyOnHand}</span>
            </div>
          )}
        />
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="glass-table rounded-2xl p-4">
          <h2 className="text-sm font-semibold">Stock-takes</h2>
          <ul className="mt-3 space-y-2">
            {takes.map((take) => (
              <li key={take.id}>
                <button
                  type="button"
                  className={`w-full rounded-lg border px-3 py-2 text-left text-sm ${activeTake?.id === take.id ? "border-primary bg-primary/10" : "border-border"}`}
                  onClick={() => setActiveTakeId(take.id)}
                >
                  <div className="flex items-center justify-between">
                    <span>{take.number}</span>
                    <StatusPill
                      tone={take.status === "posted" ? "success" : take.status === "variance_pending" ? "warning" : "pending"}
                      label={take.status.replace("_", " ")}
                    />
                  </div>
                  <p className="text-muted-foreground">{take.takeType}</p>
                </button>
              </li>
            ))}
            {takes.length === 0 && <p className="text-sm text-muted-foreground">No stock-takes yet.</p>}
          </ul>

          {activeTake && activeTake.status !== "posted" && (
            <div key={activeTake.id} className="depot-panel-in mt-4 space-y-2">
              {activeTake.lines.map((line) => {
                const product = store.products.find((p) => p.id === line.productId);
                return (
                  <div key={line.id} className="flex items-center gap-2 rounded-lg border border-border/70 px-3 py-2 text-sm">
                    <div className="flex-1">
                      <p className="font-medium">{product?.name}</p>
                      <p className="text-muted-foreground">System {line.systemQty}</p>
                    </div>
                    <Input
                      type="number"
                      className="w-24"
                      value={line.countedQty ?? ""}
                      onChange={(e) => {
                        try {
                          store.setStockTakeCount(actor, activeTake.id, line.id, Number(e.target.value));
                        } catch (error) {
                          toast.error(error instanceof Error ? error.message : "Count failed");
                        }
                      }}
                    />
                  </div>
                );
              })}
              <div className="flex flex-wrap gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    store.submitStockTakeVariances(actor, activeTake.id);
                    toast.message("Variances waiting for supervisor");
                  }}
                >
                  Submit variances
                </Button>
                <Button
                  type="button"
                  onClick={() => {
                    try {
                      store.approveStockTake(actor, activeTake.id);
                      toast.success("Variances posted to stock");
                    } catch (error) {
                      toast.error(error instanceof Error ? error.message : "Approval failed");
                    }
                  }}
                >
                  Supervisor approve & post
                </Button>
              </div>
            </div>
          )}
        </section>

        <section className="glass-table rounded-2xl p-4">
          <h2 className="text-sm font-semibold">Recent movements</h2>
          <div className="mt-3">
            {movements.length === 0 ? (
              <p className="text-sm text-muted-foreground">No movements yet.</p>
            ) : (
              <VirtualList
                items={movements}
                rowHeight={64}
                height={360}
                renderRow={(m) => (
                  <div className="px-0.5 py-1 text-sm">
                    <div className="rounded-lg border border-border/70 px-3 py-2">
                      <div className="flex items-center justify-between">
                        <span className="font-medium">
                          {m.type} · {m.reference}
                        </span>
                        <StatusPill tone={m.type === "IN" ? "success" : m.type === "OUT" ? "pending" : "warning"} label={m.type} />
                      </div>
                      <p className="text-muted-foreground">
                        {m.site} · {m.who} · {new Date(m.at).toLocaleString()}
                      </p>
                    </div>
                  </div>
                )}
              />
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
