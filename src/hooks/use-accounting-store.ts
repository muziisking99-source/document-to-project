import { useSyncExternalStore } from "react";

import { accountingStore } from "@/lib/depot-accounting/store";

export function useAccountingStore() {
  useSyncExternalStore(
    accountingStore.subscribe,
    () => accountingStore,
    () => accountingStore,
  );
  return accountingStore;
}
