import { useSyncExternalStore } from "react";

import { adminStore } from "@/lib/depot-admin/store";

export function useAdminStore() {
  useSyncExternalStore(
    adminStore.subscribe,
    adminStore.getVersion,
    adminStore.getVersion,
  );
  return adminStore;
}
