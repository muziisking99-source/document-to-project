import { createFileRoute } from "@tanstack/react-router";

import { AccountingIncomePage } from "@/components/depot/pages/accounting-income-page";
import { depotMeta } from "@/lib/depot-route-meta";

export const Route = createFileRoute("/_app/accounting/income")({
  head: () => ({ meta: depotMeta("/accounting/income") as any }),
  component: AccountingIncomePage,
});
