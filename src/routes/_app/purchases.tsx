import { createFileRoute } from "@tanstack/react-router";

import { PlaceholderPage } from "@/components/depot/pages/placeholder-page";
import { depotMeta } from "@/lib/depot-route-meta";

export const Route = createFileRoute("/_app/purchases")({
  head: () => ({ meta: depotMeta("/purchases") as any }),
  component: () => (
    <PlaceholderPage title="Purchases & Suppliers" note="TODO(cursor): Phase 2 — purchase orders and three-way match." />
  ),
});
