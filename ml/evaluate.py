"""Evaluate RF, SVM, and 2D-CNN on US8K Val (Fold 8), Test (Folds 9-10), and 60 Field Clips."""

from __future__ import annotations

import json
import time
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
import torch
from sklearn.metrics import (
    accuracy_score,
    confusion_matrix,
    precision_recall_fscore_support,
)

from ml.config import (
    CLASS_LABELS_ID,
    CLASS_NAMES,
    CLASS_TO_ID,
    CNN_MODEL_PATH,
    ID_TO_CLASS,
    KEPMENLH_THRESHOLDS_DB,
    MEL_SPEC_SHAPE,
    METRICS_DIR,
    MFCC_FEATURE_DIM,
    MODEL_COMPARISON_PATH,
    RF_MODEL_PATH,
    SAMPLE_RATE,
    SVM_MODEL_PATH,
    TEST_FOLDS,
    TRAIN_FOLDS,
    VAL_FOLDS,
    WINDOW_SEC,
    ZONE_LABELS_ID,
    ensure_output_dirs,
)
from ml.features import (
    estimate_noise_level,
    extract_mel_spectrogram,
    extract_mfcc_features,
    load_audio,
    load_field_metadata,
    load_us8k_metadata,
    split_into_windows,
)
from ml.train_cnn import load_cnn_model, predict_cnn_probs


def compute_classification_metrics(
    y_true: np.ndarray,
    y_pred: np.ndarray,
) -> dict:
    """Compute overall and per-class classification metrics and 6x6 confusion matrix."""
    labels = list(range(len(CLASS_NAMES)))
    acc = float(accuracy_score(y_true, y_pred))
    macro_p, macro_r, macro_f1, _ = precision_recall_fscore_support(
        y_true, y_pred, labels=labels, average="macro", zero_division=0
    )
    weighted_f1 = float(
        precision_recall_fscore_support(
            y_true, y_pred, labels=labels, average="weighted", zero_division=0
        )[2]
    )
    p_cls, r_cls, f1_cls, sup_cls = precision_recall_fscore_support(
        y_true, y_pred, labels=labels, average=None, zero_division=0
    )
    cm = confusion_matrix(y_true, y_pred, labels=labels).tolist()

    per_class: dict[str, dict] = {}
    for idx, cls_name in enumerate(CLASS_NAMES):
        per_class[cls_name] = {
            "class_id": idx,
            "label_id": CLASS_LABELS_ID[cls_name],
            "precision": float(p_cls[idx]),
            "recall": float(r_cls[idx]),
            "f1": float(f1_cls[idx]),
            "support": int(sup_cls[idx]),
        }

    return {
        "accuracy": acc,
        "macro_precision": float(macro_p),
        "macro_recall": float(macro_r),
        "macro_f1": float(macro_f1),
        "weighted_f1": weighted_f1,
        "num_samples": int(len(y_true)),
        "per_class": per_class,
        "confusion_matrix": cm,
    }


def preload_audio_records(df: pd.DataFrame) -> list[np.ndarray]:
    """Load all waveforms for a DataFrame once into memory."""
    waves: list[np.ndarray] = []
    for path in df["audio_path"].tolist():
        y, _ = load_audio(path, sr=SAMPLE_RATE, mono=True)
        waves.append(y)
    return waves


def predict_clip_probs_classical(model, waveforms: list[np.ndarray]) -> np.ndarray:
    """Predict clip probabilities (N, 6) averaging across 4.0s sliding windows when >4.0s."""
    probs_out: list[np.ndarray] = []
    for y in waveforms:
        windows = split_into_windows(y)
        feats = np.stack([extract_mfcc_features(w, sr=SAMPLE_RATE) for w in windows], axis=0)
        win_probs = model.predict_proba(feats)
        probs_out.append(np.mean(win_probs, axis=0))
    return np.asarray(probs_out, dtype=np.float64)


def predict_clip_probs_cnn(model, waveforms: list[np.ndarray], device: torch.device) -> np.ndarray:
    """Predict clip probabilities (N, 6) with CNN averaging across 4.0s sliding windows."""
    probs_out: list[np.ndarray] = []
    for y in waveforms:
        windows = split_into_windows(y)
        mels = np.stack([extract_mel_spectrogram(w, sr=SAMPLE_RATE) for w in windows], axis=0)
        win_probs = predict_cnn_probs(model, mels, device=device)
        probs_out.append(np.mean(win_probs, axis=0))
    return np.asarray(probs_out, dtype=np.float64)


def benchmark_latency_ms(
    waveforms: list[np.ndarray],
    model_type: str,
    model,
    device: torch.device | None = None,
    max_samples: int = 200,
) -> tuple[float, float]:
    """Measure end-to-end (feature + model) and model-only latency in ms per clip."""
    sample_waves = waveforms[: min(max_samples, len(waveforms))]
    if not sample_waves:
        return 0.0, 0.0

    # Warm-up
    warm_w = split_into_windows(sample_waves[0])[0]
    if model_type in ("rf", "svm"):
        warm_feat = extract_mfcc_features(warm_w, sr=SAMPLE_RATE)[np.newaxis, :]
        _ = model.predict_proba(warm_feat)
    else:
        warm_mel = extract_mel_spectrogram(warm_w, sr=SAMPLE_RATE)[np.newaxis, :, :]
        _ = predict_cnn_probs(model, warm_mel, device=device)
        if device is not None and device.type == "cuda":
            torch.cuda.synchronize(device)

    # End-to-end latency (feature extraction + model forward)
    t0 = time.perf_counter()
    precomputed: list[np.ndarray] = []
    for y in sample_waves:
        windows = split_into_windows(y)
        if model_type in ("rf", "svm"):
            feats = np.stack([extract_mfcc_features(w, sr=SAMPLE_RATE) for w in windows], axis=0)
            _ = model.predict_proba(feats)
            precomputed.append(feats)
        else:
            mels = np.stack([extract_mel_spectrogram(w, sr=SAMPLE_RATE) for w in windows], axis=0)
            _ = predict_cnn_probs(model, mels, device=device)
            precomputed.append(mels)
    if model_type == "cnn" and device is not None and device.type == "cuda":
        torch.cuda.synchronize(device)
    e2e_ms = ((time.perf_counter() - t0) * 1000.0) / len(sample_waves)

    # Model forward only (from precomputed features)
    t1 = time.perf_counter()
    for feat in precomputed:
        if model_type in ("rf", "svm"):
            _ = model.predict_proba(feat)
        else:
            _ = predict_cnn_probs(model, feat, device=device)
    if model_type == "cnn" and device is not None and device.type == "cuda":
        torch.cuda.synchronize(device)
    fwd_ms = ((time.perf_counter() - t1) * 1000.0) / len(sample_waves)

    return float(e2e_ms), float(fwd_ms)


def evaluate_field_acoustics(
    field_df: pd.DataFrame,
    field_waves: list[np.ndarray],
    cnn_probs: np.ndarray,
    rf_probs: np.ndarray,
    svm_probs: np.ndarray,
) -> tuple[pd.DataFrame, dict]:
    """Compute per-clip acoustic SPL, predictions, and zone/location/hour aggregations."""
    records: list[dict] = []
    for idx, (_, row) in enumerate(field_df.iterrows()):
        y = field_waves[idx]
        zone_type = str(row.get("zone_type", "pasar")).strip().lower()
        noise = estimate_noise_level(y, sr=SAMPLE_RATE, zone_type=zone_type)

        cnn_pred_id = int(np.argmax(cnn_probs[idx]))
        rf_pred_id = int(np.argmax(rf_probs[idx]))
        svm_pred_id = int(np.argmax(svm_probs[idx]))
        true_id = int(row["classID"])

        recorded_hour = int(row.get("recorded_hour", 12))
        records.append(
            {
                "clip_idx": idx,
                "rel_path": str(row.get("rel_path", "")),
                "location_id": str(row.get("location_id", zone_type)),
                "location_name": str(row.get("location_name", zone_type)),
                "zone_type": zone_type,
                "zone_label_id": ZONE_LABELS_ID.get(zone_type, zone_type),
                "recorded_at": str(row.get("recorded_at", "")),
                "recorded_hour": recorded_hour,
                "true_class": ID_TO_CLASS[true_id],
                "true_label_id": CLASS_LABELS_ID[ID_TO_CLASS[true_id]],
                "cnn_pred_class": ID_TO_CLASS[cnn_pred_id],
                "cnn_pred_label_id": CLASS_LABELS_ID[ID_TO_CLASS[cnn_pred_id]],
                "cnn_confidence": float(np.max(cnn_probs[idx])),
                "cnn_correct": bool(cnn_pred_id == true_id),
                "rf_pred_class": ID_TO_CLASS[rf_pred_id],
                "rf_correct": bool(rf_pred_id == true_id),
                "svm_pred_class": ID_TO_CLASS[svm_pred_id],
                "svm_correct": bool(svm_pred_id == true_id),
                "db_spl_avg": float(noise["db_spl_avg"]),
                "db_spl_peak": float(noise["db_spl_peak"]),
                "noise_threshold_db": float(noise["noise_threshold_db"]),
                "status": str(noise["status"]),
            }
        )

    eval_df = pd.DataFrame(records)
    eval_df.to_csv(METRICS_DIR / "field_predictions_eval.csv", index=False)

    by_zone: dict[str, dict] = {}
    for zone, zdf in eval_df.groupby("zone_type"):
        hourly_means = zdf.groupby("recorded_hour")["db_spl_avg"].mean()
        peak_hour = int(hourly_means.idxmax()) if len(hourly_means) else 0
        dom_source = str(zdf["cnn_pred_class"].value_counts().idxmax())
        by_zone[str(zone)] = {
            "zone_label_id": ZONE_LABELS_ID.get(str(zone), str(zone)),
            "count": int(len(zdf)),
            "bising_count": int((zdf["status"] == "bising").sum()),
            "normal_count": int((zdf["status"] == "normal").sum()),
            "avg_db_spl": float(zdf["db_spl_avg"].mean()),
            "max_db_spl": float(zdf["db_spl_avg"].max()),
            "peak_hour": peak_hour,
            "dominant_source": dom_source,
            "dominant_source_label_id": CLASS_LABELS_ID[dom_source],
            "cnn_accuracy": float(zdf["cnn_correct"].mean()),
        }

    by_location: dict[str, dict] = {}
    for loc_id, ldf in eval_df.groupby("location_id"):
        hourly_means = ldf.groupby("recorded_hour")["db_spl_avg"].mean()
        peak_hour = int(hourly_means.idxmax()) if len(hourly_means) else 0
        dom_source = str(ldf["cnn_pred_class"].value_counts().idxmax())
        by_location[str(loc_id)] = {
            "location_name": str(ldf["location_name"].iloc[0]),
            "zone_type": str(ldf["zone_type"].iloc[0]),
            "count": int(len(ldf)),
            "bising_count": int((ldf["status"] == "bising").sum()),
            "normal_count": int((ldf["status"] == "normal").sum()),
            "avg_db_spl": float(ldf["db_spl_avg"].mean()),
            "max_db_spl": float(ldf["db_spl_avg"].max()),
            "peak_hour": peak_hour,
            "dominant_source": dom_source,
            "dominant_source_label_id": CLASS_LABELS_ID[dom_source],
            "cnn_accuracy": float(ldf["cnn_correct"].mean()),
        }

    hourly_stats: list[dict] = []
    for (zone, hr), hdf in eval_df.groupby(["zone_type", "recorded_hour"]):
        hourly_stats.append(
            {
                "zone_type": str(zone),
                "hour": int(hr),
                "count": int(len(hdf)),
                "avg_db_spl": float(hdf["db_spl_avg"].mean()),
                "max_db_spl": float(hdf["db_spl_peak"].max()),
                "bising_count": int((hdf["status"] == "bising").sum()),
            }
        )

    return eval_df, {
        "total_clips": int(len(eval_df)),
        "bising_count": int((eval_df["status"] == "bising").sum()),
        "normal_count": int((eval_df["status"] == "normal").sum()),
        "avg_db_spl": float(eval_df["db_spl_avg"].mean()),
        "by_zone": by_zone,
        "by_location": by_location,
        "hourly_stats": hourly_stats,
    }


def run_evaluation() -> dict:
    """Run unified evaluation across US8K Val, US8K Test, and 60 Field Clips."""
    ensure_output_dirs()

    us8k_df = load_us8k_metadata()
    train_df = us8k_df[us8k_df["fold"].isin(TRAIN_FOLDS)].reset_index(drop=True)
    val_df = us8k_df[us8k_df["fold"].isin(VAL_FOLDS)].reset_index(drop=True)
    test_df = us8k_df[us8k_df["fold"].isin(TEST_FOLDS)].reset_index(drop=True)
    field_df = load_field_metadata()

    print(
        f"[Evaluate] Loaded splits -> train={len(train_df)}, val={len(val_df)}, "
        f"test={len(test_df)}, field={len(field_df)}"
    )

    val_waves = preload_audio_records(val_df)
    test_waves = preload_audio_records(test_df)
    field_waves = preload_audio_records(field_df)

    y_val = val_df["classID"].to_numpy(dtype=np.int64)
    y_test = test_df["classID"].to_numpy(dtype=np.int64)
    y_field = field_df["classID"].to_numpy(dtype=np.int64)

    # Load training summaries if available
    classical_summary_path = METRICS_DIR / "classical_training_summary.json"
    classical_summary = (
        json.loads(classical_summary_path.read_text(encoding="utf-8"))
        if classical_summary_path.exists()
        else {}
    )
    cnn_summary_path = METRICS_DIR / "cnn_training_summary.json"
    cnn_summary = (
        json.loads(cnn_summary_path.read_text(encoding="utf-8"))
        if cnn_summary_path.exists()
        else {}
    )

    # Load models
    rf_model = joblib.load(RF_MODEL_PATH)
    svm_model = joblib.load(SVM_MODEL_PATH)
    cnn_model, cnn_ckpt, device = load_cnn_model(CNN_MODEL_PATH)

    # Predictions
    rf_val_probs = predict_clip_probs_classical(rf_model, val_waves)
    rf_test_probs = predict_clip_probs_classical(rf_model, test_waves)
    rf_field_probs = predict_clip_probs_classical(rf_model, field_waves)

    svm_val_probs = predict_clip_probs_classical(svm_model, val_waves)
    svm_test_probs = predict_clip_probs_classical(svm_model, test_waves)
    svm_field_probs = predict_clip_probs_classical(svm_model, field_waves)

    cnn_val_probs = predict_clip_probs_cnn(cnn_model, val_waves, device)
    cnn_test_probs = predict_clip_probs_cnn(cnn_model, test_waves, device)
    cnn_field_probs = predict_clip_probs_cnn(cnn_model, field_waves, device)

    # Latency benchmarks on test clips
    rf_e2e_ms, rf_fwd_ms = benchmark_latency_ms(test_waves, "rf", rf_model)
    svm_e2e_ms, svm_fwd_ms = benchmark_latency_ms(test_waves, "svm", svm_model)
    cnn_e2e_ms, cnn_fwd_ms = benchmark_latency_ms(test_waves, "cnn", cnn_model, device=device)

    def _size_mb(path: Path) -> float:
        return float(path.stat().st_size / (1024.0 * 1024.0))

    models_payload = {
        "rf": {
            "model_id": "rf",
            "display_name": "Random Forest + MFCC",
            "feature_type": "MFCC (244-dim)",
            "artifact_path": "models/rf_mfcc.joblib",
            "best_params": classical_summary.get("rf", {}).get("best_params", {}),
            "train_time_sec": float(classical_summary.get("rf", {}).get("train_time_sec", 0.0)),
            "avg_inference_ms": rf_e2e_ms,
            "model_forward_ms": rf_fwd_ms,
            "model_size_mb": _size_mb(RF_MODEL_PATH),
            "val": compute_classification_metrics(y_val, np.argmax(rf_val_probs, axis=1)),
            "test": compute_classification_metrics(y_test, np.argmax(rf_test_probs, axis=1)),
            "field": compute_classification_metrics(y_field, np.argmax(rf_field_probs, axis=1)),
        },
        "svm": {
            "model_id": "svm",
            "display_name": "SVM (RBF) + MFCC",
            "feature_type": "MFCC (244-dim) + StandardScaler",
            "artifact_path": "models/svm_mfcc.joblib",
            "best_params": classical_summary.get("svm", {}).get("best_params", {}),
            "train_time_sec": float(classical_summary.get("svm", {}).get("train_time_sec", 0.0)),
            "avg_inference_ms": svm_e2e_ms,
            "model_forward_ms": svm_fwd_ms,
            "model_size_mb": _size_mb(SVM_MODEL_PATH),
            "val": compute_classification_metrics(y_val, np.argmax(svm_val_probs, axis=1)),
            "test": compute_classification_metrics(y_test, np.argmax(svm_test_probs, axis=1)),
            "field": compute_classification_metrics(y_field, np.argmax(svm_field_probs, axis=1)),
        },
        "cnn": {
            "model_id": "cnn",
            "display_name": "2D-CNN + Mel-Spectrogram",
            "feature_type": "Mel-Spectrogram (128x173) + SpecAugment",
            "artifact_path": "models/cnn_melspec.pt",
            "best_params": {
                "optimizer": "AdamW",
                "lr": 1e-3,
                "scheduler": "CosineAnnealingLR",
                "best_epoch": int(cnn_ckpt.get("best_epoch", 0)),
                "device": str(cnn_ckpt.get("device", str(device))),
            },
            "train_time_sec": float(
                cnn_ckpt.get("train_time_sec", cnn_summary.get("train_time_sec", 0.0))
            ),
            "avg_inference_ms": cnn_e2e_ms,
            "model_forward_ms": cnn_fwd_ms,
            "model_size_mb": _size_mb(CNN_MODEL_PATH),
            "val": compute_classification_metrics(y_val, np.argmax(cnn_val_probs, axis=1)),
            "test": compute_classification_metrics(y_test, np.argmax(cnn_test_probs, axis=1)),
            "field": compute_classification_metrics(y_field, np.argmax(cnn_field_probs, axis=1)),
        },
    }

    comparison_table: list[dict] = []
    for key in ("rf", "svm", "cnn"):
        m = models_payload[key]
        comparison_table.append(
            {
                "model_id": m["model_id"],
                "display_name": m["display_name"],
                "feature_type": m["feature_type"],
                "val_accuracy": m["val"]["accuracy"],
                "val_macro_f1": m["val"]["macro_f1"],
                "test_accuracy": m["test"]["accuracy"],
                "test_macro_precision": m["test"]["macro_precision"],
                "test_macro_recall": m["test"]["macro_recall"],
                "test_macro_f1": m["test"]["macro_f1"],
                "test_weighted_f1": m["test"]["weighted_f1"],
                "field_accuracy": m["field"]["accuracy"],
                "field_macro_f1": m["field"]["macro_f1"],
                "train_time_sec": m["train_time_sec"],
                "avg_inference_ms": m["avg_inference_ms"],
                "model_forward_ms": m["model_forward_ms"],
                "model_size_mb": m["model_size_mb"],
            }
        )

    best_model = max(
        ("rf", "svm", "cnn"),
        key=lambda k: models_payload[k]["test"]["macro_f1"],
    )

    _, field_eval_details = evaluate_field_acoustics(
        field_df, field_waves, cnn_field_probs, rf_field_probs, svm_field_probs
    )

    class_counts_by_split = {
        cls_name: {
            "train": int((train_df["classID"] == CLASS_TO_ID[cls_name]).sum()),
            "val": int((val_df["classID"] == CLASS_TO_ID[cls_name]).sum()),
            "test": int((test_df["classID"] == CLASS_TO_ID[cls_name]).sum()),
            "field": int((field_df["classID"] == CLASS_TO_ID[cls_name]).sum()),
        }
        for cls_name in CLASS_NAMES
    }

    output = {
        "active_model": "cnn",
        "best_model": best_model,
        "dataset_info": {
            "dataset_name": "UrbanSound8K (6-Class Urban Noise Subset)",
            "field_dataset_name": "Rekaman Lapangan Kota (60 Klip 5.0s)",
            "classes": CLASS_NAMES,
            "class_labels_id": CLASS_LABELS_ID,
            "split_policy": "Official fold-disjoint split (Train: Folds 1-7, Val: Fold 8, Test: Folds 9-10)",
            "train_folds": list(TRAIN_FOLDS),
            "val_folds": list(VAL_FOLDS),
            "test_folds": list(TEST_FOLDS),
            "train_samples": int(len(train_df)),
            "val_samples": int(len(val_df)),
            "test_samples": int(len(test_df)),
            "field_samples": int(len(field_df)),
            "class_counts": class_counts_by_split,
            "sample_rate": SAMPLE_RATE,
            "window_sec": WINDOW_SEC,
            "mfcc_dim": MFCC_FEATURE_DIM,
            "mel_shape": list(MEL_SPEC_SHAPE),
            "kepmenlh_thresholds_db": KEPMENLH_THRESHOLDS_DB,
        },
        "models": models_payload,
        "comparison_table": comparison_table,
        "field_evaluation_details": field_eval_details,
        "cnn_training_history": cnn_ckpt.get("history", cnn_summary.get("history", [])),
    }

    with open(MODEL_COMPARISON_PATH, "w", encoding="utf-8") as f:
        json.dump(output, f, indent=2)

    print(f"[Evaluate] Wrote full comparison -> {MODEL_COMPARISON_PATH}")
    for row in comparison_table:
        print(
            f"  - {row['display_name']:26s} | "
            f"Val Acc={row['val_accuracy']:.4f} F1={row['val_macro_f1']:.4f} | "
            f"Test Acc={row['test_accuracy']:.4f} F1={row['test_macro_f1']:.4f} | "
            f"Field Acc={row['field_accuracy']:.4f} F1={row['field_macro_f1']:.4f} | "
            f"Train={row['train_time_sec']:.2f}s | Inf={row['avg_inference_ms']:.2f}ms | "
            f"Size={row['model_size_mb']:.2f}MB"
        )
    return output


if __name__ == "__main__":
    run_evaluation()
