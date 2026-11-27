import type { ReactNode } from "react";

// Shared chart styling: recessive grid/axes, text in ink tokens (never the series colour).
export const AXIS = { stroke: "#c9cec7", tick: { fill: "#66707f", fontSize: 12 }, tickLine: false } as const;
export const GRID = { stroke: "#eef0ec", vertical: false } as const;

interface TipItem { name?: string | number; value?: unknown; color?: string; dataKey?: unknown; payload?: Record<string, unknown> }

/** Generic tooltip: pass as <Tooltip content={<ChartTip .../>} />; Recharts injects active/payload/label. */
export function ChartTip({ active, payload, label, labelFormat, valueFormat, extra }: {
  active?: boolean; payload?: readonly TipItem[]; label?: unknown;
  labelFormat?: (l: unknown) => ReactNode; valueFormat?: (v: unknown, item: TipItem) => ReactNode; extra?: (p: Record<string, unknown>) => ReactNode;
}) {
  if (!active || !payload?.length) return null;
  const items = payload.filter((p) => p.value != null);
  return (
    <div className="min-w-44 rounded-xl border border-line bg-white/95 px-3 py-2 text-xs shadow-lg backdrop-blur">
      <p className="mb-1 font-semibold text-ink">{labelFormat ? labelFormat(label) : String(label ?? "")}</p>
      <ul className="space-y-0.5">
        {items.map((p, i) => (
          <li key={i} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-ink-2">
              <span className="h-2 w-2 rounded-full" style={{ background: p.color }} aria-hidden />{p.name}
            </span>
            <span className="font-medium text-ink tabular">{valueFormat ? valueFormat(p.value, p) : String(p.value)}</span>
          </li>
        ))}
      </ul>
      {extra && payload[0]?.payload && <div className="mt-1 border-t border-line-2 pt-1 text-ink-3">{extra(payload[0].payload)}</div>}
    </div>
  );
}
