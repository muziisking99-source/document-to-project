import { createFileRoute } from "@tanstack/react-router";

import { AdminSitesPage } from "@/components/depot/pages/admin-sites-page";
import { depotMeta } from "@/lib/depot-route-meta";

export const Route = createFileRoute("/_app/admin/sites")({
  head: () => ({ meta: depotMeta("/admin/sites") as any }),
  component: AdminSitesPage,
});
