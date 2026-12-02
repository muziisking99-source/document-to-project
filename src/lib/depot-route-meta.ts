const PAGE_META: Record<string, { title: string; description: string }> = {
  "/": { title: "Depot staff sign-in", description: "Secure access to Depot school-food stock control." },
  "/login": { title: "Sign in to Depot", description: "Sign in to manage school-food receiving, dispatch and stock." },
  "/dashboard": { title: "Operations dashboard", description: "Warehouse activity, attention items and stock-control overview." },
  "/receiving": { title: "Goods receiving", description: "Record a delivery into the selected Depot warehouse." },
  "/picking": { title: "Dispatch and picking", description: "Prepare school orders for dispatch from the selected warehouse." },
  "/stock": { title: "Warehouse stock", description: "Review stock levels, batches and expiry dates by warehouse." },
  "/purchases": { title: "Purchases and suppliers", description: "Review purchase orders and supplier records for Depot." },
  "/expenses": { title: "Expenses", description: "Capture warehouse expenses with VAT and documents." },
  "/accounting/income": { title: "Department income", description: "DOE claims, receipts and debtor ageing." },
  "/accounting/books": { title: "Books", description: "Journals, creditor ageing and supplier statements." },
  "/bank-recon": { title: "Bank reconciliation", description: "Review bank transactions for Depot accounting." },
  "/reports": { title: "Reports", description: "Review operations and school delivery reporting." },
  "/routes": { title: "Delivery routes", description: "Plan drop order by area and print driver route sheets." },
  "/accounting/suppliers": { title: "Accounting suppliers", description: "Review supplier details and bank approvals across both sites." },
  "/accounting/invoices": { title: "Supplier invoices", description: "Review supplier invoices for Depot accounting." },
  "/accounting/payments": { title: "Payments", description: "Review payments requiring Owner and Finance approval." },
  "/accounting/bank-recon": { title: "Accounting bank recon", description: "Import FNB statements and confirm payment matches." },
  "/accounting/setup": { title: "Accounting setup", description: "Review the accounting setup for Depot warehouses." },
  "/accounting/audit": { title: "Accounting audit", description: "Review accounting changes across East London and Port Elizabeth." },
  "/admin": { title: "Administration overview", description: "Review Depot sites, staff, schools and recent changes." },
  "/admin/users": { title: "Users and roles", description: "Review staff access, site assignments and invitation status." },
  "/admin/sites": { title: "Warehouse sites", description: "Review Depot warehouse addresses, contacts and operating settings." },
  "/admin/schools": { title: "School directory", description: "Review school details, learner counts and delivery schedules." },
  "/admin/products": { title: "Product catalogue", description: "Review tender products, barcodes and warehouse settings." },
  "/admin/suppliers": { title: "Supplier administration", description: "Review supplier records and bank-detail changes." },
  "/admin/accounting": { title: "Accounting administration", description: "Review Depot accounting approvals and setup." },
  "/admin/notifications": { title: "Notification settings", description: "Review Depot announcement and notification settings." },
  "/admin/branding": { title: "Depot branding", description: "Review brand settings and approved logo files." },
  "/admin/audit": { title: "Administration audit", description: "Review recent changes to Depot users, sites and schools." },
};

export function depotMeta(path: string) {
  const page = PAGE_META[path] ?? { title: "Depot", description: "Depot school-food stock control." };
  const title = `${page.title} | Depot`;
  return [
    { title },
    { name: "description", content: page.description },
    { property: "og:title", content: title },
    { property: "og:description", content: page.description },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ];
}