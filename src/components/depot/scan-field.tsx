import { useEffect, useRef, type FormEvent } from "react";

import { Input } from "@/components/ui/input";

export function ScanField({
  onScan,
  disabled,
  placeholder = "Scan barcode…",
}: {
  onScan: (code: string) => void;
  disabled?: boolean;
  placeholder?: string;
}) {
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!disabled) ref.current?.focus();
  }, [disabled]);

  function submit(event: FormEvent) {
    event.preventDefault();
    const value = ref.current?.value.trim() ?? "";
    if (!value) return;
    onScan(value);
    if (ref.current) ref.current.value = "";
    ref.current?.focus();
  }

  return (
    <form onSubmit={submit} className="flex gap-2">
      <Input
        ref={ref}
        disabled={disabled}
        placeholder={placeholder}
        className="h-12 flex-1 text-base"
        autoComplete="off"
        inputMode="none"
        aria-label="Barcode scan field"
      />
      <button type="submit" className="sr-only">
        Submit scan
      </button>
    </form>
  );
}
