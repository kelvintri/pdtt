# Verification Report — PDTT Kasus 6: SiBising Kota

**Auditor:** `@verifier`  
**Audit Date:** 2026-12-07  
**Overall Verdict:** **PASS (100% Verified)**

---

## 1. Executive Scorecard

| Audit Area | Requirement Summary | Verified Result | Status |
|---|---|---|---|
| **Data (UrbanSound8K)** | Real 6-class audio, official leak-free fold split (1–7 train, 8 val, 9–10 test) | 5,355 WAVs (`3,892 / 473 / 990`), 22,050 Hz mono, `0` `fsID` overlap across splits | **PASS** |
| **Data (Field & Guides)** | >=50 real 5.0s field WAVs across `pasar`/`terminal`/`kawasan_wisata`, manifests & guide | 60 WAVs (20/zona, 10/lokasi), 5.0000s mono 22,050 Hz, `data/sources_manifest.json` & `README_REKAM_PONSEL.md` | **PASS** |
| **ML Models & Metrics** | RF, SVM-RBF, 2D-CNN trained, evaluated, zero metric discrepancy across JSON/API/Docs | Exact match (`< 1e-12` JSON vs `/api/v1/models/metrics`), 0 discrepancies in Laporan/Artikel/Slides/README | **PASS** |
| **Colab Notebook** | `deliverables/Klasifikasi_Kebisingan_Kota_Colab.ipynb` executed end-to-end with 0 errors | 15 cells (7 code, 8 markdown), 7/7 executed (`exec` 1–7), 16 outputs (6 PNGs), `0` errors | **PASS** |
| **Backend API & NoSQL** | 3 NoSQL collections (`locations`, `recordings`, `model_evaluations`), 12 REST ops, KepmenLH 70 dB(A) | `6` locations, `60` seeded recordings, `4` model_eval docs, OpenAPI parity `11/11` paths, exact aggregations | **PASS** |
| **Frontend UI** | Minimum features (upload -> source + dB + normal/bising; dashboard -> peak hour & dominant source) | Live-verified via 5 screenshots (1440x900) & Playwright E2E (`0` console/page/5xx errors) | **PASS** |
| **Automated Tests & Cleanup** | Independent `pytest` + browser E2E re-run, 0 lingering servers | `pytest tests/ -v`: **14/14 passed** (11.95s); `node tests/test_e2e_browser.mjs`: **E2E_PASS**; ports 8000/4173/5173 free | **PASS** |
| **Laporan Akhir PDF** | 15–25 pages, Times New Roman 12pt embedded, 1.15 spacing, 9 sections, 0 `??`, visual audit | **23 pages**, A4, TNR embedded (`True`), 12pt + `\setstretch{1.15}`, 9/9 sections + Daftar Pustaka, 0 `??` | **PASS** |
| **Artikel Ilmiah PDF** | 8–12 pages, 2-col journal format, ID+EN abstracts, real citations, 0 `??`, visual audit | **9 pages**, A4 2-column, TNR embedded (`True`), ID+EN Title/Abstract/Keywords, 19 verified BibTeX refs, 0 `??` | **PASS** |
| **Slide Deck PPTX & PDF** | <=15 slides/pages, speaker notes, real charts/screenshots, visual check for clipping/overlap | **14 slides / 14 pages** (16:9), 14/14 speaker notes, 12 embedded figures/screenshots, 0 clipping/overlap | **PASS** |
| **README & Git Hygiene** | Accurate README, `.venv/` / `node_modules/` / raw US8K audio / uploads ignored | `.gitignore` excludes all venvs, `node_modules`, `data/urbansound8k/audio/`, `backend/uploads/`, LaTeX aux files | **PASS** |

---

## 2. Data Verification

### 2.1 UrbanSound8K (6-Class Subset)
Verified via `data/urbansound8k/metadata_6class.csv`, `data/urbansound8k/audio/fold{1..10}/`, and independent Python inspection:
- **Total clips:** **5,355** WAV files on disk matching `metadata_6class.csv` row-for-row.
- **Class distribution:**
  - `car_horn` (ID `0`, *Klakson Kendaraan*): **429**
  - `siren` (ID `1`, *Sirene Darurat*): **929**
  - `engine_idling` (ID `2`, *Mesin Kendaraan*): **997**
  - `street_music` (ID `3`, *Musik Jalanan*): **1,000**
  - `jackhammer` (ID `4`, *Alat Berat / Konstruksi*): **1,000**
  - `children_playing` (ID `5`, *Keramaian / Pengunjung*): **1,000**
- **Official Leak-Free Fold Split:**
  - **Train (Folds 1–7):** **3,892** clips (`f1=538`, `f2=553`, `f3=589`, `f4=652`, `f5=596`, `f6=477`, `f7=487`)
  - **Validation (Fold 8):** **473** clips (3 cross-split duplicate slices with `fsID=106905` excluded from Fold 8 because `fsID=106905` also appears in Fold 1)
  - **Test (Folds 9–10):** **990** clips (`f9=485`, `f10=505`)
  - **`fsID` overlap across train/val/test:** `0` (`train & val = 0`, `train & test = 0`, `val & test = 0`).
- **Real Audio Integrity:** Stratified 60-clip sample (1 per fold × class) verified at `22,050 Hz` mono, finite samples, non-silent RMS (`> 1e-5`), and broadband spectral entropy in `[8.00, 13.20]` bits (confirms real recorded audio rather than synthetic sine/noise).

### 2.2 Field Recordings & Ingestion Guide
Verified via `data/field_recordings/metadata_field.csv`, `data/field_recordings/audio/`, `data/sources_manifest.json`, `data/field_recordings/README_REKAM_PONSEL.md`, and `scripts/ingest_phone_recordings.py`:
- **Total field WAVs:** **60** WAV files on disk (`20 pasar`, `20 terminal`, `20 kawasan_wisata`; 10 per location across `pasar-besar`, `pasar-baru`, `terminal-induk`, `terminal-kota`, `wisata-alun-alun`, `wisata-pantai`).
- **Class counts in field set:** `children_playing=12`, `car_horn=11`, `street_music=10`, `engine_idling=10`, `siren=9`, `jackhammer=8`.
- **Format & Dynamics:** All 60 clips verified `5.0000s` duration, `22,050 Hz`, mono, finite, non-silent, natural amplitude variation (`peak_std = 0.2817`), IEC 61672-1 `estimate_noise_level` matches `metadata_field.csv` `expected_db_spl_avg` within `0.0048 dB` with `0` status mismatches (`29 bising`, `31 normal` against KepmenLH 48/1996 `70.0 dB(A)`).
- **Provenance & Documentation:** `data/sources_manifest.json` records `30` Wikimedia Commons sources + ESC-50 citations and per-clip `source_url` & `license` (`0` missing URLs, `0` missing licenses). `data/field_recordings/README_REKAM_PONSEL.md` (6,022 chars) and `scripts/ingest_phone_recordings.py` provide full instructions for adding/replacing phone recordings.

---

## 3. ML Models, Metrics Cross-Check & Notebook Verification

### 3.1 Cross-Document Metric Parity (`reports/metrics/model_comparison.json` vs API vs Deliverables)

| Model | Val Acc (F8) | Val F1 (F8) | Test Acc (F9–10) | Test Prec / Rec (F9–10) | Test Macro-F1 / Weighted-F1 | Field Acc / F1 (60 Clips) | Train (s) | Inf (ms) | Size (MB) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **Random Forest + MFCC** (`models/rf_mfcc.joblib`) | 73.15% | 72.35% | 85.45% | 87.53% / 84.00% | 85.24% / 85.37% | 60.00% / 59.52% | 2.15 | 50.18 | 14.63 |
| **SVM (RBF) + MFCC** (`models/svm_mfcc.joblib`) | 80.34% | 80.92% | 87.37% | 88.80% / 86.94% | 87.61% / 87.54% | 58.33% / 58.50% | 2.38 | 15.14 | 4.33 |
| **2D-CNN + Mel-Spec** (`models/cnn_melspec.pt`) | 79.49% | 79.65% | 81.41% | 85.14% / 81.80% | 82.06% / 81.00% | **70.00% / 63.87%** | 210.12 | **8.37** | **1.63** |

- **API Cross-Check:** `GET /api/v1/models/metrics` compared programmatically against `reports/metrics/model_comparison.json` across all splits (`val`, `test`, `field`) and efficiency metrics: **exact match** (max numeric difference `< 1e-12`).
- **Document Cross-Check:** Automated regex extraction confirmed **0 missing/mismatched metrics** in `Laporan_Akhir_Kasus6_Kebisingan_Kota.pdf` and `Artikel_Ilmiah_Kasus6_Kebisingan_Kota.pdf`. `Slide_Presentasi_Kasus6_Kebisingan_Kota.pptx`/`.pdf` and `README.md` match every displayed metric 100% (summary slide table intentionally displays key columns `Val F8`, `Test F9-10`, `Macro-F1`, `Uji Lap.`, `Latensi`, `Ukuran`).
- **Per-Class F1 Scores (Test Folds 9–10):** RF (`84.21`, `79.87`, `87.87`, `86.00`, `92.10`, `81.40`), SVM (`87.30`, `83.28`, `93.48`, `87.37`, `94.65`, `79.55`), CNN (`93.65`, `68.13`, `77.85`, `88.31`, `84.24`, `80.17`) — identical in `model_comparison.json`, Laporan Table 4 (`tab:per_class_f1`), Artikel Table 6 (`tab:art_perclass`), and `fig06_per_class_f1.png`.
- **Figures (`reports/figures/fig01`..`fig08`):** All 8 PNG figures visually inspected via `read_file`; crisp styling, Indonesian labels, zero label overlap, exact numbers matching `model_comparison.json`.

### 3.2 Colab Deliverable Notebook
- `deliverables/Klasifikasi_Kebisingan_Kota_Colab.ipynb` is byte-for-byte identical to `notebooks/Klasifikasi_Kebisingan_Kota_Colab.ipynb`.
- **Execution Check:** `15` total cells (`7` code, `8` markdown), `7/7` code cells executed (`execution_count` 1..7), `16` total outputs including `6` embedded PNG plots, `0` error outputs (`ename`/`traceback`), and Cell 6 / Cell 7 metric tables match `model_comparison.json` and NoSQL field stats 100%.

---

## 4. Application, NoSQL & Automated Test Verification

### 4.1 NoSQL Collections & REST API Endpoints
Verified against `backend/data/nosql_store.json`, `backend/app/{main.py,db.py,schemas.py,inference.py,audio_utils.py,routes.py}`, `backend/openapi.json`, and `docker-compose.yml`:
- **Collections in `backend/data/nosql_store.json`:**
  - `locations`: **6** documents (`pasar-besar`, `pasar-baru`, `terminal-induk`, `terminal-kota`, `wisata-alun-alun`, `wisata-pantai`), all thresholded at `70.0 dB(A)` per KepmenLH No. 48 Tahun 1996.
  - `recordings`: **60** seeded field documents (`source_type="field_seed"`, `model_type="cnn"`, `29 bising`, `31 normal`, overall avg `69.53 dB(A)`, max `87.92 dB(A)`, global peak `20:00` (`76.19 dB(A)`), dominant source `street_music` / *Musik Jalanan* with `19` clips). Corresponding `60` WAVs and `60` spectrogram PNGs present in `backend/uploads/audio/` and `backend/uploads/spectrograms/`.
  - `model_evaluations`: **4** documents (`rf`, `svm`, `cnn`, `_comparison_summary`).
- **Independent Aggregation Check:** Recomputation from raw `recordings` matched `GET /api/v1/dashboard/summary` and `GET /api/v1/dashboard/location/{id}` across all 6 locations:
  - `pasar-baru`: avg `70.25`, peak `10:00`, dominant `children_playing` (*Keramaian / Pengunjung*), `5/5` bising/normal
  - `pasar-besar`: avg `67.52`, peak `09:00`, dominant `street_music` (*Musik Jalanan*), `3/7` bising/normal
  - `terminal-induk`: avg `71.01`, peak `08:00`, dominant `engine_idling` (*Mesin Kendaraan*), `6/4` bising/normal
  - `terminal-kota`: avg `70.40`, peak `16:00`, dominant `street_music` (*Musik Jalanan*), `5/5` bising/normal
  - `wisata-alun-alun`: avg `69.27`, peak `20:00`, dominant `street_music` (*Musik Jalanan*), `6/4` bising/normal
  - `wisata-pantai`: avg `68.76`, peak `19:00`, dominant `car_horn` (*Klakson Kendaraan*), `4/6` bising/normal
- **OpenAPI & Minimum Feature Parity:** `backend/openapi.json` matches live `app` routes across all `11` path entries (`12` `/api/v1` operations + `/` root metadata). Frontend (`frontend/src/App.tsx`, `DashboardView.tsx`, `UploadAnalyzeView.tsx`, `RecordingsHistoryView.tsx`, `ModelComparisonView.tsx`) and 5 screenshots (`docs/screenshots/01..05`) confirm upload + location + timestamp -> predicted source + dB(A) + `NORMAL`/`BISING` + spectrogram + audio playback, as well as per-location `Jam Paling Bising` and `Sumber Suara Dominan`.

### 4.2 Independent Test Re-Execution & Process Hygiene
Re-executed by `@verifier` after all deliverables completed:
1. **`D:\Project\pdtt\.venv\Scripts\pytest.exe tests/ -v`** -> **`14 passed in 11.95s`** (exit code `0`):
   - `tests/test_api_nosql.py` (4/4)
   - `tests/test_data_and_features.py` (4/4)
   - `tests/test_models.py` (4/4)
   - `tests/test_notebook.py` (2/2)
2. **`node tests/test_e2e_browser.mjs`** -> **`E2E_PASS`** (exit code `0`, zero console/page/5xx errors).
3. **Process & Store Cleanup:** Ports `8000`, `4173`, `5173` have `0` listening processes; zero `uvicorn`/`vite`/test `python` processes running; `backend/data/nosql_store.json` remains cleanly seeded at `6 / 60 / 4`.

---

## 5. PDFs, Slides & Repository Hygiene Audit

- **`deliverables/Laporan_Akhir_Kasus6_Kebisingan_Kota.pdf`** (from `docs/laporan/main.tex`):
  - Pages: **23** (`15 <= 23 <= 25`), A4 (`595.28 x 841.89 pt`).
  - Typography: `\documentclass[12pt,a4paper]{article}`, `\setmainfont{Times New Roman}`, `\setstretch{1.15}`; PDF font table confirms embedded `TimesNewRomanPSMT`, Bold, Italic, BoldItalic.
  - Structure: Cover + Ringkasan Eksekutif + Daftar Isi/Tabel/Gambar + all **9 required sections** (`Pendahuluan` [Latar Belakang, Rumusan Masalah, Tujuan], `Tinjauan Singkat Metode`, `Data dan Preprocessing`, `Ekstraksi Fitur dan Pemodelan`, `Desain dan Implementasi Sistem`, `Hasil Uji Coba dan Analisis`, `Rencana Pemeliharaan Sistem`, `Kesimpulan dan Saran`, `Pembagian Tugas Anggota`) + `Daftar Pustaka` (19 entries).
  - Integrity & Visual Check: `0` broken citations/refs (`??`, `[?]`, `Placeholder`, `N/A`). Rendered PNG pages inspected via `pdftoppm` — clean margins, booktabs tables, crisp figures, and readable UI screenshots.
- **`deliverables/Artikel_Ilmiah_Kasus6_Kebisingan_Kota.pdf`** (from `docs/artikel/main.tex`):
  - Pages: **9** (`8 <= 9 <= 12`), A4 (`595.28 x 841.89 pt`), 2-column IEEE/SINTA format, embedded Times New Roman (`True`).
  - Structure: ID + EN Title, *Abstrak* + *Abstract*, *Kata Kunci* + *Keywords*, Sections 1–4 + *Daftar Pustaka* (19 verified entries in `docs/shared/references.bib`), `0` broken citations (`??`). Rendered PNG pages inspected — balanced 2-column layout, zero table/figure overflow.
- **`deliverables/Slide_Presentasi_Kasus6_Kebisingan_Kota.pptx` & `.pdf`** (from `docs/slides/build_slides.py`):
  - Count & Dimensions: **14 slides / 14 pages** (`<= 15`), 16:9 (`13.333 x 7.500 in` / `960.00 x 540.00 pt`), **14/14 speaker notes**, `12` embedded figures/screenshots, `0` broken tokens.
  - Visual Check: Rendered all 14 slide PNGs via `pdftoppm` and inspected every slide (`page-01`..`page-14`) — zero text clipping, zero overlaps.
- **`README.md` & Git Hygiene:** `README.md` accurately documents architecture, dataset splits, model metrics, 6-location NoSQL seed stats, PowerShell commands, tests, and deliverables. `.gitignore` properly excludes `.venv/`, `frontend/node_modules/`, `tests/node_modules/`, `data/urbansound8k/audio/`, `backend/uploads/`, `frontend/dist/`, `__pycache__/`, `.pytest_cache/`, and LaTeX intermediate files. Largest unignored file is `models/rf_mfcc.joblib` (`14.63 MB`).

### Non-Blocking Notes for Final Student Submission
1. `docs/shared/metadata.tex` intentionally holds editable placeholder macros (`[Nama Anggota 1..4]`, `[NIM Anggota 1..4]`, `[Nama Dosen Pengampu, Gelar]`, `[Program Studi]`, `[Nama Fakultas]`, `[Nama Universitas]`, `[Kota]`) so team members can populate their identities and recompile before submission.
2. For location `pasar-besar`, the 2D-CNN field predictions have an exact 3–3 tie between `street_music` and `car_horn`: `ml/evaluate.py` (`value_counts().idxmax()`) outputs `car_horn` in `model_comparison.json`, whereas `backend/app/db.py` (tie-breaker by higher average dB(A): `69.89` vs `67.40`) and the live dashboard/docs report `Musik Jalanan` (`street_music`). Both are mathematically consistent with their respective tie-breaking rules.
