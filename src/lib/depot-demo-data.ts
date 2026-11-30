export type DepotRole = "owner" | "site_admin" | "supervisor" | "clerk_picker" | "finance";
export type SiteCode = "EL" | "PE";
export type SiteScope = SiteCode | "ALL";

export const ROLE_LABELS: Record<DepotRole, string> = {
  owner: "Owner",
  site_admin: "Site Admin",
  supervisor: "Supervisor",
  clerk_picker: "Clerk / Picker",
  finance: "Finance",
};

export const SITE_NAMES: Record<SiteCode, string> = {
  EL: "East London",
  PE: "Port Elizabeth",
};

export interface DemoUser {
  id: string;
  name: string;
  role: DepotRole;
  site: SiteCode | null;
  email: string;
  phone: string;
  status: "active" | "invited" | "disabled";
  lastLogin: string;
  device: string;
  twoFactorReserved: boolean;
}

export interface DemoSchool {
  id: string;
  name: string;
  emis: string;
  area: string;
  site: SiteCode;
  learners: number;
  frequency: "twice_weekly" | "weekly" | "fortnightly" | "monthly";
  days: string[];
  status: "active" | "disabled";
  history: { term: string; count: number; changedBy: string; date: string }[];
}

export const DEMO_USERS: DemoUser[] = [
  { id: "user-001", name: "Muzaffar Mahomed", role: "owner", site: null, email: "muzaffar@depot.example", phone: "+27 82 555 0101", status: "active", lastLogin: "Today, 08:14", device: "Chrome · Windows", twoFactorReserved: false },
  { id: "user-002", name: "Lindiwe Khumalo", role: "site_admin", site: "EL", email: "lindiwe@depot.example", phone: "+27 82 555 0102", status: "active", lastLogin: "Today, 07:46", device: "Chrome · Windows", twoFactorReserved: false },
  { id: "user-003", name: "Thabo Mokoena", role: "site_admin", site: "PE", email: "thabo@depot.example", phone: "+27 82 555 0103", status: "active", lastLogin: "Yesterday, 16:52", device: "Chrome · Android", twoFactorReserved: false },
  { id: "user-004", name: "Nomsa Dlamini", role: "supervisor", site: "EL", email: "nomsa@depot.example", phone: "+27 82 555 0104", status: "active", lastLogin: "Today, 08:02", device: "Chrome · Android", twoFactorReserved: false },
  { id: "user-005", name: "Andile Nkosi", role: "clerk_picker", site: "EL", email: "andile@depot.example", phone: "+27 82 555 0105", status: "active", lastLogin: "Today, 07:58", device: "Chrome · Android", twoFactorReserved: false },
  { id: "user-006", name: "Sizwe Jali", role: "clerk_picker", site: "PE", email: "sizwe@depot.example", phone: "+27 82 555 0106", status: "active", lastLogin: "Yesterday, 15:39", device: "Chrome · Windows", twoFactorReserved: false },
  { id: "user-007", name: "Priya Naidoo", role: "finance", site: null, email: "priya@depot.example", phone: "+27 82 555 0107", status: "active", lastLogin: "Today, 08:21", device: "Chrome · macOS", twoFactorReserved: false },
  { id: "user-008", name: "Zanele Qwabe", role: "clerk_picker", site: "EL", email: "zanele@depot.example", phone: "+27 82 555 0108", status: "invited", lastLogin: "Not yet", device: "—", twoFactorReserved: false },
  { id: "user-009", name: "Lwazi Vena", role: "supervisor", site: "PE", email: "lwazi@depot.example", phone: "+27 82 555 0109", status: "invited", lastLogin: "Not yet", device: "—", twoFactorReserved: false },
  { id: "user-010", name: "Bongani Ngesi", role: "clerk_picker", site: "PE", email: "bongani@depot.example", phone: "+27 82 555 0110", status: "disabled", lastLogin: "12 Nov 2026", device: "Chrome · Android", twoFactorReserved: false },
];

export const DEMO_SCHOOLS: DemoSchool[] = [
  { id: "school-001", name: "Masibulele Primary", emis: "900000001", area: "Mdantsane", site: "EL", learners: 312, frequency: "twice_weekly", days: ["Mon", "Wed"], status: "active", history: [{ term: "Term 3 · 2026", count: 312, changedBy: "Lindiwe Khumalo", date: "08 Jul 2026" }, { term: "Term 2 · 2026", count: 298, changedBy: "Lindiwe Khumalo", date: "10 Apr 2026" }] },
  { id: "school-002", name: "Siyakhula Primary", emis: "900000002", area: "Mdantsane", site: "EL", learners: 428, frequency: "weekly", days: ["Tue"], status: "active", history: [{ term: "Term 3 · 2026", count: 428, changedBy: "Nomsa Dlamini", date: "09 Jul 2026" }] },
  { id: "school-003", name: "Vukani Primary", emis: "900000003", area: "Duncan Village", site: "EL", learners: 276, frequency: "weekly", days: ["Thu"], status: "active", history: [{ term: "Term 3 · 2026", count: 276, changedBy: "Lindiwe Khumalo", date: "08 Jul 2026" }] },
  { id: "school-004", name: "Ikhwezi Junior School", emis: "900000004", area: "King William's Town", site: "EL", learners: 391, frequency: "fortnightly", days: ["Fri"], status: "active", history: [{ term: "Term 3 · 2026", count: 391, changedBy: "Lindiwe Khumalo", date: "07 Jul 2026" }, { term: "Term 2 · 2026", count: 384, changedBy: "Lindiwe Khumalo", date: "09 Apr 2026" }] },
  { id: "school-005", name: "Ncedo Primary", emis: "900000005", area: "Zwelitsha", site: "EL", learners: 245, frequency: "weekly", days: ["Mon"], status: "active", history: [{ term: "Term 3 · 2026", count: 245, changedBy: "Nomsa Dlamini", date: "06 Jul 2026" }] },
  { id: "school-006", name: "Qaqamba Primary", emis: "900000006", area: "New Brighton", site: "PE", learners: 334, frequency: "twice_weekly", days: ["Tue", "Thu"], status: "active", history: [{ term: "Term 3 · 2026", count: 334, changedBy: "Thabo Mokoena", date: "07 Jul 2026" }] },
  { id: "school-007", name: "Lukhanyo Primary", emis: "900000007", area: "KwaZakhele", site: "PE", learners: 516, frequency: "weekly", days: ["Wed"], status: "active", history: [{ term: "Term 3 · 2026", count: 516, changedBy: "Thabo Mokoena", date: "06 Jul 2026" }, { term: "Term 2 · 2026", count: 503, changedBy: "Thabo Mokoena", date: "08 Apr 2026" }] },
  { id: "school-008", name: "Sivuyiseni Primary", emis: "900000008", area: "Motherwell", site: "PE", learners: 287, frequency: "weekly", days: ["Fri"], status: "active", history: [{ term: "Term 3 · 2026", count: 287, changedBy: "Thabo Mokoena", date: "07 Jul 2026" }] },
  { id: "school-009", name: "Ikamva Senior Primary", emis: "900000009", area: "Despatch", site: "PE", learners: 463, frequency: "fortnightly", days: ["Mon"], status: "active", history: [{ term: "Term 3 · 2026", count: 463, changedBy: "Thabo Mokoena", date: "08 Jul 2026" }] },
  { id: "school-010", name: "Nomathamsanqa Primary", emis: "900000010", area: "Uitenhage", site: "PE", learners: 358, frequency: "weekly", days: ["Thu"], status: "active", history: [{ term: "Term 3 · 2026", count: 358, changedBy: "Thabo Mokoena", date: "09 Jul 2026" }] },
  { id: "school-011", name: "Sakhisizwe Primary", emis: "900000011", area: "Kariega", site: "PE", learners: 301, frequency: "monthly", days: ["Wed"], status: "disabled", history: [{ term: "Term 2 · 2026", count: 301, changedBy: "Thabo Mokoena", date: "09 Apr 2026" }] },
];

export const DEMO_PRODUCTS = [
  { name: "Maize meal · 12.5 kg", sku: "TND-MEAL-125", category: "Staples", unit: "bag", stock: 186, reorder: 60, site: "EL" as SiteCode },
  { name: "Parboiled rice · 10 kg", sku: "TND-RICE-10", category: "Staples", unit: "bag", stock: 74, reorder: 50, site: "EL" as SiteCode },
  { name: "Sugar beans · 5 kg", sku: "TND-BEAN-05", category: "Protein", unit: "bag", stock: 28, reorder: 36, site: "EL" as SiteCode },
  { name: "Fortified soya mince · 2 kg", sku: "TND-SOYA-02", category: "Protein", unit: "pack", stock: 92, reorder: 40, site: "PE" as SiteCode },
  { name: "Sunflower oil · 2 L", sku: "TND-OIL-02", category: "Cooking", unit: "bottle", stock: 112, reorder: 48, site: "PE" as SiteCode },
];

export const UNMAPPED_BARCODES = [
  { code: "EX-EL-00482", site: "EL" as SiteCode, scanned: "Today, 07:42", receipt: "GRN-EL-019" },
  { code: "EX-EL-00483", site: "EL" as SiteCode, scanned: "Today, 07:39", receipt: "GRN-EL-019" },
  { code: "EX-PE-00211", site: "PE" as SiteCode, scanned: "Yesterday, 14:06", receipt: "GRN-PE-014" },
];

export const DEMO_AUDIT = [
  { when: "Today, 08:21", who: "Priya Naidoo", action: "Updated", record: "Supplier · Eastern Cape Foods", site: "All sites" },
  { when: "Today, 08:02", who: "Nomsa Dlamini", action: "Received", record: "GRN-EL-019", site: "East London" },
  { when: "Yesterday, 16:52", who: "Thabo Mokoena", action: "Changed learner count", record: "Qaqamba Primary", site: "Port Elizabeth" },
  { when: "Yesterday, 15:39", who: "Sizwe Jali", action: "Completed picking", record: "ORD-PE-0112", site: "Port Elizabeth" },
];

export const ADMIN_TABS = [
  { label: "Overview", path: "/admin" as const },
  { label: "Users", path: "/admin/users" as const },
  { label: "Sites", path: "/admin/sites" as const },
  { label: "Schools", path: "/admin/schools" as const },
  { label: "Products", path: "/admin/products" as const },
  { label: "Suppliers", path: "/admin/suppliers" as const },
  { label: "Accounting", path: "/admin/accounting" as const },
  { label: "Notifications", path: "/admin/notifications" as const },
  { label: "Branding", path: "/admin/branding" as const },
  { label: "Audit", path: "/admin/audit" as const },
];

export function getRoleLabel(role: DepotRole) {
  return ROLE_LABELS[role];
}

export function getSiteLabel(site: SiteCode | null) {
  return site ? SITE_NAMES[site] : "Both sites";
}

export function formatFrequency(value: DemoSchool["frequency"]) {
  return {
    twice_weekly: "Twice weekly",
    weekly: "Weekly",
    fortnightly: "Fortnightly",
    monthly: "Monthly",
  }[value];
}