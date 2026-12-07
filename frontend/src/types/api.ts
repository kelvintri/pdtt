export type ZoneType = 'pasar' | 'terminal' | 'kawasan_wisata';
export type NoiseStatus = 'normal' | 'bising';
export type ModelType = 'cnn' | 'svm' | 'rf';
export type SoundClassKey =
  | 'car_horn'
  | 'siren'
  | 'engine_idling'
  | 'street_music'
  | 'jackhammer'
  | 'children_playing';

export interface HealthResponse {
  status: string;
  db_backend?: string;
  db_connected?: boolean;
  models_loaded?: Record<string, boolean> | string[];
  locations_count?: number;
  recordings_count?: number;
  timestamp?: string;
}

export interface LocationItem {
  location_id: string;
  location_name: string;
  zone_type: ZoneType;
  threshold_db: number;
  address?: string;
  description?: string;
  total_recordings: number;
  avg_db: number | null;
  peak_db: number | null;
  bising_count: number;
  normal_count: number;
  bising_rate_pct: number;
  peak_hour: number | null;
  peak_hour_db: number | null;
  dominant_source: string | null;
  dominant_source_label: string | null;
}

export interface RecordingItem {
  recording_id: string;
  filename: string;
  location_id: string;
  location_name: string;
  zone_type: ZoneType;
  recorded_at: string;
  recorded_hour: number;
  model_type: ModelType | string;
  predicted_class: string;
  predicted_label: string;
  confidence: number;
  probabilities: Record<string, number>;
  db_spl_avg: number;
  db_spl_peak: number;
  noise_threshold_db: number;
  status: NoiseStatus;
  duration_sec?: number;
  spectrogram_url: string;
  audio_url: string;
  true_class?: string | null;
}

export interface HourlyMetric {
  hour: number;
  label: string;
  avg_db: number | null;
  max_db: number | null;
  count: number;
  bising_count: number;
}

export interface SourceBreakdownItem {
  source_class: string;
  label: string;
  count: number;
  percentage: number;
  avg_db: number | null;
}

export interface DashboardSummaryResponse {
  total_recordings: number;
  total_locations: number;
  avg_db_overall: number;
  peak_db_overall: number;
  bising_count: number;
  normal_count: number;
  bising_percentage: number;
  noise_threshold_db: number;
  global_peak_hour: number | null;
  global_peak_hour_db: number | null;
  dominant_source: string | null;
  dominant_source_label: string | null;
  hourly_series: HourlyMetric[];
  source_breakdown: SourceBreakdownItem[];
  locations: LocationItem[];
  recent_alerts: RecordingItem[];
}

export interface LocationDetailResponse {
  location: LocationItem;
  total_recordings: number;
  normal_count: number;
  bising_count: number;
  bising_percentage: number;
  avg_db: number;
  peak_db: number;
  noise_threshold_db: number;
  peak_hour: number | null;
  peak_hour_db: number | null;
  dominant_source: string | null;
  dominant_source_label: string | null;
  hourly_series: HourlyMetric[];
  source_breakdown: SourceBreakdownItem[];
  recent_alerts: RecordingItem[];
  recordings: RecordingItem[];
}

export interface ModelEvalBlock {
  accuracy: number;
  macro_f1: number;
  weighted_f1?: number;
  precision_macro?: number;
  recall_macro?: number;
  per_class_f1?: Record<string, number>;
  confusion_matrix?: number[][];
}

export interface ModelComparisonItem {
  model_key: string;
  display_name: string;
  architecture?: string;
  feature_type?: string;
  us8k_val?: ModelEvalBlock;
  us8k_test: ModelEvalBlock;
  field_eval?: ModelEvalBlock;
  train_time_sec?: number;
  avg_inference_ms?: number;
  model_size_mb?: number;
}

export interface ModelsMetricsResponse {
  classes: string[];
  models: ModelComparisonItem[];
  best_model?: string;
  generated_at?: string;
}

export interface CreateLocationPayload {
  location_id?: string;
  location_name: string;
  zone_type: ZoneType;
  address?: string;
  description?: string;
}

export interface AnalyzeAudioPayload {
  file: File;
  location_id: string;
  location_name?: string;
  zone_type: ZoneType;
  recorded_at: string;
  model_type: ModelType;
}
