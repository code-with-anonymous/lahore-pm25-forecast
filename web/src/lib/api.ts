import type { Horizon, InfoResponse, PredictResponse } from "./types";

// Thin client for the existing FastAPI backend (app/main.py). Same origin in production; Vite proxies in dev.
export class ApiError extends Error {
  /** fromApi: the error body came from the FastAPI app (e.g. "origin outside archived data"), not from a missing server. */
  constructor(message: string, public status: number | null, public fromApi = false) { super(message); }
}

const UNREACHABLE = "The forecasting API is not reachable. Start it with: python -m uvicorn app.main:app";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, { ...init, headers: { "content-type": "application/json", ...(init?.headers ?? {}) } });
  } catch {
    throw new ApiError(UNREACHABLE, null);
  }
  if (!res.ok) {
    let detail = `HTTP ${res.status}`, fromApi = false;
    try {
      const body = await res.json();
      if (body && "detail" in body) {
        fromApi = true;
        detail = typeof body.detail === "string" ? body.detail : Array.isArray(body.detail) ? body.detail.map((d: { msg: string }) => d.msg).join("; ") : detail;
      }
    } catch { /* non-JSON error page: no API behind this URL */ }
    throw new ApiError(fromApi ? detail : UNREACHABLE, res.status, fromApi);
  }
  try {
    return (await res.json()) as T;
  } catch {
    throw new ApiError(UNREACHABLE, res.status); // e.g. a static host answering with index.html
  }
}

export const api = {
  health: (signal?: AbortSignal) => request<{ status: string }>("/health", { signal }),
  info: (signal?: AbortSignal) => request<InfoResponse>("/info", { signal }),
  predict: (origin: string, horizon: Horizon, signal?: AbortSignal) =>
    request<PredictResponse>("/predict", { method: "POST", body: JSON.stringify({ origin, horizon }), signal }),
};
