import { Outlet, createFileRoute, redirect } from "@tanstack/react-router";

import { AppShell } from "@/components/depot/app-shell";
import { DepotPendingShell } from "@/components/depot/pending-shell";
import { canAccessDepotPath } from "@/lib/depot-access";
import { DepotAuthProvider } from "@/lib/depot-auth-context";
import { hydrateDepotFromLive } from "@/lib/depot-live/hydrate";
import { setDepotLiveMode } from "@/lib/depot-live/mode";
import { loadDepotSession } from "@/lib/depot-warehouse/session";

export const Route = createFileRoute("/_app")({
  pendingComponent: DepotPendingShell,
  beforeLoad: async ({ location }) => {
    const session = await loadDepotSession();
    if (!session) {
      throw redirect({
        to: "/login",
        search: { reason: "signed-out" },
      });
    }
    setDepotLiveMode(session.mode);
    if (session.mode === "live") {
      await hydrateDepotFromLive(session);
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
