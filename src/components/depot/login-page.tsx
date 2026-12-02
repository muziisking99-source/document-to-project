import { useState, type FormEvent } from "react";
import { useNavigate } from "@tanstack/react-router";
import { LovableMark } from "@lovable.dev/cloud-auth-js/react";
import { KeyRound } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { lovable } from "@/integrations/lovable/index";
import { supabase } from "@/integrations/supabase/client";
import { DEMO_USERS } from "@/lib/depot-demo-data";
import { startDemoSession } from "@/lib/depot-warehouse/session";

export function LoginPage({ reason }: { reason?: string }) {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  const demoUsers = DEMO_USERS.filter((u) => u.status === "active").slice(0, 5);

  async function handleDemoSignIn(userId: string) {
    setErrorMessage("");
    const session = startDemoSession(userId);
    if (!session) {
      setErrorMessage("That demo account is not available.");
      return;
    }
    await navigate({ to: session.role === "finance" ? "/accounting/suppliers" : "/dashboard" });
  }

  async function handleEmailSignIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage("");
    setIsLoading(true);
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    setIsLoading(false);
    if (error) {
      setErrorMessage("We couldn't sign you in. Check your email and password.");
      return;
    }
    await navigate({ to: "/dashboard" });
  }

  async function handleSocialSignIn(provider: "google" | "lovable") {
    setErrorMessage("");
    setIsLoading(true);
    const result = await lovable.auth.signInWithOAuth(provider, { redirect_uri: window.location.origin });
    if (result.error) {
      setIsLoading(false);
      setErrorMessage("Sign-in is unavailable right now. Please try again.");
      toast.error("Sign-in could not be started.");
      return;
    }
    if (result.redirected) return;
    setIsLoading(false);
    await navigate({ to: "/dashboard" });
  }

  return (
    <main className="relative flex min-h-[100dvh] items-center justify-center overflow-hidden px-4 py-8">
      <div className="depot-backdrop" aria-hidden="true" />
      <section className="glass-panel depot-page-in w-full max-w-[420px] rounded-xl p-6 sm:p-7">
        <div className="flex items-center gap-3">
          <img src="/depot-icon.svg" alt="" className="h-11 w-11" />
          <div>
            <p className="text-xl font-bold tracking-tight leading-6">Depot</p>
            <p className="mt-0.5 text-[13px] text-muted-foreground">School food stock control</p>
          </div>
        </div>

        <div className="mt-7">
          <p className="depot-section-label">Eastern Cape warehouses</p>
          <h1 className="mt-2 text-2xl font-bold tracking-tight">Sign in to Depot</h1>
          <p className="mt-1.5 text-[13px] text-muted-foreground">Use your invited staff account to continue.</p>
        </div>

        {reason === "access" && (
          <div className="mt-5 rounded-lg border border-depot-warning/30 bg-depot-warning-soft p-3 text-[13px] text-depot-warning" role="status">
            This account is not active for Depot. Contact your Depot owner for access.
          </div>
        )}
        {reason === "signed-out" && (
          <div className="mt-5 rounded-lg border border-border bg-muted/50 p-3 text-[13px] text-muted-foreground" role="status">
            Sign in to view your warehouse workspace.
          </div>
        )}

        <form className="mt-6 space-y-3.5" onSubmit={handleEmailSignIn}>
          <label className="block">
            <span className="depot-field-label">Email address</span>
            <Input
              type="email"
              autoComplete="username"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="name@company.co.za"
            />
          </label>
          <label className="block">
            <span className="depot-field-label">Password</span>
            <Input
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Enter your password"
            />
          </label>
          {errorMessage && <p className="text-[13px] text-destructive" role="alert">{errorMessage}</p>}
          <Button type="submit" className="h-10 w-full" disabled={isLoading}>
            <KeyRound className="h-4 w-4" aria-hidden="true" />
            {isLoading ? "Signing in…" : "Sign in"}
          </Button>
        </form>

        <div className="my-5 flex items-center gap-3 text-[11px] uppercase tracking-wide text-muted-foreground">
          <span className="h-px flex-1 bg-border" />
          <span>or continue with</span>
          <span className="h-px flex-1 bg-border" />
        </div>

        <div className="grid gap-2.5">
          <Button
            type="button"
            variant="outline"
            className="depot-provider-google h-10 w-full"
            disabled={isLoading}
            onClick={() => void handleSocialSignIn("google")}
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-[18px] w-[18px]">
              <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z" />
              <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z" />
              <path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z" />
              <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z" />
            </svg>
            Sign in with Google
          </Button>
          <Button
            type="button"
            variant="outline"
            className="h-10 w-full"
            disabled={isLoading}
            onClick={() => void handleSocialSignIn("lovable")}
          >
            <LovableMark className="h-4 w-4" />
            Sign in with Lovable
          </Button>
        </div>

        <div className="mt-6 border-t border-border/60 pt-4">
          <p className="text-center text-[11px] font-bold uppercase tracking-wide text-muted-foreground">Demo warehouse access</p>
          <p className="mt-1 text-center text-[13px] text-muted-foreground">
            Use while live profiles are being seeded.
          </p>
          <div className="mt-3 grid gap-1.5">
            {demoUsers.map((user) => (
              <Button
                key={user.id}
                type="button"
                variant="secondary"
                className="h-9 w-full justify-between px-3 text-left"
                disabled={isLoading}
                onClick={() => void handleDemoSignIn(user.id)}
              >
                <span className="truncate text-[13px]">{user.name}</span>
                <span className="shrink-0 text-[11px] capitalize text-muted-foreground">{user.role.replace("_", " ")}</span>
              </Button>
            ))}
          </div>
        </div>

        <p className="mt-5 text-center text-[13px] text-muted-foreground">
          Need access? Ask the Depot owner to invite you.
        </p>
      </section>
    </main>
  );
}
