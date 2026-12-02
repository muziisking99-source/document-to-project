import { useMemo, useState } from "react";
import { toast } from "sonner";

import { AdminTabs } from "@/components/depot/admin-tabs";
import { useDepotShell } from "@/components/depot/app-shell";
import { CommentThread } from "@/components/depot/comment-thread";
import { StatusPill } from "@/components/depot/status-pill";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAdminStore } from "@/hooks/use-admin-store";
import { useWarehouseStore } from "@/hooks/use-warehouse-store";
import { useDepotAuth } from "@/lib/depot-auth-context";
import { adminActorFromSession } from "@/lib/depot-admin/store";
import { VirtualList } from "@/lib/depot-perf/virtual-list";
import { actorFromSession } from "@/lib/depot-warehouse/store";
import type { SiteCode } from "@/lib/depot-demo-data";

export function AdminProductsPage() {
  const session = useDepotAuth();
  const { siteScope, role } = useDepotShell();
  const warehouse = useWarehouseStore();
  const admin = useAdminStore();
  const actor = actorFromSession(session);
  const adminActor = adminActorFromSession(session);
  const site: SiteCode = siteScope === "ALL" ? (session.profile.siteCode ?? "EL") : siteScope;
  const isOwner = role === "owner";

  const [selectedId, setSelectedId] = useState(warehouse.products[0]?.id ?? "");
  const selected = warehouse.products.find((p) => p.id === selectedId) ?? null;
  const [csv, setCsv] = useState("sku,name,category,unit,packSize,ration\nTND-NEW-01,Demo new line,Staples,bag,10,0.04");

  const barcodes = useMemo(
    () => [...warehouse.barcodeMap.entries()].filter(([, pid]) => pid === selectedId),
    [warehouse.barcodeMap, selectedId],
  );

  const unmapped = warehouse.unmapped.filter((u) => siteScope === "ALL" || u.site === siteScope);

  return (
    <div className="depot-stagger space-y-4">
      <section className="glass-panel space-y-3 rounded-2xl p-4">
        <h1 className="text-lg font-semibold">Admin · Products & barcodes</h1>
        <AdminTabs />
        <p className="text-sm text-muted-foreground">
          Shared 29-line tender catalogue. Owner edits rations/pack/VAT. Site Admins set reorder points and site disable.
        </p>
      </section>

      <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
        <section className="glass-table overflow-hidden rounded-2xl">
          <div className="border-b border-border/70 px-4 py-3 text-sm font-semibold">
            Catalogue ({warehouse.products.length})
          </div>
          <VirtualList
            items={warehouse.products}
            rowHeight={56}
            height={420}
            renderRow={(p) => (
              <button
                type="button"
                className={`flex h-14 w-full items-center justify-between gap-2 border-b border-border/60 px-4 text-left text-sm ${
                  selectedId === p.id ? "bg-accent/50" : ""
                }`}
                onClick={() => setSelectedId(p.id)}
              >
                <span className="min-w-0">
                  <span className="block truncate font-medium">{p.name}</span>
                  <span className="text-muted-foreground">
                    {p.sku} · reorder {p.reorderBySite[site]}
                  </span>
                </span>
                {p.disabledAtSite[site] && <StatusPill tone="muted" label="off here" />}
              </button>
            )}
          />
        </section>

        <section key={selected?.id ?? "no-product"} className="glass-panel depot-panel-in space-y-3 rounded-2xl p-4">
          {selected ? (
            <>
              <h2 className="text-sm font-semibold">{selected.name}</h2>
              <p className="text-sm text-muted-foreground">
                {selected.category} · {selected.unit} · pack {selected.packSize} · VAT {selected.vatStatus}
              </p>
              {isOwner && (
                <label>
                  <span className="depot-field-label">Ration / learner / day</span>
                  <Input
                    type="number"
                    step="0.001"
                    value={selected.rationPerLearnerPerDay}
                    onChange={(e) =>
                      warehouse.updateSharedProduct(actor, selected.id, {
                        rationPerLearnerPerDay: Number(e.target.value),
                      })
                    }
                  />
                </label>
              )}
              <label>
                <span className="depot-field-label">Reorder · {site}</span>
                <Input
                  type="number"
                  value={selected.reorderBySite[site]}
                  onChange={(e) => warehouse.setProductReorder(actor, selected.id, site, Number(e.target.value))}
                />
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={selected.disabledAtSite[site]}
                  onChange={(e) => warehouse.setProductDisabledAtSite(actor, selected.id, site, e.target.checked)}
                />
                Disabled at {site}
              </label>
              <div>
                <p className="depot-field-label">Barcodes</p>
                <ul className="mt-1 space-y-1 text-sm">
                  {barcodes.map(([code]) => (
                    <li key={code} className="flex items-center justify-between gap-2">
                      <code>{code}</code>
                      {(role === "owner" || role === "site_admin") && (
                        <Button type="button" size="sm" variant="ghost" onClick={() => warehouse.unmapBarcode(actor, code)}>
                          Unmap
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">Select a product</p>
          )}
        </section>
      </div>

      <section className="glass-table overflow-hidden rounded-2xl">
        <div className="border-b border-border/70 px-4 py-3 text-sm font-semibold">Unmapped barcode queue</div>
        <ul className="divide-y divide-border/60">
          {unmapped.map((u) => (
            <li key={u.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
              <div>
                <p className="font-medium">{u.code}</p>
                <p className="text-muted-foreground">
                  {u.receipt} · {u.site}
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  try {
                    warehouse.mapUnmappedBarcode(actor, u.id, selectedId || warehouse.products[0]!.id);
                    toast.success("Barcode mapped");
                  } catch (error) {
                    toast.error(error instanceof Error ? error.message : "Map failed");
                  }
                }}
              >
                Map to selected
              </Button>
            </li>
          ))}
          {unmapped.length === 0 && <li className="px-4 py-6 text-sm text-muted-foreground">Queue empty.</li>}
        </ul>
      </section>

      {selected && <CommentThread recordType="product" recordId={selected.id} site={null} />}

      {isOwner && (
        <section className="glass-panel space-y-3 rounded-2xl p-4">
          <h2 className="text-sm font-semibold">Import tender CSV</h2>
          <textarea
            className="min-h-24 w-full rounded-md border border-input bg-background p-3 font-mono text-sm"
            value={csv}
            onChange={(e) => setCsv(e.target.value)}
          />
          <Button
            type="button"
            onClick={() => {
              try {
                const result = warehouse.importProductsCsv(actor, csv);
                admin.recordImport(adminActor, {
                  kind: "products",
                  added: result.added,
                  errors: result.errors.length,
                  errorRows: result.errors,
                });
                toast.success(`Added ${result.added}, ${result.errors.length} errors`);
              } catch (error) {
                toast.error(error instanceof Error ? error.message : "Import failed");
              }
            }}
          >
            Import CSV
          </Button>
        </section>
      )}
    </div>
  );
}
