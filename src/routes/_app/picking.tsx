import { createFileRoute } from "@tanstack/react-router";

import { PickingPage } from "@/components/depot/pages/picking-page";
import { depotMeta } from "@/lib/depot-route-meta";

export const Route = createFileRoute("/_app/picking")({
  head: () => ({ meta: depotMeta("/picking") as any }),
  component: PickingPage,
});
