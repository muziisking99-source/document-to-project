// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// Never set ssr.external or resolve.external: the Worker has no runtime module resolution, so
// the build fails. Never add compression (compressPublicAssets, vite-plugin-compression):
// hosting already compresses at the edge.
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import type { Plugin } from "vite";

const CLIENT_ABORT =
  /(?:^|\n)Error: aborted(?:\n|$)|\babortIncoming\b|\bECONNRESET\b|\bECONNABORTED\b|The operation was aborted/i;

/**
 * Client disconnects during SSR show up as Node `Error: aborted` → h3 500 noise
 * (TanStack #8521). Filter them at the Vite process boundary so HMR/reloads can't
 * leave an unsilenced console.error wrapper printing them again.
 */
function silenceClientAbortLogs(): Plugin {
  return {
    name: "silence-client-abort-logs",
    apply: "serve",
    configureServer() {
      const originalError = console.error.bind(console);
      console.error = (...args: unknown[]) => {
        const text = args
          .map((arg) => {
            if (typeof arg === "string") return arg;
            if (arg instanceof Error) return `${arg.message}\n${arg.stack ?? ""}`;
            try {
              return JSON.stringify(arg) ?? String(arg);
            } catch {
              return String(arg);
            }
          })
          .join(" ");
        if (CLIENT_ABORT.test(text)) return;
        originalError(...args);
      };
    },
  };
}

export default defineConfig({
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
    // Split each route into its own chunk so Vite does not transform every
    // depot/admin/accounting page on cold start and every HMR cycle.
    router: {
      autoCodeSplitting: true,
    },
  },
  vite: {
    plugins: [silenceClientAbortLogs()],
    optimizeDeps: {
      // Pre-bundle heavy / many-module packages so the first request does not
      // stall on a mid-session re-optimize (Radix, charts, PDF, icons).
      include: [
        "react",
        "react/jsx-runtime",
        "react/jsx-dev-runtime",
        "react-dom",
        "react-dom/client",
        "@tanstack/react-router",
        "@tanstack/react-query",
        "@tanstack/react-router > @tanstack/react-store",
        "lucide-react",
        "recharts",
        "jspdf",
        "date-fns",
        "cmdk",
        "sonner",
        "zod",
        "class-variance-authority",
        "clsx",
        "tailwind-merge",
        "@radix-ui/react-dialog",
        "@radix-ui/react-dropdown-menu",
        "@radix-ui/react-select",
        "@radix-ui/react-tabs",
        "@radix-ui/react-tooltip",
        "@radix-ui/react-popover",
        "@radix-ui/react-checkbox",
        "@radix-ui/react-switch",
        "@radix-ui/react-slot",
        "@radix-ui/react-label",
        "@radix-ui/react-scroll-area",
        "@supabase/supabase-js",
        "@lovable.dev/cloud-auth-js",
        "@lovable.dev/cloud-auth-js/react",
      ],
    },
    server: {
      warmup: {
        clientFiles: [
          "./src/routes/__root.tsx",
          "./src/routes/_app.tsx",
          "./src/routes/_app/dashboard.tsx",
          "./src/components/depot/app-shell.tsx",
        ],
      },
    },
  },
});
