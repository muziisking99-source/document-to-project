import { useMemo, useRef, useState, type ReactNode } from "react";

/** Lightweight windowed list for large Admin tables (§21). */
export function VirtualList<T>({
  items,
  rowHeight = 44,
  height = 360,
  renderRow,
}: {
  items: T[];
  rowHeight?: number;
  height?: number;
  renderRow: (item: T, index: number) => ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const visible = Math.ceil(height / rowHeight) + 4;
  const start = Math.max(0, Math.floor(scrollTop / rowHeight) - 2);
  const end = Math.min(items.length, start + visible);
  const slice = useMemo(() => items.slice(start, end), [items, start, end]);

  return (
    <div
      ref={ref}
      className="overflow-auto"
      style={{ height }}
      onScroll={(e) => setScrollTop((e.target as HTMLDivElement).scrollTop)}
    >
      <div style={{ height: items.length * rowHeight, position: "relative" }}>
        <div style={{ transform: `translateY(${start * rowHeight}px)` }}>
          {slice.map((item, i) => (
            <div key={start + i} style={{ height: rowHeight }}>
              {renderRow(item, start + i)}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
