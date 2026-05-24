// ─── Enums ───────────────────────────────────────────────────────────────────

export enum WizardStep {
  UPLOAD = 1,
  CLEAN = 2,
  FEATURES = 3,
  TRAIN = 4,
  DASHBOARD = 5,
}

// ─── Upload / Column Mapping ──────────────────────────────────────────────────

export interface ColumnMapping {
  detected_column: string;
  mapped_field: string;
  confidence: number;
  data_type: string;
}

export interface CompletenessStats {
  [column: string]: number; // 0-100 percentage
}

export interface UploadResponse {
  session_id: string;
  filename: string;
  detected_columns: string[];
  column_mapping: ColumnMapping[];
  completeness_stats: CompletenessStats;
  preview_rows: Record<string, unknown>[];
  missing_required_fields: string[];
  matched_optional_fields: string[];
  total_rows: number;
  sku_count: number;
  date_range: {
    start: string | null;
    end: string | null;
  };
}

// ─── Cleaning ─────────────────────────────────────────────────────────────────

export type IssueSeverity = 'critical' | 'warning' | 'info';
export type IssueType =
  | 'missing_values'
  | 'outlier'
  | 'duplicate'
  | 'date_gap'
  | 'negative_sales'
  | 'format_error'
  | 'type_mismatch'
  | 'zero_sales_streak';

export interface CleaningSuggestion {
  id: string;
  issue_type: IssueType;
  severity: IssueSeverity;
  affected_rows: number;
  description: string;
  suggested_fix: string;
  auto_applicable: boolean;
}

export interface AuditLogEntry {
  timestamp: string;
  operation: string;
  rows_affected: number;
  details?: string;   // used by some components
  detail?: string;    // field name from backend
}

export interface CleaningResult {
  cleaned_stats: {
    rows_removed: number;
    values_imputed: number;
    outliers_capped: number;
    duplicates_removed: number;
    total_rows_before: number;
    total_rows_after: number;
  };
  audit_log: AuditLogEntry[];
}

// ─── Features ─────────────────────────────────────────────────────────────────

export interface FeatureInfo {
  name: string;
  type: string;           // 'temporal' | 'lag' | 'rolling' | 'cyclical' | 'external' etc.
  feature_type?: string;  // backend alias
  mean: number | null;
  std: number | null;
  null_pct: number;
  non_null_count?: number;
  importance?: number;
}

export interface FeatureCategoryCount {
  temporal: number;
  lag: number;
  rolling: number;
  cyclical: number;
  external: number;
  interaction: number;
  [key: string]: number;
}

export interface FeatureResult {
  session_id?: string;
  total_features?: number;
  features: FeatureInfo[];
  feature_list?: FeatureInfo[];       // backend field name
  sample_stats: FeatureCategoryCount;
  sample_statistics?: Record<string, unknown>;
  correlation_matrix: Record<string, Record<string, number>> | unknown[];
  target_correlations?: Array<{ feature: string; correlation_with_target: number }>;
}

// ─── Training ─────────────────────────────────────────────────────────────────

export type TrainingEventType =
  | 'start'
  | 'sku_start'
  | 'model_start'
  | 'model_done'
  | 'sku_done'
  | 'complete'
  | 'error'
  | 'progress';

export interface TrainingProgressEvent {
  type: TrainingEventType;
  sku_id?: string;
  model?: string;
  progress?: number; // 0-100
  metric_value?: number;
  metric_name?: string;
  message?: string;
  timestamp?: string;
  result?: TrainingResult; // populated on type === 'complete'
}

export interface ModelMetrics {
  mae: number;
  rmse: number;
  mape: number;
  r2: number;
  smape?: number;
}

export interface SKUResult {
  sku_id: string;
  best_model: string;
  metrics: ModelMetrics;
  training_time_ms: number;
  rank?: number;
}

export interface ModelDistribution {
  model: string;
  count: number;
  percentage: number;
}

export interface TrainingResult {
  session_id: string;
  total_skus: number;
  successful_skus: number;
  failed_skus: number;
  avg_metrics: ModelMetrics;
  model_distribution: ModelDistribution[];
  sku_results: SKUResult[];
  top_performers: SKUResult[];
  hardest_skus: SKUResult[];
  training_duration_s: number;
}

// ─── Forecasting ──────────────────────────────────────────────────────────────

export interface ForecastPoint {
  date: string;
  actual?: number;
  fitted?: number;
  forecast?: number;
  is_future: boolean;
}

export interface ConfidenceInterval {
  date: string;
  lower_80: number;
  upper_80: number;
  lower_95: number;
  upper_95: number;
}

export interface ForecastComponents {
  date: string;
  trend: number;
  seasonal: number;
  residual: number;
  event_lift: number;
}

export interface EventAnnotation {
  date_start: string;
  date_end: string;
  label: string;
  color: string;
  type: 'holiday' | 'event' | 'promotion' | 'disruption';
}

export interface ForecastData {
  sku_id: string;
  forecast_data: ForecastPoint[];
  ci_80: ConfidenceInterval[];
  ci_95: ConfidenceInterval[];
  components: ForecastComponents[];
  model_used: string;
  metrics: ModelMetrics;
  event_annotations?: EventAnnotation[];
}

export interface AggregatedForecast {
  date: string;
  total_actual?: number;
  total_forecast?: number;
  total_lower_80: number;
  total_upper_80: number;
}

export interface AllForecastsResponse {
  forecasts: ForecastData[];
  aggregated: AggregatedForecast[];
}

// ─── Analytics ────────────────────────────────────────────────────────────────

export interface AnalyticsGap {
  sku_id: string;
  sku_name?: string;
  category?: string;
  channel?: string;
  forecast_demand: number;
  historical_fulfillment_rate: number;
  gap_pct: number;
  risk_level: 'low' | 'medium' | 'high' | 'critical';
  recommended_action: string;
}

export interface SparklinePoint {
  date: string;
  value: number;
}

export interface UnderperformerSKU {
  sku_id: string;
  sku_name?: string;
  category?: string;
  channel?: string;
  decline_pct_6m: number;
  sparkline: SparklinePoint[];
  recommended_action: string;
  root_cause?: string;
  last_sale_date?: string;
}

export interface Recommendation {
  id: string;
  text: string;
  severity: IssueSeverity;
  sku_id?: string;
  category: 'inventory' | 'forecast_quality' | 'data_quality' | 'trend' | 'seasonality' | 'demand_planning';
  actioned?: boolean;
  dismissed?: boolean;
}

export interface ModelLeaderboard {
  model_distribution: ModelDistribution[];
  sku_results: SKUResult[];
  avg_metrics: ModelMetrics;
}

// ─── App State ────────────────────────────────────────────────────────────────

export interface AppState {
  sessionId: string | null;
  currentStep: WizardStep;
  uploadData: UploadResponse | null;
  cleaningData: CleaningResult | null;
  featuresData: FeatureResult | null;
  trainingData: TrainingResult | null;
  forecastData: ForecastData | null;
  isTraining: boolean;
  trainingProgress: number;
  trainingLog: TrainingProgressEvent[];
  skuStatuses: Record<string, { model: string; status: string; metricValue?: number }>;
}

export type AppAction =
  | { type: 'SET_SESSION'; payload: string }
  | { type: 'SET_STEP'; payload: WizardStep }
  | { type: 'SET_UPLOAD_DATA'; payload: UploadResponse }
  | { type: 'SET_CLEANING_DATA'; payload: CleaningResult }
  | { type: 'SET_FEATURES_DATA'; payload: FeatureResult }
  | { type: 'SET_TRAINING_DATA'; payload: TrainingResult }
  | { type: 'SET_FORECAST_DATA'; payload: ForecastData }
  | { type: 'SET_TRAINING'; payload: boolean }
  | { type: 'SET_TRAINING_PROGRESS'; payload: number }
  | { type: 'ADD_TRAINING_LOG'; payload: TrainingProgressEvent }
  | { type: 'UPDATE_SKU_STATUS'; payload: { skuId: string; model: string; status: string; metricValue?: number } }
  | { type: 'RESET' };
