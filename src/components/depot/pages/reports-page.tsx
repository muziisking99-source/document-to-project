import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { useDepotShell } from "@/components/depot/app-shell";
import { StatusPill } from "@/components/depot/status-pill";
import { Button } from "@/components/ui/button";
import { useAccountingStore } from "@/hooks/use-accounting-store";
import { useOpsStore } from "@/hooks/use-ops-store";
import { useWarehouseStore } from "@/hooks/use-warehouse-store";
import { VirtualList } from "@/lib/depot-perf/virtual-list";
import type { SiteCode } from "@/lib/depot-demo-data";

const ProfitChart = lazy(() => import("@/components/depot/profit-chart").then((m) => ({ default: m.ProfitChart })));

type ReportId = "profit" | "stock" | "ageing" | "vat" | "jobs";

const REPORTS: { id: ReportId; label: string; blurb: string }[] = [
  { id: "profit", label: "1. Profitability", blurb: "Cost to feed vs DOE income per school" },
  { id: "stock", label: "2. Stock valuation", blurb: "On-hand batches × FIFO unit cost" },
  { id: "ageing", label: "3. Ageing", blurb: "Creditor and DOE debtor balances" },
  { id: "vat", label: "4. VAT201", blurb: "Input VAT for the selected period" },
  { id: "jobs", label: "5. Jobs & cache", blurb: "Background work and cache freshness" },
];

function downloadCsv(filename: string, header: string, rows: string[]) {
  const blob = new Blob([header + rows.join("\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function money(n: number) {
  return `R${n.toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
}

export function ReportsPage() {
  const { siteScope } = useDepotShell();
  const ops = useOpsStore();
  const warehouse = useWarehouseStore();
  const accounting = useAccountingStore();
  const site: SiteCode | "ALL" = siteScope;

  const [report, setReport] = useState<ReportId>("profit");
  const [vatPeriod, setVatPeriod] = useState(() => {
    const p = accounting.periods[accounting.periods.length - 1];
    return p ? `${p.year}-${String(p.month).padStart(2, "0")}` : "2026-03";
  });

  useEffect(() => {
    if (report === "profit" && ops.precomputedProfit.length === 0) {
      ops.computeProfitability();
      ops.touchCache("schools");
    }
  }, [report]);

  const profit = useMemo(() => {
    if (report !== "profit") return null;
    return ops.profitabilityBySite(site);
  }, [ops, site, report, ops.precomputedProfit.length]);

  const stockRows = useMemo(() => {
    const batches = warehouse.stockForSite(site).filter((b) => b.qtyOnHand > 0);
    return batches
      .map((b) => ({
        product: b.product.name,
        sku: b.product.sku,
        site: b.site,
        batchCode: b.batchCode,
        expiryDate: b.expiryDate,
        qtyOnHand: b.qtyOnHand,
        unitCost: b.unitCost,
        value: b.qtyOnHand * b.unitCost,
      }))
      .sort((a, b) => b.value - a.value);
  }, [warehouse, site, warehouse.batches, warehouse.products]);

  const stockTotal = useMemo(() => stockRows.reduce((s, r) => s + r.value, 0), [stockRows]);

  const creditors = useMemo(() => accounting.creditorAgeing(), [accounting, accounting.invoices, accounting.suppliers]);
  const debtors = useMemo(() => accounting.debtorAgeing(), [accounting, accounting.doeClaims]);
  const creditorTotal = creditors.reduce((s, r) => s + r.total, 0);
  const debtorTotal = debtors.reduce((s, r) => s + r.total, 0);

  const vat = useMemo(() => accounting.vat201(vatPeriod), [accounting, vatPeriod, accounting.invoices]);

  const activeBlurb = REPORTS.find((r) => r.id === report)?.blurb ?? "";

  return (
    <div className="depot-stagger space-y-4 pb-28">
      <section className="glass-panel rounded-xl p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold tracking-tight">Reports</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Pick a report, review the numbers for {site === "ALL" ? "both sites" : site}, then export CSV when you
              need it.
            </p>
          </div>
          <StatusPill tone="muted" label={site === "ALL" ? "All sites" : site} />
        </div>

        <ol className="mt-4 flex flex-wrap gap-2">
          {REPORTS.map((r) => (
            <li key={r.id}>
              <button
                type="button"
                className={`inline-flex rounded-full border px-3 py-1 text-xs font-medium ${
                  report === r.id
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border/60 text-muted-foreground hover:border-border hover:text-foreground"
                }`}
                onClick={() => setReport(r.id)}
              >
                {r.label}
              </button>
            </li>
          ))}
        </ol>
        <p className="mt-3 text-sm text-muted-foreground">{activeBlurb}</p>
      </section>

      {report === "profit" && (
        <>
          <section className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-muted-foreground">
              FIFO food cost + delivery vs Department income. Heavy numbers are pre-computed.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  ops.computeProfitability();
                  ops.touchCache("schools");
                  toast.success("Profitability refreshed");
                }}
              >
                Refresh
              </Button>
              {profit && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    downloadCsv(
                      `depot-profitability-${site}.csv`,
                      "School,Site,FoodCost,Delivery,DOEIncome,Margin,MarginPct\n",
                      profit.schools.map(
                        (r) =>
                          `"${r.schoolName}",${r.site},${r.foodCost},${r.deliveryCost},${r.departmentIncome},${r.margin},${(r.marginPct * 100).toFixed(1)}`,
                      ),
                    );
                    toast.success("CSV downloaded");
                  }}
                >
                  Export CSV
                </Button>
              )}
            </div>
          </section>

          {profit && (
            <>
              <section className="grid gap-4 sm:grid-cols-4">
                {[
                  { label: "Food cost", value: profit.foodCost },
                  { label: "Delivery", value: profit.deliveryCost },
                  { label: "DOE income", value: profit.departmentIncome },
                  { label: "Margin", value: profit.margin },
                ].map((card) => (
                  <div key={card.label} className="glass-panel rounded-xl p-4">
                    <p className="text-xs text-muted-foreground">{card.label}</p>
                    <p className="mt-1 text-2xl font-bold">{money(card.value)}</p>
                  </div>
                ))}
              </section>

              <Suspense fallback={<p className="text-sm text-muted-foreground">Loading chart…</p>}>
                <ProfitChart rows={profit.schools.slice(0, 8)} />
              </Suspense>

              <section className="glass-table overflow-hidden rounded-xl">
                <div className="border-b border-border/70 px-4 py-3 text-sm font-semibold">Per school</div>
                <div className="grid grid-cols-5 gap-2 border-b border-border/70 px-4 py-2 text-xs uppercase text-muted-foreground">
                  <span>School</span>
                  <span>Site</span>
                  <span>Total cost</span>
                  <span>DOE income</span>
                  <span>Margin</span>
                </div>
                <VirtualList
                  items={profit.schools}
                  rowHeight={48}
                  height={360}
                  renderRow={(row) => (
                    <div className="grid grid-cols-5 gap-2 border-b border-border/50 px-4 text-sm leading-[48px]">
                      <span className="truncate font-medium">{row.schoolName}</span>
                      <span>{row.site}</span>
                      <span>R{row.totalCost.toFixed(0)}</span>
                      <span>R{row.departmentIncome.toFixed(0)}</span>
                      <span className={row.margin >= 0 ? "text-depot-positive" : "text-depot-danger"}>
                        R{row.margin.toFixed(0)} ({(row.marginPct * 100).toFixed(0)}%)
                      </span>
                    </div>
                  )}
                />
              </section>
            </>
          )}
        </>
      )}

      {report === "stock" && (
        <>
          <section className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-2">
              <StatusPill tone="muted" label={`${stockRows.length} batches`} />
              <StatusPill tone="pending" label={`Value ${money(stockTotal)}`} />
            </div>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                downloadCsv(
                  `depot-stock-valuation-${site}.csv`,
                  "Product,SKU,Site,Batch,Expiry,Qty,UnitCost,Value\n",
                  stockRows.map(
                    (r) =>
                      `"${r.product}",${r.sku},${r.site},${r.batchCode},${r.expiryDate ?? ""},${r.qtyOnHand},${r.unitCost},${r.value.toFixed(2)}`,
                  ),
                );
                toast.success("CSV downloaded");
              }}
            >
              Export CSV
            </Button>
          </section>

          <section className="glass-panel rounded-xl p-4">
            <p className="text-sm text-muted-foreground">
              Valuation uses each batch&apos;s unit cost × qty on hand (FIFO cost basis). Zero-qty batches are
              hidden.
            </p>
            <p className="mt-3 text-2xl font-bold">{money(stockTotal)}</p>
          </section>

          <section className="glass-table overflow-hidden rounded-xl">
            <div className="border-b border-border/70 px-4 py-3 text-sm font-semibold">Batches by value</div>
            <div className="grid grid-cols-5 gap-2 border-b border-border/70 px-4 py-2 text-xs uppercase text-muted-foreground">
              <span>Product</span>
              <span>Site / batch</span>
              <span>Qty</span>
              <span>Unit cost</span>
              <span>Value</span>
            </div>
            {stockRows.length === 0 ? (
              <p className="px-4 py-6 text-sm text-muted-foreground">No on-hand stock for this scope.</p>
            ) : (
              <VirtualList
                items={stockRows}
                rowHeight={48}
                height={400}
                renderRow={(row) => (
                  <div className="grid grid-cols-5 gap-2 border-b border-border/50 px-4 text-sm leading-[48px]">
                    <span className="truncate font-medium">{row.product}</span>
                    <span className="truncate text-muted-foreground">
                      {row.site} · {row.batchCode}
                    </span>
                    <span>{row.qtyOnHand}</span>
                    <span>R{row.unitCost.toFixed(2)}</span>
                    <span className="font-medium">R{row.value.toFixed(0)}</span>
                  </div>
                )}
              />
            )}
          </section>
        </>
      )}

      {report === "ageing" && (
        <>
          <section className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-2">
              <StatusPill tone="warning" label={`Creditors ${money(creditorTotal)}`} />
              <StatusPill tone="pending" label={`Debtors ${money(debtorTotal)}`} />
            </div>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                const creditorRows = creditors.map(
                  (r) =>
                    `"${r.supplierName}",creditor,${r.current},${r.d30},${r.d60},${r.d90},${r.total}`,
                );
                const debtorRows = debtors.map(
                  (r) => `"${r.label}",debtor,${r.current},${r.d30},${r.d60},${r.d90},${r.total}`,
                );
                downloadCsv(
                  `depot-ageing-${site}.csv`,
                  "Name,Type,Current,D30,D60,D90,Total\n",
                  [...creditorRows, ...debtorRows],
                );
                toast.success("CSV downloaded");
              }}
            >
              Export CSV
            </Button>
          </section>

          <div className="grid gap-4 lg:grid-cols-2">
            <section className="glass-table rounded-xl p-4">
              <h2 className="text-sm font-semibold">Creditor ageing</h2>
              <p className="mt-1 text-sm text-muted-foreground">Unpaid supplier invoices by age bucket.</p>
              <ul className="mt-3 max-h-[420px] space-y-2 overflow-auto text-sm">
                {creditors.map((r) => (
                  <li key={r.supplierId} className="rounded-lg border border-border/70 px-3 py-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium">{r.supplierName}</span>
                      <span>R{r.total.toFixed(0)}</span>
                    </div>
                    <p className="mt-1 text-muted-foreground">
                      Current R{r.current.toFixed(0)} · 30 R{r.d30.toFixed(0)} · 60 R{r.d60.toFixed(0)} · 90+ R
                      {r.d90.toFixed(0)}
                    </p>
                  </li>
                ))}
                {creditors.length === 0 && (
                  <p className="text-muted-foreground">No open supplier invoices.</p>
                )}
              </ul>
            </section>

            <section className="glass-table rounded-xl p-4">
              <h2 className="text-sm font-semibold">DOE debtor ageing</h2>
              <p className="mt-1 text-sm text-muted-foreground">Submitted / partially paid claims outstanding.</p>
              <ul className="mt-3 max-h-[420px] space-y-2 overflow-auto text-sm">
                {debtors.map((r) => (
                  <li key={r.claimId} className="rounded-lg border border-border/70 px-3 py-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium">{r.label}</span>
                      <span>R{r.total.toFixed(0)}</span>
                    </div>
                    <p className="mt-1 text-muted-foreground">
                      Current R{r.current.toFixed(0)} · 30 R{r.d30.toFixed(0)} · 60 R{r.d60.toFixed(0)} · 90+ R
                      {r.d90.toFixed(0)}
                    </p>
                  </li>
                ))}
                {debtors.length === 0 && (
                  <p className="text-muted-foreground">No open Department claims.</p>
                )}
              </ul>
            </section>
          </div>
        </>
      )}

      {report === "vat" && (
        <>
          <section className="glass-panel rounded-xl p-4">
            <h2 className="text-sm font-semibold">VAT period</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Input VAT from supplier invoices in the period. Missing supplier VAT numbers are flagged.
            </p>
            <label className="mt-4 block max-w-xs">
              <span className="depot-field-label">Period</span>
              <select
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                value={vatPeriod}
                onChange={(e) => setVatPeriod(e.target.value)}
              >
                {accounting.periods.map((p) => {
                  const code = `${p.year}-${String(p.month).padStart(2, "0")}`;
                  return (
                    <option key={code} value={code}>
                      {code}
                      {p.locked ? " · locked" : ""}
                    </option>
                  );
                })}
              </select>
            </label>
          </section>

          <section className="grid gap-4 sm:grid-cols-4">
            {[
              { label: "Invoices", value: String(vat.invoiceCount) },
              { label: "Input VAT", value: money(vat.inputVat) },
              { label: "Output VAT", value: money(vat.outputVat) },
              { label: "Net VAT", value: money(vat.netVat) },
            ].map((card) => (
              <div key={card.label} className="glass-panel rounded-xl p-4">
                <p className="text-xs text-muted-foreground">{card.label}</p>
                <p className="mt-1 text-2xl font-bold">{card.value}</p>
              </div>
            ))}
          </section>

          {vat.missingVatFlags.length > 0 && (
            <section className="rounded-xl border border-depot-warning/30 bg-depot-warning-soft p-4 text-sm text-depot-warning">
              Suppliers missing a VAT number: {vat.missingVatFlags.join(", ")}
            </section>
          )}

          <div className="flex justify-end">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                downloadCsv(
                  `depot-vat201-${vatPeriod}.csv`,
                  "Period,InvoiceCount,InputVat,OutputVat,NetVat,MissingVatSuppliers\n",
                  [
                    `${vatPeriod},${vat.invoiceCount},${vat.inputVat},${vat.outputVat},${vat.netVat},"${vat.missingVatFlags.join("; ")}"`,
                  ],
                );
                toast.success("CSV downloaded");
              }}
            >
              Export CSV
            </Button>
          </div>
        </>
      )}

      {report === "jobs" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <section className="glass-panel rounded-xl p-4">
            <h2 className="text-sm font-semibold">Cache freshness</h2>
            <dl className="mt-4 space-y-2 text-sm">
              <div className="flex justify-between gap-2 rounded-lg border border-border/70 px-3 py-2">
                <dt className="text-muted-foreground">Products</dt>
                <dd>{ops.cache.productsAt ? new Date(ops.cache.productsAt).toLocaleString() : "cold"}</dd>
              </div>
              <div className="flex justify-between gap-2 rounded-lg border border-border/70 px-3 py-2">
                <dt className="text-muted-foreground">Schools</dt>
                <dd>{ops.cache.schoolsAt ? new Date(ops.cache.schoolsAt).toLocaleString() : "cold"}</dd>
              </div>
              <div className="flex justify-between gap-2 rounded-lg border border-border/70 px-3 py-2">
                <dt className="text-muted-foreground">Barcodes</dt>
                <dd>{ops.cache.barcodesAt ? new Date(ops.cache.barcodesAt).toLocaleString() : "cold"}</dd>
              </div>
            </dl>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button type="button" variant="outline" onClick={() => ops.touchCache("products")}>
                Touch products
              </Button>
              <Button type="button" variant="outline" onClick={() => ops.touchCache("schools")}>
                Touch schools
              </Button>
              <Button type="button" variant="outline" onClick={() => ops.touchCache("barcodes")}>
                Touch barcodes
              </Button>
            </div>
          </section>

          <section className="glass-table rounded-xl p-4">
            <h2 className="text-sm font-semibold">Background jobs</h2>
            <p className="mt-1 text-sm text-muted-foreground">PDFs, CSV imports, recon, notifications, reports.</p>
            <ul className="mt-3 max-h-[360px] space-y-2 overflow-auto text-sm">
              {ops.jobs.map((j) => (
                <li key={j.id} className="rounded-lg border border-border/70 px-3 py-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium">{j.kind}</span>
                    <StatusPill
                      tone={j.status === "done" ? "success" : j.status === "failed" ? "danger" : "pending"}
                      label={j.status}
                    />
                  </div>
                  <p className="mt-1 text-muted-foreground">
                    {new Date(j.at).toLocaleString()} · {j.detail}
                  </p>
                </li>
              ))}
              {ops.jobs.length === 0 && <p className="text-muted-foreground">No jobs yet.</p>}
            </ul>
          </section>
        </div>
      )}
    </div>
  );
}
