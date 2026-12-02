import { describe, expect, it } from "vitest";

import {
  canViewRecordSite,
  commentCannotBeDeleted,
  parseMentions,
  requireReasonNote,
} from "@/lib/depot-comms/rules";
import { commsActorFromSession, commsStore } from "@/lib/depot-comms/store";
import { getDepotLiveMode, isDepotLive, setDepotLiveMode } from "@/lib/depot-live/mode";

const owner = commsActorFromSession({
  profile: { id: "user-001", full_name: "Muzaffar Mahomed", siteCode: null },
  role: "owner",
});
const elClerk = commsActorFromSession({
  profile: { id: "user-005", full_name: "Andile Nkosi", siteCode: "EL" },
  role: "clerk_picker",
});
const peClerk = commsActorFromSession({
  profile: { id: "user-006", full_name: "Sizwe Jali", siteCode: "PE" },
  role: "clerk_picker",
});
const finance = commsActorFromSession({
  profile: { id: "user-007", full_name: "Priya Naidoo", siteCode: null },
  role: "finance",
});

describe("depot live mode", () => {
  it("tracks demo vs live mode for hydrate/persist", () => {
    setDepotLiveMode("demo");
    expect(isDepotLive()).toBe(false);
    expect(getDepotLiveMode()).toBe("demo");
    setDepotLiveMode("live");
    expect(isDepotLive()).toBe(true);
    setDepotLiveMode("demo");
  });
});

describe("depot comms rules", () => {
  it("scopes comment visibility by site; Finance sees both", () => {
    expect(canViewRecordSite({ role: "clerk_picker", actorSite: "EL", recordSite: "PE" })).toBe(false);
    expect(canViewRecordSite({ role: "clerk_picker", actorSite: "EL", recordSite: "EL" })).toBe(true);
    expect(canViewRecordSite({ role: "finance", actorSite: null, recordSite: "PE" })).toBe(true);
  });

  it("parses @mentions and requires reason notes", () => {
    expect(parseMentions("Hey @Andile and @Priya check this")).toEqual(["andile", "priya"]);
    expect(() => requireReasonNote("")).toThrow(/reason/i);
    expect(requireReasonNote(" Van full ")).toBe("Van full");
  });

  it("keeps comments undeletable and editable with history", () => {
    expect(commentCannotBeDeleted()).toBe(true);
    const comment = commsStore.addComment(elClerk, {
      recordType: "order",
      recordId: "ord-1",
      site: "EL",
      body: "Hello @Priya stock note",
    });
    expect(commsStore.inboxFor("user-007").some((i) => i.kind === "mention")).toBe(true);
    expect(() => peClerk && canViewRecordSite({ role: peClerk.role, actorSite: "PE", recordSite: "EL" })).toBeTruthy();
    expect(() =>
      commsStore.addComment(peClerk, {
        recordType: "order",
        recordId: "ord-1",
        site: "EL",
        body: "cross site",
      }),
    ).toThrow(/outside your site/);

    commsStore.editComment(elClerk, comment.id, "Updated @Priya");
    expect(comment.history[0]?.body).toBe("Hello @Priya stock note");
    expect(() => commsStore.deleteComment(comment.id)).toThrow(/cannot be deleted/i);
  });

  it("posts handover until acknowledged and respects announcement prefs", () => {
    const note = commsStore.postHandover(elClerk, "EL", "Freezer door sticky");
    expect(commsStore.pendingHandover("EL").some((h) => h.id === note.id)).toBe(true);
    commsStore.acknowledgeHandover(owner, note.id);
    expect(note.acknowledgedAt).toBeTruthy();

    commsStore.setPrefs(finance, { announcements: false });
    const before = commsStore.inboxFor(finance.id).length;
    commsStore.announceToInbox({
      title: "Month end",
      body: "Lock starts Friday",
      site: "ALL",
      postedBy: owner.name,
    });
    expect(commsStore.inboxFor(finance.id).length).toBe(before);
  });
});
