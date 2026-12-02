import { createFileRoute } from "@tanstack/react-router";

import { AdminBrandingPage } from "@/components/depot/pages/admin-branding-page";
import { depotMeta } from "@/lib/depot-route-meta";

export const Route = createFileRoute("/_app/admin/branding")({
  head: () => ({ meta: depotMeta("/admin/branding") as any }),
  component: AdminBrandingPage,
});
