import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ChevronRight,
  Clock,
  MapPin,
  RefreshCw,
  SlidersHorizontal,
  Volume2,
} from 'lucide-react';
import { fetchDashboardSummary, fetchLocationDetail, fetchRecordings } from '../lib/api';
import {
  formatDateTimeID,
  formatHourRange,
  getZoneLabel,
  ZONE_META,
} from '../lib/constants';
import type {
  DashboardSummaryResponse,
  LocationDetailResponse,
  RecordingItem,
  ZoneType,
} from '../types/api';
import { Noise24hChart } from './Noise24hChart';
import { SourceBreakdownPanel } from './SourceBreakdownPanel';
import { SourcePill, StatusBadge, ZoneTag } from './StatusBadge';

interface DashboardViewProps {
  selectedLocationId: string | null;
  onSelectLocation: (locationId: string | null) => void;
  onOpenSpectrogram: (recording: RecordingItem) => void;
  onNavigateAnalyze: () => void;
}

const ZONE_FILTERS: Array<{ key: ZoneType | 'all'; label: string }> = [
  { key: 'all', label: 'Semua Zona' },
  { key: 'pasar', label: 'Pasar' },
  { key: 'terminal', label: 'Terminal' },
  { key: 'kawasan_wisata', label: 'Kawasan Wisata' },
];

export function DashboardView({
  selectedLocationId,
  onSelectLocation,
  onOpenSpectrogram,
  onNavigateAnalyze,
}: DashboardViewProps) {
  const [zoneFilter, setZoneFilter] = useState<ZoneType | 'all'>('all');
  const [summary, setSummary] = useState<DashboardSummaryResponse | null>(null);
  const [detail, setDetail] = useState<LocationDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (selectedLocationId) {
        const [locData, recData, sumData] = await Promise.all([
          fetchLocationDetail(selectedLocationId),
          fetchRecordings({ location_id: selectedLocationId, limit: 12 }),
          summary ? Promise.resolve(summary) : fetchDashboardSummary('all'),
        ]);
        setDetail({ ...locData, recordings: recData.items });
        if (!summary) setSummary(sumData);
      } else {
        const sumData = await fetchDashboardSummary(zoneFilter);
        setSummary(sumData);
        setDetail(null);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Gagal memuat data pemantauan kebisingan dari server. Periksa layanan API lalu coba lagi.'
      );
    } finally {
      setLoading(false);
    }
  }, [selectedLocationId, zoneFilter, summary]);

  useEffect(() => {
    let active = true;
    if (selectedLocationId) {
      Promise.all([
        fetchLocationDetail(selectedLocationId),
        fetchRecordings({ location_id: selectedLocationId, limit: 12 }),
        summary ? Promise.resolve(summary) : fetchDashboardSummary('all'),
      ])
        .then(([locData, recData, sumData]) => {
          if (!active) return;
          setDetail({ ...locData, recordings: recData.items });
          if (!summary) setSummary(sumData);
          setError(null);
          setLoading(false);
        })
        .catch((err) => {
          if (!active) return;
          setError(
            err instanceof Error
              ? err.message
              : 'Gagal memuat data pemantauan kebisingan dari server. Periksa layanan API lalu coba lagi.'
          );
          setLoading(false);
        });
    } else {
      fetchDashboardSummary(zoneFilter)
        .then((sumData) => {
          if (!active) return;
          setSummary(sumData);
          setDetail(null);
          setError(null);
          setLoading(false);
        })
        .catch((err) => {
          if (!active) return;
          setError(
            err instanceof Error
              ? err.message
              : 'Gagal memuat data pemantauan kebisingan dari server. Periksa layanan API lalu coba lagi.'
          );
          setLoading(false);
        });
    }
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedLocationId, zoneFilter]);

  if (loading && !summary && !detail) {
    return (
      <div className="space-y-4">
        <div className="h-14 animate-pulse rounded-lg border border-border bg-surface" />
        <div className="h-24 animate-pulse rounded-lg border border-border bg-surface" />
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="h-80 animate-pulse rounded-lg border border-border bg-surface lg:col-span-8" />
          <div className="h-80 animate-pulse rounded-lg border border-border bg-surface lg:col-span-4" />
        </div>
      </div>
    );
  }

  if (error && !summary && !detail) {
    return (
      <div className="rounded-lg border border-bising-border bg-bising-bg p-6 text-ink">
        <h2 className="text-base font-semibold text-bising">Koneksi Server Pemantauan Terputus</h2>
        <p className="mt-1 text-sm text-ink-secondary">{error}</p>
        <button
          type="button"
          onClick={() => void loadData()}
          className="mt-4 inline-flex items-center gap-2 rounded-md bg-accent px-3.5 py-2 text-sm font-medium text-white hover:bg-accent-hover"
        >
          <RefreshCw className="h-4 w-4" />
          Muat Ulang Data
        </button>
      </div>
    );
  }

  // Location Drill-Down View
  if (selectedLocationId && detail) {
    const loc = detail.location;
    const threshold = detail.noise_threshold_db || loc.threshold_db || 70;
    const zoneMeta = ZONE_META[loc.zone_type];
    const alertsOrRecent =
      detail.recent_alerts.length > 0 ? detail.recent_alerts : detail.recordings;

    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-surface px-4 py-3">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onSelectLocation(null)}
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface-subtle px-3 py-1.5 text-xs font-semibold text-ink hover:bg-surface-muted"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Semua Lokasi
            </button>
            <div className="h-5 w-px bg-border" aria-hidden="true" />
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-bold text-ink">{loc.location_name}</h2>
                <ZoneTag zone={loc.zone_type} />
              </div>
              <p className="text-xs text-ink-muted">
                Kategori KepmenLH 48/1996: {zoneMeta?.kepmenCategory ?? getZoneLabel(loc.zone_type)} ·
                Baku Mutu {threshold.toFixed(0)} dB(A)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="location-switcher" className="sr-only">
              Pindah Lokasi
            </label>
            <select
              id="location-switcher"
              value={selectedLocationId}
              onChange={(e) => onSelectLocation(e.target.value || null)}
              className="rounded-md border border-border bg-surface px-3 py-1.5 text-sm font-medium text-ink"
            >
              {(summary?.locations ?? [loc]).map((item) => (
                <option key={item.location_id} value={item.location_id}>
                  {item.location_name} ({getZoneLabel(item.zone_type)})
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => void loadData()}
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-3 py-1.5 text-xs font-medium text-ink-secondary hover:bg-surface-muted"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Segarkan
            </button>
          </div>
        </div>

        {/* Location Telemetry Strip */}
        <div className="grid grid-cols-1 divide-y divide-border rounded-lg border border-border bg-surface sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-4">
          <div className="p-4">
            <div className="flex items-center justify-between text-xs font-medium text-ink-muted">
              <span>Rata-rata dan Puncak dB(A)</span>
              <Activity className="h-4 w-4 text-accent" />
            </div>
            <div className="font-measure mt-1.5 text-2xl font-bold text-ink">
              {detail.avg_db.toFixed(1)} <span className="text-sm font-normal text-ink-muted">dB(A)</span>
            </div>
            <div className="mt-1 text-xs text-ink-secondary">
              Puncak sesaat{' '}
              <span className="font-measure font-semibold text-ink">
                {detail.peak_db.toFixed(1)} dB(A)
              </span>
            </div>
          </div>

          <div className="p-4">
            <div className="flex items-center justify-between text-xs font-medium text-ink-muted">
              <span>Jam Paling Bising</span>
              <Clock className="h-4 w-4 text-bising" />
            </div>
            <div className="font-measure mt-1.5 text-2xl font-bold text-bising">
              {formatHourRange(detail.peak_hour)}
            </div>
            <div className="mt-1 text-xs text-ink-secondary">
              {detail.peak_hour_db !== null
                ? `Leq puncak jam ini ${detail.peak_hour_db.toFixed(1)} dB(A)`
                : zoneMeta?.peakHint}
            </div>
          </div>

          <div className="p-4">
            <div className="flex items-center justify-between text-xs font-medium text-ink-muted">
              <span>Sumber Suara Dominan</span>
              <Volume2 className="h-4 w-4 text-accent" />
            </div>
            <div className="mt-2">
              <SourcePill
                sourceClass={detail.dominant_source}
                label={detail.dominant_source_label}
              />
            </div>
            <div className="mt-1.5 text-xs text-ink-secondary">
              Dari total <span className="font-measure font-semibold">{detail.total_recordings}</span>{' '}
              rekaman lokasi
            </div>
          </div>

          <div className="p-4">
            <div className="flex items-center justify-between text-xs font-medium text-ink-muted">
              <span>Status Kepatuhan Baku Mutu</span>
              <AlertTriangle className="h-4 w-4 text-threshold" />
            </div>
            <div className="font-measure mt-1.5 flex items-baseline gap-2 text-2xl font-bold text-ink">
              <span>{detail.bising_count}</span>
              <span className="text-xs font-medium text-bising">Bising</span>
              <span className="text-sm font-normal text-ink-muted">/</span>
              <span className="text-lg text-normal">{detail.normal_count}</span>
              <span className="text-xs font-medium text-normal">Normal</span>
            </div>
            <div className="mt-1 text-xs text-ink-secondary">
              Pelampauan ambang{' '}
              <span className="font-measure font-semibold text-bising">
                {detail.bising_percentage.toFixed(1)}%
              </span>
            </div>
          </div>
        </div>

        {/* 24h Curve & Source Breakdown */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <section className="rounded-lg border border-border bg-surface p-4 lg:col-span-8">
            <div className="mb-3 flex flex-wrap items-start justify-between gap-3 border-b border-border pb-3">
              <div className="min-w-0 flex-1">
                <h3 className="text-sm font-semibold text-ink">
                  Profil Kebisingan 24 Jam: {loc.location_name}
                </h3>
                <p className="text-xs text-ink-muted">
                  Kurva tingkat tekanan suara rata-rata (Leq) dan puncak per jam dibandingkan ambang{' '}
                  {threshold.toFixed(0)} dB(A)
                </p>
              </div>
              {detail.peak_hour !== null && (
                <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded border border-bising-border bg-bising-bg px-2.5 py-1 text-xs font-semibold text-bising">
                  <Clock className="h-3.5 w-3.5" />
                  Jam Paling Bising: {formatHourRange(detail.peak_hour)}
                </span>
              )}
            </div>
            <Noise24hChart
              data={detail.hourly_series}
              thresholdDb={threshold}
              peakHour={detail.peak_hour}
              height={295}
            />
          </section>

          <section className="rounded-lg border border-border bg-surface p-4 lg:col-span-4">
            <div className="mb-3 border-b border-border pb-3">
              <h3 className="text-sm font-semibold text-ink">Komposisi Sumber Suara Lokasi</h3>
              <p className="text-xs text-ink-muted">
                Proporsi 6 kelas akustik teridentifikasi pada {loc.location_name}
              </p>
            </div>
            <SourceBreakdownPanel
              items={detail.source_breakdown}
              totalRecordings={detail.total_recordings}
            />
          </section>
        </div>

        {/* Recent Bising Alerts / Location Recordings */}
        <section className="rounded-lg border border-border bg-surface">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
            <div>
              <h3 className="text-sm font-semibold text-ink">
                {detail.recent_alerts.length > 0
                  ? 'Peringatan Kebisingan Melampaui Baku Mutu Terbaru'
                  : 'Daftar Rekaman Terbaru Lokasi Ini'}
              </h3>
              <p className="text-xs text-ink-muted">
                Rekaman lapangan lengkap beserta pemutar audio dan pratinjau Mel-Spectrogram
              </p>
            </div>
            <button
              type="button"
              onClick={onNavigateAnalyze}
              className="rounded-md bg-accent px-3 py-1.5 text-xs font-semibold text-white hover:bg-accent-hover"
            >
              + Tambah Rekaman di Lokasi Ini
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-border bg-surface-subtle text-xs font-semibold text-ink-secondary">
                  <th className="px-4 py-2.5">Waktu Rekam</th>
                  <th className="px-4 py-2.5">Sumber Suara</th>
                  <th className="px-4 py-2.5">Leq / Puncak</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5">Audio</th>
                  <th className="px-4 py-2.5 text-right">Spektrogram</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {alertsOrRecent.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-sm text-ink-muted">
                      Belum ada rekaman tersimpan untuk lokasi ini.
                    </td>
                  </tr>
                ) : (
                  alertsOrRecent.slice(0, 10).map((rec) => (
                    <tr key={rec.recording_id} className="hover:bg-surface-subtle">
                      <td className="px-4 py-2.5">
                        <div className="font-measure text-xs font-medium text-ink">
                          {formatDateTimeID(rec.recorded_at)}
                        </div>
                        <div className="max-w-[190px] truncate text-xs text-ink-muted">
                          {rec.filename}
                        </div>
                      </td>
                      <td className="px-4 py-2.5">
                        <SourcePill sourceClass={rec.predicted_class} label={rec.predicted_label} />
                        <div className="font-measure mt-0.5 text-xs text-ink-muted">
                          Keyakinan {(rec.confidence * 100).toFixed(1)}% · {rec.model_type.toUpperCase()}
                        </div>
                      </td>
                      <td className="font-measure px-4 py-2.5 text-xs">
                        <span className="font-semibold text-ink">{rec.db_spl_avg.toFixed(1)}</span>{' '}
                        <span className="text-ink-muted">/ {rec.db_spl_peak.toFixed(1)} dB(A)</span>
                      </td>
                      <td className="px-4 py-2.5">
                        <StatusBadge status={rec.status} compact />
                      </td>
                      <td className="px-4 py-2.5">
                        <audio controls src={rec.audio_url} preload="none" className="h-8 w-44" />
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => onOpenSpectrogram(rec)}
                          className="rounded border border-border bg-surface px-2.5 py-1 text-xs font-medium text-ink hover:bg-surface-muted"
                        >
                          Lihat Spektrogram
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    );
  }

  // Overview Dashboard View
  const data = summary!;
  const threshold = data.noise_threshold_db || 70;

  return (
    <div className="space-y-5">
      {/* Filter & Quick Location Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-surface px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-secondary">
            <SlidersHorizontal className="h-3.5 w-3.5 text-accent" />
            Filter Zona:
          </span>
          {ZONE_FILTERS.map((zf) => {
            const active = zoneFilter === zf.key;
            return (
              <button
                key={zf.key}
                type="button"
                onClick={() => setZoneFilter(zf.key)}
                className={`rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'border-accent bg-accent text-white'
                    : 'border-border bg-surface-subtle text-ink-secondary hover:bg-surface-muted hover:text-ink'
                }`}
              >
                {zf.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="quick-location-select" className="text-xs font-medium text-ink-secondary">
            Detail Lokasi:
          </label>
          <select
            id="quick-location-select"
            value=""
            onChange={(e) => {
              if (e.target.value) onSelectLocation(e.target.value);
            }}
            className="rounded-md border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-ink"
          >
            <option value="">Pilih titik pemantauan...</option>
            {data.locations.map((loc) => (
              <option key={loc.location_id} value={loc.location_id}>
                {loc.location_name} ({getZoneLabel(loc.zone_type)})
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => void loadData()}
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-ink-secondary hover:bg-surface-muted"
            aria-label="Segarkan dashboard"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Segarkan
          </button>
        </div>
      </div>

      {/* Operational KPI Telemetry Strip */}
      <div className="grid grid-cols-1 divide-y divide-border rounded-lg border border-border bg-surface sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-4">
        <div className="p-4">
          <div className="flex items-center justify-between text-xs font-medium text-ink-muted">
            <span>Total Rekaman Teranalisis</span>
            <MapPin className="h-4 w-4 text-accent" />
          </div>
          <div className="font-measure mt-1.5 text-2xl font-bold text-ink">
            {data.total_recordings}
          </div>
          <div className="mt-1 text-xs text-ink-secondary">
            Tersebar di{' '}
            <span className="font-measure font-semibold text-ink">{data.total_locations}</span>{' '}
            titik pemantauan aktif
          </div>
        </div>

        <div className="p-4">
          <div className="flex items-center justify-between text-xs font-medium text-ink-muted">
            <span>Rata-rata Kebisingan (Leq)</span>
            <Activity className="h-4 w-4 text-accent" />
          </div>
          <div className="font-measure mt-1.5 text-2xl font-bold text-ink">
            {data.avg_db_overall.toFixed(1)}{' '}
            <span className="text-sm font-normal text-ink-muted">dB(A)</span>
          </div>
          <div className="mt-1 text-xs text-ink-secondary">
            Puncak terekam{' '}
            <span className="font-measure font-semibold text-ink">
              {data.peak_db_overall.toFixed(1)} dB(A)
            </span>{' '}
            · Ambang {threshold.toFixed(0)} dB(A)
          </div>
        </div>

        <div className="p-4">
          <div className="flex items-center justify-between text-xs font-medium text-ink-muted">
            <span>Pelampauan Baku Mutu</span>
            <AlertTriangle className="h-4 w-4 text-bising" />
          </div>
          <div className="font-measure mt-1.5 flex items-baseline gap-2 text-2xl font-bold text-bising">
            <span>{data.bising_percentage.toFixed(1)}%</span>
            <span className="text-xs font-medium text-ink-secondary">
              ({data.bising_count} dari {data.total_recordings} klip)
            </span>
          </div>
          <div className="mt-1 text-xs text-ink-secondary">
            {data.normal_count} klip berada dalam batas NORMAL
          </div>
        </div>

        <div className="p-4">
          <div className="flex items-center justify-between text-xs font-medium text-ink-muted">
            <span>Jam Paling Bising dan Sumber Dominan</span>
            <Clock className="h-4 w-4 text-threshold" />
          </div>
          <div className="font-measure mt-1.5 text-lg font-bold text-ink">
            {formatHourRange(data.global_peak_hour)}
          </div>
          <div className="mt-1.5">
            <SourcePill
              sourceClass={data.dominant_source}
              label={data.dominant_source_label}
            />
          </div>
        </div>
      </div>

      {/* Main Charts Row */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <section className="rounded-lg border border-border bg-surface p-4 lg:col-span-8">
          <div className="mb-3 flex flex-wrap items-start justify-between gap-3 border-b border-border pb-3">
            <div className="min-w-0 flex-1">
              <h2 className="text-sm font-semibold text-ink">
                Distribusi Tingkat Kebisingan 24 Jam (dB(A))
              </h2>
              <p className="text-xs text-ink-muted">
                Perbandingan Leq dan puncak sesaat terhadap Baku Mutu KepmenLH 48/1996
              </p>
            </div>
            {data.global_peak_hour !== null && (
              <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded border border-bising-border bg-bising-bg px-2.5 py-1 text-xs font-semibold text-bising">
                <Clock className="h-3.5 w-3.5" />
                Jam Paling Bising: {formatHourRange(data.global_peak_hour)}
                {data.global_peak_hour_db !== null
                  ? ` (${data.global_peak_hour_db.toFixed(1)} dB)`
                  : ''}
              </span>
            )}
          </div>
          <Noise24hChart
            data={data.hourly_series}
            thresholdDb={threshold}
            peakHour={data.global_peak_hour}
            height={285}
          />
        </section>

        <section className="rounded-lg border border-border bg-surface p-4 lg:col-span-4">
          <div className="mb-3 border-b border-border pb-3">
            <h2 className="text-sm font-semibold text-ink">Sumber Suara Dominan</h2>
            <p className="text-xs text-ink-muted">
              Rekapitulasi 6 kelas sumber bising hasil klasifikasi akustik
            </p>
          </div>
          <SourceBreakdownPanel
            items={data.source_breakdown}
            totalRecordings={data.total_recordings}
          />
        </section>
      </div>

      {/* Per-Location Matrix Table */}
      <section className="rounded-lg border border-border bg-surface">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
          <div>
            <h2 className="text-sm font-semibold text-ink">
              Ringkasan Pemantauan Per Lokasi (Klik untuk Detail 24 Jam)
            </h2>
            <p className="text-xs text-ink-muted">
              Tabel menampilkan jam paling bising, sumber dominan, dan rasio pelampauan baku mutu tiap lokasi
            </p>
          </div>
          <span className="font-measure text-xs font-medium text-ink-muted">
            {data.locations.length} lokasi ditampilkan
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-border bg-surface-subtle text-xs font-semibold text-ink-secondary">
                <th className="px-4 py-2.5">Lokasi Pemantauan</th>
                <th className="px-4 py-2.5">Zona</th>
                <th className="px-4 py-2.5 text-right">Rekaman</th>
                <th className="px-4 py-2.5 text-right">Rata-rata dB(A)</th>
                <th className="px-4 py-2.5 text-right">Puncak dB(A)</th>
                <th className="px-4 py-2.5">Jam Paling Bising</th>
                <th className="px-4 py-2.5">Sumber Dominan</th>
                <th className="px-4 py-2.5">Kejadian Bising</th>
                <th className="px-4 py-2.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {data.locations.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-sm text-ink-muted">
                    Belum ada lokasi terdaftar pada zona ini.
                  </td>
                </tr>
              ) : (
                data.locations.map((loc) => {
                  const exceedsAvg = (loc.avg_db ?? 0) > (loc.threshold_db || 70);
                  return (
                    <tr
                      key={loc.location_id}
                      onClick={() => onSelectLocation(loc.location_id)}
                      className="cursor-pointer transition-colors hover:bg-accent-soft/45"
                    >
                      <td className="px-4 py-3">
                        <div className="font-semibold text-ink">{loc.location_name}</div>
                        <div className="font-measure text-xs text-ink-muted">{loc.location_id}</div>
                      </td>
                      <td className="px-4 py-3">
                        <ZoneTag zone={loc.zone_type} />
                      </td>
                      <td className="font-measure px-4 py-3 text-right font-medium text-ink">
                        {loc.total_recordings}
                      </td>
                      <td className="font-measure px-4 py-3 text-right">
                        <span
                          className={`font-semibold ${exceedsAvg ? 'text-bising' : 'text-ink'}`}
                        >
                          {loc.avg_db !== null ? `${loc.avg_db.toFixed(1)}` : '—'}
                        </span>
                      </td>
                      <td className="font-measure px-4 py-3 text-right text-ink-secondary">
                        {loc.peak_db !== null ? `${loc.peak_db.toFixed(1)}` : '—'}
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-measure inline-flex items-center gap-1 whitespace-nowrap rounded border border-border bg-surface-subtle px-2 py-0.5 text-xs font-medium text-ink">
                          {formatHourRange(loc.peak_hour)}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <SourcePill
                          sourceClass={loc.dominant_source}
                          label={loc.dominant_source_label}
                        />
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <span
                            className={`font-measure text-xs font-semibold ${
                              loc.bising_count > 0 ? 'text-bising' : 'text-normal'
                            }`}
                          >
                            {loc.bising_count}/{loc.total_recordings} ({loc.bising_rate_pct.toFixed(0)}%)
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectLocation(loc.location_id);
                          }}
                          className="inline-flex items-center gap-1 rounded-md border border-accent-border bg-accent-soft px-2.5 py-1 text-xs font-semibold text-accent hover:bg-accent hover:text-white"
                        >
                          Detail
                          <ChevronRight className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
