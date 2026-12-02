import { useEffect, useRef, useState, type FormEvent } from "react";

import { Input } from "@/components/ui/input";

type ScanStatus = "idle" | "saving" | "saved" | "retrying" | "error";

export function ScanField({
  onScan,
  disabled,
  placeholder = "Scan barcode…",
  persistStatus,
}: {
  onScan: (code: string) => void | Promise<void>;
  disabled?: boolean;
  placeholder?: string;
  /** Optional external status from parent (e.g. live persist). */
  persistStatus?: ScanStatus;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<ScanStatus>("idle");
  const shown = persistStatus ?? status;

  useEffect(() => {
    if (!disabled) ref.current?.focus();
  }, [disabled]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const value = ref.current?.value.trim() ?? "";
    if (!value) return;
    setStatus("saving");
    try {
      await onScan(value);
      setStatus("saved");
      window.setTimeout(() => setStatus("idle"), 1200);
    } catch {
      setStatus("retrying");
      window.setTimeout(() => setStatus("error"), 400);
      window.setTimeout(() => setStatus("idle"), 2500);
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
            ? "Not saved · retry scan"
            : null;

  return (
    <form onSubmit={submit} className="flex flex-col gap-1">
      <div className="flex gap-2">
        <Input
          ref={ref}
          disabled={disabled || shown === "saving"}
          placeholder={placeholder}
          className="h-12 flex-1 text-base"
          autoComplete="off"
          inputMode="none"
          aria-label="Barcode scan field"
          aria-busy={shown === "saving"}
        />
        <button type="submit" className="sr-only">
          Submit scan
        </button>
      </div>
      {statusLabel && (
        <p
          key={shown}
          className={`depot-pop text-xs ${shown === "error" ? "text-depot-danger" : shown === "saved" ? "text-primary" : "text-muted-foreground"}`}
          aria-live="polite"
        >
          {statusLabel}
        </p>
      )}
    </form>
  );
}
