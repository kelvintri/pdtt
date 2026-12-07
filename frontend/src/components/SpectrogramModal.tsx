import { useEffect, useRef } from 'react';
import { Volume2, X } from 'lucide-react';
import { formatDateTimeID, getSoundClassColor, getSoundClassLabel, SOUND_CLASS_ORDER } from '../lib/constants';
import type { RecordingItem } from '../types/api';
import { StatusBadge, ZoneTag } from './StatusBadge';

interface SpectrogramModalProps {
  recording: RecordingItem | null;
  onClose: () => void;
}

export function SpectrogramModal({ recording, onClose }: SpectrogramModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (recording && !dialog.open) {
      dialog.showModal();
    } else if (!recording && dialog.open) {
      dialog.close();
    }
  }, [recording]);

  if (!recording) {
    return <dialog ref={dialogRef} className="hidden" />;
  }

  const sortedProbs = Object.entries(recording.probabilities)
    .filter(([k]) => SOUND_CLASS_ORDER.includes(k as (typeof SOUND_CLASS_ORDER)[number]) || true)
    .sort(([, a], [, b]) => b - a);

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
      className="m-auto w-full max-w-3xl rounded-lg border border-border-strong bg-surface p-0 text-ink shadow-xl"
    >
      <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
        <div className="min-w-0">
          <h3 className="truncate text-base font-semibold text-ink">
            Inspeksi Mel-Spectrogram &amp; Bukti Akustik
          </h3>
          <p className="truncate text-xs text-ink-muted">
            {recording.filename} · {recording.location_name} · {formatDateTimeID(recording.recorded_at)}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border bg-surface text-ink-secondary hover:bg-surface-muted hover:text-ink"
          aria-label="Tutup modal spektrogram"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="space-y-5 p-5">
        <div className="grid grid-cols-2 gap-3 rounded-md border border-border bg-surface-subtle p-3.5 sm:grid-cols-4">
          <div>
            <div className="text-xs text-ink-muted">Sumber Prediksi</div>
            <div className="mt-0.5 text-sm font-semibold text-ink">{recording.predicted_label}</div>
            <div className="font-measure text-xs text-ink-secondary">
              Keyakinan {(recording.confidence * 100).toFixed(1)}%
            </div>
          </div>
          <div>
            <div className="text-xs text-ink-muted">Rata-rata / Puncak</div>
            <div className="font-measure mt-0.5 text-sm font-semibold text-ink">
              {recording.db_spl_avg.toFixed(1)} / {recording.db_spl_peak.toFixed(1)} dB(A)
            </div>
            <div className="text-xs text-ink-secondary">
              Ambang {recording.noise_threshold_db.toFixed(0)} dB(A)
            </div>
          </div>
          <div>
            <div className="text-xs text-ink-muted">Zona &amp; Model</div>
            <div className="mt-1 flex items-center gap-1.5">
              <ZoneTag zone={recording.zone_type} />
              <span className="rounded border border-border bg-surface px-1.5 py-0.5 font-measure text-[11px] font-medium uppercase text-ink-secondary">
                {recording.model_type}
              </span>
            </div>
          </div>
          <div>
            <div className="text-xs text-ink-muted">Status Baku Mutu</div>
            <div className="mt-1">
              <StatusBadge status={recording.status} />
            </div>
          </div>
        </div>

        <div className="overflow-hidden rounded-md border border-border bg-surface-muted">
          <img
            src={recording.spectrogram_url}
            alt={`Mel-Spectrogram ${recording.filename}`}
            className="h-auto max-h-72 w-full object-contain bg-[#101417]"
          />
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="rounded-md border border-border bg-surface-subtle p-3.5">
            <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-ink-secondary">
              <Volume2 className="h-4 w-4 text-accent" />
              Pemutar Rekaman Audio
            </div>
            <audio controls src={recording.audio_url} className="w-full" preload="metadata" />
          </div>

          <div className="rounded-md border border-border bg-surface-subtle p-3.5">
            <div className="mb-2 text-xs font-semibold text-ink-secondary">
              Distribusi Probabilitas Kelas
            </div>
            <div className="space-y-1.5">
              {sortedProbs.slice(0, 6).map(([cls, prob]) => (
                <div key={cls} className="flex items-center gap-2 text-xs">
                  <span className="w-36 truncate text-ink-secondary">
                    {getSoundClassLabel(cls)}
                  </span>
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-border">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${Math.max(1, prob * 100)}%`,
                        backgroundColor: getSoundClassColor(cls),
                      }}
                    />
                  </div>
                  <span className="font-measure w-12 text-right font-medium text-ink">
                    {(prob * 100).toFixed(1)}%
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </dialog>
  );
}
