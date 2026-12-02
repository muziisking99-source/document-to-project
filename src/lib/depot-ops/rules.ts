import type { SiteCode } from "@/lib/depot-demo-data";

export type RouteStop = {
  schoolId: string;
  schoolName: string;
  area: string;
  orderId: string | null;
  orderNumber: string | null;
};

/** Group schools by area, then alphabetical name within area (§19). */
export function planDeliveryRoute(stops: RouteStop[]) {
  return [...stops].sort((a, b) => {
    const area = a.area.localeCompare(b.area);
    if (area !== 0) return area;
    return a.schoolName.localeCompare(b.schoolName);
  });
}

export function buildRouteSheetHtml(params: {
  site: SiteCode;
  date: string;
  stops: RouteStop[];
  companyName: string;
}) {
  const rows = params.stops
    .map(
      (s, i) =>
        `<tr><td>${i + 1}</td><td>${escapeHtml(s.schoolName)}</td><td>${escapeHtml(s.area)}</td><td>${escapeHtml(s.orderNumber ?? "—")}</td></tr>`,
    )
    .join("");
  return `<!doctype html><html><head><title>Route sheet ${params.site} ${params.date}</title>
<style>body{font-family:system-ui,sans-serif;padding:24px} table{width:100%;border-collapse:collapse} th,td{border:1px solid #ccc;padding:8px;text-align:left} h1{margin:0 0 8px}</style>
</head><body>
<h1>${escapeHtml(params.companyName)}</h1>
<p>Delivery route · ${params.site} · ${params.date}</p>
<table><thead><tr><th>#</th><th>School</th><th>Area</th><th>Order</th></tr></thead><tbody>${rows}</tbody></table>
<p style="margin-top:24px">Driver sign: __________________ &nbsp; Time out: ______ &nbsp; Time back: ______</p>
</body></html>`;
}

function escapeHtml(value: string) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

export function suggestReorderLines(params: {
  products: {
    id: string;
    name: string;
    sku: string;
    reorderPoint: number;
    onHand: number;
    demandQty: number;
    unitCost: number;
  }[];
}) {
  return params.products
    .map((p) => {
      const needed = Math.max(0, p.demandQty + p.reorderPoint - p.onHand);
      return needed > 0
        ? {
            productId: p.id,
            description: p.name,
            sku: p.sku,
            qtyOrdered: needed,
            unitCost: p.unitCost,
            reason: `onHand ${p.onHand} + demand ${p.demandQty} vs reorder ${p.reorderPoint}`,
          }
        : null;
    })
    .filter(Boolean) as {
    productId: string;
    description: string;
    sku: string;
    qtyOrdered: number;
    unitCost: number;
    reason: string;
  }[];
}

/** Suggested draft POs must stay pending until normal approval (§19). */
export function suggestedPoStatus() {
  return "pending" as const;
}

export function profitabilityForSchool(params: {
  schoolId: string;
  schoolName: string;
  site: SiteCode;
  foodCost: number;
  deliveryCost: number;
  departmentIncome: number;
}) {
  const totalCost = params.foodCost + params.deliveryCost;
  const margin = params.departmentIncome - totalCost;
  const marginPct = params.departmentIncome > 0 ? margin / params.departmentIncome : 0;
  return {
    schoolId: params.schoolId,
    schoolName: params.schoolName,
    site: params.site,
    foodCost: params.foodCost,
    deliveryCost: params.deliveryCost,
    totalCost,
    departmentIncome: params.departmentIncome,
    margin,
    marginPct,
  };
}

export function recipientsForSiteAlert(params: {
  users: { id: string; site: SiteCode | null; role: string; status: string; email: string; phone: string }[];
  site: SiteCode | "ALL";
}) {
  return params.users.filter((u) => {
    if (u.status !== "active") return false;
    if (params.site === "ALL") return true;
    if (u.role === "owner" || u.role === "finance") return true;
    return u.site === params.site;
  });
}

export function renderTemplate(template: string, vars: Record<string, string>) {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key: string) => vars[key] ?? "");
}
