import { createContext, useContext, type ReactNode } from "react";

import type { DepotSession } from "@/lib/depot-warehouse/session";

const DepotAuthContext = createContext<DepotSession | null>(null);

export function DepotAuthProvider({ session, children }: { session: DepotSession; children: ReactNode }) {
  return <DepotAuthContext.Provider value={session}>{children}</DepotAuthContext.Provider>;
}

export function useDepotAuth() {
  const session = useContext(DepotAuthContext);
  if (!session) throw new Error("useDepotAuth requires an authenticated layout");
  return session;
}
