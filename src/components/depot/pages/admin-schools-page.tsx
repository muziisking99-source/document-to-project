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
import { canManageSchools } from "@/lib/depot-warehouse/rules";
import { actorFromSession } from "@/lib/depot-warehouse/store";
import type { DemoSchool, SiteCode } from "@/lib/depot-demo-data";
import { isSiteInScope } from "@/lib/depot-access";

const FREQUENCIES: DemoSchool["frequency"][] = ["twice_weekly", "weekly", "fortnightly", "monthly"];
const DAY_OPTIONS = ["Mon", "Tue", "Wed", "Thu", "Fri"];

export function AdminSchoolsPage() {
  const session = useDepotAuth();
  const { siteScope, role } = useDepotShell();
  const store = useWarehouseStore();
  const actor = actorFromSession(session);
  const canEdit = canManageSchools(role);

  const schools = useMemo(
    () =>
      store.schools.filter((s) => siteScope === "ALL" || isSiteInScope(siteScope, s.site)),
    [store.schools, siteScope],
  );

  const [selectedId, setSelectedId] = useState<string | null>(schools[0]?.id ?? null);
  const selected = schools.find((s) => s.id === selectedId) ?? null;
  const csvRef = useRef<HTMLInputElement>(null);
  const search = useSearch({ strict: false }) as { focus?: string };

  useEffect(() => {
    if (!search.focus) return;
    const school = store.schools.find((s) => s.id === search.focus);
    if (school) loadSchool(school);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search.focus]);

  const [form, setForm] = useState({
    name: "",
    emis: "",
    area: "",
    site: (session.profile.siteCode ?? "EL") as SiteCode,
    learners: 100,
    frequency: "weekly" as DemoSchool["frequency"],
    days: ["Mon"] as string[],
  });

  function loadSchool(school: DemoSchool) {
    setSelectedId(school.id);
    setForm({
      name: school.name,
      emis: school.emis,
      area: school.area,
      site: school.site,
      learners: school.learners,
      frequency: school.frequency,
      days: [...school.days],
    });
  }

  function clearForm() {
    setSelectedId(null);
    setForm({
      name: "",
      emis: "",
      area: "",
      site: (session.profile.siteCode ?? (siteScope === "ALL" ? "EL" : siteScope)) as SiteCode,
      learners: 100,
      frequency: "weekly",
      days: ["Mon"],
    });
  }

  function toggleDay(day: string) {
    setForm((prev) => ({
      ...prev,
      days: prev.days.includes(day) ? prev.days.filter((d) => d !== day) : [...prev.days, day],
    }));
  }

  function save() {
    try {
      const saved = store.upsertSchool(actor, {
        id: selectedId ?? undefined,
        ...form,
      });
      setSelectedId(saved.id);
      toast.success(selectedId ? "School updated" : "School added");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Save failed");
    }
  }

  return (
    <div className="depot-page-in space-y-4">
      <section className="glass-panel space-y-3 rounded-2xl p-4">
        <h1 className="text-lg font-semibold">Admin · Schools</h1>
        <AdminTabs />
        <p className="text-sm text-muted-foreground">
          Master data for auto school orders. Schools are disabled, never deleted. Learner changes apply to future orders only.
        </p>
      </section>

      <div className="grid gap-4 lg:grid-cols-[1.1fr_1fr]">
        <section className="glass-table overflow-hidden rounded-2xl">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 px-4 py-3">
            <h2 className="text-sm font-semibold">
              {schools.length} schools · {schools.reduce((n, s) => n + s.learners, 0)} learners
            </h2>
            {canEdit && (
              <div className="flex flex-wrap gap-2">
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
                      toast.success(`Updated ${updated} school learner counts`);
                    } catch (error) {
                      toast.error(error instanceof Error ? error.message : "CSV import failed");
                    } finally {
                      e.target.value = "";
                    }
                  }}
                />
                <Button type="button" size="sm" variant="outline" onClick={() => csvRef.current?.click()}>
                  Import learner CSV
                </Button>
                <Button type="button" size="sm" variant="outline" onClick={clearForm}>
                  Add school
                </Button>
              </div>
            )}
          </div>
          <div className="overflow-auto">
            <table className="w-full min-w-[640px] text-left text-[15px]">
              <thead>
                <tr className="border-b border-border/70 text-xs uppercase text-muted-foreground">
                  <th className="px-4 py-3">School</th>
                  <th className="px-4 py-3">EMIS</th>
                  <th className="px-4 py-3">Site</th>
                  <th className="px-4 py-3">Learners</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody>
                {schools.map((school) => (
                  <tr
                    key={school.id}
                    className={`cursor-pointer border-b border-border/50 ${selectedId === school.id ? "bg-primary/10" : ""}`}
                    onClick={() => loadSchool(school)}
                  >
                    <td className="px-4 py-3 font-medium">{school.name}</td>
                    <td className="px-4 py-3">{school.emis}</td>
                    <td className="px-4 py-3">{school.site}</td>
                    <td className="px-4 py-3">{school.learners}</td>
                    <td className="px-4 py-3">
                      <StatusPill tone={school.status === "active" ? "success" : "muted"} label={school.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="glass-panel rounded-2xl p-4">
          <h2 className="text-sm font-semibold">{selectedId ? "Edit school" : "Add school"}</h2>
          {!canEdit ? (
            <p className="mt-3 text-sm text-muted-foreground">You can view schools, but only Owner / Site Admin can edit.</p>
          ) : (
            <div className="mt-3 space-y-3">
              <label className="block">
                <span className="depot-field-label">Name</span>
                <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </label>
              <label className="block">
                <span className="depot-field-label">EMIS</span>
                <Input value={form.emis} onChange={(e) => setForm({ ...form, emis: e.target.value })} disabled={Boolean(selectedId)} />
              </label>
              <label className="block">
                <span className="depot-field-label">Area</span>
                <Input value={form.area} onChange={(e) => setForm({ ...form, area: e.target.value })} />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="depot-field-label">Site</span>
                  <select
                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                    value={form.site}
                    disabled={Boolean(selectedId) || role === "site_admin"}
                    onChange={(e) => setForm({ ...form, site: e.target.value as SiteCode })}
                  >
                    <option value="EL">East London</option>
                    <option value="PE">Port Elizabeth</option>
                  </select>
                </label>
                <label className="block">
                  <span className="depot-field-label">Learners</span>
                  <Input
                    type="number"
                    min={1}
                    value={form.learners}
                    onChange={(e) => setForm({ ...form, learners: Number(e.target.value) })}
                  />
                </label>
              </div>
              <label className="block">
                <span className="depot-field-label">Frequency</span>
                <select
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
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
              <div className="flex flex-wrap gap-2 pt-2">
                <Button type="button" onClick={save}>
                  Save
                </Button>
                {selected && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      try {
                        store.setSchoolStatus(actor, selected.id, selected.status === "active" ? "disabled" : "active");
                        toast.success(selected.status === "active" ? "School disabled" : "School re-enabled");
                      } catch (error) {
                        toast.error(error instanceof Error ? error.message : "Status change failed");
                      }
                    }}
                  >
                    {selected.status === "active" ? "Disable" : "Re-enable"}
                  </Button>
                )}
              </div>
              {selected && (
                <div className="border-t border-border/60 pt-3">
                  <h3 className="text-xs font-bold uppercase text-muted-foreground">Learner history</h3>
                  <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
                    {selected.history.map((h, i) => (
                      <li key={`${h.term}-${i}`}>
                        {h.term}: {h.count} · {h.changedBy} · {h.date}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {selected && <CommentThread recordType="school" recordId={selected.id} site={selected.site} />}
    </div>
  );
}
