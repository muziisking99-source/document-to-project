import { DEMO_USERS, type DepotRole, type SiteCode } from "@/lib/depot-demo-data";
import {
  canViewRecordSite,
  commentCannotBeDeleted,
  deepLinkFor,
  parseMentions,
  requireReasonNote,
  type CommentRecordType,
} from "@/lib/depot-comms/rules";
import { depotId } from "@/lib/depot-live/ids";
import { persistAuditLog, persistComment, persistInboxItem } from "@/lib/depot-live/persist";

export type RecordComment = {
  id: string;
  recordType: CommentRecordType;
  recordId: string;
  site: SiteCode | null;
  body: string;
  authorId: string;
  authorName: string;
  createdAt: string;
  editedAt: string | null;
  history: { at: string; body: string; who: string }[];
  mentionHandles: string[];
};

export type InboxItem = {
  id: string;
  userId: string;
  kind: "mention" | "approval" | "alert" | "announcement" | "handover";
  title: string;
  body: string;
  deepLink: string;
  site: SiteCode | null;
  createdAt: string;
  readAt: string | null;
};

export type HandoverNote = {
  id: string;
  site: SiteCode;
  body: string;
  fromName: string;
  fromId: string;
  createdAt: string;
  acknowledgedBy: string | null;
  acknowledgedAt: string | null;
};

export type InboxPrefs = {
  mentions: boolean;
  approvals: boolean;
  alerts: boolean;
  announcements: boolean;
};

type Actor = { id: string; name: string; role: DepotRole; siteCode: SiteCode | null };

function uid(prefix: string) {
  return depotId(prefix);
}

function nowIso() {
  return new Date().toISOString();
}

function handleFor(name: string) {
  return name.split(" ")[0]!.toLowerCase();
}

class DepotCommsStore {
  comments: RecordComment[] = [];
  inbox: InboxItem[] = [];
  handovers: HandoverNote[] = [];
  prefsByUser = new Map<string, InboxPrefs>();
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

  private audit(actor: Actor, action: string, record: string, site: SiteCode | null, oldValues: Record<string, unknown> | null, newValues: Record<string, unknown> | null) {
    void persistAuditLog({
      actorId: actor.id,
      action,
      recordType: "comms",
      recordId: record,
      siteCode: site,
      oldValues,
      newValues,
    });
  }

  prefsFor(userId: string): InboxPrefs {
    if (this.prefsByUser.has(userId)) return this.prefsByUser.get(userId)!;
    if (typeof window !== "undefined") {
      try {
        const raw = window.localStorage.getItem(`depot.inbox.prefs.${userId}`);
        if (raw) {
          const parsed = JSON.parse(raw) as InboxPrefs;
          this.prefsByUser.set(userId, parsed);
          return parsed;
        }
      } catch {
        /* ignore */
      }
    }
    return {
      mentions: true,
      approvals: true,
      alerts: true,
      announcements: true,
    };
  }

  setPrefs(actor: Actor, patch: Partial<InboxPrefs>) {
    const next = { ...this.prefsFor(actor.id), ...patch };
    this.prefsByUser.set(actor.id, next);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(`depot.inbox.prefs.${actor.id}`, JSON.stringify(next));
    }
    this.emit();
  }

  commentsFor(recordType: CommentRecordType, recordId: string) {
    return this.comments.filter((c) => c.recordType === recordType && c.recordId === recordId);
  }

  addComment(
    actor: Actor,
    input: { recordType: CommentRecordType; recordId: string; site: SiteCode | null; body: string },
  ) {
    if (!input.body.trim()) throw new Error("Comment cannot be empty.");
    if (!canViewRecordSite({ role: actor.role, actorSite: actor.siteCode, recordSite: input.site })) {
      throw new Error("You cannot comment on records outside your site.");
    }
    const mentionHandles = parseMentions(input.body);
    const comment: RecordComment = {
      id: uid("cmt"),
      recordType: input.recordType,
      recordId: input.recordId,
      site: input.site,
      body: input.body.trim(),
      authorId: actor.id,
      authorName: actor.name,
      createdAt: nowIso(),
      editedAt: null,
      history: [],
      mentionHandles,
    };
    this.comments.unshift(comment);
    this.audit(actor, "comment_add", comment.id, input.site, null, {
      recordType: input.recordType,
      recordId: input.recordId,
      body: comment.body,
    });
    void persistComment({
      id: comment.id,
      recordType: input.recordType,
      recordId: input.recordId,
      body: comment.body,
      authorId: actor.id,
      siteCode: input.site,
      parentId: null,
    });

    const link = deepLinkFor(input.recordType, input.recordId);
    void import("@/lib/depot-admin/store").then(({ adminStore }) => {
      const directory = adminStore.users.length ? adminStore.users : DEMO_USERS;
      for (const handle of mentionHandles) {
        const user = directory.find((u) => handleFor(u.name) === handle && u.status === "active");
        if (!user || user.id === actor.id) continue;
        if (!this.prefsFor(user.id).mentions) continue;
        if (!canViewRecordSite({ role: user.role, actorSite: user.site, recordSite: input.site })) continue;
        this.pushInbox({
          userId: user.id,
          kind: "mention",
          title: `${actor.name} mentioned you`,
          body: comment.body,
          deepLink: link,
          site: input.site,
        });
      }
      this.emit();
    });
    this.emit();
    return comment;
  }

  editComment(actor: Actor, commentId: string, body: string) {
    if (!body.trim()) throw new Error("Comment cannot be empty.");
    const comment = this.comments.find((c) => c.id === commentId);
    if (!comment) throw new Error("Comment not found");
    if (comment.authorId !== actor.id && actor.role !== "owner") {
      throw new Error("Only the author (or Owner) can edit a comment.");
    }
    const old = comment.body;
    comment.history.unshift({ at: nowIso(), body: old, who: actor.name });
    comment.body = body.trim();
    comment.editedAt = nowIso();
    comment.mentionHandles = parseMentions(comment.body);
    this.audit(actor, "comment_edit", comment.id, comment.site, { body: old }, { body: comment.body });
    void persistComment({
      id: comment.id,
      recordType: comment.recordType,
      recordId: comment.recordId,
      body: comment.body,
      authorId: comment.authorId,
      siteCode: comment.site,
      parentId: null,
    });
    this.emit();
    return comment;
  }

  /** Comments cannot be deleted (§23). */
  deleteComment(_commentId: string): never {
    if (!commentCannotBeDeleted()) throw new Error("unreachable");
    throw new Error("Comments cannot be deleted — edit with history instead.");
  }

  assertReasonNote(reason: string) {
    return requireReasonNote(reason);
  }

  pushInbox(input: Omit<InboxItem, "id" | "createdAt" | "readAt">) {
    const item: InboxItem = {
      id: uid("inbox"),
      createdAt: nowIso(),
      readAt: null,
      ...input,
    };
    this.inbox.unshift(item);
    void persistInboxItem({
      id: item.id,
      userId: item.userId,
      kind: item.kind,
      title: item.title,
      body: item.body,
      deepLink: item.deepLink,
      siteCode: item.site,
    });
    this.emit();
    return item;
  }

  inboxFor(userId: string) {
    return this.inbox.filter((i) => i.userId === userId);
  }

  unreadCount(userId: string) {
    return this.inboxFor(userId).filter((i) => !i.readAt).length;
  }

  markRead(actor: Actor, itemId: string) {
    const item = this.inbox.find((i) => i.id === itemId && i.userId === actor.id);
    if (!item) throw new Error("Notification not found");
    item.readAt = nowIso();
    this.emit();
  }

  markAllRead(actor: Actor) {
    for (const item of this.inbox) {
      if (item.userId === actor.id && !item.readAt) item.readAt = nowIso();
    }
    this.emit();
  }

  postHandover(actor: Actor, site: SiteCode, body: string) {
    if (!body.trim()) throw new Error("Handover note required.");
    if (actor.role !== "owner" && actor.siteCode && actor.siteCode !== site) {
      throw new Error("You can only post handover notes for your site.");
    }
    // Close previous unacked note for site by stacking; dashboard shows latest unacked
    const note: HandoverNote = {
      id: uid("hand"),
      site,
      body: body.trim(),
      fromName: actor.name,
      fromId: actor.id,
      createdAt: nowIso(),
      acknowledgedBy: null,
      acknowledgedAt: null,
    };
    this.handovers.unshift(note);
    this.audit(actor, "handover_post", note.id, site, null, { body: note.body });
    // Notify site staff
    for (const user of DEMO_USERS.filter((u) => u.status === "active" && (u.site === site || u.role === "owner"))) {
      if (user.id === actor.id) continue;
      this.pushInbox({
        userId: user.id,
        kind: "handover",
        title: `Shift handover · ${site}`,
        body: note.body,
        deepLink: "/dashboard",
        site,
      });
    }
    this.emit();
    return note;
  }

  pendingHandover(site: SiteCode | "ALL") {
    if (site === "ALL") {
      return this.handovers.filter((h) => !h.acknowledgedAt);
    }
    return this.handovers.filter((h) => h.site === site && !h.acknowledgedAt);
  }

  acknowledgeHandover(actor: Actor, noteId: string) {
    const note = this.handovers.find((h) => h.id === noteId);
    if (!note) throw new Error("Handover not found");
    if (actor.role !== "owner" && actor.siteCode && actor.siteCode !== note.site) {
      throw new Error("Wrong site for this handover.");
    }
    note.acknowledgedBy = actor.id;
    note.acknowledgedAt = nowIso();
    this.audit(actor, "handover_ack", note.id, note.site, null, { by: actor.name });
    this.emit();
  }

  announceToInbox(params: {
    title: string;
    body: string;
    site: SiteCode | "ALL";
    postedBy: string;
  }) {
    for (const user of DEMO_USERS.filter((u) => u.status === "active")) {
      if (params.site !== "ALL" && user.site && user.site !== params.site && user.role !== "owner" && user.role !== "finance") {
        continue;
      }
      if (!this.prefsFor(user.id).announcements) continue;
      this.pushInbox({
        userId: user.id,
        kind: "announcement",
        title: params.title,
        body: `${params.body} — ${params.postedBy}`,
        deepLink: "/dashboard",
        site: params.site === "ALL" ? null : params.site,
      });
    }
  }
}

export const commsStore = new DepotCommsStore();

export function commsActorFromSession(session: {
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
