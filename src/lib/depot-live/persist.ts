import { supabase } from "@/integrations/supabase/client";
import { isDepotLive } from "@/lib/depot-live/mode";
import type { SiteCode } from "@/lib/depot-demo-data";

const db = () => supabase as any;

export async function persistAuditLog(entry: {
  actorId: string;
  action: string;
  recordType: string;
  recordId: string;
  siteCode: SiteCode | null;
  oldValues: Record<string, unknown> | null;
  newValues: Record<string, unknown> | null;
}) {
  if (!isDepotLive()) return;
  try {
    let siteId: string | null = null;
    if (entry.siteCode) {
      const { data } = await db().from("sites").select("id").eq("code", entry.siteCode).maybeSingle();
      siteId = data?.id ?? null;
    }
    await db().from("audit_log").insert({
      actor_id: entry.actorId,
      action: entry.action,
      record_type: entry.recordType,
      record_id: entry.recordId,
      site_id: siteId,
      old_values: entry.oldValues,
      new_values: entry.newValues,
    });
  } catch (error) {
    console.warn("[depot-live] audit persist failed", error);
  }
}

export async function persistSchoolUpsert(school: {
  id: string;
  name: string;
  emis: string;
  area: string;
  site: SiteCode;
  learners: number;
  frequency: string;
  days: string[];
  status: string;
}) {
  if (!isDepotLive()) return;
  try {
    const { data: site } = await db().from("sites").select("id").eq("code", school.site).maybeSingle();
    if (!site?.id) return;
    await db().from("schools").upsert(
      {
        id: school.id.startsWith("school-") ? undefined : school.id,
        name: school.name,
        emis: school.emis,
        area: school.area,
        site_id: site.id,
        learners: school.learners,
        frequency: school.frequency,
        delivery_days: school.days,
        status: school.status,
      },
      { onConflict: "emis" },
    );
  } catch (error) {
    console.warn("[depot-live] school persist failed", error);
  }
}

export async function persistComment(row: {
  id: string;
  recordType: string;
  recordId: string;
  body: string;
  authorId: string;
  siteCode: SiteCode | null;
  parentId: string | null;
}) {
  if (!isDepotLive()) return;
  try {
    let siteId: string | null = null;
    if (row.siteCode) {
      const { data } = await db().from("sites").select("id").eq("code", row.siteCode).maybeSingle();
      siteId = data?.id ?? null;
    }
    await db().from("record_comments").upsert({
      id: row.id,
      record_type: row.recordType,
      record_id: row.recordId,
      body: row.body,
      author_id: row.authorId,
      site_id: siteId,
      parent_id: row.parentId,
    });
  } catch (error) {
    console.warn("[depot-live] comment persist failed", error);
  }
}

export async function persistInboxItem(row: {
  id: string;
  userId: string;
  kind: string;
  title: string;
  body: string;
  deepLink: string;
  siteCode: SiteCode | null;
}) {
  if (!isDepotLive()) return;
  try {
    let siteId: string | null = null;
    if (row.siteCode) {
      const { data } = await db().from("sites").select("id").eq("code", row.siteCode).maybeSingle();
      siteId = data?.id ?? null;
    }
    await db().from("inbox_notifications").insert({
      id: row.id,
      user_id: row.userId,
      kind: row.kind,
      title: row.title,
      body: row.body,
      deep_link: row.deepLink,
      site_id: siteId,
      read_at: null,
    });
  } catch (error) {
    console.warn("[depot-live] inbox persist failed", error);
  }
}
