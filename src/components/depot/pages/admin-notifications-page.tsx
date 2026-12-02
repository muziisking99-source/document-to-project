import { useState } from "react";
import { toast } from "sonner";

import { AdminTabs } from "@/components/depot/admin-tabs";
import { useDepotShell } from "@/components/depot/app-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAdminStore } from "@/hooks/use-admin-store";
import { useOpsStore } from "@/hooks/use-ops-store";
import { useDepotAuth } from "@/lib/depot-auth-context";
import { adminActorFromSession } from "@/lib/depot-admin/store";
import type { SiteCode } from "@/lib/depot-demo-data";

export function AdminNotificationsPage() {
  const session = useDepotAuth();
  const { role } = useDepotShell();
  const store = useAdminStore();
  const ops = useOpsStore();
  const actor = adminActorFromSession(session);
  const isOwner = role === "owner";
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [site, setSite] = useState<SiteCode | "ALL">(session.profile.siteCode ?? "EL");
  const [sendSite, setSendSite] = useState<SiteCode | "ALL">("EL");
  const [alertType, setAlertType] = useState("low_stock");

  return (
    <div className="depot-page-in space-y-4">
      <section className="glass-panel space-y-3 rounded-2xl p-4">
        <h1 className="text-lg font-semibold">Admin · Notifications</h1>
        <AdminTabs />
        <p className="text-sm text-muted-foreground">
          Templates, defaults, announcements, and site-scoped WhatsApp/email. Live mode queues `outbound_messages` and calls the `send-notification` edge function when deployed.
        </p>
      </section>

      {isOwner && (
        <section className="glass-panel space-y-3 rounded-2xl p-4">
          <h2 className="text-sm font-semibold">Send alert (WhatsApp / email)</h2>
          <select
            className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
            value={alertType}
            onChange={(e) => setAlertType(e.target.value)}
          >
            <option value="low_stock">Low stock</option>
            <option value="near_expiry">Near expiry</option>
            <option value="approval_waiting">Approval waiting</option>
            <option value="bank_detail_approval">Bank detail approval</option>
          </select>
          <select
            className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
            value={sendSite}
            onChange={(e) => setSendSite(e.target.value as SiteCode | "ALL")}
          >
            <option value="EL">East London only</option>
            <option value="PE">Port Elizabeth only</option>
            <option value="ALL">All staff</option>
          </select>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              onClick={() => {
                const msgs = ops.sendAlert({
                  alertType,
                  site: sendSite,
                  channel: "whatsapp",
                  vars: { product: "Maize meal", days: "30", record: alertType },
                });
                toast.success(`WhatsApp queued to ${msgs.length} recipients on ${sendSite}`);
              }}
            >
              Send WhatsApp
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                const msgs = ops.sendAlert({
                  alertType,
                  site: sendSite,
                  channel: "email",
                  vars: { product: "Maize meal", days: "30", record: alertType, supplier: "Eastern Cape Foods" },
                });
                toast.success(`Email queued to ${msgs.length} recipients on ${sendSite}`);
              }}
            >
              Send email
            </Button>
          </div>
          <ul className="max-h-40 space-y-1 overflow-auto text-sm">
            {ops.outbound.slice(0, 8).map((m) => (
              <li key={m.id} className="rounded border border-border px-2 py-1">
                {m.channel} → {m.to} · {m.site} · {m.status}
              </li>
            ))}
          </ul>
        </section>
      )}

      {isOwner && (
        <>
          <section className="glass-panel space-y-3 rounded-2xl p-4">
            <h2 className="text-sm font-semibold">Default alert rules</h2>
            <label>
              <span className="depot-field-label">Near-expiry window (days)</span>
              <Input
                type="number"
                value={store.alertDefaults.nearExpiryDays}
                onChange={(e) => store.updateAlertDefaults(actor, { nearExpiryDays: Number(e.target.value) })}
              />
            </label>
          </section>

          <section className="glass-table overflow-hidden rounded-2xl">
            <div className="border-b border-border/70 px-4 py-3 text-sm font-semibold">Templates</div>
            <ul className="divide-y divide-border/60">
              {store.templates.map((t) => (
                <li key={t.id} className="space-y-2 px-4 py-3 text-sm">
                  <p className="font-medium">
                    {t.alertType} · {t.channel}
                  </p>
                  <Input
                    value={t.subject}
                    onChange={(e) => store.updateTemplate(actor, t.id, { subject: e.target.value })}
                  />
                  <Input value={t.body} onChange={(e) => store.updateTemplate(actor, t.id, { body: e.target.value })} />
                  <p className="text-muted-foreground">Deep link: {t.deepLinkPath}</p>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}

      <section className="glass-panel space-y-3 rounded-2xl p-4">
        <h2 className="text-sm font-semibold">Announcements</h2>
        <Input placeholder="Title" value={title} onChange={(e) => setTitle(e.target.value)} />
        <Input placeholder="Body" value={body} onChange={(e) => setBody(e.target.value)} />
        <select
          className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
          value={site}
          onChange={(e) => setSite(e.target.value as SiteCode | "ALL")}
        >
          {isOwner && <option value="ALL">All staff</option>}
          <option value="EL">East London</option>
          <option value="PE">Port Elizabeth</option>
        </select>
        <Button
          type="button"
          onClick={() => {
            try {
              store.postAnnouncement(actor, { title, body, site });
              toast.success("Announcement posted");
              setTitle("");
              setBody("");
            } catch (error) {
              toast.error(error instanceof Error ? error.message : "Failed");
            }
          }}
        >
          Post announcement
        </Button>
        <ul className="space-y-2 text-sm">
          {store.announcements.map((a) => (
            <li key={a.id} className="rounded-lg border border-border px-3 py-2">
              <p className="font-medium">
                {a.title} · {a.site}
              </p>
              <p className="text-muted-foreground">
                {a.body} — {a.postedBy}
              </p>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
