import { createFileRoute } from "@tanstack/react-router";

import { AccountingInvoicesPage } from "@/components/depot/pages/accounting-invoices-page";
import { depotMeta } from "@/lib/depot-route-meta";

export const Route = createFileRoute("/_app/accounting/invoices")({
  head: () => ({ meta: depotMeta("/accounting/invoices") as any }),
  component: AccountingInvoicesPage,
});
