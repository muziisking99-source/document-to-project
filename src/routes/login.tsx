import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { LoginPage } from "@/components/depot/login-page";
import { depotMeta } from "@/lib/depot-route-meta";

const searchSchema = z.object({
  reason: z.enum(["access", "signed-out"]).optional(),
});

export const Route = createFileRoute("/login")({
  validateSearch: searchSchema,
  head: () => ({ meta: depotMeta("/login") as any }),
  component: LoginRoute,
});

function LoginRoute() {
  const { reason } = Route.useSearch();
  return <LoginPage reason={reason} />;
}
