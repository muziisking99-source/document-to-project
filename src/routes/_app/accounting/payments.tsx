import { createFileRoute } from "@tanstack/react-router";

import { PlaceholderPage } from "@/components/depot/pages/placeholder-page";
import { depotMeta } from "@/lib/depot-route-meta";

export const Route = createFileRoute("/_app/accounting/payments")({
  head: () => ({ meta: depotMeta("/accounting/payments") as any }),
  component: () => <PlaceholderPage title="Accounting · Payments" note="TODO(cursor): Phase 2 — dual-approval payment runs and FNB export." />,
});
