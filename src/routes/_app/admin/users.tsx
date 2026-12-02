import { createFileRoute } from "@tanstack/react-router";

import { PlaceholderPage } from "@/components/depot/pages/placeholder-page";
import { depotMeta } from "@/lib/depot-route-meta";

export const Route = createFileRoute("/_app/admin/users")({
  head: () => ({ meta: depotMeta("/admin/users") as any }),
  component: () => <PlaceholderPage title="Admin · Users" note="TODO(cursor): Phase 3 — users & roles screens." />,
});
