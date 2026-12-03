import { useEffect, useRef, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type ScanStatus = "idle" | "saving" | "saved" | "retrying" | "error" | "unknown" | "wrong";

export function ScanField({
  onScan,
  disabled,
  placeholder = "Scan barcode…",
  persistStatus,
}: {
  onScan: (code: string) => void | Promise<void> | { ignored?: boolean; unknown?: boolean; wrongItem?: boolean; message?: string } | Promise<{ ignored?: boolean; unknown?: boolean; wrongItem?: boolean; message?: string }>;
  disabled?: boolean;
  placeholder?: string;
  /** Optional external status from parent (e.g. live persist). */
  persistStatus?: ScanStatus;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<ScanStatus>("idle");
  const [manual, setManual] = useState(false);
  const [detail, setDetail] = useState<string | null>(null);
  const shown = persistStatus ?? status;

  useEffect(() => {
    if (!disabled) ref.current?.focus();
  }, [disabled, status]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const value = ref.current?.value.trim() ?? "";
    if (!value) return;
    setStatus("saving");
    setDetail(null);
    try {
      const result = await onScan(value);
      if (result && typeof result === "object") {
        if (result.ignored) {
          setStatus("idle");
          setDetail("Duplicate ignored");
        } else if (result.unknown || result.wrongItem) {
          setStatus(result.unknown ? "unknown" : "wrong");
          setDetail(result.message ?? (result.unknown ? "Unknown barcode" : "Wrong item"));
          window.setTimeout(() => {
            setStatus("idle");
            setDetail(null);
          }, 2500);
        } else {
          setStatus("saved");
          window.setTimeout(() => setStatus("idle"), 1200);
        }
      } else {
        setStatus("saved");
        window.setTimeout(() => setStatus("idle"), 1200);
      }
    } catch (error) {
      setStatus("error");
      setDetail(error instanceof Error ? error.message : "Scan failed");
      window.setTimeout(() => {
        setStatus("idle");
        setDetail(null);
      }, 2500);
    }
    if (ref.current) ref.current.value = "";
    ref.current?.focus();
  }

  const statusLabel =
    shown === "saving"
      ? "Saving…"
      : shown === "saved"
        ? "Saved"
        : shown === "retrying"
          ? "Retrying…"
          : shown === "error"
            ? detail ?? "Not saved · retry scan"
            : shown === "unknown"
              ? detail ?? "Unknown barcode"
              : shown === "wrong"
                ? detail ?? "Wrong item"
                : detail;

  return (
    <form onSubmit={submit} className="flex flex-col gap-1">
      <div className="flex gap-2">
        <Input
          ref={ref}
          disabled={disabled || shown === "saving"}
          placeholder={placeholder}
          className="h-11 min-h-11 flex-1 text-base"
          autoComplete="off"
          inputMode={manual ? "text" : "none"}
          aria-label="Barcode scan field"
          aria-busy={shown === "saving"}
        />
        <Button type="button" variant="outline" className="h-11 min-h-11 shrink-0" onClick={() => setManual((v) => !v)}>
          {manual ? "Scanner" : "Type"}
        </Button>
        <button type="submit" className="sr-only">
          Submit scan
        </button>
      </div>
      {statusLabel && (
        <p
          key={`${shown}-${statusLabel}`}
          className={`depot-pop text-xs ${
            shown === "error" || shown === "unknown" || shown === "wrong"
              ? "text-depot-danger"
              : shown === "saved"
                ? "text-primary"
                : "text-muted-foreground"
          }`}
          aria-live="polite"
        >
          {statusLabel}
        </p>
      )}
    </form>
  );
}
