import { useEffect, useState } from "react";
import { ARCHIVE } from "./config";
import type { Climatology, Intervals, Metrics, ObsHourly, SeriesDaily, Shap, Summary, TestDaily, TestHourly } from "./types";

// Static results exported from the repository by `python run.py webdata`.
// Aggregates are committed; the two hourly files are generated locally (not committed: close to raw data).
interface DataFiles {
  summary: Summary; metrics: Metrics; intervals: Intervals; shap: Shap; series_daily: SeriesDaily;
  climatology: Climatology; test_daily: TestDaily; test_hourly: TestHourly; obs_hourly: ObsHourly;
}
export type DataName = keyof DataFiles;
export const LOCAL_ONLY: DataName[] = ["test_hourly", "obs_hourly"];

const cache = new Map<DataName, Promise<unknown>>();

export function loadData<K extends DataName>(name: K): Promise<DataFiles[K]> {
  if (!cache.has(name)) {
    const file = ARCHIVE && name === "obs_hourly" ? "obs_hourly_test" : name;
    const p = fetch(`/data/${file}.json`).then((r) => {
      if (!r.ok) throw new Error(`${name}.json not found (HTTP ${r.status})`);
      return r.json();
    });
    p.catch(() => cache.delete(name)); // allow retry
    cache.set(name, p);
  }
  return cache.get(name) as Promise<DataFiles[K]>;
}

export interface AsyncState<T> { data: T | null; error: string | null; loading: boolean }

export function useData<K extends DataName>(name: K): AsyncState<DataFiles[K]> {
  const [state, setState] = useState<AsyncState<DataFiles[K]>>({ data: null, error: null, loading: true });
  useEffect(() => {
    let alive = true;
    loadData(name)
      .then((d) => alive && setState({ data: d, error: null, loading: false }))
      .catch((e: Error) => alive && setState({ data: null, error: e.message, loading: false }));
    return () => { alive = false; };
  }, [name]);
  return state;
}
