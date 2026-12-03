import { useSyncExternalStore } from "react";

import { opsStore } from "@/lib/depot-ops/store";

export function useOpsStore() {
  useSyncExternalStore(
    opsStore.subscribe,
    opsStore.getVersion,
    opsStore.getVersion,
  );
  return opsStore;
}
