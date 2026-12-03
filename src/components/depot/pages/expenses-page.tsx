import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { useDepotShell } from "@/components/depot/app-shell";
import { StatusPill } from "@/components/depot/status-pill";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAccountingStore } from "@/hooks/use-accounting-store";
import { useDepotAuth } from "@/lib/depot-auth-context";
import { accountingActorFromSession } from "@/lib/depot-accounting/store";
import type { SiteCode } from "@/lib/depot-demo-data";
import { uploadPickedFile } from "@/lib/depot-live/storage";

const CATEGORIES = ["Fuel", "Rent", "Wages", "Logistics", "Utilities", "Maintenance", "Other"];

type Mode = "register" | "capture" | "overview";
type CaptureStep = "details" | "document" | "review";
type StatusFilter = "all" | "pending" | "approved" | "paid";

const MODES: { id: Mode; label: string }[] = [
  { id: "register", label: "1. Register" },
  { id: "capture", label: "2. Capture" },
  { id: "overview", label: "3. Overview" },
];

const CAPTURE_STEPS: { id: CaptureStep; label: string }[] = [
  { id: "details", label: "Details" },
  { id: "document", label: "Document" },
  { id: "review", label: "Review & submit" },
];

function splitVat(amountInclVat: number, vatRate = 0.15) {
  const total = Number.isFinite(amountInclVat) ? amountInclVat : 0;
  const subtotal = Math.round((total / (1 + vatRate)) * 100) / 100;
  const vatAmount = Math.round((total - subtotal) * 100) / 100;
  return { total, subtotal, vatAmount, vatRate };
}

export function ExpensesPage() {
  const session = useDepotAuth();
  const { siteScope, role } = useDepotShell();
  const store = useAccountingStore();
  const actor = accountingActorFromSession(session);
  const site: SiteCode = siteScope === "ALL" ? (session.profile.siteCode ?? "EL") : siteScope;
  const fileRef = useRef<HTMLInputElement>(null);

  const canCapture = role === "owner" || role === "finance" || role === "site_admin";
  const canApprovePay = role === "owner" || role === "finance";

  const [mode, setMode] = useState<Mode>("register");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [captureStep, setCaptureStep] = useState<CaptureStep>("details");
  const [category, setCategory] = useState("Fuel");
  const [description, setDescription] = useState("");
  const [supplierName, setSupplierName] = useState("");
  const [amount, setAmount] = useState("");
  const [expenseDate, setExpenseDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [attachmentPath, setAttachmentPath] = useState<string | null>(null);
  const [attachmentName, setAttachmentName] = useState<string | null>(null);

  const rows = store.expenses.filter((e) => siteScope === "ALL" || e.site === siteScope);
  const filtered = rows.filter((e) => (statusFilter === "all" ? true : e.status === statusFilter));
  const selected = rows.find((e) => e.id === selectedId) ?? null;

  const summary = useMemo(() => {
    const pending = rows.filter((e) => e.status === "pending");
    const approved = rows.filter((e) => e.status === "approved");
    const paid = rows.filter((e) => e.status === "paid");
    return {
      pending: pending.length,
      approved: approved.length,
      paid: paid.length,
      pendingTotal: pending.reduce((s, e) => s + e.total, 0),
      approvedTotal: approved.reduce((s, e) => s + e.total, 0),
      paidTotal: paid.reduce((s, e) => s + e.total, 0),
      monthSpend: rows
        .filter((e) => e.status !== "cancelled" && e.periodMonth === Number(expenseDate.slice(5, 7)) && e.periodYear === Number(expenseDate.slice(0, 4)))
        .reduce((s, e) => s + e.total, 0),
    };
  }, [rows, expenseDate]);

  const draftVat = useMemo(() => splitVat(Number(amount) || 0), [amount]);

  const categorySpend = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of rows.filter((r) => r.status !== "cancelled")) {
      map.set(e.category, (map.get(e.category) ?? 0) + e.total);
    }
    return CATEGORIES.map((c) => ({
      category: c,
      spent: map.get(c) ?? 0,
      budget:
        store.budgets
          .filter((b) => (siteScope === "ALL" || b.site === siteScope) && b.category.toLowerCase().includes(c.toLowerCase()))
          .reduce((s, b) => s + b.amount, 0) ||
        store.budgets
          .filter((b) => (siteScope === "ALL" || b.site === siteScope) && b.category.toLowerCase().includes("expense"))
          .reduce((s, b) => s + b.amount, 0) / CATEGORIES.length,
    }));
  }, [rows, store.budgets, siteScope]);

  useEffect(() => {
    if (!selectedId && filtered[0]) setSelectedId(filtered[0].id);
  }, [filtered, selectedId]);

  function resetCapture() {
    setCaptureStep("details");
    setCategory("Fuel");
    setDescription("");
    setSupplierName("");
    setAmount("");
    setExpenseDate(new Date().toISOString().slice(0, 10));
    setAttachmentPath(null);
    setAttachmentName(null);
  }

  function detailsValid() {
    if (!description.trim() && !category) return false;
    if (!(Number(amount) > 0)) return false;
    if (!expenseDate) return false;
    return true;
  }

  async function onPickFile(file: File | null) {
    if (!file) return;
    try {
      const path = await uploadPickedFile(site, "expenses", file);
      setAttachmentPath(path);
      setAttachmentName(file.name);
      toast.success("Document attached");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Upload failed");
    }
  }

  function submitExpense() {
    try {
      if (!detailsValid()) throw new Error("Fill date, description and amount first.");
      const exp = store.createExpense(actor, {
        site,
        expenseDate,
        category,
        description: description.trim() || category,
        supplierName: supplierName.trim() || undefined,
        amountInclVat: Number(amount),
        attachmentPath: attachmentPath ?? undefined,
      });
      setSelectedId(exp.id);
      setStatusFilter("pending");
      setMode("register");
      resetCapture();
      toast.success(`Captured ${exp.number} · waiting for approval`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save expense");
    }
  }

  function statusTone(status: string) {
    if (status === "paid") return "success" as const;
    if (status === "approved") return "pending" as const;
    if (status === "pending") return "warning" as const;
    if (status === "cancelled") return "danger" as const;
    return "muted" as const;
  }

  return (
    <div className="depot-stagger space-y-4 pb-28">
      <section className="glass-panel rounded-xl p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold tracking-tight">Expenses</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Capture with a receipt, approve, then mark paid — period locks still apply.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-sm">
            <StatusPill tone={summary.pending ? "warning" : "muted"} label={`${summary.pending} pending`} />
            <StatusPill tone="pending" label={`${summary.approved} to pay`} />
            <StatusPill tone="success" label={`R ${summary.paidTotal.toFixed(0)} paid`} />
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
                Expense register · {siteScope === "ALL" ? "all sites" : site}
              </h2>
              {canCapture && (
                <Button type="button" size="sm" onClick={() => setMode("capture")}>
                  Capture expense
                </Button>
              )}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {(
                [
                  ["all", "All"],
                  ["pending", "Pending"],
                  ["approved", "Approved"],
                  ["paid", "Paid"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  className={`rounded-full border px-3 py-1 text-xs ${
                    statusFilter === id
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border text-muted-foreground"
                  }`}
                  onClick={() => setStatusFilter(id)}
                >
                  {label}
                </button>
              ))}
            </div>
            <ul className="mt-3 max-h-[520px] space-y-2 overflow-auto">
              {filtered.map((row) => (
                <li key={row.id}>
                  <button
                    type="button"
                    className={`w-full rounded-lg border px-3 py-3 text-left text-sm ${
                      selected?.id === row.id ? "border-primary bg-primary/10" : "border-border hover:border-primary/40"
                    }`}
                    onClick={() => setSelectedId(row.id)}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium">{row.number}</span>
                      <StatusPill tone={statusTone(row.status)} label={row.status} />
                    </div>
                    <p className="mt-1 text-muted-foreground">
                      {row.category} · {row.expenseDate} · R {row.total.toFixed(2)}
                    </p>
                  </button>
                </li>
              ))}
              {filtered.length === 0 && (
                <p className="px-1 py-4 text-sm text-muted-foreground">
                  No {statusFilter === "all" ? "" : `${statusFilter} `}expenses yet.
                  {canCapture ? " Capture one to start the register." : ""}
                </p>
              )}
            </ul>
          </section>

          <section className="glass-panel depot-panel-in rounded-xl p-4">
            {!selected ? (
              <p className="text-sm text-muted-foreground">Select an expense to review VAT, documents and payment.</p>
            ) : (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold">{selected.number}</h2>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {selected.category} · {selected.site} · {selected.expenseDate}
                    </p>
                  </div>
                  <StatusPill tone={statusTone(selected.status)} label={selected.status} />
                </div>

                <p className="mt-4 text-sm">{selected.description}</p>
                {selected.supplierName && (
                  <p className="mt-1 text-sm text-muted-foreground">Payee · {selected.supplierName}</p>
                )}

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

                <div className="mt-4 rounded-lg border border-border/70 px-3 py-2 text-sm">
                  <p className="text-xs uppercase text-muted-foreground">Supporting document</p>
                  <p className="mt-1">
                    {selected.attachmentPath ? selected.attachmentPath : "No document attached"}
                  </p>
                </div>

                {selected.status === "pending" && (
                  <div className="mt-4 space-y-2 rounded-xl border border-border/70 p-3">
                    <p className="text-sm text-muted-foreground">
                      Owner or Finance approve (not the person who captured it), then mark paid when settled.
                    </p>
                    {canApprovePay ? (
                      <Button
                        type="button"
                        onClick={() => {
                          try {
                            store.approveExpense(actor, selected.id);
                            toast.success("Expense approved");
                          } catch (error) {
                            toast.error(error instanceof Error ? error.message : "Approval failed");
                          }
                        }}
                      >
                        Approve expense
                      </Button>
                    ) : (
                      <p className="text-sm text-muted-foreground">Waiting for Owner or Finance approval.</p>
                    )}
                  </div>
                )}

                {selected.status === "approved" && (
                  <div className="mt-4 space-y-2 rounded-xl border border-primary/30 bg-primary/5 p-3">
                    <p className="text-sm">Approved and ready to pay.</p>
                    {canApprovePay && (
                      <Button
                        type="button"
                        onClick={() => {
                          try {
                            store.markExpensePaid(actor, selected.id);
                            toast.success("Marked paid");
                          } catch (error) {
                            toast.error(error instanceof Error ? error.message : "Could not mark paid");
                          }
                        }}
                      >
                        Mark paid
                      </Button>
                    )}
                  </div>
                )}

                {selected.status === "paid" && (
                  <div className="mt-4 rounded-xl border border-border/70 bg-muted/30 p-3 text-sm text-muted-foreground">
                    Paid and closed for this period.
                  </div>
                )}
              </>
            )}
          </section>
        </div>
      )}

      {mode === "capture" && (
        <>
          {!canCapture ? (
            <section className="glass-panel rounded-xl p-4 text-sm text-muted-foreground">
              Only Owner, Finance or Site Admin can capture expenses.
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

              {captureStep === "details" && (
                <section className="glass-panel rounded-xl p-4">
                  <h2 className="text-sm font-semibold">What was spent? · {site}</h2>
                  <p className="mt-2 text-sm text-muted-foreground">
                    Amount is inclusive of VAT. The register will show the VAT split automatically.
                  </p>
                  <div className="mt-4 grid gap-3 md:grid-cols-2">
                    <label className="space-y-1 text-sm">
                      <span className="depot-field-label">Date</span>
                      <Input type="date" value={expenseDate} onChange={(e) => setExpenseDate(e.target.value)} />
                    </label>
                    <label className="space-y-1 text-sm">
                      <span className="depot-field-label">Category</span>
                      <select
                        className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                        value={category}
                        onChange={(e) => setCategory(e.target.value)}
                      >
                        {CATEGORIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="space-y-1 text-sm md:col-span-2">
                      <span className="depot-field-label">Description</span>
                      <Input
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                        placeholder="e.g. Delivery van fuel · week 1"
                      />
                    </label>
                    <label className="space-y-1 text-sm">
                      <span className="depot-field-label">Supplier / payee</span>
                      <Input
                        value={supplierName}
                        onChange={(e) => setSupplierName(e.target.value)}
                        placeholder="Optional"
                      />
                    </label>
                    <label className="space-y-1 text-sm">
                      <span className="depot-field-label">Amount incl. VAT (R)</span>
                      <Input
                        type="number"
                        step="0.01"
                        min={0}
                        value={amount}
                        onChange={(e) => setAmount(e.target.value)}
                        placeholder="0.00"
                      />
                    </label>
                  </div>
                  {Number(amount) > 0 && (
                    <p className="mt-3 text-sm text-muted-foreground">
                      Ex VAT R {draftVat.subtotal.toFixed(2)} · VAT R {draftVat.vatAmount.toFixed(2)} · Total R{" "}
                      {draftVat.total.toFixed(2)}
                    </p>
                  )}
                  <div className="mt-4">
                    <Button type="button" disabled={!detailsValid()} onClick={() => setCaptureStep("document")}>
                      Continue to document
                    </Button>
                  </div>
                </section>
              )}

              {captureStep === "document" && (
                <section className="glass-panel depot-panel-in rounded-xl p-4">
                  <h2 className="text-sm font-semibold">Attach the receipt or invoice</h2>
                  <p className="mt-2 text-sm text-muted-foreground">
                    Photo or PDF of the supporting document. You can continue without one, but audit is stronger
                    with an attachment.
                  </p>
                  <input
                    ref={fileRef}
                    type="file"
                    className="hidden"
                    accept="image/*,.pdf"
                    onChange={(e) => onPickFile(e.target.files?.[0] ?? null)}
                  />
                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    <Button type="button" variant="outline" onClick={() => fileRef.current?.click()}>
                      {attachmentPath ? "Replace document" : "Attach document"}
                    </Button>
                    {attachmentPath && (
                      <StatusPill tone="success" label={attachmentName ?? "Attached"} />
                    )}
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Button type="button" variant="outline" onClick={() => setCaptureStep("details")}>
                      Back to details
                    </Button>
                    <Button type="button" onClick={() => setCaptureStep("review")}>
                      {attachmentPath ? "Review expense" : "Skip for now · review"}
                    </Button>
                  </div>
                </section>
              )}

              {captureStep === "review" && (
                <section className="glass-panel depot-panel-in rounded-xl p-4">
                  <h2 className="text-lg font-semibold">Review &amp; submit</h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Saves as pending for {site}. Owner/Finance approve next — you cannot approve your own capture.
                  </p>

                  <dl className="mt-4 space-y-2 text-sm">
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">Date</dt>
                      <dd>{expenseDate}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">Category</dt>
                      <dd>{category}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">Description</dt>
                      <dd className="text-right">{description.trim() || category}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">Payee</dt>
                      <dd>{supplierName.trim() || "—"}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">Document</dt>
                      <dd>{attachmentName ?? attachmentPath ?? "None"}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">Ex VAT</dt>
                      <dd>R {draftVat.subtotal.toFixed(2)}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">VAT</dt>
                      <dd>R {draftVat.vatAmount.toFixed(2)}</dd>
                    </div>
                    <div className="flex justify-between gap-2 font-semibold">
                      <dt>Total</dt>
                      <dd>R {draftVat.total.toFixed(2)}</dd>
                    </div>
                  </dl>

                  <div className="mt-4 flex flex-wrap gap-2">
                    <Button type="button" variant="outline" onClick={() => setCaptureStep("document")}>
                      Back
                    </Button>
                    <Button type="button" onClick={submitExpense}>
                      Submit for approval
                    </Button>
                  </div>
                </section>
              )}
            </>
          )}
        </>
      )}

      {mode === "overview" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <section className="glass-panel rounded-xl p-4">
            <h2 className="text-sm font-semibold">Status totals</h2>
            <dl className="mt-4 space-y-3 text-sm">
              <div className="flex items-center justify-between rounded-lg border border-border/70 px-3 py-2">
                <dt>Pending approval</dt>
                <dd className="font-medium">
                  {summary.pending} · R {summary.pendingTotal.toFixed(2)}
                </dd>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-border/70 px-3 py-2">
                <dt>Approved · to pay</dt>
                <dd className="font-medium">
                  {summary.approved} · R {summary.approvedTotal.toFixed(2)}
                </dd>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-border/70 px-3 py-2">
                <dt>Paid</dt>
                <dd className="font-medium">
                  {summary.paid} · R {summary.paidTotal.toFixed(2)}
                </dd>
              </div>
            </dl>
          </section>

          <section className="glass-table rounded-xl p-4">
            <h2 className="text-sm font-semibold">Spend by category</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Compared with budget lines where a matching category exists.
            </p>
            <ul className="mt-3 space-y-2 text-sm">
              {categorySpend
                .filter((c) => c.spent > 0 || c.budget > 0)
                .map((c) => {
                  const over = c.budget > 0 && c.spent > c.budget;
                  return (
                    <li
                      key={c.category}
                      className={`rounded-lg border px-3 py-2 ${
                        over ? "border-depot-warning/40 bg-depot-warning-soft" : "border-border/70"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium">{c.category}</span>
                        <span>R {c.spent.toFixed(2)}</span>
                      </div>
                      {c.budget > 0 && (
                        <p className="mt-1 text-muted-foreground">
                          Budget R {c.budget.toFixed(2)}
                          {over ? " · over" : ""}
                        </p>
                      )}
                    </li>
                  );
                })}
              {categorySpend.every((c) => c.spent <= 0) && (
                <p className="text-muted-foreground">No spend captured yet for this site.</p>
              )}
            </ul>
          </section>
        </div>
      )}
    </div>
  );
}
