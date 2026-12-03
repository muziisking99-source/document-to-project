import { useSyncExternalStore } from "react";

import { commsStore } from "@/lib/depot-comms/store";

export function useCommsStore() {
  useSyncExternalStore(
    commsStore.subscribe,
    commsStore.getVersion,
    commsStore.getVersion,
  );
  return commsStore;
}
