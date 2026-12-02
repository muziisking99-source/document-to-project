import { createFileRoute } from "@tanstack/react-router";

import { AdminNotificationsPage } from "@/components/depot/pages/admin-notifications-page";
import { depotMeta } from "@/lib/depot-route-meta";

export const Route = createFileRoute("/_app/admin/notifications")({
  head: () => ({ meta: depotMeta("/admin/notifications") as any }),
  component: AdminNotificationsPage,
});
