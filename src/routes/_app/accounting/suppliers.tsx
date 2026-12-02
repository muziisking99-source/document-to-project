import { createFileRoute } from "@tanstack/react-router";

import { AccountingSuppliersPage } from "@/components/depot/pages/accounting-suppliers-page";
import { depotMeta } from "@/lib/depot-route-meta";

export const Route = createFileRoute("/_app/accounting/suppliers")({
  head: () => ({ meta: depotMeta("/accounting/suppliers") as any }),
  component: AccountingSuppliersPage,
});
