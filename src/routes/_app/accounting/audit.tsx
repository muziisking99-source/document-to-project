import { createFileRoute } from "@tanstack/react-router";

import { AccountingAuditPage } from "@/components/depot/pages/accounting-audit-page";
import { depotMeta } from "@/lib/depot-route-meta";

export const Route = createFileRoute("/_app/accounting/audit")({
  head: () => ({ meta: depotMeta("/accounting/audit") as any }),
  component: AccountingAuditPage,
});
