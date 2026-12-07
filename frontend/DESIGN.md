# SiBising Kota — Design System (Operate Mode)

## Arah Visual & Kontrak
- **Mode**: Operate (Aplikasi operasional Satpol PP & Dinas Lingkungan Hidup untuk pemantauan kebisingan kota berbasis KepmenLH No. 48 Tahun 1996).
- **Latar & Permukaan**:
  - Canvas utama: `#F6F7F5` (`--color-canvas`)
  - Panel instrumen: `#FFFFFF` (`--color-surface`) dengan garis batas 1px `#DCE1DD` (`--color-border`)
  - Sidebar & well sekunder: `#EEF1EE` (`--color-surface-muted`)
- **Tinta & Kontras**:
  - Primer: `#11181C` (`--color-ink`), Sekunder: `#434E56`, Redup: `#5C6770` (seluruh rasio kontras ≥ 4.5:1)
- **Aksen & Semantik Akustik**:
  - Aksen primer dinas kota: `#0F5E59` (`--color-accent`)
  - Normal (≤ 70.0 dB(A)): `#116B45` pada latar `#E8F5EE`
  - Bising (> 70.0 dB(A)): `#B42318` pada latar `#FDECEC`
  - Garis batas ambang baku mutu: `#B45309` (`--color-threshold`)
- **Tipografi**:
  - UI & label: `Public Sans` (dibundel lokal via `@fontsource/public-sans`)
  - Pengukuran akustik (`dB(A)`, waktu jam, probabilitas, metrik model): `JetBrains Mono` dengan `tabular-nums` (`.font-measure`)
- **Komponen Utama**:
  - Shell navigasi kiri tetap (`256px` desktop, drawer responsif pada layar kecil) + header operasional
  - `DashboardView`: filter zona, strip telemetri 4 kolom, grafik profil 24 jam (`Noise24hChart`), komposisi 6 kelas sumber (`SourceBreakdownPanel`), matriks lokasi + halaman detail per lokasi
  - `UploadAnalyzeView`: dropzone audio multi-format + indikator skala dB(A) terhadap batas 70.0 dB(A) + probabilitas 6 kelas + Mel-Spectrogram & HTML5 audio
  - `RecordingsHistoryView`: tabel filterable dengan pemutar audio inline, dialog spektrogram (`<dialog>`), dan konfirmasi hapus dua langkah
  - `ModelComparisonView`: perbandingan benchmark RF vs SVM vs 2D-CNN + tabel rujukan KepmenLH No. 48 Tahun 1996
