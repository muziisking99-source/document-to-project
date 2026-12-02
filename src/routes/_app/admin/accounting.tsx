import { createFileRoute } from "@tanstack/react-router";

import { AdminAccountingPage } from "@/components/depot/pages/admin-accounting-page";
import { depotMeta } from "@/lib/depot-route-meta";

export const Route = createFileRoute("/_app/admin/accounting")({
  head: () => ({ meta: depotMeta("/admin/accounting") as any }),
  component: AdminAccountingPage,
});
