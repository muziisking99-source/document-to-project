import { createFileRoute } from "@tanstack/react-router";

import { ReceivingPage } from "@/components/depot/pages/receiving-page";
import { DepotPendingShell } from "@/components/depot/pending-shell";
import { depotMeta } from "@/lib/depot-route-meta";

export const Route = createFileRoute("/_app/receiving")({
  head: () => ({ meta: depotMeta("/receiving") as any }),
  pendingComponent: DepotPendingShell,
  component: ReceivingPage,
});
