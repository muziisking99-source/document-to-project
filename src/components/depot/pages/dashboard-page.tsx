import { Link } from "@tanstack/react-router";
import { ArrowRight, PackageOpen, ScanBarcode, TriangleAlert } from "lucide-react";

import { StatusPill } from "@/components/depot/status-pill";
import { useDepotShell } from "@/components/depot/app-shell";
import { useWarehouseStore } from "@/hooks/use-warehouse-store";
import { isSiteInScope } from "@/lib/depot-access";

export function DashboardPage() {
  const { siteScope } = useDepotShell();
  const store = useWarehouseStore();
  const stock = store.stockForSite(siteScope);
  const low = stock.filter((b) => b.qtyOnHand < 20).length;
  const openOrders = store.orders.filter((o) => (siteScope === "ALL" || o.site === siteScope) && o.status !== "dispatched");
  const unmapped = store.unmapped.filter((u) => siteScope === "ALL" || isSiteInScope(siteScope, u.site));
  const shortPending = store.orders.filter((o) => (siteScope === "ALL" || o.site === siteScope) && o.status === "short_pending");

  return (
    <div className="depot-page-in space-y-6">
      <section className="glass-panel rounded-2xl p-4">
        <p className="text-xs font-bold uppercase tracking-wide text-primary">Needs your attention</p>
        <div className="mt-3 flex flex-wrap gap-3 text-sm">
          <Link to="/picking" className="inline-flex items-center gap-2 rounded-lg border border-border bg-background/50 px-3 py-2">
            <TriangleAlert className="h-4 w-4 text-depot-warning" /> {shortPending.length} short picks waiting
          </Link>
          <Link to="/receiving" className="inline-flex items-center gap-2 rounded-lg border border-border bg-background/50 px-3 py-2">
            <ScanBarcode className="h-4 w-4 text-primary" /> {unmapped.length} unmapped barcodes
          </Link>
          <Link to="/picking" className="inline-flex items-center gap-2 rounded-lg border border-border bg-background/50 px-3 py-2">
            <PackageOpen className="h-4 w-4 text-sky-700" /> {openOrders.length} open school orders
          </Link>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-3">
        {[
          { label: "Batch lines on hand", value: stock.length, to: "/stock" },
          { label: "Low / watch batches", value: low, to: "/stock" },
          { label: "Movements today", value: store.movements.filter((m) => siteScope === "ALL" || m.site === siteScope).length, to: "/stock" },
        ].map((card) => (
          <Link key={card.label} to={card.to} className="glass-panel rounded-2xl p-5 transition hover:brightness-[1.02]">
            <p className="text-[13px] text-muted-foreground">{card.label}</p>
            <div className="mt-2 flex items-end justify-between">
              <p className="text-[32px] font-bold leading-none">{card.value}</p>
              <ArrowRight className="h-4 w-4 text-muted-foreground" />
            </div>
          </Link>
        ))}
      </section>

      <section className="glass-table overflow-hidden rounded-2xl">
        <div className="flex items-center justify-between border-b border-border/70 px-4 py-3">
          <h2 className="text-sm font-semibold">Open school orders</h2>
        </div>
        {openOrders.length === 0 ? (
          <p className="p-6 text-sm text-muted-foreground">No open orders for this warehouse. Generate them from Dispatch / Picking.</p>
        ) : (
          <table className="w-full text-left text-[15px]">
            <thead>
              <tr className="border-b border-border/70 text-xs uppercase text-muted-foreground">
                <th className="px-4 py-3 font-semibold">Order</th>
                <th className="px-4 py-3 font-semibold">School</th>
                <th className="px-4 py-3 font-semibold">Site</th>
                <th className="px-4 py-3 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody>
              {openOrders.slice(0, 8).map((order) => (
                <tr key={order.id} className="border-b border-border/50">
                  <td className="px-4 py-3">{order.number}</td>
                  <td className="px-4 py-3">{order.schoolName}</td>
                  <td className="px-4 py-3">{order.site}</td>
                  <td className="px-4 py-3">
                    <StatusPill
                      tone={order.status === "short_pending" ? "warning" : order.status === "picking" ? "pending" : "muted"}
                      label={order.status.replace("_", " ")}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
