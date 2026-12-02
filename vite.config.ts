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
  },
  vite: {
    plugins: [silenceClientAbortLogs()],
  },
});
