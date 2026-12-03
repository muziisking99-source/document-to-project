import { useState } from "react";
import { toast } from "sonner";

import { AdminTabs } from "@/components/depot/admin-tabs";
import { useDepotShell } from "@/components/depot/app-shell";
import { StatusPill } from "@/components/depot/status-pill";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAdminStore } from "@/hooks/use-admin-store";
import { useOpsStore } from "@/hooks/use-ops-store";
import { useDepotAuth } from "@/lib/depot-auth-context";
import { adminActorFromSession } from "@/lib/depot-admin/store";
import type { SiteCode } from "@/lib/depot-demo-data";

type Mode = "send" | "templates" | "announcements";

const ALL_MODES: { id: Mode; label: string; ownerOnly: boolean }[] = [
  { id: "send", label: "Send alert", ownerOnly: true },
  { id: "templates", label: "Templates & rules", ownerOnly: true },
  { id: "announcements", label: "Announcements", ownerOnly: false },
];

const SELECT_CLASS = "flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm";

export function AdminNotificationsPage() {
  const session = useDepotAuth();
  const { role } = useDepotShell();
  const store = useAdminStore();
  const ops = useOpsStore();
  const actor = adminActorFromSession(session);
  const isOwner = role === "owner";

  const modes = ALL_MODES.filter((m) => isOwner || !m.ownerOnly).map((m, i) => ({
    ...m,
    label: `${i + 1}. ${m.label}`,
  }));
  const [mode, setMode] = useState<Mode>(isOwner ? "send" : "announcements");
  const activeMode: Mode = modes.some((m) => m.id === mode) ? mode : "announcements";

  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [site, setSite] = useState<SiteCode | "ALL">(session.profile.siteCode ?? "EL");
  const [sendSite, setSendSite] = useState<SiteCode | "ALL">("EL");
  const [alertType, setAlertType] = useState("low_stock");
  const [templateId, setTemplateId] = useState<string | null>(null);
  const [announcementId, setAnnouncementId] = useState<string | null>(null);

  const selectedTemplate = store.templates.find((t) => t.id === templateId) ?? store.templates[0] ?? null;
  const selectedAnnouncement =
    store.announcements.find((a) => a.id === announcementId) ?? store.announcements[0] ?? null;

  return (
    <div className="depot-stagger space-y-4">
      <section className="glass-panel space-y-3 rounded-xl p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-lg font-semibold">Admin · Notifications</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Templates, defaults, announcements, and site-scoped WhatsApp/email. Live mode queues
              `outbound_messages` and calls the `send-notification` edge function when deployed.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-sm">
            <StatusPill tone="muted" label={`${store.announcements.length} announcements`} />
            {isOwner && <StatusPill tone="pending" label={`${ops.outbound.length} queued`} />}
          </div>
        </div>
        <AdminTabs />
        <ol className="flex flex-wrap gap-2">
          {modes.map((m) => (
            <li key={m.id}>
              <button
                type="button"
                className={`inline-flex rounded-full border px-3 py-1 text-xs font-medium ${
                  activeMode === m.id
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

      {isOwner && activeMode === "send" && (
        <div className="grid gap-4 lg:grid-cols-[1fr_1fr]">
          <section className="glass-panel space-y-3 rounded-xl p-4">
            <h2 className="text-sm font-semibold">Send alert (WhatsApp / email)</h2>
            <label>
              <span className="depot-field-label">Alert type</span>
              <select className={SELECT_CLASS} value={alertType} onChange={(e) => setAlertType(e.target.value)}>
                <option value="low_stock">Low stock</option>
                <option value="near_expiry">Near expiry</option>
                <option value="approval_waiting">Approval waiting</option>
                <option value="bank_detail_approval">Bank detail approval</option>
              </select>
            </label>
            <label>
              <span className="depot-field-label">Audience</span>
              <select
                className={SELECT_CLASS}
                value={sendSite}
                onChange={(e) => setSendSite(e.target.value as SiteCode | "ALL")}
              >
                <option value="EL">East London only</option>
                <option value="PE">Port Elizabeth only</option>
                <option value="ALL">All staff</option>
              </select>
            </label>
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
          </section>

          <section className="glass-table rounded-xl p-4">
            <h2 className="text-sm font-semibold">Recent outbound</h2>
            <ul className="mt-3 max-h-72 space-y-2 overflow-auto text-sm">
              {ops.outbound.slice(0, 8).map((m) => (
                <li
                  key={m.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-border/70 px-3 py-2"
                >
                  <span>
                    {m.channel} · {m.to} · {m.site}
                  </span>
                  <span className="text-muted-foreground">{m.status}</span>
                </li>
              ))}
              {ops.outbound.length === 0 && <li className="text-muted-foreground">Nothing queued yet.</li>}
            </ul>
          </section>
        </div>
      )}

      {isOwner && activeMode === "templates" && (
        <div className="space-y-4">
          <section className="glass-panel space-y-3 rounded-xl p-4">
            <h2 className="text-sm font-semibold">Default alert rules</h2>
            <label>
              <span className="depot-field-label">Near-expiry window (days)</span>
              <Input
                type="number"
                className="max-w-xs"
                value={store.alertDefaults.nearExpiryDays}
                onChange={(e) => store.updateAlertDefaults(actor, { nearExpiryDays: Number(e.target.value) })}
              />
            </label>
          </section>

          <div className="grid gap-4 lg:grid-cols-[1fr_1.2fr]">
            <section className="glass-table overflow-hidden rounded-xl">
              <div className="border-b border-border/70 px-4 py-3 text-sm font-semibold">
                Templates ({store.templates.length})
              </div>
              <ul className="divide-y divide-border/60">
                {store.templates.map((t) => (
                  <li key={t.id}>
                    <button
                      type="button"
                      className={`w-full px-4 py-3 text-left text-sm ${
                        selectedTemplate?.id === t.id ? "bg-accent/50" : ""
                      }`}
                      onClick={() => setTemplateId(t.id)}
                    >
                      <p className="font-medium">
                        {t.alertType} · {t.channel}
                      </p>
                      <p className="truncate text-muted-foreground">{t.subject}</p>
                    </button>
                  </li>
                ))}
                {store.templates.length === 0 && (
                  <li className="px-4 py-6 text-sm text-muted-foreground">No templates configured.</li>
                )}
              </ul>
            </section>

            <section className="glass-panel space-y-3 rounded-xl p-4">
              {!selectedTemplate ? (
                <p className="text-sm text-muted-foreground">Select a template to edit.</p>
              ) : (
                <>
                  <h2 className="text-sm font-semibold">
                    {selectedTemplate.alertType} · {selectedTemplate.channel}
                  </h2>
                  <label>
                    <span className="depot-field-label">Subject</span>
                    <Input
                      value={selectedTemplate.subject}
                      onChange={(e) => store.updateTemplate(actor, selectedTemplate.id, { subject: e.target.value })}
                    />
                  </label>
                  <label>
                    <span className="depot-field-label">Body</span>
                    <Input
                      value={selectedTemplate.body}
                      onChange={(e) => store.updateTemplate(actor, selectedTemplate.id, { body: e.target.value })}
                    />
                  </label>
                  <p className="text-sm text-muted-foreground">Deep link: {selectedTemplate.deepLinkPath}</p>
                </>
              )}
            </section>
          </div>
        </div>
      )}

      {activeMode === "announcements" && (
        <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
          <section className="glass-table overflow-hidden rounded-xl">
            <div className="border-b border-border/70 px-4 py-3 text-sm font-semibold">
              Announcements ({store.announcements.length})
            </div>
            <ul className="divide-y divide-border/60">
              {store.announcements.map((a) => (
                <li key={a.id}>
                  <button
                    type="button"
                    className={`w-full px-4 py-3 text-left text-sm ${
                      selectedAnnouncement?.id === a.id ? "bg-accent/50" : ""
                    }`}
                    onClick={() => setAnnouncementId(a.id)}
                  >
                    <p className="font-medium">
                      {a.title} · {a.site}
                    </p>
                    <p className="truncate text-muted-foreground">
                      {a.body} · {a.postedBy}
                    </p>
                  </button>
                </li>
              ))}
              {store.announcements.length === 0 && (
                <li className="px-4 py-6 text-sm text-muted-foreground">No announcements yet.</li>
              )}
            </ul>
          </section>

          <div className="space-y-4">
            <section className="glass-panel space-y-3 rounded-xl p-4">
              <h2 className="text-sm font-semibold">Post announcement</h2>
              <Input placeholder="Title" value={title} onChange={(e) => setTitle(e.target.value)} />
              <Input placeholder="Body" value={body} onChange={(e) => setBody(e.target.value)} />
              <select
                className={SELECT_CLASS}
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
            </section>

            {selectedAnnouncement && (
              <section className="glass-panel space-y-2 rounded-xl p-4 text-sm">
                <h2 className="text-sm font-semibold">{selectedAnnouncement.title}</h2>
                <p>{selectedAnnouncement.body}</p>
                <p className="text-muted-foreground">
                  {selectedAnnouncement.site} · posted by {selectedAnnouncement.postedBy}
                </p>
              </section>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
