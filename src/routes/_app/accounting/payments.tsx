import { createFileRoute } from "@tanstack/react-router";

import { AccountingPaymentsPage } from "@/components/depot/pages/accounting-payments-page";
import { depotMeta } from "@/lib/depot-route-meta";

export const Route = createFileRoute("/_app/accounting/payments")({
  head: () => ({ meta: depotMeta("/accounting/payments") as any }),
  component: AccountingPaymentsPage,
});
