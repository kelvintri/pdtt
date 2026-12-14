import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileAudio,
  Loader2,
  Plus,
  UploadCloud,
  Volume2,
} from 'lucide-react';
import { analyzeAudio, createLocation, fetchLocations } from '../lib/api';
import {
  formatDateTimeID,
  getSoundClassColor,
  getSoundClassLabel,
  getZoneLabel,
  MODEL_OPTIONS,
  SOUND_CLASS_ORDER,
  ZONE_META,
} from '../lib/constants';
import type { LocationItem, ModelType, RecordingItem, ZoneType } from '../types/api';
import { StatusBadge, ZoneTag } from './StatusBadge';

interface UploadAnalyzeViewProps {
  onAnalysisSaved: (recording: RecordingItem) => void;
  onNavigateHistory: () => void;
}

const ACCEPTED_EXTENSIONS = ['.wav', '.mp3', '.ogg', '.m4a', '.webm'];

function toLocalDatetimeInputValue(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

export function UploadAnalyzeView({
  onAnalysisSaved,
  onNavigateHistory,
}: UploadAnalyzeViewProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [locations, setLocations] = useState<LocationItem[]>([]);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewAudioUrl, setPreviewAudioUrl] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const [useCustomLocation, setUseCustomLocation] = useState(false);
  const [locationId, setLocationId] = useState('pasar-besar');
  const [customLocationName, setCustomLocationName] = useState('');
  const [zoneType, setZoneType] = useState<ZoneType>('pasar');
  const [recordedAt, setRecordedAt] = useState(() => toLocalDatetimeInputValue(new Date()));
  const [modelType, setModelType] = useState<ModelType>('cnn');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<RecordingItem | null>(null);

  useEffect(() => {
    fetchLocations()
      .then((list) => {
        setLocations(list);
        if (list.length > 0) {
          setLocationId(list[0].location_id);
          setZoneType(list[0].zone_type);
        }
      })
      .catch(() => {
        // Fallback options stay usable even if locations endpoint fails temporarily
      });
  }, []);

  const handleSelectFile = (file: File | null) => {
    if (!file) return;
    const lower = file.name.toLowerCase();
    const valid = ACCEPTED_EXTENSIONS.some((ext) => lower.endsWith(ext));
    if (!valid) {
      setError(
        `Format file "${file.name}" tidak didukung. Gunakan format .wav, .mp3, .ogg, .m4a, atau .webm.`
      );
      return;
    }
    setError(null);
    setSelectedFile(file);
    setPreviewAudioUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return URL.createObjectURL(file);
    });
  };

  useEffect(() => {
    return () => {
      if (previewAudioUrl) URL.revokeObjectURL(previewAudioUrl);
    };
  }, [previewAudioUrl]);

  const handleLocationChange = (newId: string) => {
    setLocationId(newId);
    const match = locations.find((l) => l.location_id === newId);
    if (match) {
      setZoneType(match.zone_type);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      setError('Pilih atau seret file audio sebelum memulai analisis.');
      return;
    }
    setSubmitting(true);
    setError(null);

    try {
      let targetLocationId = locationId;
      let targetLocationName: string | undefined;

      if (useCustomLocation) {
        const cleanName = customLocationName.trim();
        if (!cleanName) {
          throw new Error('Masukkan nama lokasi baru untuk menyimpan pengukuran.');
        }
        const slug = cleanName
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '');
        targetLocationId = slug || `lokasi-${Date.now()}`;
        targetLocationName = cleanName;
        try {
          const created = await createLocation({
            location_id: targetLocationId,
            location_name: cleanName,
            zone_type: zoneType,
          });
          setLocations((prev) =>
            prev.some((l) => l.location_id === created.location_id) ? prev : [...prev, created]
          );
          targetLocationId = created.location_id;
        } catch {
          // If location already exists or auto-creates during /analyze, continue cleanly
        }
      } else {
        const match = locations.find((l) => l.location_id === targetLocationId);
        targetLocationName = match?.location_name;
      }

      const isoRecordedAt = new Date(recordedAt).toISOString();
      const analyzed = await analyzeAudio({
        file: selectedFile,
        location_id: targetLocationId,
        location_name: targetLocationName,
        zone_type: zoneType,
        recorded_at: isoRecordedAt,
        model_type: modelType,
      });
      setResult(analyzed);
      onAnalysisSaved(analyzed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menganalisis file audio.');
    } finally {
      setSubmitting(false);
    }
  };

  const sortedProbs = useMemo(() => {
    if (!result) return [];
    const entries = SOUND_CLASS_ORDER.map((cls) => ({
      cls,
      label: getSoundClassLabel(cls),
      prob: result.probabilities[cls] ?? 0,
      color: getSoundClassColor(cls),
    }));
    return entries.sort((a, b) => b.prob - a.prob);
  }, [result]);

  const activeThreshold = result?.noise_threshold_db ?? ZONE_META[zoneType].thresholdDb;
  const dbPercentOnScale = result
    ? Math.min(100, Math.max(0, ((result.db_spl_avg - 35) / (105 - 35)) * 100))
    : 0;
  const thresholdPercentOnScale = ((activeThreshold - 35) / (105 - 35)) * 100;

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      {/* Left: Upload & Metadata Form */}
      <form
        onSubmit={handleSubmit}
        className="space-y-4 rounded border border-border bg-surface p-5 lg:col-span-5"
      >
        <div className="border-b border-border pb-3">
          <h2 className="text-base font-bold text-ink">Unggah Rekaman Audio Lapangan</h2>
          <p className="mt-0.5 text-xs text-ink-muted">
            Sistem mengekstrak Mel-Spectrogram atau MFCC, menghitung Leq dB(A) IEC 61672-1, dan mengevaluasi kepatuhan KepmenLH No. 48/1996.
          </p>
        </div>

        {/* Drag & Drop Audio Zone */}
        <div>
          <label className="mb-1.5 block text-xs font-semibold text-ink-secondary">
            File Audio (.wav, .mp3, .ogg, .m4a, .webm)
          </label>
          <div
            role="button"
            tabIndex={0}
            onClick={() => fileInputRef.current?.click()}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              const file = e.dataTransfer.files?.[0] ?? null;
              handleSelectFile(file);
            }}
            className={`cursor-pointer rounded-lg border-2 border-dashed p-5 text-center transition-colors ${
              dragActive
                ? 'border-accent bg-accent-soft'
                : selectedFile
                  ? 'border-accent-border bg-surface-subtle'
                  : 'border-border-strong bg-surface-subtle hover:border-accent hover:bg-accent-soft/40'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".wav,.mp3,.ogg,.m4a,.webm,audio/*"
              className="hidden"
              onChange={(e) => handleSelectFile(e.target.files?.[0] ?? null)}
              data-testid="audio-file-input"
            />
            {selectedFile ? (
              <div className="flex flex-col items-center gap-1.5">
                <FileAudio className="h-7 w-7 text-accent" />
                <div className="max-w-full truncate text-sm font-semibold text-ink">
                  {selectedFile.name}
                </div>
                <div className="font-measure text-xs text-ink-muted">
                  {(selectedFile.size / 1024).toFixed(1)} KB · Klik atau seret file lain untuk mengganti
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-1.5">
                <UploadCloud className="h-7 w-7 text-ink-secondary" />
                <div className="text-sm font-semibold text-ink">
                  Seret file audio ke sini atau klik untuk memilih
                </div>
                <div className="text-xs text-ink-muted">
                  Gunakan rekaman ponsel atau alat ukur lapangan
                </div>
              </div>
            )}
          </div>

          {previewAudioUrl && (
            <div className="mt-2.5 rounded-md border border-border bg-surface-subtle p-2.5">
              <div className="mb-1 text-[11px] font-medium text-ink-muted">
                Preview Audio Lokal
              </div>
              <audio controls src={previewAudioUrl} className="h-8 w-full" />
            </div>
          )}
        </div>

        {/* Location */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label htmlFor="upload-location-select" className="text-xs font-semibold text-ink-secondary">
              Lokasi Pemantauan
            </label>
            <button
              type="button"
              onClick={() => setUseCustomLocation((v) => !v)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline"
            >
              <Plus className="h-3.5 w-3.5" />
              {useCustomLocation ? 'Pilih Lokasi Terdaftar' : 'Tambah Lokasi Baru'}
            </button>
          </div>

          {useCustomLocation ? (
            <input
              type="text"
              value={customLocationName}
              onChange={(e) => setCustomLocationName(e.target.value)}
              placeholder="Contoh: Pasar Baru Selatan"
              className="w-full rounded border border-border-strong bg-surface-subtle px-3 py-2 text-sm text-ink"
              required
            />
          ) : (
            <select
              id="upload-location-select"
              value={locationId}
              onChange={(e) => handleLocationChange(e.target.value)}
              className="w-full rounded border border-border-strong bg-surface-subtle px-3 py-2 text-sm text-ink"
            >
              {locations.length > 0 ? (
                locations.map((loc) => (
                  <option key={loc.location_id} value={loc.location_id}>
                    {loc.location_name} ({getZoneLabel(loc.zone_type)})
                  </option>
                ))
              ) : (
                <>
                  <option value="pasar-besar">Pasar Besar (Pasar)</option>
                  <option value="pasar-baru">Pasar Baru (Pasar)</option>
                  <option value="terminal-induk">Terminal Induk (Terminal)</option>
                  <option value="terminal-kota">Terminal Kota (Terminal)</option>
                  <option value="wisata-alun-alun">Wisata Alun-Alun (Kawasan Wisata)</option>
                  <option value="wisata-pantai">Wisata Pantai (Kawasan Wisata)</option>
                </>
              )}
            </select>
          )}
        </div>

        {/* Zone & Recorded At */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="upload-zone-select" className="mb-1.5 block text-xs font-semibold text-ink-secondary">
              Kategori Zona
            </label>
            <select
              id="upload-zone-select"
              value={zoneType}
              onChange={(e) => setZoneType(e.target.value as ZoneType)}
              className="w-full rounded border border-border-strong bg-surface-subtle px-3 py-2 text-sm text-ink"
            >
              <option value="pasar">Pasar (70 dB(A))</option>
              <option value="terminal">Terminal (70 dB(A))</option>
              <option value="kawasan_wisata">Kawasan Wisata (70 dB(A))</option>
            </select>
          </div>

          <div>
            <label htmlFor="upload-recorded-at" className="mb-1.5 block text-xs font-semibold text-ink-secondary">
              Waktu Pengambilan Rekaman
            </label>
            <input
              id="upload-recorded-at"
              type="datetime-local"
              value={recordedAt}
              onChange={(e) => setRecordedAt(e.target.value)}
              className="w-full rounded border border-border-strong bg-surface-subtle px-3 py-2 text-sm text-ink"
              required
            />
          </div>
        </div>

        {/* Model Selector */}
        <div>
          <span className="mb-1.5 block text-xs font-semibold text-ink-secondary">
            Model Klasifikasi Akustik
          </span>
          <div className="grid grid-cols-3 gap-2">
            {MODEL_OPTIONS.map((opt) => {
              const active = modelType === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setModelType(opt.key)}
                  className={`rounded-md border px-2.5 py-2 text-left transition-colors ${
                    active
                      ? 'border-accent bg-accent-soft text-accent'
                      : 'border-border bg-surface-subtle text-ink-secondary hover:bg-surface-muted'
                  }`}
                >
                  <div className="text-xs font-bold">{opt.shortName}</div>
                  <div className="mt-0.5 truncate text-[11px] opacity-85">
                    {opt.key === 'cnn' ? 'Mel-Spec 2D' : 'MFCC 244d'}
                  </div>
                </button>
              );
            })}
          </div>
          <p className="mt-1.5 text-[11px] text-ink-muted">
            {MODEL_OPTIONS.find((m) => m.key === modelType)?.featureDesc}
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-md border border-bising-border bg-bising-bg p-3 text-xs text-bising"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="inline-flex w-full items-center justify-center gap-2 rounded bg-accent px-4 py-2.5 text-sm font-bold text-accent-ink transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-60"
        >
          {submitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Menganalisis Spektrogram dan dB(A)...
            </>
          ) : (
            <>
              <UploadCloud className="h-4 w-4" />
              Analisis Kebisingan dan Simpan ke Basis Data
            </>
          )}
        </button>
      </form>

      {/* Right: Analysis Result Panel */}
      <div className="space-y-4 lg:col-span-7">
        {!result ? (
          <div className="flex h-full flex-col justify-between rounded border border-border bg-surface p-6">
            <div>
              <h2 className="text-base font-bold text-ink">
                Hasil Klasifikasi Sumber Suara dan Baku Mutu
              </h2>
              <p className="mt-1 text-sm text-ink-secondary">
                Unggah rekaman audio di panel kiri untuk melihat prediksi sumber suara,
                tingkat kebisingan dB(A), dan visualisasi Mel-Spectrogram.
              </p>

              <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-md border border-border bg-surface-subtle p-3.5">
                  <div className="text-xs font-semibold text-ink">1. Kalibrasi A-Weighting IEC 61672-1</div>
                  <p className="mt-1 text-xs text-ink-muted">
                    Tingkat tekanan suara setara (Leq dB(A)) dan puncak sesaat dihitung per bingkai 2048 sampel pada 22.050 Hz.
                  </p>
                </div>
                <div className="rounded-md border border-border bg-surface-subtle p-3.5">
                  <div className="text-xs font-semibold text-ink">2. Klasifikasi 6 Sumber Bising Kota</div>
                  <p className="mt-1 text-xs text-ink-muted">
                    Model mengidentifikasi Klakson, Sirene, Mesin Kendaraan, Musik Jalanan, Konstruksi, atau Keramaian.
                  </p>
                </div>
                <div className="rounded-md border border-border bg-surface-subtle p-3.5">
                  <div className="text-xs font-semibold text-ink">3. Evaluasi KepmenLH No. 48/1996</div>
                  <p className="mt-1 text-xs text-ink-muted">
                    Status NORMAL atau BISING ditentukan berdasarkan baku mutu 70.0 dB(A) pada zona pantau.
                  </p>
                </div>
                <div className="rounded-md border border-border bg-surface-subtle p-3.5">
                  <div className="text-xs font-semibold text-ink">4. Arsip NoSQL dan Pembaruan Dashboard</div>
                  <p className="mt-1 text-xs text-ink-muted">
                    Setiap hasil analisis otomatis tersimpan ke koleksi rekaman dan memperbarui profil lokasi 24 jam.
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-6 flex items-center justify-between border-t border-border pt-4 text-xs text-ink-muted">
              <span>Ambang zona terpilih: {ZONE_META[zoneType].thresholdDb.toFixed(0)} dB(A)</span>
              <span>{ZONE_META[zoneType].peakHint}</span>
            </div>
          </div>
        ) : (
          <div
            data-testid="analysis-result-panel"
            className="space-y-4 rounded border border-border bg-surface p-5"
          >
            {/* Verdict Header */}
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-bold text-ink">{result.predicted_label}</h2>
                  <StatusBadge status={result.status} />
                  <ZoneTag zone={result.zone_type} />
                </div>
                <p className="mt-1 text-xs text-ink-muted">
                  {result.location_name} · {formatDateTimeID(result.recorded_at)} · Model{' '}
                  <span className="font-measure uppercase">{result.model_type}</span> · Keyakinan{' '}
                  <span className="font-measure font-semibold text-ink">
                    {(result.confidence * 100).toFixed(1)}%
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={onNavigateHistory}
                className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface-subtle px-3 py-1.5 text-xs font-semibold text-ink hover:bg-surface-muted"
              >
                <CheckCircle2 className="h-3.5 w-3.5 text-normal" />
                Lihat di Riwayat
              </button>
            </div>

            {/* Acoustic dB(A) Gauge + Baku Mutu Indicator */}
            <div className="rounded-md border border-border bg-surface-subtle p-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <div className="text-xs text-ink-muted">Kebisingan Rata-rata (Leq)</div>
                  <div
                    className={`font-measure mt-0.5 text-2xl font-bold ${
                      result.status === 'bising' ? 'text-bising' : 'text-normal'
                    }`}
                  >
                    {result.db_spl_avg.toFixed(1)}{' '}
                    <span className="text-sm font-normal text-ink-muted">dB(A)</span>
                  </div>
                </div>
                <div>
                  <div className="text-xs text-ink-muted">Puncak Sesaat (Peak)</div>
                  <div className="font-measure mt-0.5 text-2xl font-bold text-ink">
                    {result.db_spl_peak.toFixed(1)}{' '}
                    <span className="text-sm font-normal text-ink-muted">dB(A)</span>
                  </div>
                </div>
                <div>
                  <div className="text-xs text-ink-muted">Baku Mutu KepmenLH 48/1996</div>
                  <div className="font-measure mt-0.5 text-2xl font-bold text-threshold">
                    {activeThreshold.toFixed(1)}{' '}
                    <span className="text-sm font-normal text-ink-muted">dB(A)</span>
                  </div>
                </div>
              </div>

              {/* Scale Meter 35..105 dB(A) */}
              <div className="mt-4">
                <div className="relative h-3 w-full rounded-full bg-surface-muted">
                  <div
                    className={`h-full rounded-full transition-all duration-200 ${
                      result.status === 'bising' ? 'bg-bising' : 'bg-normal'
                    }`}
                    style={{ width: `${dbPercentOnScale}%` }}
                  />
                  <div
                    className="absolute -top-1.5 h-6 w-0.5 bg-threshold"
                    style={{ left: `${thresholdPercentOnScale}%` }}
                    title={`Ambang Baku Mutu ${activeThreshold} dB(A)`}
                  />
                </div>
                <div className="font-measure mt-1.5 flex items-center justify-between text-[11px] text-ink-muted">
                  <span>35 dB(A)</span>
                  <span className="font-semibold text-threshold">
                    Batas {activeThreshold.toFixed(0)} dB(A) (
                    {result.db_spl_avg > activeThreshold
                      ? `+${(result.db_spl_avg - activeThreshold).toFixed(1)} dB melampaui`
                      : `${(activeThreshold - result.db_spl_avg).toFixed(1)} dB di bawah ambang`}
                    )
                  </span>
                  <span>105 dB(A)</span>
                </div>
              </div>
            </div>

            {/* 6-Class Probabilities & Spectrogram */}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="rounded-md border border-border bg-surface p-3.5">
                <h3 className="mb-2.5 text-xs font-semibold text-ink-secondary">
                  Probabilitas 6 Kelas Sumber Suara
                </h3>
                <div className="space-y-2">
                  {sortedProbs.map((item) => {
                    const isTop = item.cls === result.predicted_class;
                    return (
                      <div key={item.cls} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className={isTop ? 'font-bold text-ink' : 'text-ink-secondary'}>
                            {item.label}
                          </span>
                          <span className="font-measure font-semibold text-ink">
                            {(item.prob * 100).toFixed(1)}%
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-muted">
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${Math.max(1.5, item.prob * 100)}%`,
                              backgroundColor: item.color,
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-3">
                <div className="overflow-hidden rounded-md border border-border bg-surface">
                  <div className="border-b border-border bg-surface-subtle px-3 py-2 text-xs font-semibold text-ink-secondary">
                    Visualisasi Mel-Spectrogram
                  </div>
                  <img
                    src={result.spectrogram_url}
                    alt={`Mel-Spectrogram ${result.filename}`}
                    className="h-44 w-full bg-[#070B0F] object-contain"
                  />
                </div>
                <div className="rounded-md border border-border bg-surface-subtle p-3">
                  <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-ink-secondary">
                    <Volume2 className="h-3.5 w-3.5 text-accent" />
                    Putar Rekaman Tersimpan
                  </div>
                  <audio controls src={result.audio_url} className="h-8 w-full" />
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
