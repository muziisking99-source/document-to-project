import { createFileRoute } from "@tanstack/react-router";

import { ExpensesPage } from "@/components/depot/pages/expenses-page";
import { depotMeta } from "@/lib/depot-route-meta";

export const Route = createFileRoute("/_app/expenses")({
  head: () => ({ meta: depotMeta("/expenses") as any }),
  component: ExpensesPage,
});
