# SiBising Kota — Design System (Option A: Civic Acoustic Observatory)

## Arah Visual & Kontrak
- **Mode**: Operate dalam palet **Civic Acoustic Observatory** gelap yang presisi untuk pemantauan kebisingan operasional Satpol PP & Dinas Lingkungan Hidup berdasarkan KepmenLH No. 48 Tahun 1996.
- **Latar & Permukaan**:
  - Canvas obsidian utama: `#0B1015` (`--color-canvas`)
  - Panel instrumen & pita KPI: `#131920` (`--color-surface`) dengan garis batas 1px `#1E2936` (`--color-border`)
  - Panel grafik analitis & input form: `#101822` (`--color-surface-subtle`)
  - Bar header tabel & rel progres: `#19212D` (`--color-surface-muted`)
  - Top command bar: `#121821`
- **Tinta & Kontras**:
  - Primer: `#F1F5F9` (`--color-ink`), Sekunder: `#B0BECB` (`--color-ink-secondary`), Redup: `#8294A7` (`--color-ink-muted`)
  - Tombol solid aksen zamrud (`#10D9A0`) memakai tinta gelap `#061A14` (`--color-accent-ink`) agar rasio kontras selalu memenuhi standar keterbacaan tinggi.
- **Aksen & Semantik Akustik**:
  - Aksen zamrud akustik & status normal (`<= 70.0 dB(A)`): `#10D9A0` pada latar `#0D2923` (`--color-normal-bg`)
  - Status bising (`> 70.0 dB(A)`): `#FF5A5F` (`--color-bising`, bar `#FF4D4F`) pada latar `#2B1418`
  - Garis batas & lencana ambang baku mutu: `#F59E0B` (`--color-threshold`, tinta `#0B1015`)
- **Tipografi**:
  - UI & label: `Public Sans` (dibundel lokal via `@fontsource/public-sans`)
  - Pengukuran akustik (`dB(A)`, rentang jam, probabilitas, metrik model): `JetBrains Mono` dengan `tabular-nums` (`.font-measure`)
- **Komponen Utama**:
  - Bilah komando horizontal atas (`56px` / `h-14`) berisi 5 tab navigasi utama, pil telemetri (`API · DB · 2D-CNN 8.37ms`), tombol CTA `Analisis Audio`, serta drawer responsif untuk layar kecil.
  - `DashboardView`: filter pill zona, strip telemetri 4 kolom bersekat hairline, grafik profil per jam (`Noise24hChart`) dengan garis batas `Baku Mutu 70 dB(A)`, komposisi 6 kelas sumber (`SourceBreakdownPanel`), matriks lokasi, dan halaman detail per lokasi.
  - `UploadAnalyzeView`: dropzone audio multi-format, indikator skala `dB(A)` terhadap batas `70.0 dB(A)`, probabilitas 6 kelas, serta preview Mel-Spectrogram dan pemutar audio.
  - `RecordingsHistoryView`: tabel terfilter dengan pemutar audio inline, dialog spektrogram (`<dialog>`), serta konfirmasi hapus dua langkah.
  - `ModelComparisonView`: perbandingan benchmark Random Forest vs SVM-RBF vs 2D-CNN dan tabel rujukan KepmenLH No. 48 Tahun 1996.
  - `HowItWorksView`: submenu sticky, breakdown 5 lapisan sistem, animasi interaktif 6 tahap pembuatan model (`ModelTrainingAnimation`), statistik pelatihan UrbanSound8K, diagram Archify tema gelap, endpoint API, dan skema koleksi NoSQL.
