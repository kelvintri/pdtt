# Panduan Penambahan & Penggantian Rekaman Ponsel Lapangan (`SiBising Kota`)

Dokumen ini menjelaskan tata cara merekam, mengonversi, memvalidasi, dan menambahkan atau menggantikan data audio lapangan di folder `data/field_recordings/` menggunakan rekaman ponsel mahasiswa atau petugas lapangan (Satpol PP / Dinas Lingkungan Hidup).

---

## 1. Spesifikasi Lokasi, Zona, dan Kelas Sumber Suara

Setiap klip uji lapangan berdurasi **5,0 detik**, format **WAV PCM-16 mono 22.050 Hz**, dengan metadata tercatat di [`metadata_field.csv`](./metadata_field.csv).

### Daftar Zona & Lokasi Resmi (KepmenLH No. 48 Tahun 1996)

| `zone_type` | `location_id` | `location_name` | Baku Mutu `dB(A)` | Jam Puncak Tipikal |
|---|---|---|---:|---|
| `pasar` | `pasar-besar` | Pasar Besar | 70,0 | 07:00 – 10:59 WIB |
| `pasar` | `pasar-baru` | Pasar Baru | 70,0 | 07:00 – 10:59 WIB |
| `terminal` | `terminal-induk` | Terminal Induk | 70,0 | 07:00 – 09:59 & 16:00 – 19:59 WIB |
| `terminal` | `terminal-kota` | Terminal Kota | 70,0 | 07:00 – 09:59 & 16:00 – 19:59 WIB |
| `kawasan_wisata` | `wisata-alun-alun` | Alun-Alun Kota | 70,0 | 16:00 – 21:59 WIB |
| `kawasan_wisata` | `wisata-pantai` | Kawasan Wisata Pantai | 70,0 | 16:00 – 21:59 WIB |

### 6 Kelas Sumber Suara (`true_class`)

| `classID` | `true_class` | Label Indonesia | Contoh Lapangan |
|---:|---|---|---|
| 0 | `car_horn` | Klakson Kendaraan | Klakson mobil/angkot/bus di pintu terminal atau depan pasar |
| 1 | `siren` | Sirene Darurat | Sirene ambulans, patroli polisi, atau pemadam kebakaran |
| 2 | `engine_idling` | Mesin Kendaraan | Mesin bus/truk/sepeda motor stasioner (*idling*) |
| 3 | `street_music` | Musik Jalanan | Pengamen, speaker toko pasar, hiburan akustik kawasan wisata |
| 4 | `jackhammer` | Alat Berat / Konstruksi | Bor aspal, mesin pemecah beton, perbaikan jalan dekat zona publik |
| 5 | `children_playing` | Keramaian / Pengunjung | Aktivitas anak-anak, pengunjung alun-alun/pantai, hiruk-pikuk keramaian |

---

## 2. Protokol Perekaman di Lapangan Menggunakan Ponsel

1. **Aplikasi Perekam**: Gunakan perekam bawaan ponsel (*Voice Recorder*) atau aplikasi perekam audio tanpa filter *noise suppression* agresif (hindari mode panggilan/VoIP). Format apa pun didukung (`.m4a`, `.mp3`, `.wav`, `.ogg`, `.aac`, `.3gp`, `.webm`).
2. **Durasi & Posisi**:
   - Rekam minimal **6–15 detik** per kejadian suara agar segmen 5,0 detik yang bersih dapat dipotong.
   - Pegang ponsel setinggi ±1,2–1,5 m dengan jarak **3–10 meter** dari sumber dominan, hindari angin langsung menabrak mikrofon dan hindari gesekan tangan pada bodi ponsel.
3. **Catatan Penting Mengenai Level Kenyaringan (dB(A))**:
   - **JANGAN** melakukan *peak normalization* ke 0 dBFS pada semua file secara seragam! Sistem menghitung estimasi level kebisingan berbasis filter A-weighting IEC 61672-1 dengan `CALIBRATION_OFFSET_DB = 94.0` terhadap ambang **70,0 dB(A)** (KepmenLH No. 48/1996).
   - Menjaga dinamika amplitudo asli ponsel memungkinkan rekaman jam lengang (sekitar 50–68 dB(A) → `normal`) dan jam sibuk (sekitar 71–90 dB(A) → `bising`) terukur secara realistis.
   - Jika tersedia alat ukur *Sound Level Meter* (SLM) terkalibrasi di lapangan, catat pembacaan rata-rata SLM untuk memvalidasi offset perangkat ponsel tertentu.
4. **Catat Metadata Waktu & Sumber**:
   - Catat waktu lokal kejadian dalam format ISO 8601 (mis. `2026-12-01T08:15:00+07:00`), `location_id`, `zone_type`, serta `true_class`.

---

## 3. Cara Menambahkan atau Mengganti Rekaman

### Opsi A — Langsung Melalui Dashboard Web (`SiBising Kota`)
Untuk uji cepat dan pencatatan ke basis data NoSQL:
1. Buka tab **Unggah & Analisis** di aplikasi web `SiBising Kota`.
2. Unggah file rekaman ponsel (`.wav`, `.mp3`, `.m4a`, `.ogg`, atau `.webm`), pilih lokasi, zona, dan waktu perekaman (`recorded_at`).
3. Sistem langsung memprediksi sumber kebisingan, menghitung dB(A) rata-rata/puncak, dan menentukan status `NORMAL` / `BISING`.

### Opsi B — Memasukkan ke Dataset Uji Lapangan (`scripts/ingest_phone_recordings.py`)

Skrip [`scripts/ingest_phone_recordings.py`](../../scripts/ingest_phone_recordings.py) menstandarkan rekaman ponsel mentah menjadi **WAV mono 22.050 Hz 5,0 detik** menggunakan FFmpeg/SoundFile tanpa merusak variasi level kenyaringan, memvalidasi tidak bisu/NaN, serta memperbarui `metadata_field.csv` dan `data/sources_manifest.json`.

#### Menambahkan 1 Rekaman Baru:
```powershell
D:\Project\pdtt\.venv\Scripts\python.exe scripts\ingest_phone_recordings.py `
  --input "C:\Users\Nama\Downloads\rekam_klakson_terminal.m4a" `
  --location-id terminal-induk `
  --zone-type terminal `
  --true-class car_horn `
  --recorded-at "2026-12-05T07:45:00+07:00" `
  --author "Mahasiswa Kelompok 6" `
  --license "CC BY 4.0"
```

#### Mengganti Klip yang Sudah Ada (mis. mengganti `field_012`):
```powershell
D:\Project\pdtt\.venv\Scripts\python.exe scripts\ingest_phone_recordings.py `
  --input "data\field_recordings\phone_raw\pasar_pagi_baru.m4a" `
  --replace-clip-id field_012 `
  --location-id pasar-besar `
  --zone-type pasar `
  --true-class street_music `
  --recorded-at "2026-12-05T08:20:00+07:00" `
  --author "Mahasiswa Kelompok 6"
```

#### Ingest Massal Menggunakan CSV Manifest:
Siapkan file CSV berisi kolom `input_path,location_id,zone_type,true_class,recorded_at` (opsional: `replace_clip_id,offset_sec,gain_db,author,license`), lalu jalankan:
```powershell
D:\Project\pdtt\.venv\Scripts\python.exe scripts\ingest_phone_recordings.py --batch-csv data\field_recordings\phone_batch.csv
```

---

## 4. Verifikasi Setelah Perubahan Data

Setelah menambahkan atau mengganti rekaman ponsel:
1. Jalankan pengujian integritas data & fitur:
   ```powershell
   D:\Project\pdtt\.venv\Scripts\pytest.exe tests\test_data_and_features.py -v
   ```
2. Jika ingin menyegarkan evaluasi domain-shift ML dan *seed* database aplikasi:
   ```powershell
   D:\Project\pdtt\.venv\Scripts\python.exe -m ml.evaluate
   D:\Project\pdtt\.venv\Scripts\python.exe -m backend.seed_field_data
   ```
