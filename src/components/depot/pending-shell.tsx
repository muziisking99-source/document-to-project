import { Skeleton } from "@/components/ui/skeleton";

/** Shown while `/_app` beforeLoad (hydrate) or lazy route chunks resolve. */
export function DepotPendingShell() {
  return (
    <div className="relative min-h-[40vh] space-y-3 p-1" role="status" aria-live="polite" aria-label="Loading">
      <div className="depot-pending-bar" aria-hidden="true" />
      <Skeleton className="h-14 w-full rounded-xl" />
      <div className="grid gap-3 sm:grid-cols-3">
        <Skeleton className="h-24 rounded-xl" />
        <Skeleton className="h-24 rounded-xl" />
        <Skeleton className="h-24 rounded-xl" />
      </div>
      <Skeleton className="h-52 w-full rounded-xl" />
    </div>
  );
}
