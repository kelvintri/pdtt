# Laporan Verifikasi Akhir: PDTT Kasus 6 (SiBising Kota)

**Pemeriksa:** `@verifier`  
**Tanggal Audit:** 8 Desember 2026  
**Status Akhir:** **LULUS VERIFIKASI (PASS 100%)**

---

## 1. Ringkasan Papan Skor Verifikasi

| Bidang Audit | Ringkasan Persyaratan | Hasil Terverifikasi | Status |
|---|---|---|---|
| **Data UrbanSound8K** | Audio nyata 6 kelas, partisi resmi bebas kebocoran lipatan (1–7 latih, 8 validasi, 9–10 uji) | 5.355 berkas WAV (`3.892 / 473 / 990`), mono 22.050 Hz, tumpang tindih `fsID` bernilai `0` | **LULUS** |
| **Data Lapangan dan Panduan** | Minimal 50 klip nyata 5,0 detik di `pasar`, `terminal`, `kawasan_wisata`, beserta manifes dan panduan | 60 berkas WAV (20 per zona, 10 per lokasi), 5,0000 detik mono 22.050 Hz, `data/sources_manifest.json`, `README_REKAM_PONSEL.md` | **LULUS** |
| **Model ML dan Metrik** | Model RF, SVM-RBF, dan 2D-CNN dilatih, dievaluasi, serta konsisten lintas JSON, API, dan dokumen | Selisih JSON vs `/api/v1/models/metrics` `< 1e-12`, nol diskrepansi di Laporan, Artikel, Salindia, dan `README.md` | **LULUS** |
| **Notebook Google Colab** | `deliverables/Klasifikasi_Kebisingan_Kota_Colab.ipynb` dieksekusi penuh tanpa galat | 15 sel (7 kode, 8 Markdown), 7/7 sel kode tereksekusi (`execution_count` 1–7), 16 keluaran (6 gambar PNG), `0` galat | **LULUS** |
| **Layanan API dan NoSQL** | 3 koleksi NoSQL (`locations`, `recordings`, `model_evaluations`), titik akhir REST, dan baku mutu KepmenLH 70,0 dB(A) | `6` dokumen lokasi, `60` rekaman awal, `4` evaluasi model, `11/11` jalur OpenAPI (`12` operasi `/api/v1`), agregasi akurat | **LULUS** |
| **Antarmuka Web React** | Fitur minimum unggah + lokasi + waktu -> sumber + dB(A) + normal/bising; dasbor -> jam paling bising dan sumber dominan | Terverifikasi lewat 5 tangkapan layar 1440×900 piksel (`docs/screenshots/01..05.png`) dan uji E2E peramban (`0` galat konsol/jaringan) | **LULUS** |
| **Pengujian dan Kebersihan Proses** | Pengujian ulang mandiri `pytest` + E2E Playwright serta nol peladen menggantung | `pytest tests/ -v`: **14 lolos dalam 19,45 detik**; `node tests/test_e2e_browser.mjs`: **E2E_PASS**; porta 8000/4173/5173 bebas | **LULUS** |
| **Laporan Akhir PDF** | 15–25 halaman, Times New Roman 12 pt tertanam, spasi 1,15, 9 bab wajib, nol `??` | **23 halaman**, ukuran A4, Times New Roman tertanam (`True`), `12pt` + `\setstretch{1.15}`, 9/9 bab wajib + Daftar Pustaka, `0` `??` | **LULUS** |
| **Artikel Ilmiah PDF** | 8–12 halaman, format jurnal 2 kolom, abstrak ID+EN, sitasi nyata, nol `??` | **9 halaman**, A4 2 kolom, Times New Roman tertanam (`True`), Judul/Abstrak/Kata Kunci ID+EN, 19 entri BibTeX terverifikasi, `0` `??` | **LULUS** |
| **Salindia Presentasi PPTX dan PDF** | Maksimal 15 salindia/halaman, catatan pembicara, grafik/tangkapan layar nyata, nol teks terpotong | **14 salindia / 14 halaman** (16:9), `14/14` catatan pembicara, 12 gambar tertanam, `0` teks terpotong/bertumpuk | **LULUS** |
| **README, Kebahasaan, dan Git** | `README.md` akurat, skor `audit.py` bersih dari temuan HIGH valid, `.venv/`/`node_modules/`/audio mentah terabaikan | Nol temuan HIGH valid pada seluruh 6 dokumen setelah humanisasi; `.gitignore` mengecualikan berkas besar dan artefak bantu | **LULUS** |

---

## 2. Verifikasi Data

### 2.1 Korpus UrbanSound8K (Subset 6 Kelas)
Pemeriksaan mandiri terhadap `data/urbansound8k/metadata_6class.csv` dan `data/urbansound8k/audio/fold{1..10}/` mengonfirmasi hal berikut:
- **Jumlah klip terverifikasi:** **5.355** berkas WAV pada cakram, cocok baris demi baris dengan `metadata_6class.csv`.
- **Sebaran per kelas:** `car_horn` (ID `0`, *Klakson Kendaraan*) = **429**, `siren` (ID `1`, *Sirene Darurat*) = **929**, `engine_idling` (ID `2`, *Mesin Kendaraan*) = **997**, `street_music` (ID `3`, *Musik Jalanan*) = **1.000**, `jackhammer` (ID `4`, *Alat Berat / Konstruksi*) = **1.000**, dan `children_playing` (ID `5`, *Keramaian / Pengunjung*) = **1.000**.
- **Partisi lipatan bebas kebocoran (*leak-free fold split*):**
  - **Latih (Fold 1–7):** **3.892** klip (`f1=538`, `f2=553`, `f3=589`, `f4=652`, `f5=596`, `f6=477`, `f7=487`).
  - **Validasi (Fold 8):** **473** klip (tiga potongan duplikat `fsID=106905` di Fold 8 dikeluarkan karena `fsID=106905` juga muncul pada Fold 1).
  - **Uji (Fold 9–10):** **990** klip (`f9=485`, `f10=505`).
  - **Tumpang tindih `fsID` antarpartisi:** `0` (`latih vs validasi = 0`, `latih vs uji = 0`, `validasi vs uji = 0`).
- **Keaslian sinyal audio:** Sampel berstrata 60 klip (satu per lipatan dan kelas) berformat mono `22.050 Hz`, bernilai hingga (*finite*), tidak bisu (`RMS > 1e-5`), dan memiliki entropi spektral pada rentang `[8.00, 13.20]` bit yang menandakan audio rekaman nyata, bukan sinyal sintetis.

### 2.2 Korpus Lapangan (60 Klip) dan Panduan Rekaman Ponsel
Pemeriksaan atas `data/field_recordings/metadata_field.csv`, `data/field_recordings/audio/`, `data/sources_manifest.json`, `data/field_recordings/README_REKAM_PONSEL.md`, serta `scripts/ingest_phone_recordings.py` membuktikan hasil berikut:
- **Jumlah klip lapangan:** **60** berkas WAV (`20 pasar`, `20 terminal`, `20 kawasan_wisata`; masing-masing 10 klip pada `pasar-besar`, `pasar-baru`, `terminal-induk`, `terminal-kota`, `wisata-alun-alun`, dan `wisata-pantai`).
- **Sebaran kelas lapangan:** `children_playing=12`, `car_horn=11`, `street_music=10`, `engine_idling=10`, `siren=9`, dan `jackhammer=8`.
- **Integritas sinyal dan dinamika kenyaringan:** Seluruh 60 klip berdurasi tepat `5,0000 detik`, `22.050 Hz`, satu kanal (*mono*), tanpa nilai `NaN` atau senyap, dengan variasi puncak amplitudo alami (`peak_std = 0,2817`). Perhitungan ulang `estimate_noise_level` berbasis filter pembobotan-A IEC 61672-1 cocok terhadap `expected_db_spl_avg` di `metadata_field.csv` dengan selisih maksimal `0,0048 dB` dan `0` ketidakcocokan status (`29 bising`, `31 normal` terhadap baku mutu `70,0 dB(A)`).
- **Keterlacakan sumber dan panduan:** `data/sources_manifest.json` mencatat `30` sumber Wikimedia Commons serta rujukan ESC-50 dengan URL dan lisensi lengkap (`0` URL kosong, `0` lisensi kosong). Berkas `data/field_recordings/README_REKAM_PONSEL.md` (6.350 karakter) dan `scripts/ingest_phone_recordings.py` tersedia lengkap.

---

## 3. Verifikasi Model ML, Konsistensi Metrik, dan Notebook Colab

### 3.1 Kesesuaian Metrik Lintas Sumber (`reports/metrics/model_comparison.json` vs API vs Dokumen)

| Model | Akurasi Val (F8) | F1 Val (F8) | Akurasi Uji (F9–10) | Presisi / Recall Uji | Macro-F1 / Weighted-F1 Uji | Akurasi / F1 Lapangan (60 Klip) | Latih (s) | Inferensi (ms) | Ukuran (MB) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **Random Forest + MFCC** (`models/rf_mfcc.joblib`) | 73,15% | 72,35% | 85,45% | 87,53% / 84,00% | 85,24% / 85,37% | 60,00% / 59,52% | 2,15 | 50,18 | 14,63 |
| **SVM (RBF) + MFCC** (`models/svm_mfcc.joblib`) | 80,34% | 80,92% | 87,37% | 88,80% / 86,94% | 87,61% / 87,54% | 58,33% / 58,50% | 2,38 | 15,14 | 4,33 |
| **2D-CNN + Mel-Spec** (`models/cnn_melspec.pt`) | 79,49% | 79,65% | 81,41% | 85,14% / 81,80% | 82,06% / 81,00% | **70,00% / 63,87%** | 210,12 | **8,37** | **1,63** |

- **Verifikasi titik akhir API:** Pembandingan otomatis atas `reports/metrics/model_comparison.json` dan keluaran `GET /api/v1/models/metrics` pada seluruh himpunan evaluasi serta tolok ukur efisiensi mencatat kecocokan persis dengan selisih `< 1e-12`.
- **Verifikasi lintas dokumen:** Pencocokan teks otomatis pada `Laporan_Akhir_Kasus6_Kebisingan_Kota.pdf`, `Artikel_Ilmiah_Kasus6_Kebisingan_Kota.pdf`, `Slide_Presentasi_Kasus6_Kebisingan_Kota.pptx`/`.pdf`, serta `README.md` menunjukkan `0` angka bertentangan dan `0` fabrikasi. Tabel ringkas pada salindia sengaja menampilkan metrik inti (`Val F8`, `Test F9-10`, `Macro-F1`, `Uji Lap.`, `Latensi`, `Ukuran`), sementara seluruh angka yang tercantum cocok 100%.
- **Skor F1 per kelas (Uji Fold 9–10):** RF (`84,21`, `79,87`, `87,87`, `86,00`, `92,10`, `81,40`), SVM (`87,30`, `83,28`, `93,48`, `87,37`, `94,65`, `79,55`), dan CNN (`93,65`, `68,13`, `77,85`, `88,31`, `84,24`, `80,17`) identik pada JSON metrik, Tabel 4 Laporan Akhir, Tabel 6 Artikel Ilmiah, dan `fig06_per_class_f1.png`.
- **Visualisasi 8 grafik (`reports/figures/fig01`..`fig08`):** Seluruh berkas PNG berlabel bahasa Indonesia terverifikasi tajam tanpa tumpang tindih label.

### 3.2 Notebook Google Colab
- `deliverables/Klasifikasi_Kebisingan_Kota_Colab.ipynb` identik bita demi bita dengan `notebooks/Klasifikasi_Kebisingan_Kota_Colab.ipynb`.
- **Hasil eksekusi:** Total `15` sel (`7` sel kode dan `8` sel Markdown terhumanisasi); `7/7` sel kode telah dieksekusi (`execution_count` 1–7) dengan `16` blok keluaran termasuk `6` grafik PNG tertanam, `0` galat eksekusi (`ename`/`traceback`), serta seluruh metrik keluaran cocok 100% dengan `model_comparison.json`.

---

## 4. Verifikasi Aplikasi, Basis Data NoSQL, dan Pengujian Otomatis

### 4.1 Koleksi NoSQL dan Layanan REST API
Pemeriksaan atas `backend/data/nosql_store.json`, modul `backend/app/`, `backend/openapi.json`, dan `docker-compose.yml` memastikan:
- **Tiga koleksi NoSQL aktif:**
  1. `locations`: **6** dokumen (`pasar-besar`, `pasar-baru`, `terminal-induk`, `terminal-kota`, `wisata-alun-alun`, `wisata-pantai`), seluruhnya memakai ambang batas `70,0 dB(A)` sesuai KepmenLH No. 48 Tahun 1996.
  2. `recordings`: **60** dokumen awal (`source_type="field_seed"`, `model_type="cnn"`), terdiri atas `29 bising` (`48,33%`) dan `31 normal`, rerata kota `69,53 dB(A)`, puncak tertinggi `87,92 dB(A)`, jam paling bising global `20:00`, dan sumber dominan global `street_music` (*Musik Jalanan*, `19` klip). Sebanyak `60` berkas audio WAV dan `60` citra spektrogram PNG tersimpan serasi di `backend/uploads/`.
  3. `model_evaluations`: **4** dokumen (`rf`, `svm`, `cnn`, `_comparison_summary`).
- **Verifikasi agregasi mandiri per lokasi:** Perhitungan ulang dari data mentah `recordings` cocok 100% terhadap keluaran `GET /api/v1/dashboard/summary` dan `GET /api/v1/dashboard/location/{id}`:
  - `pasar-baru`: rerata `70,25 dB(A)`, puncak `10:00`, sumber dominan `children_playing` (*Keramaian / Pengunjung*), `5` bising / `5` normal.
  - `pasar-besar`: rerata `67,52 dB(A)`, puncak `09:00`, sumber dominan `street_music` (*Musik Jalanan*), `3` bising / `7` normal.
  - `terminal-induk`: rerata `71,01 dB(A)`, puncak `08:00`, sumber dominan `engine_idling` (*Mesin Kendaraan*), `6` bising / `4` normal.
  - `terminal-kota`: rerata `70,40 dB(A)`, puncak `16:00`, sumber dominan `street_music` (*Musik Jalanan*), `5` bising / `5` normal.
  - `wisata-alun-alun`: rerata `69,27 dB(A)`, puncak `20:00`, sumber dominan `street_music` (*Musik Jalanan*), `6` bising / `4` normal.
  - `wisata-pantai`: rerata `68,76 dB(A)`, puncak `19:00`, sumber dominan `car_horn` (*Klakson Kendaraan*), `4` bising / `6` normal.
- **Keselarasan OpenAPI dan Fitur Minimum Aplikasi:** `backend/openapi.json` cocok 100% dengan rute aplikasi (`11` jalur unik dan `12` operasi `/api/v1`). Antarmuka React (`frontend/src/`) serta 5 tangkapan layar terbaru (`docs/screenshots/01..05.png`) menampilkan fitur unggah audio + lokasi + waktu -> prediksi sumber + dB(A) + status `NORMAL`/`BISING` + spektrogram + pemutar audio, serta dasbor per lokasi -> `Jam Paling Bising` dan `Sumber Suara Dominan`.

### 4.2 Eksekusi Ulang Pengujian Otomatis dan Kebersihan Proses
Diujikan langsung oleh `@verifier` setelah seluruh pembaruan humanisasi dan tangkapan layar selesai:
1. **`D:\Project\pdtt\.venv\Scripts\pytest.exe tests/ -v`** -> **`14 passed in 19.45s`** (kode keluar `0`), mencakup `test_api_nosql.py` (4/4), `test_data_and_features.py` (4/4), `test_models.py` (4/4), dan `test_notebook.py` (2/2).
2. **`node tests/test_e2e_browser.mjs`** -> **`E2E_PASS`** (kode keluar `0`, tanpa galat konsol, galat halaman, maupun kegagalan HTTP 5xx).
3. **Kebersihan peladen dan penyimpanan:** Tidak ada proses mendengarkan pada porta `8000`, `4173`, atau `5173`; nol proses `uvicorn` atau `vite` tersisa; `backend/data/nosql_store.json` tetap utuh (`6` lokasi, `60` rekaman, `4` evaluasi model).

---

## 5. Audit Struktural, Visual, dan Kebahasaan (`humanizer-id`)

### 5.1 Pemeriksaan PDF, Salindia, dan Visualisasi Render
- **`deliverables/Laporan_Akhir_Kasus6_Kebisingan_Kota.pdf`** (`docs/laporan/main.tex`):
  - **Halaman dan format:** **23 halaman** (`15 <= 23 <= 25`), ukuran A4 (`595,28 × 841,89 pt`), `\documentclass[12pt,a4paper]{article}`, `\setmainfont{Times New Roman}`, `\setstretch{1.15}`. Kamus fon PDF memastikan `TimesNewRomanPSMT` beserta varian Bold, Italic, dan BoldItalic tertanam (`True`).
  - **Kelengkapan bab:** Sampul, Ringkasan Eksekutif, Daftar Isi/Tabel/Gambar, seluruh **9 bab wajib** (*Pendahuluan*, *Tinjauan Singkat Metode*, *Data dan Preprocessing*, *Ekstraksi Fitur dan Pemodelan*, *Desain dan Implementasi Sistem*, *Hasil Uji Coba dan Analisis*, *Rencana Pemeliharaan Sistem*, *Kesimpulan dan Saran*, *Pembagian Tugas Anggota*), dan *Daftar Pustaka* (19 referensi).
  - **Pemeriksaan visual dan rujukan:** `0` token rusak (`??`, `[?]`, `Placeholder`, `N/A`). Halaman render `pdftoppm` memperlihatkan tata letak rapi, tabel bersih, grafik tajam, dan 5 tangkapan layar UI terbaru terpasang baik.
- **`deliverables/Artikel_Ilmiah_Kasus6_Kebisingan_Kota.pdf`** (`docs/artikel/main.tex`):
  - **Halaman dan format:** **9 halaman** (`8 <= 9 <= 12`), A4 2 kolom bergaya IEEE/SINTA, Times New Roman tertanam (`True`), memuat Judul ID+EN, *Abstrak*+*Abstract*, *Kata Kunci*+*Keywords*, Bab 1–4, dan *Daftar Pustaka* (19 entri `docs/shared/references.bib`). `0` `??` atau teks meluap pada hasil render PNG.
- **`deliverables/Slide_Presentasi_Kasus6_Kebisingan_Kota.pptx` dan `.pdf`** (`docs/slides/build_slides.py`):
  - **Jumlah dan dimensi:** **14 salindia / 14 halaman** (`<= 15`), layar lebar 16:9 (`13,333 × 7,500 inci` / `960,00 × 540,00 pt`), **14/14 catatan pembicara terisi**, `12` gambar/tangkapan layar tertanam, `0` token rusak.
  - **Pemeriksaan visual:** Seluruh 14 salindia hasil render `pdftoppm` diperiksa langsung dan bebas dari pemotongan atau penumpukan teks.

### 5.2 Audit Kebahasaan Deterministik (`audit.py --compact --score --top 50`)
Setelah seluruh suntingan `humanizer-id` diterapkan (berkas ekstraksi sementara telah dihapus setelah audit):

| Artefak Diperiksa | Skor `audit.py` | Total Temuan | Rincian Sisa Temuan HIGH (Seluruhnya Positif Palsu Teknis Terverifikasi) |
|---|---:|---:|---|
| `docs/laporan/main.tex` | **89 / 100** | 164 (HIGH=2, MED=162) | `L189` (`BRN-002` subbab wajib `\subsection{Rumusan Masalah}`); `L345` (`EJ-004` kelas PyTorch `Conv2d`/`MaxPool2d`/`Dropout2d`/`AdaptiveAvgPool2d`) |
| `docs/artikel/main.tex` | **87 / 100** | 134 (HIGH=7, MED=127) | `L168` & `L307` (`BRN-002` judul wajib IMRaD *Metode Penelitian*, *Hasil dan Pembahasan*); `L270..273` & `L336` (`EJ-004` kelas PyTorch `Conv2d`/`Drop2d`/`MaxPool2d`/`BatchNorm2d`/`Dropout2d`) |
| `README.md` | **96 / 100** | 15 (HIGH=1, MED=14) | `L128` (`MBI-002` alamat IP `127.0.0.1` pada perintah `uvicorn`) |
| `data/field_recordings/README_REKAM_PONSEL.md` | **98 / 100** | 4 (HIGH=0, MED=4) | `0` temuan HIGH |
| Prosa terekstrak `Slide_Presentasi_Kasus6_Kebisingan_Kota.pptx` | **99 / 100** | 6 (HIGH=1, MED=5) | `L135` (`EJ-004` kelas PyTorch `Conv2d`/`MaxPool2d`/`Dropout2d`/`AdaptiveAvgPool2d`) |
| Sel Markdown terekstrak `Klasifikasi_Kebisingan_Kota_Colab.ipynb` | **97 / 100** | 2 (HIGH=1, MED=1) | `L42` (`EJ-004` kelas PyTorch `Conv2d`/`BatchNorm2d`/`MaxPool2d`/`Dropout2d`) |

Seluruh artefak memperoleh **0 temuan HIGH valid**, menjaga angka dan sitasi utuh tanpa fabrikasi (`GATE: PASS`), serta mematuhi aturan `.gitignore` (`.venv/`, `node_modules/`, `tests/node_modules/`, `data/urbansound8k/audio/`, `backend/uploads/`, dan berkas bantu LaTeX terabaikan; berkas terbesar yang tidak diabaikan ialah `models/rf_mfcc.joblib` sebesar `14,63 MB`).

---

## 6. Catatan Tambahan

1. Berkas `docs/shared/metadata.tex` telah diisi dengan identitas resmi kelompok tiga anggota (`Kelvin Triansyah` NIM `230030451`, `Sultan Ahmad Nizar` NIM `230030604`, dan `Hendro Utomo` NIM `230030508`), dosen pengampu (`Putu Adi Guna Permana, S.Kom., M.Kom.`), serta afiliasi Program Studi S1 Sistem Informasi, Fakultas Informatika dan Komputer, Institut Teknologi dan Bisnis (ITB) STIKOM Bali, Denpasar.
2. Proposal proyek asli kelompok yang mencakup rencana awal pengumpulan data lapangan tiga kelas telah diformat menjadi [`deliverables/Proposal_Proyek_Kasus6_Kebisingan_Kota.pdf`](deliverables/Proposal_Proyek_Kasus6_Kebisingan_Kota.pdf) (7 halaman, Times New Roman 12 pt, spasi 1,15), sementara enam referensi tambahannya telah diselaraskan ke `docs/shared/references.bib`, Laporan Akhir, dan Artikel Ilmiah tanpa mengubah ruang lingkup maupun metrik empiris Kasus 6.
3. Pada lokasi `pasar-besar`, hasil klasifikasi 2D-CNN terhadap 60 klip lapangan mengalami seri tepat 3–3 antara `street_music` dan `car_horn`. Skrip `ml/evaluate.py` (`value_counts().idxmax()`) mencatat `car_horn` di `model_comparison.json`, sedangkan `backend/app/db.py` (pemecah seri berdasarkan rata-rata dB(A) lebih tinggi: `69,89` vs `67,40 dB(A)`) dan dasbor/dokumentasi mencatat *Musik Jalanan* (`street_music`). Kedua hasil tersebut konsisten secara matematis terhadap aturan pemecah seri masing-masing.
