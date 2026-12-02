import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StatusPill } from "@/components/depot/status-pill";
import { canTakeOverClaim } from "@/lib/depot-warehouse/rules";
import { actorFromSession, type WorkClaim, warehouseStore } from "@/lib/depot-warehouse/store";
import type { DepotSession } from "@/lib/depot-warehouse/session";
import type { SiteCode } from "@/lib/depot-demo-data";

export function ClaimControls({
  session,
  claim,
  claimableType,
  claimableId,
  site,
}: {
  session: DepotSession;
  claim: WorkClaim | null | undefined;
  claimableType: WorkClaim["claimableType"];
  claimableId: string;
  site: SiteCode;
}) {
  const actor = actorFromSession(session);
  const [reason, setReason] = useState("");
  const canTakeOver = canTakeOverClaim(session.role);
  const heldByOther = Boolean(claim && claim.claimedBy !== actor.id && (claim.status === "active" || claim.status === "idle"));

  return (
    <div className="space-y-2 rounded-xl border border-border/70 bg-background/45 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-medium">Work claim</p>
          {claim ? (
            <p className="text-sm text-muted-foreground">
              {claim.claimedByName} · {claim.status}
              {claim.status === "idle" ? " (stale over 15 min)" : ""}
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">Not claimed</p>
          )}
        </div>
        {claim && <StatusPill tone={claim.status === "idle" ? "warning" : claim.status === "active" ? "pending" : "muted"} label={claim.status} />}
      </div>

      {(heldByOther || claim?.status === "idle") && canTakeOver && (
        <label className="block">
          <span className="depot-field-label">Take-over / release reason</span>
          <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Required for take-over or release" />
        </label>
      )}

      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            try {
              warehouseStore.claim(actor, claimableType, claimableId, site, heldByOther ? reason : undefined);
              toast.success(heldByOther ? "Take-over complete" : "Claimed");
              setReason("");
            } catch (error) {
              toast.error(error instanceof Error ? error.message : "Claim failed");
            }
          }}
        >
          {heldByOther ? "Supervisor take over" : "Claim"}
        </Button>
        {claim && (claim.claimedBy === actor.id || canTakeOver) && claim.status !== "released" && (
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              try {
                warehouseStore.releaseClaim(actor, claimableType, claimableId, reason || "Released by user");
                toast.message("Claim released");
                setReason("");
              } catch (error) {
                toast.error(error instanceof Error ? error.message : "Release failed");
              }
            }}
          >
            Release
          </Button>
        )}
      </div>
    </div>
  );
}
