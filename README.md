# SiBising Kota: Sistem Klasifikasi dan Pemantauan Kebisingan Kota

**Kasus 6 Pengolahan Data Tidak Terstruktur (PDTT)**  
**Institusi:** Program Studi S1 Sistem Informasi, Fakultas Informatika dan Komputer, Institut Teknologi dan Bisnis (ITB) STIKOM Bali  
**Dosen Pengampu:** Putu Adi Guna Permana, S.Kom., M.Kom.  
**Tim Penyusun:** Kelvin Triansyah (`230030451`), Sultan Ahmad Nizar (`230030604`), Hendro Utomo (`230030508`)  
**Repositori:** [https://github.com/kelvintri/pdtt](https://github.com/kelvintri/pdtt)

**SiBising Kota** adalah sistem pemantauan dan klasifikasi sumber kebisingan perkotaan menyeluruh (*end-to-end*) untuk mendukung pengawasan ketertiban dan baku mutu lingkungan oleh **Satpol PP** dan **Dinas Lingkungan Hidup (DLH)**. Sistem ini memadukan pemodelan kecerdasan buatan pada audio tidak terstruktur (**2D-CNN + SpecAugment** pada *Mel-Spectrogram* serta **Random Forest** dan **SVM-RBF** pada MFCC 244 dimensi), estimasi tingkat tekanan suara terbobot-A ($L_{eq}$ dB(A)) sesuai standar **IEC 61672-1**, dan evaluasi kepatuhan terhadap **KepmenLH No. 48 Tahun 1996** (`70.0 dB(A)` untuk kawasan pasar, terminal, dan kawasan wisata). Seluruh hasil analisis disimpan dalam basis data dokumen **NoSQL MongoDB** (dengan cadangan persisten `mongomock` berbasis JSON), dilayani melalui antarmuka pemrograman REST **FastAPI**, serta disajikan pada aplikasi web **React, TypeScript, dan Recharts**.

---

## Arsitektur dan Tampilan Aplikasi

![Arsitektur Sistem SiBising Kota](reports/figures/fig08_system_architecture.png)

| Dasbor Pemantauan Lokasi (24 Jam dan Baku Mutu) | Modul Unggah dan Analisis Sumber Suara |
|---|---|
| ![Dasbor SiBising Kota](docs/screenshots/01_dashboard_overview.png) | ![Unggah dan Analisis Audio](docs/screenshots/03_upload_analysis_result.png) |

---

## Ringkasan Dataset dan Protokol Evaluasi

1. **Korpus Pelatihan dan Uji Standar: UrbanSound8K (6 Kelas Target, 5.355 Klip):**
   - Kelas target mencakup `car_horn` (*Klakson Kendaraan*, 429 klip), `siren` (*Sirene Darurat*, 929 klip), `engine_idling` (*Mesin Kendaraan*, 997 klip), `street_music` (*Musik Jalanan*, 1.000 klip), `jackhammer` (*Alat Berat / Konstruksi*, 1.000 klip), dan `children_playing` (*Keramaian / Pengunjung*, 1.000 klip).
   - **Protokol Bebas Kebocoran (*Leak-Free Fold Split*):** Data pelatihan menggunakan Fold 1–7 (`3.892` klip), validasi menggunakan Fold 8 (`473` klip), dan pengujian menggunakan Fold 9–10 (`990` klip). Tiga potongan duplikat `fsID=106905` pada Fold 8 dikeluarkan agar tumpang tindih `fsID` antarhimpunan bernilai **0**.
2. **Korpus Uji Lapangan dan Pengisian Awal Aplikasi: 60 Klip Nyata (5,0 detik pada 22.050 Hz Mono):**
   - Seluruh klip dihimpun dari **ESC-50** dan **Wikimedia Commons** berlisensi terbuka (CC0, Public Domain, CC BY, dan CC BY-SA), dengan riwayat asal-usul sumber lengkap pada [`data/sources_manifest.json`](data/sources_manifest.json).
   - Klip terdistribusi merata di tiga zona (20 klip per zona) dan enam titik pantau (10 klip per lokasi): `pasar-besar` dan `pasar-baru` (zona `pasar`), `terminal-induk` dan `terminal-kota` (zona `terminal`), serta `wisata-alun-alun` dan `wisata-pantai` (zona `kawasan_wisata`).
   - Penambahan rekaman ponsel lapangan dapat mengikuti panduan pada [`data/field_recordings/README_REKAM_PONSEL.md`](data/field_recordings/README_REKAM_PONSEL.md) dan skrip [`scripts/ingest_phone_recordings.py`](scripts/ingest_phone_recordings.py).

---

## Hasil Uji Tolok Ukur Model (Metrik Empiris Nyata)

Seluruh evaluasi dijalankan melalui `python -m ml.evaluate` dan hasilnya tersimpan pada [`reports/metrics/model_comparison.json`](reports/metrics/model_comparison.json).

| Model dan Representasi Fitur | Val F8 Akurasi / F1 | Uji F9–10 Akurasi | Uji F9–10 Macro-F1 | Lapangan (60 Klip) Akurasi | Lapangan Macro-F1 | Latensi (ms/klip) | Ukuran Model |
|---|---:|---:|---:|---:|---:|---:|---:|
| **Random Forest** (MFCC 244 dimensi) | 73.15% / 72.35% | 85.45% | 85.24% | 60.00% | 59.52% | 50.18 ms | 14.63 MB |
| **SVM (RBF)** (MFCC 244 dimensi + Scaler) | **80.34% / 80.92%** | **87.37%** | **87.61%** | 58.33% | 58.50% | 15.14 ms | 4.33 MB |
| **2D-CNN + SpecAugment** (Mel 128×173) | 79.49% / 79.65% | 81.41% | 82.06% | **70.00%** | **63.87%** | **8.37 ms** | **1.63 MB** |

> **Temuan Kunci:** Pada domain terstandardisasi *UrbanSound8K* (Folds 9–10), **SVM-RBF** meraih akurasi internal korpus tertinggi (`87.37%`). Namun, ketika diuji menghadapi pergeseran domain (*domain-shift*) pada 60 rekaman lapangan nyata, **2D-CNN + SpecAugment** terbukti paling tangguh (`70.00%` berbanding `58.33%` pada SVM dan `60.00%` pada RF). Model ini juga mencatat latensi penyimpulan tercepat (`8.37 ms/klip`) dengan ukuran berkas terkecil (`1.63 MB`) sehingga ditetapkan sebagai model aktif produksi (`active_model = "cnn"`).

### Ringkasan Hasil Pemantauan 6 Lokasi (Pengisian Awal NoSQL, 60 Klip)

- **Agregat Kota:** Rata-rata kebisingan tercatat sebesar `69.53 dB(A)` dengan puncak tertinggi `87.92 dB(A)`. Sebanyak **29 klip (`48.33%`)** berstatus **BISING** ($> 70.0\text{ dB(A)}$) dan **31 klip** berstatus **NORMAL**, dengan jam paling bising global pada pukul **`20:00`** dan sumber suara dominan global **`Musik Jalanan`**.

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
├── backend/                  # Layanan REST FastAPI v1, NoSQL MongoDB/mongomock, dan pengisian awal
│   ├── app/                  # main.py, db.py, schemas.py, inference.py, audio_utils.py, routes.py
│   ├── seed_field_data.py    # Skrip pengisian awal 60 klip lapangan melalui alur CNN dan dB(A)
│   └── openapi.json          # Ekspor spesifikasi OpenAPI
├── data/                     # Metadata US8K, 60 rekaman lapangan WAV, dan sources_manifest.json
├── deliverables/             # Luaran akhir (PDF Laporan, Artikel, Salindia PPTX/PDF, Notebook)
├── docs/
│   ├── shared/               # metadata.tex, references.bib, results_macros.tex, sync_results.py
│   ├── proposal/             # Sumber XeLaTeX Proposal Proyek (3 anggota, 270 klip rencana)
│   ├── laporan/              # Sumber XeLaTeX Laporan Akhir
│   ├── artikel/              # Sumber XeLaTeX Artikel Ilmiah (2-kolom IEEE/SINTA)
│   ├── slides/               # Pembangun salindia PPTX dan PDF 16:9 (build_slides.py)
│   └── screenshots/          # 5 tangkapan layar aplikasi web (1440 x 900 piksel)
├── frontend/                 # Aplikasi web React, TypeScript, Tailwind CSS v4, dan Recharts
├── ml/                       # config.py, features.py, download_data.py, prepare_field_data.py,
│                             # train_classical.py, train_cnn.py, evaluate.py, generate_figures.py
├── models/                   # rf_mfcc.joblib, svm_mfcc.joblib, cnn_melspec.pt, label_map.json
├── notebooks/                # Klasifikasi_Kebisingan_Kota_Colab.ipynb
├── reports/
│   ├── metrics/              # model_comparison.json dan ringkasan pelatihan
│   ├── figures/              # fig01..fig08 (PNG 300 DPI berlabel bahasa Indonesia)
│   └── VERIFICATION_REPORT.md
├── scripts/                  # ingest_phone_recordings.py (ingesti audio ponsel lapangan)
├── tests/                    # Suite pengujian Pytest dan E2E peramban Playwright
├── docker-compose.yml        # Orkestrasi MongoDB 7 dan peladen FastAPI
└── requirements.txt          # Dependensi Python (PyTorch CUDA, librosa, FastAPI, dan lainnya)
```

---

## Panduan Menjalankan Proyek (Windows PowerShell)

### 1. Penyiapan Lingkungan Python dan Node.js

```powershell
# Buat virtual environment dan pasang dependensi Python
uv venv --python 3.13 .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt

# Pasang dependensi Frontend
cd frontend; npm install; cd ..
```

### 2. Akuisisi Data, Pelatihan Model, dan Evaluasi ML

```powershell
# Unduh UrbanSound8K (6 kelas) dan 60 klip lapangan terbuka
.\.venv\Scripts\python.exe -m ml.download_data
.\.venv\Scripts\python.exe -m ml.prepare_field_data

# Latih model klasik (RF dan SVM) serta 2D-CNN (CUDA)
.\.venv\Scripts\python.exe -m ml.train_classical
.\.venv\Scripts\python.exe -m ml.train_cnn

# Jalankan evaluasi terpadu dan buat 8 grafik 300 DPI
.\.venv\Scripts\python.exe -m ml.evaluate
.\.venv\Scripts\python.exe -m ml.generate_figures
```

### 3. Menjalankan Peladen FastAPI, NoSQL, dan Antarmuka Web

```powershell
# Isi awal 60 rekaman lapangan ke penyimpanan NoSQL dan ekspor OpenAPI
.\.venv\Scripts\python.exe backend\seed_field_data.py

# Jalankan peladen FastAPI (http://127.0.0.1:8000/docs)
.\.venv\Scripts\python.exe -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000

# Pada terminal terpisah: jalankan antarmuka React (http://127.0.0.1:5173)
cd frontend; npm run dev
```

Untuk lingkungan produksi menggunakan **MongoDB 7** melalui Docker:

```powershell
docker compose up -d --build
```

### 4. Pengujian Otomatis (Pytest dan Peramban E2E)

```powershell
.\.venv\Scripts\pytest.exe tests/ -v
node tests/test_e2e_browser.mjs
```

Hasil verifikasi terakhir mencatat seluruh **`14/14` pengujian `pytest` lolos** (`12.95 s`, mencakup `test_data_and_features.py`, `test_models.py`, `test_api_nosql.py`, dan `test_notebook.py`), sedangkan **`node tests/test_e2e_browser.mjs` lulus (`E2E_PASS`)** dengan `0` galat konsol ataupun galat jaringan.

### 5. Kompilasi Dokumen Akademik dan Salindia Presentasi

```powershell
# Sinkronkan metrik nyata ke makro LaTeX
.\.venv\Scripts\python.exe docs\shared\sync_results.py

# Kompilasi Proposal, Laporan Akhir, dan Artikel Ilmiah (memerlukan MiKTeX XeLaTeX dan Times New Roman)
cd docs\proposal; xelatex main.tex; bibtex main; xelatex main.tex; xelatex main.tex; cd ..\..
cd docs\laporan; xelatex main.tex; bibtex main; xelatex main.tex; xelatex main.tex; cd ..\..
cd docs\artikel; xelatex main.tex; bibtex main; xelatex main.tex; xelatex main.tex; cd ..\..

# Bangun salindia PPTX dan PDF 16:9 via Google Chrome
.\.venv\Scripts\python.exe docs\slides\build_slides.py
```

---

## Daftar Luaran Proyek (`deliverables/`)

| Berkas Luaran | Format | Keterangan |
|---|---|---|
| [`deliverables/Proposal_Proyek_Kasus6_Kebisingan_Kota.pdf`](deliverables/Proposal_Proyek_Kasus6_Kebisingan_Kota.pdf) | PDF (7 halaman, Times New Roman 12 pt, spasi 1,15) | Proposal proyek kelompok (3 anggota) beserta lembar log lapangan |
| [`deliverables/Laporan_Akhir_Kasus6_Kebisingan_Kota.pdf`](deliverables/Laporan_Akhir_Kasus6_Kebisingan_Kota.pdf) | PDF (23 halaman, Times New Roman 12 pt, spasi 1,15) | Laporan akhir lengkap 9 bab dan Daftar Pustaka |
| [`deliverables/Artikel_Ilmiah_Kasus6_Kebisingan_Kota.pdf`](deliverables/Artikel_Ilmiah_Kasus6_Kebisingan_Kota.pdf) | PDF (9 halaman, 2 kolom IEEE/SINTA) | Artikel ilmiah berbahasa Indonesia dan Inggris siap publikasi |
| [`deliverables/Slide_Presentasi_Kasus6_Kebisingan_Kota.pptx`](deliverables/Slide_Presentasi_Kasus6_Kebisingan_Kota.pptx) | PPTX (14 salindia, 16:9) | Dek presentasi lengkap beserta catatan pembicara |
| [`deliverables/Slide_Presentasi_Kasus6_Kebisingan_Kota.pdf`](deliverables/Slide_Presentasi_Kasus6_Kebisingan_Kota.pdf) | PDF (14 halaman, 16:9) | Versi PDF yang identik dengan berkas PPTX |
| [`deliverables/Klasifikasi_Kebisingan_Kota_Colab.ipynb`](deliverables/Klasifikasi_Kebisingan_Kota_Colab.ipynb) | Jupyter Notebook | Notebook eksperimen terverifikasi tanpa galat |

---

## Regulasi dan Referensi Kunci

- **KepmenLH No. 48 Tahun 1996** (*KEP-48/MENLH/11/1996*): Baku Tingkat Kebisingan untuk kawasan perdagangan dan jasa (70 dB(A)) serta kawasan rekreasi (70 dB(A)).
- **IEC 61672-1:2013**: Spesifikasi filter pembobotan frekuensi A untuk *Sound Level Meter*.
- **UrbanSound8K** (Salamon dkk., ACM MM 2014), **ESC-50** dan **CNN** (Piczak, 2015), **MFCC** (Davis dan Mermelstein, 1980), **SpecAugment** (Park dkk., 2019), serta **WHO Environmental Noise Guidelines** (2018).
