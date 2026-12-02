import { Link, useRouterState } from "@tanstack/react-router";

import { ADMIN_TABS } from "@/lib/depot-demo-data";

export function AdminTabs() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  return (
    <nav className="flex flex-wrap gap-1.5" aria-label="Admin sections">
      {ADMIN_TABS.map((tab) => {
        const active =
          tab.path === "/admin"
            ? pathname === "/admin" || pathname === "/admin/"
            : pathname === tab.path || pathname.startsWith(`${tab.path}/`);
        return (
          <Link
            key={tab.path}
            to={tab.path}
            className={`cursor-pointer rounded-md px-2.5 py-1.5 text-[13px] font-semibold transition-colors duration-150 ${
              active
                ? "bg-primary text-primary-foreground"
                : "bg-muted/70 text-muted-foreground hover:bg-accent hover:text-foreground"
            }`}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
