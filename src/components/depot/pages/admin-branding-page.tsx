import { useState } from "react";
import { toast } from "sonner";

import { AdminTabs } from "@/components/depot/admin-tabs";
import { StatusPill } from "@/components/depot/status-pill";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAdminStore } from "@/hooks/use-admin-store";
import { useDepotAuth } from "@/lib/depot-auth-context";
import { adminActorFromSession } from "@/lib/depot-admin/store";

type Mode = "company" | "numbering" | "preview";

const MODES: { id: Mode; label: string }[] = [
  { id: "company", label: "1. Company" },
  { id: "numbering", label: "2. Numbering" },
  { id: "preview", label: "3. Preview" },
];

export function AdminBrandingPage() {
  const session = useDepotAuth();
  const store = useAdminStore();
  const actor = adminActorFromSession(session);
  const b = store.branding;
  const [mode, setMode] = useState<Mode>("company");

  if (session.role !== "owner") {
    return (
      <div className="depot-stagger space-y-4">
        <section className="glass-panel space-y-3 rounded-xl p-4">
          <h1 className="text-lg font-semibold">Admin · Documents & branding</h1>
          <AdminTabs />
          <p className="text-sm text-muted-foreground">Only the Owner can change branding and numbering.</p>
        </section>
      </div>
    );
  }

  const numberingKeys = Object.keys(b.numbering) as (keyof typeof b.numbering)[];

  return (
    <div className="depot-stagger space-y-4">
      <section className="glass-panel space-y-3 rounded-xl p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-lg font-semibold">Admin · Documents & branding</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Company details and site-prefixed numbering (PO-EL-0001). Numbers are never reused.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-sm">
            <StatusPill tone={b.logoPath ? "success" : "muted"} label={b.logoPath ? "Logo set" : "No logo"} />
            <StatusPill tone="muted" label={`${numberingKeys.length} number formats`} />
          </div>
        </div>
        <AdminTabs />
        <ol className="flex flex-wrap gap-2">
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

      {mode === "company" && (
        <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
          <section className="glass-panel space-y-3 rounded-xl p-4">
            <h2 className="text-sm font-semibold">Company identity</h2>
            <label>
              <span className="depot-field-label">Company name</span>
              <Input
                value={b.companyName}
                onChange={(e) => store.updateBranding(actor, { companyName: e.target.value })}
              />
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
            <div className="flex flex-wrap gap-2">
              <Button type="button" onClick={() => toast.success("Branding saved")}>
                Save branding
              </Button>
              <Button type="button" variant="outline" onClick={() => setMode("preview")}>
                Preview letterhead
              </Button>
            </div>
          </section>

          <section className="glass-panel space-y-3 rounded-xl p-4">
            <h2 className="text-sm font-semibold">Logo</h2>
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
            <p className="text-sm text-muted-foreground">
              {b.logoPath ? `Logo: ${b.logoPath}` : "No logo uploaded yet."}
            </p>
          </section>
        </div>
      )}

      {mode === "numbering" && (
        <section className="glass-panel space-y-3 rounded-xl p-4">
          <h2 className="text-sm font-semibold">Numbering formats</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {numberingKeys.map((key) => (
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
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" onClick={() => toast.success("Branding saved")}>
              Save branding
            </Button>
            <Button type="button" variant="outline" onClick={() => setMode("preview")}>
              Preview documents
            </Button>
          </div>
        </section>
      )}

      {mode === "preview" && (
        <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
          <section className="glass-panel space-y-4 rounded-xl p-6">
            <h2 className="text-xs font-bold uppercase text-muted-foreground">Letterhead preview</h2>
            <div className="rounded-lg border border-border/70 bg-background/60 p-5">
              <p className="text-xs text-muted-foreground">{b.logoPath ? `[Logo] ${b.logoPath}` : "[No logo]"}</p>
              <p className="mt-2 text-xl font-semibold">{b.companyName || "Company name"}</p>
              <p className="text-sm text-muted-foreground">VAT {b.vatNumber || "—"}</p>
              <p className="text-sm text-muted-foreground">{b.headOfficeAddress || "Head-office address"}</p>
            </div>
          </section>

          <section className="glass-table rounded-xl p-4">
            <h2 className="text-sm font-semibold">Document numbering</h2>
            <ul className="mt-3 space-y-2 text-sm">
              {numberingKeys.map((key) => (
                <li
                  key={key}
                  className="flex items-center justify-between gap-2 rounded-lg border border-border/70 px-3 py-2"
                >
                  <span className="text-muted-foreground">{key}</span>
                  <span className="font-medium">{b.numbering[key]}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
    </div>
  );
}
