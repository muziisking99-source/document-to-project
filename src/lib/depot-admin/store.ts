import {
  DEMO_USERS,
  SITE_NAMES,
  type DemoUser,
  type DepotRole,
  type SiteCode,
} from "@/lib/depot-demo-data";
import {
  assertCanDisableUser,
  assertInviteAllowed,
  auditIsImmutable,
  canEditBranding,
  canManageNotificationsDefaults,
  canPostAnnouncement,
  exportAuditCsv,
} from "@/lib/depot-admin/rules";
import { depotId } from "@/lib/depot-live/ids";

export type AdminSiteSettings = {
  code: SiteCode;
  name: string;
  address: string;
  contact: string;
  active: boolean;
  defaultFeedingDays: number;
  pickingCutoffTime: string;
  staleClaimTimeoutMinutes: number;
  letterheadAddress: string;
};

export type NotificationTemplate = {
  id: string;
  alertType: string;
  channel: "whatsapp" | "email" | "in_app";
  subject: string;
  body: string;
  deepLinkPath: string;
};

export type AlertDefaults = {
  nearExpiryDays: number;
  lowStockNotifyRoles: DepotRole[];
  approvalNotifyRoles: DepotRole[];
};

export type Announcement = {
  id: string;
  title: string;
  body: string;
  site: SiteCode | "ALL";
  postedBy: string;
  postedAt: string;
  readBy: string[];
};

export type BrandingSettings = {
  companyName: string;
  vatNumber: string;
  logoPath: string | null;
  headOfficeAddress: string;
  numbering: {
    po: string;
    grn: string;
    invoice: string;
    payment: string;
    deliveryNote: string;
  };
};

export type ImportResult = {
  id: string;
  kind: "users" | "schools" | "products" | "learner_counts" | "fnb_statement";
  at: string;
  who: string;
  added: number;
  errors: number;
  errorRows: string[];
};

export type BackupStatus = {
  lastSuccessAt: string | null;
  lastFailureAt: string | null;
  lastFailureReason: string | null;
};

export type AdminAuditEntry = {
  id: string;
  occurredAt: string;
  who: string;
  action: string;
  record: string;
  site: SiteCode | "ALL" | null;
  oldValues: Record<string, unknown> | null;
  newValues: Record<string, unknown> | null;
};

type Actor = { id: string; name: string; role: DepotRole; siteCode: SiteCode | null };

const OWNER_ID = "user-001";

function uid(prefix: string) {
  return depotId(prefix);
}

function nowIso() {
  return new Date().toISOString();
}

class DepotAdminStore {
  users: DemoUser[] = DEMO_USERS.map((u) => ({ ...u }));
  sites: AdminSiteSettings[] = [
    {
      code: "EL",
      name: SITE_NAMES.EL,
      address: "12 Warehouse Rd, East London",
      contact: "043 555 0100",
      active: true,
      defaultFeedingDays: 5,
      pickingCutoffTime: "14:00",
      staleClaimTimeoutMinutes: 15,
      letterheadAddress: "Depot EL · 12 Warehouse Rd, East London",
    },
    {
      code: "PE",
      name: SITE_NAMES.PE,
      address: "8 Harbour Way, Gqeberha",
      contact: "041 555 0200",
      active: true,
      defaultFeedingDays: 5,
      pickingCutoffTime: "14:00",
      staleClaimTimeoutMinutes: 15,
      letterheadAddress: "Depot PE · 8 Harbour Way, Gqeberha",
    },
  ];
  templates: NotificationTemplate[] = [
    {
      id: "tpl-1",
      alertType: "approval_waiting",
      channel: "in_app",
      subject: "Approval waiting",
      body: "{{record}} needs your approval. Open: {{link}}",
      deepLinkPath: "/accounting/payments",
    },
    {
      id: "tpl-2",
      alertType: "low_stock",
      channel: "whatsapp",
      subject: "Low stock",
      body: "{{product}} is below reorder at {{site}}. {{link}}",
      deepLinkPath: "/stock",
    },
    {
      id: "tpl-3",
      alertType: "bank_detail_approval",
      channel: "email",
      subject: "Supplier bank change",
      body: "Approve bank details for {{supplier}}: {{link}}",
      deepLinkPath: "/accounting/suppliers",
    },
    {
      id: "tpl-4",
      alertType: "near_expiry",
      channel: "in_app",
      subject: "Near expiry",
      body: "Batch {{batch}} expires within {{days}} days. {{link}}",
      deepLinkPath: "/stock",
    },
  ];
  alertDefaults: AlertDefaults = {
    nearExpiryDays: 30,
    lowStockNotifyRoles: ["site_admin", "supervisor"],
    approvalNotifyRoles: ["owner", "finance"],
  };
  announcements: Announcement[] = [];
  branding: BrandingSettings = {
    companyName: "Depot School Food Warehousing",
    vatNumber: "4123456789",
    logoPath: null,
    headOfficeAddress: "Head Office · East London",
    numbering: {
      po: "PO-{SITE}-{####}",
      grn: "GRN-{SITE}-{####}",
      invoice: "INV-{SITE}-{####}",
      payment: "PAY-{####}",
      deliveryNote: "DN-{SITE}-{####}",
    },
  };
  importResults: ImportResult[] = [];
  backup: BackupStatus = {
    lastSuccessAt: "2026-03-01T02:00:00.000Z",
    lastFailureAt: null,
    lastFailureReason: null,
  };
  audit: AdminAuditEntry[] = [];
  /** Explicitly no update/delete — used by tests. */
  readonly auditMutable = !auditIsImmutable();
  private listeners = new Set<() => void>();
  private version = 0;

  getVersion = () => this.version;

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  private emit() {
    this.version += 1;
    this.listeners.forEach((fn) => fn());
  }

  private log(
    actor: Actor,
    action: string,
    record: string,
    site: SiteCode | "ALL" | null,
    oldValues: Record<string, unknown> | null,
    newValues: Record<string, unknown> | null,
  ) {
    this.audit.unshift({
      id: uid("adm"),
      occurredAt: nowIso(),
      who: actor.name,
      action,
      record,
      site,
      oldValues,
      newValues,
    });
    void import("@/lib/depot-live/persist").then(({ persistAuditLog }) =>
      persistAuditLog({
        actorId: actor.id,
        action,
        recordType: "admin",
        recordId: record,
        siteCode: site === "ALL" ? null : site,
        oldValues,
        newValues,
      }),
    );
  }

  hydrateSites(sites: AdminSiteSettings[]) {
    this.sites = sites;
    this.emit();
  }

  hydrateUsers(users: DemoUser[]) {
    this.users = users;
    this.emit();
  }

  hydrateBranding(patch: Partial<BrandingSettings>) {
    this.branding = {
      ...this.branding,
      ...patch,
      numbering: { ...this.branding.numbering, ...(patch.numbering ?? {}) },
    };
    this.emit();
  }

  private ensureAdmin(actor: Actor) {
    if (actor.role !== "owner" && actor.role !== "site_admin") {
      throw new Error("Finance and floor staff cannot open Admin.");
    }
  }

  inviteUser(
    actor: Actor,
    input: { name: string; email: string; phone: string; role: DepotRole; site: SiteCode | null },
  ) {
    this.ensureAdmin(actor);
    assertInviteAllowed({
      actorRole: actor.role,
      actorSite: actor.siteCode,
      inviteRole: input.role,
      inviteSite: input.site,
    });
    if (!input.name.trim()) throw new Error("Name is required.");
    if (!input.email.trim() && !input.phone.trim()) throw new Error("Email or phone is required.");
    if (this.users.some((u) => u.email === input.email)) throw new Error("Email already in use.");
    if (input.phone && this.users.some((u) => u.phone === input.phone)) throw new Error("Phone already in use.");
    const user: DemoUser = {
      id: uid("user"),
      name: input.name.trim(),
      role: input.role,
      site: input.site,
      email: input.email.trim(),
      phone: input.phone.trim(),
      status: "invited",
      lastLogin: "Not yet",
      device: "—",
      twoFactorReserved: false,
    };
    this.users.unshift(user);
    this.log(actor, "user_invite", user.name, input.site ?? "ALL", null, { role: user.role, site: user.site });
    void import("@/lib/depot-live/persist").then(({ persistStaffInvite }) =>
      persistStaffInvite({
        id: user.id,
        email: user.email || null,
        phone: user.phone || null,
        fullName: user.name,
        role: user.role,
        site: user.site,
        status: "pending",
        invitedBy: actor.id,
      }),
    );
    this.emit();
    return user;
  }

  setUserStatus(actor: Actor, userId: string, status: "active" | "disabled" | "invited") {
    this.ensureAdmin(actor);
    const user = this.users.find((u) => u.id === userId);
    if (!user) throw new Error("User not found");
    if (status === "disabled") {
      assertCanDisableUser({
        actorRole: actor.role,
        targetRole: user.role,
        targetId: user.id,
        ownerId: OWNER_ID,
      });
      if (actor.role === "site_admin" && user.site !== actor.siteCode) {
        throw new Error("Site Admins can only manage their own site.");
      }
    }
    const old = user.status;
    user.status = status;
    this.log(actor, status === "disabled" ? "user_disable" : "user_status", user.name, user.site, { status: old }, { status });
    this.emit();
  }

  resendInvite(actor: Actor, userId: string) {
    this.ensureAdmin(actor);
    const user = this.users.find((u) => u.id === userId);
    if (!user || user.status !== "invited") throw new Error("No pending invite.");
    this.log(actor, "user_invite_resend", user.name, user.site, null, { email: user.email });
    this.emit();
  }

  cancelInvite(actor: Actor, userId: string) {
    this.ensureAdmin(actor);
    const user = this.users.find((u) => u.id === userId);
    if (!user || user.status !== "invited") throw new Error("No pending invite.");
    user.status = "disabled";
    this.log(actor, "user_invite_cancel", user.name, user.site, { status: "invited" }, { status: "disabled" });
    this.emit();
  }

  forceSignOut(actor: Actor, userId: string) {
    this.ensureAdmin(actor);
    const user = this.users.find((u) => u.id === userId);
    if (!user) throw new Error("User not found");
    this.log(actor, "user_force_signout", user.name, user.site, null, { at: nowIso() });
    this.emit();
  }

  resetPassword(actor: Actor, userId: string) {
    this.ensureAdmin(actor);
    const user = this.users.find((u) => u.id === userId);
    if (!user) throw new Error("User not found");
    this.log(actor, "user_password_reset", user.name, user.site, null, { sent: true });
    this.emit();
  }

  updateSite(actor: Actor, code: SiteCode, patch: Partial<AdminSiteSettings>) {
    this.ensureAdmin(actor);
    if (actor.role === "site_admin" && actor.siteCode !== code) {
      throw new Error("Site Admins can only edit their own warehouse.");
    }
    const site = this.sites.find((s) => s.code === code);
    if (!site) throw new Error("Site not found");
    if (patch.active === false && actor.role !== "owner") {
      throw new Error("Only the Owner can deactivate a site.");
    }
    const old = { ...site };
    Object.assign(site, patch, { code: site.code, name: site.name });
    this.log(actor, "site_update", site.code, code, old as unknown as Record<string, unknown>, { ...site });
    this.emit();
  }

  updateTemplate(actor: Actor, templateId: string, patch: Partial<NotificationTemplate>) {
    if (!canManageNotificationsDefaults(actor.role)) throw new Error("Only the Owner edits notification defaults.");
    const tpl = this.templates.find((t) => t.id === templateId);
    if (!tpl) throw new Error("Template not found");
    const old = { ...tpl };
    Object.assign(tpl, patch, { id: tpl.id, alertType: tpl.alertType });
    this.log(actor, "notification_template", tpl.alertType, "ALL", old, { ...tpl });
    this.emit();
  }

  updateAlertDefaults(actor: Actor, patch: Partial<AlertDefaults>) {
    if (!canManageNotificationsDefaults(actor.role)) throw new Error("Only the Owner edits alert defaults.");
    const old = { ...this.alertDefaults };
    this.alertDefaults = { ...this.alertDefaults, ...patch };
    this.log(actor, "alert_defaults", "defaults", "ALL", old, { ...this.alertDefaults });
    this.emit();
  }

  postAnnouncement(actor: Actor, input: { title: string; body: string; site: SiteCode | "ALL" }) {
    this.ensureAdmin(actor);
    if (!canPostAnnouncement(actor.role, input.site)) {
      throw new Error("Site Admins can only post for their own site.");
    }
    if (actor.role === "site_admin" && input.site !== actor.siteCode) {
      throw new Error("Site Admins can only post for their own site.");
    }
    const row: Announcement = {
      id: uid("ann"),
      title: input.title,
      body: input.body,
      site: input.site,
      postedBy: actor.name,
      postedAt: nowIso(),
      readBy: [],
    };
    this.announcements.unshift(row);
    this.log(actor, "announcement_post", row.title, input.site, null, { site: input.site });
    void import("@/lib/depot-comms/store").then(({ commsStore }) => {
      commsStore.announceToInbox({
        title: row.title,
        body: row.body,
        site: input.site,
        postedBy: actor.name,
      });
    });
    this.emit();
    return row;
  }

  updateBranding(actor: Actor, patch: Partial<BrandingSettings>) {
    if (!canEditBranding(actor.role)) throw new Error("Only the Owner can change branding.");
    const old = { ...this.branding, numbering: { ...this.branding.numbering } };
    this.branding = {
      ...this.branding,
      ...patch,
      numbering: { ...this.branding.numbering, ...(patch.numbering ?? {}) },
    };
    this.log(actor, "branding_update", this.branding.companyName, "ALL", old as unknown as Record<string, unknown>, {
      ...this.branding,
    });
    this.emit();
  }

  recordImport(actor: Actor, result: Omit<ImportResult, "id" | "at" | "who">) {
    const row: ImportResult = {
      id: uid("imp"),
      at: nowIso(),
      who: actor.name,
      ...result,
    };
    this.importResults.unshift(row);
    this.log(actor, "csv_import", result.kind, "ALL", null, { added: result.added, errors: result.errors });
    this.emit();
    return row;
  }

  markBackupSuccess() {
    this.backup.lastSuccessAt = nowIso();
    this.backup.lastFailureAt = null;
    this.backup.lastFailureReason = null;
    this.emit();
  }

  /** Intentionally throws — audit cannot be mutated (§25.9). */
  deleteAuditEntry(_id: string): never {
    throw new Error("Audit log is immutable and cannot be edited or deleted.");
  }

  updateAuditEntry(_id: string, _patch: Partial<AdminAuditEntry>): never {
    throw new Error("Audit log is immutable and cannot be edited or deleted.");
  }

  exportCsv(siteFilter: SiteCode | "ALL" | null = "ALL") {
    const rows = this.audit
      .filter((a) => siteFilter === "ALL" || siteFilter === null || a.site === siteFilter || a.site === "ALL")
      .map((a) => ({
        when: a.occurredAt,
        who: a.who,
        action: a.action,
        record: a.record,
        site: a.site === "ALL" || !a.site ? "All sites" : SITE_NAMES[a.site],
      }));
    return exportAuditCsv(rows);
  }

  pendingInvites() {
    return this.users.filter((u) => u.status === "invited");
  }
}

export const adminStore = new DepotAdminStore();

export function adminActorFromSession(session: {
  profile: { id: string; full_name: string; siteCode: SiteCode | null };
  role: DepotRole;
}): Actor {
  return {
    id: session.profile.id,
    name: session.profile.full_name,
    role: session.role,
    siteCode: session.profile.siteCode,
  };
}
