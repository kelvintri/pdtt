import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Cpu,
  Database,
  ExternalLink,
  FileCode2,
  HardDrive,
  Laptop,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  CHECKPOINT_VERIFY_LOG,
  CNN_EPOCH_HISTORY,
  CONFUSION_MATRICES,
  LAPTOP_HARDWARE_SPECS,
  MATRIX_CLASS_LABELS,
  MODEL_ARTIFACTS_PROOF,
  US8K_DATASET_PROOF,
} from '../data/trainingProof';

type MatrixModelKey = 'cnn' | 'svm' | 'rf';
type MatrixSplitKey = 'us8kTest' | 'fieldEval';

const MODEL_TABS: Array<{ key: MatrixModelKey; label: string }> = [
  { key: 'cnn', label: '2D-CNN (UrbanNoiseCNN)' },
  { key: 'svm', label: 'SVM-RBF (MFCC)' },
  { key: 'rf', label: 'Random Forest (MFCC)' },
];

const KEY_LOG_EPOCHS = new Set([1, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50]);

export function TrainingEvidenceSection() {
  const [matrixModel, setMatrixModel] = useState<MatrixModelKey>('cnn');
  const [matrixSplit, setMatrixSplit] = useState<MatrixSplitKey>('us8kTest');

  const keyEpochRows = useMemo(
    () => CNN_EPOCH_HISTORY.filter((pt) => KEY_LOG_EPOCHS.has(pt.epoch)),
    []
  );

  const matrixBundle = CONFUSION_MATRICES[matrixModel];
  const activeMatrix = matrixSplit === 'us8kTest' ? matrixBundle.us8kTest : matrixBundle.fieldEval;
  const activeAcc = matrixSplit === 'us8kTest' ? matrixBundle.us8kTestAcc : matrixBundle.fieldAcc;
  const activeF1 = matrixSplit === 'us8kTest' ? matrixBundle.us8kTestF1 : matrixBundle.fieldF1;

  return (
    <section
      data-testid="training-evidence-section"
      className="space-y-4 rounded border border-border bg-surface p-5"
    >
      {/* Header Strip */}
      <div className="flex flex-col gap-2 border-b border-border pb-3 md:flex-row md:items-center md:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-accent" />
            <h2 className="text-base font-bold text-ink">
              Bukti Training UrbanSound8K &amp; Spesifikasi Laptop Pelatihan
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-ink-muted">
            Log konvergensi 50 epoch asli, confusion matrix 6x6, hash SHA-256 artefak model, dan spesifikasi perangkat keras pelatihan.
          </p>
        </div>

        <span className="font-measure inline-flex w-fit items-center gap-1.5 rounded border border-accent-border bg-accent-soft px-2.5 py-1 text-[11px] font-semibold text-accent">
          <CheckCircle2 className="h-3.5 w-3.5" />
          CUDA 12.8 · 0 fsID Leak · 50 Epoch
        </span>
      </div>

      {/* Block 1: Real 50-Epoch 2D-CNN Curves */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded border border-border bg-surface-subtle p-4">
          <div className="mb-2.5 flex items-center justify-between gap-2 border-b border-border pb-2">
            <div>
              <h3 className="text-sm font-semibold text-ink">
                Loss Pelatihan vs Validasi 2D-CNN (50 Epoch)
              </h3>
              <p className="text-xs text-ink-muted">
                Train Fold 1–7 (3.892 klip) vs Val Fold 8 (473 klip)
              </p>
            </div>
            <span className="font-measure text-xs font-semibold text-threshold">
              Best Ep 35
            </span>
          </div>

          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={CNN_EPOCH_HISTORY} margin={{ top: 10, right: 14, left: -14, bottom: 2 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E2936" vertical={false} />
                <XAxis
                  dataKey="epoch"
                  tick={{ fontSize: 11, fill: '#8294A7' }}
                  axisLine={{ stroke: '#1E2936' }}
                  tickLine={false}
                />
                <YAxis
                  domain={[0.6, 1.7]}
                  tick={{ fontSize: 11, fill: '#8294A7' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ stroke: '#2D3B4C' }}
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
                <ReferenceLine
                  x={35}
                  stroke="#F59E0B"
                  strokeDasharray="4 4"
                  label={{ value: 'Ep 35', position: 'top', fill: '#FCD34D', fontSize: 10 }}
                />
                <Line
                  type="monotone"
                  dataKey="trainLoss"
                  name="Train Loss"
                  stroke="#38BDF8"
                  strokeWidth={2}
                  dot={false}
                  isAnimationActive={false}
                />
                <Line
                  type="monotone"
                  dataKey="valLoss"
                  name="Val Loss"
                  stroke="#F59E0B"
                  strokeWidth={2}
                  dot={false}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded border border-border bg-surface-subtle p-4">
          <div className="mb-2.5 flex items-center justify-between gap-2 border-b border-border pb-2">
            <div>
              <h3 className="text-sm font-semibold text-ink">
                Akurasi &amp; Macro-F1 Validasi (%) (50 Epoch)
              </h3>
              <p className="text-xs text-ink-muted">
                SpecAugment + CosineAnnealingLR · Puncak 79,65% Macro-F1
              </p>
            </div>
            <span className="font-measure text-xs font-semibold text-accent">
              79,65% F1
            </span>
          </div>

          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={CNN_EPOCH_HISTORY} margin={{ top: 10, right: 14, left: -14, bottom: 2 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E2936" vertical={false} />
                <XAxis
                  dataKey="epoch"
                  tick={{ fontSize: 11, fill: '#8294A7' }}
                  axisLine={{ stroke: '#1E2936' }}
                  tickLine={false}
                />
                <YAxis
                  domain={[25, 95]}
                  tick={{ fontSize: 11, fill: '#8294A7' }}
                  axisLine={false}
                  tickLine={false}
                  unit="%"
                />
                <Tooltip
                  cursor={{ stroke: '#2D3B4C' }}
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
                <ReferenceLine
                  x={35}
                  stroke="#F59E0B"
                  strokeDasharray="4 4"
                  label={{ value: 'Checkpoint', position: 'top', fill: '#FCD34D', fontSize: 10 }}
                />
                <Line
                  type="monotone"
                  dataKey="trainAcc"
                  name="Train Acc (%)"
                  stroke="#8294A7"
                  strokeWidth={1.8}
                  dot={false}
                  isAnimationActive={false}
                />
                <Line
                  type="monotone"
                  dataKey="valAcc"
                  name="Val Acc (%)"
                  stroke="#38BDF8"
                  strokeWidth={2}
                  dot={false}
                  isAnimationActive={false}
                />
                <Line
                  type="monotone"
                  dataKey="valMacroF1"
                  name="Val Macro-F1 (%)"
                  stroke="#10D9A0"
                  strokeWidth={2.2}
                  dot={false}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Collapsible Checkpoint Epoch Log */}
      <details className="rounded border border-border bg-surface-subtle px-3.5 py-2.5">
        <summary className="cursor-pointer select-none text-xs font-semibold text-ink">
          Lihat ringkasan log pelatihan 50 epoch dari cnn_training_summary.json (tiap 5 epoch)
        </summary>
        <div className="mt-2.5 overflow-x-auto border-t border-border pt-2">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-border bg-surface-muted text-[11px] text-ink-secondary">
                <th className="px-2.5 py-1.5 font-semibold">Epoch</th>
                <th className="px-2.5 py-1.5 text-right font-semibold">Train Loss</th>
                <th className="px-2.5 py-1.5 text-right font-semibold">Val Loss</th>
                <th className="px-2.5 py-1.5 text-right font-semibold">Train Acc</th>
                <th className="px-2.5 py-1.5 text-right font-semibold">Val Acc</th>
                <th className="px-2.5 py-1.5 text-right font-semibold">Val Macro-F1</th>
                <th className="px-2.5 py-1.5 text-right font-semibold">Learning Rate</th>
              </tr>
            </thead>
            <tbody className="font-measure divide-y divide-border">
              {keyEpochRows.map((row) => {
                const isBest = row.epoch === 35;
                return (
                  <tr key={row.epoch} className={isBest ? 'bg-accent-soft/50 text-accent' : 'text-ink-secondary'}>
                    <td className="px-2.5 py-1.5 font-semibold text-ink">
                      Epoch {row.epoch}
                      {isBest && (
                        <span className="ml-2 rounded bg-accent px-1.5 py-0.5 text-[10px] font-bold text-accent-ink">
                          BEST
                        </span>
                      )}
                    </td>
                    <td className="px-2.5 py-1.5 text-right">{row.trainLoss.toFixed(3)}</td>
                    <td className="px-2.5 py-1.5 text-right">{row.valLoss.toFixed(3)}</td>
                    <td className="px-2.5 py-1.5 text-right">{row.trainAcc.toFixed(2)}%</td>
                    <td className="px-2.5 py-1.5 text-right">{row.valAcc.toFixed(2)}%</td>
                    <td className="px-2.5 py-1.5 text-right font-semibold text-ink">
                      {row.valMacroF1.toFixed(2)}%
                    </td>
                    <td className="px-2.5 py-1.5 text-right">{row.lr.toFixed(6)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </details>

      {/* Block 2: Interactive 6x6 Confusion Matrix */}
      <div className="rounded border border-border bg-surface-subtle p-4">
        <div className="flex flex-col gap-3 border-b border-border pb-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h3 className="text-sm font-semibold text-ink">
              Confusion Matrix 6x6 Asli (Baris: Aktual · Kolom: Prediksi)
            </h3>
            <p className="text-xs text-ink-muted">
              Akurasi{' '}
              <span className="font-measure font-semibold text-accent">{activeAcc.toFixed(2)}%</span>
              {' · '}Macro-F1{' '}
              <span className="font-measure font-semibold text-ink">{activeF1.toFixed(2)}%</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap gap-1.5">
              {MODEL_TABS.map((m) => {
                const active = matrixModel === m.key;
                return (
                  <button
                    key={m.key}
                    type="button"
                    data-testid={`cm-model-${m.key}`}
                    onClick={() => setMatrixModel(m.key)}
                    className={`rounded border px-2.5 py-1 text-xs font-semibold transition-colors ${
                      active
                        ? 'border-accent bg-accent font-bold text-accent-ink'
                        : 'border-border bg-surface text-ink-secondary hover:border-border-strong hover:text-ink'
                    }`}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>

            <div className="h-4 w-px bg-border" aria-hidden="true" />

            <div className="flex gap-1.5">
              <button
                type="button"
                data-testid="cm-split-us8k"
                onClick={() => setMatrixSplit('us8kTest')}
                className={`rounded border px-2.5 py-1 text-xs font-semibold transition-colors ${
                  matrixSplit === 'us8kTest'
                    ? 'border-accent bg-accent font-bold text-accent-ink'
                    : 'border-border bg-surface text-ink-secondary hover:border-border-strong hover:text-ink'
                }`}
              >
                US8K Fold 9–10 (990)
              </button>
              <button
                type="button"
                data-testid="cm-split-field"
                onClick={() => setMatrixSplit('fieldEval')}
                className={`rounded border px-2.5 py-1 text-xs font-semibold transition-colors ${
                  matrixSplit === 'fieldEval'
                    ? 'border-accent bg-accent font-bold text-accent-ink'
                    : 'border-border bg-surface text-ink-secondary hover:border-border-strong hover:text-ink'
                }`}
              >
                Uji Lapangan (60)
              </button>
            </div>
          </div>
        </div>

        <div className="mt-3 overflow-x-auto">
          <table className="w-full border-collapse text-center text-xs">
            <thead>
              <tr className="bg-surface-muted text-[11px] font-semibold text-ink-secondary">
                <th className="border border-border px-2.5 py-2 text-left">Aktual \ Prediksi</th>
                {MATRIX_CLASS_LABELS.map((lbl) => (
                  <th key={lbl} className="border border-border px-2 py-2">
                    {lbl}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {activeMatrix.map((row, rIdx) => {
                const rowSum = row.reduce((acc, v) => acc + v, 0);
                return (
                  <tr key={MATRIX_CLASS_LABELS[rIdx]}>
                    <th className="border border-border bg-surface px-2.5 py-2 text-left text-xs font-semibold text-ink">
                      {MATRIX_CLASS_LABELS[rIdx]}
                    </th>
                    {row.map((val, cIdx) => {
                      const ratio = rowSum > 0 ? val / rowSum : 0;
                      const isDiag = rIdx === cIdx;
                      const bgStyle =
                        val === 0
                          ? { backgroundColor: '#0E151D' }
                          : isDiag
                            ? { backgroundColor: `rgba(16, 217, 160, ${(0.14 + ratio * 0.52).toFixed(2)})` }
                            : { backgroundColor: `rgba(255, 90, 95, ${(0.12 + ratio * 0.48).toFixed(2)})` };

                      return (
                        <td
                          key={`${rIdx}-${cIdx}`}
                          style={bgStyle}
                          className="font-measure border border-border px-2 py-2"
                        >
                          <div className={`text-xs font-bold ${val === 0 ? 'text-ink-muted/50' : 'text-ink'}`}>
                            {val}
                          </div>
                          {val > 0 && (
                            <div className="text-[10px] text-ink-secondary">
                              {Math.round(ratio * 100)}%
                            </div>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Block 3: Two-Column Provenance (UrbanSound8K & Artifacts vs Laptop Hardware) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left: Dataset UrbanSound8K & Model File Hashes */}
        <div className="space-y-3 rounded border border-border bg-surface-subtle p-4 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2.5">
            <div className="flex items-center gap-2">
              <Database className="h-4 w-4 text-accent" />
              <h3 className="text-sm font-semibold text-ink">
                Bukti Sumber UrbanSound8K &amp; Audit Artefak Model
              </h3>
            </div>
            <div className="flex items-center gap-2 text-[11px]">
              <a
                href={US8K_DATASET_PROOF.hfUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded border border-border bg-surface px-2 py-1 font-semibold text-accent hover:border-accent-border"
              >
                HuggingFace
                <ExternalLink className="h-3 w-3" />
              </a>
              <a
                href={US8K_DATASET_PROOF.zenodoUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded border border-border bg-surface px-2 py-1 font-semibold text-ink-secondary hover:border-border-strong hover:text-ink"
              >
                Zenodo
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded border border-border bg-surface px-2.5 py-2">
              <div className="text-[10px] font-semibold uppercase text-ink-muted">Total Klip</div>
              <div className="font-measure text-sm font-bold text-ink">5.355 klip</div>
            </div>
            <div className="rounded border border-border bg-surface px-2.5 py-2">
              <div className="text-[10px] font-semibold uppercase text-ink-muted">Unique fsID</div>
              <div className="font-measure text-sm font-bold text-accent">662 sumber</div>
            </div>
            <div className="rounded border border-border bg-surface px-2.5 py-2">
              <div className="text-[10px] font-semibold uppercase text-ink-muted">Fold Split</div>
              <div className="font-measure text-sm font-bold text-ink">10 Fold</div>
            </div>
            <div className="rounded border border-border bg-surface px-2.5 py-2">
              <div className="text-[10px] font-semibold uppercase text-ink-muted">Cross-Split Leak</div>
              <div className="font-measure text-sm font-bold text-normal">0 overlap</div>
            </div>
          </div>

          <p className="text-xs text-ink-secondary">{US8K_DATASET_PROOF.dedupNote}</p>

          <div className="overflow-x-auto rounded border border-border">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-border bg-surface-muted text-[11px] text-ink-secondary">
                  <th className="px-2.5 py-1.5 font-semibold">File Model</th>
                  <th className="px-2.5 py-1.5 font-semibold">Ukuran</th>
                  <th className="px-2.5 py-1.5 font-semibold">SHA-256</th>
                  <th className="px-2.5 py-1.5 font-semibold">Waktu Simpan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border bg-surface">
                {MODEL_ARTIFACTS_PROOF.map((art) => (
                  <tr key={art.filename}>
                    <td className="px-2.5 py-1.5">
                      <div className="font-measure flex items-center gap-1.5 font-semibold text-ink">
                        <FileCode2 className="h-3.5 w-3.5 text-accent" />
                        {art.filename}
                      </div>
                      <div className="text-[11px] text-ink-muted">{art.trainingNote}</div>
                    </td>
                    <td className="font-measure whitespace-nowrap px-2.5 py-1.5 text-ink">
                      {art.sizeHuman}
                    </td>
                    <td className="font-measure whitespace-nowrap px-2.5 py-1.5 text-accent">
                      {art.sha256Prefix}...
                    </td>
                    <td className="font-measure whitespace-nowrap px-2.5 py-1.5 text-ink-muted">
                      {art.modifiedAt}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <details className="rounded border border-border bg-surface px-3 py-2">
            <summary className="cursor-pointer select-none text-xs font-semibold text-ink">
              Sampel 6 file WAV asli dari data/urbansound8k/metadata_6class.csv
            </summary>
            <div className="mt-2 overflow-x-auto border-t border-border pt-2">
              <table className="w-full border-collapse text-left text-[11px]">
                <thead>
                  <tr className="border-b border-border text-ink-muted">
                    <th className="py-1 pr-2 font-semibold">slice_file_name</th>
                    <th className="py-1 pr-2 font-semibold">Kelas</th>
                    <th className="py-1 pr-2 font-semibold">fsID</th>
                    <th className="py-1 pr-2 font-semibold">Fold</th>
                    <th className="py-1 font-semibold">Durasi</th>
                  </tr>
                </thead>
                <tbody className="font-measure divide-y divide-border text-ink-secondary">
                  {US8K_DATASET_PROOF.sampleClips.map((clip) => (
                    <tr key={clip.file}>
                      <td className="py-1 pr-2 text-ink">{clip.file}</td>
                      <td className="py-1 pr-2 font-sans">{clip.label}</td>
                      <td className="py-1 pr-2">{clip.fsId}</td>
                      <td className="py-1 pr-2">F{clip.fold}</td>
                      <td className="py-1">{clip.durationSec.toFixed(2)} s</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </div>

        {/* Right: Laptop Hardware Specs & Verification Log */}
        <div className="space-y-3 rounded border border-border bg-surface-subtle p-4 lg:col-span-5">
          <div className="flex items-center gap-2 border-b border-border pb-2.5">
            <Laptop className="h-4 w-4 text-accent" />
            <h3 className="text-sm font-semibold text-ink">
              Spesifikasi Laptop &amp; Lingkungan CUDA
            </h3>
          </div>

          <dl className="divide-y divide-border rounded border border-border bg-surface">
            {LAPTOP_HARDWARE_SPECS.map((spec) => (
              <div key={spec.label} className="px-3 py-2">
                <dt className="flex items-center justify-between text-[11px] font-medium text-ink-muted">
                  <span>{spec.label}</span>
                  {spec.label.includes('GPU') && <Cpu className="h-3 w-3 text-accent" />}
                  {spec.label.includes('NVMe') && <HardDrive className="h-3 w-3 text-ink-muted" />}
                </dt>
                <dd className="mt-0.5 text-xs font-bold text-ink">{spec.value}</dd>
                <dd className="font-measure text-[11px] text-ink-secondary">{spec.detail}</dd>
              </div>
            ))}
          </dl>

          <div className="rounded border border-border bg-[#070B0F] p-3">
            <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-accent">
              <Terminal className="h-3.5 w-3.5" />
              Output Verifikasi nvidia-smi &amp; Checkpoint PyTorch
            </div>
            <pre className="font-measure whitespace-pre-wrap wrap-break-word text-[11px] leading-relaxed text-ink-secondary">
              {CHECKPOINT_VERIFY_LOG}
            </pre>
          </div>
        </div>
      </div>
    </section>
  );
}
