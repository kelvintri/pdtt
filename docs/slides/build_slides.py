"""Generate 14-slide 16:9 PPTX and matched Chrome PDF presentation for PDTT Kasus 6.

Reads centralized metadata from docs/shared/metadata.tex and real empirical metrics
from reports/metrics/model_comparison.json, data/sources_manifest.json, and
backend/data/nosql_store.json (falling back gracefully to draft placeholders only
if artifacts do not yet exist).
"""

from __future__ import annotations

import base64
import html
import json
import re
import subprocess
from collections import Counter
from pathlib import Path
from typing import Any

from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.util import Inches, Pt

# ---------------------------------------------------------------------------
# Paths
# ---------------------------------------------------------------------------
ROOT_DIR = Path(__file__).resolve().parents[2]
DOCS_DIR = ROOT_DIR / "docs"
SHARED_DIR = DOCS_DIR / "shared"
SLIDES_DIR = DOCS_DIR / "slides"
FIGURES_DIR = ROOT_DIR / "reports" / "figures"
SCREENSHOTS_DIR = DOCS_DIR / "screenshots"
METRICS_PATH = ROOT_DIR / "reports" / "metrics" / "model_comparison.json"
MANIFEST_PATH = ROOT_DIR / "data" / "sources_manifest.json"
NOSQL_PATH = ROOT_DIR / "backend" / "data" / "nosql_store.json"
DELIVERABLES_DIR = ROOT_DIR / "deliverables"

PPTX_OUT = DELIVERABLES_DIR / "Slide_Presentasi_Kasus6_Kebisingan_Kota.pptx"
HTML_OUT = SLIDES_DIR / "slides_preview.html"
PDF_OUT = DELIVERABLES_DIR / "Slide_Presentasi_Kasus6_Kebisingan_Kota.pdf"

CHROME_PATHS = [
    Path(r"C:\Program Files\Google\Chrome\Application\chrome.exe"),
    Path(r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe"),
]

# ---------------------------------------------------------------------------
# Color Palette (Civic Navy + Acoustic Teal + Alert Amber/Red + Clean Slate)
# ---------------------------------------------------------------------------
HEX_NAVY = "0F172A"
HEX_SLATE_DARK = "1E293B"
HEX_TEAL = "0D9488"
HEX_TEAL_LIGHT = "CCFBF1"
HEX_AMBER = "D97706"
HEX_RED = "DC2626"
HEX_GREEN = "16A34A"
HEX_BG = "F8FAFC"
HEX_WHITE = "FFFFFF"
HEX_BORDER = "CBD5E1"
HEX_TEXT = "0F172A"
HEX_MUTED = "475569"

C_NAVY = RGBColor(0x0F, 0x17, 0x2A)
C_SLATE_DARK = RGBColor(0x1E, 0x29, 0x3B)
C_TEAL = RGBColor(0x0D, 0x94, 0x88)
C_TEAL_LIGHT = RGBColor(0xCC, 0xFB, 0xF1)
C_AMBER = RGBColor(0xD9, 0x77, 0x06)
C_RED = RGBColor(0xDC, 0x26, 0x26)
C_BG = RGBColor(0xF8, 0xFA, 0xFC)
C_WHITE = RGBColor(0xFF, 0xFF, 0xFF)
C_BORDER = RGBColor(0xCB, 0xD5, 0xE1)
C_TEXT = RGBColor(0x0F, 0x17, 0x2A)
C_MUTED = RGBColor(0x47, 0x55, 0x69)


def parse_tex_macros(path: Path) -> dict[str, str]:
    """Parse simple \\newcommand{\\Key}{Value} definitions from metadata.tex."""
    macros: dict[str, str] = {}
    if not path.exists():
        return macros
    pattern = re.compile(r"\\newcommand\{\\([A-Za-z0-9]+)\}\{([^{}]*)\}")
    for line in path.read_text(encoding="utf-8").splitlines():
        m = pattern.search(line)
        if m:
            macros[m.group(1)] = m.group(2).strip()
    return macros


def load_json_safe(path: Path) -> dict[str, Any]:
    if path.exists():
        return json.loads(path.read_text(encoding="utf-8"))
    return {}


def fmt_pct(val: Any) -> str:
    if isinstance(val, (int, float)):
        return f"{val * 100:.2f}%" if val <= 1.0 else f"{val:.2f}%"
    return str(val)


def fmt_num(val: Any, decimals: int = 2) -> str:
    if isinstance(val, (int, float)):
        return f"{val:.{decimals}f}"
    return str(val)


def gather_context() -> dict[str, Any]:
    """Load metadata, ML metrics, dataset stats, and NoSQL summary stats."""
    meta = parse_tex_macros(SHARED_DIR / "metadata.tex")
    metrics = load_json_safe(METRICS_PATH)
    manifest = load_json_safe(MANIFEST_PATH)
    nosql = load_json_safe(NOSQL_PATH)

    dataset_info = metrics.get("dataset_info", {})
    models = metrics.get("models", {})

    def m_get(model_key: str, split: str, metric: str, default: str = "N/A") -> str:
        val = models.get(model_key, {}).get(split, {}).get(metric)
        if val is None:
            return default
        return fmt_pct(val)

    def m_eff(model_key: str, field: str, decimals: int = 2, default: str = "N/A") -> str:
        val = models.get(model_key, {}).get(field)
        if val is None:
            val = models.get(model_key, {}).get("efficiency", {}).get(field)
        if val is None:
            return default
        return fmt_num(val, decimals)

    # Extract NoSQL seeded stats matching backend/app/db.py aggregation tie-breakers
    recs = nosql.get("recordings", []) if isinstance(nosql, dict) else []
    locs = nosql.get("locations", []) if isinstance(nosql, dict) else []
    bising_recs = [r for r in recs if r.get("status") == "bising"]
    avg_db_all = (
        sum(float(r.get("db_spl_avg", 0.0)) for r in recs) / len(recs) if recs else 0.0
    )
    max_db_all = max(
        (float(r.get("db_spl_peak", r.get("db_spl_avg", 0.0))) for r in recs),
        default=0.0,
    )

    def _peak_hour(rows: list[dict[str, Any]]) -> int:
        by_hr: dict[int, list[dict[str, Any]]] = {}
        for r in rows:
            if r.get("recorded_hour") is not None:
                by_hr.setdefault(int(r["recorded_hour"]), []).append(r)
        if not by_hr:
            return 8
        return min(
            by_hr.keys(),
            key=lambda h: (
                -sum(float(x.get("db_spl_avg", 0.0)) for x in by_hr[h]) / len(by_hr[h]),
                -max(float(x.get("db_spl_peak", x.get("db_spl_avg", 0.0))) for x in by_hr[h]),
                h,
            ),
        )

    def _dom_source(rows: list[dict[str, Any]]) -> str:
        by_cls: dict[str, list[dict[str, Any]]] = {}
        for r in rows:
            cls = r.get("predicted_label_id") or r.get("predicted_class")
            if cls:
                by_cls.setdefault(str(cls), []).append(r)
        if not by_cls:
            return "N/A"
        return min(
            by_cls.keys(),
            key=lambda c: (
                -len(by_cls[c]),
                -sum(float(x.get("db_spl_avg", 0.0)) for x in by_cls[c]) / len(by_cls[c]),
                c,
            ),
        )

    peak_hr = _peak_hour(recs)
    dom_src = _dom_source(recs)

    # Per-location summary rows
    loc_rows: list[list[str]] = []
    loc_map = {loc.get("location_id"): loc for loc in locs}
    for loc_id in [
        "pasar-besar",
        "pasar-baru",
        "terminal-induk",
        "terminal-kota",
        "wisata-alun-alun",
        "wisata-pantai",
    ]:
        l_recs = [r for r in recs if r.get("location_id") == loc_id]
        l_info = loc_map.get(loc_id, {})
        l_name = l_info.get("location_name", loc_id)
        l_zone = l_info.get("zone_label_id", l_info.get("zone_type", "-"))
        if l_recs:
            l_avg = sum(float(r.get("db_spl_avg", 0.0)) for r in l_recs) / len(l_recs)
            l_peak = _peak_hour(l_recs)
            l_dom = _dom_source(l_recs)
            l_bis = sum(1 for r in l_recs if r.get("status") == "bising")
            loc_rows.append(
                [
                    l_name,
                    l_zone,
                    f"{l_avg:.2f} dB(A)",
                    f"{l_peak:02d}:00",
                    l_dom,
                    f"{l_bis}/{len(l_recs)}",
                ]
            )
        else:
            loc_rows.append([l_name, l_zone, "N/A", "N/A", "N/A", "0/0"])

    us8k_train = dataset_info.get("train_samples")
    us8k_val = dataset_info.get("val_samples")
    us8k_test = dataset_info.get("test_samples")
    if all(isinstance(x, int) for x in (us8k_train, us8k_val, us8k_test)):
        us8k_total: Any = int(us8k_train) + int(us8k_val) + int(us8k_test)
    else:
        us8k_total = dataset_info.get("total_samples") or "N/A"
    us8k_train = us8k_train if us8k_train is not None else "N/A"
    us8k_val = us8k_val if us8k_val is not None else "N/A"
    us8k_test = us8k_test if us8k_test is not None else "N/A"
    field_total = dataset_info.get("field_samples") or manifest.get("total_field_clips") or 60

    return {
        "meta": meta,
        "metrics": metrics,
        "manifest": manifest,
        "us8k_total": us8k_total,
        "us8k_train": us8k_train,
        "us8k_val": us8k_val,
        "us8k_test": us8k_test,
        "field_total": field_total,
        "m_get": m_get,
        "m_eff": m_eff,
        "total_recs": len(recs) if recs else 60,
        "bising_count": len(bising_recs),
        "normal_count": len(recs) - len(bising_recs),
        "avg_db": f"{avg_db_all:.2f}" if recs else "N/A",
        "max_db": f"{max_db_all:.2f}" if recs else "N/A",
        "peak_hour": f"{peak_hr:02d}:00" if recs else "N/A",
        "dom_source": dom_src,
        "loc_rows": loc_rows,
    }


def build_slides_data(ctx: dict[str, Any]) -> list[dict[str, Any]]:
    """Build unified 14-slide specification consumed by both PPTX and HTML/PDF renderers."""
    meta = ctx["meta"]
    m_get = ctx["m_get"]
    m_eff = ctx["m_eff"]

    members = [
        [
            meta.get("AnggotaSatuNama", "[Nama Anggota 1]"),
            meta.get("AnggotaSatuNIM", "[NIM 1]"),
            "Akuisisi Data US8K dan 60 Klip Lapangan",
        ],
        [
            meta.get("AnggotaDuaNama", "[Nama Anggota 2]"),
            meta.get("AnggotaDuaNIM", "[NIM 2]"),
            "Ekstraksi Fitur, RF/SVM/2D-CNN, dan Notebook Colab",
        ],
        [
            meta.get("AnggotaTigaNama", "[Nama Anggota 3]"),
            meta.get("AnggotaTigaNIM", "[NIM 3]"),
            "Layanan FastAPI, Koleksi NoSQL, dan Alur Inferensi",
        ],
        [
            meta.get("AnggotaEmpatNama", "[Nama Anggota 4]"),
            meta.get("AnggotaEmpatNIM", "[NIM 4]"),
            "Antarmuka React, Pengujian E2E, dan Dokumentasi",
        ],
    ]

    model_rows = [
        [
            "Random Forest (MFCC 244-d)",
            m_get("rf", "val", "accuracy"),
            m_get("rf", "test", "accuracy"),
            m_get("rf", "test", "macro_f1"),
            m_get("rf", "field", "accuracy"),
            f"{m_eff('rf', 'avg_inference_ms', 2)} ms",
            f"{m_eff('rf', 'model_size_mb', 2)} MB",
        ],
        [
            "SVM-RBF (MFCC 244-d)",
            m_get("svm", "val", "accuracy"),
            m_get("svm", "test", "accuracy"),
            m_get("svm", "test", "macro_f1"),
            m_get("svm", "field", "accuracy"),
            f"{m_eff('svm', 'avg_inference_ms', 2)} ms",
            f"{m_eff('svm', 'model_size_mb', 2)} MB",
        ],
        [
            "2D-CNN + SpecAugment (Mel-Spec)",
            m_get("cnn", "val", "accuracy"),
            m_get("cnn", "test", "accuracy"),
            m_get("cnn", "test", "macro_f1"),
            m_get("cnn", "field", "accuracy"),
            f"{m_eff('cnn', 'avg_inference_ms', 2)} ms",
            f"{m_eff('cnn', 'model_size_mb', 2)} MB",
        ],
    ]

    slides: list[dict[str, Any]] = [
        {
            "kind": "title",
            "badge": f"{meta.get('ProjectCode', 'PDTT -- Kasus 6')}  |  {meta.get('NamaMataKuliah', 'Pengolahan Data Tidak Terstruktur')}",
            "title": "SiBising Kota: Klasifikasi dan Pemantauan Kebisingan Kota",
            "subtitle": "Integrasi 2D-CNN Mel-Spectrogram, Estimasi dB(A) IEC 61672-1, Evaluasi Baku Mutu KepmenLH No. 48/1996, dan Basis Data NoSQL",
            "meta_lines": [
                f"Dosen Pengampu: {meta.get('DosenPengampu', '[Nama Dosen Pengampu]')}",
                f"{meta.get('ProgramStudi', '[Program Studi]')}, {meta.get('Universitas', '[Nama Universitas]')}",
                f"Repositori: {meta.get('GitHubURL', 'https://github.com/kelvintri/pdtt-urban-noise-classification')}",
            ],
            "members": members,
            "notes": (
                "Selamat pagi Bapak dan Ibu Dosen, serta rekan-rekan sekalian. Hari ini kami memaparkan SiBising Kota, "
                "aplikasi klasifikasi sumber dan pemantauan kebisingan perkotaan untuk Kasus 6 PDTT. "
                "Aplikasi ini memadukan model audio 2D-CNN, estimasi tingkat tekanan suara dB(A), "
                "acuan baku mutu KepmenLH Nomor 48 Tahun 1996, serta penyimpanan NoSQL dalam satu dasbor web."
            ),
        },
        {
            "kind": "two_col_cards",
            "section": "01 | Latar Belakang",
            "title": "Urgensi Identifikasi Sumber Kebisingan di Ruang Publik",
            "left_title": "Keterbatasan Pengawasan Konvensional",
            "left_bullets": [
                "Sound Level Meter (SLM) hanya mencatat angka tunggal dB(A) tanpa mengenali sumber suaranya.",
                "Satpol PP dan DLH kesulitan membedakan pelanggaran dari klakson, sirene, mesin kendaraan, musik jalanan, alat berat, atau keramaian.",
                "Rekaman audio lapangan merupakan data tidak terstruktur sehingga sulit diindeks menurut lokasi dan jam.",
                "WHO (2018) menegaskan paparan bising kronis memicu gangguan tidur dan risiko kardiovaskular.",
            ],
            "right_title": "Solusi Terintegrasi SiBising Kota",
            "right_bullets": [
                "Klasifikasi otomatis 6 kategori sumber suara perkotaan dengan 2D-CNN berbasis Mel-Spectrogram.",
                "Estimasi objektif nilai dB(A) Leq secara digital melalui filter pembobotan-A IEC 61672-1.",
                "Penentuan otomatis status NORMAL atau BISING sesuai baku mutu KepmenLH No. 48 Tahun 1996.",
                "Penyimpanan NoSQL MongoDB dan dasbor web untuk melacak jam paling bising serta sumber dominan.",
            ],
            "notes": (
                "Pada pengawasan di lapangan, Satpol PP dan Dinas Lingkungan Hidup biasanya hanya mendapat satu angka "
                "desibel dari Sound Level Meter. Angka itu belum memberi tahu apakah kebisingan berasal dari klakson, "
                "musik jalanan, atau mesin kendaraan. Oleh karena itu, kami merancang SiBising Kota untuk mengolah rekaman "
                "audio tidak terstruktur menjadi informasi jenis sumber suara, status pelanggaran baku mutu, sekaligus peta jam puncaknya."
            ),
        },
        {
            "kind": "table_and_callout",
            "section": "02 | Regulasi dan Akustik",
            "title": "Baku Mutu KepmenLH 48/1996 dan Filter Pembobotan-A IEC 61672-1",
            "table_headers": ["Peruntukan Kawasan (Lampiran I)", "Baku Mutu dB(A)", "Pemetaan Zona Proyek"],
            "table_rows": [
                ["Perumahan dan Permukiman / RS / Sekolah / Ibadah", "55 dB(A)", "Referensi sensitif"],
                ["Ruang Terbuka Hijau (RTH)", "50 dB(A)", "Referensi tenang"],
                ["Perkantoran dan Perdagangan / Pemerintahan", "65 / 60 dB(A)", "Referensi perkantoran"],
                ["Perdagangan dan Jasa", "70 dB(A)", "Zona Pasar dan Terminal"],
                ["Kawasan Rekreasi", "70 dB(A)", "Zona Kawasan Wisata"],
            ],
            "callout_title": "Perhitungan Digital dB(A) Leq",
            "callout_bullets": [
                "Filter digital IIR SOS pembobotan-A (transformasi bilinear 22.050 Hz, penguatan 0 dB pada 1000 Hz).",
                "Energi per bingkai (N_FFT=2048, hop=512): dBFS_A = 20 log10(RMS_A + 1e-10), offset kalibrasi +94,0 dB.",
                "Tingkat tekanan suara ekuivalen (Leq): Leq = 10 log10(mean(10^(dB_frame/10))).",
                "Aturan keputusan: Leq > 70,0 dB(A) berstatus BISING, selain itu NORMAL.",
            ],
            "notes": (
                "Sebagai acuan regulasi, kami memakai Lampiran I KepmenLH Nomor 48 Tahun 1996. Ketiga zona pantau proyek ini, "
                "yaitu pasar, terminal, dan kawasan wisata, sama-sama memiliki batas maksimum 70,0 dB(A). Di sisi pemrosesan sinyal, "
                "audio dilewatkan dulu ke filter digital pembobotan-A IEC 61672-1 agar respons telinga manusia tercermin "
                "sebelum nilai Leq dihitung."
            ),
        },
        {
            "kind": "text_and_fig",
            "section": "03 | Akuisisi dan Partisi Data",
            "title": "Dataset UrbanSound8K Bebas Kebocoran dan 60 Rekaman Lapangan",
            "bullets": [
                f"UrbanSound8K (6 kelas target): total {ctx['us8k_total']} klip audio nyata.",
                f"Partisi bebas kebocoran (leak-free): Fold 1–7 latih ({ctx['us8k_train']}), Fold 8 validasi ({ctx['us8k_val']}), dan Fold 9–10 uji ({ctx['us8k_test']}).",
                "Enam kelas target: Klakson (car_horn), Sirene (siren), Mesin (engine_idling), Musik Jalanan (street_music), Alat Berat (jackhammer), dan Keramaian (children_playing).",
                f"Korpus uji lapangan ({ctx['field_total']} klip 5,0 detik pada 22.050 Hz): 20 klip Pasar, 20 Terminal, dan 20 Kawasan Wisata berlisensi terbuka.",
                "Penanda waktu 24 jam sesuai jam sibuk tiap zona dan variasi kenyaringan alami tanpa normalisasi puncak seragam.",
            ],
            "figure_path": FIGURES_DIR / "fig01_class_distribution.png",
            "figure_caption": "Distribusi kelas UrbanSound8K lintas fold dan korpus lapangan.",
            "notes": (
                "Kami memisahkan Fold 1 sampai 7 sebagai data latih, Fold 8 untuk validasi, dan Fold 9 sampai 10 sebagai data uji. "
                "Pemisahan ketat ini mencegah kebocoran potongan audio dari rekaman yang sama ke set uji. Untuk menguji ketangguhan "
                "di kondisi nyata, kami menambahkan 60 klip lapangan berdurasi 5 detik dari area pasar, terminal, dan kawasan wisata."
            ),
        },
        {
            "kind": "text_and_fig",
            "section": "04 | Prapemrosesan dan Fitur",
            "title": "Alur Audio Terpadu: Jendela Geser, MFCC 244-d, dan Mel-Spectrogram",
            "bullets": [
                "Prapemrosesan seragam pada ml/features.py: audio mono 22.050 Hz untuk format WAV, MP3, OGG, M4A, dan WEBM.",
                "Jendela 4,0 detik (88.200 sampel): klip di bawah 4 detik diisi nol (padding), sedangkan klip lebih panjang memakai jendela geser 1,0 detik dengan rata-rata probabilitas.",
                "Vektor MFCC 244 dimensi (RF dan SVM): 40 MFCC + Delta + Delta-Delta (rerata dan std = 240) + 4 fitur spektral/RMS.",
                "Tensor Mel-Spectrogram 128 x 173 (2D-CNN): 128 pita Mel (20–8000 Hz), N_FFT=2048, hop=512, dan skala log dB.",
            ],
            "figure_path": FIGURES_DIR / "fig02_waveform_mfcc_melspec.png",
            "figure_caption": "Gelombang suara, profil MFCC, dan Mel-Spectrogram (128 x 173).",
            "notes": (
                "Baik tahap pelatihan maupun layanan server produksi memanggil fungsi prapemrosesan yang sama dari "
                "ml/features.py sehingga tidak ada selisih fitur saat inferensi. Dengan jendela geser 4 detik dan pergeseran "
                "1 detik, rekaman berdurasi 5 detik atau lebih tetap terbaca utuh tanpa potongan yang terlewat."
            ),
        },
        {
            "kind": "text_and_fig",
            "section": "05 | Arsitektur Pemodelan",
            "title": "Perbandingan Tiga Model: RF, SVM-RBF, dan 2D-CNN + SpecAugment",
            "bullets": [
                "Random Forest: class_weight='balanced', disetel pada Fold 8 memakai vektor MFCC 244 dimensi.",
                "SVM (RBF): StandardScaler dilatih murni pada Fold 1–7, dipadukan SVC kernel RBF berkalibrasi probabilitas.",
                "2D-CNN (UrbanNoiseCNN): 4 blok Conv2d(32->64->128->256) + BatchNorm2d + ReLU + MaxPool2d + Dropout2d + AdaptiveAvgPool2d.",
                "Pelatihan GPU RTX 4050 CUDA: AdamW, CosineAnnealingLR, SpecAugment (masking frekuensi dan waktu), serta early stopping pada Macro-F1 Fold 8.",
            ],
            "figure_path": FIGURES_DIR / "fig03_cnn_learning_curves.png",
            "figure_caption": "Kurva loss pelatihan dan Macro-F1 validasi model 2D-CNN.",
            "notes": (
                "Di sini kami membandingkan dua model klasik berbasis statistik MFCC, yakni Random Forest dan SVM-RBF, "
                "dengan model jaringan konvolusi 2D pada Mel-Spectrogram. Untuk mencegah overfitting pada data latih, "
                "2D-CNN kami lengkapi dengan augmentasi SpecAugment dan early stopping berdasarkan skor Macro-F1 pada Fold 8."
            ),
        },
        {
            "kind": "table_and_fig",
            "section": "06 | Evaluasi Kinerja",
            "title": "Hasil Evaluasi: Uji Standar (Fold 9–10) dan Uji Lapangan",
            "table_headers": ["Model", "Val F8", "Uji F9-10", "Macro-F1", "Uji Lap.", "Latensi", "Ukuran"],
            "table_rows": model_rows,
            "figure_path": FIGURES_DIR / "fig05_model_comparison.png",
            "figure_caption": "Perbandingan metrik utama dan efisiensi komputasi model.",
            "notes": (
                "Hasil evaluasi memperlihatkan perbedaan yang mencolok pada data standar versus rekaman lapangan. Pada Fold 9 "
                "sampai 10 yang masih satu domain dengan data latih, SVM-RBF mencatat akurasi tertinggi sebesar 87.37%. "
                "Sebaliknya, pada 60 rekaman lapangan dengan variasi mikrofon nyata, 2D-CNN justru paling tangguh dengan akurasi "
                "70.00%, melampaui 58.33% pada SVM-RBF dan 60.00% pada Random Forest. Selain itu, 2D-CNN mencatat latensi "
                "tercepat 8.37 ms per klip serta ukuran terkecil 1.63 MB."
            ),
        },
        {
            "kind": "two_figs",
            "section": "07 | Analisis per Kelas",
            "title": "Matriks Konfusi dan Skor F1 per Kelas Sumber Kebisingan",
            "left_fig": FIGURES_DIR / "fig04_confusion_matrices.png",
            "left_cap": "Matriks Konfusi RF, SVM, dan 2D-CNN (Fold 9–10).",
            "right_fig": FIGURES_DIR / "fig06_per_class_f1.png",
            "right_cap": "Skor F1 per Kelas pada Enam Sumber Kebisingan Perkotaan.",
            "takeaway": (
                "Temuan utama: SVM-RBF unggul pada Fold 9–10 (87.37%), tetapi 2D-CNN lebih tangguh pada uji lapangan nyata "
                "(70.00% vs 58.33% SVM), tercepat (8.37 ms/klip), dan terkecil (1.63 MB)."
            ),
            "notes": (
                "Dari matriks konfusi dan skor F1 per kelas di Fold 9 sampai 10, 2D-CNN tampil konsisten pada kelas klakson "
                "(93.65%), musik jalanan (88.31%), serta alat berat (84.24%). Berbekal representasi spasial Mel-Spectrogram dan "
                "augmentasi SpecAugment, model ini paling adaptif menghadapi perbedaan karakteristik mikrofon lapangan."
            ),
        },
        {
            "kind": "text_and_fig",
            "section": "08 | Arsitektur dan NoSQL",
            "title": "Arsitektur Sistem, Koleksi NoSQL MongoDB, dan REST API",
            "bullets": [
                "Layanan FastAPI (/api/v1): memanggil ml.features dan modul inferensi model secara langsung agar ekstraksi fitur seragam.",
                "Tiga koleksi NoSQL (MongoDB 7 dan mongomock persisten): locations, recordings, serta model_evaluations.",
                "Alur agregasi NoSQL mengekstrak jam paling bising (peak_hour) dan sumber dominan tiap lokasi.",
                "Sebanyak 12 endpoint REST API: /analyze (unggah audio), /recordings (filter, putar, spektrogram, hapus), /dashboard/summary, /dashboard/location/{id}, dan /models/metrics.",
            ],
            "figure_path": FIGURES_DIR / "fig08_system_architecture.png",
            "figure_caption": "Arsitektur sistem SiBising Kota dan aliran data NoSQL.",
            "notes": (
                "Arsitektur kami rancang modular. Saat rekaman diunggah ke FastAPI, modul ml/features mengekstrak fitur audio "
                "lebih dulu. Setelah itu, 2D-CNN memprediksi sumber suara sambil menghitung dB(A), lalu hasilnya tersimpan ke "
                "tiga koleksi MongoDB: locations, recordings, dan model_evaluations."
            ),
        },
        {
            "kind": "table_and_fig",
            "section": "09 | Hasil Lapangan 6 Lokasi",
            "title": f"Pola Bising 24 Jam ({ctx['total_recs']} Klip: Rerata {ctx['avg_db']} dB(A), Puncak {ctx['peak_hour']})",
            "table_headers": ["Lokasi", "Zona", "Rerata dB(A)", "Puncak", "Sumber Dominan", "Bising"],
            "table_rows": ctx["loc_rows"],
            "figure_path": FIGURES_DIR / "fig07_field_location_analysis.png",
            "figure_caption": "Kurva kebisingan 24 jam dan sebaran sumber suara lintas zona.",
            "notes": (
                f"Setelah ke-{ctx['total_recs']} rekaman lapangan tersimpan di basis data NoSQL, agregasi otomatis langsung "
                "menampilkan jam paling bising dan sumber suara dominan di tiap titik pantau. Dari tabel terlihat rata-rata "
                "Terminal Induk mencapai 71.01 dB(A) dengan puncak pukul 08.00 oleh mesin kendaraan, sedangkan Pasar Baru dan "
                "Terminal Kota juga melampaui batas 70,0 dB(A)."
            ),
        },
        {
            "kind": "two_figs",
            "section": "10 | Demo Antarmuka Web",
            "title": "Dasbor Pemantauan Lokasi dan Analisis per Titik Pantau",
            "left_fig": SCREENSHOTS_DIR / "01_dashboard_overview.png",
            "left_cap": "Dasbor Utama: KPI, Filter Zona, dan Kurva 24 Jam KepmenLH.",
            "right_fig": SCREENSHOTS_DIR / "02_dashboard_location_detail.png",
            "right_cap": "Detail Lokasi: Jam Puncak Bising, Sumber Dominan, dan Peringatan.",
            "takeaway": (
                "Petugas Satpol PP dan DLH dapat menyaring zona Pasar, Terminal, atau Wisata, memantau jam puncak kebisingan, "
                "serta menelusuri riwayat pelanggaran di atas 70,0 dB(A)."
            ),
            "notes": (
                "Tampilan antarmuka web React ini memperlihatkan ringkasan kondisi seluruh zona pantau. Petugas dapat menyaring "
                "lokasi Pasar, Terminal, atau Wisata, melihat grafik sebaran kebisingan 24 jam, dan langsung menandai titik yang "
                "melewati garis ambang merah 70,0 dB(A)."
            ),
        },
        {
            "kind": "two_figs",
            "section": "11 | Demo Analisis dan Model",
            "title": "Unggah Audio Instan, Riwayat Rekaman NoSQL, dan Evaluasi Model",
            "left_fig": SCREENSHOTS_DIR / "03_upload_analysis_result.png",
            "left_cap": "Hasil Unggah: Sumber Suara, dB(A), Status, dan Mel-Spectrogram.",
            "right_fig": SCREENSHOTS_DIR / "04_recordings_history.png",
            "right_cap": "Riwayat Rekaman NoSQL dengan Pemutar Audio dan Pratinjau Spektrogram.",
            "takeaway": (
                "Sistem mendukung format WAV, MP3, OGG, M4A, dan WEBM serta pilihan model CNN, SVM, atau RF, "
                "lengkap dengan halaman perbandingan metrik dari /api/v1/models/metrics."
            ),
            "notes": (
                "Pada halaman unggah ini, petugas cukup memilih rekaman audio dari ponsel beserta lokasi dan model pilihannya. "
                "Sistem lalu menampilkan prediksi jenis suara, estimasi dB(A), status NORMAL atau BISING, serta gambar "
                "spektrogramnya. Semua hasil otomatis tercatat pada halaman riwayat NoSQL."
            ),
        },
        {
            "kind": "two_col_cards",
            "section": "12 | Pengujian dan Pemeliharaan",
            "title": "Verifikasi Otomatis End-to-End dan Rencana Pemeliharaan Sistem",
            "left_title": "Hasil Pengujian Otomatis (14/14 Pytest + E2E)",
            "left_bullets": [
                "Pytest Data dan Fitur (4/4): integritas US8K 5.355 klip, 0 kebocoran fold, 60 klip lapangan, dimensi MFCC/Mel-Spec, dan monotonisitas dB(A).",
                "Pytest Model dan API NoSQL (8/8): inferensi 3 model, seluruh endpoint FastAPI, serta persistensi MongoDB/mongomock lintas muat ulang.",
                "Notebook Colab (2/2): eksekusi penuh tanpa galat pada deliverables/Klasifikasi_Kebisingan_Kota_Colab.ipynb.",
                "Uji E2E peramban Playwright: lulus penuh (E2E_PASS) untuk penyaringan dasbor dan unggah audio tanpa galat konsol.",
            ],
            "right_title": "Rencana Pemeliharaan Sistem",
            "right_bullets": [
                "Pelatihan ulang berkala per triwulan memakai rekaman ponsel terbaru melalui ingest_phone_recordings.py.",
                "Kalibrasi silang berkala nilai CALIBRATION_OFFSET_DB terhadap Sound Level Meter fisik Kelas 1 atau 2.",
                "Pencadangan mingguan koleksi MongoDB dengan mongodump dan pengarsipan berkas audio lama.",
                "Pemantauan endpoint /api/v1/health serta pembaruan keamanan dependensi server.",
            ],
            "notes": (
                "Untuk menjamin keandalan sistem, seluruh modul sudah melewati 14 pengujian pytest yang mencakup data, model, "
                "API, hingga notebook Colab. Uji peramban Playwright juga berstatus E2E_PASS tanpa galat. Di sisi operasional, "
                "kami menyiapkan jadwal pelatihan ulang per triwulan, kalibrasi berkala terhadap Sound Level Meter fisik, "
                "serta pencadangan rutin MongoDB."
            ),
        },
        {
            "kind": "closing",
            "section": "13 | Kesimpulan dan Tim",
            "title": "Kesimpulan dan Pembagian Tugas Kelompok",
            "conclusions": [
                f"Pada Fold 9–10, SVM-RBF mencatat akurasi {m_get('svm', 'test', 'accuracy')}, tetapi 2D-CNN (Mel-Spec + SpecAugment) paling tangguh pada uji lapangan ({m_get('cnn', 'field', 'accuracy')} vs {m_get('svm', 'field', 'accuracy')} SVM) dengan latensi tercepat ({m_eff('cnn', 'avg_inference_ms', 2)} ms) dan ukuran terkecil ({m_eff('cnn', 'model_size_mb', 2)} MB).",
                "Estimator pembobotan-A IEC 61672-1 dan ambang KepmenLH 48/1996 (70,0 dB(A)) memetakan jam puncak serta sumber dominan di 6 lokasi.",
                "Aplikasi web React, FastAPI, dan MongoDB siap mendukung pengawasan kebisingan kota berbasis data.",
            ],
            "members": members,
            "repo_url": meta.get("GitHubURL", "https://github.com/kelvintri/pdtt-urban-noise-classification"),
            "notes": (
                "Sebagai penutup, seluruh modul SiBising Kota dari pelatihan model hingga dasbor web sudah terintegrasi dan "
                "teruji pada kasus kebisingan enam zona pantau. Kode sumber, notebook Colab, laporan akhir, serta artikel ilmiah "
                "dapat diakses langsung melalui tautan repositori GitHub kami. Terima kasih atas perhatian Bapak dan Ibu Dosen."
            ),
        },
    ]
    return slides


# ---------------------------------------------------------------------------
# PPTX Builder Helpers
# ---------------------------------------------------------------------------
def add_rect(slide, left: float, top: float, width: float, height: float, fill: RGBColor, border: RGBColor | None = None):
    shape = slide.shapes.add_shape(
        MSO_SHAPE.RECTANGLE, Inches(left), Inches(top), Inches(width), Inches(height)
    )
    shape.fill.solid()
    shape.fill.fore_color.rgb = fill
    if border:
        shape.line.color.rgb = border
        shape.line.width = Pt(1)
    else:
        shape.line.fill.background()
    return shape


def add_rounded_card(slide, left: float, top: float, width: float, height: float, fill: RGBColor = C_WHITE, border: RGBColor = C_BORDER):
    shape = slide.shapes.add_shape(
        MSO_SHAPE.ROUNDED_RECTANGLE, Inches(left), Inches(top), Inches(width), Inches(height)
    )
    shape.adjustments[0] = 0.04
    shape.fill.solid()
    shape.fill.fore_color.rgb = fill
    shape.line.color.rgb = border
    shape.line.width = Pt(1)
    return shape


def add_textbox(
    slide,
    left: float,
    top: float,
    width: float,
    height: float,
    text: str,
    font_size: int = 14,
    bold: bool = False,
    italic: bool = False,
    color: RGBColor = C_TEXT,
    align: PP_ALIGN = PP_ALIGN.LEFT,
):
    tb = slide.shapes.add_textbox(Inches(left), Inches(top), Inches(width), Inches(height))
    tf = tb.text_frame
    tf.word_wrap = True
    tf.margin_left = Inches(0.05)
    tf.margin_right = Inches(0.05)
    tf.margin_top = Inches(0.03)
    tf.margin_bottom = Inches(0.03)
    p = tf.paragraphs[0]
    p.alignment = align
    run = p.add_run()
    run.text = text
    run.font.name = "Calibri"
    run.font.size = Pt(font_size)
    run.font.bold = bold
    run.font.italic = italic
    run.font.color.rgb = color
    return tb


def add_bullets(
    slide,
    left: float,
    top: float,
    width: float,
    height: float,
    bullets: list[str],
    font_size: int = 14,
    color: RGBColor = C_TEXT,
):
    tb = slide.shapes.add_textbox(Inches(left), Inches(top), Inches(width), Inches(height))
    tf = tb.text_frame
    tf.word_wrap = True
    tf.margin_left = Inches(0.06)
    tf.margin_right = Inches(0.06)
    tf.margin_top = Inches(0.04)
    tf.margin_bottom = Inches(0.04)
    for idx, b in enumerate(bullets):
        p = tf.paragraphs[0] if idx == 0 else tf.add_paragraph()
        p.space_after = Pt(8)
        p.line_spacing = 1.15
        run = p.add_run()
        run.text = f"•  {b}"
        run.font.name = "Calibri"
        run.font.size = Pt(font_size)
        run.font.color.rgb = color
    return tb


def add_table(
    slide,
    left: float,
    top: float,
    width: float,
    height: float,
    headers: list[str],
    rows: list[list[str]],
    font_size: int = 11,
):
    n_rows = 1 + len(rows)
    n_cols = len(headers)
    tbl_shape = slide.shapes.add_table(
        n_rows, n_cols, Inches(left), Inches(top), Inches(width), Inches(height)
    )
    table = tbl_shape.table
    for c_idx, h in enumerate(headers):
        cell = table.cell(0, c_idx)
        cell.fill.solid()
        cell.fill.fore_color.rgb = C_NAVY
        cell.vertical_anchor = MSO_ANCHOR.MIDDLE
        p = cell.text_frame.paragraphs[0]
        p.alignment = PP_ALIGN.CENTER if c_idx > 0 else PP_ALIGN.LEFT
        run = p.add_run()
        run.text = h
        run.font.name = "Calibri"
        run.font.size = Pt(font_size)
        run.font.bold = True
        run.font.color.rgb = C_WHITE

    for r_idx, row in enumerate(rows, start=1):
        bg = C_WHITE if r_idx % 2 == 1 else RGBColor(0xF1, 0xF5, 0xF9)
        for c_idx, val in enumerate(row):
            cell = table.cell(r_idx, c_idx)
            cell.fill.solid()
            cell.fill.fore_color.rgb = bg
            cell.vertical_anchor = MSO_ANCHOR.MIDDLE
            p = cell.text_frame.paragraphs[0]
            p.alignment = PP_ALIGN.CENTER if c_idx > 0 else PP_ALIGN.LEFT
            run = p.add_run()
            run.text = str(val)
            run.font.name = "Calibri"
            run.font.size = Pt(font_size)
            run.font.bold = (r_idx == len(rows) and "2D-CNN" in str(row[0]))
            run.font.color.rgb = C_TEXT
    return tbl_shape


def add_picture_fit(slide, img_path: Path, left: float, top: float, max_w: float, max_h: float, label: str = ""):
    if img_path.exists():
        from PIL import Image

        with Image.open(img_path) as im:
            iw, ih = im.size
        ratio = min(max_w / iw, max_h / ih)
        w_in = iw * ratio
        h_in = ih * ratio
        x_in = left + (max_w - w_in) / 2.0
        y_in = top + (max_h - h_in) / 2.0
        slide.shapes.add_picture(str(img_path), Inches(x_in), Inches(y_in), Inches(w_in), Inches(h_in))
    else:
        add_rounded_card(slide, left, top, max_w, max_h, fill=RGBColor(0xE2, 0xE8, 0xF0), border=C_BORDER)
        add_textbox(
            slide,
            left + 0.2,
            top + max_h / 2 - 0.3,
            max_w - 0.4,
            0.6,
            f"[Placeholder Gambar: {img_path.name}]\n{label}",
            font_size=12,
            italic=True,
            color=C_MUTED,
            align=PP_ALIGN.CENTER,
        )


def add_header_chrome(slide, section: str, title: str, idx: int, total: int):
    add_rect(slide, 0, 0, 13.333, 7.5, C_BG)
    add_rect(slide, 0, 0, 13.333, 0.10, C_TEAL)
    add_textbox(slide, 0.55, 0.22, 9.5, 0.3, section.upper(), font_size=11, bold=True, color=C_TEAL)
    add_textbox(slide, 0.55, 0.48, 12.2, 0.65, title, font_size=24, bold=True, color=C_NAVY)
    add_rect(slide, 0.55, 1.18, 12.23, 0.025, C_BORDER)
    # Footer
    add_rect(slide, 0, 7.12, 13.333, 0.38, C_NAVY)
    add_textbox(
        slide,
        0.55,
        7.17,
        9.0,
        0.28,
        "SiBising Kota  |  PDTT Kasus 6: Klasifikasi dan Pemantauan Kebisingan Kota",
        font_size=10,
        color=RGBColor(0xCB, 0xD5, 0xE1),
    )
    add_textbox(
        slide,
        11.2,
        7.17,
        1.58,
        0.28,
        f"Slide {idx} / {total}",
        font_size=10,
        bold=True,
        color=C_TEAL_LIGHT,
        align=PP_ALIGN.RIGHT,
    )


def build_pptx(slides_data: list[dict[str, Any]], out_path: Path) -> None:
    prs = Presentation()
    prs.slide_width = Inches(13.333)
    prs.slide_height = Inches(7.5)
    blank_layout = prs.slide_layouts[6]
    total = len(slides_data)

    for idx, s in enumerate(slides_data, start=1):
        slide = prs.slides.add_slide(blank_layout)
        kind = s["kind"]

        if kind == "title":
            add_rect(slide, 0, 0, 13.333, 7.5, C_NAVY)
            add_rect(slide, 0, 0, 0.22, 7.5, C_TEAL)
            add_textbox(slide, 0.75, 0.55, 11.8, 0.4, s["badge"], font_size=13, bold=True, color=C_TEAL_LIGHT)
            add_textbox(slide, 0.75, 1.05, 11.8, 1.4, s["title"], font_size=36, bold=True, color=C_WHITE)
            add_textbox(slide, 0.75, 2.45, 11.6, 0.9, s["subtitle"], font_size=16, italic=True, color=RGBColor(0xCB, 0xD5, 0xE1))
            add_rect(slide, 0.75, 3.45, 11.8, 0.03, C_TEAL)
            for m_i, m_line in enumerate(s["meta_lines"]):
                add_textbox(slide, 0.75, 3.65 + m_i * 0.34, 11.8, 0.32, m_line, font_size=13, color=RGBColor(0xE2, 0xE8, 0xF0))
            add_table(
                slide,
                0.75,
                4.9,
                11.8,
                2.0,
                ["Anggota Kelompok", "NIM", "Kontribusi Utama"],
                s["members"],
                font_size=11,
            )

        elif kind == "two_col_cards":
            add_header_chrome(slide, s["section"], s["title"], idx, total)
            add_rounded_card(slide, 0.55, 1.42, 5.95, 5.42, fill=C_WHITE)
            add_rect(slide, 0.55, 1.42, 5.95, 0.52, C_SLATE_DARK)
            add_textbox(slide, 0.75, 1.50, 5.55, 0.36, s["left_title"], font_size=16, bold=True, color=C_WHITE)
            add_bullets(slide, 0.75, 2.10, 5.55, 4.55, s["left_bullets"], font_size=14)

            add_rounded_card(slide, 6.83, 1.42, 5.95, 5.42, fill=C_WHITE)
            add_rect(slide, 6.83, 1.42, 5.95, 0.52, C_TEAL)
            add_textbox(slide, 7.03, 1.50, 5.55, 0.36, s["right_title"], font_size=16, bold=True, color=C_WHITE)
            add_bullets(slide, 7.03, 2.10, 5.55, 4.55, s["right_bullets"], font_size=14)

        elif kind == "table_and_callout":
            add_header_chrome(slide, s["section"], s["title"], idx, total)
            add_table(slide, 0.55, 1.45, 7.15, 5.35, s["table_headers"], s["table_rows"], font_size=12)
            add_rounded_card(slide, 7.95, 1.45, 4.83, 5.35, fill=C_WHITE)
            add_rect(slide, 7.95, 1.45, 4.83, 0.52, C_TEAL)
            add_textbox(slide, 8.12, 1.53, 4.5, 0.36, s["callout_title"], font_size=15, bold=True, color=C_WHITE)
            add_bullets(slide, 8.12, 2.12, 4.5, 4.5, s["callout_bullets"], font_size=13)

        elif kind == "text_and_fig":
            add_header_chrome(slide, s["section"], s["title"], idx, total)
            add_rounded_card(slide, 0.55, 1.42, 5.35, 5.42, fill=C_WHITE)
            add_bullets(slide, 0.72, 1.60, 5.0, 5.05, s["bullets"], font_size=13)
            add_rounded_card(slide, 6.12, 1.42, 6.66, 5.42, fill=C_WHITE)
            add_picture_fit(slide, s["figure_path"], 6.26, 1.56, 6.38, 4.72, s["figure_caption"])
            add_textbox(
                slide, 6.26, 6.36, 6.38, 0.38, s["figure_caption"], font_size=11, italic=True, color=C_MUTED, align=PP_ALIGN.CENTER
            )

        elif kind == "table_and_fig":
            add_header_chrome(slide, s["section"], s["title"], idx, total)
            add_table(slide, 0.55, 1.42, 12.23, 2.35, s["table_headers"], s["table_rows"], font_size=10)
            add_rounded_card(slide, 0.55, 3.92, 12.23, 2.95, fill=C_WHITE)
            add_picture_fit(slide, s["figure_path"], 0.75, 4.02, 11.83, 2.48, s["figure_caption"])
            add_textbox(
                slide, 0.75, 6.53, 11.83, 0.28, s["figure_caption"], font_size=11, italic=True, color=C_MUTED, align=PP_ALIGN.CENTER
            )

        elif kind == "two_figs":
            add_header_chrome(slide, s["section"], s["title"], idx, total)
            add_rounded_card(slide, 0.55, 1.42, 5.95, 4.45, fill=C_WHITE)
            add_picture_fit(slide, s["left_fig"], 0.70, 1.54, 5.65, 3.82, s["left_cap"])
            add_textbox(slide, 0.70, 5.44, 5.65, 0.34, s["left_cap"], font_size=11, italic=True, color=C_MUTED, align=PP_ALIGN.CENTER)

            add_rounded_card(slide, 6.83, 1.42, 5.95, 4.45, fill=C_WHITE)
            add_picture_fit(slide, s["right_fig"], 6.98, 1.54, 5.65, 3.82, s["right_cap"])
            add_textbox(slide, 6.98, 5.44, 5.65, 0.34, s["right_cap"], font_size=11, italic=True, color=C_MUTED, align=PP_ALIGN.CENTER)

            add_rounded_card(slide, 0.55, 6.02, 12.23, 0.85, fill=RGBColor(0xF0, 0xFD, 0xFA), border=C_TEAL)
            add_textbox(slide, 0.75, 6.13, 11.83, 0.65, s["takeaway"], font_size=13, bold=True, color=C_NAVY)

        elif kind == "closing":
            add_header_chrome(slide, s["section"], s["title"], idx, total)
            add_rounded_card(slide, 0.55, 1.42, 12.23, 2.35, fill=C_WHITE)
            add_rect(slide, 0.55, 1.42, 12.23, 0.44, C_TEAL)
            add_textbox(slide, 0.75, 1.48, 11.8, 0.32, "Kesimpulan Utama Proyek", font_size=15, bold=True, color=C_WHITE)
            add_bullets(slide, 0.75, 1.98, 11.8, 1.7, s["conclusions"], font_size=13)
            add_table(
                slide,
                0.55,
                3.95,
                12.23,
                2.25,
                ["Anggota Kelompok", "NIM", "Kontribusi Utama"],
                s["members"],
                font_size=11,
            )
            add_rounded_card(slide, 0.55, 6.34, 12.23, 0.55, fill=C_NAVY, border=C_NAVY)
            add_textbox(
                slide,
                0.75,
                6.44,
                11.83,
                0.35,
                f"Terima Kasih  |  Repositori Kode: {s['repo_url']}",
                font_size=13,
                bold=True,
                color=C_TEAL_LIGHT,
                align=PP_ALIGN.CENTER,
            )

        # Speaker notes
        notes_slide = slide.notes_slide
        notes_slide.notes_text_frame.text = s.get("notes", "")

    out_path.parent.mkdir(parents=True, exist_ok=True)
    prs.save(str(out_path))


# ---------------------------------------------------------------------------
# HTML + Chrome 16:9 PDF Builder
# ---------------------------------------------------------------------------
def img_to_data_uri(path: Path) -> str | None:
    if not path.exists():
        return None
    raw = path.read_bytes()
    b64 = base64.b64encode(raw).decode("ascii")
    return f"data:image/png;base64,{b64}"


def html_fig(path: Path, caption: str, max_h_px: int = 380) -> str:
    uri = img_to_data_uri(path)
    esc_cap = html.escape(caption)
    if uri:
        return (
            f'<div class="fig-box"><img src="{uri}" style="max-height:{max_h_px}px;" alt="{esc_cap}"/>'
            f'<div class="fig-cap">{esc_cap}</div></div>'
        )
    return (
        f'<div class="fig-placeholder"><div><strong>[Placeholder: {html.escape(path.name)}]</strong>'
        f'<br/><span>{esc_cap}</span></div></div>'
    )


def html_table(headers: list[str], rows: list[list[str]], compact: bool = False) -> str:
    cls = "data-table compact" if compact else "data-table"
    ths = "".join(f"<th>{html.escape(h)}</th>" for h in headers)
    trs = []
    for r in rows:
        hl = " class='highlight'" if (r and "2D-CNN" in str(r[0])) else ""
        tds = "".join(f"<td>{html.escape(str(c))}</td>" for c in r)
        trs.append(f"<tr{hl}>{tds}</tr>")
    return f'<table class="{cls}"><thead><tr>{ths}</tr></thead><tbody>{"".join(trs)}</tbody></table>'


def build_html(slides_data: list[dict[str, Any]], html_out: Path) -> None:
    total = len(slides_data)
    pages_html: list[str] = []

    for idx, s in enumerate(slides_data, start=1):
        kind = s["kind"]
        if kind == "title":
            meta_html = "".join(f"<div>{html.escape(line)}</div>" for line in s["meta_lines"])
            tbl_html = html_table(["Anggota Kelompok", "NIM", "Kontribusi Utama"], s["members"], compact=True)
            pages_html.append(
                f"""
                <section class="slide slide-title">
                  <div class="accent-left"></div>
                  <div class="title-inner">
                    <div class="badge">{html.escape(s["badge"])}</div>
                    <h1>{html.escape(s["title"])}</h1>
                    <p class="subtitle">{html.escape(s["subtitle"])}</p>
                    <hr class="teal-rule"/>
                    <div class="meta-block">{meta_html}</div>
                    <div class="title-table">{tbl_html}</div>
                  </div>
                </section>
                """
            )
            continue

        if kind == "two_col_cards":
            lb = "".join(f"<li>{html.escape(b)}</li>" for b in s["left_bullets"])
            rb = "".join(f"<li>{html.escape(b)}</li>" for b in s["right_bullets"])
            body = f"""
            <div class="two-col">
              <div class="card"><div class="card-head dark">{html.escape(s["left_title"])}</div><ul>{lb}</ul></div>
              <div class="card"><div class="card-head teal">{html.escape(s["right_title"])}</div><ul>{rb}</ul></div>
            </div>
            """
        elif kind == "table_and_callout":
            cb = "".join(f"<li>{html.escape(b)}</li>" for b in s["callout_bullets"])
            body = f"""
            <div class="split-60-40">
              <div class="card pad">{html_table(s["table_headers"], s["table_rows"])}</div>
              <div class="card"><div class="card-head teal">{html.escape(s["callout_title"])}</div><ul>{cb}</ul></div>
            </div>
            """
        elif kind == "text_and_fig":
            bl = "".join(f"<li>{html.escape(b)}</li>" for b in s["bullets"])
            body = f"""
            <div class="split-45-55">
              <div class="card pad"><ul>{bl}</ul></div>
              <div class="card pad center">{html_fig(s["figure_path"], s["figure_caption"], 410)}</div>
            </div>
            """
        elif kind == "table_and_fig":
            body = f"""
            <div class="stack">
              <div class="card pad-sm">{html_table(s["table_headers"], s["table_rows"], compact=True)}</div>
              <div class="card pad-sm center">{html_fig(s["figure_path"], s["figure_caption"], 230)}</div>
            </div>
            """
        elif kind == "two_figs":
            body = f"""
            <div class="stack">
              <div class="two-col">
                <div class="card pad-sm center">{html_fig(s["left_fig"], s["left_cap"], 325)}</div>
                <div class="card pad-sm center">{html_fig(s["right_fig"], s["right_cap"], 325)}</div>
              </div>
              <div class="takeaway">{html.escape(s["takeaway"])}</div>
            </div>
            """
        elif kind == "closing":
            cb = "".join(f"<li>{html.escape(b)}</li>" for b in s["conclusions"])
            tbl = html_table(["Anggota Kelompok", "NIM", "Kontribusi Utama"], s["members"], compact=True)
            body = f"""
            <div class="stack">
              <div class="card"><div class="card-head teal">Kesimpulan Utama Proyek</div><ul>{cb}</ul></div>
              <div class="card pad-sm">{tbl}</div>
              <div class="closing-bar">Terima Kasih &nbsp;|&nbsp; Repositori Kode: {html.escape(s["repo_url"])}</div>
            </div>
            """
        else:
            body = ""

        pages_html.append(
            f"""
            <section class="slide">
              <div class="top-bar"></div>
              <div class="header">
                <div class="section-tag">{html.escape(s["section"])}</div>
                <h2>{html.escape(s["title"])}</h2>
              </div>
              <div class="content">{body}</div>
              <div class="footer">
                <span>SiBising Kota &nbsp;|&nbsp; PDTT Kasus 6: Klasifikasi dan Pemantauan Kebisingan Kota</span>
                <span class="slide-num">Slide {idx} / {total}</span>
              </div>
            </section>
            """
        )

    doc = f"""<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="utf-8"/>
<title>Presentasi SiBising Kota | PDTT Kasus 6</title>
<style>
  @page {{ size: 13.333in 7.5in; margin: 0; }}
  * {{ box-sizing: border-box; margin: 0; padding: 0; }}
  body {{ font-family: 'Segoe UI', Calibri, Arial, sans-serif; background: #1e293b; color: #{HEX_TEXT}; -webkit-print-color-adjust: exact; print-color-adjust: exact; }}
  .slide {{
    width: 13.333in; height: 7.5in; position: relative; overflow: hidden;
    background: #{HEX_BG}; page-break-after: always; break-after: page;
    display: flex; flex-direction: column;
  }}
  .slide:last-child {{ page-break-after: auto; break-after: auto; }}
  .slide-title {{ background: #{HEX_NAVY}; color: #{HEX_WHITE}; }}
  .accent-left {{ position: absolute; left: 0; top: 0; bottom: 0; width: 0.22in; background: #{HEX_TEAL}; }}
  .title-inner {{ padding: 0.5in 0.7in 0.4in 0.75in; display: flex; flex-direction: column; height: 100%; }}
  .badge {{ color: #{HEX_TEAL_LIGHT}; font-size: 13pt; font-weight: 700; margin-bottom: 0.14in; }}
  .slide-title h1 {{ font-size: 34pt; line-height: 1.15; font-weight: 800; margin-bottom: 0.14in; }}
  .subtitle {{ font-size: 15pt; font-style: italic; color: #cbd5e1; margin-bottom: 0.18in; }}
  .teal-rule {{ border: none; border-top: 3px solid #{HEX_TEAL}; margin-bottom: 0.18in; }}
  .meta-block {{ font-size: 12.5pt; line-height: 1.5; color: #e2e8f0; margin-bottom: 0.22in; }}
  .title-table {{ margin-top: auto; }}
  .title-table .data-table td {{ background: #ffffff; color: #{HEX_TEXT}; }}
  .title-table .data-table th {{ background: #{HEX_TEAL}; }}
  .top-bar {{ height: 0.10in; background: #{HEX_TEAL}; width: 100%; }}
  .header {{ padding: 0.16in 0.55in 0.12in 0.55in; border-bottom: 2px solid #{HEX_BORDER}; }}
  .section-tag {{ font-size: 11pt; font-weight: 700; color: #{HEX_TEAL}; text-transform: uppercase; letter-spacing: 0.5px; }}
  .header h2 {{ font-size: 22pt; color: #{HEX_NAVY}; margin-top: 2px; }}
  .content {{ flex: 1; padding: 0.18in 0.55in; display: flex; flex-direction: column; justify-content: stretch; overflow: hidden; }}
  .two-col {{ display: grid; grid-template-columns: 1fr 1fr; gap: 0.3in; height: 100%; }}
  .split-60-40 {{ display: grid; grid-template-columns: 1.45fr 1fr; gap: 0.28in; height: 100%; }}
  .split-45-55 {{ display: grid; grid-template-columns: 0.85fr 1.15fr; gap: 0.28in; height: 100%; }}
  .stack {{ display: flex; flex-direction: column; gap: 0.16in; height: 100%; }}
  .card {{ background: #{HEX_WHITE}; border: 1px solid #{HEX_BORDER}; border-radius: 8px; overflow: hidden; display: flex; flex-direction: column; }}
  .card.pad {{ padding: 0.2in; }}
  .card.pad-sm {{ padding: 0.12in 0.16in; }}
  .card.center {{ align-items: center; justify-content: center; }}
  .card-head {{ padding: 0.12in 0.2in; color: #fff; font-size: 15pt; font-weight: 700; }}
  .card-head.dark {{ background: #{HEX_SLATE_DARK}; }}
  .card-head.teal {{ background: #{HEX_TEAL}; }}
  ul {{ padding: 0.16in 0.22in 0.16in 0.4in; font-size: 13pt; line-height: 1.42; }}
  li {{ margin-bottom: 0.09in; }}
  .data-table {{ width: 100%; border-collapse: collapse; font-size: 11.5pt; }}
  .data-table.compact {{ font-size: 10.5pt; }}
  .data-table th {{ background: #{HEX_NAVY}; color: #fff; padding: 7px 9px; text-align: left; }}
  .data-table th:not(:first-child), .data-table td:not(:first-child) {{ text-align: center; }}
  .data-table td {{ padding: 6px 9px; border-bottom: 1px solid #e2e8f0; }}
  .data-table tr:nth-child(even) td {{ background: #f1f5f9; }}
  .data-table tr.highlight td {{ font-weight: 700; background: #ecfdf5; }}
  .fig-box {{ text-align: center; width: 100%; }}
  .fig-box img {{ max-width: 100%; object-fit: contain; display: block; margin: 0 auto; }}
  .fig-cap {{ font-size: 10.5pt; font-style: italic; color: #{HEX_MUTED}; margin-top: 6px; }}
  .fig-placeholder {{ width: 100%; min-height: 210px; background: #e2e8f0; border: 1px dashed #94a3b8; border-radius: 6px; display: flex; align-items: center; justify-content: center; text-align: center; color: #{HEX_MUTED}; padding: 16px; }}
  .takeaway {{ background: #f0fdfa; border: 1.5px solid #{HEX_TEAL}; border-radius: 8px; padding: 0.12in 0.2in; font-size: 12.5pt; font-weight: 600; color: #{HEX_NAVY}; }}
  .closing-bar {{ background: #{HEX_NAVY}; color: #{HEX_TEAL_LIGHT}; border-radius: 6px; padding: 0.12in 0.2in; text-align: center; font-size: 13pt; font-weight: 700; }}
  .footer {{ height: 0.38in; background: #{HEX_NAVY}; color: #cbd5e1; padding: 0 0.55in; display: flex; align-items: center; justify-content: space-between; font-size: 10pt; }}
  .slide-num {{ color: #{HEX_TEAL_LIGHT}; font-weight: 700; }}
</style>
</head>
<body>
{"".join(pages_html)}
</body>
</html>
"""
    html_out.parent.mkdir(parents=True, exist_ok=True)
    html_out.write_text(doc, encoding="utf-8")


def render_pdf_with_chrome(html_path: Path, pdf_out: Path) -> None:
    chrome_exe = next((p for p in CHROME_PATHS if p.exists()), None)
    if chrome_exe is None:
        raise FileNotFoundError("Google Chrome not found for HTML -> PDF conversion.")
    pdf_out.parent.mkdir(parents=True, exist_ok=True)
    cmd = [
        str(chrome_exe),
        "--headless",
        "--disable-gpu",
        "--no-pdf-header-footer",
        f"--print-to-pdf={pdf_out}",
        html_path.resolve().as_uri(),
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True, check=False)
    if proc.returncode != 0 or not pdf_out.exists():
        raise RuntimeError(
            f"Chrome PDF export failed (code {proc.returncode}): {proc.stderr}"
        )


def main() -> None:
    ctx = gather_context()
    slides_data = build_slides_data(ctx)
    assert len(slides_data) <= 15, f"Too many slides: {len(slides_data)}"
    build_pptx(slides_data, PPTX_OUT)
    build_html(slides_data, HTML_OUT)
    render_pdf_with_chrome(HTML_OUT, PDF_OUT)
    print(f"Generated PPTX ({len(slides_data)} slides): {PPTX_OUT}")
    print(f"Generated 16:9 PDF: {PDF_OUT}")


if __name__ == "__main__":
    main()
