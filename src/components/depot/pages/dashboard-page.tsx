import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, PackageOpen, ScanBarcode, TriangleAlert } from "lucide-react";
import { toast } from "sonner";

import { StatusPill } from "@/components/depot/status-pill";
import { useDepotShell } from "@/components/depot/app-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useWarehouseStore } from "@/hooks/use-warehouse-store";
import { useCommsStore } from "@/hooks/use-comms-store";
import { useAdminStore } from "@/hooks/use-admin-store";
import { useDepotAuth } from "@/lib/depot-auth-context";
import { isSiteInScope } from "@/lib/depot-access";
import { commsActorFromSession } from "@/lib/depot-comms/store";
import type { SiteCode } from "@/lib/depot-demo-data";

export function DashboardPage() {
  const session = useDepotAuth();
  const { siteScope } = useDepotShell();
  const store = useWarehouseStore();
  const comms = useCommsStore();
  const admin = useAdminStore();
  const actor = commsActorFromSession(session);
  const site: SiteCode = siteScope === "ALL" ? (session.profile.siteCode ?? "EL") : siteScope;
  const [handoverBody, setHandoverBody] = useState("");
  const stock = store.stockForSite(siteScope);
  const low = stock.filter((b) => b.qtyOnHand < 20).length;
  const openOrders = store.orders.filter((o) => (siteScope === "ALL" || o.site === siteScope) && o.status !== "dispatched");
  const unmapped = store.unmapped.filter((u) => siteScope === "ALL" || isSiteInScope(siteScope, u.site));
  const shortPending = store.orders.filter((o) => (siteScope === "ALL" || o.site === siteScope) && o.status === "short_pending");
  const pendingHandovers = comms.pendingHandover(siteScope === "ALL" ? "ALL" : siteScope);
  const pinnedAnnouncements = admin.announcements.filter(
    (a) => a.site === "ALL" || siteScope === "ALL" || a.site === siteScope,
  ).slice(0, 5);

  return (
    <div className="depot-stagger space-y-6">
      {pendingHandovers.length > 0 && (
        <section className="glass-panel space-y-3 rounded-2xl border border-depot-warning/40 p-4">
          <p className="text-xs font-bold uppercase tracking-wide text-depot-warning">Shift handover</p>
          {pendingHandovers.map((h) => (
            <div key={h.id} className="rounded-lg border border-border px-3 py-2 text-sm">
              <p className="font-medium">
                {h.site} · from {h.fromName}
              </p>
              <p className="mt-1">{h.body}</p>
              <Button
                type="button"
                size="sm"
                className="mt-2"
                onClick={() => {
                  comms.acknowledgeHandover(actor, h.id);
                  toast.success("Handover acknowledged");
                }}
              >
                Acknowledge
              </Button>
            </div>
          ))}
        </section>
      )}

      {pinnedAnnouncements.length > 0 && (
        <section className="glass-panel space-y-2 rounded-2xl p-4">
          <p className="text-xs font-bold uppercase tracking-wide text-primary">Announcements</p>
          {pinnedAnnouncements.map((a) => (
            <div key={a.id} className="text-sm">
              <p className="font-medium">{a.title}</p>
              <p className="text-muted-foreground">{a.body}</p>
            </div>
          ))}
        </section>
      )}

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

      <section className="glass-panel space-y-3 rounded-2xl p-4">
        <h2 className="text-sm font-semibold">Post shift handover · {site}</h2>
        <Input value={handoverBody} onChange={(e) => setHandoverBody(e.target.value)} placeholder="What the next shift needs to know" />
        <Button
          type="button"
          onClick={() => {
            try {
              comms.postHandover(actor, site, handoverBody);
              setHandoverBody("");
              toast.success("Handover posted");
            } catch (error) {
              toast.error(error instanceof Error ? error.message : "Failed");
            }
          }}
        >
          Post handover
        </Button>
      </section>
    </div>
  );
}
