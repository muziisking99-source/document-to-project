import { createFileRoute } from "@tanstack/react-router";

import { AdminAuditPage } from "@/components/depot/pages/admin-audit-page";
import { depotMeta } from "@/lib/depot-route-meta";

export const Route = createFileRoute("/_app/admin/audit")({
  head: () => ({ meta: depotMeta("/admin/audit") as any }),
  component: AdminAuditPage,
});
