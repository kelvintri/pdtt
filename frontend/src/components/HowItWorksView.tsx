import { useState } from 'react';
import {
  Activity,
  ArrowRight,
  BookOpen,
  ChevronRight,
  Cpu,
  ExternalLink,
  GraduationCap,
  Layers,
  Server,
  Workflow,
} from 'lucide-react';
import { ModelTrainingAnimation } from './ModelTrainingAnimation';
import { TrainingEvidenceSection } from './TrainingEvidenceSection';

interface HowItWorksViewProps {
  onNavigateAnalyze: () => void;
  onNavigateModels: () => void;
}

interface ArchifyDiagramSpec {
  id: string;
  label: string;
  title: string;
  src: string;
  caption: string;
}

interface PipelineStageSpec {
  id: string;
  stepNumber: string;
  shortLabel: string;
  title: string;
  ioSummary: string;
  processText: string;
  formulaOrParams: string;
  sourceFiles: string;
}

interface LayerBreakdownSpec {
  id: string;
  label: string;
  title: string;
  runtime: string;
  files: string;
  whatHappens: Array<{ heading: string; detail: string }>;
  notResponsibleFor: string;
}

const SUBMENU_CHAPTERS: Array<{ id: string; label: string }> = [
  { id: 'sec-lapisan', label: 'Alur Lapisan' },
  { id: 'sec-animasi', label: 'Animasi Model' },
  { id: 'sec-learning', label: 'Learning UrbanSound8K' },
  { id: 'sec-bukti', label: 'Bukti Training & Laptop' },
  { id: 'sec-diagram', label: 'Diagram Archify' },
  { id: 'sec-pipeline', label: '6 Tahap Audio' },
  { id: 'sec-api-nosql', label: 'API & NoSQL' },
];

const KPI_STRIP: Array<{ title: string; subtitle: string }> = [
  { title: '5.355 klip US8K', subtitle: '100% data latih (0 klip lapangan)' },
  { title: '2D-CNN · 8,37 ms', subtitle: 'Akurasi lapangan 70,00% (1,63 MB)' },
  { title: '70,0 dB(A)', subtitle: 'Filter IEC 61672-1 · KepmenLH 48/1996' },
  { title: '3 Koleksi NoSQL', subtitle: 'MongoDB 7 / fallback mongomock' },
];

const LAYER_BREAKDOWNS: LayerBreakdownSpec[] = [
  {
    id: 'frontend',
    label: 'Frontend',
    title: 'Frontend di Browser (React 19 SPA)',
    runtime: 'React 19 · TypeScript · Tailwind · Recharts',
    files: 'App.tsx · DashboardView.tsx · UploadAnalyzeView.tsx · lib/api.ts',
    whatHappens: [
      {
        heading: 'Cek kesehatan API',
        detail: 'Memanggil GET /api/v1/health untuk status database dan model aktif.',
      },
      {
        heading: 'Dasbor & drill-down',
        detail: 'Memfilter zona, memanggil detail lokasi paralel (Promise.all), lalu merender grafik Recharts 24 jam.',
      },
      {
        heading: 'Preview & unggah',
        detail: 'Memvalidasi ekstensi file, memutar preview URL.createObjectURL(file), dan mengirim FormData ke POST /api/v1/analyze.',
      },
      {
        heading: 'Normalisasi hasil',
        detail: 'Menampilkan label suara, Leq dB(A), badge NORMAL/BISING, pemutar audio, dan citra spektrogram.',
      },
    ],
    notResponsibleFor: 'Tidak menjalankan ffmpeg, filter dB(A), atau inferensi AI di perangkat pengguna.',
  },
  {
    id: 'nginx',
    label: 'Nginx Proxy',
    title: 'Gateway & Reverse Proxy (Nginx :80)',
    runtime: 'Kontainer frontend · nginx:alpine',
    files: 'frontend/nginx.conf · frontend/Dockerfile',
    whatHappens: [
      {
        heading: 'Aset statis & SPA',
        detail: 'Menyajikan bundle React dan /archify/*.html dengan gzip serta cache 30 hari di /assets/.',
      },
      {
        heading: 'Proxy bebas CORS',
        detail: 'Meneruskan jalur /api/, /docs, dan /openapi.json lewat proxy_pass ke backend:8000.',
      },
      {
        heading: 'Batas unggah & timeout',
        detail: 'Membatasi client_max_body_size 50M dengan proxy_read_timeout 120s untuk proses audio.',
      },
    ],
    notResponsibleFor: 'Tidak menjalankan Python, DSP/AI, ataupun query langsung ke MongoDB.',
  },
  {
    id: 'backend',
    label: 'FastAPI Backend',
    title: 'API Server & Pemrosesan Audio (FastAPI :8000)',
    runtime: 'Python 3.11 · Uvicorn · Pydantic · FFmpeg',
    files: 'backend/app/main.py · routes.py · audio_utils.py',
    whatHappens: [
      {
        heading: 'Startup lifespan',
        detail: 'Membangun indeks NoSQL, memuat bobot 3 model ke RAM, dan mengisi 60 klip awal jika kosong.',
      },
      {
        heading: 'Validasi & waktu',
        detail: 'Menolak file 0 byte atau > 50 MB dan mengurai recorded_hour ISO-8601 lewat parse_recorded_at().',
      },
      {
        heading: 'Dekode 22.050 Hz',
        detail: 'Mengubah audio menjadi mono WAV PCM 16-bit dengan fallback subprocess ffmpeg untuk format ponsel.',
      },
      {
        heading: 'Render spektrogram',
        detail: 'Menyimpan PNG Mel-Spectrogram (FigureCanvasAgg + _PLOT_LOCK) lalu mengirim respons JSON.',
      },
    ],
    notResponsibleFor: 'Tidak merender antarmuka browser atau melatih ulang bobot model saat runtime.',
  },
  {
    id: 'ml',
    label: 'DSP & Model AI',
    title: 'DSP Akustik & Klasifikasi Sumber Suara (ml/)',
    runtime: 'PyTorch (CPU) · scikit-learn · librosa · SciPy',
    files: 'ml/config.py · ml/features.py · ml/train_cnn.py · backend/app/inference.py',
    whatHappens: [
      {
        heading: 'A-weighting IEC 61672-1',
        detail: 'Filter IIR SOS menghitung Leq dan puncak dB(A) terhadap ambang 70,0 dB(A) KepmenLH No. 48/1996.',
      },
      {
        heading: 'Sliding window 4,0 s',
        detail: 'Memotong audio > 4,0 s tiap hop 1,0 s (88.200 sampel) atau zero-padding untuk klip pendek.',
      },
      {
        heading: 'Dua cabang fitur',
        detail: 'Mengekstrak Mel-Spectrogram (128 x 173) untuk CNN dan vektor MFCC 244 dimensi untuk SVM/RF.',
      },
      {
        heading: 'Inferensi UrbanNoiseCNN',
        detail: 'Memprediksi 6 kelas per window lalu merata-ratakan probabilitas dalam 8,37 ms/klip.',
      },
    ],
    notResponsibleFor: 'Tidak menangani HTTP atau database; hanya memproses sinyal float32.',
  },
  {
    id: 'infra',
    label: 'NoSQL & Docker',
    title: 'Persistensi NoSQL, Volume & Orkestrasi Coolify',
    runtime: 'MongoDB 7 (mongo:7) · PyMongo · Docker Compose',
    files: 'backend/app/db.py · docker-compose.yml · backend/Dockerfile',
    whatHappens: [
      {
        heading: '3 koleksi terindeks',
        detail: 'Menyimpan dokumen locations, recordings (skor 6 kelas bersarang), dan model_evaluations.',
      },
      {
        heading: 'Pipeline agregasi 24 jam',
        detail: 'Menghitung jam paling bising ($avg) dan sumber dominan ($sum) langsung via $match/$group/$sort.',
      },
      {
        heading: 'Fallback & volume aset',
        detail: 'Memakai mongomock lokal saat tanpa MongoDB, sementara WAV dan PNG tersimpan di volume uploads_data.',
      },
      {
        heading: 'Startup berurutan Coolify',
        detail: 'Healthcheck berantai menyalakan mongodb (mongo:7) -> backend :8000 -> frontend Nginx :80.',
      },
    ],
    notResponsibleFor: 'Tidak menyimpan blob sinyal mentah atau menjalankan inferensi model.',
  },
];

const REQUEST_TRACE_HOPS: Array<{ step: string; label: string }> = [
  { step: '01 Browser', label: 'Validasi file & kirim FormData' },
  { step: '02 Nginx :80', label: 'Proxy /api/ hingga 50M ke backend' },
  { step: '03 FastAPI', label: 'Dekode mono 22.050 Hz (ffmpeg)' },
  { step: '04 DSP & CNN', label: 'Hitung dB(A) & 6 probabilitas' },
  { step: '05 MongoDB + UI', label: 'Simpan hasil & tampilkan PNG' },
];

const US8K_SPLITS: Array<{ label: string; count: string; role: string }> = [
  { label: 'Train · Fold 1–7', count: '3.892 klip', role: 'Latih bobot RF, SVM, 2D-CNN & statistik norm' },
  { label: 'Validasi · Fold 8', count: '473 klip', role: 'Tuning grid klasik & EarlyStopping CNN' },
  { label: 'Uji US8K · Fold 9–10', count: '990 klip', role: 'Evaluasi benchmark standar in-domain' },
  { label: 'Lapangan (Non-Latih)', count: '60 klip 5s', role: '0 klip latih; murni evaluasi & seed awal' },
];

const US8K_CLASS_COUNTS: Array<{
  key: string;
  label: string;
  train: number;
  val: number;
  test: number;
  field: number;
}> = [
  { key: 'car_horn', label: 'Klakson Kendaraan', train: 334, val: 30, test: 65, field: 11 },
  { key: 'siren', label: 'Sirene Darurat', train: 684, val: 80, test: 165, field: 9 },
  { key: 'engine_idling', label: 'Mesin Kendaraan', train: 730, val: 85, test: 182, field: 10 },
  { key: 'street_music', label: 'Musik Jalanan', train: 700, val: 100, test: 200, field: 10 },
  { key: 'jackhammer', label: 'Alat Berat / Konstruksi', train: 744, val: 78, test: 178, field: 8 },
  { key: 'children_playing', label: 'Keramaian / Pengunjung', train: 700, val: 100, test: 200, field: 12 },
];

const US8K_MODELS_SUMMARY: Array<{
  name: string;
  spec: string;
  timeAndSize: string;
}> = [
  {
    name: 'Random Forest + MFCC',
    spec: '244 fitur · class_weight="balanced" · n_estimators=200 · max_depth=30 · max_features=0.25',
    timeAndSize: 'Latih 2,15 s · 14,63 MB · 50,18 ms/klip',
  },
  {
    name: 'SVM-RBF + MFCC',
    spec: '244 fitur · StandardScaler + SVC(rbf, balanced) · C=3.0 · gamma=0.003 (Fold 8)',
    timeAndSize: 'Latih 2,38 s · 4,33 MB · 15,14 ms/klip',
  },
  {
    name: '2D-CNN (UrbanNoiseCNN)',
    spec: 'Mel-Spec 128×173 · 4 blok (32-64-128-256) · SpecAugment · AdamW + CosineAnnealingLR · epoch 35',
    timeAndSize: 'Latih 210,12 s (RTX 4050) · 1,63 MB · 8,37 ms/klip',
  },
];

const US8K_COMPARISON_ROWS: Array<{
  model: string;
  features: string;
  valAcc: string;
  testAcc: string;
  fieldAcc: string;
  latency: string;
  size: string;
  isActive?: boolean;
}> = [
  {
    model: 'Random Forest',
    features: 'MFCC 244-d',
    valAcc: '73,15%',
    testAcc: '85,45%',
    fieldAcc: '60,00%',
    latency: '50,18 ms',
    size: '14,63 MB',
  },
  {
    model: 'SVM-RBF',
    features: 'MFCC 244-d',
    valAcc: '80,34%',
    testAcc: '87,37%',
    fieldAcc: '58,33%',
    latency: '15,14 ms',
    size: '4,33 MB',
  },
  {
    model: '2D-CNN (UrbanNoiseCNN)',
    features: 'Mel-Spec 128×173',
    valAcc: '79,49%',
    testAcc: '81,41%',
    fieldAcc: '70,00%',
    latency: '8,37 ms',
    size: '1,63 MB',
    isActive: true,
  },
];

const ARCHIFY_DIAGRAMS: ArchifyDiagramSpec[] = [
  {
    id: 'arch',
    label: 'Arsitektur Sistem',
    title: 'Diagram Arsitektur Sistem SiBising Kota',
    src: '/archify/01-arsitektur.html?theme=dark',
    caption: 'Topologi layanan Docker Compose dari browser, Nginx, FastAPI, modul ML, hingga MongoDB.',
  },
  {
    id: 'seq',
    label: 'Alur Analisis Audio',
    title: 'Diagram Urutan Analisis POST /api/v1/analyze',
    src: '/archify/02-alur-analisis-sequence.html?theme=dark',
    caption: 'Urutan eksekusi unggah audio sampai dB(A), label AI, dan spektrogram PNG tersimpan.',
  },
  {
    id: 'df',
    label: 'Pipeline Audio dan AI',
    title: 'Diagram Aliran Data Pelatihan dan Inferensi Audio',
    src: '/archify/03-pipeline-ml-dataflow.html?theme=dark',
    caption: 'Aliran UrbanSound8K 100% latih serta 60 klip uji menuju cabang MFCC dan Mel-Spectrogram.',
  },
  {
    id: 'erd',
    label: 'Skema NoSQL MongoDB',
    title: 'Diagram Entitas 3 Koleksi NoSQL MongoDB',
    src: '/archify/04-skema-nosql-erd.html?theme=dark',
    caption: 'Relasi dokumen locations, recordings, dan model_evaluations beserta indeks query 24 jam.',
  },
  {
    id: 'exp',
    label: 'Ringkasan Satu Halaman',
    title: 'Halaman Penjelasan Menyeluruh SiBising Kota',
    src: '/archify/sibising-explainer.html',
    caption: 'Ringkasan satu halaman berisi grafik akurasi, pembagian lapisan, dan cuplikan kode inti.',
  },
];

const PIPELINE_STAGES: PipelineStageSpec[] = [
  {
    id: 'ingest',
    stepNumber: '01',
    shortLabel: 'Unggah & Dekode',
    title: 'Standardisasi Audio',
    ioSummary: '.wav/.mp3/.ogg/.m4a/.webm (≤ 50 MB) → Array float32 mono 22.050 Hz & WAV standar',
    processText: 'Validasi ukuran, waktu ISO-8601, dan konversi ke mono 22.050 Hz (fallback ffmpeg).',
    formulaOrParams: 'sr = 22.050 Hz · mono · maks 50 MB · PCM_16',
    sourceFiles: 'routes.py · audio_utils.py · ml/features.py',
  },
  {
    id: 'windowing',
    stepNumber: '02',
    shortLabel: 'Sliding Window',
    title: 'Sliding Window 4,0 Detik',
    ioSummary: 'Audio durasi bebas → Batch N window seragam (N, 88.200 sampel)',
    processText: 'Audio > 4,0 s dipotong tiap hop 1,0 s (+ tail window ≥ 0,25 s); klip pendek diberi zero-padding.',
    formulaOrParams: 'WINDOW_SEC = 4,0 s (88.200) · SLIDING_HOP = 1,0 s · min_tail = 0,25 s',
    sourceFiles: 'ml/config.py · ml/features.py',
  },
  {
    id: 'dba',
    stepNumber: '03',
    shortLabel: 'Estimasi dB(A)',
    title: 'A-weighting IEC 61672-1',
    ioSummary: 'Gelombang mono + ambang zona → Leq dB(A), puncak dB(A), dan status normal/bising',
    processText: 'Filter IIR SOS A-weighting IEC 61672-1 (0,0 dB di 1 kHz) menghitung Leq terhadap 70,0 dB(A) KepmenLH.',
    formulaOrParams: 'Leq = 10·log10(mean(10^(dB_frame/10))) · offset = 94,0 dB · batas = 70,0 dB(A)',
    sourceFiles: 'ml/features.py (design_a_weighting_sos, estimate_noise_level)',
  },
  {
    id: 'features',
    stepNumber: '04',
    shortLabel: 'Ekstraksi Fitur',
    title: 'MFCC 244-d & Mel-Spectrogram',
    ioSummary: 'Batch window (N, 88.200) → Matriks MFCC (N, 244) & Mel-Spec (N, 128, 173)',
    processText: 'Menghitung 40 MFCC+delta+delta-2 (+4 spektral) serta log-power Mel-Spectrogram 128 Mel band + PNG.',
    formulaOrParams: 'n_fft = 2048 · hop = 512 · 244 fitur MFCC · Mel (128 × 173)',
    sourceFiles: 'ml/features.py · audio_utils.py',
  },
  {
    id: 'inference',
    stepNumber: '05',
    shortLabel: 'Klasifikasi AI',
    title: 'Inferensi Model & Mean-Pooling',
    ioSummary: 'Tensor fitur N window → Label kelas dominan + 6 probabilitas softmax',
    processText: 'Merata-ratakan probabilitas lintas window memakai UrbanNoiseCNN (8,37 ms/klip, akurasi lapangan 70,00%).',
    formulaOrParams: 'UrbanNoiseCNN (32-64-128-256) · 1,63 MB · 8,37 ms/klip',
    sourceFiles: 'backend/app/inference.py · ml/train_cnn.py',
  },
  {
    id: 'nosql',
    stepNumber: '06',
    shortLabel: 'NoSQL & Dasbor',
    title: 'Simpan NoSQL & Agregasi 24 Jam',
    ioSummary: 'Skor kelas + dB(A) + metadata → Dokumen recordings & grafik 24 jam',
    processText: 'Menyimpan ke MongoDB lalu menghitung jam paling bising dan sumber dominan via pipeline agregasi.',
    formulaOrParams: '$group _id: "$recorded_hour" ($avg db_spl_avg) · _id: "$predicted_class" ($sum 1)',
    sourceFiles: 'backend/app/db.py · routes.py',
  },
];

const API_ENDPOINTS: Array<{ method: string; path: string; purpose: string }> = [
  { method: 'POST', path: '/api/v1/analyze', purpose: 'Unggah audio, hitung dB(A) + AI, simpan NoSQL' },
  { method: 'GET', path: '/api/v1/dashboard/summary', purpose: 'KPI kota, puncak jam, & sumber dominan' },
  { method: 'GET', path: '/api/v1/dashboard/location/{id}', purpose: 'Detail lokasi & insiden bising terbaru' },
  { method: 'GET', path: '/api/v1/recordings', purpose: 'Daftar rekaman dengan filter lokasi/status/kelas' },
  { method: 'GET', path: '/api/v1/recordings/{id}/spectrogram', purpose: 'Unduh citra PNG Mel-Spectrogram' },
  { method: 'GET', path: '/api/v1/models/metrics', purpose: 'Metrik benchmark RF, SVM, dan 2D-CNN' },
  { method: 'GET / POST', path: '/api/v1/locations', purpose: 'Baca atau tambah titik pantau & baku mutu' },
  { method: 'GET', path: '/api/v1/health', purpose: 'Status MongoDB/mongomock & kesiapan model' },
];

const NOSQL_COLLECTIONS: Array<{ name: string; countNote: string; role: string; fields: string }> = [
  {
    name: 'locations',
    countNote: '6 lokasi awal',
    role: 'Referensi zona dan ambang baku mutu 70,0 dB(A).',
    fields: 'location_id · zone_type · noise_threshold_db',
  },
  {
    name: 'recordings',
    countNote: '60 awal + unggahan',
    role: 'Menyimpan dB(A), status, kelas, & probabilitas 6 kelas untuk agregasi 24 jam.',
    fields: 'recording_id · location_id · recorded_hour · predicted_class · db_spl_avg',
  },
  {
    name: 'model_evaluations',
    countNote: '4 dokumen',
    role: 'Ringkasan benchmark dari model_comparison.json.',
    fields: 'model_name · val_metrics · test_metrics · field_metrics',
  },
];

export function HowItWorksView({ onNavigateAnalyze, onNavigateModels }: HowItWorksViewProps) {
  const [activeSectionId, setActiveSectionId] = useState<string>(SUBMENU_CHAPTERS[0].id);
  const [selectedLayerId, setSelectedLayerId] = useState<string>(LAYER_BREAKDOWNS[0].id);
  const [selectedDiagramId, setSelectedDiagramId] = useState<string>(ARCHIFY_DIAGRAMS[0].id);
  const [selectedStageId, setSelectedStageId] = useState<string>(PIPELINE_STAGES[0].id);

  const handleJumpSection = (sectionId: string) => {
    setActiveSectionId(sectionId);
    document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const activeLayer =
    LAYER_BREAKDOWNS.find((item) => item.id === selectedLayerId) ?? LAYER_BREAKDOWNS[0];
  const activeDiagram =
    ARCHIFY_DIAGRAMS.find((item) => item.id === selectedDiagramId) ?? ARCHIFY_DIAGRAMS[0];
  const activeStage =
    PIPELINE_STAGES.find((item) => item.id === selectedStageId) ?? PIPELINE_STAGES[0];

  return (
    <div className="space-y-5">
      {/* Sub-Menu Navigasi Bab */}
      <nav
        data-testid="how-it-works-submenu"
        aria-label="Navigasi bab How It Works"
        className="sticky top-16 z-10 flex flex-wrap items-center gap-1.5 rounded border border-border bg-surface/95 px-3 py-2 backdrop-blur-sm"
      >
        <span className="inline-flex items-center gap-1.5 pr-1 text-xs font-semibold text-ink-muted">
          <BookOpen className="h-3.5 w-3.5 text-accent" />
          Bagian
        </span>
        {SUBMENU_CHAPTERS.map((chap) => {
          const active = chap.id === activeSectionId;
          return (
            <button
              key={chap.id}
              type="button"
              onClick={() => handleJumpSection(chap.id)}
              className={`rounded border px-2.5 py-1 text-xs font-semibold transition-colors ${
                active
                  ? 'border-accent bg-accent font-bold text-accent-ink'
                  : 'border-border bg-surface-subtle text-ink-secondary hover:border-border-strong hover:bg-surface-muted hover:text-ink'
              }`}
            >
              {chap.label}
            </button>
          );
        })}
      </nav>

      {/* Strip Fakta Inti (4 KPI Ringkas) */}
      <div className="grid divide-y divide-border rounded border border-border bg-surface sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
        {KPI_STRIP.map((item) => (
          <div key={item.title} className="px-4 py-3">
            <div className="font-measure text-sm font-bold text-ink">{item.title}</div>
            <div className="mt-0.5 text-xs text-ink-muted">{item.subtitle}</div>
          </div>
        ))}
      </div>

      {/* 1. Alur Lapisan Frontend hingga Backend */}
      <section
        id="sec-lapisan"
        className="scroll-mt-32 rounded border border-border bg-surface p-5"
      >
        <div className="flex flex-col gap-2 border-b border-border pb-3 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-2">
            <Server className="h-4 w-4 text-accent" />
            <h2 className="text-base font-bold text-ink">Alur Lapisan Sistem (Frontend ke Backend)</h2>
          </div>
          <span className="font-measure text-xs text-ink-muted">
            Satu domain via Nginx :80 → FastAPI :8000 → MongoDB
          </span>
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {LAYER_BREAKDOWNS.map((layer) => {
            const active = layer.id === activeLayer.id;
            return (
              <button
                key={layer.id}
                type="button"
                data-testid={`layer-tab-${layer.id}`}
                aria-pressed={active}
                onClick={() => setSelectedLayerId(layer.id)}
                className={`rounded border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'border-accent bg-accent font-bold text-accent-ink'
                    : 'border-border bg-surface-subtle text-ink-secondary hover:border-border-strong hover:bg-surface-muted hover:text-ink'
                }`}
              >
                {layer.label}
              </button>
            );
          })}
        </div>

        <div
          data-testid="layer-breakdown-panel"
          className="mt-3 rounded-md border border-border bg-surface-subtle px-4 py-3"
        >
          <div className="flex flex-col gap-1 border-b border-border pb-2.5 sm:flex-row sm:items-center sm:justify-between">
            <h3 className="text-sm font-bold text-ink">{activeLayer.title}</h3>
            <span className="font-measure text-[11px] text-ink-muted">{activeLayer.runtime}</span>
          </div>

          <ul className="divide-y divide-border">
            {activeLayer.whatHappens.map((item) => (
              <li key={item.heading} className="py-2 text-xs leading-snug text-ink-secondary">
                <span className="font-semibold text-ink">{item.heading} — </span>
                {item.detail}
              </li>
            ))}
          </ul>

          <div className="flex flex-col gap-1 border-t border-border pt-2.5 text-xs text-ink-muted sm:flex-row sm:items-center sm:justify-between">
            <span>
              <strong className="text-ink">Batasan:</strong> {activeLayer.notResponsibleFor}
            </span>
            <span className="font-measure shrink-0 text-[11px] text-accent">
              {activeLayer.files}
            </span>
          </div>
        </div>

        <div className="mt-3 grid divide-y divide-border rounded-md border border-border bg-surface-subtle lg:grid-cols-5 lg:divide-x lg:divide-y-0">
          {REQUEST_TRACE_HOPS.map((hop, idx) => (
            <div key={hop.step} className="flex items-center justify-between gap-2 px-3 py-2">
              <div className="min-w-0">
                <div className="font-measure text-[11px] font-bold text-accent">{hop.step}</div>
                <div className="text-xs text-ink-secondary">{hop.label}</div>
              </div>
              {idx < REQUEST_TRACE_HOPS.length - 1 && (
                <ChevronRight className="hidden h-3.5 w-3.5 shrink-0 text-ink-muted lg:block" />
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Animasi Pembuatan Model AI */}
      <section id="sec-animasi" className="scroll-mt-32">
        <ModelTrainingAnimation />
      </section>

      {/* 2. Pelatihan Model 100% UrbanSound8K */}
      <section
        id="sec-learning"
        data-testid="us8k-learning-section"
        className="scroll-mt-32 rounded border border-border bg-surface p-5"
      >
        <div className="flex flex-col gap-2 border-b border-border pb-3 md:flex-row md:items-center md:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <GraduationCap className="h-4 w-4 text-accent" />
              <h2 className="text-base font-bold text-ink">
                Pelatihan Model (100% Dataset UrbanSound8K)
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-ink-muted">
              Seluruh bobot RF, SVM-RBF, dan 2D-CNN dilatih murni pada UrbanSound8K tanpa satu pun klip lapangan.
            </p>
          </div>
          <span className="font-measure inline-flex w-fit rounded border border-accent-border bg-accent-soft px-2.5 py-1 text-[11px] font-semibold text-accent">
            0 Klip Lapangan di Training
          </span>
        </div>

        <div className="mt-3 grid divide-y divide-border rounded-md border border-border bg-surface-subtle sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
          {US8K_SPLITS.map((split) => (
            <div key={split.label} className="px-3.5 py-2.5">
              <div className="font-measure text-[11px] font-semibold text-accent">{split.label}</div>
              <div className="mt-0.5 text-sm font-bold text-ink">{split.count}</div>
              <div className="mt-0.5 text-xs text-ink-muted">{split.role}</div>
            </div>
          ))}
        </div>

        <details className="mt-3 rounded-md border border-border bg-surface-subtle px-3.5 py-2">
          <summary className="cursor-pointer text-xs font-semibold text-ink select-none">
            Lihat distribusi 6 kelas UrbanSound8K (Train / Val / Test vs Lapangan)
          </summary>
          <div className="mt-2.5 overflow-x-auto border-t border-border pt-2">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-border text-[11px] text-ink-muted">
                  <th className="py-1.5 pr-3 font-semibold">Kelas</th>
                  <th className="py-1.5 pr-3 font-semibold">Train (F1–7)</th>
                  <th className="py-1.5 pr-3 font-semibold">Val (F8)</th>
                  <th className="py-1.5 pr-3 font-semibold">Test (F9–10)</th>
                  <th className="py-1.5 font-semibold">Lapangan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {US8K_CLASS_COUNTS.map((cls) => (
                  <tr key={cls.key}>
                    <td className="py-1.5 pr-3 font-medium text-ink">
                      {cls.label}{' '}
                      <span className="font-measure text-[11px] text-ink-muted">({cls.key})</span>
                    </td>
                    <td className="font-measure py-1.5 pr-3">{cls.train}</td>
                    <td className="font-measure py-1.5 pr-3">{cls.val}</td>
                    <td className="font-measure py-1.5 pr-3">{cls.test}</td>
                    <td className="font-measure py-1.5 text-ink-muted">{cls.field}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>

        <div className="mt-3 grid divide-y divide-border rounded-md border border-border bg-surface-subtle lg:grid-cols-3 lg:divide-x lg:divide-y-0">
          {US8K_MODELS_SUMMARY.map((m) => (
            <div key={m.name} className="p-3.5">
              <div className="text-xs font-bold text-ink">{m.name}</div>
              <div className="mt-1 text-xs leading-snug text-ink-secondary">{m.spec}</div>
              <div className="font-measure mt-1.5 text-[11px] font-semibold text-accent">
                {m.timeAndSize}
              </div>
            </div>
          ))}
        </div>

        <div className="mt-3 overflow-x-auto rounded-md border border-border">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="bg-surface-muted text-[11px] text-ink-muted">
              <tr className="border-b border-border">
                <th className="px-3 py-2 font-semibold">Model</th>
                <th className="px-3 py-2 font-semibold">Fitur</th>
                <th className="px-3 py-2 font-semibold">Val Fold 8</th>
                <th className="px-3 py-2 font-semibold">Uji US8K</th>
                <th className="px-3 py-2 font-semibold">Uji Lapangan</th>
                <th className="px-3 py-2 font-semibold">Latensi</th>
                <th className="px-3 py-2 font-semibold">Ukuran</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border bg-surface">
              {US8K_COMPARISON_ROWS.map((row) => (
                <tr key={row.model} className={row.isActive ? 'bg-accent-soft/40 font-semibold' : ''}>
                  <td className="whitespace-nowrap px-3 py-2 text-ink">
                    {row.model}
                    {row.isActive && (
                      <span className="font-measure ml-2 rounded bg-accent px-1.5 py-0.5 text-[10px] font-bold text-accent-ink">
                        AKTIF
                      </span>
                    )}
                  </td>
                  <td className="font-measure whitespace-nowrap px-3 py-2 text-ink-secondary">
                    {row.features}
                  </td>
                  <td className="font-measure whitespace-nowrap px-3 py-2 text-ink-secondary">
                    {row.valAcc}
                  </td>
                  <td className="font-measure whitespace-nowrap px-3 py-2 text-ink-secondary">
                    {row.testAcc}
                  </td>
                  <td className="font-measure whitespace-nowrap px-3 py-2 text-ink">
                    {row.fieldAcc}
                  </td>
                  <td className="font-measure whitespace-nowrap px-3 py-2 text-ink-secondary">
                    {row.latency}
                  </td>
                  <td className="font-measure whitespace-nowrap px-3 py-2 text-ink-secondary">
                    {row.size}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <p className="mt-2.5 text-xs text-ink-secondary">
          SVM-RBF unggul pada uji standar US8K (87,37%), tetapi <strong className="text-ink">2D-CNN</strong> paling unggul saat menghadapi rekaman lapangan nyata (70,00% vs 58,33%), tercepat (8,37 ms), dan terkecil (1,63 MB).
        </p>
      </section>

      {/* 2B. Bukti Training UrbanSound8K & Spesifikasi Laptop */}
      <div id="sec-bukti" className="scroll-mt-32">
        <TrainingEvidenceSection />
      </div>

      {/* 3. Eksplorator Diagram Interaktif Archify */}
      <section
        id="sec-diagram"
        className="scroll-mt-32 rounded border border-border bg-surface p-5"
      >
        <div className="flex flex-col gap-2 border-b border-border pb-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-accent" />
            <h2 className="text-base font-bold text-ink">Diagram Interaktif (Archify)</h2>
          </div>

          <a
            href={activeDiagram.src}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex w-fit items-center gap-1.5 rounded border border-border bg-surface-subtle px-3 py-1.5 text-xs font-semibold text-ink transition-colors hover:border-accent-border hover:bg-accent-soft hover:text-accent"
          >
            Buka di Tab Baru
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5" role="tablist" aria-label="Pilihan diagram Archify">
          {ARCHIFY_DIAGRAMS.map((diag) => {
            const active = diag.id === activeDiagram.id;
            return (
              <button
                key={diag.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSelectedDiagramId(diag.id)}
                className={`rounded border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'border-accent bg-accent font-bold text-accent-ink'
                    : 'border-border bg-surface-subtle text-ink-secondary hover:border-border-strong hover:bg-surface-muted hover:text-ink'
                }`}
              >
                {diag.label}
              </button>
            );
          })}
        </div>

        <p className="mt-2.5 text-xs text-ink-muted">{activeDiagram.caption}</p>

        <div className="mt-2.5 overflow-hidden rounded border border-border bg-[#0B1015]">
          <iframe
            key={activeDiagram.src}
            data-testid="archify-diagram-frame"
            src={activeDiagram.src}
            title={activeDiagram.title}
            onLoad={(e) => {
              try {
                e.currentTarget.contentDocument?.documentElement.setAttribute('data-theme', 'dark');
              } catch {
                // Ignore if unavailable
              }
            }}
            className="h-[640px] w-full border-0"
          />
        </div>
      </section>

      {/* 4. Pipeline Audio 6 Tahap */}
      <section
        id="sec-pipeline"
        className="scroll-mt-32 rounded border border-border bg-surface p-5"
      >
        <div className="flex items-center gap-2 border-b border-border pb-3">
          <Workflow className="h-4 w-4 text-accent" />
          <h2 className="text-base font-bold text-ink">Pipeline Pemrosesan Audio (6 Tahap)</h2>
        </div>

        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-6">
          {PIPELINE_STAGES.map((stage) => {
            const active = stage.id === activeStage.id;
            return (
              <button
                key={stage.id}
                type="button"
                onClick={() => setSelectedStageId(stage.id)}
                className={`rounded-md border px-3 py-2 text-left transition-colors ${
                  active
                    ? 'border-accent bg-accent-soft text-accent'
                    : 'border-border bg-surface-subtle text-ink-secondary hover:border-border-strong hover:bg-surface-muted hover:text-ink'
                }`}
              >
                <div className="font-measure text-[11px] font-bold">TAHAP {stage.stepNumber}</div>
                <div className="text-xs font-bold leading-snug">{stage.shortLabel}</div>
              </button>
            );
          })}
        </div>

        <div
          data-testid="pipeline-stage-detail"
          className="mt-3 rounded-md border border-border bg-surface-subtle px-4 py-3"
        >
          <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
            <h3 className="text-sm font-bold text-ink">
              Tahap {activeStage.stepNumber} · {activeStage.title}
            </h3>
            <span className="font-measure text-[11px] text-accent">{activeStage.sourceFiles}</span>
          </div>

          <p className="mt-2 text-xs text-ink-secondary">
            <strong className="text-ink">Alur I/O:</strong> {activeStage.ioSummary}
          </p>
          <p className="mt-1 text-xs text-ink-secondary">{activeStage.processText}</p>
          <div className="font-measure mt-2 rounded border border-border bg-surface px-2.5 py-1.5 text-[11px] text-ink">
            {activeStage.formulaOrParams}
          </div>
        </div>
      </section>

      {/* 5. API v1 dan 3 Koleksi NoSQL */}
      <section id="sec-api-nosql" className="scroll-mt-32 grid gap-5 lg:grid-cols-12">
        <div className="rounded border border-border bg-surface p-5 lg:col-span-7">
          <h2 className="border-b border-border pb-2.5 text-base font-bold text-ink">
            Endpoint REST API v1 (FastAPI)
          </h2>

          <div className="mt-2 overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <tbody className="divide-y divide-border">
                {API_ENDPOINTS.map((ep) => (
                  <tr key={ep.path} className="align-top">
                    <td className="font-measure whitespace-nowrap py-2 pr-3 font-semibold text-accent">
                      {ep.method}
                    </td>
                    <td className="font-measure whitespace-nowrap py-2 pr-3 text-ink">
                      {ep.path}
                    </td>
                    <td className="py-2 text-ink-secondary">{ep.purpose}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded border border-border bg-surface p-5 lg:col-span-5">
          <h2 className="border-b border-border pb-2.5 text-base font-bold text-ink">
            3 Koleksi NoSQL MongoDB
          </h2>

          <div className="divide-y divide-border">
            {NOSQL_COLLECTIONS.map((col) => (
              <div key={col.name} className="py-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-measure text-xs font-bold text-accent">{col.name}</span>
                  <span className="text-[11px] text-ink-muted">{col.countNote}</span>
                </div>
                <p className="mt-0.5 text-xs text-ink-secondary">{col.role}</p>
                <div className="font-measure mt-1 text-[11px] text-ink-muted">{col.fields}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 6. CTA Uji Coba Langsung */}
      <section className="flex flex-col justify-between gap-3 rounded border border-accent-border bg-accent-soft/50 px-5 py-4 sm:flex-row sm:items-center">
        <p className="text-xs font-semibold text-ink">
          Ingin menguji klasifikasi audio dan nilai dB(A) secara langsung?
        </p>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onNavigateAnalyze}
            className="inline-flex items-center gap-1.5 rounded bg-accent px-3.5 py-2 text-xs font-bold text-accent-ink transition-colors hover:bg-accent-hover"
          >
            <Activity className="h-3.5 w-3.5" />
            Uji Unggah Audio
            <ArrowRight className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={onNavigateModels}
            className="inline-flex items-center gap-1.5 rounded border border-border bg-surface px-3.5 py-2 text-xs font-semibold text-ink transition-colors hover:border-border-strong hover:bg-surface-muted"
          >
            <Cpu className="h-3.5 w-3.5 text-accent" />
            Perbandingan Model
          </button>
        </div>
      </section>
    </div>
  );
}
