import { useSyncExternalStore } from "react";

import { warehouseStore } from "@/lib/depot-warehouse/store";

export function useWarehouseStore() {
  useSyncExternalStore(
    warehouseStore.subscribe,
    () => warehouseStore,
    () => warehouseStore,
  );
  return warehouseStore;
}
