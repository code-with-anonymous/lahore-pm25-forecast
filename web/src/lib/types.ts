// Shapes of the JSON files written by `python run.py webdata` (src/webdata.py) and of the FastAPI responses.

export type Horizon = 24 | 48 | 72;
export const HORIZONS: Horizon[] = [24, 48, 72];
export type ModelKey =
  | "persistence" | "mean24" | "snaive_weekly"
  | "ridge_A" | "ridge_B" | "ridge_C"
  | "lgbm_A" | "lgbm_B" | "lgbm_C";
export type Season = "winter" | "pre_monsoon" | "monsoon" | "post_monsoon";

export interface Summary {
  station: { name: string; openaq_location_id: number; source: string; lat: number; lon: number; grade: string };
  span: { first: string; last_file: string; last_valid: string };
  audit: {
    span_years: number; readings: number; sentinel_minus999: number; dup_timestamps: number; negative: number;
    zero: number; max: number; stuck_hours_excluded: number; months_total: number; months_ge_80pct: number;
    gap_counts: Record<string, number>; longest_gap_h: number; longest_gap_start: string;
    completeness_overall: number; usable_years_equiv: number;
  };
  naive_completeness: number;
  cleaning: { invalid: Record<string, number>; interpolated_hours: number; valid_obs_frac: number; with_interp_frac: number; valid_hours: number };
  seasons_adequate: { winter: string[]; monsoon: string[] };
  monthly_completeness: { year: number; month: number; completeness: number }[];
  design: { horizons: number[]; test_start: string; test_end: string; cv_val_starts: string[]; gap_h: number; seed: number;
            seasons: Record<Season, number[]>; max_interp_gap_h: number };
  test_run_utc: string;
  episode_threshold_test: number[];
}

export interface SummaryRow {
  horizon: number; model: ModelKey;
  mae_mean: number; rmse_mean: number; bias_mean: number; r2_mean: number; skill_mae_mean: number; skill_rmse_mean: number;
  mae_sd: number; rmse_sd: number; bias_sd: number; r2_sd: number; skill_mae_sd: number; skill_rmse_sd: number; n_total: number;
}
export interface TestRow { horizon: number; model: ModelKey; n: number; mae: number; rmse: number; bias: number; r2: number; skill_mae: number; skill_rmse: number }
export interface GroupRow { horizon: number; model: ModelKey; n: number; mae: number; rmse: number; bias: number; r2: number; skill_mae: number }
export interface SeasonRow extends GroupRow { season: Season }
export interface EpisodeRow extends GroupRow { episode: "episode" | "non_episode"; episode_threshold?: number | null; y_mean?: number }
export interface WorstDay { horizon: number; date: string; mae: number; bias: number; y_mean: number; n: number }
export interface Metrics {
  cv_summary: SummaryRow[];
  cv_folds: { horizon: number; fold: number; model: ModelKey; n: number; mae: number; rmse: number; bias: number; skill_mae: number }[];
  test: TestRow[];
  test_by_season: SeasonRow[];
  test_episodes: EpisodeRow[];
  cv_by_season: SeasonRow[];
  cv_episodes: EpisodeRow[];
  worst_days: WorstDay[];
  episode_thresholds_cv: { horizon: number; fold: number; p90_train_target: number }[];
}

export interface IntervalRow { horizon: number; kind: "raw" | "cqr"; season: Season | "all"; Q: number; fset: string; n: number; coverage: number; width: number; below: number; above: number }
export interface Intervals {
  test: IntervalRow[];
  cv: { horizon: number; kind: "raw" | "cqr"; coverage_mean: number; coverage_std: number; width_mean: number; width_std: number }[];
  cv_by_season: { horizon: number; kind: "raw" | "cqr"; season: Season; coverage: number; width: number }[];
  conformal_offset: Record<string, number>;
}

export type FeatureGroup = "PM2.5 history" | "calendar" | "past weather" | "forecast weather";
export interface Shap {
  features: { horizon: number; feature: string; group: FeatureGroup; shap_mean: number; shap_sd: number; perm_mean: number }[];
  groups: { horizon: number; group: FeatureGroup; mean: number; std: number }[];
  stability: { horizon: number; pair: "fold_vs_fold" | "shap_vs_perm"; spearman_mean: number; spearman_min: number;
               kendall_mean: number; kendall_min: number; top10_overlap_mean: number; top10_overlap_min: number }[];
}

export interface SeriesDaily { start: string; mean: (number | null)[]; max: (number | null)[]; valid_hours: number[] }
export interface Quantiles { n: number; mean: number; p10: number; p25: number; p50: number; p75: number; p90: number }
export interface Climatology {
  by_season: (Quantiles & { season: Season })[];
  by_month: (Quantiles & { month: number })[];
  diurnal: { hour: number; winter: number; monsoon: number }[];
  year_month: { ym: string; mean: number | null; completeness: number }[];
  histogram: { edges: number[]; counts: number[]; n: number };
}

export type PredCol = "y" | "persistence" | "ridge_C" | "lgbm_A" | "lgbm_C" | "lo" | "q50" | "hi";
export type TestDaily = Record<string, { start: string } & Record<PredCol, (number | null)[]>>;
export type TestHourly = Record<string, { t0: string; offset_h: number[] } & Record<PredCol, (number | null)[]>>;
export interface ObsHourly { t0: string; pm25: (number | null)[] }

// FastAPI (app/main.py)
export interface PredictResponse {
  origin: string; target_time: string; horizon: Horizon; pm25_forecast: number;
  interval_80: { lower: number; upper: number; nominal_coverage: number };
  persistence: number; observed_at_target: number | null;
  period: "development (in training data)" | "hold-out test (out-of-sample)" | "after test window";
  caveats: string[];
}
export interface InfoResponse {
  station: string; timezone: string; trained_on: string; test_window: [string, string];
  horizons: number[]; origin_range: [string, string]; model: string; caveats: string[];
}
