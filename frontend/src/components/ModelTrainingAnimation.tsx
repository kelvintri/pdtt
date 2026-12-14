import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, SkipBack, SkipForward } from 'lucide-react';

interface AnimStepMeta {
  id: number;
  tabLabel: string;
  title: string;
  caption: string;
}

const ANIM_STEPS: AnimStepMeta[] = [
  {
    id: 1,
    tabLabel: '1. Fold Split',
    title: 'Fold Split UrbanSound8K (No Data Leakage)',
    caption: '5.355 klip UrbanSound8K dibagi per fold agar 0 klip lapangan masuk training.',
  },
  {
    id: 2,
    tabLabel: '2. Sinyal 4,0 s',
    title: 'Audio Mono 22.050 Hz & Sliding Window 4,0 s',
    caption: 'Sinyal diseragamkan ke mono 22.050 Hz lalu dipindai sliding window 4,0 detik.',
  },
  {
    id: 3,
    tabLabel: '3. MFCC & Mel',
    title: 'Ekstraksi Dua Cabang Fitur & SpecAugment',
    caption: 'Sinyal 4,0 detik bercabang ke ringkasan MFCC 244 dimensi dan matriks Mel-Spectrogram.',
  },
  {
    id: 4,
    tabLabel: '4. Latih Model',
    title: 'Konvergensi Pelatihan RF, SVM-RBF, & 2D-CNN',
    caption: 'Bobot model klasik dan 4 blok UrbanNoiseCNN dilatih pada Fold 1–7 hingga konvergen.',
  },
  {
    id: 5,
    tabLabel: '5. Uji Domain',
    title: 'Test US8K vs Domain Shift Lapangan',
    caption: 'SVM unggul di uji US8K (87,37%), sedangkan 2D-CNN bertahan tertinggi di lapangan (70,00%).',
  },
  {
    id: 6,
    tabLabel: '6. Deploy AI',
    title: 'Ekspor Artefak Produksi & Inferensi Real-Time',
    caption: 'Bobot terbaik dimuat ke RAM backend saat startup untuk klasifikasi 8,37 ms per klip.',
  },
];

// Measured Val Macro-F1 (%) checkpoints from reports/metrics/cnn_training_summary.json
const CNN_EPOCHS: Array<{ epoch: number; valF1: number }> = [
  { epoch: 1, valF1: 33.0 },
  { epoch: 5, valF1: 57.7 },
  { epoch: 10, valF1: 66.0 },
  { epoch: 15, valF1: 71.6 },
  { epoch: 20, valF1: 75.6 },
  { epoch: 25, valF1: 76.7 },
  { epoch: 30, valF1: 78.6 },
  { epoch: 35, valF1: 79.7 },
  { epoch: 40, valF1: 78.0 },
  { epoch: 45, valF1: 78.7 },
  { epoch: 50, valF1: 79.4 },
];

const MODEL_BENCHMARKS: Array<{
  key: string;
  label: string;
  us8k: number;
  field: number;
  summaryText: string;
}> = [
  {
    key: 'cnn',
    label: '2D-CNN (UrbanNoiseCNN)',
    us8k: 81.41,
    field: 70.0,
    summaryText: 'US8K 81,41% → Lapangan 70,00%',
  },
  {
    key: 'rf',
    label: 'Random Forest + MFCC',
    us8k: 85.45,
    field: 60.0,
    summaryText: 'US8K 85,45% → Lapangan 60,00%',
  },
  {
    key: 'svm',
    label: 'SVM-RBF + MFCC',
    us8k: 87.37,
    field: 58.33,
    summaryText: 'US8K 87,37% → Lapangan 58,33%',
  },
];

function buildCurvePolyline(points: Array<{ epoch: number; valF1: number }>): {
  polyline: string;
  bestX: number;
  bestY: number;
  endX: number;
  endY: number;
} {
  const mapX = (epoch: number) => 36 + ((epoch - 1) / 49) * 284;
  const mapY = (val: number) => 116 - ((val - 25) / 65) * 94;
  const polyline = points.map((p) => `${mapX(p.epoch).toFixed(1)},${mapY(p.valF1).toFixed(1)}`).join(' ');
  const best = points.find((p) => p.epoch === 35) ?? points[0];
  const last = points[points.length - 1];
  return {
    polyline,
    bestX: mapX(best.epoch),
    bestY: mapY(best.valF1),
    endX: mapX(last.epoch),
    endY: mapY(last.valF1),
  };
}

export function ModelTrainingAnimation() {
  const rootRef = useRef<HTMLDivElement>(null);
  const [stepIndex, setStepIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true;
    return !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });
  const [isVisible, setIsVisible] = useState(true);
  const [tabVisible, setTabVisible] = useState(() =>
    typeof document === 'undefined' ? true : document.visibilityState !== 'hidden'
  );
  const [domainMode, setDomainMode] = useState<'us8k' | 'field'>('us8k');

  useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]) setIsVisible(entries[0].isIntersecting);
      },
      { threshold: 0.15 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onVisChange = () => setTabVisible(document.visibilityState !== 'hidden');
    document.addEventListener('visibilitychange', onVisChange);
    return () => document.removeEventListener('visibilitychange', onVisChange);
  }, []);

  const isMotionActive = isPlaying && isVisible && tabVisible;

  useEffect(() => {
    if (!isMotionActive) return;
    const timer = window.setInterval(() => {
      setStepIndex((prev) => {
        const next = (prev + 1) % ANIM_STEPS.length;
        if (next === 4) setDomainMode('us8k');
        return next;
      });
    }, 4200);
    return () => window.clearInterval(timer);
  }, [isMotionActive]);

  useEffect(() => {
    if (stepIndex !== 4 || !isMotionActive) return;
    const flipTimer = window.setTimeout(() => {
      setDomainMode('field');
    }, 1800);
    return () => window.clearTimeout(flipTimer);
  }, [stepIndex, isMotionActive]);

  const currentStep = ANIM_STEPS[stepIndex];
  const pauseStyle = isMotionActive ? undefined : ({ animationPlayState: 'paused' } as const);
  const curve = buildCurvePolyline(CNN_EPOCHS);

  const selectStep = (nextIdx: number) => {
    const clamped = (nextIdx + ANIM_STEPS.length) % ANIM_STEPS.length;
    if (clamped === 4) setDomainMode('us8k');
    setStepIndex(clamped);
  };

  return (
    <div
      ref={rootRef}
      data-testid="model-training-animation"
      className="rounded border border-border bg-surface p-5"
    >
      {/* Header + Playback Controls */}
      <div className="flex flex-col gap-3 border-b border-border pb-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-bold text-ink">Animasi Pembuatan Model AI</h2>
          <p className="text-xs text-ink-muted">
            Simulasi 6 langkah pembentukan model klasifikasi suara kota dari UrbanSound8K.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            data-testid="anim-play-toggle"
            onClick={() => setIsPlaying((p) => !p)}
            className="inline-flex items-center gap-1.5 rounded border border-accent-border bg-accent-soft px-2.5 py-1.5 text-xs font-semibold text-accent transition-colors hover:bg-accent hover:text-accent-ink"
          >
            {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {isPlaying ? 'Jeda' : 'Putar'}
          </button>

          <button
            type="button"
            data-testid="anim-prev-btn"
            aria-label="Tahap sebelumnya"
            onClick={() => selectStep(stepIndex - 1)}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border bg-surface-subtle text-ink-secondary hover:bg-surface-muted hover:text-ink"
          >
            <SkipBack className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            data-testid="anim-next-btn"
            aria-label="Tahap berikutnya"
            onClick={() => selectStep(stepIndex + 1)}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border bg-surface-subtle text-ink-secondary hover:bg-surface-muted hover:text-ink"
          >
            <SkipForward className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            data-testid="anim-reset-btn"
            aria-label="Ulang dari tahap 1"
            onClick={() => selectStep(0)}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border bg-surface-subtle text-ink-secondary hover:bg-surface-muted hover:text-ink"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>

          <span className="font-measure ml-1 rounded border border-border bg-surface-subtle px-2 py-1 text-[11px] font-semibold text-ink">
            Tahap {stepIndex + 1} / 6
          </span>
        </div>
      </div>

      {/* 6 Step Selector Tabs + GPU-Composited Progress Bar */}
      <div className="mt-3">
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-6">
          {ANIM_STEPS.map((st, idx) => {
            const active = idx === stepIndex;
            return (
              <button
                key={st.id}
                type="button"
                data-testid={`anim-step-${st.id}`}
                aria-pressed={active}
                onClick={() => selectStep(idx)}
                className={`rounded border px-2.5 py-1.5 text-left text-xs font-semibold transition-colors ${
                  active
                    ? 'border-accent bg-accent font-bold text-accent-ink'
                    : 'border-border bg-surface-subtle text-ink-secondary hover:border-border-strong hover:bg-surface-muted hover:text-ink'
                }`}
              >
                {st.tabLabel}
              </button>
            );
          })}
        </div>

        <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-surface-muted">
          <div
            className="h-full w-full bg-accent transition-transform duration-300 ease-out"
            style={{
              transform: `scaleX(${(stepIndex + 1) / ANIM_STEPS.length})`,
              transformOrigin: 'left center',
            }}
          />
        </div>
      </div>

      {/* Active Animation Stage Viewport */}
      <div
        key={stepIndex}
        data-testid="anim-stage-viewport"
        className="mt-3 rounded-md border border-border bg-surface-subtle p-4"
      >
        <div className="mt-stage-enter">
          <div className="flex flex-col gap-0.5 border-b border-border pb-2.5 sm:flex-row sm:items-center sm:justify-between">
            <h3 className="text-sm font-bold text-ink">{currentStep.title}</h3>
            <span className="text-xs text-ink-muted">{currentStep.caption}</span>
          </div>

          <div className="mt-3">
            {/* STAGE 1: UrbanSound8K Fold Split */}
            {stepIndex === 0 && (
              <div className="space-y-3">
                <div className="grid grid-cols-10 gap-1.5">
                  {Array.from({ length: 10 }, (_, idx) => {
                    const fold = idx + 1;
                    const isTrain = fold <= 7;
                    const isVal = fold === 8;
                    return (
                      <div
                        key={fold}
                        className={`rounded border px-2 py-3 text-center ${
                          isTrain
                            ? 'border-accent bg-accent font-bold text-accent-ink'
                            : isVal
                              ? 'border-threshold-border bg-threshold-bg text-threshold'
                              : 'border-border-strong bg-surface text-ink'
                        }`}
                      >
                        <div className="font-measure text-xs font-bold">F{fold}</div>
                        <div className="text-[10px]">
                          {isTrain ? 'Train' : isVal ? 'Val' : 'Test'}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="grid gap-2 sm:grid-cols-4">
                  <div className="rounded border border-accent-border bg-accent-soft px-3 py-2">
                    <div className="font-measure text-xs font-bold text-accent">3.892 klip</div>
                    <div className="text-[11px] text-ink-secondary">Fold 1–7 · Train bobot</div>
                  </div>
                  <div className="rounded border border-threshold-border bg-threshold-bg px-3 py-2">
                    <div className="font-measure text-xs font-bold text-threshold">473 klip</div>
                    <div className="text-[11px] text-ink-secondary">Fold 8 · Validasi</div>
                  </div>
                  <div className="rounded border border-border bg-surface px-3 py-2">
                    <div className="font-measure text-xs font-bold text-ink">990 klip</div>
                    <div className="text-[11px] text-ink-secondary">Fold 9–10 · Uji US8K</div>
                  </div>
                  <div className="rounded border border-dashed border-bising-border bg-bising-bg px-3 py-2">
                    <div className="font-measure text-xs font-bold text-bising">60 klip lapangan</div>
                    <div className="text-[11px] text-bising">0 masuk training · 0 fsID leak</div>
                  </div>
                </div>
              </div>
            )}

            {/* STAGE 2: Mono 22050 Hz & Sliding 4.0s Window */}
            {stepIndex === 1 && (
              <div className="space-y-3">
                <div className="relative overflow-hidden rounded border border-border bg-surface p-3">
                  <svg
                    viewBox="0 0 600 96"
                    className="h-24 w-full"
                    role="img"
                    aria-label="Gelombang audio mono 22050 Hz dipindai sliding window 4 detik"
                  >
                    <line x1="0" y1="48" x2="600" y2="48" stroke="#1E2936" strokeWidth="1" />
                    <path
                      d="M0,48 L18,44 L28,24 L36,72 L46,32 L58,64 L70,40 L84,56 L96,22 L108,76 L120,30 L132,62 L148,18 L160,78 L174,26 L186,66 L202,38 L216,58 L230,28 L244,70 L258,34 L274,60 L290,20 L306,80 L320,30 L334,66 L348,26 L362,68 L378,36 L392,58 L408,22 L422,74 L438,28 L452,64 L468,36 L484,54 L500,42 L516,52 L534,46 L552,48 L600,48"
                      fill="none"
                      stroke="#10D9A0"
                      strokeWidth="2"
                    />
                  </svg>

                  {/* Scanning 4.0s window highlight overlay */}
                  <div
                    className="mt-scan-x pointer-events-none absolute inset-y-2 left-3 w-[35%] rounded border-2 border-threshold bg-threshold/10"
                    style={pauseStyle}
                  >
                    <span className="font-measure inline-block rounded-br bg-threshold px-1.5 py-0.5 text-[10px] font-bold text-threshold-ink">
                      Window 4,0 s · 88.200 samples
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-border bg-surface px-3 py-2 text-xs">
                  <span className="font-measure font-semibold text-ink">
                    sr = 22.050 Hz (Mono) · WINDOW = 4,0 s · HOP = 1,0 s
                  </span>
                  <span className="text-ink-muted">
                    Klip pendek di bawah 4,0 s diberi zero-padding di kanan.
                  </span>
                </div>
              </div>
            )}

            {/* STAGE 3: Dual Feature Extraction + SpecAugment */}
            {stepIndex === 2 && (
              <div className="grid items-center gap-3 lg:grid-cols-12">
                <div className="rounded border border-border bg-surface p-3 text-center lg:col-span-3">
                  <div className="font-measure text-xs font-bold text-accent">Sinyal 4,0 s</div>
                  <div className="font-measure text-[11px] text-ink-muted">88.200 sampel float32</div>
                </div>

                <div className="hidden lg:col-span-2 lg:block">
                  <svg viewBox="0 0 120 90" className="h-24 w-full" aria-hidden="true">
                    <path
                      d="M0,45 C45,45 55,20 120,20"
                      fill="none"
                      stroke="#8294A7"
                      strokeWidth="2"
                      className="mt-flow-dash"
                      style={pauseStyle}
                    />
                    <path
                      d="M0,45 C45,45 55,70 120,70"
                      fill="none"
                      stroke="#10D9A0"
                      strokeWidth="2.2"
                      className="mt-flow-dash"
                      style={pauseStyle}
                    />
                  </svg>
                </div>

                <div className="space-y-2.5 lg:col-span-7">
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded border border-border bg-surface px-3 py-2.5">
                    <div>
                      <div className="font-measure text-xs font-bold text-ink">
                        Cabang Klasik · MFCC 244 dimensi
                      </div>
                      <div className="text-[11px] text-ink-muted">
                        40 MFCC + delta + delta-2 + 4 fitur spektral → RF &amp; SVM-RBF
                      </div>
                    </div>
                    <svg viewBox="0 0 84 28" className="h-7 w-24 shrink-0" aria-hidden="true">
                      {[18, 24, 14, 22, 10, 26, 16, 20, 12, 15].map((h, i) => (
                        <rect
                          key={i}
                          x={i * 8 + 2}
                          y={28 - h}
                          width="5"
                          height={h}
                          rx="1"
                          fill="#8294A7"
                        />
                      ))}
                    </svg>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 rounded border border-accent-border bg-surface px-3 py-2.5">
                    <div>
                      <div className="font-measure text-xs font-bold text-accent">
                        Cabang Deep Learning · Mel-Spectrogram (128 × 173)
                      </div>
                      <div className="text-[11px] text-ink-muted">
                        SpecAugment aktif saat latih: 2 mask frekuensi (16) &amp; 2 mask waktu (24)
                      </div>
                    </div>
                    <svg
                      viewBox="0 0 112 42"
                      className="h-11 w-28 shrink-0 rounded border border-border"
                      aria-hidden="true"
                    >
                      <rect x="0" y="0" width="112" height="42" fill="#0B1015" />
                      <rect x="6" y="18" width="100" height="8" rx="1" fill="#F59E0B" opacity="0.7" />
                      <rect x="18" y="8" width="76" height="6" rx="1" fill="#10D9A0" opacity="0.7" />
                      {/* SpecAugment time & frequency masks */}
                      <rect
                        x="36"
                        y="0"
                        width="12"
                        height="42"
                        fill="#060A0E"
                        className="mt-spec-mask"
                        style={pauseStyle}
                      />
                      <rect
                        x="0"
                        y="16"
                        width="112"
                        height="6"
                        fill="#060A0E"
                        className="mt-spec-mask"
                        style={pauseStyle}
                      />
                    </svg>
                  </div>
                </div>
              </div>
            )}

            {/* STAGE 4: Real CNN Learning Curve & Classical Grid Search */}
            {stepIndex === 3 && (
              <div className="grid gap-3 lg:grid-cols-12">
                <div className="space-y-2 lg:col-span-5">
                  <div className="rounded border border-border bg-surface px-3 py-2">
                    <div className="text-xs font-bold text-ink">Random Forest + MFCC</div>
                    <div className="font-measure text-[11px] text-ink-muted">
                      200 trees · max_depth 30 · train 2,15 s
                    </div>
                  </div>
                  <div className="rounded border border-border bg-surface px-3 py-2">
                    <div className="text-xs font-bold text-ink">SVM-RBF + MFCC</div>
                    <div className="font-measure text-[11px] text-ink-muted">
                      StandardScaler · C=3.0 · γ=0.003 · 2,38 s
                    </div>
                  </div>
                  <div className="rounded border border-accent-border bg-accent-soft px-3 py-2">
                    <div className="text-xs font-bold text-accent">
                      2D-CNN · UrbanNoiseCNN (RTX 4050)
                    </div>
                    <div className="font-measure text-[11px] text-ink">
                      32 → 64 → 128 → 256 → 6 kelas · 210,12 s
                    </div>
                  </div>
                </div>

                <div className="rounded border border-border bg-surface p-3 lg:col-span-7">
                  <div className="mb-1 flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-ink">
                      Kurva Val Macro-F1 Fold 8 (50 Epoch)
                    </span>
                    <span className="font-measure font-bold text-accent">
                      Terbaik Epoch 35 · 79,7%
                    </span>
                  </div>
                  <svg
                    viewBox="0 0 340 132"
                    className="h-32 w-full"
                    role="img"
                    aria-label="Kurva pelatihan CNN mencapai Macro-F1 terbaik 79,7 persen pada Epoch 35"
                  >
                    <line x1="36" y1="22" x2="320" y2="22" stroke="#1E2936" strokeWidth="1" />
                    <line x1="36" y1="69" x2="320" y2="69" stroke="#1E2936" strokeWidth="1" />
                    <line x1="36" y1="116" x2="320" y2="116" stroke="#2D3B4C" strokeWidth="1" />

                    <text x="6" y="26" fontSize="9" fill="#8294A7">
                      90%
                    </text>
                    <text x="6" y="73" fontSize="9" fill="#8294A7">
                      58%
                    </text>
                    <text x="6" y="118" fontSize="9" fill="#8294A7">
                      25%
                    </text>
                    <text x="34" y="128" fontSize="9" fill="#8294A7">
                      Ep 1
                    </text>
                    <text x="218" y="128" fontSize="9" fill="#10D9A0" fontWeight="bold">
                      Ep 35
                    </text>
                    <text x="300" y="128" fontSize="9" fill="#8294A7">
                      Ep 50
                    </text>

                    <polyline
                      points={curve.polyline}
                      fill="none"
                      stroke="#10D9A0"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="mt-draw-line"
                      style={pauseStyle}
                    />

                    <line
                      x1={curve.bestX}
                      y1="22"
                      x2={curve.bestX}
                      y2="116"
                      stroke="#F59E0B"
                      strokeDasharray="3 3"
                      strokeWidth="1"
                    />
                    <circle cx={curve.bestX} cy={curve.bestY} r="4" fill="#F59E0B" />
                    <circle cx={curve.endX} cy={curve.endY} r="3" fill="#10D9A0" />
                  </svg>
                </div>
              </div>
            )}

            {/* STAGE 5: In-Domain vs Field Domain Shift Race */}
            {stepIndex === 4 && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => setDomainMode('us8k')}
                      className={`rounded border px-2.5 py-1 text-xs font-semibold transition-colors ${
                        domainMode === 'us8k'
                          ? 'border-accent bg-accent font-bold text-accent-ink'
                          : 'border-border bg-surface text-ink-secondary hover:bg-surface-muted'
                      }`}
                    >
                      Uji US8K (Fold 9–10)
                    </button>
                    <button
                      type="button"
                      onClick={() => setDomainMode('field')}
                      className={`rounded border px-2.5 py-1 text-xs font-semibold transition-colors ${
                        domainMode === 'field'
                          ? 'border-accent bg-accent font-bold text-accent-ink'
                          : 'border-border bg-surface text-ink-secondary hover:bg-surface-muted'
                      }`}
                    >
                      Uji Lapangan (60 Klip)
                    </button>
                  </div>
                  <span className="font-measure text-xs font-semibold text-accent">
                    {domainMode === 'us8k'
                      ? 'Mode: Uji In-Domain US8K'
                      : 'Mode: Domain Shift Lapangan (2D-CNN Menang)'}
                  </span>
                </div>

                <div className="space-y-2 rounded border border-border bg-surface p-3">
                  {MODEL_BENCHMARKS.map((m) => {
                    const score = domainMode === 'us8k' ? m.us8k : m.field;
                    const isWinner =
                      (domainMode === 'us8k' && m.key === 'svm') ||
                      (domainMode === 'field' && m.key === 'cnn');
                    return (
                      <div key={m.key} className="space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className={isWinner ? 'font-bold text-ink' : 'font-medium text-ink-secondary'}>
                            {m.label}
                          </span>
                          <span className="font-measure text-[11px] text-ink-muted">
                            {m.summaryText} ·{' '}
                            <strong className={isWinner ? 'text-accent' : 'text-ink'}>
                              {score.toFixed(2).replace('.', ',')}%
                            </strong>
                          </span>
                        </div>
                        <div className="h-2.5 w-full overflow-hidden rounded-full bg-surface-muted">
                          <div
                            className={`h-full w-full transition-transform duration-500 ease-out ${
                              isWinner ? 'bg-accent' : 'bg-ink-muted/60'
                            }`}
                            style={{
                              transform: `scaleX(${score / 100})`,
                              transformOrigin: 'left center',
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* STAGE 6: Model Artifacts Exported & Preloaded into FastAPI */}
            {stepIndex === 5 && (
              <div className="grid items-center gap-3 lg:grid-cols-11">
                <div className="space-y-1.5 rounded border border-border bg-surface p-3 lg:col-span-4">
                  <div className="font-measure text-xs font-bold text-ink">
                    cnn_melspec.pt (1,63 MB)
                  </div>
                  <div className="font-measure text-[11px] text-ink-muted">
                    + mel_mean / mel_std · label_map.json
                  </div>
                </div>

                <div className="hidden lg:col-span-1 lg:block">
                  <svg viewBox="0 0 60 20" className="h-5 w-full" aria-hidden="true">
                    <line
                      x1="0"
                      y1="10"
                      x2="60"
                      y2="10"
                      stroke="#10D9A0"
                      strokeWidth="2.5"
                      className="mt-flow-dash"
                      style={pauseStyle}
                    />
                  </svg>
                </div>

                <div className="rounded border border-border bg-surface p-3 lg:col-span-3">
                  <div className="font-measure text-xs font-bold text-ink">
                    FastAPI lifespan RAM
                  </div>
                  <div className="text-[11px] text-ink-muted">
                    Dimuat sekali saat kontainer menyala
                  </div>
                </div>

                <div className="hidden lg:col-span-1 lg:block">
                  <svg viewBox="0 0 60 20" className="h-5 w-full" aria-hidden="true">
                    <line
                      x1="0"
                      y1="10"
                      x2="60"
                      y2="10"
                      stroke="#10D9A0"
                      strokeWidth="2.5"
                      className="mt-flow-dash"
                      style={pauseStyle}
                    />
                  </svg>
                </div>

                <div className="rounded border border-accent-border bg-accent-soft p-3 lg:col-span-2">
                  <div className="font-measure text-xs font-bold text-accent">8,37 ms/klip</div>
                  <div className="text-[11px] text-ink">Prediksi 6 kelas + dB(A)</div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
