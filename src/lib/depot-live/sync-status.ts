type SyncFailure = {
  id: string;
  at: string;
  area: string;
  message: string;
};

type Listener = () => void;

class DepotSyncStatusStore {
  failures: SyncFailure[] = [];
  hydrateError: string | null = null;
  private listeners = new Set<Listener>();
  private version = 0;

  getVersion = () => this.version;

  subscribe = (fn: Listener) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  private emit() {
    this.version += 1;
    this.listeners.forEach((fn) => fn());
  }

  reportPersistFailure(area: string, error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    this.failures.unshift({
      id: crypto.randomUUID(),
      at: new Date().toISOString(),
      area,
      message,
    });
    this.failures = this.failures.slice(0, 20);
    this.emit();
  }

  reportHydrateFailure(error: unknown) {
    this.hydrateError = error instanceof Error ? error.message : String(error);
    this.emit();
  }

  clearHydrateError() {
    this.hydrateError = null;
    this.emit();
  }

  clearFailures() {
    this.failures = [];
    this.emit();
  }

  retryHint() {
    return this.failures[0] ?? null;
  }
}

export const syncStatusStore = new DepotSyncStatusStore();

export function useSyncStatusStore() {
  // Lazy import of react to keep this module usable from persist without circular SSR issues at module load.
  // Callers in components should prefer the dedicated hook file.
  return syncStatusStore;
}
