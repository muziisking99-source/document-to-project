import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";

import { useDepotShell } from "@/components/depot/app-shell";
import { StatusPill } from "@/components/depot/status-pill";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useOpsStore } from "@/hooks/use-ops-store";
import { useWarehouseStore } from "@/hooks/use-warehouse-store";
import { useDepotAuth } from "@/lib/depot-auth-context";
import { opsActorFromSession } from "@/lib/depot-ops/store";
import type { SiteCode } from "@/lib/depot-demo-data";

type Mode = "plans" | "plan" | "preview";
type PlanStep = "date" | "stops" | "done";

const MODES: { id: Mode; label: string }[] = [
  { id: "plans", label: "1. Plans" },
  { id: "plan", label: "2. Plan route" },
  { id: "preview", label: "3. Day preview" },
];

const PLAN_STEPS: { id: PlanStep; label: string }[] = [
  { id: "date", label: "Choose date" },
  { id: "stops", label: "Review stops" },
  { id: "done", label: "Print sheet" },
];

function weekdayLabel(date: string) {
  const day = new Date(`${date}T12:00:00Z`).getUTCDay();
  return ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][day] ?? "—";
}

function printSheet(html: string) {
  const iframe = document.createElement("iframe");
  iframe.setAttribute("aria-hidden", "true");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  document.body.appendChild(iframe);
  const doc = iframe.contentDocument ?? iframe.contentWindow?.document;
  if (!doc) {
    document.body.removeChild(iframe);
    toast.error("Could not open print view");
    return;
  }
  doc.open();
  doc.write(html);
  doc.close();
  iframe.contentWindow?.focus();
  iframe.contentWindow?.print();
  window.setTimeout(() => {
    document.body.removeChild(iframe);
  }, 1000);
}

export function RoutesPage() {
  const session = useDepotAuth();
  const { siteScope } = useDepotShell();
  const ops = useOpsStore();
  const warehouse = useWarehouseStore();
  const actor = opsActorFromSession(session);
  const site: SiteCode = siteScope === "ALL" ? (session.profile.siteCode ?? "EL") : siteScope;

  const [mode, setMode] = useState<Mode>("plans");
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null);
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [planStep, setPlanStep] = useState<PlanStep>("date");
  const [previewDate, setPreviewDate] = useState(() => new Date().toISOString().slice(0, 10));

  const plans = ops.routes.filter((r) => siteScope === "ALL" || r.site === siteScope);
  const selectedPlan = plans.find((p) => p.id === selectedPlanId) ?? null;

  const draftStops = useMemo(() => ops.previewRouteStops(site, date), [ops, site, date, warehouse.schools, warehouse.orders]);
  const previewStops = useMemo(
    () => ops.previewRouteStops(site, previewDate),
    [ops, site, previewDate, warehouse.schools, warehouse.orders],
  );

  const areasInDraft = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of draftStops) map.set(s.area, (map.get(s.area) ?? 0) + 1);
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [draftStops]);

  const withOrders = draftStops.filter((s) => s.orderNumber).length;

  useEffect(() => {
    if (!selectedPlanId && plans[0]) setSelectedPlanId(plans[0].id);
  }, [plans, selectedPlanId]);

  function confirmPlan() {
    try {
      const plan = ops.planRoute(actor, site, date);
      setSelectedPlanId(plan.id);
      setPlanStep("done");
      toast.success(`Planned ${plan.stops.length} stops for ${site} · ${date}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Plan failed");
    }
  }

  return (
    <div className="depot-stagger space-y-4 pb-28">
      <section className="glass-panel rounded-xl p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold tracking-tight">Delivery routes</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Group the day&apos;s schools by area, confirm drop order, then print the driver sheet.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-sm">
            <StatusPill tone="muted" label={`${plans.length} plan${plans.length === 1 ? "" : "s"}`} />
            <StatusPill tone="pending" label={site} />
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
              </button>
            </li>
          ))}
        </ol>
      </section>

      {mode === "plans" && (
        <div className="grid gap-4 lg:grid-cols-[1fr_1.3fr]">
          <section className="glass-table rounded-xl p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">Saved plans · {siteScope === "ALL" ? "all sites" : site}</h2>
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  setMode("plan");
                  setPlanStep("date");
                }}
              >
                Plan new route
              </Button>
            </div>
            <ul className="mt-3 max-h-[520px] space-y-2 overflow-auto">
              {plans.map((plan) => (
                <li key={plan.id}>
                  <button
                    type="button"
                    className={`w-full rounded-lg border px-3 py-3 text-left text-sm ${
                      selectedPlan?.id === plan.id
                        ? "border-primary bg-primary/10"
                        : "border-border hover:border-primary/40"
                    }`}
                    onClick={() => setSelectedPlanId(plan.id)}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium">
                        {plan.site} · {plan.date}
                      </span>
                      <StatusPill tone="pending" label={`${plan.stops.length} stops`} />
                    </div>
                    <p className="mt-1 text-muted-foreground">{weekdayLabel(plan.date)}</p>
                  </button>
                </li>
              ))}
              {plans.length === 0 && (
                <p className="px-1 py-4 text-sm text-muted-foreground">
                  No routes planned yet. Plan a route for today&apos;s delivery day.
                </p>
              )}
            </ul>
          </section>

          <section className="glass-panel depot-panel-in rounded-xl p-4">
            {!selectedPlan ? (
              <p className="text-sm text-muted-foreground">Select a plan to see drop order and print the sheet.</p>
            ) : (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold">
                      {selectedPlan.site} · {selectedPlan.date}
                    </h2>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {weekdayLabel(selectedPlan.date)} · {selectedPlan.stops.length} stops · grouped by area
                    </p>
                  </div>
                  <Button type="button" onClick={() => printSheet(selectedPlan.sheetHtml)}>
                    Print route sheet
                  </Button>
                </div>

                <ol className="mt-4 space-y-2">
                  {selectedPlan.stops.map((stop, i) => (
                    <li
                      key={stop.schoolId}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 px-3 py-2 text-sm"
                    >
                      <span>
                        <span className="font-medium">
                          {i + 1}. {stop.schoolName}
                        </span>
                        <span className="text-muted-foreground"> · {stop.area}</span>
                      </span>
                      <span className="text-muted-foreground">
                        {stop.orderNumber ?? "No linked order"}
                      </span>
                    </li>
                  ))}
                </ol>

                <div className="mt-4 flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setDate(selectedPlan.date);
                      setMode("plan");
                      setPlanStep("stops");
                    }}
                  >
                    Re-plan this date
                  </Button>
                  <Button type="button" variant="outline" asChild>
                    <Link to="/picking">Open dispatch / picking</Link>
                  </Button>
                </div>
              </>
            )}
          </section>
        </div>
      )}

      {mode === "plan" && (
        <>
          <ol className="flex flex-wrap gap-2 px-1">
            {PLAN_STEPS.map((s) => {
              const active = s.id === planStep;
              const doneIdx = PLAN_STEPS.findIndex((x) => x.id === planStep);
              const thisIdx = PLAN_STEPS.findIndex((x) => x.id === s.id);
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

          {planStep === "date" && (
            <section className="glass-panel rounded-xl p-4">
              <h2 className="text-sm font-semibold">Which delivery day? · {site}</h2>
              <p className="mt-2 text-sm text-muted-foreground">
                Schools whose delivery days match this weekday are included, sorted by area then name.
              </p>
              <label className="mt-4 block max-w-xs">
                <span className="depot-field-label">Date</span>
                <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
              </label>
              <p className="mt-3 text-sm">
                <span className="font-medium">{weekdayLabel(date)}</span>
                <span className="text-muted-foreground">
                  {" "}
                  · {draftStops.length} school{draftStops.length === 1 ? "" : "s"} · {areasInDraft.length} area
                  {areasInDraft.length === 1 ? "" : "s"} · {withOrders} with an order
                </span>
              </p>
              {plans.some((p) => p.site === site && p.date === date) && (
                <p className="mt-2 text-sm text-depot-warning">
                  A plan already exists for this date — confirming will replace it.
                </p>
              )}
              <div className="mt-4">
                <Button
                  type="button"
                  disabled={draftStops.length === 0}
                  onClick={() => setPlanStep("stops")}
                >
                  Review drop order
                </Button>
                {draftStops.length === 0 && (
                  <p className="mt-2 text-sm text-muted-foreground">
                    No active schools deliver on {weekdayLabel(date)} for {site}.
                  </p>
                )}
              </div>
            </section>
          )}

          {planStep === "stops" && (
            <section className="glass-panel depot-panel-in rounded-xl p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold">
                    Drop order · {weekdayLabel(date)} {date}
                  </h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {draftStops.length} stops · areas:{" "}
                    {areasInDraft.map(([area, n]) => `${area} (${n})`).join(", ") || "—"}
                  </p>
                </div>
                <Button type="button" variant="outline" onClick={() => setPlanStep("date")}>
                  Change date
                </Button>
              </div>

              <ol className="mt-4 space-y-2">
                {draftStops.map((stop, i) => (
                  <li
                    key={stop.schoolId}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 px-3 py-2 text-sm"
                  >
                    <span>
                      <span className="font-medium">
                        {i + 1}. {stop.schoolName}
                      </span>
                      <span className="text-muted-foreground"> · {stop.area}</span>
                    </span>
                    {stop.orderNumber ? (
                      <StatusPill tone="pending" label={stop.orderNumber} />
                    ) : (
                      <StatusPill tone="muted" label="No order" />
                    )}
                  </li>
                ))}
              </ol>

              <div className="mt-4 flex flex-wrap gap-2">
                <Button type="button" onClick={confirmPlan}>
                  Confirm plan &amp; build sheet
                </Button>
              </div>
            </section>
          )}

          {planStep === "done" && selectedPlan && (
            <section className="glass-panel depot-panel-in rounded-xl p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold">Route ready</h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {selectedPlan.site} · {selectedPlan.date} · {selectedPlan.stops.length} stops. Print for the
                    driver; logistics has no app login — signed delivery notes are the POD.
                  </p>
                </div>
                <StatusPill tone="success" label="planned" />
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button type="button" onClick={() => printSheet(selectedPlan.sheetHtml)}>
                  Print route sheet
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setMode("plans");
                    setPlanStep("date");
                  }}
                >
                  Back to plans
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setPlanStep("date");
                  }}
                >
                  Plan another day
                </Button>
              </div>
            </section>
          )}

          {planStep === "done" && !selectedPlan && (
            <section className="glass-panel rounded-xl p-4 text-sm text-muted-foreground">
              Plan was created — open it from Plans if the selection was cleared.
            </section>
          )}
        </>
      )}

      {mode === "preview" && (
        <div className="grid gap-4 lg:grid-cols-[0.8fr_1.2fr]">
          <section className="glass-panel rounded-xl p-4">
            <h2 className="text-sm font-semibold">Who delivers on this day?</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Preview without saving a plan. Useful before picking or dispatching.
            </p>
            <label className="mt-4 block max-w-xs">
              <span className="depot-field-label">Date</span>
              <Input type="date" value={previewDate} onChange={(e) => setPreviewDate(e.target.value)} />
            </label>
            <p className="mt-3 text-sm">
              <span className="font-medium">{weekdayLabel(previewDate)}</span>
              <span className="text-muted-foreground">
                {" "}
                · {previewStops.length} school{previewStops.length === 1 ? "" : "s"}
              </span>
            </p>
            <Button
              type="button"
              className="mt-4"
              disabled={previewStops.length === 0}
              onClick={() => {
                setDate(previewDate);
                setMode("plan");
                setPlanStep("stops");
              }}
            >
              Plan this day
            </Button>
          </section>

          <section className="glass-table rounded-xl p-4">
            <h2 className="text-sm font-semibold">Stops preview · {site}</h2>
            {previewStops.length === 0 ? (
              <p className="mt-3 text-sm text-muted-foreground">No schools scheduled for this weekday.</p>
            ) : (
              <ol className="mt-3 max-h-[480px] space-y-2 overflow-auto">
                {previewStops.map((stop, i) => (
                  <li
                    key={stop.schoolId}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 px-3 py-2 text-sm"
                  >
                    <span>
                      <span className="font-medium">
                        {i + 1}. {stop.schoolName}
                      </span>
                      <span className="text-muted-foreground"> · {stop.area}</span>
                    </span>
                    <span className="text-muted-foreground">{stop.orderNumber ?? "No order"}</span>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
