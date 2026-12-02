import { createFileRoute } from "@tanstack/react-router";

import { AccountingSetupPage } from "@/components/depot/pages/accounting-setup-page";
import { depotMeta } from "@/lib/depot-route-meta";

export const Route = createFileRoute("/_app/accounting/setup")({
  head: () => ({ meta: depotMeta("/accounting/setup") as any }),
  component: AccountingSetupPage,
});
