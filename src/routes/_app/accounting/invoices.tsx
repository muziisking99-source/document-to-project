import { createFileRoute } from "@tanstack/react-router";

import { PlaceholderPage } from "@/components/depot/pages/placeholder-page";
import { depotMeta } from "@/lib/depot-route-meta";

export const Route = createFileRoute("/_app/accounting/invoices")({
  head: () => ({ meta: depotMeta("/accounting/invoices") as any }),
  component: () => <PlaceholderPage title="Accounting · Invoices" note="TODO(cursor): Phase 2 — supplier invoices and three-way match." />,
});
