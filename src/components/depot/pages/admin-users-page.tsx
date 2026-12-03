import { useEffect, useMemo, useState } from "react";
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

type Mode = "directory" | "invite" | "pending";
type InviteStep = "details" | "access" | "review";
type StatusFilter = "all" | "active" | "invited" | "disabled";

const MODES: { id: Mode; label: string }[] = [
  { id: "directory", label: "1. Directory" },
  { id: "invite", label: "2. Invite user" },
  { id: "pending", label: "3. Pending invites" },
];

const INVITE_STEPS: { id: InviteStep; label: string }[] = [
  { id: "details", label: "Details" },
  { id: "access", label: "Role & site" },
  { id: "review", label: "Review & send" },
];

const FILTERS: [StatusFilter, string][] = [
  ["all", "All"],
  ["active", "Active"],
  ["invited", "Invited"],
  ["disabled", "Disabled"],
];

const selectClass = "flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm";

function statusTone(status: string) {
  return status === "active" ? "success" : status === "invited" ? "pending" : "muted";
}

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

  const [mode, setMode] = useState<Mode>("directory");
  const [filter, setFilter] = useState<StatusFilter>("all");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState(users[0]?.id ?? "");
  const selected = store.users.find((u) => u.id === selectedId) ?? null;

  const [inviteStep, setInviteStep] = useState<InviteStep>("details");
  const [form, setForm] = useState({
    name: "",
    email: "",
    phone: "",
    role: (inviteRoles[0] ?? "clerk_picker") as DepotRole,
    site: (session.profile.siteCode ?? "EL") as SiteCode | null,
  });

  const pendingInvites = useMemo(() => users.filter((u) => u.status === "invited"), [users]);
  const counts = useMemo(
    () => ({
      active: users.filter((u) => u.status === "active").length,
      disabled: users.filter((u) => u.status === "disabled").length,
    }),
    [users],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return users.filter((u) => {
      if (filter !== "all" && u.status !== filter) return false;
      if (!q) return true;
      return (
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.phone.toLowerCase().includes(q) ||
        getRoleLabel(u.role).toLowerCase().includes(q)
      );
    });
  }, [users, filter, query]);

  useEffect(() => {
    if (!selectedId && filtered[0]) setSelectedId(filtered[0].id);
  }, [filtered, selectedId]);

  const roleNeedsSite = form.role !== "finance" && form.role !== "owner";
  const effectiveSite: SiteCode | null = !roleNeedsSite
    ? null
    : role === "site_admin"
      ? session.profile.siteCode
      : form.site;

  function detailsValid() {
    return Boolean(form.name.trim() && (form.email.trim() || form.phone.trim()));
  }

  function startInvite() {
    setInviteStep("details");
    setMode("invite");
  }

  function sendInvite() {
    try {
      const user = store.inviteUser(actor, { ...form, site: effectiveSite });
      toast.success("Invite created");
      setForm({ ...form, name: "", email: "", phone: "" });
      setInviteStep("details");
      setSelectedId(user.id);
      setMode("pending");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Invite failed");
    }
  }

  function run(action: () => void, message: string) {
    try {
      action();
      toast.success(message);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed");
    }
  }

  function renderActions(user: NonNullable<typeof selected>) {
    return (
      <div className="flex flex-wrap gap-2">
        {user.status === "invited" && (
          <>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => run(() => store.resendInvite(actor, user.id), "Invite resent")}
            >
              Resend invite
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => run(() => store.cancelInvite(actor, user.id), "Invite cancelled")}
            >
              Cancel invite
            </Button>
          </>
        )}
        {user.status === "active" && user.role !== "owner" && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => run(() => store.setUserStatus(actor, user.id, "disabled"), "User disabled")}
          >
            Disable
          </Button>
        )}
        {user.status === "disabled" && (
          <Button
            type="button"
            size="sm"
            onClick={() => run(() => store.setUserStatus(actor, user.id, "active"), "User re-enabled")}
          >
            Re-enable
          </Button>
        )}
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => run(() => store.resetPassword(actor, user.id), "Reset link logged")}
        >
          Reset password
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => run(() => store.forceSignOut(actor, user.id), "Force sign-out logged")}
        >
          Force sign-out
        </Button>
      </div>
    );
  }

  return (
    <div className="depot-stagger space-y-4">
      <section className="glass-panel rounded-xl p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold tracking-tight">Admin · Users & roles</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Users are never deleted · disable and re-enable only. The Owner account cannot be disabled.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-sm">
            <StatusPill tone="success" label={`${counts.active} active`} />
            <StatusPill
              tone={pendingInvites.length ? "pending" : "muted"}
              label={`${pendingInvites.length} invited`}
            />
            <StatusPill tone="muted" label={`${counts.disabled} disabled`} />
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
                onClick={() => (m.id === "invite" ? startInvite() : setMode(m.id))}
              >
                {m.label}
                {m.id === "pending" && pendingInvites.length > 0 ? ` (${pendingInvites.length})` : ""}
              </button>
            </li>
          ))}
        </ol>
      </section>

      {mode === "directory" && (
        <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
          <section className="glass-table rounded-xl p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">Staff directory</h2>
              {inviteRoles.length > 0 && (
                <Button type="button" size="sm" onClick={startInvite}>
                  Invite user
                </Button>
              )}
            </div>
            <Input
              className="mt-3 h-9"
              placeholder="Search name, email, phone, role…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <div className="mt-3 flex flex-wrap gap-2">
              {FILTERS.map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  className={`rounded-full border px-3 py-1 text-xs ${
                    filter === id ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground"
                  }`}
                  onClick={() => setFilter(id)}
                >
                  {label}
                </button>
              ))}
            </div>
            <ul className="mt-3 max-h-[480px] space-y-2 overflow-auto">
              {filtered.map((u) => (
                <li key={u.id}>
                  <button
                    type="button"
                    className={`w-full rounded-lg border px-3 py-3 text-left text-sm ${
                      selectedId === u.id ? "border-primary bg-primary/10" : "border-border hover:border-primary/40"
                    }`}
                    onClick={() => setSelectedId(u.id)}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium">{u.name}</span>
                      <StatusPill tone={statusTone(u.status)} label={u.status} />
                    </div>
                    <p className="mt-1 text-muted-foreground">
                      {getRoleLabel(u.role)} · {getSiteLabel(u.site)}
                    </p>
                  </button>
                </li>
              ))}
              {filtered.length === 0 && (
                <p className="px-1 py-4 text-sm text-muted-foreground">No users match this filter.</p>
              )}
            </ul>
          </section>

          <section className="glass-panel depot-panel-in rounded-xl p-4">
            {!selected ? (
              <p className="text-sm text-muted-foreground">Select a user to manage access.</p>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold">{selected.name}</h2>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {getRoleLabel(selected.role)} · {getSiteLabel(selected.site)}
                    </p>
                  </div>
                  <StatusPill tone={statusTone(selected.status)} label={selected.status} />
                </div>
                <dl className="space-y-2 text-sm">
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">Email</dt>
                    <dd>{selected.email || "—"}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">Phone</dt>
                    <dd>{selected.phone || "—"}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">Last login</dt>
                    <dd>{selected.lastLogin}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">Device</dt>
                    <dd>{selected.device}</dd>
                  </div>
                </dl>
                {renderActions(selected)}
              </div>
            )}
          </section>
        </div>
      )}

      {mode === "invite" && (
        <>
          {inviteRoles.length === 0 ? (
            <section className="glass-panel rounded-xl p-4 text-sm text-muted-foreground">
              Your role cannot invite users.
            </section>
          ) : (
            <>
              <ol className="flex flex-wrap gap-2 px-1">
                {INVITE_STEPS.map((s, idx) => {
                  const currentIdx = INVITE_STEPS.findIndex((x) => x.id === inviteStep);
                  const active = s.id === inviteStep;
                  const passed = idx < currentIdx;
                  return (
                    <li key={s.id}>
                      <span
                        className={`inline-flex rounded-full border px-3 py-1 text-xs font-medium ${
                          active
                            ? "border-primary bg-primary/10 text-primary"
                            : passed
                              ? "border-border bg-muted/60 text-foreground"
                              : "border-border/60 text-muted-foreground"
                        }`}
                      >
                        {idx + 1}. {s.label}
                      </span>
                    </li>
                  );
                })}
              </ol>

              {inviteStep === "details" && (
                <section className="glass-panel rounded-xl p-4">
                  <h2 className="text-sm font-semibold">Who are you inviting?</h2>
                  <p className="mt-2 text-sm text-muted-foreground">
                    Name is required, plus an email or a phone number so they can sign in.
                  </p>
                  <div className="mt-4 grid gap-3 md:grid-cols-2">
                    <label className="space-y-1 text-sm md:col-span-2">
                      <span className="depot-field-label">Name</span>
                      <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
                    </label>
                    <label className="space-y-1 text-sm">
                      <span className="depot-field-label">Email</span>
                      <Input value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
                    </label>
                    <label className="space-y-1 text-sm">
                      <span className="depot-field-label">Phone</span>
                      <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
                    </label>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Button type="button" variant="outline" onClick={() => setMode("directory")}>
                      Cancel
                    </Button>
                    <Button type="button" disabled={!detailsValid()} onClick={() => setInviteStep("access")}>
                      Continue to role &amp; site
                    </Button>
                  </div>
                </section>
              )}

              {inviteStep === "access" && (
                <section className="glass-panel depot-panel-in rounded-xl p-4">
                  <h2 className="text-sm font-semibold">Role &amp; site</h2>
                  <p className="mt-2 text-sm text-muted-foreground">
                    Finance and Owner roles are not tied to a single warehouse.
                  </p>
                  <div className="mt-4 grid gap-3 md:grid-cols-2">
                    <label className="space-y-1 text-sm">
                      <span className="depot-field-label">Role</span>
                      <select
                        className={selectClass}
                        value={form.role}
                        onChange={(e) => setForm({ ...form, role: e.target.value as DepotRole })}
                      >
                        {inviteRoles.map((r) => (
                          <option key={r} value={r}>
                            {getRoleLabel(r)}
                          </option>
                        ))}
                      </select>
                    </label>
                    {roleNeedsSite ? (
                      <label className="space-y-1 text-sm">
                        <span className="depot-field-label">Site</span>
                        <select
                          className={selectClass}
                          value={effectiveSite ?? "EL"}
                          disabled={role === "site_admin"}
                          onChange={(e) => setForm({ ...form, site: e.target.value as SiteCode })}
                        >
                          <option value="EL">East London</option>
                          <option value="PE">Port Elizabeth</option>
                        </select>
                      </label>
                    ) : (
                      <div className="space-y-1 text-sm">
                        <span className="depot-field-label">Site</span>
                        <p className="flex h-10 items-center text-muted-foreground">All sites</p>
                      </div>
                    )}
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Button type="button" variant="outline" onClick={() => setInviteStep("details")}>
                      Back
                    </Button>
                    <Button type="button" onClick={() => setInviteStep("review")}>
                      Review
                    </Button>
                  </div>
                </section>
              )}

              {inviteStep === "review" && (
                <section className="glass-panel depot-panel-in rounded-xl p-4">
                  <h2 className="text-lg font-semibold">Review &amp; send</h2>
                  <dl className="mt-4 space-y-2 text-sm">
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">Name</dt>
                      <dd>{form.name.trim()}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">Email</dt>
                      <dd>{form.email.trim() || "—"}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">Phone</dt>
                      <dd>{form.phone.trim() || "—"}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">Role</dt>
                      <dd>{getRoleLabel(form.role)}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">Site</dt>
                      <dd>{getSiteLabel(effectiveSite)}</dd>
                    </div>
                  </dl>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Button type="button" variant="outline" onClick={() => setInviteStep("access")}>
                      Back
                    </Button>
                    <Button type="button" onClick={sendInvite}>
                      Send invite
                    </Button>
                  </div>
                </section>
              )}
            </>
          )}
        </>
      )}

      {mode === "pending" && (
        <div className="grid gap-4 lg:grid-cols-[1fr_1.2fr]">
          <section className="glass-table rounded-xl p-4">
            <h2 className="text-sm font-semibold">Pending invites</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Invited staff who have not signed in yet. Resend or cancel from the detail panel.
            </p>
            <ul className="mt-3 max-h-[480px] space-y-2 overflow-auto">
              {pendingInvites.map((u) => (
                <li key={u.id}>
                  <button
                    type="button"
                    className={`w-full rounded-lg border px-3 py-3 text-left text-sm ${
                      selectedId === u.id ? "border-primary bg-primary/10" : "border-border hover:border-primary/40"
                    }`}
                    onClick={() => setSelectedId(u.id)}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium">{u.name}</span>
                      <StatusPill tone="pending" label="invited" />
                    </div>
                    <p className="mt-1 text-muted-foreground">
                      {getRoleLabel(u.role)} · {getSiteLabel(u.site)}
                    </p>
                  </button>
                </li>
              ))}
              {pendingInvites.length === 0 && (
                <p className="px-1 py-4 text-sm text-muted-foreground">
                  No pending invites. Use step 2 to invite someone.
                </p>
              )}
            </ul>
          </section>

          <section className="glass-panel depot-panel-in rounded-xl p-4">
            {!selected || selected.status !== "invited" ? (
              <p className="text-sm text-muted-foreground">Select a pending invite.</p>
            ) : (
              <div className="space-y-4">
                <div>
                  <h2 className="text-lg font-semibold">{selected.name}</h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {selected.email || "—"} · {selected.phone || "—"}
                  </p>
                </div>
                <dl className="space-y-2 text-sm">
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">Role</dt>
                    <dd>{getRoleLabel(selected.role)}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">Site</dt>
                    <dd>{getSiteLabel(selected.site)}</dd>
                  </div>
                </dl>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => run(() => store.resendInvite(actor, selected.id), "Invite resent")}
                  >
                    Resend invite
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => run(() => store.cancelInvite(actor, selected.id), "Invite cancelled")}
                  >
                    Cancel invite
                  </Button>
                </div>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
