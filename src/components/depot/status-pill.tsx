import { AlertTriangle, Check, Clock3, Minus, X } from "lucide-react";

const STYLES: Record<string, string> = {
  success: "depot-status border-primary/30 bg-primary/10 text-primary",
  pending: "depot-status is-pending-pulse border-sky-500/30 bg-sky-500/10 text-sky-700",
  warning: "depot-status border-depot-warning/30 bg-depot-warning-soft text-depot-warning",
  danger: "depot-status border-depot-danger/30 bg-depot-danger-soft text-depot-danger",
  muted: "depot-status border-border bg-muted text-muted-foreground",
};

export function StatusPill({
  tone,
  label,
}: {
  tone: keyof typeof STYLES;
  label: string;
}) {
  const Icon =
    tone === "success" ? Check : tone === "pending" ? Clock3 : tone === "warning" ? AlertTriangle : tone === "danger" ? X : Minus;
  return (
    <span className={STYLES[tone]} key={`${tone}-${label}`}>
      <Icon className="h-3.5 w-3.5" aria-hidden />
      {label}
    </span>
  );
}
