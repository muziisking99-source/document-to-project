import { createFileRoute } from "@tanstack/react-router";

import { PlaceholderPage } from "@/components/depot/pages/placeholder-page";
import { depotMeta } from "@/lib/depot-route-meta";

export const Route = createFileRoute("/_app/admin/")({
  head: () => ({ meta: depotMeta("/admin") as any }),
  component: () => <PlaceholderPage title="Admin · Overview" note="TODO(cursor): Phase 3 — Admin overview KPIs and recent changes." />,
});
