import { createFileRoute } from "@tanstack/react-router";

import { ReceivingPage } from "@/components/depot/pages/receiving-page";
import { depotMeta } from "@/lib/depot-route-meta";

export const Route = createFileRoute("/_app/receiving")({
  head: () => ({ meta: depotMeta("/receiving") as any }),
  component: ReceivingPage,
});
