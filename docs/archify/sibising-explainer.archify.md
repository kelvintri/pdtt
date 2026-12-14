# Bagaimana Sistem SiBising Kota Bekerja dari Rekaman Audio hingga Dasbor Pemantauan? {#sibising-explainer}

**SiBising Kota** mengubah rekaman suara perkotaan menjadi tiga keluaran operasional. Sistem memprediksi **jenis sumber kebisingan**, menghitung **tingkat tekanan suara ($L_{eq}$ dB(A))**, dan menetapkan **status KepmenLH No. 48 Tahun 1996**. Data itu memetakan jam paling bising serta sumber dominan di setiap titik pantau.

- Model **2D-CNN berbasis Mel-Spectrogram dan SpecAugment** dipilih sebagai model aktif. Pada uji pergeseran domain 60 rekaman lapangan nyata, model ini meraih akurasi tertinggi (**70,00%**), latensi tercepat (**8,37 ms/klip**), dan ukuran terkecil (**1,63 MB**).[](source:metrics-json)
- Filter digital IIR pembobotan-A standar **IEC 61672-1** menghitung nilai $L_{eq}$ dB(A) dari sinyal audio. Sistem membandingkan nilai tersebut dengan baku mutu **70,0 dB(A)** pada zona Pasar, Terminal, dan Kawasan Wisata.[](source:features-py)
- Hasil analisis disimpan sebagai dokumen NoSQL pada **MongoDB** atau `mongomock` lokal. Layanan REST **FastAPI** dan antarmuka **React** mengagregasi dokumen tersebut menjadi profil 24 jam.[](source:db-py)

@answer scope="Kode tersinkronisasi dengan commit 5566ee0 pada repositori github.com/kelvintri/pdtt · 5.355 klip UrbanSound8K (fold 1-7/8/9-10 bebas kebocoran) · 60 klip lapangan 5,0 detik · ambang KepmenLH 70,0 dB(A)"
@meta locale=en style=editorial feedback_links=false repo_url=https://github.com/kelvintri/pdtt repo_revision=5566ee03ec8b36f8c5c8bf84644ca6342bccac50
@source metrics-json title="Hasil Benchmark Model RF, SVM, dan 2D-CNN" path=reports/metrics/model_comparison.json lines=1:60
@source features-py title="Ekstraksi MFCC, Mel-Spec, Windowing, dan Filter IEC 61672-1" path=ml/features.py lines=112:325
@source cnn-py title="Arsitektur 4-Blok UrbanNoiseCNN dan SpecAugment" path=ml/train_cnn.py lines=93:148
@source routes-py title="Endpoint POST /api/v1/analyze dan Layanan API" path=backend/app/routes.py lines=185:307
@source db-py title="Koleksi NoSQL dan Pipeline Agregasi Jam Puncak serta Sumber Dominan" path=backend/app/db.py lines=433:543
@source nginx-conf title="Nginx Reverse Proxy dan Batas Unggahan 50M" path=frontend/nginx.conf lines=1:35
@source api-ts title="Klien API Frontend & Pengiriman FormData" path=frontend/src/lib/api.ts lines=491:507
@source main-py title="Siklus Hidup Startup FastAPI & Preload Model" path=backend/app/main.py lines=33:53

## Bagaimana alur satu rekaman suara dianalisis hingga tampil di dasbor? {#alur-end-to-end}

Saat operator mengunggah rekaman suara beserta lokasi dan waktu rekam, permintaan masuk melalui reverse proxy Nginx menuju FastAPI (`POST /api/v1/analyze`). Audio didekode menjadi sinyal mono 22.050 Hz lalu dipecah menjadi jendela geser 4,0 detik (`hop` 1,0 detik). Estimator dB(A) dan model klasifikasi memproses jendela tersebut, kemudian hasilnya disimpan ke koleksi `recordings` bersama citra spektrogram.[](source:routes-py)

@sequence id=analyze-flow title="Rangkaian Analisis Satu Unggahan Audio"
| actor ui | React UI | frontend | block:prose-ui | source:routes-py |
| actor api | FastAPI /analyze | backend | source:routes-py |
| actor dsp | ml/features | backend | source:features-py |
| actor cnn | 2D-CNN (8.37 ms) | backend | source:cnn-py |
| actor mongo | MongoDB recordings | database | source:db-py |
| phase | 1. Unggah & Standardisasi Audio |
| ui | api | POST /api/v1/analyze (audio + lokasi + waktu) | emphasis |
| api | dsp | Validasi format & dekode mono 22.050 Hz |
| dsp | api | Kembalikan Leq dB(A) IEC 61672-1 vs 70.0 dB(A) | return |
| phase | 2. Klasifikasi AI & Penyimpanan |
| api | cnn | Tensor Mel-Spectrogram jendela geser (N, 128, 173) | emphasis |
| cnn | api | Rata-rata probabilitas 6 kelas & label dominan | return |
| phase | 3. Simpan NoSQL & Render Dasbor |
| api | mongo | Simpan dokumen recordings + audio/spektrogram PNG | emphasis |
| mongo | ui | 200 JSON (sumber, dB(A), status, URL spektrogram) | return |

@steps id=alur-steps
| step-ui | Unggah Rekaman, Lokasi, dan Waktu | Operator memilih berkas `.wav`, `.mp3`, `.ogg`, `.m4a`, atau `.webm` (maksimal 50 MB), menentukan titik lokasi serta waktu ISO-8601, lalu memilih model (`cnn`, `svm`, atau `rf`). | analyze-flow | ui |
| step-dsp | Standardisasi Sinyal & Estimasi dB(A) | `save_uploaded_audio` mengubah audio menjadi mono 22.050 Hz. `estimate_noise_level` menerapkan filter IIR pembobotan-A IEC 61672-1 untuk menghitung nilai energi ekuivalen $L_{eq}$ dB(A), puncak dB(A), dan status `normal` atau `bising`. | analyze-flow | dsp |
| step-cnn | Jendela Geser & Inferensi 2D-CNN | Klip lebih dari 4,0 detik dipotong menjadi jendela geser 4,0 detik (`hop` 1,0 detik). Tensor Mel-Spectrogram `(128 x 173)` masuk ke 4 blok konvolusi `UrbanNoiseCNN`, dan probabilitas tiap jendela dirata-ratakan menjadi satu prediksi akhir. | analyze-flow | cnn |
| step-db | Penyimpanan NoSQL & Agregasi | Dokumen lengkap (`location_id`, `recorded_hour`, `predicted_class`, `probabilities`, `db_spl_avg`, `status`) disimpan ke `recordings`. Dasbor memanggil `aggregate_peak_hour` dan `aggregate_source_breakdown` untuk memetakan jam puncak serta sumber dominan. | analyze-flow | mongo |

@prose id=prose-ui
Antarmuka web di `UploadAnalyzeView` mengirim `FormData` ke `/api/v1/analyze`. Di produksi Coolify, Nginx meneruskan permintaan tersebut langsung ke layanan FastAPI pada jaringan internal Docker.

## Bagaimana pembagian kerja antara Frontend, Nginx, Backend, AI, dan Database? {#pembagian-lapisan}

Sistem memisahkan antarmuka pengguna dari komputasi berat agar aplikasi tetap responsif di peramban seluler maupun komputer petugas. Kode React di klien memvalidasi berkas audio, memutar pratinjau `URL.createObjectURL`, mengirim `FormData` lewat `analyzeAudio`, lalu menampilkan grafik Recharts.[](source:api-ts) Di sisi server, Nginx meneruskan jalur `/api/` ke FastAPI yang telah memuat model serta indeks lewat `lifespan`. FastAPI lalu mendekode audio, menghitung dB(A) dan inferensi AI, kemudian menyimpannya ke MongoDB.[](source:main-py)

| Lapisan Sistem | Lingkungan Eksekusi | Tanggung Jawab Utama | Keluaran yang Dihasilkan |
| --- | --- | --- | --- |
| Frontend (`React 19`) | Browser pengguna (Vite SPA) | Navigasi 5 tab, filter zona, pratinjau audio `URL.createObjectURL`, kirim `FormData`, normalisasi JSON, grafik Recharts | Permintaan `/api/v1/*`, tampilan dasbor 24 jam, dan pemutar spektrogram |
| Reverse Proxy (`Nginx :80`) | Kontainer frontend (`nginx:alpine`) | Sajikan SPA `/archify/*.html` dengan `gzip`, arahkan `/api/` ke `backend:8000` (bebas CORS), batas unggah `50M`, timeout `120s` | Lalu lintas HTTP/HTTPS terpadu dalam satu domain produksi |
| Backend API (`FastAPI :8000`) | Kontainer backend (Python 3.11 + Uvicorn) | Startup `lifespan` (preload model & auto-seed), validasi 50 MB & ISO-8601, dekode mono 22.050 Hz (fallback `ffmpeg`), render PNG `_PLOT_LOCK` | WAV kanonik 22.050 Hz, citra PNG Mel-Spectrogram, dan respons JSON |
| DSP & AI (`ml/`) | In-process di memori Backend | Filter IIR IEC 61672-1 (`70,0 dB(A)`), jendela geser `4,0 s`, ekstraksi Mel-Spec `(128x173)` & MFCC 244-d, inferensi `UrbanNoiseCNN` | Nilai `Leq dB(A)`, status `normal`/`bising`, kelas dominan, dan 6 probabilitas |
| Database & Infra (`MongoDB 7`) | Kontainer `mongo:7` & volume Docker | Simpan koleksi terindeks (`locations`, `recordings`, `model_evaluations`), pipeline agregasi 24 jam, fallback `mongomock` lokal | Profil jam paling bising, sumber dominan, dan persistensi volume `uploads_data` |

## Mengapa 2D-CNN dipilih sebagai model produksi alih-alih SVM-RBF? {#perbandingan-model}

```mermaid title="Akurasi Uji Standar UrbanSound8K (Fold 9-10) vs Uji Pergeseran Domain Lapangan (60 Klip) (%)"
xychart-beta
  x-axis ["Random Forest (MFCC)", "SVM-RBF (MFCC)", "2D-CNN (Mel-Spec)"]
  y-axis "Akurasi (%)" 0 --> 100
  bar "Uji US8K Fold 9-10" [85.45, 87.37, 81.41]
  bar "Uji Lapangan 60 Klip" [60.00, 58.33, 70.00]
```

Seluruh pelatihan model (`RF`, `SVM-RBF`, dan `2D-CNN`) memakai *UrbanSound8K*, yaitu **3.892 klip** latih Fold 1–7 dan **473 klip** validasi Fold 8. Sebanyak **60 klip lapangan** hanya dipakai untuk evaluasi luar domain dan tidak pernah masuk proses pelatihan.

Pada uji standar *UrbanSound8K* (*fold* 9 dan 10 tanpa tumpang tindih `fsID`), `SVM-RBF` berbasis 244 fitur MFCC mencapai akurasi tertinggi sebesar **87,37%**. Namun saat diuji pada **60 rekaman lapangan nyata 5,0 detik** dari sumber akustik berbeda, kedua model klasik mengalami penurunan akurasi tajam akibat pergeseran domain. Sementara itu, **2D-CNN** bertahan paling tinggi pada **70,00%** sekaligus paling ringan dan cepat dijalankan di server produksi.[](source:metrics-json)

| Kriteria Evaluasi | Random Forest (MFCC 244-d) | SVM-RBF (MFCC 244-d) | 2D-CNN (Mel-Spec 128x173) |
| --- | --- | --- | --- |
| Validasi US8K (Fold 8, 473 klip) | 73,15% | 80,34% {good:Tertinggi Val} | 79,49% |
| Uji US8K (Fold 9-10, 990 klip) | 85,45% | 87,37% {good:Tertinggi In-Domain} | 81,41% |
| Uji Lapangan Nyata (60 klip 5s) | 60,00% {caution:Turun} | 58,33% {caution:Rentan Domain-Shift} | 70,00% {good:Paling Tangguh} |
| Latensi Inferensi per Klip | 50,18 ms {caution:Lambat} | 15,14 ms | 8,37 ms {good:Tercepat 6x} |
| Ukuran Berkas Model | 14,63 MB {caution:Besar} | 4,33 MB | 1,63 MB {good:Terkecil} |

## Bagaimana kode mengimplementasikan ekstraksi fitur dan regulasi KepmenLH? {#implementasi-inti}

Penentuan status kebisingan menggunakan filter IIR pembobotan frekuensi A sesuai IEC 61672-1 (`design_a_weighting_sos` dan `estimate_noise_level` di `ml/features.py`). Hasil $L_{eq}$ dB(A) langsung dibandingkan dengan baku mutu **70,0 dB(A)** pada KepmenLH No. 48 Tahun 1996 untuk kawasan Perdagangan/Jasa (`pasar`, `terminal`) dan Rekreasi (`kawasan_wisata`).[](source:features-py)

@code id=code-leq source=features-py language=python

@facts id=fakta-lapangan
| Zona Pasar (`pasar-besar`, `pasar-baru`) | Rerata 67,52 dB(A) & 70,25 dB(A); puncak pagi 09:00 & 10:00 (8/20 klip bising) |
| Zona Terminal (`terminal-induk`, `terminal-kota`) | Rerata 71,01 dB(A) & 70,40 dB(A); puncak 08:00 & 16:00 (11/20 klip bising) |
| Zona Kawasan Wisata (`wisata-alun-alun`, `wisata-pantai`) | Rerata 69,27 dB(A) & 68,76 dB(A); puncak malam 20:00 & 19:00 (10/20 klip bising) |
| Ringkasan Kota (60 Klip Awal NoSQL) | Rerata 69,53 dB(A); puncak tertinggi 87,92 dB(A); 29 Bising (48,33%) & 31 Normal |

## Apa yang perlu dicek saat demonstrasi atau pengujian oleh dosen? {#checklist-demo}

- [ ] Buka tab Dashboard Lokasi untuk melihat profil 24 jam, garis batas KepmenLH 70,0 dB(A), Jam Paling Bising, dan Sumber Suara Dominan di 6 titik pantau.
- [ ] Uji unggah berkas audio nyata pada tab Unggah dan Analisis, pilih lokasi, zona, dan waktu rekam, lalu bandingkan hasil klasifikasi `2D-CNN` vs `SVM` / `RF` beserta citra Mel-Spectrogram.
- [ ] Periksa endpoint `/api/v1/health` untuk memastikan status koneksi database (`mongodb` di Coolify atau `mongomock` lokal) dan ketiga model sudah dimuat.
- [ ] Tinjau bagian Perbandingan Model dan lampiran Laporan Akhir apabila ingin memverifikasi kesesuaian angka dengan `reports/metrics/model_comparison.json`.
