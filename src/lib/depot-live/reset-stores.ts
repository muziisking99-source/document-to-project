import { accountingStore } from "@/lib/depot-accounting/store";
import { adminStore } from "@/lib/depot-admin/store";
import { commsStore } from "@/lib/depot-comms/store";
import { opsStore } from "@/lib/depot-ops/store";
import { warehouseStore } from "@/lib/depot-warehouse/store";
import { syncStatusStore } from "@/lib/depot-live/sync-status";

/**
 * Clear in-memory store state on sign-out so the next user cannot see
 * the previous session's rows when hydrate returns empty tables.
 */
export function resetDepotStores() {
  warehouseStore.hydrateSchools([]);
  warehouseStore.hydrateProducts([]);
  warehouseStore.hydrateBarcodes([]);
  warehouseStore.hydrateUnmapped([]);
  warehouseStore.hydrateBatches([]);
  warehouseStore.hydrateReceiving([]);
  warehouseStore.hydrateOrders([]);
  warehouseStore.hydrateStockTakes([]);
  warehouseStore.hydrateMovements([]);
  warehouseStore.hydrateClaims([]);

  accountingStore.hydrateSuppliers([]);
  accountingStore.hydratePurchaseOrders([]);
  accountingStore.hydrateInvoices([]);
  accountingStore.hydratePaymentRuns([]);
  accountingStore.hydrateExpenses([]);
  accountingStore.hydrateDoeClaims([]);
  accountingStore.hydrateJournals([]);
  accountingStore.hydrateBankLines([]);

  adminStore.hydrateUsers([]);
  opsStore.routes = [];
  opsStore.outbound = [];
  opsStore.jobs = [];
  opsStore.precomputedProfit = [];

  commsStore.comments = [];
  commsStore.inbox = [];
  commsStore.handovers = [];
  commsStore.prefsByUser.clear();

  syncStatusStore.clearFailures();
  syncStatusStore.clearHydrateError();
}
