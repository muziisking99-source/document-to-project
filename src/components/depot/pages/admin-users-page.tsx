import { useMemo, useState } from "react";
import { toast } from "sonner";

import { AdminTabs } from "@/components/depot/admin-tabs";
import { useDepotShell } from "@/components/depot/app-shell";
import { StatusPill } from "@/components/depot/status-pill";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAdminStore } from "@/hooks/use-admin-store";
import { allowedInviteRoles, isSiteInScope } from "@/lib/depot-access";
import { useDepotAuth } from "@/lib/depot-auth-context";
import { adminActorFromSession } from "@/lib/depot-admin/store";
import { getRoleLabel, getSiteLabel, type DepotRole, type SiteCode } from "@/lib/depot-demo-data";

export function AdminUsersPage() {
  const session = useDepotAuth();
  const { siteScope, role } = useDepotShell();
  const store = useAdminStore();
  const actor = adminActorFromSession(session);
  const inviteRoles = allowedInviteRoles(role);

  const users = useMemo(
    () =>
      store.users.filter(
        (u) => siteScope === "ALL" || u.site === null || isSiteInScope(siteScope, u.site),
      ),
    [store.users, siteScope],
  );

  const [selectedId, setSelectedId] = useState(users[0]?.id ?? "");
  const selected = store.users.find((u) => u.id === selectedId) ?? null;
  const [form, setForm] = useState({
    name: "",
    email: "",
    phone: "",
    role: (inviteRoles[0] ?? "clerk_picker") as DepotRole,
    site: (session.profile.siteCode ?? "EL") as SiteCode | null,
  });

  return (
    <div className="depot-stagger space-y-4">
      <section className="glass-panel space-y-3 rounded-2xl p-4">
        <h1 className="text-lg font-semibold">Admin · Users & roles</h1>
        <AdminTabs />
        <p className="text-sm text-muted-foreground">
          Users are never deleted  disable and re-enable only. The Owner account cannot be disabled.
        </p>
      </section>

      <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
        <section className="glass-table overflow-hidden rounded-2xl">
          <div className="border-b border-border/70 px-4 py-3 text-sm font-semibold">Staff</div>
          <ul className="divide-y divide-border/60">
            {users.map((u) => (
              <li key={u.id}>
                <button
                  type="button"
                  className={`flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-sm ${
                    selectedId === u.id ? "bg-accent/50" : ""
                  }`}
                  onClick={() => setSelectedId(u.id)}
                >
                  <span>
                    <span className="block font-medium">{u.name}</span>
                    <span className="text-muted-foreground">
                      {getRoleLabel(u.role)} · {getSiteLabel(u.site)}
                    </span>
                  </span>
                  <StatusPill
                    tone={u.status === "active" ? "success" : u.status === "invited" ? "pending" : "muted"}
                    label={u.status}
                  />
                </button>
              </li>
            ))}
          </ul>
        </section>

        <section className="glass-panel space-y-3 rounded-2xl p-4">
          {selected ? (
            <>
              <h2 className="text-sm font-semibold">{selected.name}</h2>
              <p className="text-sm text-muted-foreground">
                {selected.email} · {selected.phone}
              </p>
              <p className="text-sm">Last login: {selected.lastLogin} · {selected.device}</p>
              <div className="flex flex-wrap gap-2">
                {selected.status === "invited" && (
                  <>
                    <Button type="button" size="sm" variant="outline" onClick={() => { store.resendInvite(actor, selected.id); toast.success("Invite resent"); }}>
                      Resend invite
                    </Button>
                    <Button type="button" size="sm" variant="outline" onClick={() => { store.cancelInvite(actor, selected.id); toast.success("Invite cancelled"); }}>
                      Cancel invite
                    </Button>
                  </>
                )}
                {selected.status === "active" && selected.role !== "owner" && (
                  <Button type="button" size="sm" variant="outline" onClick={() => { try { store.setUserStatus(actor, selected.id, "disabled"); toast.success("User disabled"); } catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); } }}>
                    Disable
                  </Button>
                )}
                {selected.status === "disabled" && (
                  <Button type="button" size="sm" onClick={() => { store.setUserStatus(actor, selected.id, "active"); toast.success("User re-enabled"); }}>
                    Re-enable
                  </Button>
                )}
                <Button type="button" size="sm" variant="outline" onClick={() => { store.resetPassword(actor, selected.id); toast.success("Reset link logged"); }}>
                  Reset password
                </Button>
                <Button type="button" size="sm" variant="outline" onClick={() => { store.forceSignOut(actor, selected.id); toast.success("Force sign-out logged"); }}>
                  Force sign-out
                </Button>
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">Select a user</p>
          )}

          {inviteRoles.length > 0 && (
            <div className="space-y-2 border-t border-border pt-3">
              <h3 className="text-sm font-semibold">Invite user</h3>
              <Input placeholder="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              <Input placeholder="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
              <Input placeholder="Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
              <select
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                value={form.role}
                onChange={(e) => setForm({ ...form, role: e.target.value as DepotRole })}
              >
                {inviteRoles.map((r) => (
                  <option key={r} value={r}>
                    {getRoleLabel(r)}
                  </option>
                ))}
              </select>
              {form.role !== "finance" && form.role !== "owner" && (
                <select
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  value={form.site ?? "EL"}
                  disabled={role === "site_admin"}
                  onChange={(e) => setForm({ ...form, site: e.target.value as SiteCode })}
                >
                  <option value="EL">East London</option>
                  <option value="PE">Port Elizabeth</option>
                </select>
              )}
              <Button
                type="button"
                onClick={() => {
                  try {
                    const site = form.role === "finance" || form.role === "owner" ? null : role === "site_admin" ? session.profile.siteCode : form.site;
                    store.inviteUser(actor, { ...form, site });
                    toast.success("Invite created");
                    setForm({ ...form, name: "", email: "", phone: "" });
                  } catch (error) {
                    toast.error(error instanceof Error ? error.message : "Invite failed");
                  }
                }}
              >
                Send invite
              </Button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
