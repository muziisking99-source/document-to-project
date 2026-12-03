import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { StatusPill } from "@/components/depot/status-pill";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAccountingStore } from "@/hooks/use-accounting-store";
import { useDepotAuth } from "@/lib/depot-auth-context";
import { accountingActorFromSession } from "@/lib/depot-accounting/store";
import type { SiteCode } from "@/lib/depot-demo-data";

type Mode = "journals" | "post" | "ageing" | "statements";
type PostStep = "details" | "lines" | "review";

const MODES: { id: Mode; label: string }[] = [
  { id: "journals", label: "1. Journals" },
  { id: "post", label: "2. Post journal" },
  { id: "ageing", label: "3. Creditor ageing" },
  { id: "statements", label: "4. Statements" },
];

const POST_STEPS: { id: PostStep; label: string }[] = [
  { id: "details", label: "Details" },
  { id: "lines", label: "Lines" },
  { id: "review", label: "Review & post" },
];

function printHtml(html: string) {
  const w = window.open("", "_blank");
  if (!w) {
    toast.error("Pop-up blocked — allow pop-ups to print");
    return;
  }
  w.document.write(html);
  w.document.close();
  w.focus();
  w.print();
}

export function AccountingBooksPage() {
  const session = useDepotAuth();
  const store = useAccountingStore();
  const actor = accountingActorFromSession(session);
  const canManage = session.role === "owner" || session.role === "finance";

  const [mode, setMode] = useState<Mode>("journals");
  const [selectedJournalId, setSelectedJournalId] = useState<string | null>(null);
  const [postStep, setPostStep] = useState<PostStep>("details");

  const [memo, setMemo] = useState("");
  const [entryDate, setEntryDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [site, setSite] = useState<SiteCode | "">("");
  const [debitCode, setDebitCode] = useState("5100");
  const [creditCode, setCreditCode] = useState("1000");
  const [amount, setAmount] = useState("");

  const [statementSupplierId, setStatementSupplierId] = useState(store.suppliers[0]?.id ?? "");

  const creditors = store.creditorAgeing();
  const creditorTotal = creditors.reduce((s, r) => s + r.total, 0);
  const journals = store.journals;
  const selectedJournal = journals.find((j) => j.id === selectedJournalId) ?? null;

  const statement = useMemo(() => {
    if (!statementSupplierId) return null;
    try {
      return store.supplierStatement(statementSupplierId);
    } catch {
      return null;
    }
  }, [store, statementSupplierId, store.invoices, store.suppliers]);

  const postAmount = Number(amount) || 0;
  const accounts = store.chartOfAccounts.filter((a) => a.active);

  useEffect(() => {
    if (!selectedJournalId && journals[0]) setSelectedJournalId(journals[0].id);
  }, [journals, selectedJournalId]);

  function resetPost() {
    setPostStep("details");
    setMemo("");
    setEntryDate(new Date().toISOString().slice(0, 10));
    setSite("");
    setDebitCode("5100");
    setCreditCode("1000");
    setAmount("");
  }

  function postJournal() {
    try {
      const entry = store.postJournal(actor, {
        site: site || null,
        entryDate,
        memo: memo.trim() || "Manual journal",
        lines: [
          { accountCode: debitCode, description: memo.trim() || "Debit", debit: postAmount, credit: 0 },
          { accountCode: creditCode, description: memo.trim() || "Credit", debit: 0, credit: postAmount },
        ],
      });
      setSelectedJournalId(entry.id);
      resetPost();
      setMode("journals");
      toast.success(`Posted ${entry.number}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Journal failed");
    }
  }

  function accountName(code: string) {
    return accounts.find((a) => a.code === code)?.name ?? code;
  }

  return (
    <div className="depot-stagger space-y-4 pb-28">
      <section className="glass-panel rounded-xl p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold tracking-tight">Accounting · Books</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Journals, creditor ageing, and supplier statements. Remittances print from Payments.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-sm">
            <StatusPill tone="muted" label={`${journals.length} journals`} />
            <StatusPill
              tone={creditorTotal ? "warning" : "muted"}
              label={`R ${creditorTotal.toFixed(0)} creditors`}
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
              </button>
            </li>
          ))}
        </ol>
      </section>

      {mode === "journals" && (
        <div className="grid gap-4 lg:grid-cols-[1fr_1.2fr]">
          <section className="glass-table rounded-xl p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">Posted journals</h2>
              {canManage && (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    resetPost();
                    setMode("post");
                  }}
                >
                  Post journal
                </Button>
              )}
            </div>
            <ul className="mt-3 max-h-[520px] space-y-2 overflow-auto">
              {journals.map((j) => (
                <li key={j.id}>
                  <button
                    type="button"
                    className={`w-full rounded-lg border px-3 py-3 text-left text-sm ${
                      selectedJournal?.id === j.id
                        ? "border-primary bg-primary/10"
                        : "border-border hover:border-primary/40"
                    }`}
                    onClick={() => setSelectedJournalId(j.id)}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium">{j.number}</span>
                      <StatusPill tone="success" label={j.status} />
                    </div>
                    <p className="mt-1 text-muted-foreground">
                      {j.entryDate}
                      {j.site ? ` · ${j.site}` : " · company"} · {j.memo}
                    </p>
                  </button>
                </li>
              ))}
              {journals.length === 0 && (
                <p className="px-1 py-4 text-sm text-muted-foreground">No journals posted yet.</p>
              )}
            </ul>
          </section>

          <section className="glass-panel depot-panel-in rounded-xl p-4">
            {!selectedJournal ? (
              <p className="text-sm text-muted-foreground">Select a journal to see debit and credit lines.</p>
            ) : (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold">{selectedJournal.number}</h2>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {selectedJournal.entryDate}
                      {selectedJournal.site ? ` · ${selectedJournal.site}` : " · both sites / company"}
                    </p>
                  </div>
                  <StatusPill tone="success" label="posted" />
                </div>
                <p className="mt-4 text-sm">{selectedJournal.memo}</p>
                <ul className="mt-4 space-y-2 text-sm">
                  {selectedJournal.lines.map((line, i) => (
                    <li
                      key={`${line.accountCode}-${i}`}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 px-3 py-2"
                    >
                      <span>
                        {line.accountCode} · {accountName(line.accountCode)}
                        <span className="text-muted-foreground"> · {line.description}</span>
                      </span>
                      <span>
                        {line.debit > 0 ? `Dr R ${line.debit.toFixed(2)}` : `Cr R ${line.credit.toFixed(2)}`}
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
        </div>
      )}

      {mode === "post" && (
        <>
          {!canManage ? (
            <section className="glass-panel rounded-xl p-4 text-sm text-muted-foreground">
              Only Owner and Finance can post journals.
            </section>
          ) : (
            <>
              <ol className="flex flex-wrap gap-2 px-1">
                {POST_STEPS.map((s) => {
                  const active = s.id === postStep;
                  const doneIdx = POST_STEPS.findIndex((x) => x.id === postStep);
                  const thisIdx = POST_STEPS.findIndex((x) => x.id === s.id);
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

              {postStep === "details" && (
                <section className="glass-panel rounded-xl p-4">
                  <h2 className="text-sm font-semibold">Journal details</h2>
                  <p className="mt-2 text-sm text-muted-foreground">
                    Period locks apply. Debits must equal credits.
                  </p>
                  <div className="mt-4 grid gap-3 md:grid-cols-2">
                    <label className="block md:col-span-2">
                      <span className="depot-field-label">Memo</span>
                      <Input
                        value={memo}
                        onChange={(e) => setMemo(e.target.value)}
                        placeholder="What is this journal for?"
                      />
                    </label>
                    <label className="block">
                      <span className="depot-field-label">Entry date</span>
                      <Input type="date" value={entryDate} onChange={(e) => setEntryDate(e.target.value)} />
                    </label>
                    <label className="block">
                      <span className="depot-field-label">Site</span>
                      <select
                        className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                        value={site}
                        onChange={(e) => setSite(e.target.value as SiteCode | "")}
                      >
                        <option value="">Both sites / company</option>
                        <option value="EL">East London</option>
                        <option value="PE">Port Elizabeth</option>
                      </select>
                    </label>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Button type="button" variant="outline" onClick={() => setMode("journals")}>
                      Cancel
                    </Button>
                    <Button
                      type="button"
                      disabled={!memo.trim()}
                      onClick={() => setPostStep("lines")}
                    >
                      Continue to lines
                    </Button>
                  </div>
                </section>
              )}

              {postStep === "lines" && (
                <section className="glass-panel depot-panel-in rounded-xl p-4">
                  <h2 className="text-sm font-semibold">Debit and credit</h2>
                  <p className="mt-2 text-sm text-muted-foreground">
                    Simple two-line journal. Pick accounts from the chart.
                  </p>
                  <div className="mt-4 grid gap-3 md:grid-cols-2">
                    <label className="block">
                      <span className="depot-field-label">Debit account</span>
                      <select
                        className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                        value={debitCode}
                        onChange={(e) => setDebitCode(e.target.value)}
                      >
                        {accounts.map((a) => (
                          <option key={a.id} value={a.code}>
                            {a.code} · {a.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block">
                      <span className="depot-field-label">Credit account</span>
                      <select
                        className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                        value={creditCode}
                        onChange={(e) => setCreditCode(e.target.value)}
                      >
                        {accounts.map((a) => (
                          <option key={a.id} value={a.code}>
                            {a.code} · {a.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block md:col-span-2">
                      <span className="depot-field-label">Amount (R)</span>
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
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Button type="button" variant="outline" onClick={() => setPostStep("details")}>
                      Back
                    </Button>
                    <Button
                      type="button"
                      disabled={!(postAmount > 0) || debitCode === creditCode}
                      onClick={() => setPostStep("review")}
                    >
                      Review
                    </Button>
                  </div>
                </section>
              )}

              {postStep === "review" && (
                <section className="glass-panel depot-panel-in rounded-xl p-4">
                  <h2 className="text-lg font-semibold">Review &amp; post</h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {entryDate}
                    {site ? ` · ${site}` : " · company"} · balanced R {postAmount.toFixed(2)}
                  </p>
                  <p className="mt-3 text-sm">{memo.trim()}</p>
                  <ul className="mt-4 space-y-2 text-sm">
                    <li className="flex justify-between rounded-lg border border-border/70 px-3 py-2">
                      <span>
                        Dr {debitCode} · {accountName(debitCode)}
                      </span>
                      <span>R {postAmount.toFixed(2)}</span>
                    </li>
                    <li className="flex justify-between rounded-lg border border-border/70 px-3 py-2">
                      <span>
                        Cr {creditCode} · {accountName(creditCode)}
                      </span>
                      <span>R {postAmount.toFixed(2)}</span>
                    </li>
                  </ul>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Button type="button" variant="outline" onClick={() => setPostStep("lines")}>
                      Back
                    </Button>
                    <Button type="button" onClick={postJournal}>
                      Post balanced journal
                    </Button>
                  </div>
                </section>
              )}
            </>
          )}
        </>
      )}

      {mode === "ageing" && (
        <section className="glass-table overflow-hidden rounded-xl">
          <div className="border-b border-border/70 px-4 py-3">
            <h2 className="text-sm font-semibold">Creditor ageing</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Unpaid supplier invoices by age. Total open R {creditorTotal.toFixed(2)}.
            </p>
          </div>
          <div className="overflow-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead>
                <tr className="border-b border-border/70 text-xs uppercase text-muted-foreground">
                  <th className="px-4 py-3">Supplier</th>
                  <th className="px-4 py-3">Current</th>
                  <th className="px-4 py-3">31–60</th>
                  <th className="px-4 py-3">61–90</th>
                  <th className="px-4 py-3">90+</th>
                  <th className="px-4 py-3">Total</th>
                </tr>
              </thead>
              <tbody>
                {creditors.map((row) => (
                  <tr key={row.supplierId} className="border-b border-border/50">
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        className="text-left font-medium hover:underline"
                        onClick={() => {
                          setStatementSupplierId(row.supplierId);
                          setMode("statements");
                        }}
                      >
                        {row.supplierName}
                      </button>
                    </td>
                    <td className="px-4 py-3">R{row.current.toFixed(0)}</td>
                    <td className="px-4 py-3">R{row.d30.toFixed(0)}</td>
                    <td className="px-4 py-3">R{row.d60.toFixed(0)}</td>
                    <td className="px-4 py-3">R{row.d90.toFixed(0)}</td>
                    <td className="px-4 py-3 font-semibold">R{row.total.toFixed(0)}</td>
                  </tr>
                ))}
                {creditors.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-4 py-6 text-muted-foreground">
                      No open supplier invoices.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {mode === "statements" && (
        <div className="grid gap-4 lg:grid-cols-[0.9fr_1.1fr]">
          <section className="glass-panel rounded-xl p-4">
            <h2 className="text-sm font-semibold">Supplier statement</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Open balance and invoice history for one creditor.
            </p>
            <label className="mt-4 block max-w-md">
              <span className="depot-field-label">Supplier</span>
              <select
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                value={statementSupplierId}
                onChange={(e) => setStatementSupplierId(e.target.value)}
              >
                {store.suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                    {s.status === "disabled" ? " (disabled)" : ""}
                  </option>
                ))}
              </select>
            </label>
            {statement && (
              <dl className="mt-4 space-y-2 text-sm">
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">Invoices</dt>
                  <dd>{statement.invoices.length}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">Paid</dt>
                  <dd>R {statement.paid.toFixed(2)}</dd>
                </div>
                <div className="flex justify-between gap-2 font-semibold">
                  <dt>Open balance</dt>
                  <dd>R {statement.balance.toFixed(2)}</dd>
                </div>
              </dl>
            )}
            <Button
              type="button"
              className="mt-4"
              variant="outline"
              disabled={!statement}
              onClick={() => {
                if (!statement) return;
                const html = `<!doctype html><html><body style="font-family:Segoe UI,sans-serif;padding:24px">
                  <h1>Supplier statement · ${statement.supplier.name}</h1>
                  <p>VAT ${statement.supplier.vatNumber || "—"}</p>
                  <p>Open balance: R${statement.balance.toFixed(2)}</p>
                  <table style="width:100%;border-collapse:collapse;margin-top:16px">
                    <thead><tr><th align="left">Invoice</th><th align="left">Date</th><th align="left">Status</th><th align="right">Amount</th></tr></thead>
                    <tbody>
                      ${statement.invoices
                        .map(
                          (i) =>
                            `<tr><td>${i.number}</td><td>${i.invoiceDate}</td><td>${i.status}</td><td align="right">R${i.total.toFixed(2)}</td></tr>`,
                        )
                        .join("")}
                    </tbody>
                  </table>
                </body></html>`;
                printHtml(html);
                toast.success("Statement opened for print");
              }}
            >
              Print statement
            </Button>
          </section>

          <section className="glass-table rounded-xl p-4">
            <h2 className="text-sm font-semibold">Invoice history</h2>
            {!statement ? (
              <p className="mt-3 text-sm text-muted-foreground">Select a supplier.</p>
            ) : statement.invoices.length === 0 ? (
              <p className="mt-3 text-sm text-muted-foreground">No invoices for this supplier yet.</p>
            ) : (
              <ul className="mt-3 max-h-[480px] space-y-2 overflow-auto text-sm">
                {statement.invoices.map((inv) => (
                  <li
                    key={inv.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 px-3 py-2"
                  >
                    <span>
                      <span className="font-medium">{inv.number}</span>
                      <span className="text-muted-foreground">
                        {" "}
                        · {inv.invoiceDate} · {inv.status}
                      </span>
                    </span>
                    <span>R {inv.total.toFixed(2)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
