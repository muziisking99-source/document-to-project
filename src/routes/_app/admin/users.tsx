import { createFileRoute } from "@tanstack/react-router";

import { AdminUsersPage } from "@/components/depot/pages/admin-users-page";
import { depotMeta } from "@/lib/depot-route-meta";

export const Route = createFileRoute("/_app/admin/users")({
  head: () => ({ meta: depotMeta("/admin/users") as any }),
  component: AdminUsersPage,
});
