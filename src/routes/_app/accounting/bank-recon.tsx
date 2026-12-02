import { createFileRoute } from "@tanstack/react-router";

import { AccountingBankReconPage } from "@/components/depot/pages/accounting-bank-recon-page";
import { depotMeta } from "@/lib/depot-route-meta";

export const Route = createFileRoute("/_app/accounting/bank-recon")({
  head: () => ({ meta: depotMeta("/accounting/bank-recon") as any }),
  component: AccountingBankReconPage,
});
