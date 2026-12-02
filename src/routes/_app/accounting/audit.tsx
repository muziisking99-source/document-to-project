import { createFileRoute } from "@tanstack/react-router";

import { PlaceholderPage } from "@/components/depot/pages/placeholder-page";
import { depotMeta } from "@/lib/depot-route-meta";

export const Route = createFileRoute("/_app/accounting/audit")({
  head: () => ({ meta: depotMeta("/accounting/audit") as any }),
  component: () => <PlaceholderPage title="Accounting · Audit" note="TODO(cursor): Phase 2/3 — accounting audit export." />,
});
