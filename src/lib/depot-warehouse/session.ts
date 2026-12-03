import type { AuthenticatedProfile } from "@/components/depot/app-shell";
import { isDepotRole } from "@/lib/depot-access";
import { DEMO_USERS, type DepotRole, type SiteCode } from "@/lib/depot-demo-data";
import { supabase } from "@/integrations/supabase/client";

const DEMO_KEY = "depot.demo.session";

export interface DepotSession {
  mode: "live" | "demo";
  role: DepotRole;
  profile: AuthenticatedProfile;
  sessionId: string;
}

export function getOrCreateClientSessionId() {
  if (typeof window === "undefined") return "server";
  const key = "depot.client.sessionId";
  const existing = window.sessionStorage.getItem(key);
  if (existing) return existing;
  const id = crypto.randomUUID();
  window.sessionStorage.setItem(key, id);
  return id;
}

export function startDemoSession(userId: string): DepotSession | null {
  const user = DEMO_USERS.find((u) => u.id === userId && u.status === "active");
  if (!user) return null;
  const session: DepotSession = {
    mode: "demo",
    role: user.role,
    sessionId: getOrCreateClientSessionId(),
    profile: {
      id: user.id,
      full_name: user.name,
      email: user.email,
      phone: user.phone,
      site_id: user.site ? `site-${user.site}` : null,
      status: user.status,
      two_factor_reserved: user.twoFactorReserved,
      siteCode: user.site,
    },
  };
  window.localStorage.setItem(DEMO_KEY, JSON.stringify(session));
  return session;
}

export function readDemoSession(): DepotSession | null {
  if (typeof window === "undefined") return null;
  const raw = window.localStorage.getItem(DEMO_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as DepotSession;
  } catch {
    return null;
  }
}

export function clearDemoSession() {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(DEMO_KEY);
}

export async function loadDepotSession(): Promise<DepotSession | null> {
  const { data: auth } = await supabase.auth.getSession();
  const user = auth.session?.user;

  // Prefer a real Supabase session over a leftover demo session in localStorage.
  if (!user) {
    const demo = readDemoSession();
    if (demo) return { ...demo, sessionId: getOrCreateClientSessionId() };
    return null;
  }

  // Live session wins — drop any stale demo override.
  clearDemoSession();

  // Generated types are empty until Lovable regenerates — cast for Phase 1.
  const { data, error } = await (supabase as any)
    .from("profiles")
    .select("id, full_name, email, phone, role, site_id, status, sites(code)")
    .eq("id", user.id)
    .maybeSingle();

  if (error || !data) return null;
  if (!isDepotRole(data.role) || data.status !== "active") return null;

  const siteCode = (data.sites?.code as SiteCode | undefined) ?? null;
  return {
    mode: "live",
    role: data.role,
    sessionId: getOrCreateClientSessionId(),
    profile: {
      id: data.id,
      full_name: data.full_name,
      email: data.email ?? user.email ?? "",
      phone: data.phone,
      site_id: data.site_id,
      status: data.status,
      two_factor_reserved: false,
      siteCode,
    },
  };
}
