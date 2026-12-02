import { createFileRoute } from "@tanstack/react-router";

import { AdminAuditPage } from "@/components/depot/pages/admin-audit-page";
import { DepotPendingShell } from "@/components/depot/pending-shell";
import { depotMeta } from "@/lib/depot-route-meta";

export const Route = createFileRoute("/_app/admin/audit")({
  head: () => ({ meta: depotMeta("/admin/audit") as any }),
  pendingComponent: DepotPendingShell,
  component: AdminAuditPage,
});
