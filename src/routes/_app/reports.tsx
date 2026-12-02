import { createFileRoute } from "@tanstack/react-router";

import { ReportsPage } from "@/components/depot/pages/reports-page";
import { DepotPendingShell } from "@/components/depot/pending-shell";
import { depotMeta } from "@/lib/depot-route-meta";

export const Route = createFileRoute("/_app/reports")({
  head: () => ({ meta: depotMeta("/reports") as any }),
  pendingComponent: DepotPendingShell,
  component: ReportsPage,
});
