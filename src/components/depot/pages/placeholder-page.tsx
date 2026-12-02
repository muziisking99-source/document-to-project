export function PlaceholderPage({ title, note }: { title: string; note: string }) {
  return (
    <div className="depot-page-in">
      <section className="glass-panel rounded-2xl p-6">
        <h1 className="text-xl font-semibold">{title}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{note}</p>
      </section>
    </div>
  );
}
