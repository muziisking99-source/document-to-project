import { createFileRoute } from "@tanstack/react-router";

import { AdminSuppliersPage } from "@/components/depot/pages/admin-suppliers-page";
import { depotMeta } from "@/lib/depot-route-meta";

export const Route = createFileRoute("/_app/admin/suppliers")({
  head: () => ({ meta: depotMeta("/admin/suppliers") as any }),
  component: AdminSuppliersPage,
});
