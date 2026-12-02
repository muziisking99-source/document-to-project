import { useSyncExternalStore } from "react";

import { adminStore } from "@/lib/depot-admin/store";

export function useAdminStore() {
  useSyncExternalStore(
    adminStore.subscribe,
    () => adminStore,
    () => adminStore,
  );
  return adminStore;
}
