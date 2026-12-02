import { createFileRoute } from "@tanstack/react-router";

import { PickingPage } from "@/components/depot/pages/picking-page";
import { DepotPendingShell } from "@/components/depot/pending-shell";
import { depotMeta } from "@/lib/depot-route-meta";

export const Route = createFileRoute("/_app/picking")({
  head: () => ({ meta: depotMeta("/picking") as any }),
  pendingComponent: DepotPendingShell,
  component: PickingPage,
});
