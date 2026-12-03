import type { DepotRole, SiteCode } from "@/lib/depot-demo-data";
import { DEMO_USERS } from "@/lib/depot-demo-data";
import { adminStore } from "@/lib/depot-admin/store";
import { accountingStore } from "@/lib/depot-accounting/store";
import { warehouseStore } from "@/lib/depot-warehouse/store";
import { depotId } from "@/lib/depot-live/ids";
import { isDepotLive } from "@/lib/depot-live/mode";
import { persistOutboundMessage } from "@/lib/depot-live/persist";
import { supabase } from "@/integrations/supabase/client";
import {
  buildRouteSheetHtml,
  planDeliveryRoute,
  profitabilityForSchool,
  recipientsForSiteAlert,
  renderTemplate,
  suggestedPoStatus,
  suggestReorderLines,
  type RouteStop,
} from "@/lib/depot-ops/rules";

export type DeliveryRoutePlan = {
  id: string;
  site: SiteCode;
  date: string;
  stops: RouteStop[];
  sheetHtml: string;
};

export type OutboundMessage = {
  id: string;
  channel: "whatsapp" | "email";
  to: string;
  subject: string;
  body: string;
  site: SiteCode | "ALL";
  alertType: string;
  at: string;
  status: "queued" | "sent" | "failed";
};

export type JobRun = {
  id: string;
  kind: "pdf" | "csv_import" | "bank_recon" | "notification" | "report_precompute";
  at: string;
  status: "queued" | "running" | "done" | "failed";
  detail: string;
};

type Actor = { id: string; name: string; role: DepotRole; siteCode: SiteCode | null };

function uid(prefix: string) {
  return depotId(prefix);
}

function nowIso() {
  return new Date().toISOString();
}

class DepotOpsStore {
  routes: DeliveryRoutePlan[] = [];
  outbound: OutboundMessage[] = [];
  jobs: JobRun[] = [];
  precomputedProfit: ReturnType<typeof profitabilityForSchool>[] = [];
  cache = {
    productsAt: null as string | null,
    schoolsAt: null as string | null,
    barcodesAt: null as string | null,
  };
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

  /** Schools due on a weekday for a site, with best-matching open/dispatched order. */
  previewRouteStops(site: SiteCode, date: string): RouteStop[] {
    const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
    const weekdayLabel = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][weekday] ?? "Mon";
    const schools = warehouseStore.schools.filter(
      (s) =>
        s.site === site &&
        s.status === "active" &&
        s.days.some((d) => d.toLowerCase().startsWith(weekdayLabel.toLowerCase().slice(0, 3))),
    );
    const orders = warehouseStore.orders.filter((o) => o.site === site && o.status !== "draft");
    const stops: RouteStop[] = schools.map((school) => {
      const forSchool = orders.filter((o) => o.schoolId === school.id);
      const order =
        forSchool.find((o) => o.status === "ready" || o.status === "picking" || o.status === "short_pending") ??
        forSchool.find((o) => o.status === "dispatched") ??
        forSchool[0] ??
        null;
      return {
        schoolId: school.id,
        schoolName: school.name,
        area: school.area,
        orderId: order?.id ?? null,
        orderNumber: order?.number ?? null,
      };
    });
    return planDeliveryRoute(stops);
  }

  planRoute(actor: Actor, site: SiteCode, date: string) {
    if (actor.siteCode && actor.siteCode !== site && actor.role !== "owner" && actor.role !== "finance") {
      throw new Error("You can only plan routes for your warehouse.");
    }
    const ordered = this.previewRouteStops(site, date);
    if (!ordered.length) {
      throw new Error(`No active schools deliver on that weekday for ${site}.`);
    }
    const plan: DeliveryRoutePlan = {
      id: uid("route"),
      site,
      date,
      stops: ordered,
      sheetHtml: buildRouteSheetHtml({
        site,
        date,
        stops: ordered,
        companyName: adminStore.branding.companyName,
      }),
    };
    // One plan per site + date — re-planning replaces the previous sheet
    this.routes = this.routes.filter((r) => !(r.site === site && r.date === date));
    this.routes.unshift(plan);
    this.enqueueJob("pdf", `Route sheet ${site} ${date}`);
    this.emit();
    return plan;
  }

  suggestReorderDraft(actor: Actor, site: SiteCode) {
    if (actor.role === "clerk_picker") throw new Error("Clerk/Pickers cannot create reorder drafts.");
    const products = warehouseStore.products.filter((p) => !p.disabledAtSite[site]);
    const demandByProduct = new Map<string, number>();
    for (const order of warehouseStore.orders.filter((o) => o.site === site && o.status !== "dispatched")) {
      for (const line of order.lines) {
        demandByProduct.set(line.productId, (demandByProduct.get(line.productId) ?? 0) + Math.max(0, line.qtyOrdered - line.qtyPicked));
      }
    }
    const lines = suggestReorderLines({
      products: products.map((p) => {
        const onHand = warehouseStore.batches
          .filter((b) => b.site === site && b.productId === p.id)
          .reduce((s, b) => s + b.qtyOnHand, 0);
        return {
          id: p.id,
          name: p.name,
          sku: p.sku,
          reorderPoint: p.reorderBySite[site],
          onHand,
          demandQty: demandByProduct.get(p.id) ?? 0,
          unitCost: 42,
        };
      }),
    });
    if (!lines.length) throw new Error("No reorder needed for this site.");
    const descriptions = new Set(lines.map((l) => l.description));
    const duplicateDraft = accountingStore.purchaseOrders.some(
      (po) =>
        po.site === site &&
        po.status === "pending" &&
        po.lines.length === lines.length &&
        po.lines.every((l) => descriptions.has(l.description)),
    );
    if (duplicateDraft) throw new Error("A matching reorder draft already exists for this site.");
    const supplierId = accountingStore.suppliers.find((s) => s.status === "active")?.id;
    if (!supplierId) throw new Error("No active supplier.");
    const po = accountingStore.createPurchaseOrder(actor, {
      site,
      supplierId,
      lines: lines.map((l) => ({ description: l.description, qtyOrdered: l.qtyOrdered, unitCost: l.unitCost })),
    });
    // Enforce: draft/suggested POs remain pending — never auto-approved
    if (po.status !== suggestedPoStatus()) {
      po.status = "pending";
      po.approver1Id = null;
      po.approver2Id = null;
    }
    this.enqueueJob("notification", `Reorder draft ${po.number}`);
    this.emit();
    return { po, lines };
  }

  sendAlert(params: {
    alertType: string;
    site: SiteCode | "ALL";
    channel: "whatsapp" | "email";
    vars: Record<string, string>;
  }) {
    const template = adminStore.templates.find((t) => t.alertType === params.alertType && t.channel === params.channel)
      ?? adminStore.templates.find((t) => t.alertType === params.alertType)
      ?? adminStore.templates[0];
    if (!template) throw new Error("No notification template configured.");
    const recipients = recipientsForSiteAlert({
      users: DEMO_USERS.map((u) => ({
        id: u.id,
        site: u.site,
        role: u.role,
        status: u.status,
        email: u.email,
        phone: u.phone,
      })),
      site: params.site,
    });
    // Wrong-site staff never receive site alerts
    const created: OutboundMessage[] = [];
    for (const user of recipients) {
      if (params.site !== "ALL" && user.site && user.site !== params.site && user.role !== "owner" && user.role !== "finance") {
        continue;
      }
      const body = renderTemplate(template.body, {
        ...params.vars,
        link: template.deepLinkPath,
        site: params.site === "ALL" ? "Both sites" : params.site,
      });
      const msg: OutboundMessage = {
        id: uid("msg"),
        channel: params.channel,
        to: params.channel === "email" ? user.email : user.phone,
        subject: renderTemplate(template.subject, params.vars),
        body,
        site: params.site,
        alertType: params.alertType,
        at: nowIso(),
        status: "queued",
      };
      created.push(msg);
      this.outbound.unshift(msg);
      void this.dispatchOutbound(msg);
    }
    this.enqueueJob("notification", `${params.alertType} via ${params.channel} · ${created.length} recipients`);
    this.emit();
    return created;
  }

  /** Persist + attempt Edge Function `send-notification` when live; falls back to queued/sent local. */
  private async dispatchOutbound(msg: OutboundMessage) {
    const siteCode = msg.site === "ALL" ? null : msg.site;
    if (!isDepotLive()) {
      msg.status = "sent";
      this.emit();
      return;
    }
    try {
      const { error } = await supabase.functions.invoke("send-notification", {
        body: {
          channel: msg.channel,
          to: msg.to,
          subject: msg.subject,
          body: msg.body,
          alertType: msg.alertType,
        },
      });
      msg.status = error ? "failed" : "sent";
      void persistOutboundMessage({
        id: msg.id,
        channel: msg.channel,
        toAddress: msg.to,
        subject: msg.subject,
        body: msg.body,
        alertType: msg.alertType,
        site: siteCode,
        status: msg.status,
        error: error?.message ?? null,
      });
    } catch (error) {
      // No edge function yet — keep queued in DB for a worker to pick up
      msg.status = "queued";
      void persistOutboundMessage({
        id: msg.id,
        channel: msg.channel,
        toAddress: msg.to,
        subject: msg.subject,
        body: msg.body,
        alertType: msg.alertType,
        site: siteCode,
        status: "queued",
        error: error instanceof Error ? error.message : "provider unavailable",
      });
    }
    this.emit();
  }

  computeProfitability() {
    const deliveryCostPerSchool = 180;
    const rows = warehouseStore.schools
      .filter((s) => s.status === "active")
      .map((school) => {
        const orders = warehouseStore.orders.filter((o) => o.schoolId === school.id);
        const foodCost = orders.reduce((sum, order) => {
          return (
            sum +
            order.lines.reduce((s, line) => {
              const batchCost =
                warehouseStore.batches.find((b) => b.productId === line.productId && b.site === order.site)?.unitCost ?? 42;
              return s + line.qtyPicked * batchCost;
            }, 0)
          );
        }, 0);
        const income = school.learners * 4.5 * 20; // demo DOE claim proxy
        return profitabilityForSchool({
          schoolId: school.id,
          schoolName: school.name,
          site: school.site,
          foodCost,
          deliveryCost: deliveryCostPerSchool,
          departmentIncome: income,
        });
      });
    this.precomputedProfit = rows;
    this.enqueueJob("report_precompute", `Profitability ${rows.length} schools`);
    this.emit();
    return rows;
  }

  profitabilityBySite(site: SiteCode | "ALL") {
    const rows = this.precomputedProfit.length ? this.precomputedProfit : this.computeProfitability();
    const filtered = site === "ALL" ? rows : rows.filter((r) => r.site === site);
    const foodCost = filtered.reduce((s, r) => s + r.foodCost, 0);
    const deliveryCost = filtered.reduce((s, r) => s + r.deliveryCost, 0);
    const departmentIncome = filtered.reduce((s, r) => s + r.departmentIncome, 0);
    const totalCost = foodCost + deliveryCost;
    return {
      site,
      schools: filtered,
      foodCost,
      deliveryCost,
      totalCost,
      departmentIncome,
      margin: departmentIncome - totalCost,
    };
  }

  touchCache(kind: "products" | "schools" | "barcodes") {
    const at = nowIso();
    if (kind === "products") this.cache.productsAt = at;
    if (kind === "schools") this.cache.schoolsAt = at;
    if (kind === "barcodes") this.cache.barcodesAt = at;
    this.emit();
  }

  enqueueJob(kind: JobRun["kind"], detail: string) {
    const job: JobRun = { id: uid("job"), kind, at: nowIso(), status: "done", detail };
    this.jobs.unshift(job);
    return job;
  }
}

export const opsStore = new DepotOpsStore();

export function opsActorFromSession(session: {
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
