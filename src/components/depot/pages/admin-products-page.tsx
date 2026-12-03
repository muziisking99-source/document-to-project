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

type Mode = "catalogue" | "barcodes" | "import";
type ImportStep = "paste" | "review" | "result";

const MODES: { id: Mode; label: string }[] = [
  { id: "catalogue", label: "1. Catalogue" },
  { id: "barcodes", label: "2. Barcodes" },
  { id: "import", label: "3. Import CSV" },
];

const IMPORT_STEPS: { id: ImportStep; label: string }[] = [
  { id: "paste", label: "Paste CSV" },
  { id: "review", label: "Review" },
  { id: "result", label: "Result" },
];

const DEFAULT_CSV = "sku,name,category,unit,packSize,ration\nTND-NEW-01,Demo new line,Staples,bag,10,0.04";

function errMsg(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

export function AdminProductsPage() {
  const session = useDepotAuth();
  const { siteScope, role } = useDepotShell();
  const warehouse = useWarehouseStore();
  const admin = useAdminStore();
  const actor = actorFromSession(session);
  const adminActor = adminActorFromSession(session);
  const site: SiteCode = siteScope === "ALL" ? (session.profile.siteCode ?? "EL") : siteScope;
  const isOwner = role === "owner";
  const canSiteEdit = role === "owner" || role === "site_admin";

  const [mode, setMode] = useState<Mode>("catalogue");
  const [selectedId, setSelectedId] = useState(warehouse.products[0]?.id ?? "");
  const [catalogueQuery, setCatalogueQuery] = useState("");
  const selected = warehouse.products.find((p) => p.id === selectedId) ?? null;

  // Barcode flow
  const [pickedUnmappedId, setPickedUnmappedId] = useState("");
  const [productQuery, setProductQuery] = useState("");

  // CSV flow
  const [csv, setCsv] = useState(DEFAULT_CSV);
  const [importStep, setImportStep] = useState<ImportStep>("paste");
  const [importResult, setImportResult] = useState<{ added: number; errors: string[] } | null>(null);

  const unmapped = useMemo(
    () => warehouse.unmapped.filter((u) => siteScope === "ALL" || u.site === siteScope),
    [warehouse.unmapped, siteScope],
  );
  const pickedUnmapped = unmapped.find((u) => u.id === pickedUnmappedId) ?? null;

  const filteredCatalogue = useMemo(() => {
    const q = catalogueQuery.trim().toLowerCase();
    if (!q) return warehouse.products;
    return warehouse.products.filter(
      (p) => p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q) || p.category.toLowerCase().includes(q),
    );
  }, [warehouse.products, catalogueQuery]);

  const filteredPickList = useMemo(() => {
    const q = productQuery.trim().toLowerCase();
    if (!q) return warehouse.products;
    return warehouse.products.filter((p) => p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q));
  }, [warehouse.products, productQuery]);

  const mappedForSelected = useMemo(
    () => [...warehouse.barcodeMap.entries()].filter(([, pid]) => pid === selectedId),
    [warehouse.barcodeMap, selectedId],
  );

  const csvRowCount = Math.max(0, csv.split(/\r?\n/).filter((l) => l.trim()).length - 1);
  const disabledHereCount = warehouse.products.filter((p) => p.disabledAtSite[site]).length;

  function mapBarcode() {
    if (!pickedUnmapped || !selected) return;
    try {
      warehouse.mapUnmappedBarcode(actor, pickedUnmapped.id, selected.id);
      toast.success(`Mapped ${pickedUnmapped.code} to ${selected.name}`);
      setPickedUnmappedId("");
    } catch (error) {
      toast.error(errMsg(error, "Map failed"));
    }
  }

  function runImport() {
    try {
      const result = warehouse.importProductsCsv(actor, csv);
      admin.recordImport(adminActor, {
        kind: "products",
        added: result.added,
        errors: result.errors.length,
        errorRows: result.errors,
      });
      setImportResult({ added: result.added, errors: result.errors });
      setImportStep("result");
      toast.success(`Added ${result.added}, ${result.errors.length} errors`);
    } catch (error) {
      toast.error(errMsg(error, "Import failed"));
    }
  }

  return (
    <div className="depot-stagger space-y-4 pb-28">
      <section className="glass-panel rounded-xl p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-3">
            <h1 className="text-lg font-semibold">Admin · Products & barcodes</h1>
            <AdminTabs />
            <p className="text-sm text-muted-foreground">
              Shared 29-line tender catalogue. Owner edits rations/pack/VAT. Site Admins set reorder points and site
              disable.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-sm">
            <StatusPill tone="muted" label={`${warehouse.products.length} products`} />
            <StatusPill tone={disabledHereCount ? "warning" : "muted"} label={`${disabledHereCount} off at ${site}`} />
            <StatusPill tone={unmapped.length ? "warning" : "muted"} label={`${unmapped.length} unmapped`} />
          </div>
        </div>

        <ol className="mt-4 flex flex-wrap gap-2">
          {MODES.map((m) => (
            <li key={m.id}>
              <button
                type="button"
                className={`inline-flex rounded-full border px-3 py-1 text-xs font-medium ${
                  mode === m.id
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border/60 text-muted-foreground hover:border-border hover:text-foreground"
                }`}
                onClick={() => setMode(m.id)}
              >
                {m.label}
                {m.id === "barcodes" && unmapped.length > 0 ? ` (${unmapped.length})` : ""}
              </button>
            </li>
          ))}
        </ol>
      </section>

      {mode === "catalogue" && (
        <>
          <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
            <section className="glass-table overflow-hidden rounded-xl">
              <div className="space-y-2 border-b border-border/70 px-4 py-3">
                <div className="text-sm font-semibold">
                  Catalogue ({filteredCatalogue.length}
                  {filteredCatalogue.length !== warehouse.products.length ? ` of ${warehouse.products.length}` : ""})
                </div>
                <Input
                  className="h-9"
                  placeholder="Search name, SKU, category…"
                  value={catalogueQuery}
                  onChange={(e) => setCatalogueQuery(e.target.value)}
                />
              </div>
              {filteredCatalogue.length === 0 ? (
                <p className="px-4 py-6 text-sm text-muted-foreground">No products match.</p>
              ) : (
                <VirtualList
                  items={filteredCatalogue}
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
              )}
            </section>

            {selected ? (
              <ProductDetail
                key={`${selected.id}-${site}`}
                productId={selected.id}
                site={site}
                isOwner={isOwner}
                canSiteEdit={canSiteEdit}
                onOpenBarcodes={() => setMode("barcodes")}
              />
            ) : (
              <section className="glass-panel rounded-xl p-4">
                <p className="text-sm text-muted-foreground">Select a product to edit.</p>
              </section>
            )}
          </div>

          {selected && <CommentThread recordType="product" recordId={selected.id} site={null} />}
        </>
      )}

      {mode === "barcodes" && (
        <>
          <ol className="flex flex-wrap gap-2 px-1">
            {["Pick unmapped code", "Pick product", "Confirm map"].map((label, i) => {
              const current = !pickedUnmapped ? 0 : !selected ? 1 : 2;
              const active = i === current;
              const passed = i < current;
              return (
                <li key={label}>
                  <span
                    className={`inline-flex rounded-full border px-3 py-1 text-xs font-medium ${
                      active
                        ? "border-primary bg-primary/10 text-primary"
                        : passed
                          ? "border-border bg-muted/60 text-foreground"
                          : "border-border/60 text-muted-foreground"
                    }`}
                  >
                    {i + 1}. {label}
                  </span>
                </li>
              );
            })}
          </ol>

          <div className="grid gap-4 lg:grid-cols-2">
            <section className="glass-table overflow-hidden rounded-xl">
              <div className="border-b border-border/70 px-4 py-3 text-sm font-semibold">
                Unmapped barcode queue ({unmapped.length})
              </div>
              <ul className="max-h-[420px] divide-y divide-border/60 overflow-auto">
                {unmapped.map((u) => (
                  <li key={u.id}>
                    <button
                      type="button"
                      className={`flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-sm ${
                        pickedUnmappedId === u.id ? "bg-accent/50" : ""
                      }`}
                      onClick={() => setPickedUnmappedId(u.id)}
                    >
                      <span>
                        <span className="block font-medium">{u.code}</span>
                        <span className="text-muted-foreground">
                          {u.receipt} · {u.site}
                        </span>
                      </span>
                      {pickedUnmappedId === u.id && <StatusPill tone="pending" label="selected" />}
                    </button>
                  </li>
                ))}
                {unmapped.length === 0 && <li className="px-4 py-6 text-sm text-muted-foreground">Queue empty.</li>}
              </ul>
            </section>

            <section className="glass-table overflow-hidden rounded-xl">
              <div className="space-y-2 border-b border-border/70 px-4 py-3">
                <div className="text-sm font-semibold">Product</div>
                <Input
                  className="h-9"
                  placeholder="Search name or SKU…"
                  value={productQuery}
                  onChange={(e) => setProductQuery(e.target.value)}
                />
              </div>
              {filteredPickList.length === 0 ? (
                <p className="px-4 py-6 text-sm text-muted-foreground">No products match.</p>
              ) : (
                <VirtualList
                  items={filteredPickList}
                  rowHeight={52}
                  height={340}
                  renderRow={(p) => (
                    <button
                      type="button"
                      className={`flex h-[52px] w-full items-center justify-between gap-2 border-b border-border/60 px-4 text-left text-sm ${
                        selectedId === p.id ? "bg-accent/50" : ""
                      }`}
                      onClick={() => setSelectedId(p.id)}
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{p.name}</span>
                        <span className="text-muted-foreground">{p.sku}</span>
                      </span>
                    </button>
                  )}
                />
              )}
            </section>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <section className="glass-panel depot-panel-in space-y-3 rounded-xl p-4">
              <h2 className="text-sm font-semibold">Confirm mapping</h2>
              {pickedUnmapped && selected ? (
                <>
                  <dl className="space-y-2 text-sm">
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">Barcode</dt>
                      <dd className="font-medium">{pickedUnmapped.code}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">Seen at</dt>
                      <dd>
                        {pickedUnmapped.receipt} · {pickedUnmapped.site}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">Map to</dt>
                      <dd className="text-right font-medium">
                        {selected.name} <span className="text-muted-foreground">({selected.sku})</span>
                      </dd>
                    </div>
                  </dl>
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" variant="outline" onClick={() => setPickedUnmappedId("")}>
                      Clear
                    </Button>
                    <Button type="button" onClick={mapBarcode}>
                      Map barcode
                    </Button>
                  </div>
                </>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Pick an unmapped code on the left, then a product on the right.
                </p>
              )}
            </section>

            <section className="glass-panel space-y-3 rounded-xl p-4">
              <h2 className="text-sm font-semibold">Mapped barcodes{selected ? ` · ${selected.name}` : ""}</h2>
              {mappedForSelected.length === 0 ? (
                <p className="text-sm text-muted-foreground">No barcodes mapped to this product yet.</p>
              ) : (
                <ul className="space-y-1 text-sm">
                  {mappedForSelected.map(([code]) => (
                    <li key={code} className="flex items-center justify-between gap-2">
                      <code>{code}</code>
                      {canSiteEdit && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            try {
                              warehouse.unmapBarcode(actor, code);
                              toast.success("Barcode unmapped");
                            } catch (error) {
                              toast.error(errMsg(error, "Unmap failed"));
                            }
                          }}
                        >
                          Unmap
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </>
      )}

      {mode === "import" && (
        <>
          {!isOwner ? (
            <section className="glass-panel rounded-xl p-4 text-sm text-muted-foreground">
              Only the Owner imports the shared tender catalogue.
            </section>
          ) : (
            <>
              <ol className="flex flex-wrap gap-2 px-1">
                {IMPORT_STEPS.map((s, idx) => {
                  const current = IMPORT_STEPS.findIndex((x) => x.id === importStep);
                  const active = s.id === importStep;
                  const passed = idx < current;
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

              {importStep === "paste" && (
                <section className="glass-panel space-y-3 rounded-xl p-4">
                  <h2 className="text-sm font-semibold">Import tender CSV</h2>
                  <p className="text-sm text-muted-foreground">
                    Header row first: sku, name, category, unit, packSize, ration. Duplicate SKUs or names are not
                    overwritten.
                  </p>
                  <textarea
                    className="min-h-32 w-full rounded-md border border-input bg-background p-3 font-mono text-sm"
                    value={csv}
                    onChange={(e) => setCsv(e.target.value)}
                  />
                  <Button type="button" disabled={csvRowCount === 0} onClick={() => setImportStep("review")}>
                    Review
                  </Button>
                </section>
              )}

              {importStep === "review" && (
                <section className="glass-panel depot-panel-in space-y-3 rounded-xl p-4">
                  <h2 className="text-sm font-semibold">Review import</h2>
                  <p className="text-sm">
                    <StatusPill tone="pending" label={`${csvRowCount} data row${csvRowCount === 1 ? "" : "s"}`} />
                  </p>
                  <pre className="max-h-48 overflow-auto rounded-md border border-border/70 bg-muted/40 p-3 text-xs">
                    {csv}
                  </pre>
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" variant="outline" onClick={() => setImportStep("paste")}>
                      Back
                    </Button>
                    <Button type="button" onClick={runImport}>
                      Import CSV
                    </Button>
                  </div>
                </section>
              )}

              {importStep === "result" && importResult && (
                <section className="glass-panel depot-panel-in space-y-3 rounded-xl p-4">
                  <h2 className="text-sm font-semibold">Import result</h2>
                  <div className="flex flex-wrap gap-2">
                    <StatusPill tone="success" label={`${importResult.added} added`} />
                    <StatusPill
                      tone={importResult.errors.length ? "danger" : "muted"}
                      label={`${importResult.errors.length} errors`}
                    />
                  </div>
                  {importResult.errors.length > 0 && (
                    <ul className="max-h-48 space-y-1 overflow-auto text-sm text-muted-foreground">
                      {importResult.errors.map((e, i) => (
                        <li key={i}>{e}</li>
                      ))}
                    </ul>
                  )}
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        setCsv(DEFAULT_CSV);
                        setImportResult(null);
                        setImportStep("paste");
                      }}
                    >
                      Import another
                    </Button>
                    <Button type="button" onClick={() => setMode("catalogue")}>
                      Back to catalogue
                    </Button>
                  </div>
                </section>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}

function ProductDetail({
  productId,
  site,
  isOwner,
  canSiteEdit,
  onOpenBarcodes,
}: {
  productId: string;
  site: SiteCode;
  isOwner: boolean;
  canSiteEdit: boolean;
  onOpenBarcodes: () => void;
}) {
  const session = useDepotAuth();
  const warehouse = useWarehouseStore();
  const actor = actorFromSession(session);
  const product = warehouse.products.find((p) => p.id === productId);

  const [ration, setRation] = useState(String(product?.rationPerLearnerPerDay ?? ""));
  const [reorder, setReorder] = useState(String(product?.reorderBySite[site] ?? ""));

  if (!product) return null;

  const barcodeCount = [...warehouse.barcodeMap.values()].filter((pid) => pid === product.id).length;

  return (
    <section className="glass-panel depot-panel-in space-y-3 rounded-xl p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold">{product.name}</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {product.category} · {product.unit} · pack {product.packSize} · VAT {product.vatStatus}
          </p>
        </div>
        <StatusPill
          tone={product.disabledAtSite[site] ? "muted" : "success"}
          label={product.disabledAtSite[site] ? `off at ${site}` : `on at ${site}`}
        />
      </div>

      {isOwner && (
        <div className="space-y-2 rounded-lg border border-border/70 p-3">
          <label className="block">
            <span className="depot-field-label">Ration / learner / day (shared)</span>
            <Input type="number" step="0.001" value={ration} onChange={(e) => setRation(e.target.value)} />
          </label>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={ration.trim() === "" || Number(ration) === product.rationPerLearnerPerDay}
            onClick={() => {
              try {
                warehouse.updateSharedProduct(actor, product.id, { rationPerLearnerPerDay: Number(ration) });
                toast.success("Ration saved");
              } catch (error) {
                toast.error(errMsg(error, "Save failed"));
              }
            }}
          >
            Save ration
          </Button>
        </div>
      )}

      <div className="space-y-2 rounded-lg border border-border/70 p-3">
        <label className="block">
          <span className="depot-field-label">Reorder · {site}</span>
          <Input type="number" value={reorder} disabled={!canSiteEdit} onChange={(e) => setReorder(e.target.value)} />
        </label>
        {canSiteEdit ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={reorder.trim() === "" || Number(reorder) === product.reorderBySite[site]}
            onClick={() => {
              try {
                warehouse.setProductReorder(actor, product.id, site, Number(reorder));
                toast.success("Reorder point saved");
              } catch (error) {
                toast.error(errMsg(error, "Save failed"));
              }
            }}
          >
            Save reorder
          </Button>
        ) : (
          <p className="text-xs text-muted-foreground">Owner or Site Admin sets reorder points.</p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={!canSiteEdit}
          onClick={() => {
            try {
              warehouse.setProductDisabledAtSite(actor, product.id, site, !product.disabledAtSite[site]);
              toast.success(product.disabledAtSite[site] ? `Enabled at ${site}` : `Disabled at ${site}`);
            } catch (error) {
              toast.error(errMsg(error, "Update failed"));
            }
          }}
        >
          {product.disabledAtSite[site] ? `Enable at ${site}` : `Disable at ${site}`}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onOpenBarcodes}>
          Barcodes ({barcodeCount})
        </Button>
      </div>
    </section>
  );
}

