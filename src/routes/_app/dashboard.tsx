import { createFileRoute } from "@tanstack/react-router";

import { DashboardPage } from "@/components/depot/pages/dashboard-page";
import { depotMeta } from "@/lib/depot-route-meta";

export const Route = createFileRoute("/_app/dashboard")({
  head: () => ({ meta: depotMeta("/dashboard") as any }),
  component: DashboardPage,
});
