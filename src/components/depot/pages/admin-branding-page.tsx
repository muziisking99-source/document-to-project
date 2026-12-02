import { toast } from "sonner";

import { AdminTabs } from "@/components/depot/admin-tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAdminStore } from "@/hooks/use-admin-store";
import { useDepotAuth } from "@/lib/depot-auth-context";
import { adminActorFromSession } from "@/lib/depot-admin/store";

export function AdminBrandingPage() {
  const session = useDepotAuth();
  const store = useAdminStore();
  const actor = adminActorFromSession(session);
  const b = store.branding;

  if (session.role !== "owner") {
    return (
      <div className="depot-page-in space-y-4">
        <section className="glass-panel space-y-3 rounded-2xl p-4">
          <h1 className="text-lg font-semibold">Admin · Documents & branding</h1>
          <AdminTabs />
          <p className="text-sm text-muted-foreground">Only the Owner can change branding and numbering.</p>
        </section>
      </div>
    );
  }

  return (
    <div className="depot-page-in space-y-4">
      <section className="glass-panel space-y-3 rounded-2xl p-4">
        <h1 className="text-lg font-semibold">Admin · Documents & branding</h1>
        <AdminTabs />
        <p className="text-sm text-muted-foreground">
          Company details and site-prefixed numbering (PO-EL-0001). Numbers are never reused.
        </p>
      </section>

      <section className="glass-panel space-y-3 rounded-2xl p-4">
        <label>
          <span className="depot-field-label">Company name</span>
          <Input value={b.companyName} onChange={(e) => store.updateBranding(actor, { companyName: e.target.value })} />
        </label>
        <label>
          <span className="depot-field-label">VAT number</span>
          <Input value={b.vatNumber} onChange={(e) => store.updateBranding(actor, { vatNumber: e.target.value })} />
        </label>
        <label>
          <span className="depot-field-label">Head-office address</span>
          <Input
            value={b.headOfficeAddress}
            onChange={(e) => store.updateBranding(actor, { headOfficeAddress: e.target.value })}
          />
        </label>
        <label className="inline-flex cursor-pointer items-center rounded-md border border-border px-3 py-2 text-sm">
          Upload logo
          <input
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                store.updateBranding(actor, { logoPath: `branding/${file.name}` });
                toast.success("Logo path recorded");
              }
            }}
          />
        </label>
        {b.logoPath && <p className="text-sm text-muted-foreground">Logo: {b.logoPath}</p>}
      </section>

      <section className="glass-panel space-y-3 rounded-2xl p-4">
        <h2 className="text-sm font-semibold">Numbering formats</h2>
        {(Object.keys(b.numbering) as (keyof typeof b.numbering)[]).map((key) => (
          <label key={key}>
            <span className="depot-field-label">{key}</span>
            <Input
              value={b.numbering[key]}
              onChange={(e) =>
                store.updateBranding(actor, { numbering: { ...b.numbering, [key]: e.target.value } })
              }
            />
          </label>
        ))}
        <Button type="button" onClick={() => toast.success("Branding saved")}>
          Save branding
        </Button>
      </section>
    </div>
  );
}
