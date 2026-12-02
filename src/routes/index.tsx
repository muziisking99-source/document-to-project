import { createFileRoute, redirect } from "@tanstack/react-router";

import { loadDepotSession } from "@/lib/depot-warehouse/session";

export const Route = createFileRoute("/")({
  beforeLoad: async () => {
    const session = await loadDepotSession();
    if (!session) throw redirect({ to: "/login", search: { reason: "signed-out" } });
    throw redirect({ to: session.role === "finance" ? "/accounting/suppliers" : "/dashboard" });
  },
});
