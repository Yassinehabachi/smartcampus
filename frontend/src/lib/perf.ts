import { useSyncExternalStore } from 'react';

/**
 * Tiny in-memory telemetry for the API calls the browser makes.
 *
 * Every `fetch` that goes through `lib/api.ts` records one sample here: path, duration,
 * HTTP status. The Système page reads it to show the real latency of this session, which is
 * what a developer actually wants when the UI "feels slow" - no backend, no external service,
 * and nothing is sent anywhere.
 */
export interface ApiSample {
  path: string;
  ms: number;
  ok: boolean;
  at: number;
}

export interface PerfSnapshot {
  count: number;
  errors: number;
  lastMs: number | null;
  lastPath: string | null;
  p50: number | null;
  p95: number | null;
  /** Newest last, at most 24 samples, for the sparkline. */
  recent: ApiSample[];
}

const MAX_SAMPLES = 60;
const SPARKLINE = 24;
const samples: ApiSample[] = [];
const listeners = new Set<() => void>();
let snapshot: PerfSnapshot = empty();
let version = 0;

function empty(): PerfSnapshot {
  return { count: 0, errors: 0, lastMs: null, lastPath: null, p50: null, p95: null, recent: [] };
}

/** Nearest-rank percentile on a sorted copy; null when there is no sample yet. */
function percentile(sorted: number[], ratio: number): number | null {
  if (sorted.length === 0) return null;
  const rank = Math.ceil(ratio * sorted.length) - 1;
  return sorted[Math.min(Math.max(rank, 0), sorted.length - 1)];
}

function recompute() {
  const durations = samples.map((sample) => sample.ms).sort((a, b) => a - b);
  const last = samples[samples.length - 1];
  snapshot = {
    count: samples.length,
    errors: samples.filter((sample) => !sample.ok).length,
    lastMs: last ? Math.round(last.ms) : null,
    lastPath: last ? last.path : null,
    p50: percentile(durations, 0.5),
    p95: percentile(durations, 0.95),
    recent: samples.slice(-SPARKLINE),
  };
  version += 1;
  listeners.forEach((listener) => listener());
}

export const perfStore = {
  record(path: string, ms: number, ok: boolean) {
    samples.push({ path, ms, ok, at: Date.now() });
    if (samples.length > MAX_SAMPLES) samples.splice(0, samples.length - MAX_SAMPLES);
    recompute();
  },
  reset() {
    samples.length = 0;
    recompute();
  },
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  },
  getSnapshot(): PerfSnapshot {
    return snapshot;
  },
  /** Stable identity for useSyncExternalStore: recomputed only when a sample lands. */
  getVersion() {
    return version;
  },
};

/** Live view of the session's API telemetry. */
export function useApiTelemetry(): PerfSnapshot {
  return useSyncExternalStore(perfStore.subscribe, perfStore.getSnapshot, perfStore.getSnapshot);
}
