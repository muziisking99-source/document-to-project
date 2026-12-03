import { useSyncExternalStore } from "react";

import { syncStatusStore } from "@/lib/depot-live/sync-status";

export function useSyncStatusStore() {
  useSyncExternalStore(
    syncStatusStore.subscribe,
    syncStatusStore.getVersion,
    syncStatusStore.getVersion,
  );
  return syncStatusStore;
}
