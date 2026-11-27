import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { History, Menu, X } from "lucide-react";
import { Container, cx } from "./ui";
import { ARCHIVE } from "../lib/config";

export const NAV = [
  { to: "/explorer", label: "Forecast Explorer" },
  { to: "/insights", label: "Air Quality" },
  { to: "/performance", label: "Performance" },
  { to: "/explainability", label: "Explainability" },
  { to: "/uncertainty", label: "Uncertainty" },
  { to: "/methodology", label: "Methodology" },
];

export function Logo() {
  return (
    <Link to="/" className="flex items-center gap-2.5 rounded-lg" aria-label="Lahore PM2.5 Forecasting, home">
      <svg viewBox="0 0 32 32" className="h-8 w-8" aria-hidden>
        <rect width="32" height="32" rx="8" fill="#0f1b2d" />
        <path d="M6 21c4-6 7 2 10-3s6-7 10-4" fill="none" stroke="#5cc8a0" strokeWidth="2.5" strokeLinecap="round" />
        <circle cx="26" cy="14" r="2.5" fill="#f2b53a" />
      </svg>
      <span className="leading-tight">
        <span className="block text-sm font-semibold text-ink">Lahore PM2.5</span>
        <span className="block text-[11px] text-ink-3">Weather-aware forecasting study</span>
      </span>
    </Link>
  );
}

export default function Layout() {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => { setOpen(false); window.scrollTo(0, 0); }, [pathname]);

  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-2 focus:z-50 focus:rounded focus:bg-white focus:px-3 focus:py-2">Skip to content</a>
      <div className="bg-ink text-[13px] text-white/85">
        <Container className="flex items-center gap-2 py-2">
          <History className="h-4 w-4 shrink-0 text-[#f2b53a]" aria-hidden />
          <p><span className="font-medium text-white">Historical demonstration.</span> Data and forecasts cover May 2019 – Feb 2025; the Lahore monitor stopped reporting in February 2025. This is not a live forecast.{ARCHIVE && " All results are read from saved files."}</p>
        </Container>
      </div>
      <header className="sticky top-0 z-40 border-b border-line bg-white/90 backdrop-blur">
        <Container className="flex h-16 items-center justify-between gap-4">
          <Logo />
          <nav aria-label="Main" className="hidden lg:block">
            <ul className="flex items-center gap-1">
              {NAV.map((n) => (
                <li key={n.to}>
                  <NavLink to={n.to} className={({ isActive }) => cx("rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                    isActive ? "bg-leaf-soft text-leaf" : "text-ink-2 hover:bg-line-2 hover:text-ink")}>{n.label}</NavLink>
                </li>
              ))}
            </ul>
          </nav>
          <button type="button" className="rounded-lg p-2 text-ink-2 hover:bg-line-2 lg:hidden" aria-expanded={open} aria-controls="mobile-nav"
            onClick={() => setOpen(!open)} aria-label={open ? "Close menu" : "Open menu"}>
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </Container>
        {open && (
          <nav id="mobile-nav" aria-label="Main" className="border-t border-line bg-white lg:hidden">
            <Container className="py-2">
              <ul className="grid gap-1">
                {NAV.map((n) => (
                  <li key={n.to}><NavLink to={n.to} className={({ isActive }) => cx("block rounded-lg px-3 py-2.5 text-sm font-medium",
                    isActive ? "bg-leaf-soft text-leaf" : "text-ink-2 hover:bg-line-2")}>{n.label}</NavLink></li>
                ))}
              </ul>
            </Container>
          </nav>
        )}
      </header>
      <main id="main" className="flex-1"><Outlet /></main>
      <Footer />
    </div>
  );
}

function Footer() {
  return (
    <footer className="mt-10 border-t border-line bg-white">
      <Container className="grid gap-8 py-10 sm:grid-cols-2 lg:grid-cols-4">
        <div className="sm:col-span-2">
          <Logo />
          <p className="mt-4 max-w-md text-sm leading-relaxed text-ink-3">
            An independent applied machine-learning study of 24, 48 and 72-hour PM2.5 forecasts for one reference monitor in Lahore,
            with chronological evaluation, prediction intervals and explainability. Not novel research and not an operational
            forecast; not for health decisions.
          </p>
        </div>
        <div>
          <p className="text-sm font-semibold text-ink">Explore</p>
          <ul className="mt-3 space-y-2 text-sm">
            {NAV.map((n) => <li key={n.to}><Link className="text-ink-3 hover:text-ink" to={n.to}>{n.label}</Link></li>)}
          </ul>
        </div>
        <div>
          <p className="text-sm font-semibold text-ink">Data &amp; credits</p>
          <ul className="mt-3 space-y-2 text-sm text-ink-3">
            <li>PM2.5: US Department of State (StateAir), via <a className="underline hover:text-ink" href="https://openaq.org" target="_blank" rel="noreferrer">OpenAQ</a></li>
            <li>Weather: <a className="underline hover:text-ink" href="https://open-meteo.com" target="_blank" rel="noreferrer">Open-Meteo</a> (CC BY 4.0): ERA5 and JMA GSM</li>
            <li><a className="underline hover:text-ink" href="https://github.com/code-with-anonymous/lahore-pm25-forecast" target="_blank" rel="noreferrer">Source code on GitHub</a></li>
            {!ARCHIVE && <li><a className="underline hover:text-ink" href="/docs">API documentation</a></li>}
          </ul>
        </div>
      </Container>
    </footer>
  );
}
