import { useCallback, useEffect, useMemo, useState } from 'react';
import { Award, Cpu, RefreshCw, ShieldAlert } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { fetchModelsMetrics } from '../lib/api';
import {
  getSoundClassLabel,
  KEPMENLH_REFERENCE_TABLE,
  SOUND_CLASS_ORDER,
} from '../lib/constants';
import type { ModelComparisonItem, ModelEvalBlock, ModelsMetricsResponse } from '../types/api';
import { TrainingEvidenceSection } from './TrainingEvidenceSection';

type SplitKey = 'us8k_test' | 'field_eval' | 'us8k_val';

interface SplitTab {
  key: SplitKey;
  label: string;
  subtitle: string;
}

const SPLIT_TABS: SplitTab[] = [
  {
    key: 'us8k_test',
    label: 'Uji UrbanSound8K (Fold 9–10)',
    subtitle: 'Evaluasi resmi bebas kebocoran data pada dua fold uji terpisah',
  },
  {
    key: 'field_eval',
    label: 'Uji Lapangan (60 Klip Nyata)',
    subtitle: 'Evaluasi domain shift pada rekaman lapangan Pasar, Terminal, dan Wisata',
  },
  {
    key: 'us8k_val',
    label: 'Validasi (Fold 8)',
    subtitle: 'Himpunan validasi untuk penyetelan hiperparameter dan penghentian dini (early stopping)',
  },
];

function formatPct(val: number | undefined): string {
  if (val === undefined || Number.isNaN(val)) return '—';
  const pct = val <= 1 ? val * 100 : val;
  return `${pct.toFixed(1)}%`;
}

function toPctNumber(val: number | undefined): number {
  if (val === undefined || Number.isNaN(val)) return 0;
  return Number((val <= 1 ? val * 100 : val).toFixed(2));
}

function getSplitBlock(model: ModelComparisonItem, split: SplitKey): ModelEvalBlock | undefined {
  if (split === 'field_eval') return model.field_eval;
  if (split === 'us8k_val') return model.us8k_val;
  return model.us8k_test;
}

export function ModelComparisonView() {
  const [metrics, setMetrics] = useState<ModelsMetricsResponse | null>(null);
  const [split, setSplit] = useState<SplitKey>('us8k_test');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadMetrics = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchModelsMetrics();
      setMetrics(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat metrik perbandingan model.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetchModelsMetrics()
      .then((res) => {
        if (!active) return;
        setMetrics(res);
        setError(null);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Gagal memuat metrik perbandingan model.');
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const availableSplits = useMemo(() => {
    if (!metrics) return [SPLIT_TABS[0]];
    return SPLIT_TABS.filter((tab) =>
      metrics.models.some((m) => Boolean(getSplitBlock(m, tab.key)))
    );
  }, [metrics]);

  const activeSplit: SplitKey = useMemo(() => {
    if (availableSplits.some((s) => s.key === split)) return split;
    return availableSplits[0]?.key ?? 'us8k_test';
  }, [availableSplits, split]);

  const chartData = useMemo(() => {
    if (!metrics) return [];
    return metrics.models.map((m) => {
      const blk = getSplitBlock(m, activeSplit) ?? m.us8k_test;
      const fieldBlk = m.field_eval;
      return {
        name: m.display_name,
        shortName: m.model_key.toUpperCase().replace('_MFCC', '').replace('_MELSPEC', ''),
        Akurasi: toPctNumber(blk?.accuracy),
        'Macro F1': toPctNumber(blk?.macro_f1),
        'Field Akurasi': fieldBlk ? toPctNumber(fieldBlk.accuracy) : undefined,
      };
    });
  }, [metrics, activeSplit]);

  const perClassData = useMemo(() => {
    if (!metrics) return [];
    const modelsWithPerClass = metrics.models.filter((m) => {
      const blk = getSplitBlock(m, activeSplit);
      return Boolean(blk?.per_class_f1 && Object.keys(blk.per_class_f1).length > 0);
    });
    if (modelsWithPerClass.length === 0) return [];

    return SOUND_CLASS_ORDER.map((cls) => {
      const row: Record<string, string | number> = {
        kelas: getSoundClassLabel(cls),
      };
      for (const m of modelsWithPerClass) {
        const blk = getSplitBlock(m, activeSplit);
        const f1 = blk?.per_class_f1?.[cls];
        row[m.display_name] = toPctNumber(f1);
      }
      return row;
    });
  }, [metrics, activeSplit]);

  const bestKey = useMemo(() => {
    if (!metrics || metrics.models.length === 0) return '';
    if (metrics.best_model && activeSplit === 'us8k_test') return metrics.best_model;
    let best = metrics.models[0];
    let bestScore = -1;
    for (const m of metrics.models) {
      const blk = getSplitBlock(m, activeSplit);
      const score = blk?.macro_f1 ?? blk?.accuracy ?? 0;
      if (score > bestScore) {
        bestScore = score;
        best = m;
      }
    }
    return best.model_key;
  }, [metrics, activeSplit]);

  if (loading && !metrics) {
    return (
      <div className="space-y-4">
        <div className="h-24 animate-pulse rounded-lg border border-border bg-surface" />
        <div className="h-80 animate-pulse rounded-lg border border-border bg-surface" />
      </div>
    );
  }

  if (error && !metrics) {
    return (
      <div className="rounded border border-bising-border bg-bising-bg p-6">
        <h2 className="text-base font-bold text-bising">Gagal Memuat Data Uji Banding Model</h2>
        <p className="mt-1 text-sm text-ink-secondary">{error}</p>
        <button
          type="button"
          onClick={() => void loadMetrics()}
          className="mt-4 inline-flex items-center gap-2 rounded bg-accent px-3.5 py-2 text-sm font-bold text-accent-ink hover:bg-accent-hover"
        >
          <RefreshCw className="h-4 w-4" />
          Coba Lagi
        </button>
      </div>
    );
  }

  const activeTabInfo = SPLIT_TABS.find((t) => t.key === activeSplit) ?? SPLIT_TABS[0];

  return (
    <div className="space-y-5">
      {/* Split Selector Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded border border-border bg-surface px-4 py-3">
        <div>
          <h2 className="text-base font-bold text-ink">
            Uji Banding Model Klasifikasi: Random Forest, SVM RBF, dan 2D-CNN
          </h2>
          <p className="text-xs text-ink-muted">{activeTabInfo.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {availableSplits.map((tab) => {
            const active = tab.key === activeSplit;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setSplit(tab.key)}
                className={`rounded border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'border-accent bg-accent font-bold text-accent-ink'
                    : 'border-border bg-surface-subtle text-ink-secondary hover:border-border-strong hover:bg-surface-muted hover:text-ink'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Benchmark Table */}
      <section className="overflow-hidden rounded border border-border bg-surface">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-ink">
            <Cpu className="h-4 w-4 text-accent" />
            Matriks Evaluasi Kinerja dan Efisiensi Komputasi
          </div>
          <span className="text-xs text-ink-muted">
            Sumber: <code className="font-measure">/api/v1/models/metrics</code>
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-border bg-surface-muted text-xs font-semibold text-ink-secondary">
                <th className="px-4 py-2.5">Model Klasifikasi</th>
                <th className="px-4 py-2.5">Representasi Fitur</th>
                <th className="px-4 py-2.5 text-right">Akurasi</th>
                <th className="px-4 py-2.5 text-right">Macro F1</th>
                <th className="px-4 py-2.5 text-right">Weighted F1</th>
                <th className="px-4 py-2.5 text-right">Latensi Inferensi</th>
                <th className="px-4 py-2.5 text-right">Waktu Latih</th>
                <th className="px-4 py-2.5 text-right">Ukuran Model</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {(metrics?.models ?? []).map((m) => {
                const blk = getSplitBlock(m, activeSplit) ?? m.us8k_test;
                const isBest =
                  m.model_key === bestKey ||
                  m.model_key.toLowerCase().includes(bestKey.toLowerCase());
                return (
                  <tr
                    key={m.model_key}
                    className={isBest ? 'bg-accent-soft/45' : 'hover:bg-surface-subtle'}
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-ink">{m.display_name}</span>
                        {isBest && (
                          <span className="inline-flex items-center gap-1 rounded border border-accent-border bg-accent-soft px-2 py-0.5 text-[11px] font-semibold text-accent">
                            <Award className="h-3 w-3" />
                            Terbaik
                          </span>
                        )}
                      </div>
                      {m.architecture && (
                        <div className="mt-0.5 text-xs text-ink-muted">{m.architecture}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-ink-secondary">
                      {m.feature_type ??
                        (m.model_key.includes('cnn')
                          ? 'Mel-Spectrogram (128×173)'
                          : 'MFCC 244 dimensi + Spektral')}
                    </td>
                    <td className="font-measure px-4 py-3 text-right font-bold text-ink">
                      {formatPct(blk?.accuracy)}
                    </td>
                    <td className="font-measure px-4 py-3 text-right font-semibold text-accent">
                      {formatPct(blk?.macro_f1)}
                    </td>
                    <td className="font-measure px-4 py-3 text-right text-ink-secondary">
                      {formatPct(blk?.weighted_f1)}
                    </td>
                    <td className="font-measure px-4 py-3 text-right text-ink">
                      {m.avg_inference_ms !== undefined ? `${m.avg_inference_ms.toFixed(1)} ms` : '—'}
                    </td>
                    <td className="font-measure px-4 py-3 text-right text-ink-secondary">
                      {m.train_time_sec !== undefined ? `${m.train_time_sec.toFixed(1)} dtk` : '—'}
                    </td>
                    <td className="font-measure px-4 py-3 text-right text-ink-secondary">
                      {m.model_size_mb !== undefined ? `${m.model_size_mb.toFixed(2)} MB` : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Visual Comparison Charts */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <section className="rounded border border-border bg-surface-subtle p-4 lg:col-span-6">
          <div className="mb-3 border-b border-border pb-2.5">
            <h3 className="text-sm font-semibold text-ink">
              Perbandingan Akurasi dan Macro F1 (%)
            </h3>
            <p className="text-xs text-ink-muted">{activeTabInfo.label}</p>
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 12, right: 16, left: -12, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E2936" vertical={false} />
                <XAxis dataKey="shortName" tick={{ fontSize: 12, fill: '#B0BECB' }} axisLine={{ stroke: '#1E2936' }} tickLine={false} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#8294A7' }} axisLine={false} tickLine={false} unit="%" />
                <Tooltip
                  cursor={{ fill: 'rgba(148, 163, 184, 0.08)' }}
                  contentStyle={{
                    backgroundColor: '#131920',
                    border: '1px solid #2D3B4C',
                    borderRadius: '6px',
                    color: '#F1F5F9',
                    fontSize: '12px',
                  }}
                  itemStyle={{ color: '#F1F5F9' }}
                  labelStyle={{ color: '#B0BECB', fontWeight: 600 }}
                />
                <Legend wrapperStyle={{ fontSize: 12, color: '#B0BECB' }} />
                <Bar
                  dataKey="Akurasi"
                  fill="#10D9A0"
                  radius={[3, 3, 0, 0]}
                  isAnimationActive={false}
                />
                <Bar
                  dataKey="Macro F1"
                  fill="#38BDF8"
                  radius={[3, 3, 0, 0]}
                  isAnimationActive={false}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="rounded border border-border bg-surface-subtle p-4 lg:col-span-6">
          <div className="mb-3 border-b border-border pb-2.5">
            <h3 className="text-sm font-semibold text-ink">
              F1-Score Per Kelas Sumber Suara (%)
            </h3>
            <p className="text-xs text-ink-muted">
              Performa klasifikasi pada 6 kategori sumber bising perkotaan
            </p>
          </div>
          {perClassData.length > 0 ? (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={perClassData}
                  layout="vertical"
                  margin={{ top: 6, right: 20, left: 20, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E2936" horizontal={false} />
                  <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11, fill: '#8294A7' }} axisLine={{ stroke: '#1E2936' }} tickLine={false} unit="%" />
                  <YAxis
                    type="category"
                    dataKey="kelas"
                    width={132}
                    tick={{ fontSize: 11, fill: '#B0BECB' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(148, 163, 184, 0.08)' }}
                    contentStyle={{
                      backgroundColor: '#131920',
                      border: '1px solid #2D3B4C',
                      borderRadius: '6px',
                      color: '#F1F5F9',
                      fontSize: '12px',
                    }}
                    itemStyle={{ color: '#F1F5F9' }}
                    labelStyle={{ color: '#B0BECB', fontWeight: 600 }}
                  />
                  <Legend wrapperStyle={{ fontSize: 11, color: '#B0BECB' }} />
                  {(metrics?.models ?? []).map((m, idx) => {
                    const colors = ['#64748B', '#38BDF8', '#10D9A0'];
                    return (
                      <Bar
                        key={m.model_key}
                        dataKey={m.display_name}
                        fill={colors[idx % colors.length]}
                        radius={[0, 3, 3, 0]}
                        isAnimationActive={false}
                      />
                    );
                  })}
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="flex h-72 items-center justify-center rounded border border-dashed border-border bg-surface text-xs text-ink-muted">
              Data F1 per kelas belum tersedia pada pembagian data ini.
            </div>
          )}
        </section>
      </div>

      {/* Real UrbanSound8K Training Proof & Laptop Hardware Specs */}
      <TrainingEvidenceSection />

      {/* Statutory Reference: KepmenLH 48/1996 */}
      <section className="overflow-hidden rounded border border-border bg-surface">
        <div className="flex items-center gap-2 border-b border-border px-4 py-3">
          <ShieldAlert className="h-4 w-4 text-threshold" />
          <h3 className="text-sm font-semibold text-ink">
            Rujukan Baku Tingkat Kebisingan: KepmenLH No. 48 Tahun 1996 (Lampiran I)
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-border bg-surface-muted font-semibold text-ink-secondary">
                <th className="px-4 py-2.5">Peruntukan Kawasan / Lingkungan Kegiatan</th>
                <th className="px-4 py-2.5 text-right">Baku Mutu dB(A)</th>
                <th className="px-4 py-2.5">Keterangan Operasional</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {KEPMENLH_REFERENCE_TABLE.map((row) => {
                const isProjectZone = row.keterangan.includes('Zona pantau');
                return (
                  <tr key={row.kawasan} className={isProjectZone ? 'bg-threshold-bg/55' : ''}>
                    <td className={`px-4 py-2 ${isProjectZone ? 'font-semibold text-ink' : 'text-ink-secondary'}`}>
                      {row.kawasan}
                    </td>
                    <td className="font-measure px-4 py-2 text-right font-semibold text-ink">
                      {row.bakuMutu}.0 dB(A)
                    </td>
                    <td className="px-4 py-2 text-ink-muted">{row.keterangan}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
