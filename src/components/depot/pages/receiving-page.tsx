import { useMemo, useState } from "react";
import { toast } from "sonner";

import { useDepotShell } from "@/components/depot/app-shell";
import { ClaimControls } from "@/components/depot/claim-controls";
import { CommentThread } from "@/components/depot/comment-thread";
import { ScanField } from "@/components/depot/scan-field";
import { StatusPill } from "@/components/depot/status-pill";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useWarehouseStore } from "@/hooks/use-warehouse-store";
import { useDepotAuth } from "@/lib/depot-auth-context";
import { expiryWarning } from "@/lib/depot-warehouse/rules";
import { actorFromSession } from "@/lib/depot-warehouse/store";
import type { SiteCode } from "@/lib/depot-demo-data";

export function ReceivingPage() {
  const session = useDepotAuth();
  const { siteScope, role } = useDepotShell();
  const store = useWarehouseStore();
  const actor = actorFromSession(session);
  const site: SiteCode = siteScope === "ALL" ? (session.profile.siteCode ?? "EL") : siteScope;

  const [activeId, setActiveId] = useState<string | null>(null);
  const [supplier, setSupplier] = useState("Eastern Cape Foods");
  const [expiry, setExpiry] = useState(() => new Date().toISOString().slice(0, 10));
  const [allowExpired, setAllowExpired] = useState(false);

  const sessions = store.receiving.filter((r) => siteScope === "ALL" || r.site === siteScope);
  const active = sessions.find((s) => s.id === activeId) ?? sessions[0] ?? null;
  const claim = active
    ? store.claims.find(
        (c) =>
          c.claimableType === "receiving" &&
          c.claimableId === active.id &&
          (c.status === "active" || c.status === "idle"),
      )
    : null;
  const unmapped = store.unmapped.filter((u) => u.site === (active?.site ?? site));
  const expiryCheck = expiryWarning(expiry);

  const progress = useMemo(() => {
    if (!active) return 0;
    return active.lines.reduce((sum, l) => sum + l.qty, 0);
  }, [active]);

  function startSession() {
    try {
      const created = store.createReceiving(actor, site, supplier);
      store.claim(actor, "receiving", created.id, site);
      setActiveId(created.id);
      toast.success(`Opened ${created.number}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not start receiving");
    }
  }

  function onScan(code: string) {
    if (!active) {
      toast.error("Start a receiving session first");
      return;
    }
    if (!expiry) {
      toast.error("Enter expiry before scanning");
      return;
    }
    if (expiryCheck.level === "expired" && !allowExpired) {
      toast.error(expiryCheck.message ?? "Expired  supervisor override required");
      return;
    }
    if (expiryCheck.level === "near") {
      toast.message(expiryCheck.message ?? "Short-dated");
    }
    try {
      if (!claim || claim.claimedBy !== actor.id || claim.sessionId !== actor.sessionId) {
        store.claim(actor, "receiving", active.id, active.site);
      }
      const result = store.scanReceive(actor, active.id, code, expiry, 1);
      if (result.ignored) {
        toast.message("Duplicate scan ignored");
        return;
      }
      if (result.unknown) {
        toast.error("Unknown barcode  sent to unmapped queue");
        return;
      }
      toast.success("Line updated");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Scan failed");
    }
  }

  async function attachDeliveryNote(file: File | null) {
    if (!active || !file) return;
    try {
      const { uploadPickedFile } = await import("@/lib/depot-live/storage");
      const path = await uploadPickedFile(active.site, "delivery-notes", file);
      store.attachReceivingDeliveryNote(actor, active.id, path);
      toast.success("Delivery note uploaded");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Attach failed");
    }
  }

  function post() {
    if (!active) return;
    try {
      store.postReceiving(actor, active.id);
      toast.success("Stock posted");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Post failed");
    }
  }

  return (
    <div className="depot-stagger space-y-4 pb-24">
      <section className="glass-panel rounded-2xl p-4">
        <div className="flex flex-wrap items-end gap-3">
          <label className="min-w-[220px] flex-1">
            <span className="depot-field-label">Supplier</span>
            <Input value={supplier} onChange={(e) => setSupplier(e.target.value)} />
          </label>
          <label>
            <span className="depot-field-label">Expiry (required)</span>
            <Input type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} />
          </label>
          <Button type="button" onClick={startSession} disabled={role === "finance"}>
            New GRN · {site}
          </Button>
        </div>
        {expiryCheck.level !== "ok" && (
          <div
            className={`mt-3 rounded-lg border p-3 text-sm ${
              expiryCheck.level === "expired"
                ? "border-depot-danger/30 bg-depot-danger-soft text-depot-danger"
                : "border-depot-warning/30 bg-depot-warning-soft text-depot-warning"
            }`}
            role="status"
          >
            {expiryCheck.message}
            {expiryCheck.level === "expired" && (role === "owner" || role === "site_admin" || role === "supervisor") && (
              <label className="mt-2 flex items-center gap-2">
                <input type="checkbox" checked={allowExpired} onChange={(e) => setAllowExpired(e.target.checked)} />
                Supervisor override  allow expired receive
              </label>
            )}
          </div>
        )}
        <p className="mt-3 text-sm text-muted-foreground">
          Step 1 open GRN ? Step 2 attach DN photo ? Step 3 claim ? Step 4 scan ? Step 5 post. Unknown codes go to the queue.
        </p>
      </section>

      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <section key={active?.id ?? "no-grn"} className="glass-panel depot-panel-in rounded-2xl p-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div>
              <h2 className="font-semibold">{active ? active.number : "No active GRN"}</h2>
              {active?.deliveryNotePath && (
                <p className="text-sm text-muted-foreground">DN: {active.deliveryNotePath}</p>
              )}
            </div>
            {active && <StatusPill tone={active.status === "posted" ? "success" : "pending"} label={active.status} />}
          </div>
          {active && (
            <div className="mb-3 space-y-3">
              <ClaimControls
                session={session}
                claim={claim}
                claimableType="receiving"
                claimableId={active.id}
                site={active.site}
              />
              {active.status !== "posted" && (
                <label className="inline-flex cursor-pointer items-center rounded-md border border-border px-3 py-2 text-sm">
                  Upload delivery note photo
                  <input
                    type="file"
                    accept="image/*,application/pdf"
                    className="hidden"
                    onChange={(e) => attachDeliveryNote(e.target.files?.[0] ?? null)}
                  />
                </label>
              )}
            </div>
          )}
          <ScanField onScan={onScan} disabled={!active || active.status === "posted"} />
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-muted">
            <div className="h-full bg-primary transition-all duration-200" style={{ width: `${Math.min(100, progress * 4)}%` }} />
          </div>
          <div className="mt-4 space-y-2">
            {(active?.lines ?? []).map((line) => {
              const product = store.products.find((p) => p.id === line.productId);
              return (
                <div key={line.id} className="flex items-center justify-between rounded-lg border border-border/70 bg-background/45 px-3 py-2 text-sm">
                  <div>
                    <p className="font-medium">{product?.name}</p>
                    <p className="text-muted-foreground">Exp {line.expiryDate} · batch {line.batchCode}</p>
                  </div>
                  <p className="text-lg font-bold">{line.qty}</p>
                </div>
              );
            })}
            {active && active.lines.length === 0 && (
              <p className="text-sm text-muted-foreground">Scan the first item to start counting.</p>
            )}
          </div>
        </section>

        <section className="space-y-4">
          <div className="glass-table rounded-2xl p-4">
            <h3 className="text-sm font-semibold">Sessions</h3>
            <ul className="mt-3 space-y-2">
              {sessions.map((s) => (
                <li key={s.id}>
                  <button
                    type="button"
                    className={`w-full rounded-lg border px-3 py-2 text-left text-sm ${active?.id === s.id ? "border-primary bg-primary/10" : "border-border bg-background/40"}`}
                    onClick={() => setActiveId(s.id)}
                  >
                    {s.number} · {s.supplierName}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div className="glass-table rounded-2xl p-4">
            <h3 className="text-sm font-semibold">Unmapped barcodes</h3>
            {unmapped.length === 0 ? (
              <p className="mt-3 text-sm text-muted-foreground">No unmapped codes for this site.</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {unmapped.map((u) => (
                  <li key={u.id} className="rounded-lg border border-border/70 px-3 py-2 text-sm">
                    <p className="font-medium">{u.code}</p>
                    <p className="text-muted-foreground">{u.receipt}</p>
                    <Button
                      type="button"
                      size="sm"
                      className="mt-2"
                      variant="outline"
                      onClick={() => {
                        try {
                          store.mapUnmappedBarcode(actor, u.id, store.products[0]!.id);
                          toast.success("Mapped to first catalogue product (demo)");
                        } catch (error) {
                          toast.error(error instanceof Error ? error.message : "Map failed");
                        }
                      }}
                    >
                      Map on floor
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>

      {active && <CommentThread recordType="delivery" recordId={active.id} site={active.site} />}

      {active && active.status !== "posted" && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border/70 bg-background/85 px-4 py-3 backdrop-blur-md">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">{progress} units scanned on {active.number}</p>
            <Button type="button" onClick={post}>
              Finish & post stock
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
