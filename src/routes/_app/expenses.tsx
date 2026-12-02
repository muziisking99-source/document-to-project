import { createFileRoute } from "@tanstack/react-router";

import { PlaceholderPage } from "@/components/depot/pages/placeholder-page";
import { depotMeta } from "@/lib/depot-route-meta";

export const Route = createFileRoute("/_app/expenses")({
  head: () => ({ meta: depotMeta("/expenses") as any }),
  component: () => <PlaceholderPage title="Expenses" note="TODO(cursor): Phase 2 — expense capture and VAT." />,
});
