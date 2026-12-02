import { createFileRoute } from "@tanstack/react-router";

import { PlaceholderPage } from "@/components/depot/pages/placeholder-page";
import { depotMeta } from "@/lib/depot-route-meta";

export const Route = createFileRoute("/_app/accounting/suppliers")({
  head: () => ({ meta: depotMeta("/accounting/suppliers") as any }),
  component: () => (
    <PlaceholderPage title="Accounting · Suppliers" note="TODO(cursor): Phase 2/3 — supplier ledger and bank-detail dual approval." />
  ),
});
