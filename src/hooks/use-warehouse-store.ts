import { useSyncExternalStore } from "react";

import { warehouseStore } from "@/lib/depot-warehouse/store";

export function useWarehouseStore() {
  useSyncExternalStore(
    warehouseStore.subscribe,
    warehouseStore.getVersion,
    warehouseStore.getVersion,
  );
  return warehouseStore;
}
