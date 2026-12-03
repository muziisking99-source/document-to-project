import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { StatusPill } from "@/components/depot/status-pill";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAccountingStore } from "@/hooks/use-accounting-store";
import { useDepotAuth } from "@/lib/depot-auth-context";
import { accountingActorFromSession } from "@/lib/depot-accounting/store";

type Mode = "directory" | "edit" | "bank";
type EditStep = "details" | "bank" | "review";
type StatusFilter = "all" | "active" | "disabled" | "bank_pending";

const MODES: { id: Mode; label: string }[] = [
  { id: "directory", label: "1. Directory" },
  { id: "edit", label: "2. Add / edit" },
  { id: "bank", label: "3. Bank approvals" },
];

const EDIT_STEPS: { id: EditStep; label: string }[] = [
  { id: "details", label: "Details" },
  { id: "bank", label: "Bank" },
  { id: "review", label: "Review & save" },
];

type SupplierForm = {
  name: string;
  vatNumber: string;
  bankName: string;
  branchCode: string;
  accountNumber: string;
  accountName: string;
};

const emptyForm = (): SupplierForm => ({
  name: "",
  vatNumber: "",
  bankName: "",
  branchCode: "",
  accountNumber: "",
  accountName: "",
});

export function AccountingSuppliersPage() {
  const session = useDepotAuth();
  const store = useAccountingStore();
  const actor = accountingActorFromSession(session);
  const canManage = session.role === "owner" || session.role === "finance";

  const [mode, setMode] = useState<Mode>("directory");
  const [filter, setFilter] = useState<StatusFilter>("all");
  const [selectedId, setSelectedId] = useState(store.suppliers[0]?.id ?? "");
  const [query, setQuery] = useState("");

  const [editStep, setEditStep] = useState<EditStep>("details");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<SupplierForm>(emptyForm);

  const [bankForm, setBankForm] = useState({
    bankName: "",
    branchCode: "",
    accountNumber: "",
    accountName: "",
  });
  const [bankStep, setBankStep] = useState<"form" | "confirm">("form");

  const selected = store.suppliers.find((s) => s.id === selectedId) ?? null;

  const pendingBank = useMemo(
    () => store.suppliers.filter((s) => s.pendingBank?.status === "pending"),
    [store.suppliers],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return store.suppliers.filter((s) => {
      if (filter === "active" && s.status !== "active") return false;
      if (filter === "disabled" && s.status !== "disabled") return false;
      if (filter === "bank_pending" && s.pendingBank?.status !== "pending") return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.vatNumber.toLowerCase().includes(q) ||
        s.accountNumber.toLowerCase().includes(q)
      );
    });
  }, [store.suppliers, filter, query]);

  const statement = useMemo(() => {
    if (!selected) return null;
    try {
      return store.supplierStatement(selected.id);
    } catch {
      return null;
    }
  }, [store, selected, store.invoices]);

  useEffect(() => {
    if (!selectedId && filtered[0]) setSelectedId(filtered[0].id);
  }, [filtered, selectedId]);

  function selectSupplier(id: string) {
    const s = store.suppliers.find((x) => x.id === id);
    if (!s) return;
    setSelectedId(id);
    setBankForm({
      bankName: s.bankName,
      branchCode: s.branchCode,
      accountNumber: s.accountNumber,
      accountName: s.accountName,
    });
    setBankStep("form");
  }

  function startCreate() {
    setEditingId(null);
    setForm(emptyForm());
    setEditStep("details");
    setMode("edit");
  }

  function startEdit(id: string) {
    const s = store.suppliers.find((x) => x.id === id);
    if (!s) return;
    setEditingId(id);
    setForm({
      name: s.name,
      vatNumber: s.vatNumber,
      bankName: s.bankName,
      branchCode: s.branchCode,
      accountNumber: s.accountNumber,
      accountName: s.accountName,
    });
    setEditStep("details");
    setMode("edit");
  }

  function detailsValid() {
    return Boolean(form.name.trim());
  }

  function bankValid() {
    return Boolean(
      form.bankName.trim() && form.branchCode.trim() && form.accountNumber.trim() && form.accountName.trim(),
    );
  }

  function saveSupplier() {
    try {
      const saved = store.upsertSupplier(actor, {
        id: editingId ?? undefined,
        name: form.name.trim(),
        vatNumber: form.vatNumber.trim(),
        bankName: form.bankName.trim(),
        branchCode: form.branchCode.trim(),
        accountNumber: form.accountNumber.trim(),
        accountName: form.accountName.trim(),
      });
      setSelectedId(saved.id);
      setMode("directory");
      setEditingId(null);
      setForm(emptyForm());
      toast.success(editingId ? `Updated ${saved.name}` : `Added ${saved.name}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Save failed");
    }
  }

  function proposeBank() {
    if (!selected) return;
    try {
      store.proposeBankChange(actor, selected.id, bankForm);
      setBankStep("form");
      toast.message("Bank change pending Owner + Finance approval");
      setMode("bank");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Propose failed");
    }
  }

  return (
    <div className="depot-stagger space-y-4 pb-28">
      <section className="glass-panel rounded-xl p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold tracking-tight">Accounting · Suppliers</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Creditor accounts for Finance (and Owner). Bank changes need two different people — Owner and
              Finance — before payments use the new details.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-sm">
            <StatusPill tone="muted" label={`${store.suppliers.length} suppliers`} />
            <StatusPill
              tone={pendingBank.length ? "warning" : "muted"}
              label={`${pendingBank.length} bank pending`}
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
                {m.id === "bank" && pendingBank.length > 0 ? ` (${pendingBank.length})` : ""}
              </button>
            </li>
          ))}
        </ol>
      </section>

      {mode === "directory" && (
        <div className="grid gap-4 lg:grid-cols-[1fr_1.2fr]">
          <section className="glass-table rounded-xl p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">Supplier directory</h2>
              {canManage && (
                <Button type="button" size="sm" onClick={startCreate}>
                  Add supplier
                </Button>
              )}
            </div>
            <Input
              className="mt-3 h-9"
              placeholder="Search name, VAT, account…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <div className="mt-3 flex flex-wrap gap-2">
              {(
                [
                  ["all", "All"],
                  ["active", "Active"],
                  ["disabled", "Disabled"],
                  ["bank_pending", "Bank pending"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  className={`rounded-full border px-3 py-1 text-xs ${
                    filter === id ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground"
                  }`}
                  onClick={() => setFilter(id)}
                >
                  {label}
                </button>
              ))}
            </div>
            <ul className="mt-3 max-h-[480px] space-y-2 overflow-auto">
              {filtered.map((s) => (
                <li key={s.id}>
                  <button
                    type="button"
                    className={`w-full rounded-lg border px-3 py-3 text-left text-sm ${
                      selectedId === s.id ? "border-primary bg-primary/10" : "border-border hover:border-primary/40"
                    }`}
                    onClick={() => selectSupplier(s.id)}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium">{s.name}</span>
                      {s.pendingBank?.status === "pending" ? (
                        <StatusPill tone="warning" label="bank pending" />
                      ) : (
                        <StatusPill tone={s.status === "active" ? "success" : "muted"} label={s.status} />
                      )}
                    </div>
                    <p className="mt-1 text-muted-foreground">VAT {s.vatNumber || "—"}</p>
                  </button>
                </li>
              ))}
              {filtered.length === 0 && (
                <p className="px-1 py-4 text-sm text-muted-foreground">No suppliers match this filter.</p>
              )}
            </ul>
          </section>

          <section className="glass-panel depot-panel-in rounded-xl p-4">
            {!selected ? (
              <p className="text-sm text-muted-foreground">Select a supplier to view bank details and statement.</p>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold">{selected.name}</h2>
                    <p className="mt-1 text-sm text-muted-foreground">VAT {selected.vatNumber || "—"}</p>
                  </div>
                  <StatusPill
                    tone={selected.status === "active" ? "success" : "muted"}
                    label={selected.status}
                  />
                </div>

                <dl className="space-y-2 text-sm">
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">Bank</dt>
                    <dd>{selected.bankName}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">Account</dt>
                    <dd className="text-right">
                      {selected.accountName} · {selected.accountNumber}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">Branch</dt>
                    <dd>{selected.branchCode}</dd>
                  </div>
                </dl>

                {selected.pendingBank?.status === "pending" && (
                  <div className="rounded-lg border border-depot-warning/30 bg-depot-warning-soft p-3 text-sm">
                    Bank change pending dual approval. Payments still use the details above.
                    <div className="mt-2">
                      <Button type="button" size="sm" variant="outline" onClick={() => setMode("bank")}>
                        Open bank approvals
                      </Button>
                    </div>
                  </div>
                )}

                {statement && (
                  <div className="rounded-xl border border-border/70 p-3 text-sm">
                    <h3 className="text-xs font-bold uppercase text-muted-foreground">Statement snapshot</h3>
                    <dl className="mt-2 space-y-1">
                      <div className="flex justify-between gap-2">
                        <dt className="text-muted-foreground">Invoices</dt>
                        <dd>{statement.invoices.length}</dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-muted-foreground">Paid</dt>
                        <dd>R {statement.paid.toFixed(2)}</dd>
                      </div>
                      <div className="flex justify-between gap-2 font-medium">
                        <dt>Open balance</dt>
                        <dd>R {statement.open.toFixed(2)}</dd>
                      </div>
                    </dl>
                  </div>
                )}

                {canManage && (
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" variant="outline" onClick={() => startEdit(selected.id)}>
                      Edit supplier
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        selectSupplier(selected.id);
                        setMode("bank");
                        setBankStep("form");
                      }}
                    >
                      Propose bank change
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        try {
                          const next = selected.status === "active" ? "disabled" : "active";
                          store.setSupplierStatus(actor, selected.id, next);
                          toast.success(next === "disabled" ? "Supplier disabled" : "Supplier re-enabled");
                        } catch (error) {
                          toast.error(error instanceof Error ? error.message : "Status change failed");
                        }
                      }}
                    >
                      {selected.status === "active" ? "Disable" : "Re-enable"}
                    </Button>
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      )}

      {mode === "edit" && (
        <>
          {!canManage ? (
            <section className="glass-panel rounded-xl p-4 text-sm text-muted-foreground">
              Only Owner and Finance can add or edit suppliers.
            </section>
          ) : (
            <>
              <ol className="flex flex-wrap gap-2 px-1">
                {EDIT_STEPS.map((s) => {
                  const active = s.id === editStep;
                  const doneIdx = EDIT_STEPS.findIndex((x) => x.id === editStep);
                  const thisIdx = EDIT_STEPS.findIndex((x) => x.id === s.id);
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

              {editStep === "details" && (
                <section className="glass-panel rounded-xl p-4">
                  <h2 className="text-sm font-semibold">
                    {editingId ? "Edit supplier details" : "New supplier details"}
                  </h2>
                  <p className="mt-2 text-sm text-muted-foreground">
                    Name is required. A missing VAT number will be flagged on the VAT201 report.
                  </p>
                  <div className="mt-4 grid gap-3 md:grid-cols-2">
                    <label className="space-y-1 text-sm md:col-span-2">
                      <span className="depot-field-label">Supplier name</span>
                      <Input
                        value={form.name}
                        onChange={(e) => setForm({ ...form, name: e.target.value })}
                        placeholder="Registered name"
                      />
                    </label>
                    <label className="space-y-1 text-sm md:col-span-2">
                      <span className="depot-field-label">VAT number</span>
                      <Input
                        value={form.vatNumber}
                        onChange={(e) => setForm({ ...form, vatNumber: e.target.value })}
                        placeholder="e.g. 4123456789"
                      />
                    </label>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Button type="button" variant="outline" onClick={() => setMode("directory")}>
                      Cancel
                    </Button>
                    <Button type="button" disabled={!detailsValid()} onClick={() => setEditStep("bank")}>
                      Continue to bank
                    </Button>
                  </div>
                </section>
              )}

              {editStep === "bank" && (
                <section className="glass-panel depot-panel-in rounded-xl p-4">
                  <h2 className="text-sm font-semibold">Bank details</h2>
                  <p className="mt-2 text-sm text-muted-foreground">
                    These details are used for remittances and FNB payment exports. Later changes need dual
                    approval.
                  </p>
                  <div className="mt-4 grid gap-3 md:grid-cols-2">
                    <label className="space-y-1 text-sm">
                      <span className="depot-field-label">Bank name</span>
                      <Input
                        value={form.bankName}
                        onChange={(e) => setForm({ ...form, bankName: e.target.value })}
                        placeholder="FNB"
                      />
                    </label>
                    <label className="space-y-1 text-sm">
                      <span className="depot-field-label">Branch code</span>
                      <Input
                        value={form.branchCode}
                        onChange={(e) => setForm({ ...form, branchCode: e.target.value })}
                      />
                    </label>
                    <label className="space-y-1 text-sm">
                      <span className="depot-field-label">Account number</span>
                      <Input
                        value={form.accountNumber}
                        onChange={(e) => setForm({ ...form, accountNumber: e.target.value })}
                      />
                    </label>
                    <label className="space-y-1 text-sm">
                      <span className="depot-field-label">Account name</span>
                      <Input
                        value={form.accountName}
                        onChange={(e) => setForm({ ...form, accountName: e.target.value })}
                      />
                    </label>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Button type="button" variant="outline" onClick={() => setEditStep("details")}>
                      Back
                    </Button>
                    <Button type="button" disabled={!bankValid()} onClick={() => setEditStep("review")}>
                      Review
                    </Button>
                  </div>
                </section>
              )}

              {editStep === "review" && (
                <section className="glass-panel depot-panel-in rounded-xl p-4">
                  <h2 className="text-lg font-semibold">Review &amp; save</h2>
                  <dl className="mt-4 space-y-2 text-sm">
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">Name</dt>
                      <dd>{form.name.trim()}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">VAT</dt>
                      <dd>{form.vatNumber.trim() || "—"}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">Bank</dt>
                      <dd>{form.bankName.trim()}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">Account</dt>
                      <dd className="text-right">
                        {form.accountName.trim()} · {form.accountNumber.trim()}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">Branch</dt>
                      <dd>{form.branchCode.trim()}</dd>
                    </div>
                  </dl>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Button type="button" variant="outline" onClick={() => setEditStep("bank")}>
                      Back
                    </Button>
                    <Button type="button" onClick={saveSupplier}>
                      {editingId ? "Save changes" : "Create supplier"}
                    </Button>
                  </div>
                </section>
              )}
            </>
          )}
        </>
      )}

      {mode === "bank" && (
        <div className="grid gap-4 lg:grid-cols-[1fr_1.2fr]">
          <section className="glass-table rounded-xl p-4">
            <h2 className="text-sm font-semibold">Pending bank changes</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Owner and Finance must both approve (different people). Old details stay in force until then.
            </p>
            <ul className="mt-3 max-h-[420px] space-y-2 overflow-auto">
              {pendingBank.map((s) => (
                <li key={s.id}>
                  <button
                    type="button"
                    className={`w-full rounded-lg border px-3 py-3 text-left text-sm ${
                      selectedId === s.id ? "border-primary bg-primary/10" : "border-border"
                    }`}
                    onClick={() => selectSupplier(s.id)}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium">{s.name}</span>
                      <StatusPill tone="warning" label="pending" />
                    </div>
                    <p className="mt-1 text-muted-foreground">
                      → {s.pendingBank?.newAccountName} · {s.pendingBank?.newAccountNumber}
                    </p>
                  </button>
                </li>
              ))}
              {pendingBank.length === 0 && (
                <p className="px-1 py-4 text-sm text-muted-foreground">
                  Nothing waiting. Propose a change from a supplier in the directory.
                </p>
              )}
            </ul>

            {canManage && selected && selected.pendingBank?.status !== "pending" && (
              <div className="mt-4 border-t border-border/70 pt-4">
                <h3 className="text-xs font-bold uppercase text-muted-foreground">
                  Propose for {selected.name}
                </h3>
                {bankStep === "form" ? (
                  <div className="mt-3 space-y-2">
                    <Input
                      placeholder="Bank name"
                      value={bankForm.bankName}
                      onChange={(e) => setBankForm({ ...bankForm, bankName: e.target.value })}
                    />
                    <Input
                      placeholder="Branch code"
                      value={bankForm.branchCode}
                      onChange={(e) => setBankForm({ ...bankForm, branchCode: e.target.value })}
                    />
                    <Input
                      placeholder="Account number"
                      value={bankForm.accountNumber}
                      onChange={(e) => setBankForm({ ...bankForm, accountNumber: e.target.value })}
                    />
                    <Input
                      placeholder="Account name"
                      value={bankForm.accountName}
                      onChange={(e) => setBankForm({ ...bankForm, accountName: e.target.value })}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        if (
                          !bankForm.bankName.trim() ||
                          !bankForm.branchCode.trim() ||
                          !bankForm.accountNumber.trim() ||
                          !bankForm.accountName.trim()
                        ) {
                          toast.error("Fill all bank fields");
                          return;
                        }
                        setBankStep("confirm");
                      }}
                    >
                      Review proposal
                    </Button>
                  </div>
                ) : (
                  <div className="mt-3 space-y-3 text-sm">
                    <p>
                      Current: {selected.accountName} · {selected.accountNumber}
                    </p>
                    <p>
                      Proposed: {bankForm.accountName} · {bankForm.accountNumber} ({bankForm.bankName}{" "}
                      {bankForm.branchCode})
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <Button type="button" variant="outline" onClick={() => setBankStep("form")}>
                        Back
                      </Button>
                      <Button type="button" onClick={proposeBank}>
                        Submit for dual approval
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>

          <section className="glass-panel rounded-xl p-4">
            {!selected || selected.pendingBank?.status !== "pending" ? (
              <p className="text-sm text-muted-foreground">
                Select a pending change to approve or reject as {session.role}.
              </p>
            ) : (
              <div className="space-y-4">
                <div>
                  <h2 className="text-lg font-semibold">{selected.name}</h2>
                  <p className="mt-1 text-sm text-muted-foreground">Bank-detail change awaiting dual approval</p>
                </div>

                <div className="grid gap-3 text-sm sm:grid-cols-2">
                  <div className="rounded-lg border border-border/70 p-3">
                    <p className="text-xs uppercase text-muted-foreground">Current (in force)</p>
                    <p className="mt-2 font-medium">{selected.accountName}</p>
                    <p className="text-muted-foreground">
                      {selected.bankName} · {selected.accountNumber} · {selected.branchCode}
                    </p>
                  </div>
                  <div className="rounded-lg border border-depot-warning/40 bg-depot-warning-soft p-3">
                    <p className="text-xs uppercase text-depot-warning">Proposed</p>
                    <p className="mt-2 font-medium">{selected.pendingBank.newAccountName}</p>
                    <p className="text-muted-foreground">
                      {selected.pendingBank.newBankName} · {selected.pendingBank.newAccountNumber} ·{" "}
                      {selected.pendingBank.newBranchCode}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <StatusPill
                    tone={selected.pendingBank.ownerApprovedBy ? "success" : "pending"}
                    label={selected.pendingBank.ownerApprovedBy ? "Owner approved" : "Awaiting Owner"}
                  />
                  <StatusPill
                    tone={selected.pendingBank.financeApprovedBy ? "success" : "pending"}
                    label={
                      selected.pendingBank.financeApprovedBy ? "Finance approved" : "Awaiting Finance"
                    }
                  />
                </div>

                {canManage && (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      onClick={() => {
                        try {
                          store.approveBankChange(actor, selected.id);
                          toast.success("Bank approval recorded");
                        } catch (error) {
                          toast.error(error instanceof Error ? error.message : "Approval failed");
                        }
                      }}
                    >
                      Approve as {session.role}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        try {
                          store.rejectBankChange(actor, selected.id);
                          toast.message("Bank change rejected");
                        } catch (error) {
                          toast.error(error instanceof Error ? error.message : "Reject failed");
                        }
                      }}
                    >
                      Reject
                    </Button>
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
