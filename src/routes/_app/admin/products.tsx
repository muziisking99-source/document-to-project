import { createFileRoute } from "@tanstack/react-router";

import { AdminProductsPage } from "@/components/depot/pages/admin-products-page";
import { depotMeta } from "@/lib/depot-route-meta";

export const Route = createFileRoute("/_app/admin/products")({
  head: () => ({ meta: depotMeta("/admin/products") as any }),
  component: AdminProductsPage,
});
