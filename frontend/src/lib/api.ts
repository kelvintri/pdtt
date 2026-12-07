import type {
  AnalyzeAudioPayload,
  CreateLocationPayload,
  DashboardSummaryResponse,
  HealthResponse,
  HourlyMetric,
  LocationDetailResponse,
  LocationItem,
  ModelComparisonItem,
  ModelEvalBlock,
  ModelsMetricsResponse,
  NoiseStatus,
  RecordingItem,
  SourceBreakdownItem,
  ZoneType,
} from '../types/api';
import { getSoundClassLabel, SOUND_CLASS_ORDER } from './constants';

const RAW_BASE = import.meta.env.VITE_API_BASE_URL?.trim() || '/api/v1';
export const API_BASE_URL = RAW_BASE.replace(/\/+$/, '');

export function resolveApiAssetUrl(url: string | null | undefined): string {
  if (!url) return '';
  if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('blob:')) {
    return url;
  }
  if (url.startsWith('/api/')) {
    if (API_BASE_URL.startsWith('http')) {
      const origin = new URL(API_BASE_URL).origin;
      return `${origin}${url}`;
    }
    return url;
  }
  if (url.startsWith('/')) {
    return `${API_BASE_URL}${url}`;
  }
  return `${API_BASE_URL}/${url}`;
}

export class ApiError extends Error {
  status: number;
  detail: string;

  constructor(status: number, detail: string) {
    super(detail);
    this.status = status;
    this.detail = detail;
  }
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const url = `${API_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`;
  const res = await fetch(url, init);
  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const errBody = (await res.json()) as Record<string, unknown>;
      if (typeof errBody.detail === 'string') {
        detail = errBody.detail;
      } else if (Array.isArray(errBody.detail) && errBody.detail.length > 0) {
        const first = errBody.detail[0] as Record<string, unknown>;
        detail = String(first?.msg ?? JSON.stringify(errBody.detail));
      } else if (typeof errBody.message === 'string') {
        detail = errBody.message;
      }
    } catch {
      const text = await res.text().catch(() => '');
      if (text) detail = text;
    }
    throw new ApiError(res.status, detail);
  }
  return (await res.json()) as T;
}

function numOrNull(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim() !== '' && Number.isFinite(Number(val))) {
    return Number(val);
  }
  return null;
}

function numOrZero(val: unknown): number {
  return numOrNull(val) ?? 0;
}

function normalizeZone(val: unknown): ZoneType {
  const str = String(val ?? 'pasar').toLowerCase();
  if (str === 'terminal' || str === 'kawasan_wisata' || str === 'pasar') {
    return str;
  }
  if (str.includes('terminal')) return 'terminal';
  if (str.includes('wisata')) return 'kawasan_wisata';
  return 'pasar';
}

function normalizeStatus(val: unknown, avgDb: number, threshold: number): NoiseStatus {
  const s = String(val ?? '').toLowerCase();
  if (s === 'bising' || s === 'normal') return s;
  return avgDb > threshold ? 'bising' : 'normal';
}

function normalizeRecording(raw: Record<string, unknown>): RecordingItem {
  const id = String(raw.recording_id ?? raw.id ?? raw._id ?? '');
  const avgDb = numOrZero(raw.db_spl_avg ?? raw.db_avg ?? raw.avg_db_spl ?? raw.avg_db);
  const peakDb = numOrZero(raw.db_spl_peak ?? raw.db_peak ?? raw.max_db_spl ?? raw.peak_db ?? avgDb);
  const threshold = numOrZero(raw.noise_threshold_db ?? raw.threshold_db ?? 70);
  const predictedClass = String(
    raw.predicted_class ?? raw.predicted_label_key ?? raw.source_class ?? raw.source ?? 'car_horn'
  );
  const predictedLabel = String(
    raw.predicted_label_id ?? raw.predicted_label ?? getSoundClassLabel(predictedClass)
  );
  const rawProbs = (raw.probabilities ?? raw.class_probabilities ?? raw.probs ?? {}) as Record<
    string,
    unknown
  >;
  const probabilities: Record<string, number> = {};
  for (const cls of SOUND_CLASS_ORDER) {
    const p = numOrNull(rawProbs[cls]);
    if (p !== null) probabilities[cls] = p;
  }
  for (const [k, v] of Object.entries(rawProbs)) {
    const p = numOrNull(v);
    if (p !== null && !(k in probabilities)) {
      probabilities[k] = p;
    }
  }

  let confidence = numOrNull(raw.confidence ?? raw.predicted_confidence);
  if (confidence === null && predictedClass in probabilities) {
    confidence = probabilities[predictedClass];
  }
  if (confidence === null) {
    const vals = Object.values(probabilities);
    confidence = vals.length > 0 ? Math.max(...vals) : 0;
  }

  const recordedAt = String(raw.recorded_at ?? raw.created_at ?? '');
  let recordedHour = numOrNull(raw.recorded_hour ?? raw.hour);
  if (recordedHour === null && recordedAt) {
    const d = new Date(recordedAt);
    if (!Number.isNaN(d.getTime())) {
      recordedHour = d.getHours();
    }
  }

  const specUrlRaw = String(
    raw.spectrogram_url ?? (id ? `/api/v1/recordings/${id}/spectrogram` : '')
  );
  const audioUrlRaw = String(raw.audio_url ?? (id ? `/api/v1/recordings/${id}/audio` : ''));

  return {
    recording_id: id,
    filename: String(
      raw.filename ?? raw.original_filename ?? raw.audio_filename ?? `${id || 'rekaman'}.wav`
    ),
    location_id: String(raw.location_id ?? ''),
    location_name: String(raw.location_name ?? raw.location_id ?? 'Lokasi'),
    zone_type: normalizeZone(raw.zone_type),
    recorded_at: recordedAt,
    recorded_hour: recordedHour ?? 0,
    model_type: String(raw.model_type ?? 'cnn').toLowerCase(),
    predicted_class: predictedClass,
    predicted_label: predictedLabel,
    confidence,
    probabilities,
    db_spl_avg: avgDb,
    db_spl_peak: peakDb,
    noise_threshold_db: threshold,
    status: normalizeStatus(raw.status, avgDb, threshold),
    duration_sec: numOrNull(raw.duration_sec) ?? undefined,
    spectrogram_url: resolveApiAssetUrl(specUrlRaw),
    audio_url: resolveApiAssetUrl(audioUrlRaw),
    true_class: raw.true_class ? String(raw.true_class) : null,
  };
}

function normalizeLocation(raw: Record<string, unknown>): LocationItem {
  const total = numOrZero(raw.total_recordings ?? raw.recordings_count ?? raw.recording_count);
  const bising = numOrZero(raw.bising_count);
  const normal = numOrZero(raw.normal_count ?? Math.max(0, total - bising));
  const rate =
    numOrNull(raw.bising_rate_pct ?? raw.bising_ratio_pct ?? raw.bising_percentage) ??
    (total > 0 ? (bising / total) * 100 : 0);
  const domSource = raw.dominant_source ? String(raw.dominant_source) : null;
  return {
    location_id: String(raw.location_id ?? raw.id ?? ''),
    location_name: String(raw.location_name ?? raw.name ?? raw.location_id ?? ''),
    zone_type: normalizeZone(raw.zone_type),
    threshold_db: numOrZero(raw.noise_threshold_db ?? raw.threshold_db ?? 70),
    address: raw.address ? String(raw.address) : undefined,
    description: raw.description ? String(raw.description) : undefined,
    total_recordings: total,
    avg_db: numOrNull(raw.avg_db_spl ?? raw.avg_db ?? raw.db_spl_avg),
    peak_db: numOrNull(raw.max_db_spl ?? raw.peak_db ?? raw.db_spl_peak ?? raw.max_db),
    bising_count: bising,
    normal_count: normal,
    bising_rate_pct: rate,
    peak_hour: numOrNull(raw.peak_hour),
    peak_hour_db: numOrNull(raw.peak_hour_avg_db ?? raw.peak_hour_db),
    dominant_source: domSource,
    dominant_source_label:
      raw.dominant_source_label_id ?? raw.dominant_source_label
        ? String(raw.dominant_source_label_id ?? raw.dominant_source_label)
        : domSource
          ? getSoundClassLabel(domSource)
          : null,
  };
}

function normalizeHourly(rawList: unknown): HourlyMetric[] {
  const byHour = new Map<number, HourlyMetric>();
  for (let h = 0; h < 24; h++) {
    byHour.set(h, {
      hour: h,
      label: `${String(h).padStart(2, '0')}:00`,
      avg_db: null,
      max_db: null,
      count: 0,
      bising_count: 0,
    });
  }
  if (Array.isArray(rawList)) {
    for (const item of rawList) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const h = numOrNull(obj.hour ?? obj.recorded_hour);
      if (h === null || h < 0 || h > 23) continue;
      const cnt = numOrZero(obj.recordings_count ?? obj.count ?? obj.recording_count);
      byHour.set(h, {
        hour: h,
        label: `${String(h).padStart(2, '0')}:00`,
        avg_db: cnt > 0 ? numOrNull(obj.avg_db_spl ?? obj.avg_db ?? obj.db_spl_avg) : numOrNull(obj.avg_db_spl ?? obj.avg_db),
        max_db: cnt > 0 ? numOrNull(obj.max_db_spl ?? obj.max_db ?? obj.peak_db ?? obj.db_spl_peak) : numOrNull(obj.max_db_spl ?? obj.max_db),
        count: cnt,
        bising_count: numOrZero(obj.bising_count),
      });
    }
  }
  return Array.from(byHour.values());
}

function normalizeSourceBreakdown(rawList: unknown, totalFallback: number): SourceBreakdownItem[] {
  if (!Array.isArray(rawList)) return [];
  const items = rawList
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((obj) => {
      const cls = String(obj.class_name ?? obj.source_class ?? obj.predicted_class ?? obj.source ?? '');
      const count = numOrZero(obj.count);
      const pct =
        numOrNull(obj.percentage ?? obj.pct) ??
        (totalFallback > 0 ? (count / totalFallback) * 100 : 0);
      return {
        source_class: cls,
        label: String(obj.label_id ?? obj.label ?? getSoundClassLabel(cls)),
        count,
        percentage: pct,
        avg_db: numOrNull(obj.avg_db_spl ?? obj.avg_db),
      };
    });
  return items.sort((a, b) => b.count - a.count);
}

export async function fetchHealth(): Promise<HealthResponse> {
  return requestJson<HealthResponse>('/health');
}

export async function fetchLocations(zoneType?: ZoneType | 'all'): Promise<LocationItem[]> {
  const query = zoneType && zoneType !== 'all' ? `?zone_type=${encodeURIComponent(zoneType)}` : '';
  const data = await requestJson<unknown>(`/locations${query}`);
  const list = Array.isArray(data)
    ? data
    : ((data as Record<string, unknown>)?.items as unknown[]) ??
      ((data as Record<string, unknown>)?.locations as unknown[]) ??
      [];
  return list
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map(normalizeLocation);
}

export async function createLocation(payload: CreateLocationPayload): Promise<LocationItem> {
  const raw = await requestJson<Record<string, unknown>>('/locations', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return normalizeLocation(raw);
}

export async function fetchDashboardSummary(
  zoneType?: ZoneType | 'all'
): Promise<DashboardSummaryResponse> {
  const query = zoneType && zoneType !== 'all' ? `?zone_type=${encodeURIComponent(zoneType)}` : '';
  const raw = await requestJson<Record<string, unknown>>(`/dashboard/summary${query}`);
  const kpis = (raw.kpis ?? raw.summary ?? raw) as Record<string, unknown>;
  const totalRecordings = numOrZero(kpis.total_recordings ?? raw.total_recordings);
  const bisingCount = numOrZero(kpis.bising_count ?? raw.bising_count);
  const normalCount = numOrZero(
    kpis.normal_count ?? raw.normal_count ?? Math.max(0, totalRecordings - bisingCount)
  );
  const rawLocs = (raw.locations ?? raw.location_cards ?? []) as unknown[];
  const locations = Array.isArray(rawLocs)
    ? rawLocs
        .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
        .map(normalizeLocation)
    : [];
  const rawAlerts = (raw.recent_bising_alerts ?? raw.recent_alerts ?? raw.bising_alerts ?? []) as unknown[];
  const recentAlerts = Array.isArray(rawAlerts)
    ? rawAlerts
        .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
        .map(normalizeRecording)
    : [];
  const domSource = kpis.dominant_source ?? raw.dominant_source;
  const domSourceStr = domSource ? String(domSource) : null;

  return {
    total_recordings: totalRecordings,
    total_locations: numOrZero(kpis.total_locations ?? raw.total_locations ?? locations.length),
    avg_db_overall: numOrZero(
      kpis.avg_db_spl ?? kpis.avg_db_overall ?? kpis.avg_db ?? raw.avg_db
    ),
    peak_db_overall: numOrZero(
      kpis.max_db_spl ?? kpis.peak_db_overall ?? kpis.peak_db ?? kpis.max_db ?? raw.peak_db
    ),
    bising_count: bisingCount,
    normal_count: normalCount,
    bising_percentage:
      numOrNull(
        kpis.bising_ratio_pct ?? kpis.bising_percentage ?? kpis.bising_rate_pct ?? raw.bising_percentage
      ) ?? (totalRecordings > 0 ? (bisingCount / totalRecordings) * 100 : 0),
    noise_threshold_db: numOrZero(kpis.noise_threshold_db ?? raw.noise_threshold_db ?? 70),
    global_peak_hour: numOrNull(kpis.global_peak_hour ?? kpis.peak_hour ?? raw.peak_hour),
    global_peak_hour_db: numOrNull(
      kpis.peak_hour_avg_db ?? kpis.global_peak_hour_db ?? kpis.peak_hour_db ?? raw.peak_hour_db
    ),
    dominant_source: domSourceStr,
    dominant_source_label:
      kpis.dominant_source_label_id ?? kpis.dominant_source_label ?? raw.dominant_source_label
        ? String(
            kpis.dominant_source_label_id ??
              kpis.dominant_source_label ??
              raw.dominant_source_label
          )
        : domSourceStr
          ? getSoundClassLabel(domSourceStr)
          : null,
    hourly_series: normalizeHourly(
      raw.hourly_curve ?? raw.hourly_series ?? raw.hourly_db
    ),
    source_breakdown: normalizeSourceBreakdown(
      raw.source_breakdown ?? raw.source_distribution,
      totalRecordings
    ),
    locations,
    recent_alerts: recentAlerts,
  };
}

export async function fetchLocationDetail(locationId: string): Promise<LocationDetailResponse> {
  const raw = await requestJson<Record<string, unknown>>(
    `/dashboard/location/${encodeURIComponent(locationId)}`
  );
  const summaryObj = (raw.summary ?? raw) as Record<string, unknown>;
  const statusCounts = (raw.status_counts ?? {}) as Record<string, unknown>;
  const locObj = normalizeLocation(
    ((raw.location ?? raw) as Record<string, unknown>) || { location_id: locationId }
  );
  const totalRecordings = numOrZero(
    summaryObj.total_recordings ?? raw.total_recordings ?? locObj.total_recordings
  );
  const bisingCount = numOrZero(
    statusCounts.bising ?? summaryObj.bising_count ?? raw.bising_count ?? locObj.bising_count
  );
  const normalCount = numOrZero(
    statusCounts.normal ??
      summaryObj.normal_count ??
      raw.normal_count ??
      locObj.normal_count ??
      Math.max(0, totalRecordings - bisingCount)
  );
  const domSource = summaryObj.dominant_source ?? raw.dominant_source ?? locObj.dominant_source;
  const domSourceStr = domSource ? String(domSource) : null;
  const rawAlerts = (
    raw.recent_bising_alerts ?? raw.recent_alerts ?? raw.bising_alerts ?? []
  ) as unknown[];
  const rawRecs = (raw.recordings ?? raw.recent_recordings ?? []) as unknown[];

  return {
    location: locObj,
    total_recordings: totalRecordings,
    normal_count: normalCount,
    bising_count: bisingCount,
    bising_percentage:
      numOrNull(
        summaryObj.bising_ratio_pct ??
          raw.bising_percentage ??
          raw.bising_rate_pct
      ) ?? (totalRecordings > 0 ? (bisingCount / totalRecordings) * 100 : 0),
    avg_db: numOrZero(summaryObj.avg_db_spl ?? summaryObj.avg_db ?? raw.avg_db ?? locObj.avg_db),
    peak_db: numOrZero(
      summaryObj.max_db_spl ?? summaryObj.peak_db ?? raw.peak_db ?? raw.max_db ?? locObj.peak_db
    ),
    noise_threshold_db: numOrZero(
      summaryObj.noise_threshold_db ?? raw.noise_threshold_db ?? locObj.threshold_db ?? 70
    ),
    peak_hour: numOrNull(summaryObj.peak_hour ?? raw.peak_hour ?? locObj.peak_hour),
    peak_hour_db: numOrNull(
      summaryObj.peak_hour_avg_db ?? summaryObj.peak_hour_db ?? raw.peak_hour_db ?? locObj.peak_hour_db
    ),
    dominant_source: domSourceStr,
    dominant_source_label:
      summaryObj.dominant_source_label_id ??
      summaryObj.dominant_source_label ??
      raw.dominant_source_label
        ? String(
            summaryObj.dominant_source_label_id ??
              summaryObj.dominant_source_label ??
              raw.dominant_source_label
          )
        : domSourceStr
          ? getSoundClassLabel(domSourceStr)
          : null,
    hourly_series: normalizeHourly(raw.hourly_curve ?? raw.hourly_series ?? raw.hourly_db),
    source_breakdown: normalizeSourceBreakdown(
      raw.source_distribution ?? raw.source_breakdown,
      totalRecordings
    ),
    recent_alerts: Array.isArray(rawAlerts)
      ? rawAlerts
          .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
          .map(normalizeRecording)
      : [],
    recordings: Array.isArray(rawRecs)
      ? rawRecs
          .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
          .map(normalizeRecording)
      : [],
  };
}

export async function fetchRecordings(filters?: {
  location_id?: string;
  zone_type?: ZoneType | 'all';
  status?: NoiseStatus | 'all';
  predicted_class?: string;
  limit?: number;
  skip?: number;
}): Promise<{ items: RecordingItem[]; total: number }> {
  const params = new URLSearchParams();
  if (filters?.location_id && filters.location_id !== 'all') {
    params.set('location_id', filters.location_id);
  }
  if (filters?.zone_type && filters.zone_type !== 'all') {
    params.set('zone_type', filters.zone_type);
  }
  if (filters?.status && filters.status !== 'all') {
    params.set('status', filters.status);
  }
  if (filters?.predicted_class && filters.predicted_class !== 'all') {
    params.set('predicted_class', filters.predicted_class);
  }
  if (filters?.limit !== undefined) params.set('limit', String(filters.limit));
  if (filters?.skip !== undefined) params.set('skip', String(filters.skip));

  const qs = params.toString();
  const data = await requestJson<unknown>(`/recordings${qs ? `?${qs}` : ''}`);
  if (Array.isArray(data)) {
    const items = data
      .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
      .map(normalizeRecording);
    return { items, total: items.length };
  }
  const obj = data as Record<string, unknown>;
  const rawItems = (obj.items ?? obj.recordings ?? []) as unknown[];
  const items = Array.isArray(rawItems)
    ? rawItems
        .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
        .map(normalizeRecording)
    : [];
  const total = numOrNull(obj.total ?? obj.count) ?? items.length;
  return { items, total };
}

export async function deleteRecording(recordingId: string): Promise<void> {
  await requestJson<unknown>(`/recordings/${encodeURIComponent(recordingId)}`, {
    method: 'DELETE',
  });
}

export async function analyzeAudio(payload: AnalyzeAudioPayload): Promise<RecordingItem> {
  const form = new FormData();
  form.append('file', payload.file);
  form.append('location_id', payload.location_id);
  if (payload.location_name) {
    form.append('location_name', payload.location_name);
  }
  form.append('zone_type', payload.zone_type);
  form.append('recorded_at', payload.recorded_at);
  form.append('model_type', payload.model_type);

  const raw = await requestJson<Record<string, unknown>>('/analyze', {
    method: 'POST',
    body: form,
  });
  return normalizeRecording(raw);
}

function normalizeEvalBlock(raw: unknown): ModelEvalBlock | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const acc = numOrNull(obj.accuracy ?? obj.acc);
  const macroF1 = numOrNull(obj.macro_f1 ?? obj.f1_macro);
  if (acc === null && macroF1 === null) return undefined;
  const perClassRaw = (obj.per_class_f1 ?? obj.class_f1 ?? obj.f1_per_class) as
    | Record<string, unknown>
    | undefined;
  const perClass: Record<string, number> = {};
  if (perClassRaw && typeof perClassRaw === 'object') {
    for (const [k, v] of Object.entries(perClassRaw)) {
      const n = numOrNull(v);
      if (n !== null) perClass[k] = n;
    }
  }
  const nestedPerClass = obj.per_class as Record<string, unknown> | undefined;
  if (nestedPerClass && typeof nestedPerClass === 'object') {
    for (const [k, v] of Object.entries(nestedPerClass)) {
      if (v && typeof v === 'object') {
        const f1Val = numOrNull((v as Record<string, unknown>).f1);
        if (f1Val !== null) perClass[k] = f1Val;
      }
    }
  }
  return {
    accuracy: acc ?? 0,
    macro_f1: macroF1 ?? 0,
    weighted_f1: numOrNull(obj.weighted_f1 ?? obj.f1_weighted) ?? undefined,
    precision_macro: numOrNull(obj.precision_macro ?? obj.macro_precision) ?? undefined,
    recall_macro: numOrNull(obj.recall_macro ?? obj.macro_recall) ?? undefined,
    per_class_f1: Object.keys(perClass).length > 0 ? perClass : undefined,
    confusion_matrix: Array.isArray(obj.confusion_matrix)
      ? (obj.confusion_matrix as number[][])
      : undefined,
  };
}

export async function fetchModelsMetrics(): Promise<ModelsMetricsResponse> {
  const raw = await requestJson<Record<string, unknown>>('/models/metrics');
  const models: ModelComparisonItem[] = [];

  const pushModel = (key: string, valObj: Record<string, unknown>) => {
    const us8kTest =
      normalizeEvalBlock(valObj.us8k_test ?? valObj.test ?? valObj.metrics ?? valObj) ?? {
        accuracy: 0,
        macro_f1: 0,
      };
    const us8kVal = normalizeEvalBlock(valObj.us8k_val ?? valObj.val);
    const fieldEval = normalizeEvalBlock(
      valObj.field_eval ?? valObj.field ?? valObj.field_recordings
    );
    const displayDefault = key.includes('cnn')
      ? '2D-CNN (Mel-Spectrogram)'
      : key.includes('svm')
        ? 'SVM RBF (MFCC)'
        : key.includes('rf')
          ? 'Random Forest (MFCC)'
          : key;

    models.push({
      model_key: key,
      display_name: String(valObj.display_name ?? valObj.name ?? displayDefault),
      architecture: valObj.architecture ? String(valObj.architecture) : undefined,
      feature_type: valObj.feature_type ? String(valObj.feature_type) : undefined,
      us8k_val: us8kVal,
      us8k_test: us8kTest,
      field_eval: fieldEval,
      train_time_sec: numOrNull(valObj.train_time_sec) ?? undefined,
      avg_inference_ms: numOrNull(valObj.avg_inference_ms ?? valObj.inference_ms) ?? undefined,
      model_size_mb: numOrNull(valObj.model_size_mb ?? valObj.size_mb) ?? undefined,
    });
  };

  if (Array.isArray(raw.models)) {
    for (const item of raw.models) {
      if (item && typeof item === 'object') {
        const obj = item as Record<string, unknown>;
        pushModel(String(obj.model_key ?? obj.model_type ?? obj.name ?? 'model'), obj);
      }
    }
  } else if (raw.models && typeof raw.models === 'object') {
    for (const [k, v] of Object.entries(raw.models as Record<string, unknown>)) {
      if (v && typeof v === 'object') {
        pushModel(k, v as Record<string, unknown>);
      }
    }
  } else {
    for (const key of ['rf', 'svm', 'cnn', 'rf_mfcc', 'svm_mfcc', 'cnn_melspec']) {
      if (raw[key] && typeof raw[key] === 'object') {
        pushModel(key, raw[key] as Record<string, unknown>);
      }
    }
  }

  return {
    classes: Array.isArray(raw.classes) ? raw.classes.map(String) : [...SOUND_CLASS_ORDER],
    models,
    best_model: raw.best_model ? String(raw.best_model) : undefined,
    generated_at: raw.generated_at ? String(raw.generated_at) : undefined,
  };
}
