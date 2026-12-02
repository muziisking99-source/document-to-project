import { useState } from "react";
import { toast } from "sonner";

import { AdminTabs } from "@/components/depot/admin-tabs";
import { useDepotShell } from "@/components/depot/app-shell";
import { StatusPill } from "@/components/depot/status-pill";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAdminStore } from "@/hooks/use-admin-store";
import { isSiteInScope } from "@/lib/depot-access";
import { useDepotAuth } from "@/lib/depot-auth-context";
import { adminActorFromSession } from "@/lib/depot-admin/store";
import type { SiteCode } from "@/lib/depot-demo-data";

export function AdminSitesPage() {
  const session = useDepotAuth();
  const { siteScope } = useDepotShell();
  const store = useAdminStore();
  const actor = adminActorFromSession(session);
  const sites = store.sites.filter((s) => siteScope === "ALL" || isSiteInScope(siteScope, s.code));
  const [code, setCode] = useState<SiteCode>(sites[0]?.code ?? "EL");
  const site = store.sites.find((s) => s.code === code)!;

  return (
    <div className="depot-page-in space-y-4">
      <section className="glass-panel space-y-3 rounded-2xl p-4">
        <h1 className="text-lg font-semibold">Admin · Sites</h1>
        <AdminTabs />
        <p className="text-sm text-muted-foreground">
          Exactly two warehouses. No adds or deletes. Owner can deactivate only when clear of open work.
        </p>
      </section>

      <div className="flex flex-wrap gap-2">
        {sites.map((s) => (
          <Button key={s.code} type="button" size="sm" variant={code === s.code ? "default" : "outline"} onClick={() => setCode(s.code)}>
            {s.name}
          </Button>
        ))}
      </div>

      <section className="glass-panel space-y-3 rounded-2xl p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">
            {site.name} ({site.code})
          </h2>
          <StatusPill tone={site.active ? "success" : "danger"} label={site.active ? "active" : "inactive"} />
        </div>
        <label>
          <span className="depot-field-label">Address</span>
          <Input value={site.address} onChange={(e) => store.updateSite(actor, site.code, { address: e.target.value })} />
        </label>
        <label>
          <span className="depot-field-label">Contact</span>
          <Input value={site.contact} onChange={(e) => store.updateSite(actor, site.code, { contact: e.target.value })} />
        </label>
        <label>
          <span className="depot-field-label">Picking cut-off</span>
          <Input value={site.pickingCutoffTime} onChange={(e) => store.updateSite(actor, site.code, { pickingCutoffTime: e.target.value })} />
        </label>
        <label>
          <span className="depot-field-label">Stale claim timeout (minutes)</span>
          <Input
            type="number"
            value={site.staleClaimTimeoutMinutes}
            onChange={(e) => store.updateSite(actor, site.code, { staleClaimTimeoutMinutes: Number(e.target.value) })}
          />
        </label>
        <label>
          <span className="depot-field-label">Letterhead address</span>
          <Input value={site.letterheadAddress} onChange={(e) => store.updateSite(actor, site.code, { letterheadAddress: e.target.value })} />
        </label>
        <Button type="button" onClick={() => toast.success("Site settings saved")}>
          Save
        </Button>
      </section>
    </div>
  );
}
