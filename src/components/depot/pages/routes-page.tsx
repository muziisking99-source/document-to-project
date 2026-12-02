import { useState } from "react";
import { toast } from "sonner";

import { useDepotShell } from "@/components/depot/app-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useOpsStore } from "@/hooks/use-ops-store";
import { useDepotAuth } from "@/lib/depot-auth-context";
import { opsActorFromSession } from "@/lib/depot-ops/store";
import type { SiteCode } from "@/lib/depot-demo-data";

export function RoutesPage() {
  const session = useDepotAuth();
  const { siteScope } = useDepotShell();
  const ops = useOpsStore();
  const actor = opsActorFromSession(session);
  const site: SiteCode = siteScope === "ALL" ? (session.profile.siteCode ?? "EL") : siteScope;
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const plans = ops.routes.filter((r) => siteScope === "ALL" || r.site === siteScope);

  function printSheet(html: string) {
    const w = window.open("", "_blank", "noopener,noreferrer,width=900,height=700");
    if (!w) {
      toast.error("Pop-up blocked — allow pop-ups to print");
      return;
    }
    w.document.write(html);
    w.document.close();
    w.focus();
    w.print();
  }

  return (
    <div className="depot-page-in space-y-4">
      <section className="glass-panel space-y-3 rounded-2xl p-4">
        <h1 className="text-lg font-semibold">Delivery routes</h1>
        <p className="text-sm text-muted-foreground">
          Group today's schools by area into drop order and print a driver route sheet.
        </p>
        <div className="flex flex-wrap gap-3">
          <label>
            <span className="depot-field-label">Date</span>
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <Button
            type="button"
            className="self-end"
            onClick={() => {
              try {
                const plan = ops.planRoute(actor, site, date);
                toast.success(`Planned ${plan.stops.length} stops for ${site}`);
              } catch (error) {
                toast.error(error instanceof Error ? error.message : "Plan failed");
              }
            }}
          >
            Plan route · {site}
          </Button>
        </div>
      </section>

      {plans.map((plan) => (
        <section key={plan.id} className="glass-table overflow-hidden rounded-2xl">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 px-4 py-3">
            <h2 className="text-sm font-semibold">
              {plan.site} · {plan.date} · {plan.stops.length} stops
            </h2>
            <Button type="button" size="sm" variant="outline" onClick={() => printSheet(plan.sheetHtml)}>
              Print route sheet
            </Button>
          </div>
          <ol className="divide-y divide-border/60">
            {plan.stops.map((stop, i) => (
              <li key={stop.schoolId} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                <span>
                  <span className="font-medium">
                    {i + 1}. {stop.schoolName}
                  </span>
                  <span className="text-muted-foreground"> · {stop.area}</span>
                </span>
                <span className="text-muted-foreground">{stop.orderNumber ?? "No open order"}</span>
              </li>
            ))}
          </ol>
        </section>
      ))}

      {plans.length === 0 && (
        <p className="glass-panel rounded-2xl p-6 text-sm text-muted-foreground">No routes planned yet for this warehouse.</p>
      )}
    </div>
  );
}
