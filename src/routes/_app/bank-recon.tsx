import { createFileRoute } from "@tanstack/react-router";

import { PlaceholderPage } from "@/components/depot/pages/placeholder-page";
import { depotMeta } from "@/lib/depot-route-meta";

export const Route = createFileRoute("/_app/bank-recon")({
  head: () => ({ meta: depotMeta("/bank-recon") as any }),
  component: () => <PlaceholderPage title="Bank Recon" note="TODO(cursor): Phase 2 — FNB statement import and recon." />,
});
