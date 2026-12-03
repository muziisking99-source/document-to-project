import { useEffect, useMemo, useRef, useState } from "react";
import { useSearch } from "@tanstack/react-router";
import { toast } from "sonner";

import { AdminTabs } from "@/components/depot/admin-tabs";
import { useDepotShell } from "@/components/depot/app-shell";
import { CommentThread } from "@/components/depot/comment-thread";
import { StatusPill } from "@/components/depot/status-pill";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useWarehouseStore } from "@/hooks/use-warehouse-store";
import { useDepotAuth } from "@/lib/depot-auth-context";
import { VirtualList } from "@/lib/depot-perf/virtual-list";
import { canManageSchools } from "@/lib/depot-warehouse/rules";
import { actorFromSession } from "@/lib/depot-warehouse/store";
import type { DemoSchool, SiteCode } from "@/lib/depot-demo-data";
import { isSiteInScope } from "@/lib/depot-access";

type Mode = "directory" | "add" | "import";
type AddStep = "identity" | "delivery" | "review";
type StatusFilter = "all" | "active" | "disabled";

const MODES: { id: Mode; label: string }[] = [
  { id: "directory", label: "1. Directory" },
  { id: "add", label: "2. Add school" },
  { id: "import", label: "3. Import CSV" },
];

const ADD_STEPS: { id: AddStep; label: string }[] = [
  { id: "identity", label: "School details" },
  { id: "delivery", label: "Delivery" },
  { id: "review", label: "Review & save" },
];

const FILTERS: [StatusFilter, string][] = [
  ["all", "All"],
  ["active", "Active"],
  ["disabled", "Disabled"],
];

const FREQUENCIES: DemoSchool["frequency"][] = ["twice_weekly", "weekly", "fortnightly", "monthly"];
const DAY_OPTIONS = ["Mon", "Tue", "Wed", "Thu", "Fri"];

const selectClass = "flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm";

type SchoolForm = {
  name: string;
  emis: string;
  area: string;
  site: SiteCode;
  learners: number;
  frequency: DemoSchool["frequency"];
  days: string[];
};

function formFromSchool(school: DemoSchool): SchoolForm {
  return {
    name: school.name,
    emis: school.emis,
    area: school.area,
    site: school.site,
    learners: school.learners,
    frequency: school.frequency,
    days: [...school.days],
  };
}

function emptyForm(site: SiteCode): SchoolForm {
  return { name: "", emis: "", area: "", site, learners: 100, frequency: "weekly", days: ["Mon"] };
}

function IdentityFields({
  form,
  setForm,
  lockIdentity,
  lockSite,
}: {
  form: SchoolForm;
  setForm: (next: SchoolForm) => void;
  lockIdentity: boolean;
  lockSite: boolean;
}) {
  return (
    <div className="grid gap-3 md:grid-cols-2">
      <label className="block space-y-1 text-sm md:col-span-2">
        <span className="depot-field-label">Name</span>
        <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
      </label>
      <label className="block space-y-1 text-sm">
        <span className="depot-field-label">EMIS</span>
        <Input value={form.emis} onChange={(e) => setForm({ ...form, emis: e.target.value })} disabled={lockIdentity} />
      </label>
      <label className="block space-y-1 text-sm">
        <span className="depot-field-label">Area</span>
        <Input value={form.area} onChange={(e) => setForm({ ...form, area: e.target.value })} />
      </label>
      <label className="block space-y-1 text-sm">
        <span className="depot-field-label">Site</span>
        <select
          className={selectClass}
          value={form.site}
          disabled={lockSite}
          onChange={(e) => setForm({ ...form, site: e.target.value as SiteCode })}
        >
          <option value="EL">East London</option>
          <option value="PE">Port Elizabeth</option>
        </select>
      </label>
      <label className="block space-y-1 text-sm">
        <span className="depot-field-label">Learners</span>
        <Input
          type="number"
          min={1}
          value={form.learners}
          onChange={(e) => setForm({ ...form, learners: Number(e.target.value) })}
        />
      </label>
    </div>
  );
}

function DeliveryFields({ form, setForm }: { form: SchoolForm; setForm: (next: SchoolForm) => void }) {
  function toggleDay(day: string) {
    setForm({
      ...form,
      days: form.days.includes(day) ? form.days.filter((d) => d !== day) : [...form.days, day],
    });
  }
  return (
    <div className="space-y-3">
      <label className="block space-y-1 text-sm">
        <span className="depot-field-label">Frequency</span>
        <select
          className={selectClass}
          value={form.frequency}
          onChange={(e) => setForm({ ...form, frequency: e.target.value as DemoSchool["frequency"] })}
        >
          {FREQUENCIES.map((f) => (
            <option key={f} value={f}>
              {f.replace("_", " ")}
            </option>
          ))}
        </select>
      </label>
      <div>
        <span className="depot-field-label">Delivery days</span>
        <div className="mt-2 flex flex-wrap gap-2">
          {DAY_OPTIONS.map((day) => (
            <Button
              key={day}
              type="button"
              size="sm"
              variant={form.days.includes(day) ? "default" : "outline"}
              onClick={() => toggleDay(day)}
            >
              {day}
            </Button>
          ))}
        </div>
      </div>
    </div>
  );
}

export function AdminSchoolsPage() {
  const session = useDepotAuth();
  const { siteScope, role } = useDepotShell();
  const store = useWarehouseStore();
  const actor = actorFromSession(session);
  const canEdit = canManageSchools(role);
  const defaultSite = (session.profile.siteCode ?? (siteScope === "ALL" ? "EL" : siteScope)) as SiteCode;

  const schools = useMemo(
    () => store.schools.filter((s) => siteScope === "ALL" || isSiteInScope(siteScope, s.site)),
    [store.schools, siteScope],
  );

  const [mode, setMode] = useState<Mode>("directory");
  const [filter, setFilter] = useState<StatusFilter>("all");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(schools[0]?.id ?? null);
  const selected = schools.find((s) => s.id === selectedId) ?? null;
  const [editForm, setEditForm] = useState<SchoolForm>(() =>
    schools[0] ? formFromSchool(schools[0]) : emptyForm(defaultSite),
  );

  const [addStep, setAddStep] = useState<AddStep>("identity");
  const [addForm, setAddForm] = useState<SchoolForm>(() => emptyForm(defaultSite));

  const csvRef = useRef<HTMLInputElement>(null);
  const [lastImport, setLastImport] = useState<string | null>(null);
  const search = useSearch({ strict: false }) as { focus?: string };

  const learnerTotal = useMemo(() => schools.reduce((n, s) => n + s.learners, 0), [schools]);
  const disabledCount = useMemo(() => schools.filter((s) => s.status !== "active").length, [schools]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return schools.filter((s) => {
      if (filter !== "all" && s.status !== filter) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) || s.emis.toLowerCase().includes(q) || s.area.toLowerCase().includes(q)
      );
    });
  }, [schools, filter, query]);

  function loadSchool(school: DemoSchool) {
    setSelectedId(school.id);
    setEditForm(formFromSchool(school));
  }

  useEffect(() => {
    if (!search.focus) return;
    const school = store.schools.find((s) => s.id === search.focus);
    if (school) {
      loadSchool(school);
      setMode("directory");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search.focus]);

  function startAdd() {
    setAddForm(emptyForm(defaultSite));
    setAddStep("identity");
    setMode("add");
  }

  function saveEdit() {
    if (!selectedId) return;
    try {
      const saved = store.upsertSchool(actor, { id: selectedId, ...editForm });
      setSelectedId(saved.id);
      toast.success("School updated");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Save failed");
    }
  }

  function saveNew() {
    try {
      const saved = store.upsertSchool(actor, { ...addForm });
      loadSchool(saved);
      setMode("directory");
      toast.success("School added");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Save failed");
    }
  }

  function toggleStatus(school: DemoSchool) {
    try {
      store.setSchoolStatus(actor, school.id, school.status === "active" ? "disabled" : "active");
      toast.success(school.status === "active" ? "School disabled" : "School re-enabled");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Status change failed");
    }
  }

  const identityValid = Boolean(addForm.name.trim() && addForm.emis.trim() && addForm.learners > 0);
  const deliveryValid = addForm.days.length > 0;

  return (
    <div className="depot-stagger space-y-4">
      <section className="glass-panel rounded-xl p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold tracking-tight">Admin · Schools</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Master data for auto school orders. Schools are disabled, never deleted. Learner changes apply to
              future orders only.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-sm">
            <StatusPill tone="muted" label={`${schools.length} schools`} />
            <StatusPill tone="muted" label={`${learnerTotal} learners`} />
            <StatusPill tone={disabledCount ? "warning" : "muted"} label={`${disabledCount} disabled`} />
          </div>
        </div>

        <div className="mt-3">
          <AdminTabs />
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
                onClick={() => (m.id === "add" ? startAdd() : setMode(m.id))}
              >
                {m.label}
              </button>
            </li>
          ))}
        </ol>
      </section>

      {mode === "directory" && (
        <>
          <div className="grid gap-4 lg:grid-cols-[1.1fr_1fr]">
            <section className="glass-table overflow-hidden rounded-xl">
              <div className="space-y-3 border-b border-border/70 px-4 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold">
                    {filtered.length} of {schools.length} schools
                  </h2>
                  {canEdit && (
                    <Button type="button" size="sm" onClick={startAdd}>
                      Add school
                    </Button>
                  )}
                </div>
                <Input
                  className="h-9"
                  placeholder="Search name, EMIS, area…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
                <div className="flex flex-wrap gap-2">
                  {FILTERS.map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      className={`rounded-full border px-3 py-1 text-xs ${
                        filter === id
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-border text-muted-foreground"
                      }`}
                      onClick={() => setFilter(id)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-5 gap-2 border-b border-border/70 px-4 py-2 text-xs uppercase text-muted-foreground">
                <span>School</span>
                <span>EMIS</span>
                <span>Site</span>
                <span>Learners</span>
                <span>Status</span>
              </div>
              {filtered.length === 0 ? (
                <p className="px-4 py-6 text-sm text-muted-foreground">No schools match this filter.</p>
              ) : (
                <VirtualList
                  items={filtered}
                  rowHeight={48}
                  height={420}
                  renderRow={(school) => (
                    <button
                      type="button"
                      className={`grid h-12 w-full grid-cols-5 items-center gap-2 border-b border-border/50 px-4 text-left text-[15px] ${
                        selectedId === school.id ? "bg-primary/10" : ""
                      }`}
                      onClick={() => loadSchool(school)}
                    >
                      <span className="truncate font-medium">{school.name}</span>
                      <span>{school.emis}</span>
                      <span>{school.site}</span>
                      <span>{school.learners}</span>
                      <span>
                        <StatusPill
                          tone={school.status === "active" ? "success" : "muted"}
                          label={school.status}
                        />
                      </span>
                    </button>
                  )}
                />
              )}
            </section>

            <section key={selectedId ?? "none"} className="glass-panel depot-panel-in rounded-xl p-4">
              {!selected ? (
                <p className="text-sm text-muted-foreground">Select a school to view or edit details.</p>
              ) : (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 className="text-lg font-semibold">{selected.name}</h2>
                      <p className="mt-1 text-sm text-muted-foreground">
                        EMIS {selected.emis} · {selected.area || "No area"} · {selected.site}
                      </p>
                    </div>
                    <StatusPill
                      tone={selected.status === "active" ? "success" : "muted"}
                      label={selected.status}
                    />
                  </div>

                  {!canEdit ? (
                    <>
                      <dl className="space-y-2 text-sm">
                        <div className="flex justify-between gap-2">
                          <dt className="text-muted-foreground">Learners</dt>
                          <dd>{selected.learners}</dd>
                        </div>
                        <div className="flex justify-between gap-2">
                          <dt className="text-muted-foreground">Frequency</dt>
                          <dd>{selected.frequency.replace("_", " ")}</dd>
                        </div>
                        <div className="flex justify-between gap-2">
                          <dt className="text-muted-foreground">Delivery days</dt>
                          <dd>{selected.days.join(", ")}</dd>
                        </div>
                      </dl>
                      <p className="text-sm text-muted-foreground">
                        You can view schools, but only Owner / Site Admin can edit.
                      </p>
                    </>
                  ) : (
                    <>
                      <IdentityFields
                        form={editForm}
                        setForm={setEditForm}
                        lockIdentity
                        lockSite={true}
                      />
                      <DeliveryFields form={editForm} setForm={setEditForm} />
                      <div className="flex flex-wrap gap-2 pt-1">
                        <Button type="button" onClick={saveEdit}>
                          Save
                        </Button>
                        <Button type="button" variant="outline" onClick={() => toggleStatus(selected)}>
                          {selected.status === "active" ? "Disable" : "Re-enable"}
                        </Button>
                      </div>
                    </>
                  )}

                  <div className="border-t border-border/60 pt-3">
                    <h3 className="text-xs font-bold uppercase text-muted-foreground">Learner history</h3>
                    <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
                      {selected.history.map((h, i) => (
                        <li key={`${h.term}-${i}`}>
                          {h.term}: {h.count} · {h.changedBy} · {h.date}
                        </li>
                      ))}
                      {selected.history.length === 0 && <li>No history yet.</li>}
                    </ul>
                  </div>
                </div>
              )}
            </section>
          </div>

          {selected && <CommentThread recordType="school" recordId={selected.id} site={selected.site} />}
        </>
      )}

      {mode === "add" && (
        <>
          {!canEdit ? (
            <section className="glass-panel rounded-xl p-4 text-sm text-muted-foreground">
              Only Owner / Site Admin can add schools.
            </section>
          ) : (
            <>
              <ol className="flex flex-wrap gap-2 px-1">
                {ADD_STEPS.map((s, idx) => {
                  const currentIdx = ADD_STEPS.findIndex((x) => x.id === addStep);
                  const active = s.id === addStep;
                  const passed = idx < currentIdx;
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
                        {idx + 1}. {s.label}
                      </span>
                    </li>
                  );
                })}
              </ol>

              {addStep === "identity" && (
                <section className="glass-panel rounded-xl p-4">
                  <h2 className="text-sm font-semibold">School details</h2>
                  <p className="mt-2 text-sm text-muted-foreground">
                    Name and EMIS are required. EMIS and site cannot be changed after the school is created.
                  </p>
                  <div className="mt-4">
                    <IdentityFields
                      form={addForm}
                      setForm={setAddForm}
                      lockIdentity={false}
                      lockSite={role === "site_admin"}
                    />
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Button type="button" variant="outline" onClick={() => setMode("directory")}>
                      Cancel
                    </Button>
                    <Button type="button" disabled={!identityValid} onClick={() => setAddStep("delivery")}>
                      Continue to delivery
                    </Button>
                  </div>
                </section>
              )}

              {addStep === "delivery" && (
                <section className="glass-panel depot-panel-in rounded-xl p-4">
                  <h2 className="text-sm font-semibold">Delivery schedule</h2>
                  <p className="mt-2 text-sm text-muted-foreground">
                    Used to generate automatic school orders. Pick at least one delivery day.
                  </p>
                  <div className="mt-4">
                    <DeliveryFields form={addForm} setForm={setAddForm} />
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Button type="button" variant="outline" onClick={() => setAddStep("identity")}>
                      Back
                    </Button>
                    <Button type="button" disabled={!deliveryValid} onClick={() => setAddStep("review")}>
                      Review
                    </Button>
                  </div>
                </section>
              )}

              {addStep === "review" && (
                <section className="glass-panel depot-panel-in rounded-xl p-4">
                  <h2 className="text-lg font-semibold">Review &amp; save</h2>
                  <dl className="mt-4 space-y-2 text-sm">
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">Name</dt>
                      <dd>{addForm.name.trim()}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">EMIS</dt>
                      <dd>{addForm.emis.trim()}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">Area</dt>
                      <dd>{addForm.area.trim() || "—"}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">Site</dt>
                      <dd>{addForm.site === "EL" ? "East London" : "Port Elizabeth"}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">Learners</dt>
                      <dd>{addForm.learners}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">Frequency</dt>
                      <dd>{addForm.frequency.replace("_", " ")}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">Delivery days</dt>
                      <dd>{addForm.days.join(", ")}</dd>
                    </div>
                  </dl>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Button type="button" variant="outline" onClick={() => setAddStep("delivery")}>
                      Back
                    </Button>
                    <Button type="button" onClick={saveNew}>
                      Create school
                    </Button>
                  </div>
                </section>
              )}
            </>
          )}
        </>
      )}

      {mode === "import" && (
        <section className="glass-panel rounded-xl p-4">
          <h2 className="text-sm font-semibold">Import learner CSV</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Upload a CSV of updated learner counts. Matching schools are updated for future orders only.
          </p>
          {!canEdit ? (
            <p className="mt-4 text-sm text-muted-foreground">Only Owner / Site Admin can import learner counts.</p>
          ) : (
            <div className="mt-4 space-y-3">
              <input
                ref={csvRef}
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  try {
                    const text = await file.text();
                    const updated = store.importLearnerCsv(actor, text);
                    setLastImport(`${file.name}: updated ${updated} school learner counts`);
                    toast.success(`Updated ${updated} school learner counts`);
                  } catch (error) {
                    toast.error(error instanceof Error ? error.message : "CSV import failed");
                  } finally {
                    e.target.value = "";
                  }
                }}
              />
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" onClick={() => setMode("directory")}>
                  Back to directory
                </Button>
                <Button type="button" onClick={() => csvRef.current?.click()}>
                  Choose CSV file
                </Button>
              </div>
              {lastImport && (
                <div className="rounded-lg border border-border/70 p-3 text-sm">
                  <p className="text-xs font-bold uppercase text-muted-foreground">Last import</p>
                  <p className="mt-1">{lastImport}</p>
                </div>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
