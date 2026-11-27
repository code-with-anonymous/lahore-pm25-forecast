import { useId, useState, type ReactNode } from "react";
import { CircleAlert, Info, LoaderCircle, TriangleAlert, Table } from "lucide-react";

export function cx(...c: (string | false | null | undefined)[]) { return c.filter(Boolean).join(" "); }

export function Container({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx("mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-8", className)}>{children}</div>;
}

export function PageHeader({ eyebrow, title, lead, children }: { eyebrow: string; title: string; lead: ReactNode; children?: ReactNode }) {
  return (
    <header className="border-b border-line bg-gradient-to-b from-white to-canvas">
      <Container className="py-10 sm:py-14">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-leaf">{eyebrow}</p>
        <h1 className="mt-3 max-w-3xl font-serif text-3xl font-semibold leading-tight text-ink sm:text-4xl">{title}</h1>
        <div className="mt-4 max-w-3xl text-base leading-relaxed text-ink-2 sm:text-lg">{lead}</div>
        {children}
      </Container>
    </header>
  );
}

export function Section({ id, title, kicker, intro, children, className }: {
  id?: string; title?: string; kicker?: string; intro?: ReactNode; children: ReactNode; className?: string;
}) {
  return (
    <section id={id} className={cx("py-10 sm:py-14", className)}>
      <Container>
        {kicker && <p className="text-xs font-semibold uppercase tracking-[0.14em] text-leaf">{kicker}</p>}
        {title && <h2 className="mt-2 font-serif text-2xl font-semibold text-ink sm:text-3xl">{title}</h2>}
        {intro && <div className="mt-3 max-w-3xl leading-relaxed text-ink-2">{intro}</div>}
        <div className={cx(title || intro ? "mt-8" : "")}>{children}</div>
      </Container>
    </section>
  );
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx("min-w-0 rounded-2xl border border-line bg-card shadow-[0_1px_2px_rgba(15,27,45,0.04),0_8px_24px_-12px_rgba(15,27,45,0.08)]", className)}>{children}</div>;
}

export function StatTile({ label, value, sub, accent = "ink" }: { label: string; value: ReactNode; sub?: ReactNode; accent?: "ink" | "leaf" | "sky" | "amber" | "alert" }) {
  const color = { ink: "text-ink", leaf: "text-leaf", sky: "text-sky", amber: "text-amber", alert: "text-alert" }[accent];
  return (
    <Card className="p-5">
      <p className="text-sm text-ink-3">{label}</p>
      <p className={cx("mt-1 text-3xl font-semibold tracking-tight tabular", color)}>{value}</p>
      {sub && <p className="mt-1 text-sm leading-snug text-ink-3">{sub}</p>}
    </Card>
  );
}

const CALLOUT = {
  info: { icon: Info, box: "border-sky/25 bg-sky-soft", ic: "text-sky", label: "Note" },
  warning: { icon: TriangleAlert, box: "border-amber/30 bg-amber-soft", ic: "text-amber", label: "Caution" },
  critical: { icon: CircleAlert, box: "border-alert/25 bg-alert-soft", ic: "text-alert", label: "Limitation" },
  finding: { icon: Info, box: "border-leaf/25 bg-leaf-soft", ic: "text-leaf", label: "Finding" },
};
export function Callout({ kind = "info", title, children, className }: { kind?: keyof typeof CALLOUT; title: string; children?: ReactNode; className?: string }) {
  const c = CALLOUT[kind];
  const Icon = c.icon;
  return (
    <div role="note" className={cx("flex gap-3 rounded-xl border p-4", c.box, className)}>
      <Icon className={cx("mt-0.5 h-5 w-5 shrink-0", c.ic)} aria-hidden />
      <div className="min-w-0">
        <p className="font-semibold text-ink"><span className="sr-only">{c.label}: </span>{title}</p>
        {children && <div className="mt-1 text-sm leading-relaxed text-ink-2">{children}</div>}
      </div>
    </div>
  );
}

export function Badge({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "leaf" | "sky" | "amber" | "alert" }) {
  const t = { neutral: "bg-line-2 text-ink-2 ring-line", leaf: "bg-leaf-soft text-leaf ring-leaf/20", sky: "bg-sky-soft text-sky ring-sky/20",
              amber: "bg-amber-soft text-amber ring-amber/25", alert: "bg-alert-soft text-alert ring-alert/20" }[tone];
  return <span className={cx("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset", t)}>{children}</span>;
}

export function Segmented<T extends string | number>({ label, options, value, onChange, format }: {
  label: string; options: readonly T[]; value: T; onChange: (v: T) => void; format?: (v: T) => string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-xl border border-line bg-white p-1 shadow-sm">
      {options.map((o) => (
        <button key={String(o)} type="button" role="radio" aria-checked={o === value} onClick={() => onChange(o)}
          className={cx("rounded-lg px-3 py-1.5 text-sm font-medium transition-colors",
            o === value ? "bg-ink text-white" : "text-ink-2 hover:bg-line-2")}>
          {format ? format(o) : String(o)}
        </button>
      ))}
    </div>
  );
}

/** Chart frame: title, explanation, the chart, an optional legend row and an accessible data-table view. */
export function ChartCard({ title, subtitle, legend, children, table, footnote, actions, className }: {
  title: string; subtitle?: ReactNode; legend?: ReactNode; children: ReactNode; table?: ReactNode; footnote?: ReactNode;
  actions?: ReactNode; className?: string;
}) {
  const [showTable, setShowTable] = useState(false);
  const id = useId();
  return (
    <Card className={cx("p-5 sm:p-6", className)}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-base font-semibold text-ink">{title}</h3>
          {subtitle && <p className="mt-1 text-sm leading-snug text-ink-3">{subtitle}</p>}
        </div>
        {actions}
      </div>
      {legend && <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-sm text-ink-2">{legend}</div>}
      <div className="mt-4">{children}</div>
      {(footnote || table) && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line-2 pt-3">
          <div className="text-xs leading-snug text-ink-3">{footnote}</div>
          {table && (
            <button type="button" aria-expanded={showTable} aria-controls={id} onClick={() => setShowTable(!showTable)}
              className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-ink-2 hover:bg-line-2">
              <Table className="h-3.5 w-3.5" aria-hidden /> {showTable ? "Hide" : "Show"} data table
            </button>
          )}
        </div>
      )}
      {table && showTable && <div id={id} className="mt-3 overflow-x-auto">{table}</div>}
    </Card>
  );
}

export function LegendItem({ color, label, dashed, band }: { color: string; label: string; dashed?: boolean; band?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2">
      {band ? <span className="h-3 w-5 rounded-sm" style={{ background: color }} aria-hidden />
        : <span className="h-0.5 w-5 rounded" style={{ background: dashed ? `repeating-linear-gradient(90deg, ${color} 0 4px, transparent 4px 7px)` : color, height: 2 }} aria-hidden />}
      {label}
    </span>
  );
}
export function LegendSwatch({ color, label }: { color: string; label: string }) {
  return <span className="inline-flex items-center gap-2"><span className="h-3 w-3 rounded-[3px]" style={{ background: color }} aria-hidden />{label}</span>;
}

export function DataTable({ columns, rows, caption }: { columns: string[]; rows: (string | number)[][]; caption?: string }) {
  return (
    <div className="relative max-w-full overflow-x-auto">
    <table className="w-full min-w-[480px] border-collapse text-sm">
      {caption && <caption className="mb-2 text-left text-xs text-ink-3">{caption}</caption>}
      <thead>
        <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-3">
          {columns.map((c) => <th key={c} scope="col" className="py-2 pr-4 font-medium">{c}</th>)}
        </tr>
      </thead>
      <tbody className="tabular">
        {rows.map((r, i) => (
          <tr key={i} className="border-b border-line-2 last:border-0">
            {r.map((v, j) => <td key={j} className={cx("py-2 pr-4", j === 0 ? "font-medium text-ink" : "text-ink-2")}>{v}</td>)}
          </tr>
        ))}
      </tbody>
    </table>
    </div>
  );
}

export function Loading({ label = "Loading results…", className }: { label?: string; className?: string }) {
  return (
    <div role="status" className={cx("flex min-h-40 items-center justify-center gap-2 text-sm text-ink-3", className)}>
      <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden /> {label}
    </div>
  );
}

export function ErrorState({ title = "Could not load this data", message, hint }: { title?: string; message: string; hint?: ReactNode }) {
  return (
    <div role="alert" className="rounded-xl border border-alert/25 bg-alert-soft p-4 text-sm">
      <p className="flex items-center gap-2 font-semibold text-ink"><CircleAlert className="h-4 w-4 text-alert" aria-hidden />{title}</p>
      <p className="mt-1 text-ink-2">{message}</p>
      {hint && <div className="mt-2 text-ink-3">{hint}</div>}
    </div>
  );
}

/** Render children once all named data sets have loaded; shows loading/error states otherwise. */
export function Gate<T>({ state, children, hint }: { state: { data: T | null; error: string | null; loading: boolean }; children: (d: T) => ReactNode; hint?: ReactNode }) {
  if (state.loading) return <Loading />;
  if (state.error || !state.data) return <ErrorState message={state.error ?? "No data"} hint={hint ?? <>Regenerate it with <code className="rounded bg-white px-1">python run.py webdata</code>.</>} />;
  return <>{children(state.data)}</>;
}
