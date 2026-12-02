import { Outlet, createFileRoute, redirect } from "@tanstack/react-router";

import { AppShell } from "@/components/depot/app-shell";
import { canAccessDepotPath } from "@/lib/depot-access";
import { DepotAuthProvider } from "@/lib/depot-auth-context";
import { loadDepotSession } from "@/lib/depot-warehouse/session";

export const Route = createFileRoute("/_app")({
  beforeLoad: async ({ location }) => {
    const session = await loadDepotSession();
    if (!session) {
      throw redirect({
        to: "/login",
        search: { reason: "signed-out" },
      });
    }
    if (!canAccessDepotPath(session.role, location.pathname)) {
      throw redirect({
        to: session.role === "finance" ? "/accounting/suppliers" : "/dashboard",
      });
    }
    return { depotSession: session };
  },
  component: AuthenticatedLayout,
});

function AuthenticatedLayout() {
  const { depotSession } = Route.useRouteContext();
  return (
    <DepotAuthProvider session={depotSession}>
      <AppShell profile={depotSession.profile} role={depotSession.role}>
        <Outlet />
      </AppShell>
    </DepotAuthProvider>
  );
}
