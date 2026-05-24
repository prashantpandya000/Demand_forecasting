import axios, { AxiosProgressEvent } from 'axios';
import type {
  UploadResponse,
  CleaningSuggestion,
  CleaningResult,
  FeatureResult,
  FeatureInfo,
  FeatureCategoryCount,
  ForecastData,
  AllForecastsResponse,
  AnalyticsGap,
  UnderperformerSKU,
  Recommendation,
  ModelLeaderboard,
  TrainingProgressEvent,
} from '../types';

// ─── Axios Instance ───────────────────────────────────────────────────────────

const api = axios.create({
  baseURL: '/api',
  timeout: 120_000,
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const message =
      error.response?.data?.detail ||
      error.response?.data?.message ||
      error.message ||
      'An unexpected error occurred';
    return Promise.reject(new Error(message));
  }
);

// ─── Upload ───────────────────────────────────────────────────────────────────

export async function uploadFiles(
  files: File[],
  onProgress?: (pct: number) => void
): Promise<UploadResponse> {
  const formData = new FormData();
  files.forEach((file) => formData.append('files[]', file));

  const response = await api.post<UploadResponse>('/upload', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    onUploadProgress: (e: AxiosProgressEvent) => {
      if (onProgress && e.total) {
        onProgress(Math.round((e.loaded / e.total) * 100));
      }
    },
  });
  return response.data;
}

// ─── Cleaning ─────────────────────────────────────────────────────────────────

export async function analyzeData(sessionId: string): Promise<{ suggestions: CleaningSuggestion[] }> {
  const response = await api.post<{ suggestions: CleaningSuggestion[] }>('/clean', { session_id: sessionId });
  return response.data;
}

export async function applyCleaningFixes(
  sessionId: string,
  approvedIds: string[],
  options?: Record<string, unknown>
): Promise<CleaningResult> {
  const response = await api.post<CleaningResult>('/clean/apply', {
    session_id: sessionId,
    approved_ids: approvedIds,
    options: options ?? {},
  });
  return response.data;
}

// ─── Features ─────────────────────────────────────────────────────────────────

export async function generateFeatures(sessionId: string): Promise<FeatureResult> {
  const response = await api.post<FeatureResult>('/features', { session_id: sessionId });
  const raw = response.data as Record<string, unknown>;

  // Normalize backend field names to frontend interface
  const featureList = (raw.feature_list ?? raw.features ?? []) as FeatureInfo[];

  // Normalize each feature item: map feature_type → type, compute null_pct from non_null_count
  const totalFeatures = (typeof raw.total_features === 'number' ? raw.total_features : featureList.length) || 1;
  const features: FeatureInfo[] = featureList.map((f) => ({
    name: f.name,
    type: (f.feature_type ?? f.type ?? 'unknown') as string,
    mean: f.mean ?? null,
    std: f.std ?? null,
    null_pct: f.null_pct ?? (f.non_null_count != null ? Math.max(0, 100 - (f.non_null_count / totalFeatures) * 100) : 0),
    non_null_count: f.non_null_count,
    importance: f.importance,
  }));

  // Build sample_stats category counts
  const sample_stats: FeatureCategoryCount = {
    temporal: 0, lag: 0, rolling: 0, cyclical: 0, external: 0, interaction: 0,
  };
  for (const f of features) {
    const t = f.type.toLowerCase();
    if (t in sample_stats) (sample_stats as Record<string, number>)[t]++;
  }

  // Normalize correlation_matrix
  const rawCorr = raw.correlation_matrix ?? {};
  const correlationMatrix = Array.isArray(rawCorr)
    ? Object.fromEntries((rawCorr as Array<Record<string, unknown>>).map((row) => {
        const feat = row.feature as string;
        const rest = Object.fromEntries(
          Object.entries(row).filter(([k]) => k !== 'feature').map(([k, v]) => [k, v as number])
        );
        return [feat, rest];
      }))
    : rawCorr as Record<string, Record<string, number>>;

  return {
    ...raw,
    features,
    sample_stats,
    correlation_matrix: correlationMatrix,
  } as FeatureResult;
}

// ─── Training (SSE) ───────────────────────────────────────────────────────────

export interface TrainingConfig {
  session_id: string;
  horizon: number;
  metric: string;
  models: string[];
}

export function startTrainingStream(
  config: TrainingConfig,
  onEvent: (event: TrainingProgressEvent) => void,
  onError: (err: Error) => void,
  onComplete: () => void
): () => void {
  const url = `/api/train?${new URLSearchParams({
    session_id: config.session_id,
    horizon: String(config.horizon),
    metric: config.metric,
    models: config.models.join(','),
  }).toString()}`;

  const eventSource = new EventSource(url);

  eventSource.onmessage = (e) => {
    try {
      const parsed: TrainingProgressEvent = JSON.parse(e.data);
      onEvent(parsed);
      if (parsed.type === 'complete' || parsed.type === 'error') {
        eventSource.close();
        if (parsed.type === 'complete') onComplete();
        else onError(new Error(parsed.message ?? 'Training failed'));
      }
    } catch {
      // ignore parse errors on heartbeat lines
    }
  };

  eventSource.onerror = () => {
    eventSource.close();
    onError(new Error('SSE connection lost'));
  };

  // Also support POST body for more complex configs
  return () => eventSource.close();
}

export async function startTrainingPost(
  config: TrainingConfig,
  onEvent: (event: TrainingProgressEvent) => void,
  onError: (err: Error) => void,
  onComplete: () => void
): Promise<() => void> {
  // Fallback: POST then SSE via fetch + ReadableStream
  const response = await fetch('/api/train', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(config),
  });

  if (!response.ok) {
    const err = await response.text();
    throw new Error(err || 'Training request failed');
  }

  const reader = response.body?.getReader();
  if (!reader) throw new Error('No response body');

  const decoder = new TextDecoder();
  let buffer = '';
  let cancelled = false;

  const pump = async () => {
    while (!cancelled) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        if (line.startsWith('data: ')) {
          try {
            const parsed: TrainingProgressEvent = JSON.parse(line.slice(6));
            onEvent(parsed);
            if (parsed.type === 'complete') {
              onComplete();
              return;
            }
            if (parsed.type === 'error') {
              onError(new Error(parsed.message ?? 'Training failed'));
              return;
            }
          } catch {
            // ignore parse errors on heartbeat/comment lines
          }
        }
      }
    }
    // Stream ended without explicit complete event
    onComplete();
  };

  pump().catch(onError);
  return () => {
    cancelled = true;
    reader.cancel();
  };
}

// ─── Forecasting ──────────────────────────────────────────────────────────────

export async function getForecast(
  skuId: string,
  sessionId: string,
  horizon = 3
): Promise<ForecastData> {
  const response = await api.get<ForecastData>(`/forecast/${encodeURIComponent(skuId)}`, {
    params: { session_id: sessionId, horizon },
  });
  return response.data;
}

export async function getAllForecasts(
  sessionId: string,
  horizon = 3
): Promise<AllForecastsResponse> {
  const response = await api.get<AllForecastsResponse>('/forecast/all', {
    params: { session_id: sessionId, horizon },
  });
  return response.data;
}

// ─── Analytics ────────────────────────────────────────────────────────────────

export async function getGapAnalysis(sessionId: string): Promise<{ gaps: AnalyticsGap[] }> {
  const response = await api.get<{ gaps: AnalyticsGap[] }>('/analytics/gaps', {
    params: { session_id: sessionId },
  });
  return response.data;
}

export async function getUnderperformers(
  sessionId: string
): Promise<{ underperformers: UnderperformerSKU[] }> {
  const response = await api.get<{ underperformers: UnderperformerSKU[] }>('/analytics/underperformers', {
    params: { session_id: sessionId },
  });
  return response.data;
}

export async function getRecommendations(
  sessionId: string
): Promise<{ recommendations: Recommendation[] }> {
  const response = await api.get<{ recommendations: Recommendation[] }>('/analytics/recommendations', {
    params: { session_id: sessionId },
  });
  return response.data;
}

export async function getModelLeaderboard(sessionId: string): Promise<ModelLeaderboard> {
  const response = await api.get<ModelLeaderboard>('/models/leaderboard', {
    params: { session_id: sessionId },
  });
  return response.data;
}

export default api;
