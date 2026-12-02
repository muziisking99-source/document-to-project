import { Link, useRouterState } from "@tanstack/react-router";

import { ADMIN_TABS } from "@/lib/depot-demo-data";

export function AdminTabs() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  return (
    <nav className="flex flex-wrap gap-2" aria-label="Admin sections">
      {ADMIN_TABS.map((tab) => {
        const active =
          tab.path === "/admin"
            ? pathname === "/admin" || pathname === "/admin/"
            : pathname === tab.path || pathname.startsWith(`${tab.path}/`);
        return (
          <Link
            key={tab.path}
            to={tab.path}
            className={`rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors ${
              active
                ? "bg-primary text-primary-foreground underline decoration-2 underline-offset-4"
                : "bg-muted/60 text-muted-foreground hover:bg-accent hover:text-foreground"
            }`}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
