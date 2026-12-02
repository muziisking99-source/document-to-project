import { createFileRoute } from "@tanstack/react-router";

import { PlaceholderPage } from "@/components/depot/pages/placeholder-page";
import { depotMeta } from "@/lib/depot-route-meta";

export const Route = createFileRoute("/_app/reports")({
  head: () => ({ meta: depotMeta("/reports") as any }),
  component: () => <PlaceholderPage title="Reports" note="TODO(cursor): Phase 2/5 — operational and profitability reports." />,
});
