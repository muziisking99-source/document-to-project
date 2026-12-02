import { AlertTriangle, Check, Clock3, Minus, X } from "lucide-react";

const TONE_ATTR: Record<string, string> = {
  success: "positive",
  pending: "info",
  warning: "warning",
  danger: "danger",
  muted: "disabled",
};

export function StatusPill({
  tone,
  label,
}: {
  tone: keyof typeof TONE_ATTR;
  label: string;
}) {
  const Icon =
    tone === "success" ? Check : tone === "pending" ? Clock3 : tone === "warning" ? AlertTriangle : tone === "danger" ? X : Minus;
  return (
    <span className={`depot-status${tone === "pending" ? " is-pending-pulse" : ""}`} data-tone={TONE_ATTR[tone]} key={`${tone}-${label}`}>
      <Icon className="h-3.5 w-3.5" aria-hidden />
      {label}
    </span>
  );
}
