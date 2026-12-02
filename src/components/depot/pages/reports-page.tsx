import { lazy, Suspense, useMemo, useState } from "react";
import { toast } from "sonner";

import { useDepotShell } from "@/components/depot/app-shell";
import { Button } from "@/components/ui/button";
import { useOpsStore } from "@/hooks/use-ops-store";
import { VirtualList } from "@/lib/depot-perf/virtual-list";
import type { SiteCode } from "@/lib/depot-demo-data";

const ProfitChart = lazy(() => import("@/components/depot/profit-chart").then((m) => ({ default: m.ProfitChart })));

export function ReportsPage() {
  const { siteScope } = useDepotShell();
  const ops = useOpsStore();
  const site: SiteCode | "ALL" = siteScope;
  const [ready, setReady] = useState(ops.precomputedProfit.length > 0);

  const summary = useMemo(() => {
    if (!ready && ops.precomputedProfit.length === 0) return null;
    return ops.profitabilityBySite(site);
  }, [ops, site, ready, ops.precomputedProfit.length]);

  return (
    <div className="depot-page-in space-y-4">
      <section className="glass-panel space-y-3 rounded-2xl p-4">
        <h1 className="text-lg font-semibold">Reports · Profitability</h1>
        <p className="text-sm text-muted-foreground">
          Cost to feed (FIFO food cost + delivery) vs Department income, per school and site. Charts are code-split.
        </p>
        <Button
          type="button"
          onClick={() => {
            ops.computeProfitability();
            ops.touchCache("schools");
            setReady(true);
            toast.success("Profitability pre-computed");
          }}
        >
          Refresh pre-computed report
        </Button>
      </section>

      {summary && (
        <>
          <section className="grid gap-4 sm:grid-cols-4">
            {[
              { label: "Food cost", value: summary.foodCost },
              { label: "Delivery", value: summary.deliveryCost },
              { label: "DOE income", value: summary.departmentIncome },
              { label: "Margin", value: summary.margin },
            ].map((card) => (
              <div key={card.label} className="glass-panel rounded-2xl p-4">
                <p className="text-xs text-muted-foreground">{card.label}</p>
                <p className="mt-1 text-2xl font-bold">R{card.value.toLocaleString(undefined, { maximumFractionDigits: 0 })}</p>
              </div>
            ))}
          </section>

          <Suspense fallback={<p className="text-sm text-muted-foreground">Loading chart…</p>}>
            <ProfitChart rows={summary.schools.slice(0, 8)} />
          </Suspense>

          <section className="glass-table overflow-hidden rounded-2xl">
            <div className="border-b border-border/70 px-4 py-3 text-sm font-semibold">Per school</div>
            <VirtualList
              items={summary.schools}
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

      <section className="glass-panel space-y-2 rounded-2xl p-4 text-sm">
        <h2 className="font-semibold">Background jobs & cache</h2>
        <p className="text-muted-foreground">
          Products cache: {ops.cache.productsAt ?? "cold"} · Schools: {ops.cache.schoolsAt ?? "cold"} · Barcodes:{" "}
          {ops.cache.barcodesAt ?? "cold"}
        </p>
        <ul className="space-y-1">
          {ops.jobs.slice(0, 6).map((j) => (
            <li key={j.id}>
              {j.kind} · {j.status} · {j.detail}
            </li>
          ))}
          {ops.jobs.length === 0 && <li className="text-muted-foreground">No jobs yet.</li>}
        </ul>
      </section>
    </div>
  );
}
