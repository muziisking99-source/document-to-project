import { createFileRoute } from "@tanstack/react-router";

import { PlaceholderPage } from "@/components/depot/pages/placeholder-page";
import { depotMeta } from "@/lib/depot-route-meta";

export const Route = createFileRoute("/_app/accounting/setup")({
  head: () => ({ meta: depotMeta("/accounting/setup") as any }),
  component: () => <PlaceholderPage title="Accounting · Setup" note="TODO(cursor): Phase 3 — chart, VAT, budgets (Finance-facing)." />,
});
