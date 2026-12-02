import { createFileRoute } from "@tanstack/react-router";

import { StockPage } from "@/components/depot/pages/stock-page";
import { DepotPendingShell } from "@/components/depot/pending-shell";
import { depotMeta } from "@/lib/depot-route-meta";

export const Route = createFileRoute("/_app/stock")({
  head: () => ({ meta: depotMeta("/stock") as any }),
  pendingComponent: DepotPendingShell,
  component: StockPage,
});
