import { createFileRoute } from "@tanstack/react-router";

import { PurchasesPage } from "@/components/depot/pages/purchases-page";
import { depotMeta } from "@/lib/depot-route-meta";

export const Route = createFileRoute("/_app/purchases")({
  head: () => ({ meta: depotMeta("/purchases") as any }),
  component: PurchasesPage,
});
