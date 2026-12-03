import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";

import { useDepotShell } from "@/components/depot/app-shell";
import { CommentThread } from "@/components/depot/comment-thread";
import { StatusPill } from "@/components/depot/status-pill";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAccountingStore } from "@/hooks/use-accounting-store";
import { useAdminStore } from "@/hooks/use-admin-store";
import { useOpsStore } from "@/hooks/use-ops-store";
import { useWarehouseStore } from "@/hooks/use-warehouse-store";
import { useDepotAuth } from "@/lib/depot-auth-context";
import { accountingActorFromSession } from "@/lib/depot-accounting/store";
import { opsActorFromSession } from "@/lib/depot-ops/store";
import type { SiteCode } from "@/lib/depot-demo-data";

type Mode = "orders" | "create" | "suppliers";
type CreateStep = "supplier" | "lines" | "review";
type DraftLine = { productId: string; qtyOrdered: string; unitCost: string };
type PoFilter = "all" | "pending" | "approved" | "rejected";

const MODES: { id: Mode; label: string }[] = [
  { id: "orders", label: "1. Orders" },
  { id: "create", label: "2. Create PO" },
  { id: "suppliers", label: "3. Suppliers" },
];

const CREATE_STEPS: { id: CreateStep; label: string }[] = [
  { id: "supplier", label: "Supplier" },
  { id: "lines", label: "Products" },
  { id: "review", label: "Review & submit" },
];

export function PurchasesPage() {
  const session = useDepotAuth();
  const { siteScope, role } = useDepotShell();
  const store = useAccountingStore();
  const warehouse = useWarehouseStore();
  const admin = useAdminStore();
  const ops = useOpsStore();
  const actor = accountingActorFromSession(session);
  const opsActor = opsActorFromSession(session);
  const site: SiteCode = siteScope === "ALL" ? (session.profile.siteCode ?? "EL") : siteScope;

  const [mode, setMode] = useState<Mode>("orders");
  const [poFilter, setPoFilter] = useState<PoFilter>("all");
  const [selectedPoId, setSelectedPoId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState("");

  const [createStep, setCreateStep] = useState<CreateStep>("supplier");
  const [supplierId, setSupplierId] = useState(
    () => store.suppliers.find((s) => s.status === "active")?.id ?? "",
  );
  const [lines, setLines] = useState<DraftLine[]>([
    { productId: warehouse.products[0]?.id ?? "", qtyOrdered: "", unitCost: "" },
  ]);

  const [selectedSupplierId, setSelectedSupplierId] = useState(
    () => store.suppliers.find((s) => s.status === "active")?.id ?? store.suppliers[0]?.id ?? "",
  );

  const nameById = useMemo(() => new Map(admin.users.map((u) => [u.id, u.name])), [admin.users]);
  const canCreate =
    role === "owner" || role === "site_admin" || role === "supervisor" || role === "finance";
  const canApprove =
    role === "owner" ||
    role === "finance" ||
    role === "site_admin" ||
    store.poApproverIds.length === 0 ||
    store.poApproverIds.includes(session.profile.id);

  const orders = store.purchaseOrders.filter((p) => siteScope === "ALL" || p.site === siteScope);
  const filteredOrders = orders.filter((p) => (poFilter === "all" ? true : p.status === poFilter));
  const selectedPo = orders.find((p) => p.id === selectedPoId) ?? null;
  const selectedSupplier = store.suppliers.find((s) => s.id === selectedSupplierId) ?? null;

  const summary = useMemo(
    () => ({
      pending: orders.filter((p) => p.status === "pending").length,
      approved: orders.filter((p) => p.status === "approved").length,
      rejected: orders.filter((p) => p.status === "rejected").length,
      suppliers: store.suppliers.filter((s) => s.status === "active").length,
    }),
    [orders, store.suppliers],
  );

  const createTotals = useMemo(() => {
    let subtotal = 0;
    let invalid = false;
    const built: { description: string; qtyOrdered: number; unitCost: number; productName: string }[] = [];
    for (const line of lines) {
      const product = warehouse.products.find((p) => p.id === line.productId);
      const qtyOrdered = Number(line.qtyOrdered);
      const unitCost = Number(line.unitCost);
      if (!product || !(qtyOrdered > 0) || !(unitCost > 0)) {
        invalid = true;
        continue;
      }
      subtotal += qtyOrdered * unitCost;
      built.push({
        description: `${product.name} · ${product.packSize} ${product.unit}`,
        qtyOrdered,
        unitCost,
        productName: product.name,
      });
    }
    return { subtotal, vat: subtotal * 0.15, total: subtotal * 1.15, built, invalid: invalid || built.length === 0 };
  }, [lines, warehouse.products]);

  useEffect(() => {
    if (!selectedPoId && filteredOrders[0]) setSelectedPoId(filteredOrders[0].id);
  }, [filteredOrders, selectedPoId]);

  function addLine() {
    setLines((prev) => [...prev, { productId: warehouse.products[0]?.id ?? "", qtyOrdered: "", unitCost: "" }]);
  }

  function resetCreate() {
    setCreateStep("supplier");
    setLines([{ productId: warehouse.products[0]?.id ?? "", qtyOrdered: "", unitCost: "" }]);
    setSupplierId(store.suppliers.find((s) => s.status === "active")?.id ?? "");
  }

  function createPo() {
    try {
      if (!supplierId) throw new Error("Select a supplier.");
      if (createTotals.invalid || !createTotals.built.length) {
        throw new Error("Add at least one product with qty and unit cost.");
      }
      const po = store.createPurchaseOrder(actor, {
        site,
        supplierId,
        lines: createTotals.built.map(({ description, qtyOrdered, unitCost }) => ({
          description,
          qtyOrdered,
          unitCost,
        })),
      });
      setSelectedPoId(po.id);
      setPoFilter("pending");
      setMode("orders");
      resetCreate();
      toast.success(`Created ${po.number} · waiting for approval`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Create failed");
    }
  }

  function suggestReorder() {
    try {
      const { po, lines: suggested } = ops.suggestReorderDraft(opsActor, site);
      setSelectedPoId(po.id);
      setPoFilter("pending");
      setMode("orders");
      toast.success(`Draft reorder ${po.number} · ${suggested.length} lines · still needs approval`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Suggest failed");
    }
  }

  function poTone(status: string) {
    if (status === "approved") return "success" as const;
    if (status === "pending") return "pending" as const;
    if (status === "rejected") return "danger" as const;
    return "muted" as const;
  }

  return (
    <div className="depot-stagger space-y-4 pb-28">
      <section className="glass-panel rounded-xl p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold tracking-tight">Purchases &amp; suppliers</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              One warehouse PO at a time: review orders, create against a supplier, then check supplier records.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-sm">
            <StatusPill tone={summary.pending ? "pending" : "muted"} label={`${summary.pending} pending`} />
            <StatusPill tone="success" label={`${summary.approved} approved`} />
            <StatusPill tone="muted" label={`${summary.suppliers} suppliers`} />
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

      {mode === "orders" && (
        <div className="grid gap-4 lg:grid-cols-[1fr_1.2fr]">
          <section className="glass-table rounded-xl p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">Purchase orders · {siteScope === "ALL" ? "all sites" : site}</h2>
              {canCreate && (
                <Button type="button" size="sm" onClick={() => setMode("create")}>
                  New PO
                </Button>
              )}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {(
                [
                  ["all", "All"],
                  ["pending", "Pending"],
                  ["approved", "Approved"],
                  ["rejected", "Rejected"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  className={`rounded-full border px-3 py-1 text-xs ${
                    poFilter === id ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground"
                  }`}
                  onClick={() => setPoFilter(id)}
                >
                  {label}
                </button>
              ))}
            </div>
            <ul className="mt-3 max-h-[520px] space-y-2 overflow-auto">
              {filteredOrders.map((po) => {
                const supplier = store.suppliers.find((s) => s.id === po.supplierId);
                return (
                  <li key={po.id}>
                    <button
                      type="button"
                      className={`w-full rounded-lg border px-3 py-3 text-left text-sm ${
                        selectedPo?.id === po.id ? "border-primary bg-primary/10" : "border-border hover:border-primary/40"
                      }`}
                      onClick={() => setSelectedPoId(po.id)}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium">{po.number}</span>
                        <StatusPill tone={poTone(po.status)} label={po.status} />
                      </div>
                      <p className="mt-1 text-muted-foreground">
                        {supplier?.name ?? "Supplier"} · {po.site} · {po.lines.length} line
                        {po.lines.length === 1 ? "" : "s"}
                      </p>
                    </button>
                  </li>
                );
              })}
              {filteredOrders.length === 0 && (
                <p className="px-1 py-4 text-sm text-muted-foreground">
                  No {poFilter === "all" ? "" : `${poFilter} `}orders yet.
                  {canCreate ? " Create a PO or suggest a reorder draft." : ""}
                </p>
              )}
            </ul>
          </section>

          <section className="glass-panel depot-panel-in rounded-xl p-4">
            {!selectedPo ? (
              <p className="text-sm text-muted-foreground">Select a purchase order to review lines and approvals.</p>
            ) : (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold">{selectedPo.number}</h2>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {store.suppliers.find((s) => s.id === selectedPo.supplierId)?.name ?? "Supplier"} ·{" "}
                      {selectedPo.site}
                      {selectedPo.requireTwo ? " · two approvers required" : " · one approver"}
                    </p>
                  </div>
                  <StatusPill tone={poTone(selectedPo.status)} label={selectedPo.status} />
                </div>

                <dl className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
                  <div className="rounded-lg border border-border/70 px-3 py-2">
                    <dt className="text-xs uppercase text-muted-foreground">Approver 1</dt>
                    <dd className="font-medium">
                      {nameById.get(selectedPo.approver1Id ?? "") ?? selectedPo.approver1Id ?? "—"}
                    </dd>
                  </div>
                  <div className="rounded-lg border border-border/70 px-3 py-2">
                    <dt className="text-xs uppercase text-muted-foreground">Approver 2</dt>
                    <dd className="font-medium">
                      {selectedPo.requireTwo
                        ? (nameById.get(selectedPo.approver2Id ?? "") ?? selectedPo.approver2Id ?? "—")
                        : "Not required"}
                    </dd>
                  </div>
                </dl>

                <h3 className="mt-4 text-xs font-bold uppercase text-muted-foreground">Lines</h3>
                <ul className="mt-2 space-y-2 text-sm">
                  {selectedPo.lines.map((line) => (
                    <li
                      key={line.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 px-3 py-2"
                    >
                      <span>{line.description}</span>
                      <span className="text-muted-foreground">
                        {line.qtyOrdered} × R {line.unitCost.toFixed(2)} = R{" "}
                        {(line.qtyOrdered * line.unitCost).toFixed(2)}
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="mt-3 text-sm font-medium">
                  Subtotal R{" "}
                  {selectedPo.lines.reduce((s, l) => s + l.qtyOrdered * l.unitCost, 0).toFixed(2)}
                </p>

                {selectedPo.status === "pending" && canApprove && (
                  <div className="mt-4 space-y-3 rounded-xl border border-border/70 p-3">
                    <p className="text-sm text-muted-foreground">
                      Approvals are recorded against named PO approvers. Stock does not change until goods are
                      received on a GRN.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        onClick={() => {
                          try {
                            store.approvePurchaseOrder(actor, selectedPo.id);
                            toast.success("PO approval recorded");
                          } catch (error) {
                            toast.error(error instanceof Error ? error.message : "Approval failed");
                          }
                        }}
                      >
                        Approve
                      </Button>
                    </div>
                    <label className="block">
                      <span className="depot-field-label">Reject reason</span>
                      <Input
                        value={rejectReason}
                        onChange={(e) => setRejectReason(e.target.value)}
                        placeholder="Required to reject"
                      />
                    </label>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        try {
                          store.rejectPurchaseOrder(actor, selectedPo.id, rejectReason);
                          setRejectReason("");
                          toast.success("PO rejected");
                        } catch (error) {
                          toast.error(error instanceof Error ? error.message : "Reject failed");
                        }
                      }}
                    >
                      Reject PO
                    </Button>
                  </div>
                )}

                <div className="mt-4">
                  <CommentThread recordType="po" recordId={selectedPo.id} site={selectedPo.site} />
                </div>
              </>
            )}
          </section>
        </div>
      )}

      {mode === "create" && (
        <>
          {!canCreate ? (
            <section className="glass-panel rounded-xl p-4 text-sm text-muted-foreground">
              Your role can view purchase orders but cannot create them.
            </section>
          ) : (
            <>
              <ol className="flex flex-wrap gap-2 px-1">
                {CREATE_STEPS.map((s) => {
                  const active = s.id === createStep;
                  const doneIdx = CREATE_STEPS.findIndex((x) => x.id === createStep);
                  const thisIdx = CREATE_STEPS.findIndex((x) => x.id === s.id);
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

              {createStep === "supplier" && (
                <div className="grid gap-4 lg:grid-cols-[1.2fr_0.8fr]">
                  <section className="glass-panel rounded-xl p-4">
                    <h2 className="text-sm font-semibold">Who are you buying from? · {site}</h2>
                    <p className="mt-2 text-sm text-muted-foreground">
                      Choose the supplier for this warehouse PO. The order stays pending until approved.
                    </p>
                    <label className="mt-4 block max-w-md">
                      <span className="depot-field-label">Supplier</span>
                      <select
                        className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                        value={supplierId}
                        onChange={(e) => setSupplierId(e.target.value)}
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
                    <div className="mt-4 flex flex-wrap gap-2">
                      <Button
                        type="button"
                        disabled={!supplierId}
                        onClick={() => setCreateStep("lines")}
                      >
                        Continue to products
                      </Button>
                    </div>
                  </section>

                  <section className="glass-panel rounded-xl p-4">
                    <h2 className="text-sm font-semibold">Or suggest from stock</h2>
                    <p className="mt-2 text-sm text-muted-foreground">
                      Builds a draft from low stock and open school demand vs reorder points. Still needs normal
                      approval — never auto-approved.
                    </p>
                    <Button type="button" className="mt-4" variant="outline" onClick={suggestReorder}>
                      Suggest reorder draft · {site}
                    </Button>
                  </section>
                </div>
              )}

              {createStep === "lines" && (
                <section className="glass-panel depot-panel-in rounded-xl p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 className="text-lg font-semibold">Add products</h2>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {store.suppliers.find((s) => s.id === supplierId)?.name ?? "Supplier"} · qty and unit cost
                        per line
                      </p>
                    </div>
                    <Button type="button" variant="outline" onClick={() => setCreateStep("supplier")}>
                      Change supplier
                    </Button>
                  </div>

                  <div className="mt-4 space-y-2">
                    {lines.map((line, index) => (
                      <div key={index} className="grid gap-2 sm:grid-cols-[1.4fr_0.7fr_0.7fr_auto]">
                        <select
                          className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                          value={line.productId}
                          onChange={(e) =>
                            setLines((prev) =>
                              prev.map((l, i) => (i === index ? { ...l, productId: e.target.value } : l)),
                            )
                          }
                        >
                          <option value="">Product</option>
                          {warehouse.products.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                            </option>
                          ))}
                        </select>
                        <Input
                          type="number"
                          min={0}
                          placeholder="Qty"
                          value={line.qtyOrdered}
                          onChange={(e) =>
                            setLines((prev) =>
                              prev.map((l, i) => (i === index ? { ...l, qtyOrdered: e.target.value } : l)),
                            )
                          }
                        />
                        <Input
                          type="number"
                          min={0}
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
                    <Button type="button" variant="outline" onClick={addLine}>
                      Add another product
                    </Button>
                    <Button
                      type="button"
                      disabled={createTotals.invalid}
                      onClick={() => setCreateStep("review")}
                    >
                      Review PO
                    </Button>
                  </div>
                </section>
              )}

              {createStep === "review" && (
                <section className="glass-panel depot-panel-in rounded-xl p-4">
                  <h2 className="text-lg font-semibold">Review &amp; submit</h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {store.suppliers.find((s) => s.id === supplierId)?.name ?? "Supplier"} · {site}
                    {store.poRequireTwo ? " · will need two approvers" : " · will need one approver"}
                  </p>

                  <ul className="mt-4 space-y-2 text-sm">
                    {createTotals.built.map((line, i) => (
                      <li
                        key={`${line.description}-${i}`}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 px-3 py-2"
                      >
                        <span>{line.productName}</span>
                        <span className="text-muted-foreground">
                          {line.qtyOrdered} × R {line.unitCost.toFixed(2)}
                        </span>
                      </li>
                    ))}
                  </ul>

                  <dl className="mt-4 space-y-1 text-sm">
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">Subtotal</dt>
                      <dd>R {createTotals.subtotal.toFixed(2)}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">VAT (15%)</dt>
                      <dd>R {createTotals.vat.toFixed(2)}</dd>
                    </div>
                    <div className="flex justify-between gap-2 font-semibold">
                      <dt>Total</dt>
                      <dd>R {createTotals.total.toFixed(2)}</dd>
                    </div>
                  </dl>

                  <div className="mt-4 flex flex-wrap gap-2">
                    <Button type="button" variant="outline" onClick={() => setCreateStep("lines")}>
                      Back to products
                    </Button>
                    <Button type="button" onClick={createPo}>
                      Submit PO for approval
                    </Button>
                  </div>
                </section>
              )}
            </>
          )}
        </>
      )}

      {mode === "suppliers" && (
        <div className="grid gap-4 lg:grid-cols-[1fr_1.2fr]">
          <section className="glass-table rounded-xl p-4">
            <h2 className="text-sm font-semibold">Suppliers</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Warehouse view of creditor accounts used on POs. Bank-detail dual approval is done in Accounting.
            </p>
            <ul className="mt-3 max-h-[480px] space-y-2 overflow-auto">
              {store.suppliers.map((s) => (
                <li key={s.id}>
                  <button
                    type="button"
                    className={`w-full rounded-lg border px-3 py-2 text-left text-sm ${
                      selectedSupplierId === s.id ? "border-primary bg-primary/10" : "border-border"
                    }`}
                    onClick={() => setSelectedSupplierId(s.id)}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium">{s.name}</span>
                      {s.pendingBank?.status === "pending" ? (
                        <StatusPill tone="warning" label="bank pending" />
                      ) : (
                        <StatusPill tone={s.status === "active" ? "success" : "muted"} label={s.status} />
                      )}
                    </div>
                    <p className="text-muted-foreground">VAT {s.vatNumber || "—"}</p>
                  </button>
                </li>
              ))}
            </ul>
          </section>

          <section className="glass-panel rounded-xl p-4">
            {!selectedSupplier ? (
              <p className="text-sm text-muted-foreground">Select a supplier.</p>
            ) : (
              <div className="space-y-4">
                <div>
                  <h2 className="text-lg font-semibold">{selectedSupplier.name}</h2>
                  <p className="mt-1 text-sm text-muted-foreground">VAT {selectedSupplier.vatNumber || "—"}</p>
                </div>

                <dl className="space-y-2 text-sm">
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">Bank</dt>
                    <dd>{selectedSupplier.bankName}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">Account</dt>
                    <dd>
                      {selectedSupplier.accountName} · {selectedSupplier.accountNumber}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">Branch</dt>
                    <dd>{selectedSupplier.branchCode}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">Status</dt>
                    <dd>{selectedSupplier.status}</dd>
                  </div>
                </dl>

                {selectedSupplier.pendingBank?.status === "pending" && (
                  <div className="rounded-lg border border-depot-warning/30 bg-depot-warning-soft p-3 text-sm">
                    Bank change pending dual approval (Owner + Finance). Payments keep the current details until
                    both approve.
                    <div className="mt-2 flex flex-wrap gap-2">
                      <StatusPill
                        tone={selectedSupplier.pendingBank.ownerApprovedBy ? "success" : "pending"}
                        label={
                          selectedSupplier.pendingBank.ownerApprovedBy ? "Owner approved" : "Awaiting Owner"
                        }
                      />
                      <StatusPill
                        tone={selectedSupplier.pendingBank.financeApprovedBy ? "success" : "pending"}
                        label={
                          selectedSupplier.pendingBank.financeApprovedBy
                            ? "Finance approved"
                            : "Awaiting Finance"
                        }
                      />
                    </div>
                  </div>
                )}

                <div>
                  <h3 className="text-xs font-bold uppercase text-muted-foreground">POs with this supplier</h3>
                  <ul className="mt-2 space-y-2 text-sm">
                    {orders
                      .filter((p) => p.supplierId === selectedSupplier.id)
                      .slice(0, 8)
                      .map((po) => (
                        <li key={po.id}>
                          <button
                            type="button"
                            className="flex w-full items-center justify-between rounded-lg border border-border/70 px-3 py-2 text-left hover:bg-muted/40"
                            onClick={() => {
                              setSelectedPoId(po.id);
                              setMode("orders");
                            }}
                          >
                            <span>
                              {po.number} · {po.site}
                            </span>
                            <StatusPill tone={poTone(po.status)} label={po.status} />
                          </button>
                        </li>
                      ))}
                    {orders.filter((p) => p.supplierId === selectedSupplier.id).length === 0 && (
                      <p className="text-muted-foreground">No POs linked yet.</p>
                    )}
                  </ul>
                </div>

                {(role === "owner" || role === "finance") && (
                  <p className="text-sm text-muted-foreground">
                    Edit supplier details or approve bank changes in{" "}
                    <Link to="/accounting/suppliers" className="text-primary underline-offset-2 hover:underline">
                      Accounting · Suppliers
                    </Link>
                    .
                  </p>
                )}
                {role === "owner" && (
                  <p className="text-sm text-muted-foreground">
                    Admin master data also lives under{" "}
                    <Link to="/admin/suppliers" className="text-primary underline-offset-2 hover:underline">
                      Admin · Suppliers
                    </Link>
                    .
                  </p>
                )}

                {canCreate && (
                  <Button
                    type="button"
                    onClick={() => {
                      setSupplierId(selectedSupplier.id);
                      setMode("create");
                      setCreateStep("lines");
                    }}
                  >
                    Create PO for this supplier
                  </Button>
                )}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
