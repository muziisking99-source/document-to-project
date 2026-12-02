import { createFileRoute } from "@tanstack/react-router";

import { AdminOverviewPage } from "@/components/depot/pages/admin-overview-page";
import { depotMeta } from "@/lib/depot-route-meta";

export const Route = createFileRoute("/_app/admin/")({
  head: () => ({ meta: depotMeta("/admin") as any }),
  component: AdminOverviewPage,
});
