import { useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Cpu,
  Database,
  ExternalLink,
  FileAudio,
  Globe,
  GraduationCap,
  Layers,
  Monitor,
  Server,
  ShieldCheck,
  Workflow,
} from 'lucide-react';

interface HowItWorksViewProps {
  onNavigateAnalyze: () => void;
  onNavigateModels: () => void;
}

interface ArchifyDiagramSpec {
  id: string;
  label: string;
  title: string;
  src: string;
  summary: string;
  focusPoints: string[];
}

interface PipelineStageSpec {
  id: string;
  stepNumber: string;
  shortLabel: string;
  title: string;
  inputText: string;
  processText: string;
  formulaOrParams: string;
  outputText: string;
  sourceFiles: string;
  rationale: string;
}

interface LayerBreakdownSpec {
  id: string;
  badge: string;
  label: string;
  title: string;
  runtime: string;
  stack: string;
  files: string;
  summary: string;
  whatHappens: Array<{ heading: string; detail: string }>;
  notResponsibleFor: string;
  handshake: string;
}

const LAYER_BREAKDOWNS: LayerBreakdownSpec[] = [
  {
    id: 'frontend',
    badge: 'Lapisan 1 · Browser',
    label: 'Frontend (React 19)',
    title: 'Yang Terjadi di Antarmuka Web (Browser Pengguna)',
    runtime: 'Browser Pengguna (Chrome / Edge / Safari / Ponsel)',
    stack: 'React 19 · TypeScript · Tailwind CSS · Recharts · Vite SPA',
    files:
      'App.tsx · DashboardView.tsx · UploadAnalyzeView.tsx · RecordingsHistoryView.tsx · ModelComparisonView.tsx · lib/api.ts',
    summary:
      'Seluruh antarmuka berjalan sebagai Single-Page Application (SPA) di browser petugas atau dosen. Frontend bertugas mengelola interaksi pengguna, memvalidasi berkas sebelum dikirim, merender grafik Recharts, serta menormalisasi respons JSON dari API.',
    whatHappens: [
      {
        heading: '1. Bootstrap SPA & Status Sistem (App.tsx)',
        detail:
          'Merender navigasi 5 tab tanpa memuat ulang halaman dan memanggil GET /api/v1/health untuk menampilkan status koneksi mongodb atau mongomock serta model aktif di bagian header.',
      },
      {
        heading: '2. Dasbor Zona & Drill-down Lokasi (DashboardView.tsx, Noise24hChart.tsx)',
        detail:
          'Memanggil GET /api/v1/dashboard/summary sesuai filter zona (pasar, terminal, kawasan_wisata). Saat satu lokasi diklik, frontend memanggil dua endpoint paralel memakai Promise.all (GET /api/v1/dashboard/location/{id} dan GET /api/v1/recordings?location_id=...&limit=12) lalu menggambar grafik Recharts 24 jam bersama garis baku mutu 70,0 dB(A).',
      },
      {
        heading: '3. Validasi Klien, Pratinjau Audio & Unggah FormData (UploadAnalyzeView.tsx, lib/api.ts)',
        detail:
          'Memvalidasi ekstensi berkas (.wav, .mp3, .ogg, .m4a, .webm), membuat pratinjau pemutar audio lokal lewat URL.createObjectURL(file), memanggil POST /api/v1/locations bila menambah lokasi kustom, lalu membungkus file, location_id, zone_type, recorded_at, dan model_type ke objek FormData dan mengirimkannya lewat fetch ke POST /api/v1/analyze.',
      },
      {
        heading: '4. Normalisasi JSON & Render Hasil (normalizeRecording, SpectrogramModal.tsx)',
        detail:
          'Menormalisasi respons backend agar menampilkan label sumber suara berbahasa Indonesia, angka Leq dB(A), badge status NORMAL atau BISING, probabilitas 6 kelas, pemutar audio (/api/v1/recordings/{id}/audio), serta citra Mel-Spectrogram (/api/v1/recordings/{id}/spectrogram).',
      },
    ],
    notResponsibleFor:
      'Browser tidak menjalankan FFmpeg, filter pembobotan-A IEC 61672-1, ataupun inferensi model PyTorch dan scikit-learn agar perangkat lapangan atau ponsel tetap ringan.',
    handshake:
      'Kirim FormData & filter ke /api/v1/* → Terima JSON terstruktur, audio WAV, dan citra PNG spektrogram.',
  },
  {
    id: 'nginx',
    badge: 'Lapisan 2 · Gateway',
    label: 'Nginx Reverse Proxy',
    title: 'Yang Terjadi di Gerbang Lalu Lintas Web (Nginx Port 80)',
    runtime: 'Kontainer frontend (nginx:alpine, Port 80)',
    stack: 'Nginx · Gzip · Static Asset Caching · Reverse Proxy HTTP/1.1',
    files: 'frontend/nginx.conf · frontend/Dockerfile',
    summary:
      'Nginx berdiri di depan sistem sebagai satu-satunya pintu publik pada deployment Coolify. Lapisan ini menyatukan berkas statis React SPA dan proxy menuju FastAPI dalam satu origin domain.',
    whatHappens: [
      {
        heading: '1. Penyajian Bundel Statis SPA & Diagram Archify',
        detail:
          'Melayani bundel produksi React serta berkas /archify/*.html dari /usr/share/nginx/html dengan fallback try_files $uri $uri/ /index.html, kompresi gzip aktif, serta cache 30 hari untuk folder /assets/.',
      },
      {
        heading: '2. Reverse Proxy Internal Tanpa Masalah CORS',
        detail:
          'Meneruskan jalur /api/, /docs, dan /openapi.json menggunakan proxy_pass http://backend:8000 di jaringan internal Docker sehingga browser dan API berada pada domain yang sama saat di-host di Coolify.',
      },
      {
        heading: '3. Penjaga Ukuran Unggahan & Timeout Pemrosesan Audio',
        detail:
          'Menetapkan client_max_body_size 50M agar rekaman audio panjang lolos masuk, serta proxy_connect_timeout 30s, proxy_send_timeout 120s, dan proxy_read_timeout 120s guna memberi waktu transkode FFmpeg dan inferensi.',
      },
    ],
    notResponsibleFor:
      'Nginx tidak mengeksekusi kode Python, tidak menghitung dB(A) atau probabilitas AI, dan tidak berkomunikasi langsung dengan MongoDB.',
    handshake:
      'Terima HTTP/HTTPS publik → Layani aset statis SPA atau teruskan /api/ ke backend:8000.',
  },
  {
    id: 'backend',
    badge: 'Lapisan 3 · API Server',
    label: 'Backend (FastAPI)',
    title: 'Yang Terjadi di Layanan API & Orkestrator Audio (FastAPI :8000)',
    runtime: 'Kontainer backend (Python 3.11 + Uvicorn, Port 8000 internal)',
    stack: 'FastAPI · Uvicorn · Pydantic · FFmpeg CLI · Matplotlib Agg',
    files: 'backend/app/main.py · backend/app/routes.py · backend/app/audio_utils.py · backend/app/schemas.py',
    summary:
      'FastAPI menjadi pusat kendali server yang memvalidasi masukan, mengoordinasikan konversi audio via FFmpeg, memanggil modul akustik serta AI di memori, lalu menyimpan hasil ke NoSQL dan disk.',
    whatHappens: [
      {
        heading: '1. Inisialisasi Startup via lifespan (main.py)',
        detail:
          'Membuat folder uploads, memastikan indeks NoSQL, menanam 6 lokasi default, menyinkronkan metrik evaluasi model, memuat bobot 2D-CNN, SVM-RBF, dan Random Forest sekali ke RAM, serta menjalankan thread latar _run_background_auto_seed jika AUTO_SEED_FIELD_DATA=true dan koleksi recordings kosong.',
      },
      {
        heading: '2. Validasi Berkas & Waktu ISO-8601 (audio_utils.py)',
        detail:
          'Memeriksa ekstensi yang diizinkan, menolak berkas 0 byte atau melebihi batas 50 MB, memvalidasi format waktu ISO-8601 lewat parse_recorded_at() untuk mengambil recorded_hour (0 sampai 23), serta menolak klip berdurasi di bawah 0,05 detik.',
      },
      {
        heading: '3. Dekode Sinyal & Fallback Transkode FFmpeg',
        detail:
          'save_uploaded_audio() memuat sinyal menjadi mono 22.050 Hz. Jika format terkompresi ponsel gagal dibuka langsung, backend otomatis menjalankan fallback subprocess ffmpeg (-ac 1 -ar 22050 -acodec pcm_s16le), menulis WAV kanonik PCM 16-bit, lalu menghapus file sementara di blok finally.',
      },
      {
        heading: '4. Render Spektrogram PNG & Respons Terstruktur',
        detail:
          'Merender citra Mel-Spectrogram PNG melalui Matplotlib FigureCanvasAgg (130 DPI, peta warna magma) yang dilindungi threading.Lock() (_PLOT_LOCK), menyimpan dokumen ke NoSQL, lalu mengembalikan JSON Pydantic bersama URL FileResponse untuk audio dan PNG.',
      },
    ],
    notResponsibleFor:
      'Backend tidak merender antarmuka React dan tidak melatih ulang bobot model saat permintaan analisis pengguna berlangsung.',
    handshake:
      'Terima request dari Nginx → Jalankan validasi, ffmpeg, modul ml/, dan db.py → Kembalikan JSON & FileResponse.',
  },
  {
    id: 'ml',
    badge: 'Lapisan 4 · DSP & AI',
    label: 'DSP Akustik & Model AI',
    title: 'Yang Terjadi di Modul Pemrosesan Sinyal & Klasifikasi (ml/)',
    runtime: 'Modul Python in-process di memori Backend (CPU Inference)',
    stack: 'PyTorch (2D-CNN) · scikit-learn (SVM-RBF & RF) · librosa · SciPy · NumPy',
    files: 'ml/config.py · ml/features.py · ml/train_cnn.py · ml/train_classical.py · backend/app/inference.py',
    summary:
      'Seluruh perhitungan fisika akustik dan kecerdasan buatan dieksekusi di memori backend. Satu sinyal audio yang sama diproses secara deterministik untuk level kebisingan dan secara probabilistik untuk jenis sumber suara.',
    whatHappens: [
      {
        heading: '1. Pembobotan-A IEC 61672-1 & Evaluasi Baku Mutu',
        detail:
          'Filter IIR Second-Order Sections dari design_a_weighting_sos() (dinormalisasi tepat 0,0 dB pada 1.000 Hz) dipakai estimate_noise_level() untuk menghitung Leq dB(A) dan nilai puncak (offset kalibrasi 94,0 dB) lalu membandingkannya dengan ambang 70,0 dB(A) KepmenLH No. 48 Tahun 1996.',
      },
      {
        heading: '2. Pemotongan Jendela Geser 4,0 Detik',
        detail:
          'Audio di atas 4,0 detik dipotong ke segmen 4,0 detik (88.200 sampel) dengan langkah geser 1,0 detik serta satu jendela ekor bila sisa durasi minimal 0,25 detik, sedangkan klip di bawah 4,0 detik diberi right zero-padding.',
      },
      {
        heading: '3. Ekstraksi Dua Cabang Fitur Audio',
        detail:
          'Cabang deep learning menghasilkan log-power Mel-Spectrogram 128 pita berdimensi (128 x 173), sementara cabang klasik mengekstrak 40 koefisien MFCC plus delta dan delta-2 beserta 4 fitur spektral menjadi vektor 244 dimensi.',
      },
      {
        heading: '4. Inferensi UrbanNoiseCNN & Mean-Pooling Probabilitas',
        detail:
          'Model aktif UrbanNoiseCNN (4 blok konvolusi 32-64-128-256, ukuran 1,63 MB, latensi rata-rata 8,37 ms/klip, akurasi uji lapangan 70,00%) memprediksi probabilitas 6 kelas per jendela lalu merata-ratakannya menjadi satu label dominan dan skor kepercayaan.',
      },
    ],
    notResponsibleFor:
      'Modul AI tidak mengelola koneksi HTTP, tidak melakukan autentikasi, dan tidak menulis ke database; inputnya murni array float32 dan outputnya angka dB(A) serta probabilitas.',
    handshake:
      'Terima gelombang mono 22.050 Hz → Kembalikan Leq dB(A), status normal/bising, kelas dominan, dan 6 probabilitas.',
  },
  {
    id: 'infra',
    badge: 'Lapisan 5 · Data & Deploy',
    label: 'NoSQL & Docker/Coolify',
    title: 'Yang Terjadi di Basis Data NoSQL, Volume, & Orkestrasi Coolify',
    runtime: 'Kontainer mongodb (mongo:7) + Docker Volumes (mongo_data & uploads_data)',
    stack: 'MongoDB 7 · PyMongo · mongomock JSON Fallback · Docker Compose · Coolify',
    files: 'backend/app/db.py · docker-compose.yml · backend/Dockerfile · frontend/Dockerfile',
    summary:
      'Seluruh metadata hasil klasifikasi disimpan dalam skema NoSQL yang diindeks agar agregasi dasbor berjalan cepat, sementara berkas audio WAV dan citra PNG tersimpan di volume terpisah dan diorkestrasi oleh Docker Compose.',
    whatHappens: [
      {
        heading: '1. Penyimpanan Dokumen pada 3 Koleksi NoSQL Terindeks',
        detail:
          'Koleksi locations (6 lokasi awal), recordings (hasil analisis berikut peta probabilitas 6 kelas bersarang), dan model_evaluations diindeks berdasarkan location_id, zone_type, status, dan recorded_hour.',
      },
      {
        heading: '2. Agregasi Dasbor Langsung di Engine Database',
        detail:
          'Pipeline agregasi ($match, $group, $sort) pada aggregate_peak_hour() dan aggregate_source_breakdown() menghitung profil 24 jam, jam paling bising, dan sumber suara dominan tanpa memuat ulang seluruh dokumen ke Python.',
      },
      {
        heading: '3. Fallback mongomock Lokal & Volume Aset Terpisah',
        detail:
          'Saat MongoDB tidak tersedia di lingkungan pengembangan lokal, backend otomatis memakai fallback mongomock berbasis JSON, sedangkan berkas audio WAV kanonik dan gambar PNG tersimpan di volume uploads_data (/app/backend/uploads).',
      },
      {
        heading: '4. Urutan Startup Sehat di docker-compose.yml (Coolify)',
        detail:
          'Orkestrasi menyalakan mongodb (image mongo:7 dengan healthcheck mongosh ping) terlebih dahulu, lalu backend (healthcheck GET /api/v1/health), kemudian frontend Nginx port 80 sebagai satu-satunya layanan yang diekspos ke publik.',
      },
    ],
    notResponsibleFor:
      'MongoDB tidak menyimpan sinyal gelombang mentah berukuran besar dan tidak menjalankan komputasi AI atau DSP.',
    handshake:
      'Terima CRUD & agregasi dari FastAPI → Kembalikan dokumen terindeks dan ringkasan dasbor 24 jam.',
  },
];

const REQUEST_TRACE_HOPS: Array<{ step: string; actor: string; action: string }> = [
  { step: '01', actor: 'Browser (React)', action: 'Validasi ekstensi & kirim FormData POST /api/v1/analyze' },
  { step: '02', actor: 'Nginx :80', action: 'Izinkan hingga 50M & proxy_pass ke backend:8000' },
  { step: '03', actor: 'FastAPI :8000', action: 'Dekode mono 22.050 Hz (fallback FFmpeg) & validasi waktu' },
  { step: '04', actor: 'DSP & 2D-CNN', action: 'Hitung Leq dB(A) IEC 61672-1 & prediksi 6 kelas suara' },
  { step: '05', actor: 'MongoDB + UI', action: 'Simpan recordings/PNG, lalu tampilkan badge & spektrogram' },
];

const SUBMENU_CHAPTERS: Array<{ id: string; label: string }> = [
  { id: 'sec-pilar', label: 'Ringkasan & 4 Pilar' },
  { id: 'sec-lapisan', label: 'Frontend & Backend' },
  { id: 'sec-learning', label: 'Learning UrbanSound8K' },
  { id: 'sec-diagram', label: 'Diagram Archify' },
  { id: 'sec-pipeline', label: '6 Tahap Pipeline' },
  { id: 'sec-api-nosql', label: 'API & NoSQL' },
];

const US8K_SPLITS: Array<{ label: string; count: string; role: string; accent?: boolean }> = [
  {
    label: 'Train · Fold 1–7',
    count: '3.892 klip',
    role: 'Satu-satunya data untuk melatih RF, SVM-RBF, bobot 2D-CNN, serta menghitung mel_mean dan mel_std (0 kebocoran fsID).',
    accent: true,
  },
  {
    label: 'Validasi · Fold 8',
    count: '473 klip',
    role: 'Dipakai mencari hyperparameter terbaik model klasik (Macro-F1) dan menentukan EarlyStopping pada pelatihan 2D-CNN.',
  },
  {
    label: 'Uji Standar · Fold 9–10',
    count: '990 klip',
    role: 'Terkunci hingga pelatihan usai untuk mengukur akurasi in-domain UrbanSound8K tanpa penyetelan ulang parameter.',
  },
  {
    label: 'Uji Lapangan · Non-Latih',
    count: '60 klip 5,0 s',
    role: 'Rekaman ponsel nyata di pasar, terminal, dan kawasan wisata; 0 klip masuk ke pelatihan, murni untuk uji lapangan dan data awal.',
  },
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

const US8K_TRAINING_MODELS: Array<{
  name: string;
  inputFeature: string;
  sourceFile: string;
  details: string[];
  badge: string;
}> = [
  {
    name: 'Random Forest + MFCC',
    inputFeature: 'Vektor MFCC 244 dimensi (40 MFCC + delta + delta-2 + 4 spektral)',
    sourceFile: 'ml/train_classical.py (tune_random_forest)',
    badge: '2,15 s latih · 14,63 MB · 50,18 ms/klip',
    details: [
      'Memakai class_weight="balanced" untuk menyeimbangkan proporsi kelas (mis. car_horn lebih sedikit).',
      'Grid search pada Fold 8 memilih n_estimators=200, max_depth=30, min_samples_leaf=1, max_features=0.25.',
    ],
  },
  {
    name: 'SVM-RBF + MFCC',
    inputFeature: 'Vektor MFCC 244 dimensi melalui pipeline StandardScaler + SVC',
    sourceFile: 'ml/train_classical.py (tune_svm_rbf)',
    badge: '2,38 s latih · 4,33 MB · 15,14 ms/klip',
    details: [
      'Menstandarkan fitur dengan StandardScaler sebelum melatih SVC(kernel="rbf", probability=True, class_weight="balanced").',
      'Grid search pada Fold 8 memilih C=3.0 dan gamma=0.003 dengan akurasi uji US8K tertinggi (87,37%).',
    ],
  },
  {
    name: '2D-CNN (UrbanNoiseCNN) + Mel-Spec',
    inputFeature: 'Tensor log-power Mel-Spectrogram berukuran (128 x 173)',
    sourceFile: 'ml/train_cnn.py (UrbanNoiseCNN, train_cnn_model)',
    badge: '210,12 s latih (RTX 4050) · 1,63 MB · 8,37 ms/klip',
    details: [
      'Arsitektur 4 blok konvolusi (32-64-128-256), BatchNorm2d, MaxPool2d, Dropout2d, serta AdaptiveAvgPool2d.',
      'Normalisasi mel_mean/mel_std hanya dari Fold 1–7, augmentasi SpecAugment (prob=0,85, freq=16, time=24), CrossEntropyLoss berbobot + label_smoothing=0,05, AdamW (lr=0,001, weight_decay=0,0001), CosineAnnealingLR (maks 60 epoch, batch_size=64), dan early stopping patience=15 (terbaik di epoch 35).',
    ],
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
    features: 'MFCC 244 dim',
    valAcc: '73,15% (F1 72,35%)',
    testAcc: '85,45% (F1 85,24%)',
    fieldAcc: '60,00% (F1 59,52%)',
    latency: '50,18 ms',
    size: '14,63 MB',
  },
  {
    model: 'SVM-RBF',
    features: 'MFCC 244 dim',
    valAcc: '80,34% (F1 80,92%)',
    testAcc: '87,37% (F1 87,61%)',
    fieldAcc: '58,33% (F1 58,50%)',
    latency: '15,14 ms',
    size: '4,33 MB',
  },
  {
    model: '2D-CNN (UrbanNoiseCNN)',
    features: 'Mel-Spec 128 x 173',
    valAcc: '79,49% (F1 79,65%)',
    testAcc: '81,41% (F1 82,06%)',
    fieldAcc: '70,00% (F1 63,87%)',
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
    src: '/archify/01-arsitektur.html',
    summary:
      'Memperlihatkan jalur menyeluruh dari peramban operator melalui Nginx Proxy ke FastAPI, modul DSP dan model AI, hingga MongoDB dan penyimpanan berkas.',
    focusPoints: [
      'Nginx di port 80 menyatukan React SPA dan jalur /api/v1 sehingga bebas kendala CORS saat dideploy.',
      'FastAPI memuat model 2D-CNN, SVM-RBF, dan Random Forest langsung di memori saat startup.',
      'Basis data MongoDB 7 di produksi otomatis memakai fallback mongomock JSON saat berjalan lokal.',
    ],
  },
  {
    id: 'seq',
    label: 'Alur Analisis Audio',
    title: 'Diagram Urutan Analisis POST /api/v1/analyze',
    src: '/archify/02-alur-analisis-sequence.html',
    summary:
      'Melacak urutan eksekusi satu permintaan unggah audio dari pengiriman FormData hingga citra spektrogram dan status kebisingan tersimpan.',
    focusPoints: [
      'Audio non-WAV dikonversi lewat FFmpeg dan disampling ulang ke mono 22.050 Hz.',
      'Estimasi Leq dB(A) dan klasifikasi AI jendela geser dijalankan pada sinyal yang sama sebelum disimpan.',
      'Dokumen hasil serta URL pemutar audio dan spektrogram dikembalikan dalam satu respons JSON.',
    ],
  },
  {
    id: 'df',
    label: 'Pipeline Audio dan AI',
    title: 'Diagram Aliran Data Pelatihan dan Inferensi Audio',
    src: '/archify/03-pipeline-ml-dataflow.html',
    summary:
      'Menunjukkan cabang pengolahan data tidak terstruktur dari korpus UrbanSound8K dan 60 klip lapangan menuju fitur MFCC 244 dimensi, Mel-Spectrogram, dan dB(A).',
    focusPoints: [
      'Seluruh pelatihan murni memakai UrbanSound8K (Fold 1 sampai 7 latih, 8 validasi, 9 sampai 10 uji) dengan nol tumpang tindih fsID.',
      'Klasik (RF dan SVM-RBF) membaca ringkasan MFCC 244 dimensi, sedangkan 2D-CNN membaca tensor 128 x 173.',
      'Sebanyak 60 klip lapangan hanya dipakai sebagai uji pergeseran domain dan data awal; 2D-CNN menang dengan akurasi lapangan 70,00% dalam 8,37 ms.',
    ],
  },
  {
    id: 'erd',
    label: 'Skema NoSQL MongoDB',
    title: 'Diagram Entitas 3 Koleksi NoSQL MongoDB',
    src: '/archify/04-skema-nosql-erd.html',
    summary:
      'Menggambarkan struktur dokumen pada koleksi locations, recordings, dan model_evaluations beserta relasi dan agregasi dasbor.',
    focusPoints: [
      'Setiap dokumen recordings menyimpan vektor probabilitas 6 kelas bersarang tanpa perlu JOIN multi-tabel.',
      'Indeks pada location_id, zone_type, status, dan recorded_hour mempercepat kueri filter serta profil 24 jam.',
      'Pipeline agregasi menghitung jam paling bising ($avg db_spl_avg) dan sumber dominan ($sum per kelas).',
    ],
  },
  {
    id: 'exp',
    label: 'Ringkasan Satu Halaman',
    title: 'Halaman Penjelasan Menyeluruh SiBising Kota',
    src: '/archify/sibising-explainer.html',
    summary:
      'Menyajikan kesimpulan utama, grafik perbandingan akurasi US8K terhadap uji lapangan, cuplikan kode terverifikasi, serta daftar uji demonstrasi.',
    focusPoints: [
      'Memuat grafik perbandingan akurasi intradomain (SVM 87,37%) vs pergeseran domain lapangan (2D-CNN 70,00%).',
      'Menampilkan cuplikan kode langsung dari repositori GitHub commit 5566ee0 pada ml/features.py.',
      'Menyediakan ringkasan temuan 6 lokasi pantau serta daftar periksa demonstrasi aplikasi.',
    ],
  },
];

const PIPELINE_STAGES: PipelineStageSpec[] = [
  {
    id: 'ingest',
    stepNumber: '01',
    shortLabel: 'Unggah & Dekode',
    title: 'Penerimaan Berkas dan Standardisasi Sinyal',
    inputText: 'Rekaman audio .wav, .mp3, .ogg, .m4a, atau .webm (maksimal 50 MB) beserta location_id, zone_type, dan recorded_at.',
    processText:
      'Validasi ekstensi serta ukuran berkas di FastAPI, lalu dekode melalui soundfile/librosa atau FFmpeg agar seluruh audio seragam menjadi sinyal floating-point mono berfrekuensi cuplik 22.050 Hz.',
    formulaOrParams: 'sr = 22.050 Hz · kanal = mono (1) · batas = 50 MB · validasi ISO-8601 recorded_at',
    outputText: 'Array gelombang 1D float32 ternormalisasi serta salinan WAV kanonik pada volume backend/uploads/audio/.',
    sourceFiles: 'backend/app/routes.py · backend/app/audio_utils.py · ml/features.py (load_audio)',
    rationale:
      'Rekaman ponsel dan korpus publik memiliki format serta laju cuplik beragam. Standardisasi di awal memastikan ekstraksi fitur dan bobot filter digital tetap identik di pelatihan maupun produksi.',
  },
  {
    id: 'windowing',
    stepNumber: '02',
    shortLabel: 'Jendela Geser',
    title: 'Segmentasi Jendela Geser Berdurasi Tetap',
    inputText: 'Sinyal audio mono 22.050 Hz dengan panjang durasi sembarang (misalnya 2 detik, 5 detik, atau lebih panjang).',
    processText:
      'Klip berdurasi di bawah 4,0 detik diberi bantalan nol di sisi kanan (right zero-padding). Klip di atas 4,0 detik dipotong memakai jendela geser 4,0 detik dengan langkah geser 1,0 detik, ditambah satu jendela ekor apabila sisa audio minimal 0,25 detik.',
    formulaOrParams: 'WINDOW_SEC = 4,0 s (88.200 sampel) · SLIDING_HOP = 1,0 s (22.050 sampel) · min_tail = 0,25 s',
    outputText: 'Kumpulan N segmen gelombang berukuran seragam (N, 88.200) siap diekstraksi paralel.',
    sourceFiles: 'ml/config.py · ml/features.py (pad_or_trim_window, split_into_windows)',
    rationale:
      'UrbanSound8K berdurasi paling panjang 4 detik, sedangkan rekaman lapangan ponsel berdurasi 5 detik atau lebih. Jendela geser merata-ratakan skor prediksi sehingga bunyi sesaat di bagian akhir klip tetap tertangkap.',
  },
  {
    id: 'dba',
    stepNumber: '03',
    shortLabel: 'Estimasi dB(A)',
    title: 'Filter Pembobotan-A IEC 61672-1 dan Evaluasi Baku Mutu',
    inputText: 'Gelombang penuh audio mono 22.050 Hz dan ambang zona dari koleksi locations.',
    processText:
      'Sinyal dilewatkan melalui filter digital IIR Second-Order Sections (SOS) pembobotan-A IEC 61672-1 yang dinormalisasi tepat 0,0 dB pada frekuensi 1.000 Hz. Energi tiap frame dihitung menjadi Leq dB(A) dan puncak dB(A), lalu dibandingkan dengan batas 70,0 dB(A) KepmenLH No. 48 Tahun 1996.',
    formulaOrParams: 'Leq = 10·log10(mean(10^(dB_frame/10))) · offset = 94,0 dB · status = "bising" jika Leq > 70,0 dB(A)',
    outputText: 'Nilai db_spl_avg, db_spl_peak, exceedance_db, serta status normal atau bising.',
    sourceFiles: 'ml/features.py (design_a_weighting_sos, estimate_noise_level) · ml/config.py',
    rationale:
      'Telinga manusia kurang peka terhadap frekuensi sangat rendah. Pembobotan-A meniru respons pendengaran manusia sebelum menilai kepatuhan kawasan Pasar, Terminal, dan Kawasan Wisata.',
  },
  {
    id: 'features',
    stepNumber: '04',
    shortLabel: 'Ekstraksi Fitur',
    title: 'Ekstraksi MFCC 244 Dimensi dan Mel-Spectrogram',
    inputText: 'Batch N segmen gelombang 4,0 detik (N, 88.200) pada laju cuplik 22.050 Hz.',
    processText:
      'Jalur klasik menghitung 40 koefisien MFCC beserta turunan delta dan delta-2 (mean dan std = 240 fitur) plus 4 deskriptor spektral (centroid, rolloff, ZCR, RMS) menjadi vektor 244 dimensi. Jalur deep learning menghitung log-power Mel-Spectrogram 128 pita frekuensi menjadi matriks (128, 173).',
    formulaOrParams: 'n_fft = 2048 · hop = 512 · n_mfcc = 40 (244 fitur) · n_mels = 128 (20..8000 Hz, 128 x 173)',
    outputText: 'Matriks fitur klasik (N, 244) dan tensor spektrogram (N, 128, 173) beserta berkas PNG visualisasi.',
    sourceFiles: 'ml/features.py (extract_mfcc_features, extract_mel_spectrogram) · backend/app/audio_utils.py',
    rationale:
      'Membandingkan fitur ringkasan statistik (MFCC) melawan representasi citra waktu-frekuensi penuh (Mel-Spectrogram) merupakan inti analitik Kasus 6.',
  },
  {
    id: 'inference',
    stepNumber: '05',
    shortLabel: 'Klasifikasi AI',
    title: 'Inferensi Model 2D-CNN, SVM-RBF, dan Random Forest',
    inputText: 'Batch fitur (N, 128, 173) untuk 2D-CNN atau (N, 244) untuk SVM-RBF dan Random Forest.',
    processText:
      'Model memprediksi probabilitas softmax 6 kelas pada tiap jendela, lalu menghitung rata-rata probabilitas lintas jendela. Kelas dengan skor tertinggi ditetapkan sebagai sumber suara dominan dan tingkat keyakinan (confidence).',
    formulaOrParams: 'UrbanNoiseCNN (32-64-128-256) · Field Acc 70,00% · Latensi 8,37 ms · Ukuran 1,63 MB',
    outputText: 'Label kelas (car_horn, siren, engine_idling, street_music, jackhammer, children_playing) dan peta probabilitas.',
    sourceFiles: 'ml/train_cnn.py · ml/train_classical.py · backend/app/inference.py',
    rationale:
      'Meskipun SVM unggul di uji UrbanSound8K (87,37%), 2D-CNN lebih tahan terhadap pergeseran domain audio lapangan nyata (70,00% vs 58,33%) sekaligus tercepat.',
  },
  {
    id: 'nosql',
    stepNumber: '06',
    shortLabel: 'NoSQL & Dasbor',
    title: 'Penyimpanan Dokumen NoSQL dan Agregasi 24 Jam',
    inputText: 'Metadata lokasi, stempel waktu (recorded_hour), skor klasifikasi 6 kelas, nilai dB(A), dan URL aset.',
    processText:
      'FastAPI menyimpan seluruh hasil ke koleksi MongoDB recordings. Saat dasbor dibuka, pipeline agregasi MongoDB ($match, $group, $sort) menghitung kurva kebisingan per jam (00:00 sampai 23:00), jam paling bising, serta sumber suara dominan per lokasi.',
    formulaOrParams: '$group _id: "$recorded_hour" ($avg db_spl_avg) · $group _id: "$predicted_class" ($sum 1)',
    outputText: 'Ringkasan kota, kartu lokasi, grafik 24 jam, dan riwayat rekaman interaktif di antarmuka web.',
    sourceFiles: 'backend/app/db.py (aggregate_peak_hour, aggregate_source_breakdown) · backend/app/routes.py',
    rationale:
      'Struktur dokumen NoSQL menampung objek probabilitas dan metadata waktu yang fleksibel tanpa JOIN rumit, sehingga kueri analitik dasbor tetap ringkas.',
  },
];

const API_ENDPOINTS: Array<{ method: string; path: string; purpose: string }> = [
  {
    method: 'POST',
    path: '/api/v1/analyze',
    purpose: 'Unggah audio + lokasi + waktu, jalankan dB(A) + AI, simpan ke recordings',
  },
  {
    method: 'GET',
    path: '/api/v1/dashboard/summary',
    purpose: 'KPI kota, kartu per lokasi (jam paling bising & sumber dominan), kurva 24 jam',
  },
  {
    method: 'GET',
    path: '/api/v1/dashboard/location/{id}',
    purpose: 'Profil detail satu lokasi beserta daftar kejadian status bising terbaru',
  },
  {
    method: 'GET',
    path: '/api/v1/recordings',
    purpose: 'Daftar arsip rekaman dengan filter lokasi, zona, status, dan kelas suara',
  },
  {
    method: 'GET',
    path: '/api/v1/recordings/{id}/spectrogram',
    purpose: 'Mengambil citra PNG Mel-Spectrogram hasil ekstraksi rekaman',
  },
  {
    method: 'GET',
    path: '/api/v1/models/metrics',
    purpose: 'Metrik tolok ukur RF, SVM-RBF, dan 2D-CNN pada Val, Test US8K, dan Lapangan',
  },
  {
    method: 'GET / POST',
    path: '/api/v1/locations',
    purpose: 'Membaca atau mendaftarkan titik pemantauan baru beserta baku mutu zona',
  },
  {
    method: 'GET',
    path: '/api/v1/health',
    purpose: 'Status backend NoSQL (mongodb atau mongomock), model siap pakai, dan jumlah dokumen',
  },
];

const NOSQL_COLLECTIONS = [
  {
    name: 'locations',
    countNote: '6 lokasi awal (Pasar, Terminal, Wisata)',
    fields: ['location_id (PK/unik)', 'location_name', 'zone_type', 'noise_threshold_db (70.0)', 'kepmenlh_category'],
    role: 'Menyimpan referensi zona pemantauan dan ambang batas baku mutu KepmenLH per lokasi.',
  },
  {
    name: 'recordings',
    countNote: '60 rekaman awal + unggahan baru',
    fields: [
      'recording_id (PK/unik)',
      'location_id + recorded_hour',
      'predicted_class + confidence',
      'probabilities {6 kelas}',
      'db_spl_avg, db_spl_peak, status',
    ],
    role: 'Koleksi inti analitik yang diagregasi langsung untuk grafik 24 jam, jam puncak, dan sumber dominan.',
  },
  {
    name: 'model_evaluations',
    countNote: '4 dokumen (rf, svm, cnn, summary)',
    fields: ['model_name (PK/unik)', 'val_metrics', 'test_metrics', 'field_metrics', 'avg_inference_ms, model_size_mb'],
    role: 'Menyimpan salinan hasil evaluasi dari reports/metrics/model_comparison.json untuk halaman Perbandingan Model.',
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
    <div className="space-y-6">
      {/* Sub-Menu Navigasi Bab How It Works */}
      <nav
        data-testid="how-it-works-submenu"
        aria-label="Navigasi bab How It Works"
        className="sticky top-[57px] z-10 flex flex-wrap items-center gap-2 rounded-lg border border-border bg-surface/95 p-2.5 shadow-2xs backdrop-blur"
      >
        <span className="inline-flex items-center gap-1.5 px-2 text-[11px] font-bold uppercase tracking-wide text-ink-muted">
          <BookOpen className="h-3.5 w-3.5 text-accent" />
          Menu Bab
        </span>
        {SUBMENU_CHAPTERS.map((chap) => {
          const active = chap.id === activeSectionId;
          return (
            <button
              key={chap.id}
              type="button"
              onClick={() => handleJumpSection(chap.id)}
              className={`rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors ${
                active
                  ? 'border-accent bg-accent text-white'
                  : 'border-border bg-surface-subtle text-ink-secondary hover:border-border-strong hover:bg-surface-muted hover:text-ink'
              }`}
            >
              {chap.label}
            </button>
          );
        })}
      </nav>

      {/* 1. Ringkasan 4 Pilar Sistem */}
      <section id="sec-pilar" className="scroll-mt-20 rounded-lg border border-border bg-surface p-5 shadow-2xs">
        <div className="flex flex-col gap-2 border-b border-border pb-4 md:flex-row md:items-center md:justify-between">
          <div>
            <h2 className="text-base font-bold text-ink">
              Gambaran Umum Arsitektur dan Empat Pilar Sistem
            </h2>
            <p className="mt-0.5 text-xs text-ink-muted">
              Alur terpadu untuk mengubah audio kota tidak terstruktur menjadi keputusan pengawasan berbasis KepmenLH No. 48 Tahun 1996.
            </p>
          </div>
          <span className="font-measure inline-flex w-fit items-center rounded border border-accent-border bg-accent-soft px-2.5 py-1 text-[11px] font-semibold text-accent">
            Model Aktif: 2D-CNN · Ambang 70,0 dB(A)
          </span>
        </div>

        <div className="mt-4 grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-md border border-border bg-surface-subtle p-3.5">
            <div className="flex items-center gap-2 text-xs font-bold text-ink">
              <FileAudio className="h-4 w-4 text-accent" />
              1. Data Audio Tidak Terstruktur
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-ink-secondary">
              Menerima format <span className="font-measure">.wav, .mp3, .ogg, .m4a, .webm</span> hingga 50 MB dan menstandardisasinya ke mono{' '}
              <span className="font-measure">22.050 Hz</span>. Seluruh pelatihan model murni memakai{' '}
              <span className="font-measure">5.355</span> klip UrbanSound8K (Fold 1–7 latih, Fold 8 validasi, Fold 9–10 uji). Sebanyak{' '}
              <span className="font-measure">60</span> klip lapangan 5 detik hanya dipakai untuk evaluasi uji lapangan dan data awal dasbor.
            </p>
          </div>

          <div className="rounded-md border border-border bg-surface-subtle p-3.5">
            <div className="flex items-center gap-2 text-xs font-bold text-ink">
              <Cpu className="h-4 w-4 text-accent" />
              2. Ekstraksi dan Klasifikasi AI
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-ink-secondary">
              Membandingkan <span className="font-measure">RF</span> dan <span className="font-measure">SVM-RBF</span> (MFCC 244 dimensi) melawan{' '}
              <span className="font-measure">2D-CNN</span> (Mel-Spectrogram <span className="font-measure">128×173</span>). 2D-CNN unggul pada uji lapangan (<span className="font-measure">70,00%</span>) dengan latensi{' '}
              <span className="font-measure">8,37 ms</span>.
            </p>
          </div>

          <div className="rounded-md border border-border bg-surface-subtle p-3.5">
            <div className="flex items-center gap-2 text-xs font-bold text-ink">
              <ShieldCheck className="h-4 w-4 text-accent" />
              3. Akustik IEC 61672-1 &amp; Baku Mutu
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-ink-secondary">
              Filter IIR pembobotan-A menghitung energi ekuivalen <span className="font-measure">Leq dB(A)</span> serta puncak dB(A) secara deterministik, lalu membandingkannya terhadap ambang{' '}
              <span className="font-measure">70,0 dB(A)</span> untuk menetapkan status <span className="font-measure">NORMAL</span> atau <span className="font-measure">BISING</span>.
            </p>
          </div>

          <div className="rounded-md border border-border bg-surface-subtle p-3.5">
            <div className="flex items-center gap-2 text-xs font-bold text-ink">
              <Database className="h-4 w-4 text-accent" />
              4. Basis Data NoSQL &amp; Agregasi
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-ink-secondary">
              Tiga koleksi MongoDB (<span className="font-measure">locations, recordings, model_evaluations</span>) menyimpan skor 6 kelas dan metrik akustik, lalu diagregasi menjadi profil 24 jam serta sumber dominan.
            </p>
          </div>
        </div>
      </section>

      {/* 1B. Pembagian Tanggung Jawab Tiap Lapisan Sistem */}
      <section id="sec-lapisan" className="scroll-mt-20 rounded-lg border border-border bg-surface p-5 shadow-2xs">
        <div className="flex flex-col gap-2 border-b border-border pb-4 md:flex-row md:items-center md:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <Server className="h-4 w-4 text-accent" />
              <h2 className="text-base font-bold text-ink">
                Pembagian Tanggung Jawab Tiap Lapisan Sistem
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-ink-muted">
              Pilih lapisan arsitektur untuk melihat apa yang berjalan di browser, Nginx gateway, FastAPI backend, modul DSP serta AI, hingga database dan Docker.
            </p>
          </div>
          <span className="font-measure inline-flex w-fit items-center gap-1.5 rounded border border-border bg-surface-subtle px-2.5 py-1 text-[11px] font-medium text-ink-secondary">
            <Globe className="h-3.5 w-3.5 text-accent" />
            Single-Origin Proxy via Nginx :80
          </span>
        </div>

        <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
          {LAYER_BREAKDOWNS.map((layer) => {
            const active = layer.id === activeLayer.id;
            return (
              <button
                key={layer.id}
                type="button"
                data-testid={`layer-tab-${layer.id}`}
                aria-pressed={active}
                onClick={() => setSelectedLayerId(layer.id)}
                className={`rounded-md border p-3 text-left transition-colors ${
                  active
                    ? 'border-accent bg-accent text-white'
                    : 'border-border bg-surface-subtle text-ink-secondary hover:border-border-strong hover:bg-surface-muted hover:text-ink'
                }`}
              >
                <div
                  className={`font-measure text-[10px] font-bold uppercase ${
                    active ? 'text-white/85' : 'text-ink-muted'
                  }`}
                >
                  {layer.badge}
                </div>
                <div className="mt-0.5 text-xs font-bold leading-snug">{layer.label}</div>
              </button>
            );
          })}
        </div>

        <div
          data-testid="layer-breakdown-panel"
          className="mt-4 rounded-lg border border-border bg-surface-subtle p-4"
        >
          <div className="flex flex-col gap-2 border-b border-border pb-3 lg:flex-row lg:items-start lg:justify-between">
            <div>
              <div className="flex items-center gap-2">
                <Monitor className="h-4 w-4 text-accent" />
                <h3 className="text-sm font-bold text-ink">{activeLayer.title}</h3>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                {activeLayer.summary}
              </p>
            </div>
            <div className="shrink-0 rounded-md border border-border bg-surface px-3 py-2 text-[11px]">
              <div className="font-semibold text-ink">{activeLayer.runtime}</div>
              <div className="font-measure mt-0.5 text-[10px] text-ink-muted">
                {activeLayer.stack}
              </div>
            </div>
          </div>

          <div className="mt-3 rounded border border-border bg-surface px-3 py-2">
            <span className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">
              Berkas Sumber Terkait:{' '}
            </span>
            <span className="font-measure text-[11px] font-medium text-accent">
              {activeLayer.files}
            </span>
          </div>

          <div className="mt-3 grid gap-3 md:grid-cols-2">
            {activeLayer.whatHappens.map((item) => (
              <div
                key={item.heading}
                className="rounded-md border border-border bg-surface p-3"
              >
                <div className="text-xs font-bold text-ink">{item.heading}</div>
                <p className="mt-1 text-xs leading-relaxed text-ink-secondary">{item.detail}</p>
              </div>
            ))}
          </div>

          <div className="mt-3 grid gap-3 lg:grid-cols-12">
            <div className="rounded-md border border-amber-500/30 bg-amber-500/5 p-3 lg:col-span-6">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-amber-700 dark:text-amber-300">
                <AlertCircle className="h-3.5 w-3.5" />
                Yang Tidak Dilakukan Lapisan Ini
              </div>
              <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                {activeLayer.notResponsibleFor}
              </p>
            </div>

            <div className="rounded-md border border-accent-border bg-accent-soft/60 p-3 lg:col-span-6">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-accent">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Alur Input → Output Lapisan
              </div>
              <p className="font-measure mt-1 text-xs leading-relaxed text-ink">
                {activeLayer.handshake}
              </p>
            </div>
          </div>
        </div>

        <div className="mt-4 rounded-md border border-border bg-surface-muted p-3">
          <div className="mb-2 text-[11px] font-bold uppercase tracking-wide text-ink-muted">
            Alur Nyata 1 Permintaan Unggah Audio (Browser → Nginx :80 → FastAPI :8000 → DSP &amp; 2D-CNN → MongoDB → Browser)
          </div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
            {REQUEST_TRACE_HOPS.map((hop) => (
              <div
                key={hop.step}
                className="rounded border border-border bg-surface px-2.5 py-2"
              >
                <div className="font-measure text-[10px] font-bold text-accent">
                  {hop.step} · {hop.actor}
                </div>
                <div className="mt-0.5 text-[11px] leading-snug text-ink-secondary">
                  {hop.action}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 1C. Proses Pelatihan Model (100% UrbanSound8K) */}
      <section
        id="sec-learning"
        data-testid="us8k-learning-section"
        className="scroll-mt-20 rounded-lg border border-border bg-surface p-5 shadow-2xs"
      >
        <div className="flex flex-col gap-2 border-b border-border pb-4 md:flex-row md:items-center md:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <GraduationCap className="h-4 w-4 text-accent" />
              <h2 className="text-base font-bold text-ink">
                Proses Pelatihan Model (100% Dataset UrbanSound8K)
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-ink-muted">
              Seluruh pelatihan bobot RF, SVM-RBF, dan 2D-CNN dilakukan murni pada UrbanSound8K tanpa memasukkan satu pun rekaman lapangan ke fase learning.
            </p>
          </div>
          <span className="font-measure inline-flex w-fit items-center rounded border border-accent-border bg-accent-soft px-2.5 py-1 text-[11px] font-semibold text-accent">
            100% UrbanSound8K · 0 Klip Lapangan di Training
          </span>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {US8K_SPLITS.map((split) => (
            <div
              key={split.label}
              className={`rounded-md border p-3.5 ${
                split.accent
                  ? 'border-accent-border bg-accent-soft/50'
                  : 'border-border bg-surface-subtle'
              }`}
            >
              <div className="font-measure text-[11px] font-bold uppercase text-accent">
                {split.label}
              </div>
              <div className="mt-0.5 text-base font-bold text-ink">{split.count}</div>
              <p className="mt-1 text-xs leading-relaxed text-ink-secondary">{split.role}</p>
            </div>
          ))}
        </div>

        <div className="mt-4 rounded-md border border-border bg-surface-subtle p-3.5">
          <div className="text-xs font-bold text-ink">
            Distribusi 6 Kelas UrbanSound8K (Train / Val / Test vs Lapangan)
          </div>
          <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {US8K_CLASS_COUNTS.map((cls) => (
              <div
                key={cls.key}
                className="flex items-center justify-between gap-2 rounded border border-border bg-surface px-2.5 py-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="truncate font-semibold text-ink">{cls.label}</div>
                  <div className="font-measure text-[10px] text-ink-muted">{cls.key}</div>
                </div>
                <div className="font-measure shrink-0 text-right text-[11px] text-ink-secondary">
                  <div>
                    {cls.train} / {cls.val} / {cls.test}
                  </div>
                  <div className="text-[10px] text-ink-muted">lapangan {cls.field}</div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-4 grid gap-3 lg:grid-cols-3">
          {US8K_TRAINING_MODELS.map((m) => (
            <div
              key={m.name}
              className="flex flex-col justify-between rounded-md border border-border bg-surface-subtle p-4"
            >
              <div>
                <div className="text-sm font-bold text-ink">{m.name}</div>
                <div className="mt-1 text-xs font-medium text-ink-secondary">{m.inputFeature}</div>
                <div className="font-measure mt-1 text-[10px] text-accent">{m.sourceFile}</div>
                <ul className="mt-2.5 space-y-1.5 text-xs leading-relaxed text-ink-secondary">
                  {m.details.map((line) => (
                    <li key={line} className="rounded border border-border bg-surface p-2">
                      {line}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="font-measure mt-3 rounded border border-accent-border bg-accent-soft px-2.5 py-1.5 text-[11px] font-semibold text-accent">
                {m.badge}
              </div>
            </div>
          ))}
        </div>

        <div className="mt-4 overflow-x-auto rounded-md border border-border">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="bg-surface-muted text-[11px] uppercase text-ink-muted">
              <tr className="border-b border-border">
                <th className="px-3 py-2 font-semibold">Model</th>
                <th className="px-3 py-2 font-semibold">Fitur Masukan</th>
                <th className="px-3 py-2 font-semibold">Val Fold 8</th>
                <th className="px-3 py-2 font-semibold">Uji US8K Fold 9–10</th>
                <th className="px-3 py-2 font-semibold">Uji Lapangan (60 Klip)</th>
                <th className="px-3 py-2 font-semibold">Latensi</th>
                <th className="px-3 py-2 font-semibold">Ukuran</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border bg-surface">
              {US8K_COMPARISON_ROWS.map((row) => (
                <tr
                  key={row.model}
                  className={row.isActive ? 'bg-accent-soft/40 font-semibold text-ink' : 'text-ink-secondary'}
                >
                  <td className="whitespace-nowrap px-3 py-2 text-ink">
                    {row.model}
                    {row.isActive && (
                      <span className="font-measure ml-2 rounded bg-accent px-1.5 py-0.5 text-[10px] font-bold text-white">
                        AKTIF
                      </span>
                    )}
                  </td>
                  <td className="font-measure whitespace-nowrap px-3 py-2">{row.features}</td>
                  <td className="font-measure whitespace-nowrap px-3 py-2">{row.valAcc}</td>
                  <td className="font-measure whitespace-nowrap px-3 py-2">{row.testAcc}</td>
                  <td className="font-measure whitespace-nowrap px-3 py-2 text-ink">
                    {row.fieldAcc}
                  </td>
                  <td className="font-measure whitespace-nowrap px-3 py-2">{row.latency}</td>
                  <td className="font-measure whitespace-nowrap px-3 py-2">{row.size}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="mt-3 rounded-md border border-accent-border bg-accent-soft/60 p-3 text-xs leading-relaxed text-ink">
          Kesimpulan pemilihan model produksi pada sistem ini tetap konsisten dengan benchmark nyata. Meskipun SVM-RBF mencetak akurasi tertinggi pada uji in-domain UrbanSound8K Fold 9–10 (87,37%), 2D-CNN bertahan paling tinggi saat menghadapi pergeseran domain pada 60 klip lapangan (70,00% vs 58,33%), memiliki latensi inferensi tercepat (8,37 ms), dan berukuran paling ringkas (1,63 MB).
        </div>
      </section>

      {/* 2. Eksplorator Diagram Interaktif Archify */}
      <section id="sec-diagram" className="scroll-mt-20 rounded-lg border border-border bg-surface p-5 shadow-2xs">
        <div className="flex flex-col gap-3 border-b border-border pb-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-accent" />
              <h2 className="text-base font-bold text-ink">
                Eksplorator Diagram Interaktif (Archify)
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-ink-muted">
              Pilih sudut pandang diagram untuk memeriksa arsitektur layanan, alur permintaan API, pipeline AI, skema MongoDB, atau ringkasan satu halaman.
            </p>
          </div>

          <a
            href={activeDiagram.src}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex w-fit items-center gap-1.5 rounded-md border border-border bg-surface-muted px-3 py-1.5 text-xs font-semibold text-ink transition-colors hover:border-accent-border hover:bg-accent-soft hover:text-accent"
          >
            Buka Diagram di Tab Baru
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>

        <div className="mt-4 flex flex-wrap gap-2" role="tablist" aria-label="Pilihan diagram Archify">
          {ARCHIFY_DIAGRAMS.map((diag) => {
            const active = diag.id === activeDiagram.id;
            return (
              <button
                key={diag.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSelectedDiagramId(diag.id)}
                className={`rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'border-accent bg-accent text-white'
                    : 'border-border bg-surface-subtle text-ink-secondary hover:border-border-strong hover:bg-surface-muted hover:text-ink'
                }`}
              >
                {diag.label}
              </button>
            );
          })}
        </div>

        <div className="mt-4 rounded-md border border-border bg-surface-subtle p-3.5">
          <div className="text-xs font-bold text-ink">{activeDiagram.title}</div>
          <p className="mt-1 text-xs leading-relaxed text-ink-secondary">{activeDiagram.summary}</p>
          <ul className="mt-2 grid gap-1.5 md:grid-cols-3">
            {activeDiagram.focusPoints.map((point) => (
              <li
                key={point}
                className="rounded border border-border bg-surface px-2.5 py-2 text-[11px] leading-snug text-ink-secondary"
              >
                {point}
              </li>
            ))}
          </ul>
        </div>

        <div className="mt-3 overflow-hidden rounded-lg border border-border bg-white">
          <iframe
            key={activeDiagram.src}
            data-testid="archify-diagram-frame"
            src={activeDiagram.src}
            title={activeDiagram.title}
            className="h-[640px] w-full border-0"
          />
        </div>
      </section>

      {/* 3. Alur Kerja Langkah demi Langkah (6 Tahapan) */}
      <section id="sec-pipeline" className="scroll-mt-20 rounded-lg border border-border bg-surface p-5 shadow-2xs">
        <div className="border-b border-border pb-4">
          <div className="flex items-center gap-2">
            <Workflow className="h-4 w-4 text-accent" />
            <h2 className="text-base font-bold text-ink">
              Alur Kerja Langkah demi Langkah (6 Tahapan Pemrosesan)
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-ink-muted">
            Klik setiap tahapan untuk melihat masukan, rumus atau parameter teknis, keluaran, serta lokasi kode sumber yang mengeksekusinya.
          </p>
        </div>

        <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-6">
          {PIPELINE_STAGES.map((stage) => {
            const active = stage.id === activeStage.id;
            return (
              <button
                key={stage.id}
                type="button"
                onClick={() => setSelectedStageId(stage.id)}
                className={`rounded-md border p-3 text-left transition-colors ${
                  active
                    ? 'border-accent bg-accent-soft text-accent'
                    : 'border-border bg-surface-subtle text-ink-secondary hover:border-border-strong hover:bg-surface-muted hover:text-ink'
                }`}
              >
                <div className="font-measure text-[11px] font-bold opacity-80">
                  TAHAP {stage.stepNumber}
                </div>
                <div className="mt-0.5 text-xs font-bold leading-snug">{stage.shortLabel}</div>
              </button>
            );
          })}
        </div>

        <div
          data-testid="pipeline-stage-detail"
          className="mt-4 rounded-lg border border-border bg-surface-subtle p-4"
        >
          <div className="flex flex-col gap-1 border-b border-border pb-3 sm:flex-row sm:items-center sm:justify-between">
            <h3 className="text-sm font-bold text-ink">
              Tahap {activeStage.stepNumber}: {activeStage.title}
            </h3>
            <span className="font-measure text-[11px] font-medium text-accent">
              {activeStage.sourceFiles}
            </span>
          </div>

          <div className="mt-3 grid gap-3 md:grid-cols-2">
            <div className="rounded-md border border-border bg-surface p-3">
              <div className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                Masukan
              </div>
              <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                {activeStage.inputText}
              </p>
            </div>

            <div className="rounded-md border border-border bg-surface p-3">
              <div className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                Keluaran
              </div>
              <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                {activeStage.outputText}
              </p>
            </div>
          </div>

          <div className="mt-3 rounded-md border border-border bg-surface p-3">
            <div className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">
              Proses Teknis
            </div>
            <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
              {activeStage.processText}
            </p>
            <div className="font-measure mt-2 rounded border border-border bg-surface-muted px-2.5 py-1.5 text-[11px] text-ink">
              {activeStage.formulaOrParams}
            </div>
          </div>

          <div className="mt-3 rounded-md border border-accent-border bg-accent-soft/60 p-3">
            <div className="text-[11px] font-bold uppercase tracking-wide text-accent">
              Alasan Desain untuk PDTT
            </div>
            <p className="mt-1 text-xs leading-relaxed text-ink">{activeStage.rationale}</p>
          </div>
        </div>
      </section>

      {/* 4. Peta API v1 dan Desain 3 Koleksi NoSQL */}
      <section id="sec-api-nosql" className="scroll-mt-20 grid gap-6 lg:grid-cols-12">
        <div className="rounded-lg border border-border bg-surface p-5 shadow-2xs lg:col-span-7">
          <h2 className="text-base font-bold text-ink">Peta Endpoint REST API v1 (FastAPI)</h2>
          <p className="mt-0.5 text-xs text-ink-muted">
            Seluruh antarmuka web mengakses backend melalui jalur terpadu <span className="font-measure">/api/v1</span>.
          </p>

          <div className="mt-3 overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-border text-[11px] uppercase text-ink-muted">
                  <th className="py-2 pr-3 font-semibold">Metode</th>
                  <th className="py-2 pr-3 font-semibold">Jalur Endpoint</th>
                  <th className="py-2 font-semibold">Fungsi Operasional</th>
                </tr>
              </thead>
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

        <div className="rounded-lg border border-border bg-surface p-5 shadow-2xs lg:col-span-5">
          <h2 className="text-base font-bold text-ink">Desain 3 Koleksi NoSQL MongoDB</h2>
          <p className="mt-0.5 text-xs text-ink-muted">
            Struktur dokumen dan indeks untuk analitik lokasi serta profil kebisingan 24 jam.
          </p>

          <div className="mt-3 space-y-3">
            {NOSQL_COLLECTIONS.map((col) => (
              <div
                key={col.name}
                className="rounded-md border border-border bg-surface-subtle p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-measure text-xs font-bold text-accent">{col.name}</span>
                  <span className="text-[11px] font-medium text-ink-muted">{col.countNote}</span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-ink-secondary">{col.role}</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {col.fields.map((field) => (
                    <span
                      key={field}
                      className="font-measure rounded border border-border bg-surface px-1.5 py-0.5 text-[10px] text-ink"
                    >
                      {field}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 5. CTA Uji Coba Langsung */}
      <section className="flex flex-col justify-between gap-4 rounded-lg border border-accent-border bg-accent-soft/50 p-5 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-sm font-bold text-ink">Uji Langsung Pipeline Sistem</h2>
          <p className="mt-0.5 text-xs text-ink-secondary">
            Coba unggah berkas rekaman audio lapangan untuk menguji klasifikasi dan dB(A) secara langsung, atau tinjau rincian metrik model.
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={onNavigateAnalyze}
            className="inline-flex items-center gap-1.5 rounded-md bg-accent px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-accent-hover"
          >
            <Activity className="h-3.5 w-3.5" />
            Uji Unggah Audio Sekarang
            <ArrowRight className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={onNavigateModels}
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-3.5 py-2 text-xs font-semibold text-ink transition-colors hover:border-border-strong hover:bg-surface-muted"
          >
            <Cpu className="h-3.5 w-3.5 text-accent" />
            Lihat Perbandingan Model
          </button>
        </div>
      </section>
    </div>
  );
}
