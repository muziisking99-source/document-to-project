import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { useDepotShell } from "@/components/depot/app-shell";
import { StatusPill } from "@/components/depot/status-pill";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAccountingStore } from "@/hooks/use-accounting-store";
import { useDepotAuth } from "@/lib/depot-auth-context";
import { accountingActorFromSession } from "@/lib/depot-accounting/store";
import { uploadPickedFile } from "@/lib/depot-live/storage";
import type { SiteCode } from "@/lib/depot-demo-data";

type Mode = "register" | "capture" | "exceptions";
type CaptureStep = "links" | "lines" | "document" | "review";
type MatchFilter = "all" | "matched" | "exception" | "exception_approved" | "unmatched";
type DraftLine = { description: string; qty: string; unitCost: string };

const MODES: { id: Mode; label: string }[] = [
  { id: "register", label: "1. Register" },
  { id: "capture", label: "2. Capture" },
  { id: "exceptions", label: "3. Exceptions" },
];

const CAPTURE_STEPS: { id: CaptureStep; label: string }[] = [
  { id: "links", label: "PO & GRN" },
  { id: "lines", label: "Lines" },
  { id: "document", label: "Document" },
  { id: "review", label: "Review & submit" },
];

export function AccountingInvoicesPage() {
  const session = useDepotAuth();
  const { siteScope } = useDepotShell();
  const store = useAccountingStore();
  const actor = accountingActorFromSession(session);
  const site: SiteCode = siteScope === "ALL" ? (session.profile.siteCode ?? "EL") : siteScope;
  const canManage = session.role === "owner" || session.role === "finance";

  const [mode, setMode] = useState<Mode>("register");
  const [matchFilter, setMatchFilter] = useState<MatchFilter>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [exceptionReason, setExceptionReason] = useState("");

  const [captureStep, setCaptureStep] = useState<CaptureStep>("links");
  const [number, setNumber] = useState(`INV-${Date.now().toString().slice(-5)}`);
  const [invoiceDate, setInvoiceDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [supplierId, setSupplierId] = useState(store.suppliers.find((s) => s.status === "active")?.id ?? "");
  const [poId, setPoId] = useState("");
  const [grnId, setGrnId] = useState("");
  const [attachmentPath, setAttachmentPath] = useState<string | null>(null);
  const [attachmentName, setAttachmentName] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [lines, setLines] = useState<DraftLine[]>([{ description: "", qty: "", unitCost: "" }]);

  const invoices = store.invoices.filter((i) => siteScope === "ALL" || i.site === siteScope);
  const filtered = invoices.filter((i) => (matchFilter === "all" ? true : i.matchStatus === matchFilter));
  const selected = invoices.find((i) => i.id === selectedId) ?? null;
  const exceptions = invoices.filter((i) => i.matchStatus === "exception");

  const summary = useMemo(
    () => ({
      total: invoices.length,
      matched: invoices.filter((i) => i.matchStatus === "matched" || i.matchStatus === "exception_approved").length,
      exceptions: exceptions.length,
      payable: invoices
        .filter((i) => i.matchStatus === "matched" || i.matchStatus === "exception_approved")
        .reduce((s, i) => s + i.total, 0),
    }),
    [invoices, exceptions.length],
  );

  const filteredPos = useMemo(
    () =>
      store.purchaseOrders.filter(
        (p) =>
          (siteScope === "ALL" || p.site === siteScope) &&
          (!supplierId || p.supplierId === supplierId) &&
          p.status === "approved",
      ),
    [store.purchaseOrders, siteScope, supplierId],
  );

  const filteredGrns = useMemo(
    () =>
      store.grns.filter((g) => {
        if (siteScope !== "ALL" && g.site !== siteScope) return false;
        if (!supplierId) return true;
        const supplier = store.suppliers.find((s) => s.id === supplierId);
        return !supplier || g.supplierName === supplier.name;
      }),
    [store.grns, store.suppliers, siteScope, supplierId],
  );

  const selectedPo = store.purchaseOrders.find((p) => p.id === poId) ?? null;
  const selectedGrn = store.grns.find((g) => g.id === grnId) ?? null;

  const draftTotals = useMemo(() => {
    let subtotal = 0;
    let invalid = false;
    const built: { description: string; qty: number; unitCost: number }[] = [];
    for (const line of lines) {
      const qty = Number(line.qty);
      const unitCost = Number(line.unitCost);
      if (!line.description.trim() || !(qty > 0) || unitCost < 0 || Number.isNaN(unitCost)) {
        invalid = true;
        continue;
      }
      subtotal += qty * unitCost;
      built.push({ description: line.description.trim(), qty, unitCost });
    }
    const vat = subtotal * 0.15;
    return { subtotal, vat, total: subtotal + vat, built, invalid: invalid || built.length === 0 };
  }, [lines]);

  useEffect(() => {
    if (!selectedId && filtered[0]) setSelectedId(filtered[0].id);
  }, [filtered, selectedId]);

  function matchTone(status: string) {
    if (status === "matched" || status === "exception_approved") return "success" as const;
    if (status === "exception") return "warning" as const;
    return "muted" as const;
  }

  function resetCapture() {
    setCaptureStep("links");
    setNumber(`INV-${Date.now().toString().slice(-5)}`);
    setInvoiceDate(new Date().toISOString().slice(0, 10));
    setPoId("");
    setGrnId("");
    setAttachmentPath(null);
    setAttachmentName(null);
    setLines([{ description: "", qty: "", unitCost: "" }]);
  }

  function fillLinesFromPo() {
    if (!selectedPo) {
      toast.error("Select a PO first");
      return;
    }
    setLines(
      selectedPo.lines.map((l) => ({
        description: l.description,
        qty: String(l.qtyOrdered),
        unitCost: String(l.unitCost),
      })),
    );
    toast.message("Lines filled from PO — adjust to match the invoice");
  }

  async function onPickFile(file: File | null) {
    if (!file) return;
    setUploading(true);
    try {
      const path = await uploadPickedFile(site, "invoices", file);
      setAttachmentPath(path);
      setAttachmentName(file.name);
      toast.success("Attachment uploaded");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  }

  function capture() {
    try {
      if (!canManage) throw new Error("Only Owner or Finance can capture invoices.");
      if (!supplierId) throw new Error("Select a supplier.");
      if (!poId) throw new Error("Select an approved PO.");
      if (!grnId) throw new Error("Select a GRN.");
      if (draftTotals.invalid) throw new Error("Add at least one valid line.");
      const inv = store.createInvoice(actor, {
        site,
        supplierId,
        poId,
        grnId,
        number: number.trim(),
        invoiceDate,
        lines: draftTotals.built,
        ...(attachmentPath ? { attachmentPath } : {}),
      });
      setSelectedId(inv.id);
      setMatchFilter(inv.matchStatus === "exception" ? "exception" : "all");
      setMode(inv.matchStatus === "exception" ? "exceptions" : "register");
      resetCapture();
      toast.success(
        inv.matchStatus === "matched"
          ? `Captured ${inv.number} · matched · payable`
          : `Captured ${inv.number} · match exception`,
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Capture failed");
    }
  }

  function approveException(invoiceId: string) {
    try {
      store.approveInvoiceException(actor, invoiceId, exceptionReason);
      setExceptionReason("");
      toast.success("Exception approved · invoice payable");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Approval failed");
    }
  }

  return (
    <div className="depot-stagger space-y-4 pb-28">
      <section className="glass-panel rounded-xl p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold tracking-tight">Accounting · Invoices</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Three-way match: PO · GRN · invoice. Payable only when matched or an exception is approved.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-sm">
            <StatusPill tone="muted" label={`${summary.total} invoices`} />
            <StatusPill tone="success" label={`${summary.matched} payable`} />
            <StatusPill
              tone={summary.exceptions ? "warning" : "muted"}
              label={`${summary.exceptions} exceptions`}
            />
          </div>
        </div>

        <ol className="mt-4 flex flex-wrap gap-2">
          {MODES.map((m) => (
            <li key={m.id}>
              <button
                type="button"
                className={`inline-flex rounded-full border px-3 py-1 text-xs font-medium ${
                  mode === m.id
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border/60 text-muted-foreground hover:border-border hover:text-foreground"
                }`}
                onClick={() => setMode(m.id)}
              >
                {m.label}
                {m.id === "exceptions" && exceptions.length > 0 ? ` (${exceptions.length})` : ""}
              </button>
            </li>
          ))}
        </ol>
      </section>

      {mode === "register" && (
        <div className="grid gap-4 lg:grid-cols-[1fr_1.2fr]">
          <section className="glass-table rounded-xl p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">
                Invoice register · {siteScope === "ALL" ? "all sites" : site}
              </h2>
              {canManage && (
                <Button type="button" size="sm" onClick={() => setMode("capture")}>
                  Capture invoice
                </Button>
              )}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {(
                [
                  ["all", "All"],
                  ["matched", "Matched"],
                  ["exception", "Exception"],
                  ["exception_approved", "Exception OK"],
                  ["unmatched", "Unmatched"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  className={`rounded-full border px-3 py-1 text-xs ${
                    matchFilter === id
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border text-muted-foreground"
                  }`}
                  onClick={() => setMatchFilter(id)}
                >
                  {label}
                </button>
              ))}
            </div>
            <ul className="mt-3 max-h-[520px] space-y-2 overflow-auto">
              {filtered.map((inv) => {
                const supplier = store.suppliers.find((s) => s.id === inv.supplierId);
                return (
                  <li key={inv.id}>
                    <button
                      type="button"
                      className={`w-full rounded-lg border px-3 py-3 text-left text-sm ${
                        selected?.id === inv.id
                          ? "border-primary bg-primary/10"
                          : "border-border hover:border-primary/40"
                      }`}
                      onClick={() => setSelectedId(inv.id)}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium">{inv.number}</span>
                        <StatusPill tone={matchTone(inv.matchStatus)} label={inv.matchStatus.replaceAll("_", " ")} />
                      </div>
                      <p className="mt-1 text-muted-foreground">
                        {supplier?.name ?? "Supplier"} · {inv.site} · R {inv.total.toFixed(2)}
                      </p>
                    </button>
                  </li>
                );
              })}
              {filtered.length === 0 && (
                <p className="px-1 py-4 text-sm text-muted-foreground">No invoices for this filter.</p>
              )}
            </ul>
          </section>

          <section className="glass-panel depot-panel-in rounded-xl p-4">
            {!selected ? (
              <p className="text-sm text-muted-foreground">Select an invoice to review the three-way match.</p>
            ) : (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold">{selected.number}</h2>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {store.suppliers.find((s) => s.id === selected.supplierId)?.name ?? "Supplier"} ·{" "}
                      {selected.site} · {selected.invoiceDate}
                    </p>
                  </div>
                  <StatusPill
                    tone={matchTone(selected.matchStatus)}
                    label={selected.matchStatus.replaceAll("_", " ")}
                  />
                </div>

                <dl className="mt-4 grid gap-2 text-sm sm:grid-cols-3">
                  <div className="rounded-lg border border-border/70 px-3 py-2">
                    <dt className="text-xs uppercase text-muted-foreground">Subtotal</dt>
                    <dd className="font-medium">R {selected.subtotal.toFixed(2)}</dd>
                  </div>
                  <div className="rounded-lg border border-border/70 px-3 py-2">
                    <dt className="text-xs uppercase text-muted-foreground">VAT</dt>
                    <dd className="font-medium">R {selected.vatAmount.toFixed(2)}</dd>
                  </div>
                  <div className="rounded-lg border border-border/70 px-3 py-2">
                    <dt className="text-xs uppercase text-muted-foreground">Total</dt>
                    <dd className="font-medium">R {selected.total.toFixed(2)}</dd>
                  </div>
                </dl>

                <p className="mt-3 text-sm text-muted-foreground">
                  PO {store.purchaseOrders.find((p) => p.id === selected.poId)?.number ?? selected.poId ?? "—"} · GRN{" "}
                  {store.grns.find((g) => g.id === selected.grnId)?.number ?? selected.grnId ?? "—"}
                  {selected.attachmentPath ? ` · ${selected.attachmentPath}` : " · no attachment"}
                </p>

                <h3 className="mt-4 text-xs font-bold uppercase text-muted-foreground">Lines vs PO / GRN</h3>
                <ul className="mt-2 space-y-2 text-sm">
                  {selected.lines.map((line) => {
                    const ok = line.qty === line.poQty && line.qty === line.grnQty;
                    return (
                      <li
                        key={line.id}
                        className={`rounded-lg border px-3 py-2 ${
                          ok ? "border-border/70" : "border-depot-warning/40 bg-depot-warning-soft"
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-medium">{line.description}</span>
                          <span>
                            inv {line.qty} × R {line.unitCost.toFixed(2)}
                          </span>
                        </div>
                        <p className="mt-1 text-muted-foreground">
                          PO qty {line.poQty} · GRN qty {line.grnQty}
                          {!ok ? " · mismatch" : ""}
                        </p>
                      </li>
                    );
                  })}
                </ul>

                {selected.exceptionReason && (
                  <p className="mt-4 text-sm text-depot-warning">{selected.exceptionReason}</p>
                )}

                {selected.matchStatus === "exception" && canManage && (
                  <div className="mt-4 space-y-2 rounded-xl border border-depot-warning/30 bg-depot-warning-soft p-3">
                    <label className="block">
                      <span className="depot-field-label">Approve exception reason</span>
                      <Input
                        value={exceptionReason}
                        onChange={(e) => setExceptionReason(e.target.value)}
                        placeholder="Required before invoice is payable"
                      />
                    </label>
                    <Button type="button" onClick={() => approveException(selected.id)}>
                      Approve exception
                    </Button>
                  </div>
                )}

                {(selected.matchStatus === "matched" || selected.matchStatus === "exception_approved") && (
                  <p className="mt-4 rounded-xl border border-border/70 bg-muted/30 p-3 text-sm text-muted-foreground">
                    Payable — can be included on a payment run.
                  </p>
                )}
              </>
            )}
          </section>
        </div>
      )}

      {mode === "capture" && (
        <>
          {!canManage ? (
            <section className="glass-panel rounded-xl p-4 text-sm text-muted-foreground">
              Only Owner and Finance can capture supplier invoices.
            </section>
          ) : (
            <>
              <ol className="flex flex-wrap gap-2 px-1">
                {CAPTURE_STEPS.map((s) => {
                  const active = s.id === captureStep;
                  const doneIdx = CAPTURE_STEPS.findIndex((x) => x.id === captureStep);
                  const thisIdx = CAPTURE_STEPS.findIndex((x) => x.id === s.id);
                  const passed = thisIdx < doneIdx;
                  return (
                    <li key={s.id}>
                      <span
                        className={`inline-flex rounded-full border px-3 py-1 text-xs font-medium ${
                          active
                            ? "border-primary bg-primary/10 text-primary"
                            : passed
                              ? "border-border bg-muted/60 text-foreground"
                              : "border-border/60 text-muted-foreground"
                        }`}
                      >
                        {s.label}
                      </span>
                    </li>
                  );
                })}
              </ol>

              {captureStep === "links" && (
                <section className="glass-panel rounded-xl p-4">
                  <h2 className="text-sm font-semibold">Link supplier, PO and GRN · {site}</h2>
                  <p className="mt-2 text-sm text-muted-foreground">
                    Three-way match needs an approved PO and a goods received note for the same supplier.
                  </p>
                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    <label>
                      <span className="depot-field-label">Invoice number</span>
                      <Input value={number} onChange={(e) => setNumber(e.target.value)} />
                    </label>
                    <label>
                      <span className="depot-field-label">Invoice date</span>
                      <Input type="date" value={invoiceDate} onChange={(e) => setInvoiceDate(e.target.value)} />
                    </label>
                    <label>
                      <span className="depot-field-label">Supplier</span>
                      <select
                        className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                        value={supplierId}
                        onChange={(e) => {
                          setSupplierId(e.target.value);
                          setPoId("");
                          setGrnId("");
                        }}
                      >
                        <option value="">Select supplier</option>
                        {store.suppliers
                          .filter((s) => s.status === "active")
                          .map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                      </select>
                    </label>
                    <label>
                      <span className="depot-field-label">Approved PO</span>
                      <select
                        className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                        value={poId}
                        onChange={(e) => setPoId(e.target.value)}
                      >
                        <option value="">Select PO</option>
                        {filteredPos.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.number} · {p.lines.length} lines
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="sm:col-span-2">
                      <span className="depot-field-label">GRN</span>
                      <select
                        className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                        value={grnId}
                        onChange={(e) => setGrnId(e.target.value)}
                      >
                        <option value="">Select GRN</option>
                        {filteredGrns.map((g) => (
                          <option key={g.id} value={g.id}>
                            {g.number} · {g.supplierName}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  {filteredPos.length === 0 && (
                    <p className="mt-3 text-sm text-muted-foreground">
                      No approved POs for this supplier/site yet.
                    </p>
                  )}
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Button type="button" variant="outline" onClick={() => setMode("register")}>
                      Cancel
                    </Button>
                    <Button
                      type="button"
                      disabled={!number.trim() || !supplierId || !poId || !grnId}
                      onClick={() => {
                        if (selectedPo && lines.length === 1 && !lines[0]?.description) fillLinesFromPo();
                        setCaptureStep("lines");
                      }}
                    >
                      Continue to lines
                    </Button>
                  </div>
                </section>
              )}

              {captureStep === "lines" && (
                <section className="glass-panel depot-panel-in rounded-xl p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 className="text-lg font-semibold">Invoice lines</h2>
                      <p className="mt-1 text-sm text-muted-foreground">
                        Descriptions should align with PO/GRN so the match can succeed.
                      </p>
                    </div>
                    <Button type="button" variant="outline" onClick={fillLinesFromPo}>
                      Fill from PO
                    </Button>
                  </div>

                  {(selectedPo || selectedGrn) && (
                    <div className="mt-3 grid gap-2 text-xs text-muted-foreground sm:grid-cols-2">
                      {selectedPo && (
                        <p>
                          PO {selectedPo.number}:{" "}
                          {selectedPo.lines.map((l) => `${l.description} (${l.qtyOrdered})`).join("; ")}
                        </p>
                      )}
                      {selectedGrn && (
                        <p>
                          GRN {selectedGrn.number}:{" "}
                          {selectedGrn.lines.map((l) => `${l.description} (${l.qty})`).join("; ")}
                        </p>
                      )}
                    </div>
                  )}

                  <div className="mt-4 space-y-2">
                    {lines.map((line, index) => (
                      <div key={index} className="grid gap-2 sm:grid-cols-[1.4fr_0.6fr_0.6fr_auto]">
                        <Input
                          placeholder="Description"
                          value={line.description}
                          onChange={(e) =>
                            setLines((prev) =>
                              prev.map((l, i) => (i === index ? { ...l, description: e.target.value } : l)),
                            )
                          }
                        />
                        <Input
                          type="number"
                          placeholder="Qty"
                          value={line.qty}
                          onChange={(e) =>
                            setLines((prev) =>
                              prev.map((l, i) => (i === index ? { ...l, qty: e.target.value } : l)),
                            )
                          }
                        />
                        <Input
                          type="number"
                          placeholder="Unit cost"
                          value={line.unitCost}
                          onChange={(e) =>
                            setLines((prev) =>
                              prev.map((l, i) => (i === index ? { ...l, unitCost: e.target.value } : l)),
                            )
                          }
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          disabled={lines.length === 1}
                          onClick={() => setLines((prev) => prev.filter((_, i) => i !== index))}
                        >
                          Remove
                        </Button>
                      </div>
                    ))}
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setLines((prev) => [...prev, { description: "", qty: "", unitCost: "" }])}
                    >
                      Add line
                    </Button>
                    <Button type="button" variant="outline" onClick={() => setCaptureStep("links")}>
                      Back
                    </Button>
                    <Button
                      type="button"
                      disabled={draftTotals.invalid}
                      onClick={() => setCaptureStep("document")}
                    >
                      Continue to document
                    </Button>
                  </div>
                </section>
              )}

              {captureStep === "document" && (
                <section className="glass-panel depot-panel-in rounded-xl p-4">
                  <h2 className="text-sm font-semibold">Attach the supplier invoice</h2>
                  <p className="mt-2 text-sm text-muted-foreground">
                    PDF or photo for audit. You can skip, but attachments strengthen the trail.
                  </p>
                  <label className="mt-4 inline-flex cursor-pointer items-center rounded-md border border-border px-3 py-2 text-sm">
                    {uploading ? "Uploading…" : attachmentPath ? "Replace document" : "Attach invoice PDF"}
                    <input
                      type="file"
                      accept="application/pdf,image/*"
                      className="hidden"
                      onChange={(e) => void onPickFile(e.target.files?.[0] ?? null)}
                    />
                  </label>
                  {attachmentPath && (
                    <p className="mt-2 text-sm text-muted-foreground">
                      {attachmentName ?? attachmentPath}
                    </p>
                  )}
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Button type="button" variant="outline" onClick={() => setCaptureStep("lines")}>
                      Back
                    </Button>
                    <Button type="button" onClick={() => setCaptureStep("review")}>
                      {attachmentPath ? "Review invoice" : "Skip for now · review"}
                    </Button>
                  </div>
                </section>
              )}

              {captureStep === "review" && (
                <section className="glass-panel depot-panel-in rounded-xl p-4">
                  <h2 className="text-lg font-semibold">Review &amp; submit</h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {store.suppliers.find((s) => s.id === supplierId)?.name} · {number} · {invoiceDate}
                  </p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    PO {selectedPo?.number ?? poId} · GRN {selectedGrn?.number ?? grnId}
                    {attachmentName ? ` · ${attachmentName}` : " · no attachment"}
                  </p>

                  <ul className="mt-4 space-y-2 text-sm">
                    {draftTotals.built.map((line, i) => (
                      <li
                        key={`${line.description}-${i}`}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 px-3 py-2"
                      >
                        <span>{line.description}</span>
                        <span className="text-muted-foreground">
                          {line.qty} × R {line.unitCost.toFixed(2)}
                        </span>
                      </li>
                    ))}
                  </ul>

                  <dl className="mt-4 space-y-1 text-sm">
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">Subtotal</dt>
                      <dd>R {draftTotals.subtotal.toFixed(2)}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">VAT (15%)</dt>
                      <dd>R {draftTotals.vat.toFixed(2)}</dd>
                    </div>
                    <div className="flex justify-between gap-2 font-semibold">
                      <dt>Total</dt>
                      <dd>R {draftTotals.total.toFixed(2)}</dd>
                    </div>
                  </dl>

                  <div className="mt-4 flex flex-wrap gap-2">
                    <Button type="button" variant="outline" onClick={() => setCaptureStep("document")}>
                      Back
                    </Button>
                    <Button type="button" onClick={capture}>
                      Capture invoice
                    </Button>
                  </div>
                </section>
              )}
            </>
          )}
        </>
      )}

      {mode === "exceptions" && (
        <div className="grid gap-4 lg:grid-cols-[1fr_1.2fr]">
          <section className="glass-table rounded-xl p-4">
            <h2 className="text-sm font-semibold">Match exceptions</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Qty or price differs from PO/GRN. Approve with a reason to make the invoice payable.
            </p>
            <ul className="mt-3 max-h-[480px] space-y-2 overflow-auto">
              {exceptions.map((inv) => {
                const supplier = store.suppliers.find((s) => s.id === inv.supplierId);
                return (
                  <li key={inv.id}>
                    <button
                      type="button"
                      className={`w-full rounded-lg border px-3 py-3 text-left text-sm ${
                        selected?.id === inv.id ? "border-primary bg-primary/10" : "border-border"
                      }`}
                      onClick={() => {
                        setSelectedId(inv.id);
                        setExceptionReason("");
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium">{inv.number}</span>
                        <StatusPill tone="warning" label="exception" />
                      </div>
                      <p className="mt-1 text-muted-foreground">
                        {supplier?.name ?? "Supplier"} · R {inv.total.toFixed(2)}
                      </p>
                    </button>
                  </li>
                );
              })}
              {exceptions.length === 0 && (
                <p className="px-1 py-4 text-sm text-muted-foreground">No open match exceptions.</p>
              )}
            </ul>
          </section>

          <section className="glass-panel rounded-xl p-4">
            {!selected || selected.matchStatus !== "exception" ? (
              <p className="text-sm text-muted-foreground">Select an exception to review lines and approve.</p>
            ) : (
              <div className="space-y-4">
                <div>
                  <h2 className="text-lg font-semibold">{selected.number}</h2>
                  <p className="mt-1 text-sm text-depot-warning">{selected.exceptionReason}</p>
                </div>
                <ul className="space-y-2 text-sm">
                  {selected.lines.map((line) => (
                    <li key={line.id} className="rounded-lg border border-border/70 px-3 py-2">
                      <p className="font-medium">{line.description}</p>
                      <p className="text-muted-foreground">
                        Invoice {line.qty} @ R{line.unitCost.toFixed(2)} · PO {line.poQty} · GRN {line.grnQty}
                      </p>
                    </li>
                  ))}
                </ul>
                {canManage ? (
                  <>
                    <label className="block">
                      <span className="depot-field-label">Approval reason</span>
                      <Input
                        value={exceptionReason}
                        onChange={(e) => setExceptionReason(e.target.value)}
                        placeholder="e.g. Agreed short delivery credit on next invoice"
                      />
                    </label>
                    <Button type="button" onClick={() => approveException(selected.id)}>
                      Approve exception · make payable
                    </Button>
                  </>
                ) : (
                  <p className="text-sm text-muted-foreground">Only Owner or Finance can approve exceptions.</p>
                )}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
