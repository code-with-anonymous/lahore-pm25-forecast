import { useMemo } from "react";
import type { SeriesDaily } from "../lib/types";
import { dayToMs, pktParts } from "../lib/format";

/**
 * Hero illustration: Lahore skyline under a haze layer, wind streamlines, and the REAL weekly-mean PM2.5
 * record from the monitor (series_daily.json) drawn across the sky. No fabricated values.
 */
export default function HeroArt({ series }: { series: SeriesDaily | null }) {
  const W = 560, H = 420, top = 70, base = 300, yMax = 550;
  const { path, area, years } = useMemo(() => {
    if (!series) return { path: "", area: "", years: [] as { x: number; y: number }[] };
    const n = series.mean.length, wk = 7, pts: (number | null)[] = [];
    for (let i = 0; i < n; i += wk) {
      const v = series.mean.slice(i, i + wk).filter((x): x is number => x != null);
      pts.push(v.length >= 3 ? v.reduce((a, b) => a + b, 0) / v.length : null);
    }
    const x = (i: number) => 24 + (i / (pts.length - 1)) * (W - 48);
    const y = (v: number) => base - (Math.min(v, yMax) / yMax) * (base - top);
    let d = "", a = "", seg: [number, number][] = [];
    const flush = () => {
      if (seg.length > 1) {
        const line = seg.map(([px, py], j) => `${j ? "L" : "M"}${px.toFixed(1)},${py.toFixed(1)}`).join("");
        d += line;
        a += `${line}L${seg[seg.length - 1][0].toFixed(1)},${base}L${seg[0][0].toFixed(1)},${base}Z`;
      }
      seg = [];
    };
    pts.forEach((v, i) => (v == null ? flush() : seg.push([x(i), y(v)])));
    flush();
    const start = dayToMs(series.start);
    const yrs: { x: number; y: number }[] = [];
    for (let i = 0; i < pts.length; i++) {
      const p = pktParts(start + i * wk * 86400000);
      if (p.m === 0 && p.d <= 7) yrs.push({ x: x(i), y: p.y });
    }
    return { path: d, area: a, years: yrs };
  }, [series]);

  return (
    <figure className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img"
        aria-label="Illustration of the Lahore skyline under haze, with the real weekly mean PM2.5 record from 2019 to 2025 drawn across the sky; peaks occur every winter.">
        <defs>
          <linearGradient id="sky" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#e9f1fb" />
            <stop offset="0.55" stopColor="#f3efe6" />
            <stop offset="1" stopColor="#efe3cf" />
          </linearGradient>
          <linearGradient id="pmfill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#c98a2b" stopOpacity="0.45" />
            <stop offset="1" stopColor="#c98a2b" stopOpacity="0.04" />
          </linearGradient>
          <radialGradient id="sun" cx="0.5" cy="0.5" r="0.5">
            <stop offset="0" stopColor="#f6c56b" stopOpacity="0.9" />
            <stop offset="1" stopColor="#f6c56b" stopOpacity="0" />
          </radialGradient>
          <clipPath id="frame"><rect x="0" y="0" width={W} height={H} rx="28" /></clipPath>
        </defs>
        <g clipPath="url(#frame)">
          <rect width={W} height={H} fill="url(#sky)" />
          <circle cx="455" cy="92" r="70" fill="url(#sun)" />
          <circle cx="455" cy="92" r="18" fill="#f2c063" opacity="0.55" />
          {/* wind streamlines */}
          <g fill="none" stroke="#7aa7d9" strokeWidth="1.6" strokeLinecap="round" opacity="0.55">
            <path d="M20 118c60-18 110 14 170-2s90-22 140-6" />
            <path d="M60 150c50-14 95 10 150-4s80-18 120-4" strokeDasharray="2 6" />
            <path d="M300 60c40-10 70 6 110-4" />
          </g>
          {/* real data: weekly mean PM2.5 */}
          {series && (
            <g>
              {[100, 300, 500].map((v) => {
                const yy = base - (v / yMax) * (base - top);
                return <g key={v}><line x1="24" x2={W - 24} y1={yy} y2={yy} stroke="#0f1b2d" strokeOpacity="0.07" />
                  <text x="28" y={yy - 4} fontSize="10" fill="#66707f">{v}</text></g>;
              })}
              <path d={area} fill="url(#pmfill)" />
              <path d={path} fill="none" stroke="#8a5a14" strokeWidth="1.6" strokeLinejoin="round" />
              {years.map((t) => <text key={t.y} x={t.x} y={base + 14} fontSize="10" fill="#66707f" textAnchor="middle">{t.y}</text>)}
            </g>
          )}
          {/* haze */}
          <rect x="0" y="250" width={W} height="80" fill="#e7d8bd" opacity="0.45" />
          {/* skyline: Minar-e-Pakistan, Badshahi Mosque domes and minarets, city blocks */}
          <g fill="#0f1b2d">
            <path d="M0 420V352h30v-16h26v22h22v-30h30v28h18v-12h22v58z" opacity="0.88" />
            <path d="M166 420v-62l6-6 6 6v-30l4-58h4l4 58v30l6-6 6 6v62z" />
            <rect x="174" y="246" width="16" height="6" rx="2" />
            <path d="M232 420v-44h12v-8a26 26 0 0 1 52 0v8h10v-8a16 16 0 0 1 32 0v8h10v-8a26 26 0 0 1 52 0v8h12v44z" />
            <path d="M230 420V322l5-10 5 10v98zM392 420V322l5-10 5 10v98z" />
            <path d="M430 420v-48h24v-20h22v34h20v-14h30v-26h34v74z" opacity="0.88" />
          </g>
          <rect x="0" y="404" width={W} height="16" fill="#0f1b2d" />
        </g>
      </svg>
      <figcaption className="mt-3 text-xs leading-snug text-ink-3">
        Curve: real weekly-mean PM2.5 (µg/m³) at the US Consulate monitor, Lahore, May 2019 – Feb 2025 (values above 550 clipped).
        Gaps are missing data, most visibly the 2022 outage.
      </figcaption>
    </figure>
  );
}
