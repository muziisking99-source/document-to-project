import { Skeleton } from "@/components/ui/skeleton";

/** Shown while `/_app` beforeLoad (hydrate) or lazy route chunks resolve. */
export function DepotPendingShell() {
  return (
    <div className="relative min-h-[40vh] space-y-4 p-1" role="status" aria-live="polite" aria-label="Loading">
      <div className="depot-pending-bar" aria-hidden="true" />
      <Skeleton className="h-16 w-full rounded-2xl" />
      <div className="grid gap-4 md:grid-cols-2">
        <Skeleton className="h-40 rounded-2xl" />
        <Skeleton className="h-40 rounded-2xl" />
      </div>
      <Skeleton className="h-56 w-full rounded-2xl" />
    </div>
  );
}
