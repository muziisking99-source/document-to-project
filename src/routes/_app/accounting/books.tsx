import { createFileRoute } from "@tanstack/react-router";

import { AccountingBooksPage } from "@/components/depot/pages/accounting-books-page";
import { depotMeta } from "@/lib/depot-route-meta";

export const Route = createFileRoute("/_app/accounting/books")({
  head: () => ({ meta: depotMeta("/accounting/books") as any }),
  component: AccountingBooksPage,
});
