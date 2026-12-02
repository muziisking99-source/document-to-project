/** Lazy-loaded profitability bars (§21 code splitting). */
export function ProfitChart({
  rows,
}: {
  rows: { schoolName: string; margin: number; departmentIncome: number }[];
}) {
  const max = Math.max(1, ...rows.map((r) => Math.abs(r.margin)));
  return (
    <section className="glass-panel rounded-2xl p-4">
      <h2 className="text-sm font-semibold">Margin by school</h2>
      <ul className="mt-4 space-y-3">
        {rows.map((r) => (
          <li key={r.schoolName}>
            <div className="flex justify-between text-sm">
              <span className="truncate">{r.schoolName}</span>
              <span>R{r.margin.toFixed(0)}</span>
            </div>
            <div className="mt-1 h-2 overflow-hidden rounded-full bg-muted">
              <div
                className={`h-full ${r.margin >= 0 ? "bg-primary" : "bg-destructive"}`}
                style={{ width: `${Math.min(100, (Math.abs(r.margin) / max) * 100)}%` }}
              />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
