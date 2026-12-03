import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  Activity,
  ArrowDownToLine,
  ArrowRight,
  ArrowUpRight,
  Boxes,
  PackageOpen,
  ScanBarcode,
  TriangleAlert,
  Warehouse,
} from "lucide-react";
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
import { SITE_NAMES, type SiteCode } from "@/lib/depot-demo-data";

function shiftLabel() {
  const hour = Number(
    new Intl.DateTimeFormat("en-ZA", { timeZone: "Africa/Johannesburg", hour: "numeric", hour12: false }).format(
      new Date(),
    ),
  );
  if (hour < 12) return "Morning ops";
  if (hour < 17) return "Afternoon ops";
  return "Evening handover";
}

function formatWhen(iso: string) {
  try {
    return new Intl.DateTimeFormat("en-ZA", {
      timeZone: "Africa/Johannesburg",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return "—";
  }
}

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
  const productById = useMemo(() => new Map(store.products.map((p) => [p.id, p])), [store.products]);
  const lowBatches = stock.filter((b) => b.qtyOnHand < 20);
  const openOrders = store.orders.filter(
    (o) => (siteScope === "ALL" || o.site === siteScope) && o.status !== "dispatched",
  );
  const unmapped = store.unmapped.filter((u) => siteScope === "ALL" || isSiteInScope(siteScope, u.site));
  const shortPending = store.orders.filter(
    (o) => (siteScope === "ALL" || o.site === siteScope) && o.status === "short_pending",
  );
  const movements = store.movements
    .filter((m) => siteScope === "ALL" || m.site === siteScope)
    .slice(0, 8);
  const pendingHandovers = comms.pendingHandover(siteScope === "ALL" ? "ALL" : siteScope);
  const pinnedAnnouncements = admin.announcements
    .filter((a) => a.site === "ALL" || siteScope === "ALL" || a.site === siteScope)
    .slice(0, 4);
  const activeSchools = store.schools.filter(
    (s) => s.status === "active" && (siteScope === "ALL" || s.site === siteScope),
  ).length;
  const openReceiving = store.receiving.filter(
    (r) => (siteScope === "ALL" || r.site === siteScope) && r.status !== "posted",
  ).length;
  const urgency = shortPending.length + unmapped.length + pendingHandovers.length;
  const siteLabel = siteScope === "ALL" ? "All warehouses" : SITE_NAMES[siteScope];

  const watchLines = useMemo(() => {
    const source = lowBatches.length > 0 ? lowBatches : stock;
    return [...source]
      .sort((a, b) => a.qtyOnHand - b.qtyOnHand)
      .slice(0, 6)
      .map((batch) => {
        const product = productById.get(batch.productId);
        const reorder = product?.reorderBySite?.[batch.site] ?? 40;
        const pct = Math.max(4, Math.min(100, (batch.qtyOnHand / Math.max(reorder, 1)) * 100));
        return {
          id: batch.id,
          name: product?.name ?? "Unknown product",
          site: batch.site,
          qty: batch.qtyOnHand,
          pct,
          warn: batch.qtyOnHand < reorder * 0.5,
        };
      });
  }, [lowBatches, productById, stock]);

  const attention = [
    {
      key: "shorts",
      count: shortPending.length,
      title: "Short picks waiting",
      detail: "Approve or reallocate before trucks leave",
      to: "/picking" as const,
      icon: TriangleAlert,
      tone: "warning" as const,
    },
    {
      key: "barcodes",
      count: unmapped.length,
      title: "Unmapped barcodes",
      detail: "Link scans so receiving can post cleanly",
      to: "/receiving" as const,
      icon: ScanBarcode,
      tone: "info" as const,
    },
    {
      key: "orders",
      count: openOrders.length,
      title: "Open school orders",
      detail: "Pick, pack, and clear the dispatch board",
      to: "/picking" as const,
      icon: PackageOpen,
      tone: "positive" as const,
    },
    {
      key: "receiving",
      count: openReceiving,
      title: "Open GRNs",
      detail: "Finish in-progress deliveries",
      to: "/receiving" as const,
      icon: ArrowDownToLine,
      tone: "info" as const,
    },
  ];

  return (
    <div className="depot-stagger space-y-3">
      <section className="depot-console-hero relative p-4 sm:p-5">
        <div className="relative z-[1] flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <p className="depot-chip bg-white/10 text-white border-white/20">
              <span className="h-1.5 w-1.5 rounded-full bg-depot-cta" aria-hidden />
              {shiftLabel()} · live
            </p>
            <h2 className="mt-3 text-xl font-semibold tracking-tight sm:text-2xl">
              {session.profile.full_name.split(" ")[0]}, here is {siteLabel}
            </h2>
            <p className="mt-1 max-w-xl text-sm text-white/70">
              {urgency > 0
                ? `${urgency} item${urgency === 1 ? "" : "s"} need action before the next truck cycle.`
                : "No blockers queued — keep stock moving and handovers current."}
            </p>
          </div>
          <div className="grid grid-cols-3 gap-2 sm:gap-3">
            {[
              { label: "Open orders", value: openOrders.length },
              { label: "Active schools", value: activeSchools },
              { label: "Low batches", value: lowBatches.length },
            ].map((stat) => (
              <div
                key={stat.label}
                className="min-w-[5.5rem] rounded-lg border border-white/15 bg-white/8 px-3 py-2 backdrop-blur-sm"
              >
                <p className="text-[10px] uppercase tracking-wide text-white/55">{stat.label}</p>
                <p className="mt-1 depot-mono text-lg font-semibold tabular-nums">{stat.value}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {pendingHandovers.length > 0 && (
        <section className="glass-panel space-y-2 rounded-xl border-depot-warning/40 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <p className="depot-section-label !text-depot-warning">Shift handovers pending</p>
            <span className="depot-mono text-xs text-depot-warning">{pendingHandovers.length}</span>
          </div>
          {pendingHandovers.map((h) => (
            <div key={h.id} className="depot-attention-item">
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-semibold">
                  {h.site} · from {h.fromName}
                </p>
                <p className="mt-0.5 text-[12px] text-muted-foreground">{h.body}</p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="cta"
                onClick={() => {
                  comms.acknowledgeHandover(actor, h.id);
                  toast.success("Handover acknowledged");
                }}
              >
                Ack
              </Button>
            </div>
          ))}
        </section>
      )}

      <div className="depot-bento">
        <section className="depot-span-7 glass-panel rounded-xl p-3.5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div>
              <p className="depot-section-label">Action queue</p>
              <h3 className="text-sm font-semibold tracking-tight">Needs your attention</h3>
            </div>
            <Warehouse className="h-4 w-4 text-muted-foreground" aria-hidden />
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {attention.map((item) => {
              const Icon = item.icon;
              return (
                <Link key={item.key} to={item.to} className="depot-attention-item cursor-pointer">
                  <span
                    className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md ${
                      item.tone === "warning"
                        ? "bg-depot-warning-soft text-depot-warning"
                        : item.tone === "positive"
                          ? "bg-depot-positive-soft text-depot-positive"
                          : "bg-depot-info-soft text-depot-info"
                    }`}
                  >
                    <Icon className="h-4 w-4" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="text-[13px] font-semibold">{item.title}</span>
                      <span className="depot-mono text-base font-semibold tabular-nums">{item.count}</span>
                    </span>
                    <span className="mt-0.5 block text-[11px] text-muted-foreground">{item.detail}</span>
                  </span>
                  <ArrowUpRight className="mt-1 h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />
                </Link>
              );
            })}
          </div>
        </section>

        <section className="depot-span-5 flex flex-col gap-3">
          <div className="glass-panel grid flex-1 grid-cols-2 gap-px overflow-hidden rounded-xl border border-border/70 bg-border/40">
            {[
              { label: "Batch lines", value: stock.length, hint: "on hand", to: "/stock" as const, icon: Boxes },
              {
                label: "Movements",
                value: movements.length,
                hint: "recent",
                to: "/stock" as const,
                icon: Activity,
              },
              {
                label: "Watch list",
                value: lowBatches.length,
                hint: "below 20",
                to: "/stock" as const,
                icon: TriangleAlert,
              },
              {
                label: "Unmapped",
                value: unmapped.length,
                hint: "barcodes",
                to: "/receiving" as const,
                icon: ScanBarcode,
              },
            ].map((card) => {
              const Icon = card.icon;
              return (
                <Link
                  key={card.label}
                  to={card.to}
                  className="group flex min-h-[96px] flex-col justify-between bg-background/55 p-3.5 transition-colors hover:bg-depot-cta-soft/50"
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                      {card.label}
                    </span>
                    <Icon className="h-3.5 w-3.5 text-muted-foreground transition-colors group-hover:text-depot-cta" />
                  </span>
                  <span>
                    <span className="depot-mono block text-2xl font-semibold tracking-tight tabular-nums">
                      {card.value}
                    </span>
                    <span className="text-[11px] text-muted-foreground">{card.hint}</span>
                  </span>
                </Link>
              );
            })}
          </div>
        </section>

        <section className="depot-span-7 glass-table overflow-hidden rounded-xl">
          <div className="flex items-center justify-between border-b border-border/70 px-3.5 py-2.5">
            <div>
              <p className="depot-section-label">Dispatch board</p>
              <h3 className="text-sm font-semibold">Open school orders</h3>
            </div>
            <Link to="/picking" className="inline-flex items-center gap-1 text-[12px] font-semibold text-depot-cta hover:underline">
              Open picking <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          {openOrders.length === 0 ? (
            <div className="space-y-3 p-5">
              <p className="text-[13px] text-muted-foreground">
                No open orders for this scope. Generate from Dispatch / Picking when schools are ready.
              </p>
              <Button asChild size="sm" variant="cta">
                <Link to="/picking">Go to picking</Link>
              </Button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] text-left text-[13px]">
                <thead>
                  <tr className="border-b border-border/70 text-[11px] uppercase tracking-wide text-muted-foreground">
                    <th className="px-3.5 py-2 font-semibold">Order</th>
                    <th className="px-3.5 py-2 font-semibold">School</th>
                    <th className="px-3.5 py-2 font-semibold">Site</th>
                    <th className="px-3.5 py-2 font-semibold">Lines</th>
                    <th className="px-3.5 py-2 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {openOrders.slice(0, 9).map((order) => (
                    <tr key={order.id} className="depot-table-row border-b border-border/50">
                      <td className="px-3.5 py-2 depot-mono font-medium">{order.number}</td>
                      <td className="px-3.5 py-2">{order.schoolName}</td>
                      <td className="px-3.5 py-2">{order.site}</td>
                      <td className="px-3.5 py-2 depot-mono tabular-nums">{order.lines.length}</td>
                      <td className="px-3.5 py-2">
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
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="depot-span-5 glass-panel flex flex-col rounded-xl p-3.5">
          <div className="mb-1 flex items-center justify-between gap-2">
            <div>
              <p className="depot-section-label">Floor activity</p>
              <h3 className="text-sm font-semibold">Recent movements</h3>
            </div>
            <Link to="/stock" className="text-[11px] font-semibold text-depot-cta hover:underline">
              Stock
            </Link>
          </div>
          <div className="mt-1 flex-1">
            {movements.length === 0 ? (
              <p className="py-6 text-[13px] text-muted-foreground">No movements logged yet for this warehouse.</p>
            ) : (
              movements.map((m) => {
                const qty = m.lines.reduce((sum, line) => sum + line.qty, 0);
                return (
                  <div key={m.id} className="depot-feed-item">
                    <span
                      className={`mt-0.5 flex h-7 w-7 items-center justify-center rounded-md text-[10px] font-bold ${
                        m.type === "IN"
                          ? "bg-depot-positive-soft text-depot-positive"
                          : m.type === "OUT"
                            ? "bg-depot-info-soft text-depot-info"
                            : "bg-muted text-muted-foreground"
                      }`}
                    >
                      {m.type}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-medium">{m.reference}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {m.site} · {m.who} · {m.lines.length} line{m.lines.length === 1 ? "" : "s"}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="depot-mono text-[12px] font-semibold tabular-nums">{qty}</p>
                      <p className="text-[10px] text-muted-foreground">{formatWhen(m.at)}</p>
                    </div>
                  </div>
                );
              })
            )}
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2 border-t border-border/60 pt-3">
            <Button asChild size="sm" variant="outline" className="justify-between">
              <Link to="/receiving">
                Receiving <ArrowDownToLine className="h-3.5 w-3.5" />
              </Link>
            </Button>
            <Button asChild size="sm" variant="cta" className="justify-between">
              <Link to="/picking">
                Picking <PackageOpen className="h-3.5 w-3.5" />
              </Link>
            </Button>
          </div>
        </section>

        <section className="depot-span-8 glass-panel rounded-xl p-3.5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div>
              <p className="depot-section-label">Inventory health</p>
              <h3 className="text-sm font-semibold">Stock watch</h3>
            </div>
            <Link to="/stock" className="text-[12px] font-semibold text-depot-cta hover:underline">
              Full stock
            </Link>
          </div>
          {watchLines.length === 0 ? (
            <p className="text-[13px] text-muted-foreground">No stock lines under the current scope yet.</p>
          ) : (
            <ul className="space-y-3">
              {watchLines.map((line) => (
                <li key={line.id}>
                  <div className="mb-1 flex items-baseline justify-between gap-3 text-[13px]">
                    <span className="min-w-0 truncate font-medium">
                      {line.name}
                      <span className="ml-2 text-[11px] font-normal text-muted-foreground">{line.site}</span>
                    </span>
                    <span className="depot-mono shrink-0 tabular-nums text-muted-foreground">{line.qty}</span>
                  </div>
                  <div className={`depot-meter ${line.warn ? "is-warn" : ""}`}>
                    <span style={{ width: `${line.pct}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="depot-span-4 flex flex-col gap-3">
          {pinnedAnnouncements.length > 0 && (
            <div className="glass-panel space-y-2 rounded-xl p-3.5">
              <p className="depot-section-label">Announcements</p>
              {pinnedAnnouncements.map((a) => (
                <div key={a.id} className="border-t border-border/50 pt-2 text-[12px] first:border-0 first:pt-0">
                  <p className="font-semibold">{a.title}</p>
                  <p className="mt-0.5 text-muted-foreground">{a.body}</p>
                </div>
              ))}
            </div>
          )}
          <div className="glass-panel flex flex-1 flex-col space-y-2.5 rounded-xl p-3.5">
            <div>
              <p className="depot-section-label">Shift notes</p>
              <h3 className="text-sm font-semibold">Post handover · {site}</h3>
            </div>
            <Input
              value={handoverBody}
              onChange={(e) => setHandoverBody(e.target.value)}
              placeholder="What the next shift needs to know…"
            />
            <Button
              type="button"
              variant="cta"
              className="mt-auto"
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
          </div>
        </section>
      </div>
    </div>
  );
}
