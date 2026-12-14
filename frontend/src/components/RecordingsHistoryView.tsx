import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Filter,
  Image as ImageIcon,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { deleteRecording, fetchLocations, fetchRecordings } from '../lib/api';
import {
  formatDateTimeID,
  getSoundClassLabel,
  getZoneLabel,
  SOUND_CLASS_ORDER,
} from '../lib/constants';
import type { LocationItem, NoiseStatus, RecordingItem, ZoneType } from '../types/api';
import { SourcePill, StatusBadge, ZoneTag } from './StatusBadge';

interface RecordingsHistoryViewProps {
  refreshTrigger: number;
  onOpenSpectrogram: (recording: RecordingItem) => void;
  onRecordDeleted: () => void;
}

export function RecordingsHistoryView({
  refreshTrigger,
  onOpenSpectrogram,
  onRecordDeleted,
}: RecordingsHistoryViewProps) {
  const [recordings, setRecordings] = useState<RecordingItem[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [locations, setLocations] = useState<LocationItem[]>([]);

  const [locationFilter, setLocationFilter] = useState('all');
  const [zoneFilter, setZoneFilter] = useState<ZoneType | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<NoiseStatus | 'all'>('all');
  const [classFilter, setClassFilter] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    fetchLocations()
      .then(setLocations)
      .catch(() => {
        // Optional dropdown enrichment
      });
  }, []);

  const loadRecordings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchRecordings({
        location_id: locationFilter,
        zone_type: zoneFilter,
        status: statusFilter,
        predicted_class: classFilter,
        limit: 100,
        skip: 0,
      });
      setRecordings(res.items);
      setTotalCount(res.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat riwayat rekaman.');
    } finally {
      setLoading(false);
    }
  }, [locationFilter, zoneFilter, statusFilter, classFilter]);

  useEffect(() => {
    let active = true;
    fetchRecordings({
      location_id: locationFilter,
      zone_type: zoneFilter,
      status: statusFilter,
      predicted_class: classFilter,
      limit: 100,
      skip: 0,
    })
      .then((res) => {
        if (!active) return;
        setRecordings(res.items);
        setTotalCount(res.total);
        setError(null);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Gagal memuat riwayat rekaman.');
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [locationFilter, zoneFilter, statusFilter, classFilter, refreshTrigger]);

  const filteredRecordings = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return recordings;
    return recordings.filter(
      (r) =>
        r.filename.toLowerCase().includes(q) ||
        r.location_name.toLowerCase().includes(q) ||
        r.predicted_label.toLowerCase().includes(q) ||
        r.recording_id.toLowerCase().includes(q)
    );
  }, [recordings, searchTerm]);

  const handleConfirmDelete = async (id: string) => {
    setDeletingId(id);
    try {
      await deleteRecording(id);
      setRecordings((prev) => prev.filter((r) => r.recording_id !== id));
      setTotalCount((c) => Math.max(0, c - 1));
      setConfirmDeleteId(null);
      onRecordDeleted();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus rekaman.');
    } finally {
      setDeletingId(null);
    }
  };

  const resetFilters = () => {
    setLocationFilter('all');
    setZoneFilter('all');
    setStatusFilter('all');
    setClassFilter('all');
    setSearchTerm('');
  };

  return (
    <div className="space-y-4">
      {/* Filter Toolbar */}
      <div className="rounded border border-border bg-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-ink">
            <Filter className="h-4 w-4 text-accent" />
            <span>Saring Riwayat Rekaman</span>
            <span className="font-measure rounded border border-border bg-surface-subtle px-2 py-0.5 text-xs font-medium text-ink-secondary">
              {filteredRecordings.length} / {totalCount} rekaman
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={resetFilters}
              className="rounded-md border border-border bg-surface-subtle px-2.5 py-1.5 text-xs font-medium text-ink-secondary hover:bg-surface-muted hover:text-ink"
            >
              Atur Ulang Filter
            </button>
            <button
              type="button"
              onClick={() => void loadRecordings()}
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-ink-secondary hover:bg-surface-muted"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Segarkan
            </button>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
          <div className="relative">
            <Search className="pointer-events-none absolute top-2.5 left-2.5 h-4 w-4 text-ink-muted" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Cari file / lokasi..."
              className="w-full rounded border border-border-strong bg-surface-subtle py-1.5 pr-3 pl-8 text-xs text-ink placeholder:text-ink-muted"
            />
          </div>

          <select
            aria-label="Filter lokasi"
            value={locationFilter}
            onChange={(e) => setLocationFilter(e.target.value)}
            className="rounded border border-border-strong bg-surface-subtle px-2.5 py-1.5 text-xs text-ink"
          >
            <option value="all">Semua Lokasi</option>
            {locations.map((loc) => (
              <option key={loc.location_id} value={loc.location_id}>
                {loc.location_name} ({getZoneLabel(loc.zone_type)})
              </option>
            ))}
          </select>

          <select
            aria-label="Filter zona"
            value={zoneFilter}
            onChange={(e) => setZoneFilter(e.target.value as ZoneType | 'all')}
            className="rounded border border-border-strong bg-surface-subtle px-2.5 py-1.5 text-xs text-ink"
          >
            <option value="all">Semua Zona</option>
            <option value="pasar">Pasar</option>
            <option value="terminal">Terminal</option>
            <option value="kawasan_wisata">Kawasan Wisata</option>
          </select>

          <select
            aria-label="Filter status baku mutu"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as NoiseStatus | 'all')}
            className="rounded border border-border-strong bg-surface-subtle px-2.5 py-1.5 text-xs text-ink"
          >
            <option value="all">Semua Status</option>
            <option value="bising">BISING (&gt; 70 dB(A))</option>
            <option value="normal">NORMAL (≤ 70 dB(A))</option>
          </select>

          <select
            aria-label="Filter kelas sumber suara"
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            className="rounded border border-border-strong bg-surface-subtle px-2.5 py-1.5 text-xs text-ink"
          >
            <option value="all">Semua Sumber Suara</option>
            {SOUND_CLASS_ORDER.map((cls) => (
              <option key={cls} value={cls}>
                {getSoundClassLabel(cls)}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-md border border-bising-border bg-bising-bg px-4 py-3 text-xs text-bising"
        >
          {error}
        </div>
      )}

      {/* Recordings Table */}
      <div className="overflow-hidden rounded border border-border bg-surface">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-border bg-surface-muted text-xs font-semibold text-ink-secondary">
                <th className="px-3 py-3">Waktu dan File</th>
                <th className="px-3 py-3">Lokasi dan Zona</th>
                <th className="px-3 py-3">Sumber Suara</th>
                <th className="px-3 py-3 text-right">Leq / Puncak</th>
                <th className="px-3 py-3">Status</th>
                <th className="px-3 py-3">Pemutar Audio</th>
                <th className="px-3 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading && recordings.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-sm text-ink-muted">
                    Memuat riwayat rekaman lapangan...
                  </td>
                </tr>
              ) : filteredRecordings.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-sm text-ink-muted">
                    Belum ada rekaman yang sesuai dengan filter pilihan Anda.
                  </td>
                </tr>
              ) : (
                filteredRecordings.map((rec) => {
                  const isConfirming = confirmDeleteId === rec.recording_id;
                  const isDeleting = deletingId === rec.recording_id;
                  return (
                    <tr key={rec.recording_id} className="hover:bg-surface-subtle">
                      <td className="px-3 py-2.5">
                        <div className="font-measure text-xs font-semibold text-ink">
                          {formatDateTimeID(rec.recorded_at)}
                        </div>
                        <div className="max-w-[155px] truncate text-xs text-ink-muted" title={rec.filename}>
                          {rec.filename}
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="text-xs font-semibold text-ink">{rec.location_name}</div>
                        <div className="mt-1">
                          <ZoneTag zone={rec.zone_type} />
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <SourcePill sourceClass={rec.predicted_class} label={rec.predicted_label} />
                        <div className="font-measure mt-0.5 text-[11px] text-ink-muted">
                          {(rec.confidence * 100).toFixed(1)}% · {rec.model_type.toUpperCase()}
                        </div>
                      </td>
                      <td className="font-measure whitespace-nowrap px-3 py-2.5 text-right text-xs">
                        <div
                          className={`font-semibold ${
                            rec.status === 'bising' ? 'text-bising' : 'text-ink'
                          }`}
                        >
                          {rec.db_spl_avg.toFixed(1)} dB(A)
                        </div>
                        <div className="text-[11px] text-ink-muted">
                          Puncak {rec.db_spl_peak.toFixed(1)}
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <StatusBadge status={rec.status} compact />
                      </td>
                      <td className="px-3 py-2.5">
                        <audio controls src={rec.audio_url} preload="none" className="h-8 w-36" />
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => onOpenSpectrogram(rec)}
                            title="Preview Mel-Spectrogram"
                            className="inline-flex items-center gap-1 rounded border border-border bg-surface px-2.5 py-1 text-xs font-medium text-ink hover:bg-surface-muted"
                          >
                            <ImageIcon className="h-3.5 w-3.5 text-accent" />
                            Spektrogram
                          </button>

                          {isConfirming ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                disabled={isDeleting}
                                onClick={() => void handleConfirmDelete(rec.recording_id)}
                                className="inline-flex items-center gap-1 rounded border border-bising-border bg-[#DC2626] px-2 py-1 text-xs font-semibold text-white hover:bg-[#B91C1C] disabled:opacity-60"
                              >
                                <Check className="h-3 w-3" />
                                {isDeleting ? '...' : 'Ya'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="inline-flex items-center rounded border border-border bg-surface p-1 text-ink-secondary hover:bg-surface-muted"
                                aria-label="Batal hapus"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(rec.recording_id)}
                              title="Hapus rekaman"
                              className="inline-flex items-center rounded border border-border bg-surface p-1.5 text-ink-secondary hover:border-bising-border hover:bg-bising-bg hover:text-bising"
                              aria-label={`Hapus ${rec.filename}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
