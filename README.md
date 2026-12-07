# SiBising Kota — Sistem Klasifikasi dan Pemantauan Kebisingan Kota

**Kasus 6 Pengolahan Data Tidak Terstruktur (PDTT)**  
**Repositori:** [https://github.com/kelvintri/pdtt-urban-noise-classification](https://github.com/kelvintri/pdtt-urban-noise-classification)

**SiBising Kota** adalah sistem pemantauan dan klasifikasi sumber kebisingan perkotaan *end-to-end* untuk mendukung pengawasan ketertiban dan baku mutu lingkungan oleh **Satpol PP** dan **Dinas Lingkungan Hidup (DLH)**. Sistem menggabungkan pemodelan kecerdasan buatan pada audio tidak terstruktur (**2D-CNN + SpecAugment** pada *Mel-Spectrogram* vs **Random Forest** & **SVM-RBF** pada *MFCC 244-dimensi*), estimasi tingkat tekanan suara terbobot-A ($L_{eq}$ dB(A)) sesuai standar **IEC 61672-1**, evaluasi kepatuhan terhadap **KepmenLH No. 48 Tahun 1996** (`70.0 dB(A)` untuk kawasan *Pasar*, *Terminal*, dan *Kawasan Wisata*), basis data dokumen **NoSQL MongoDB** (dengan *fallback* `mongomock` persisten berbasis JSON), REST API **FastAPI**, serta aplikasi web **React + TypeScript + Recharts**.

---

## Arsitektur & Tampilan Aplikasi

![Arsitektur Sistem SiBising Kota](reports/figures/fig08_system_architecture.png)

| Dasbor Pemantauan Lokasi (24 Jam & Baku Mutu) | Modul Unggah Audio & Analisis Sumber Suara |
|---|---|
| ![Dashboard SiBising Kota](docs/screenshots/01_dashboard_overview.png) | ![Upload & Analisis Audio](docs/screenshots/03_upload_analysis_result.png) |

---

## Ringkasan Dataset & Protokol Evaluasi

1. **Korpus Pelatihan & Uji Standar — UrbanSound8K (6 Kelas Target, 5.355 klip):**
   - Kelas target: `car_horn` (*Klakson Kendaraan*, 429), `siren` (*Sirene Darurat*, 929), `engine_idling` (*Mesin Kendaraan*, 997), `street_music` (*Musik Jalanan*, 1.000), `jackhammer` (*Alat Berat / Konstruksi*, 1.000), `children_playing` (*Keramaian / Pengunjung*, 1.000).
   - **Protokol Bebas Kebocoran (*Leak-Free Fold Split*):** **Train** = Fold 1–7 (`3.892` klip), **Validation** = Fold 8 (`473` klip), **Test** = Fold 9–10 (`990` klip), dengan pengecualian 3 potongan duplikat `fsID=106905` di Fold 8 sehingga tumpang tindih `fsID` antar himpunan bernilai **0**.
2. **Korpus Uji Lapangan & Seeding Aplikasi — 60 Klip Nyata (5,0 detik @ 22.050 Hz Mono):**
   - Dihimpun dari **ESC-50** dan **Wikimedia Commons** (berlisensi CC0/Public Domain/CC BY/CC BY-SA; provenance lengkap pada [`data/sources_manifest.json`](data/sources_manifest.json)).
   - Terdistribusi merata pada 3 zona (20 klip/zona) dan 6 titik pantau (10 klip/lokasi): `pasar-besar`, `pasar-baru` (`pasar`), `terminal-induk`, `terminal-kota` (`terminal`), `wisata-alun-alun`, `wisata-pantai` (`kawasan_wisata`).
   - Penambahan rekaman ponsel lapangan mahasiswa dapat dilakukan mengikuti panduan di [`data/field_recordings/README_REKAM_PONSEL.md`](data/field_recordings/README_REKAM_PONSEL.md) dan skrip [`scripts/ingest_phone_recordings.py`](scripts/ingest_phone_recordings.py).

---

## Hasil Benchmark Model (Real Empirical Metrics)

Seluruh evaluasi dijalankan melalui `python -m ml.evaluate` dan disimpan di [`reports/metrics/model_comparison.json`](reports/metrics/model_comparison.json):

| Model & Representasi Fitur | Val F8 Acc / F1 | Test F9–10 Acc | Test F9–10 Macro-F1 | Field 60-Clip Acc | Field Macro-F1 | Latensi (ms/klip) | Ukuran Model |
|---|---:|---:|---:|---:|---:|---:|---:|
| **Random Forest** (MFCC 244-d) | 73.15% / 72.35% | 85.45% | 85.24% | 60.00% | 59.52% | 50.18 ms | 14.63 MB |
| **SVM (RBF)** (MFCC 244-d + Scaler) | **80.34% / 80.92%** | **87.37%** | **87.61%** | 58.33% | 58.50% | 15.14 ms | 4.33 MB |
| **2D-CNN + SpecAugment** (Mel 128×173) | 79.49% / 79.65% | 81.41% | 82.06% | **70.00%** | **63.87%** | **8.37 ms** | **1.63 MB** |

> **Temuan Kunci:** Pada domain terstandardisasi *UrbanSound8K* (Folds 9–10), **SVM-RBF** unggul dalam akurasi dalam-domain (`87.37%`). Namun pada uji pergeseran domain (*domain-shift*) 60 rekaman lapangan nyata, **2D-CNN + SpecAugment** terbukti paling tangguh (`70.00%` vs `58.33%` SVM dan `60.00%` RF), sekaligus memiliki latensi inferensi tercepat (`8.37 ms/klip`) dan ukuran artefak terkecil (`1.63 MB`), sehingga ditetapkan sebagai model aktif produksi (`active_model = "cnn"`).

### Ringkasan Hasil Pemantauan 6 Lokasi (NoSQL Seed, 60 Klip)

- **Agregat Kota:** Rata-rata `69.53 dB(A)`, puncak tertinggi `87.92 dB(A)`, **29 klip (`48.33%`) BISING** ($> 70.0\text{ dB(A)}$) dan **31 klip NORMAL**, jam paling bising global **`20:00`**, sumber suara dominan global **`Musik Jalanan`**.

| Lokasi (`location_id`) | Zona | Rata-rata dB(A) | Puncak dB(A) | Jam Paling Bising | Sumber Dominan | Kejadian Bising |
|---|---|---:|---:|---|---|---:|
| Pasar Besar (`pasar-besar`) | Pasar | 67.52 | 83.30 | 09:00 | Musik Jalanan | 3 / 10 |
| Pasar Baru (`pasar-baru`) | Pasar | 70.25 | 86.69 | 10:00 | Keramaian / Pengunjung | 5 / 10 |
| Terminal Induk (`terminal-induk`) | Terminal | 71.01 | 87.91 | 08:00 | Mesin Kendaraan | 6 / 10 |
| Terminal Kota (`terminal-kota`) | Terminal | 70.40 | 87.38 | 16:00 | Musik Jalanan | 5 / 10 |
| Wisata Alun-Alun (`wisata-alun-alun`) | Kawasan Wisata | 69.27 | 87.92 | 20:00 | Musik Jalanan | 6 / 10 |
| Wisata Pantai (`wisata-pantai`) | Kawasan Wisata | 68.76 | 82.54 | 19:00 | Klakson Kendaraan | 4 / 10 |

---

## Struktur Direktori Proyek

```text
pdtt/
├── backend/                  # FastAPI REST API v1, MongoDB/mongomock NoSQL, & seeding
│   ├── app/                  # main.py, db.py, schemas.py, inference.py, audio_utils.py, routes.py
│   ├── seed_field_data.py    # Seeding 60 klip lapangan melalui pipeline CNN + dB(A)
│   └── openapi.json          # Ekspor spesifikasi OpenAPI
├── data/                     # Metadata US8K, 60 rekaman lapangan WAV, & sources_manifest.json
├── deliverables/             # Paket luaran final (PDF Laporan, Artikel, Slides PPTX/PDF, Notebook)
├── docs/
│   ├── shared/               # metadata.tex, references.bib, results_macros.tex, sync_results.py
│   ├── laporan/              # Sumber XeLaTeX Laporan Akhir
│   ├── artikel/              # Sumber XeLaTeX Artikel Ilmiah (2-kolom IEEE/SINTA)
│   ├── slides/               # Generator PPTX + 16:9 PDF (build_slides.py)
│   └── screenshots/          # 5 tangkapan layar aplikasi web (1440x900)
├── frontend/                 # Aplikasi web React + TypeScript + Tailwind CSS v4 + Recharts
├── ml/                       # config.py, features.py, download_data.py, prepare_field_data.py,
│                             # train_classical.py, train_cnn.py, evaluate.py, generate_figures.py
├── models/                   # rf_mfcc.joblib, svm_mfcc.joblib, cnn_melspec.pt, label_map.json
├── notebooks/                # Klasifikasi_Kebisingan_Kota_Colab.ipynb
├── reports/
│   ├── metrics/              # model_comparison.json & ringkasan pelatihan
│   ├── figures/              # fig01..fig08 (PNG 300 DPI berlabel Bahasa Indonesia)
│   └── VERIFICATION_REPORT.md
├── scripts/                  # ingest_phone_recordings.py (ingesti audio ponsel lapangan)
├── tests/                    # Suite pengujian Pytest & Playwright E2E browser
├── docker-compose.yml        # Orkestrasi MongoDB 7 + FastAPI Backend
└── requirements.txt          # Dependensi Python (PyTorch CUDA, librosa, FastAPI, dll.)
```

---

## Panduan Menjalankan Proyek (Windows PowerShell)

### 1. Penyiapan Lingkungan Python & Node.js

```powershell
# Buat virtual environment dan pasang dependensi Python
uv venv --python 3.13 .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt

# Pasang dependensi Frontend
cd frontend; npm install; cd ..
```

### 2. Akuisisi Data, Pelatihan Model, & Evaluasi ML

```powershell
# Unduh UrbanSound8K (6 kelas) dan 60 klip lapangan terbuka
.\.venv\Scripts\python.exe -m ml.download_data
.\.venv\Scripts\python.exe -m ml.prepare_field_data

# Latih model klasik (RF & SVM) dan 2D-CNN (CUDA)
.\.venv\Scripts\python.exe -m ml.train_classical
.\.venv\Scripts\python.exe -m ml.train_cnn

# Evaluasi terpadu, generate 8 grafik 300 DPI, dan eksekusi notebook
.\.venv\Scripts\python.exe -m ml.evaluate
.\.venv\Scripts\python.exe -m ml.generate_figures
```

### 3. Menjalankan Backend FastAPI, NoSQL, & Frontend Web

```powershell
# Seed 60 rekaman lapangan ke penyimpanan NoSQL & ekspor OpenAPI
.\.venv\Scripts\python.exe backend\seed_field_data.py

# Jalankan Backend FastAPI (http://127.0.0.1:8000/docs)
.\.venv\Scripts\python.exe -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000

# Pada terminal terpisah: jalankan Frontend React (http://127.0.0.1:5173)
cd frontend; npm run dev
```

Untuk lingkungan produksi dengan **MongoDB 7** via Docker:

```powershell
docker compose up -d --build
```

### 4. Pengujian Otomatis (Pytest & Browser E2E)

```powershell
.\.venv\Scripts\pytest.exe tests/ -v
node tests/test_e2e_browser.mjs
```

Hasil verifikasi terakhir: **`14/14` pengujian `pytest` lolos** (`12.95s`, mencakup `test_data_and_features.py`, `test_models.py`, `test_api_nosql.py`, dan `test_notebook.py`) serta **`node tests/test_e2e_browser.mjs` lulus (`E2E_PASS`)** dengan `0` galat konsol/jaringan.

### 5. Kompilasi Dokumen Akademik & Slide Presentasi

```powershell
# Sinkronisasi metrik nyata ke makro LaTeX
.\.venv\Scripts\python.exe docs\shared\sync_results.py

# Kompilasi Laporan Akhir & Artikel Ilmiah (memerlukan MiKTeX XeLaTeX + Times New Roman)
cd docs\laporan; xelatex main.tex; bibtex main; xelatex main.tex; xelatex main.tex; cd ..\..
cd docs\artikel; xelatex main.tex; bibtex main; xelatex main.tex; xelatex main.tex; cd ..\..

# Bangun Slide PPTX & 16:9 PDF via Google Chrome
.\.venv\Scripts\python.exe docs\slides\build_slides.py
```

---

## Daftar Deliverables (`deliverables/`)

| Berkas Deliverable | Format | Keterangan |
|---|---|---|
| [`deliverables/Laporan_Akhir_Kasus6_Kebisingan_Kota.pdf`](deliverables/Laporan_Akhir_Kasus6_Kebisingan_Kota.pdf) | PDF (23 halaman, Times New Roman 12pt, 1.15) | Laporan akhir lengkap 9 bab + Daftar Pustaka |
| [`deliverables/Artikel_Ilmiah_Kasus6_Kebisingan_Kota.pdf`](deliverables/Artikel_Ilmiah_Kasus6_Kebisingan_Kota.pdf) | PDF (9 halaman, 2-kolom IEEE/SINTA) | Artikel ilmiah ID+EN siap publikasi |
| [`deliverables/Slide_Presentasi_Kasus6_Kebisingan_Kota.pptx`](deliverables/Slide_Presentasi_Kasus6_Kebisingan_Kota.pptx) | PPTX (14 slide, 16:9) | Dek presentasi lengkap beserta *speaker notes* |
| [`deliverables/Slide_Presentasi_Kasus6_Kebisingan_Kota.pdf`](deliverables/Slide_Presentasi_Kasus6_Kebisingan_Kota.pdf) | PDF (14 halaman, 16:9) | Versi PDF yang identik dengan PPTX |
| [`deliverables/Klasifikasi_Kebisingan_Kota_Colab.ipynb`](deliverables/Klasifikasi_Kebisingan_Kota_Colab.ipynb) | Jupyter Notebook | Notebook eksperimen terverifikasi tanpa galat |

---

## Regulasi & Referensi Kunci

- **KepmenLH No. 48 Tahun 1996** (*KEP-48/MENLH/11/1996*): Baku Tingkat Kebisingan untuk Perdagangan & Jasa (70 dB(A)) dan Rekreasi (70 dB(A)).
- **IEC 61672-1:2013**: Spesifikasi filter pembobotan frekuensi A untuk *Sound Level Meter*.
- **UrbanSound8K** (Salamon et al., ACM MM 2014), **ESC-50** & **CNN** (Piczak, 2015), **MFCC** (Davis & Mermelstein, 1980), **SpecAugment** (Park et al., 2019), **WHO Environmental Noise Guidelines** (2018).
