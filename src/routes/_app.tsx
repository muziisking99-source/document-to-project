import { Outlet, createFileRoute, redirect } from "@tanstack/react-router";

import { AppShell } from "@/components/depot/app-shell";
import { DepotPendingShell } from "@/components/depot/pending-shell";
import { Button } from "@/components/ui/button";
import { canAccessDepotPath } from "@/lib/depot-access";
import { DepotAuthProvider } from "@/lib/depot-auth-context";
import { hydrateDepotFromLive } from "@/lib/depot-live/hydrate";
import { setDepotLiveMode } from "@/lib/depot-live/mode";
import { loadDepotSession } from "@/lib/depot-warehouse/session";

function AppError({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <div className="mx-auto flex min-h-[50vh] max-w-lg flex-col justify-center gap-3 p-6">
      <h1 className="text-lg font-semibold">Something went wrong on this page</h1>
      <p className="text-sm text-muted-foreground">{error.message || "Unexpected error"}</p>
      <Button type="button" onClick={reset}>
        Try again
      </Button>
    </div>
  );
}

export const Route = createFileRoute("/_app")({
  pendingComponent: DepotPendingShell,
  errorComponent: ({ error, reset }) => <AppError error={error as Error} reset={reset} />,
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
      const hydrate = await hydrateDepotFromLive(session);
      if (!hydrate.ok) {
        // Keep going with whatever loaded; sync badge surfaces the failure.
        console.warn("[depot] hydrate incomplete", hydrate.error);
      }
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
