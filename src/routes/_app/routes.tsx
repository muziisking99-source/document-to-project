import { createFileRoute } from "@tanstack/react-router";

import { RoutesPage } from "@/components/depot/pages/routes-page";
import { depotMeta } from "@/lib/depot-route-meta";

export const Route = createFileRoute("/_app/routes")({
  head: () => ({ meta: depotMeta("/routes") as any }),
  component: RoutesPage,
});
