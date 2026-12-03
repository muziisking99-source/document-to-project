import { useEffect, useState } from "react";
import { toast } from "sonner";

import { AdminTabs } from "@/components/depot/admin-tabs";
import { useDepotShell } from "@/components/depot/app-shell";
import { StatusPill } from "@/components/depot/status-pill";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAdminStore } from "@/hooks/use-admin-store";
import { isSiteInScope } from "@/lib/depot-access";
import { useDepotAuth } from "@/lib/depot-auth-context";
import { adminActorFromSession, type AdminSiteSettings } from "@/lib/depot-admin/store";
import type { SiteCode } from "@/lib/depot-demo-data";

type Mode = "select" | "settings" | "status";

const MODES: { id: Mode; label: string }[] = [
  { id: "select", label: "1. Select warehouse" },
  { id: "settings", label: "2. Settings" },
  { id: "status", label: "3. Status" },
];

type SettingsDraft = Pick<
  AdminSiteSettings,
  "address" | "contact" | "pickingCutoffTime" | "staleClaimTimeoutMinutes" | "letterheadAddress"
>;

function draftFrom(site: AdminSiteSettings): SettingsDraft {
  return {
    address: site.address,
    contact: site.contact,
    pickingCutoffTime: site.pickingCutoffTime,
    staleClaimTimeoutMinutes: site.staleClaimTimeoutMinutes,
    letterheadAddress: site.letterheadAddress,
  };
}

export function AdminSitesPage() {
  const session = useDepotAuth();
  const { siteScope, role } = useDepotShell();
  const store = useAdminStore();
  const actor = adminActorFromSession(session);
  const isOwner = role === "owner";
  const sites = store.sites.filter((s) => siteScope === "ALL" || isSiteInScope(siteScope, s.code));

  const [mode, setMode] = useState<Mode>("select");
  const [code, setCode] = useState<SiteCode>(sites[0]?.code ?? "EL");
  const site = store.sites.find((s) => s.code === code)!;
  const [draft, setDraft] = useState<SettingsDraft>(() => draftFrom(site));
  const [confirmDeactivate, setConfirmDeactivate] = useState(false);

  useEffect(() => {
    const current = store.sites.find((s) => s.code === code);
    if (current) setDraft(draftFrom(current));
    setConfirmDeactivate(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code]);

  const activeCount = sites.filter((s) => s.active).length;
  const dirty = (Object.keys(draft) as (keyof SettingsDraft)[]).some((k) => draft[k] !== site[k]);

  function pickSite(next: SiteCode) {
    setCode(next);
    setMode("settings");
  }

  function saveSettings() {
    try {
      store.updateSite(actor, site.code, draft);
      toast.success("Site settings saved");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Save failed");
    }
  }

  function setActive(active: boolean) {
    try {
      store.updateSite(actor, site.code, { active });
      setConfirmDeactivate(false);
      toast.success(active ? "Site activated" : "Site deactivated");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Status change failed");
    }
  }

  return (
    <div className="depot-stagger space-y-4">
      <section className="glass-panel rounded-xl p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold tracking-tight">Admin · Sites</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Exactly two warehouses. No adds or deletes. Owner can deactivate only when clear of open work.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-sm">
            <StatusPill tone="muted" label={`${sites.length} warehouses`} />
            <StatusPill tone="success" label={`${activeCount} active`} />
            <StatusPill tone="muted" label={`Working on ${site.name}`} />
          </div>
        </div>

        <div className="mt-3">
          <AdminTabs />
        </div>

        <ol className="mt-4 flex flex-wrap gap-2">
          {MODES.map((m) => (
            <li key={m.id}>
              <button
                type="button"
                className={`inline-flex rounded-full border px-3 py-1 text-xs font-medium ${
                  mode === m.id
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border/60 text-muted-foreground hover:border-border hover:text-foreground"
                }`}
                onClick={() => setMode(m.id)}
              >
                {m.label}
              </button>
            </li>
          ))}
        </ol>
      </section>

      {mode === "select" && (
        <section className="glass-panel rounded-xl p-4">
          <h2 className="text-sm font-semibold">Choose a warehouse</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Pick the site you want to configure. Settings and status apply to that warehouse only.
          </p>
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            {sites.map((s) => (
              <button
                key={s.code}
                type="button"
                className={`rounded-lg border px-4 py-4 text-left text-sm ${
                  code === s.code ? "border-primary bg-primary/10" : "border-border hover:border-primary/40"
                }`}
                onClick={() => pickSite(s.code)}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium">
                    {s.name} ({s.code})
                  </span>
                  <StatusPill tone={s.active ? "success" : "danger"} label={s.active ? "active" : "inactive"} />
                </div>
                <p className="mt-1 text-muted-foreground">{s.address || "No address set"}</p>
                <p className="text-muted-foreground">Cut-off {s.pickingCutoffTime || "—"}</p>
              </button>
            ))}
            {sites.length === 0 && (
              <p className="text-sm text-muted-foreground">No warehouses in your current scope.</p>
            )}
          </div>
        </section>
      )}

      {mode === "settings" && (
        <section className="glass-panel depot-panel-in space-y-3 rounded-xl p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">
              {site.name} ({site.code}) · Settings
            </h2>
            <StatusPill tone={site.active ? "success" : "danger"} label={site.active ? "active" : "inactive"} />
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <label className="space-y-1 text-sm">
              <span className="depot-field-label">Address</span>
              <Input value={draft.address} onChange={(e) => setDraft({ ...draft, address: e.target.value })} />
            </label>
            <label className="space-y-1 text-sm">
              <span className="depot-field-label">Contact</span>
              <Input value={draft.contact} onChange={(e) => setDraft({ ...draft, contact: e.target.value })} />
            </label>
            <label className="space-y-1 text-sm">
              <span className="depot-field-label">Picking cut-off</span>
              <Input
                value={draft.pickingCutoffTime}
                onChange={(e) => setDraft({ ...draft, pickingCutoffTime: e.target.value })}
              />
            </label>
            <label className="space-y-1 text-sm">
              <span className="depot-field-label">Stale claim timeout (minutes)</span>
              <Input
                type="number"
                value={draft.staleClaimTimeoutMinutes}
                onChange={(e) => setDraft({ ...draft, staleClaimTimeoutMinutes: Number(e.target.value) })}
              />
            </label>
            <label className="space-y-1 text-sm md:col-span-2">
              <span className="depot-field-label">Letterhead address</span>
              <Input
                value={draft.letterheadAddress}
                onChange={(e) => setDraft({ ...draft, letterheadAddress: e.target.value })}
              />
            </label>
          </div>
          <div className="flex flex-wrap gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setMode("select")}>
              Back to warehouses
            </Button>
            <Button type="button" variant="outline" disabled={!dirty} onClick={() => setDraft(draftFrom(site))}>
              Reset
            </Button>
            <Button type="button" disabled={!dirty} onClick={saveSettings}>
              Save
            </Button>
          </div>
        </section>
      )}

      {mode === "status" && (
        <section className="glass-panel depot-panel-in space-y-4 rounded-xl p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">
              {site.name} ({site.code}) · Status
            </h2>
            <StatusPill tone={site.active ? "success" : "danger"} label={site.active ? "active" : "inactive"} />
          </div>

          {!isOwner ? (
            <p className="text-sm text-muted-foreground">
              Only the Owner can activate or deactivate a warehouse. Site Admins can edit settings in step 2.
            </p>
          ) : site.active ? (
            <div className="space-y-3 text-sm">
              <p className="text-muted-foreground">
                Deactivating hides this warehouse from daily operations. Make sure there is no open receiving,
                picking or dispatch work first.
              </p>
              {!confirmDeactivate ? (
                <Button type="button" variant="outline" onClick={() => setConfirmDeactivate(true)}>
                  Deactivate {site.name}
                </Button>
              ) : (
                <div className="rounded-lg border border-depot-warning/30 bg-depot-warning-soft p-3">
                  <p>
                    Confirm: deactivate <span className="font-medium">{site.name}</span>?
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Button type="button" variant="outline" size="sm" onClick={() => setConfirmDeactivate(false)}>
                      Cancel
                    </Button>
                    <Button type="button" size="sm" onClick={() => setActive(false)}>
                      Yes, deactivate
                    </Button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3 text-sm">
              <p className="text-muted-foreground">This warehouse is inactive. Re-activate it to resume operations.</p>
              <Button type="button" onClick={() => setActive(true)}>
                Activate {site.name}
              </Button>
            </div>
          )}

          <div className="border-t border-border/60 pt-3">
            <Button type="button" variant="outline" size="sm" onClick={() => setMode("select")}>
              Back to warehouses
            </Button>
          </div>
        </section>
      )}
    </div>
  );
}
