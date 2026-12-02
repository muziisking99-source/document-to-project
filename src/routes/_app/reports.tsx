import { createFileRoute } from "@tanstack/react-router";

import { ReportsPage } from "@/components/depot/pages/reports-page";
import { depotMeta } from "@/lib/depot-route-meta";

export const Route = createFileRoute("/_app/reports")({
  head: () => ({ meta: depotMeta("/reports") as any }),
  component: ReportsPage,
});
