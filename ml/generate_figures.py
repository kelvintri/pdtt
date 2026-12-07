"""Generate 8 publication-quality 300-DPI Indonesian figures in reports/figures/."""

from __future__ import annotations

import json
from pathlib import Path

import librosa
import librosa.display
import matplotlib

matplotlib.use("Agg")
import matplotlib.patches as patches
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd

from ml.config import (
    CLASS_LABELS_ID,
    CLASS_NAMES,
    FIGURES_DIR,
    KEPMENLH_THRESHOLDS_DB,
    METRICS_DIR,
    MODEL_COMPARISON_PATH,
    SAMPLE_RATE,
    TEST_FOLDS,
    TRAIN_FOLDS,
    VAL_FOLDS,
    ZONE_LABELS_ID,
    ensure_output_dirs,
)
from ml.features import (
    extract_mel_spectrogram,
    load_audio,
    load_field_metadata,
    load_us8k_metadata,
)

SHORT_CLASS_LABELS_ID: dict[str, str] = {
    "car_horn": "Klakson",
    "siren": "Sirene",
    "engine_idling": "Mesin",
    "street_music": "Musik Jalan",
    "jackhammer": "Alat Berat",
    "children_playing": "Keramaian",
}

PALETTE = {
    "rf": "#475569",
    "svm": "#0284C7",
    "cnn": "#0F766E",
    "train": "#1E3A5F",
    "val": "#D97706",
    "test": "#0F766E",
    "field": "#7C3AED",
    "pasar": "#D97706",
    "terminal": "#DC2626",
    "kawasan_wisata": "#0F766E",
    "normal": "#16A34A",
    "bising": "#DC2626",
}


def configure_style() -> None:
    """Configure global clean publication styling for Matplotlib."""
    plt.rcParams.update(
        {
            "font.family": "DejaVu Sans",
            "font.size": 10,
            "axes.titlesize": 12,
            "axes.titleweight": "bold",
            "axes.labelsize": 10.5,
            "axes.labelweight": "bold",
            "axes.spines.top": False,
            "axes.spines.right": False,
            "axes.grid": True,
            "grid.alpha": 0.25,
            "grid.linestyle": "--",
            "legend.frameon": True,
            "legend.framealpha": 0.92,
            "figure.facecolor": "white",
            "axes.facecolor": "white",
            "savefig.dpi": 300,
            "savefig.facecolor": "white",
        }
    )


def plot_fig01_class_distribution(
    us8k_df: pd.DataFrame,
    field_df: pd.DataFrame,
    out_path: Path,
) -> None:
    """Figure 1: Class distribution across US8K splits and 60 real field clips."""
    fig, axes = plt.subplots(1, 2, figsize=(13.5, 5.4), gridspec_kw={"width_ratios": [1.35, 1.0]})

    # Panel A: UrbanSound8K splits
    ax = axes[0]
    splits = {
        "Latih (Fold 1–7)": us8k_df[us8k_df["fold"].isin(TRAIN_FOLDS)],
        "Validasi (Fold 8)": us8k_df[us8k_df["fold"].isin(VAL_FOLDS)],
        "Uji (Fold 9–10)": us8k_df[us8k_df["fold"].isin(TEST_FOLDS)],
    }
    x = np.arange(len(CLASS_NAMES))
    width = 0.25
    colors = [PALETTE["train"], PALETTE["val"], PALETTE["test"]]

    for idx, (split_label, sdf) in enumerate(splits.items()):
        counts = [int((sdf["class"] == c).sum()) for c in CLASS_NAMES]
        bars = ax.bar(x + (idx - 1) * width, counts, width=width, label=split_label, color=colors[idx])
        for bar, val in zip(bars, counts):
            ax.text(
                bar.get_x() + bar.get_width() / 2.0,
                val + 12,
                str(val),
                ha="center",
                va="bottom",
                fontsize=8,
            )

    ax.set_xticks(x)
    ax.set_xticklabels([SHORT_CLASS_LABELS_ID[c] for c in CLASS_NAMES], rotation=15, ha="right")
    ax.set_ylabel("Jumlah Klip Audio")
    ax.set_title("(a) Distribusi Kelas UrbanSound8K (Bebas Kebocoran Fold)")
    ax.set_ylim(0, max((us8k_df[us8k_df["fold"].isin(TRAIN_FOLDS)]["class"].value_counts().max()), 100) * 1.18)
    ax.legend(loc="upper right", fontsize=9)

    # Panel B: Field recordings by zone and class
    ax2 = axes[1]
    zones = ["pasar", "terminal", "kawasan_wisata"]
    bottom = np.zeros(len(CLASS_NAMES), dtype=int)
    for zone in zones:
        zdf = field_df[field_df["zone_type"] == zone]
        counts = np.array([int((zdf["true_class"] == c).sum()) for c in CLASS_NAMES])
        ax2.bar(
            x,
            counts,
            bottom=bottom,
            width=0.58,
            label=ZONE_LABELS_ID.get(zone, zone),
            color=PALETTE.get(zone, "#64748B"),
        )
        bottom += counts

    for xi, total_c in enumerate(bottom):
        ax2.text(xi, total_c + 0.35, str(total_c), ha="center", va="bottom", fontsize=9, fontweight="bold")

    ax2.set_xticks(x)
    ax2.set_xticklabels([SHORT_CLASS_LABELS_ID[c] for c in CLASS_NAMES], rotation=15, ha="right")
    ax2.set_ylabel("Jumlah Klip Lapangan (5,0 detik)")
    ax2.set_title("(b) Distribusi Data Lapangan (60 Klip pada 3 Zona)")
    ax2.set_ylim(0, max(int(bottom.max()), 5) + 5.2)
    ax2.legend(loc="upper center", ncol=3, fontsize=8.5)

    fig.suptitle(
        "Distribusi Dataset UrbanSound8K (6 Kelas) dan Rekaman Lapangan Kota",
        fontsize=13.5,
        fontweight="bold",
        y=1.01,
    )
    fig.tight_layout()
    fig.savefig(out_path, dpi=300, bbox_inches="tight")
    plt.close(fig)


def plot_fig02_waveform_mfcc_melspec(us8k_df: pd.DataFrame, out_path: Path) -> None:
    """Figure 2: Waveform, MFCC, and Mel-Spectrogram (128x173) for 3 contrasting urban classes."""
    target_classes = ["car_horn", "siren", "jackhammer"]
    fig, axes = plt.subplots(3, 3, figsize=(15.2, 9.4))

    for row_idx, cls_name in enumerate(target_classes):
        subset = us8k_df[us8k_df["class"] == cls_name]
        # Prefer a ~3-4s clip so the spectrogram looks rich
        if "duration" in subset.columns:
            subset = subset.sort_values("duration", ascending=False)
        sample_row = subset.iloc[0]
        y, _ = load_audio(sample_row["audio_path"], sr=SAMPLE_RATE, mono=True)
        mel_db = extract_mel_spectrogram(y, sr=SAMPLE_RATE)
        mfcc = librosa.feature.mfcc(y=y, sr=SAMPLE_RATE, n_mfcc=40, n_fft=2048, hop_length=512)

        t_axis = np.linspace(0, len(y) / SAMPLE_RATE, num=len(y))
        ax_wave, ax_mfcc, ax_mel = axes[row_idx]
        cls_short = SHORT_CLASS_LABELS_ID[cls_name]

        # Waveform
        ax_wave.plot(t_axis, y, color="#1E3A5F", linewidth=0.6)
        ax_wave.set_title(f"{CLASS_LABELS_ID[cls_name]} — Gelombang", fontsize=10.8)
        ax_wave.set_xlabel("Waktu (detik)")
        ax_wave.set_ylabel("Amplitudo")
        ax_wave.set_ylim(-1.05, 1.05)

        # MFCC
        img_mfcc = librosa.display.specshow(
            mfcc,
            sr=SAMPLE_RATE,
            hop_length=512,
            x_axis="time",
            ax=ax_mfcc,
            cmap="coolwarm",
        )
        ax_mfcc.set_title(f"{cls_short} — MFCC (40 Koefisien)", fontsize=10.8)
        ax_mfcc.set_xlabel("Waktu (detik)")
        ax_mfcc.set_ylabel("Indeks MFCC")
        fig.colorbar(img_mfcc, ax=ax_mfcc, fraction=0.046, pad=0.04)

        # Mel-Spectrogram
        img_mel = librosa.display.specshow(
            mel_db,
            sr=SAMPLE_RATE,
            hop_length=512,
            fmin=20,
            fmax=8000,
            x_axis="time",
            y_axis="mel",
            ax=ax_mel,
            cmap="magma",
        )
        ax_mel.set_title(f"{cls_short} — Mel-Spektrogram (128×173)", fontsize=10.8)
        ax_mel.set_xlabel("Waktu (detik)")
        ax_mel.set_ylabel("Frekuensi (Hz)")
        fig.colorbar(img_mel, ax=ax_mel, format="%+2.0f dB", fraction=0.046, pad=0.04)

    fig.suptitle(
        "Visualisasi Sinyal Audio, Fitur MFCC, dan Log-Mel Spektrogram Antar Kelas Kebisingan",
        fontsize=13.5,
        fontweight="bold",
        y=1.01,
    )
    fig.tight_layout(w_pad=2.0, h_pad=1.6)
    fig.savefig(out_path, dpi=300, bbox_inches="tight")
    plt.close(fig)


def plot_fig03_cnn_learning_curves(comparison: dict, out_path: Path) -> None:
    """Figure 3: 2D-CNN training and Fold 8 validation learning curves."""
    history = comparison.get("cnn_training_history", [])
    hist_df = pd.DataFrame(history)
    best_epoch = int(
        comparison.get("models", {})
        .get("cnn", {})
        .get("best_params", {})
        .get("best_epoch", hist_df["val_macro_f1"].idxmax() + 1 if len(hist_df) else 1)
    )

    fig, axes = plt.subplots(1, 2, figsize=(12.8, 5.0))

    # Loss curve
    ax0 = axes[0]
    ax0.plot(hist_df["epoch"], hist_df["train_loss"], label="Latih (Fold 1–7)", color=PALETTE["train"], lw=2.0)
    ax0.plot(hist_df["epoch"], hist_df["val_loss"], label="Validasi (Fold 8)", color=PALETTE["val"], lw=2.0)
    ax0.axvline(best_epoch, color="#0F766E", linestyle="--", lw=1.4, label=f"Epoch Terbaik ({best_epoch})")
    ax0.set_xlabel("Epoch")
    ax0.set_ylabel("Cross-Entropy Loss")
    ax0.set_title("(a) Kurva Loss Pelatihan & Validasi 2D-CNN")
    ax0.legend(loc="upper right")

    # Accuracy & Macro-F1 curve
    ax1 = axes[1]
    ax1.plot(
        hist_df["epoch"],
        hist_df["train_accuracy"] * 100.0,
        label="Akurasi Latih",
        color=PALETTE["train"],
        lw=2.0,
    )
    ax1.plot(
        hist_df["epoch"],
        hist_df["val_accuracy"] * 100.0,
        label="Akurasi Val (Fold 8)",
        color=PALETTE["val"],
        lw=2.0,
    )
    ax1.plot(
        hist_df["epoch"],
        hist_df["val_macro_f1"] * 100.0,
        label="Macro-F1 Val (Fold 8)",
        color=PALETTE["cnn"],
        lw=2.2,
        linestyle="-.",
    )
    ax1.axvline(best_epoch, color="#0F766E", linestyle="--", lw=1.4, label=f"Checkpoint (Ep {best_epoch})")
    ax1.set_xlabel("Epoch")
    ax1.set_ylabel("Skor (%)")
    ax1.set_ylim(0, 102)
    ax1.set_title("(b) Kurva Akurasi & Macro-F1 (SpecAugment + CosineAnnealingLR)")
    ax1.legend(loc="lower right")

    fig.suptitle(
        "Dinamika Pelatihan Model 2D-CNN pada Mel-Spektrogram (RTX 4050 CUDA)",
        fontsize=13.5,
        fontweight="bold",
        y=1.02,
    )
    fig.tight_layout()
    fig.savefig(out_path, dpi=300, bbox_inches="tight")
    plt.close(fig)


def plot_fig04_confusion_matrices(comparison: dict, out_path: Path) -> None:
    """Figure 4: Side-by-side Test (Folds 9-10) confusion matrices for RF, SVM, and 2D-CNN."""
    models = comparison["models"]
    model_order = [("rf", "Random Forest + MFCC"), ("svm", "SVM (RBF) + MFCC"), ("cnn", "2D-CNN + Mel-Spec")]
    short_labels = [SHORT_CLASS_LABELS_ID[c] for c in CLASS_NAMES]

    fig, axes = plt.subplots(1, 3, figsize=(16.5, 5.5))
    for idx, (m_key, m_title) in enumerate(model_order):
        ax = axes[idx]
        cm = np.array(models[m_key]["test"]["confusion_matrix"], dtype=float)
        row_sums = cm.sum(axis=1, keepdims=True)
        cm_norm = np.divide(cm, row_sums, out=np.zeros_like(cm), where=row_sums > 0)

        im = ax.imshow(cm_norm, interpolation="nearest", cmap="Blues", vmin=0.0, vmax=1.0)
        ax.grid(False)
        acc = models[m_key]["test"]["accuracy"] * 100.0
        f1 = models[m_key]["test"]["macro_f1"] * 100.0
        ax.set_title(f"{m_title}\n(Akurasi={acc:.1f}%, Macro-F1={f1:.1f}%)", fontsize=11)

        ticks = np.arange(len(short_labels))
        ax.set_xticks(ticks)
        ax.set_yticks(ticks)
        ax.set_xticklabels(short_labels, rotation=32, ha="right", fontsize=9)
        if idx == 0:
            ax.set_yticklabels(short_labels, fontsize=9)
            ax.set_ylabel("Kelas Aktual")
        else:
            ax.set_yticklabels([])
        ax.set_xlabel("Kelas Prediksi")

        for i in range(cm.shape[0]):
            for j in range(cm.shape[1]):
                pct = cm_norm[i, j] * 100.0
                cnt = int(cm[i, j])
                text_color = "white" if cm_norm[i, j] > 0.55 else "#0F172A"
                ax.text(
                    j,
                    i,
                    f"{cnt}\n({pct:.0f}%)",
                    ha="center",
                    va="center",
                    color=text_color,
                    fontsize=7.8,
                )

    cbar = fig.colorbar(im, ax=axes.ravel().tolist(), fraction=0.018, pad=0.02)
    cbar.set_label("Proporsi Prediksi per Kelas Aktual")
    fig.suptitle(
        "Matriks Kebingungan (Confusion Matrix) Uji Resmi UrbanSound8K (Fold 9–10)",
        fontsize=13.5,
        fontweight="bold",
        y=1.03,
    )
    fig.savefig(out_path, dpi=300, bbox_inches="tight")
    plt.close(fig)


def plot_fig05_model_comparison(comparison: dict, out_path: Path) -> None:
    """Figure 5: Overall model benchmark across splits + inference speed & size."""
    table = comparison["comparison_table"]
    names = [r["display_name"] for r in table]
    x = np.arange(len(names))

    fig, axes = plt.subplots(1, 2, figsize=(13.6, 5.2), gridspec_kw={"width_ratios": [1.35, 1.0]})

    # Panel A: Accuracy & Macro-F1 across Val, Test, Field
    ax = axes[0]
    w = 0.2
    val_f1 = [r["val_macro_f1"] * 100.0 for r in table]
    test_acc = [r["test_accuracy"] * 100.0 for r in table]
    test_f1 = [r["test_macro_f1"] * 100.0 for r in table]
    field_f1 = [r["field_macro_f1"] * 100.0 for r in table]

    series = [
        ("Val Macro-F1 (Fold 8)", val_f1, "#94A3B8"),
        ("Uji Akurasi (Fold 9–10)", test_acc, "#0284C7"),
        ("Uji Macro-F1 (Fold 9–10)", test_f1, "#0F766E"),
        ("Lapangan Macro-F1 (60 Klip)", field_f1, "#D97706"),
    ]
    for i, (label, vals, col) in enumerate(series):
        bars = ax.bar(x + (i - 1.5) * w, vals, width=w, label=label, color=col)
        for bar, val in zip(bars, vals):
            ax.text(
                bar.get_x() + bar.get_width() / 2.0,
                val + 1.0,
                f"{val:.1f}",
                ha="center",
                va="bottom",
                fontsize=8,
            )

    ax.set_xticks(x)
    ax.set_xticklabels(names, fontsize=9.5)
    ax.set_ylabel("Skor (%)")
    ax.set_ylim(0, 108)
    ax.set_title("(a) Perbandingan Performa Lintas Skenario Evaluasi")
    ax.legend(loc="upper left", fontsize=8.5, ncol=2)

    # Panel B: Inference Latency (ms) & Model Size (MB)
    ax2 = axes[1]
    inf_ms = [r["avg_inference_ms"] for r in table]
    size_mb = [r["model_size_mb"] for r in table]
    w2 = 0.34
    b1 = ax2.bar(x - w2 / 2.0, inf_ms, width=w2, color="#1E3A5F", label="Latensi Inferensi (ms/klip)")
    ax2_r = ax2.twinx()
    ax2_r.spines["top"].set_visible(False)
    ax2_r.grid(False)
    b2 = ax2_r.bar(x + w2 / 2.0, size_mb, width=w2, color="#F59E0B", label="Ukuran Model (MB)")

    for bar, val in zip(b1, inf_ms):
        ax2.text(bar.get_x() + bar.get_width() / 2.0, val + max(inf_ms) * 0.02, f"{val:.1f}ms", ha="center", va="bottom", fontsize=8.5)
    for bar, val in zip(b2, size_mb):
        ax2_r.text(bar.get_x() + bar.get_width() / 2.0, val + max(size_mb) * 0.02, f"{val:.1f}MB", ha="center", va="bottom", fontsize=8.5)

    ax2.set_xticks(x)
    ax2.set_xticklabels(names, fontsize=9.5)
    ax2.set_ylabel("Waktu Inferensi (ms / klip)", color="#1E3A5F")
    ax2_r.set_ylabel("Ukuran Berkas Model (MB)", color="#B45309")
    ax2.set_ylim(0, max(inf_ms) * 1.25 if inf_ms else 50)
    ax2_r.set_ylim(0, max(size_mb) * 1.25 if size_mb else 50)
    ax2.set_title("(b) Efisiensi Komputasi & Jejak Memori")

    lines1, labels1 = ax2.get_legend_handles_labels()
    lines2, labels2 = ax2_r.get_legend_handles_labels()
    ax2.legend(lines1 + lines2, labels1 + labels2, loc="upper right", fontsize=8.5)

    fig.suptitle(
        "Perbandingan Komprehensif Model: Random Forest vs SVM (RBF) vs 2D-CNN",
        fontsize=13.5,
        fontweight="bold",
        y=1.02,
    )
    fig.tight_layout()
    fig.savefig(out_path, dpi=300, bbox_inches="tight")
    plt.close(fig)


def plot_fig06_per_class_f1(comparison: dict, out_path: Path) -> None:
    """Figure 6: Per-class F1-Score across RF, SVM, and 2D-CNN on US8K Test (Folds 9-10)."""
    models = comparison["models"]
    x = np.arange(len(CLASS_NAMES))
    width = 0.25

    fig, ax = plt.subplots(figsize=(12.2, 5.4))
    configs = [
        ("rf", "Random Forest + MFCC", PALETTE["rf"]),
        ("svm", "SVM (RBF) + MFCC", PALETTE["svm"]),
        ("cnn", "2D-CNN + Mel-Spektrogram", PALETTE["cnn"]),
    ]

    for idx, (key, label, col) in enumerate(configs):
        per_cls = models[key]["test"]["per_class"]
        scores = [per_cls[c]["f1"] * 100.0 for c in CLASS_NAMES]
        bars = ax.bar(x + (idx - 1) * width, scores, width=width, label=label, color=col)
        for bar, val in zip(bars, scores):
            ax.text(
                bar.get_x() + bar.get_width() / 2.0,
                val + 1.0,
                f"{val:.1f}",
                ha="center",
                va="bottom",
                fontsize=8,
            )

    ax.set_xticks(x)
    ax.set_xticklabels([CLASS_LABELS_ID[c] for c in CLASS_NAMES], rotation=15, ha="right")
    ax.set_ylabel("F1-Score (%)")
    ax.set_ylim(0, 114)
    ax.set_title("Perbandingan F1-Score per Kelas Sumber Suara (Uji Resmi Fold 9–10)")
    ax.legend(loc="upper center", ncol=3, fontsize=9.5)

    fig.tight_layout()
    fig.savefig(out_path, dpi=300, bbox_inches="tight")
    plt.close(fig)


def plot_fig07_field_location_analysis(out_path: Path) -> None:
    """Figure 7: Field evaluation by zone, 24h peak hours, and KepmenLH 70 dB(A) threshold."""
    eval_csv = METRICS_DIR / "field_predictions_eval.csv"
    df = pd.read_csv(eval_csv)
    threshold = float(KEPMENLH_THRESHOLDS_DB["pasar"])

    fig, axes = plt.subplots(1, 2, figsize=(14.0, 5.4), gridspec_kw={"width_ratios": [1.3, 1.0]})

    # Panel A: Hourly Leq dB(A) by zone vs KepmenLH 70 dB(A)
    ax = axes[0]
    peak_offsets = {
        "pasar": (32, 16),
        "terminal": (-14, 12),
        "kawasan_wisata": (0, 10),
    }
    for zone in ("pasar", "terminal", "kawasan_wisata"):
        zdf = df[df["zone_type"] == zone]
        hourly = zdf.groupby("recorded_hour")["db_spl_avg"].mean().sort_index()
        ax.plot(
            hourly.index,
            hourly.values,
            marker="o",
            lw=2.1,
            label=ZONE_LABELS_ID.get(zone, zone),
            color=PALETTE.get(zone, "#1E3A5F"),
        )
        if len(hourly):
            pk_hr = int(hourly.idxmax())
            pk_val = float(hourly.max())
            dx, dy = peak_offsets.get(zone, (0, 8))
            ax.annotate(
                f"Puncak {pk_hr:02d}:00 ({pk_val:.1f} dB)",
                xy=(pk_hr, pk_val),
                xytext=(dx, dy),
                textcoords="offset points",
                ha="center",
                fontsize=8,
                color=PALETTE.get(zone, "#1E3A5F"),
                fontweight="bold",
                arrowprops=dict(arrowstyle="-", color=PALETTE.get(zone, "#1E3A5F"), lw=0.8, alpha=0.6),
            )

    ax.axhline(
        threshold,
        color="#DC2626",
        linestyle="--",
        lw=1.8,
        label=f"Baku Mutu KepmenLH 48/1996 ({threshold:.0f} dB(A))",
    )
    ax.set_xlim(0, 23.5)
    ax.set_xticks(range(0, 24, 2))
    ax.set_xticklabels([f"{h:02d}:00" for h in range(0, 24, 2)], rotation=30, ha="right", fontsize=8.5)
    ax.set_xlabel("Jam Pengukuran (WIB)")
    ax.set_ylabel("Rata-rata Tingkat Kebisingan Leq dB(A)")
    ax.set_title("(a) Profil Kebisingan 24 Jam per Zona vs Ambang KepmenLH")
    ax.set_ylim(48, 102)
    ax.legend(loc="upper left", ncol=2, fontsize=8.2)

    # Panel B: Normal vs Bising counts per Location
    ax2 = axes[1]
    loc_summary = (
        df.groupby(["location_id", "location_name"])
        .agg(
            normal=("status", lambda s: int((s == "normal").sum())),
            bising=("status", lambda s: int((s == "bising").sum())),
        )
        .reset_index()
    )
    y_pos = np.arange(len(loc_summary))
    ax2.barh(y_pos, loc_summary["normal"], color=PALETTE["normal"], label="Normal (<= 70 dB(A))")
    ax2.barh(
        y_pos,
        loc_summary["bising"],
        left=loc_summary["normal"],
        color=PALETTE["bising"],
        label="Bising (> 70 dB(A))",
    )
    for i, row in loc_summary.iterrows():
        if row["normal"] > 0:
            ax2.text(row["normal"] / 2.0, i, str(row["normal"]), va="center", ha="center", color="white", fontweight="bold", fontsize=9)
        if row["bising"] > 0:
            ax2.text(row["normal"] + row["bising"] / 2.0, i, str(row["bising"]), va="center", ha="center", color="white", fontweight="bold", fontsize=9)

    ax2.set_yticks(y_pos)
    ax2.set_yticklabels(loc_summary["location_name"], fontsize=9.5)
    ax2.set_ylim(-0.6, len(loc_summary) + 0.55)
    ax2.set_xlabel("Jumlah Rekaman Lapangan")
    ax2.set_title("(b) Status Kepatuhan Baku Mutu per Lokasi Pantau")
    ax2.legend(loc="upper center", ncol=2, fontsize=8.5)

    fig.suptitle(
        "Analisis Kebisingan Lapangan Kota (60 Klip) Berdasarkan Zona & Waktu",
        fontsize=13.5,
        fontweight="bold",
        y=1.02,
    )
    fig.tight_layout()
    fig.savefig(out_path, dpi=300, bbox_inches="tight")
    plt.close(fig)


def plot_fig08_system_architecture(out_path: Path) -> None:
    """Figure 8: Clean vector system architecture diagram in Indonesian."""
    fig, ax = plt.subplots(figsize=(14.0, 6.8))
    ax.set_xlim(0, 100)
    ax.set_ylim(0, 56)
    ax.axis("off")
    ax.grid(False)

    def draw_box(x, y, w, h, title, body, facecolor, edgecolor="#1E293B", title_color="white"):
        box = patches.FancyBboxPatch(
            (x, y),
            w,
            h,
            boxstyle="round,pad=0.6,rounding_size=1.4",
            facecolor=facecolor,
            edgecolor=edgecolor,
            linewidth=1.5,
        )
        ax.add_patch(box)
        header_h = min(4.2, h * 0.36)
        header = patches.FancyBboxPatch(
            (x, y + h - header_h),
            w,
            header_h,
            boxstyle="round,pad=0.6,rounding_size=1.2",
            facecolor=edgecolor,
            edgecolor=edgecolor,
            linewidth=1.0,
        )
        ax.add_patch(header)
        ax.text(
            x + w / 2.0,
            y + h - header_h / 2.0,
            title,
            ha="center",
            va="center",
            color=title_color,
            fontsize=9.5,
            fontweight="bold",
        )
        ax.text(
            x + w / 2.0,
            y + (h - header_h) / 2.0,
            body,
            ha="center",
            va="center",
            color="#0F172A",
            fontsize=8.4,
            linespacing=1.35,
        )

    def draw_arrow(x1, y1, x2, y2):
        ax.annotate(
            "",
            xy=(x2, y2),
            xytext=(x1, y1),
            arrowprops=dict(arrowstyle="-|>,head_width=0.45,head_length=0.7", color="#334155", lw=1.7),
        )

    # Layer 1: Input & Preprocessing
    draw_box(
        2,
        29,
        20,
        18,
        "1. Akuisisi Audio",
        "• Unggah (.wav/.mp3/\n  .ogg/.m4a/.webm)\n• Metadata Lokasi & Jam\n• Mono 22.050 Hz\n• Sliding Window 4s/1s",
        "#EFF6FF",
        "#1D4ED8",
    )

    # Layer 2: Dual Feature + Acoustic Engine
    draw_box(
        27,
        36,
        22,
        14,
        "2A. Ekstraksi Fitur ML",
        "• Mel-Spektrogram (128×173)\n  fmin=20, fmax=8000 Hz\n• MFCC 244-dim (40 + Δ + ΔΔ\n  + Centroid, Rolloff, ZCR, RMS)",
        "#ECFDF5",
        "#0F766E",
    )
    draw_box(
        27,
        14,
        22,
        15,
        "2B. Estimasi dB(A) SPL",
        "• Filter IIR IEC 61672-1\n  (A-Weighting SOS)\n• Leq dB(A) & Peak dB(A)\n• Ambang KepmenLH No. 48/96\n  (70 dB(A) -> Normal/Bising)",
        "#FFFBEB",
        "#B45309",
    )

    # Layer 3: Inference Models
    draw_box(
        54,
        32,
        20,
        18,
        "3. Klasifikasi Sumber Suara",
        "• 2D-CNN + SpecAugment\n  (Utama, PyTorch CUDA)\n• SVM (RBF) & Random Forest\n• 6 Kelas Kebisingan Kota\n• Rata-rata Probabilitas Window",
        "#F0FDFA",
        "#0F766E",
    )

    # Layer 4: Backend + NoSQL
    draw_box(
        54,
        8,
        20,
        17,
        "4. Penyimpanan NoSQL",
        "• MongoDB / Persistent Store\n• Koleksi: locations,\n  recordings, model_evaluations\n• Agregasi Jam Puncak &\n  Sumber Suara Dominan",
        "#F5F3FF",
        "#6D28D9",
    )

    # Layer 5: FastAPI & Frontend
    draw_box(
        79,
        18,
        19,
        27,
        "5. API & Dashboard Web",
        "• FastAPI REST (/api/v1)\n  /analyze, /dashboard,\n  /recordings, /models\n• React + Tailwind + Recharts\n• SiBising Kota:\n  Pantau Lokasi, Jam Bising,\n  Spektrogram & Pemutar Audio",
        "#F8FAFC",
        "#0F172A",
    )

    # Arrows
    draw_arrow(22.6, 41, 26.4, 43)
    draw_arrow(22.6, 34, 26.4, 22)
    draw_arrow(49.6, 43, 53.4, 42)
    draw_arrow(49.6, 21, 53.4, 17)
    draw_arrow(64.0, 31.4, 64.0, 25.6)
    draw_arrow(74.6, 40, 78.4, 35)
    draw_arrow(74.6, 17, 78.4, 26)

    ax.text(
        50,
        54.0,
        "Arsitektur Sistem Pemantauan & Klasifikasi Kebisingan Kota (SiBising Kota)",
        ha="center",
        va="center",
        fontsize=13.5,
        fontweight="bold",
        color="#0F172A",
    )
    ax.text(
        50,
        2.5,
        "Alur Terpadu: Pra-pemrosesan Sinyal -> Klasifikasi 6 Kelas + Filter A-Weighting IEC 61672-1 -> FastAPI & MongoDB NoSQL -> Dashboard Satpol PP / DLH",
        ha="center",
        va="center",
        fontsize=9.2,
        style="italic",
        color="#475569",
    )

    fig.savefig(out_path, dpi=300, bbox_inches="tight")
    plt.close(fig)


def generate_all_figures() -> list[Path]:
    """Generate all 8 publication figures into reports/figures/."""
    ensure_output_dirs()
    configure_style()

    comparison = json.loads(MODEL_COMPARISON_PATH.read_text(encoding="utf-8"))
    us8k_df = load_us8k_metadata()
    field_df = load_field_metadata()

    outputs = [
        FIGURES_DIR / "fig01_class_distribution.png",
        FIGURES_DIR / "fig02_waveform_mfcc_melspec.png",
        FIGURES_DIR / "fig03_cnn_learning_curves.png",
        FIGURES_DIR / "fig04_confusion_matrices.png",
        FIGURES_DIR / "fig05_model_comparison.png",
        FIGURES_DIR / "fig06_per_class_f1.png",
        FIGURES_DIR / "fig07_field_location_analysis.png",
        FIGURES_DIR / "fig08_system_architecture.png",
    ]

    plot_fig01_class_distribution(us8k_df, field_df, outputs[0])
    plot_fig02_waveform_mfcc_melspec(us8k_df, outputs[1])
    plot_fig03_cnn_learning_curves(comparison, outputs[2])
    plot_fig04_confusion_matrices(comparison, outputs[3])
    plot_fig05_model_comparison(comparison, outputs[4])
    plot_fig06_per_class_f1(comparison, outputs[5])
    plot_fig07_field_location_analysis(outputs[6])
    plot_fig08_system_architecture(outputs[7])

    for path in outputs:
        print(f"[Figures] Saved {path} ({path.stat().st_size / 1024:.1f} KB)")
    return outputs


if __name__ == "__main__":
    generate_all_figures()
