import { createFileRoute } from "@tanstack/react-router";

import { AdminSchoolsPage } from "@/components/depot/pages/admin-schools-page";
import { depotMeta } from "@/lib/depot-route-meta";

export const Route = createFileRoute("/_app/admin/schools")({
  head: () => ({ meta: depotMeta("/admin/schools") as any }),
  component: AdminSchoolsPage,
});
