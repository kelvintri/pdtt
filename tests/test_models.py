"""Tests for trained RF, SVM, and 2D-CNN models and model_comparison.json metrics."""

from __future__ import annotations

import json
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
import pytest
import soundfile as sf
import torch

ROOT_DIR = Path(__file__).resolve().parent.parent
MODELS_DIR = ROOT_DIR / "models"
METRICS_PATH = ROOT_DIR / "reports" / "metrics" / "model_comparison.json"
FIELD_META = ROOT_DIR / "data" / "field_recordings" / "metadata_field.csv"
FIELD_AUDIO_DIR = ROOT_DIR / "data" / "field_recordings" / "audio"

EXPECTED_CLASSES = [
    "car_horn",
    "siren",
    "engine_idling",
    "street_music",
    "jackhammer",
    "children_playing",
]


def _pick_sample_field_wav() -> Path:
    if FIELD_META.exists():
        df = pd.read_csv(FIELD_META)
        if len(df) > 0:
            row = df.iloc[0]
            for col in ("rel_path", "file_path", "filename", "path"):
                if col in row and pd.notna(row[col]):
                    for base in (FIELD_AUDIO_DIR.parent, FIELD_AUDIO_DIR, ROOT_DIR):
                        p = base / str(row[col])
                        if p.exists():
                            return p
    wavs = sorted(FIELD_AUDIO_DIR.glob("*.wav"))
    assert wavs, f"No field WAV files found in {FIELD_AUDIO_DIR}"
    return wavs[0]


def test_model_artifacts_and_label_map_exist() -> None:
    for fname in ("rf_mfcc.joblib", "svm_mfcc.joblib", "cnn_melspec.pt", "label_map.json"):
        path = MODELS_DIR / fname
        assert path.exists(), f"Missing trained model artifact: {path}"
        assert path.stat().st_size > 0, f"Empty artifact: {path}"

    label_map = json.loads((MODELS_DIR / "label_map.json").read_text(encoding="utf-8"))
    assert label_map.get("num_classes") == 6
    assert label_map.get("class_names") == EXPECTED_CLASSES
    assert set(label_map.get("id_to_class", {}).values()) == set(EXPECTED_CLASSES)


def test_classical_models_inference_and_probabilities() -> None:
    from ml import config, features

    wav_path = _pick_sample_field_wav()
    y, sr = sf.read(str(wav_path), dtype="float32")
    if y.ndim > 1:
        y = np.mean(y, axis=1)
    assert sr == config.SAMPLE_RATE

    windows = features.split_into_windows(y)
    assert len(windows) >= 1
    feat_matrix = np.stack([features.extract_mfcc_features(w, sr=sr) for w in windows], axis=0)
    assert feat_matrix.shape[1] == 244

    for model_name in ("rf_mfcc.joblib", "svm_mfcc.joblib"):
        model = joblib.load(MODELS_DIR / model_name)
        probs_per_win = model.predict_proba(feat_matrix)
        assert probs_per_win.shape == (len(windows), 6)
        avg_probs = np.mean(probs_per_win, axis=0)
        assert avg_probs.shape == (6,)
        assert np.all(np.isfinite(avg_probs))
        assert np.all(avg_probs >= 0.0) and np.all(avg_probs <= 1.0)
        assert float(np.sum(avg_probs)) == pytest.approx(1.0, abs=1e-4)
        pred_idx = int(np.argmax(avg_probs))
        assert 0 <= pred_idx < 6


def test_cnn_model_inference_and_probabilities() -> None:
    from ml import features
    from ml.train_cnn import load_cnn_model, predict_cnn_probs

    wav_path = _pick_sample_field_wav()
    y, sr = sf.read(str(wav_path), dtype="float32")
    if y.ndim > 1:
        y = np.mean(y, axis=1)

    windows = features.split_into_windows(y)
    specs = np.stack([features.extract_mel_spectrogram(w, sr=sr) for w in windows], axis=0)
    assert specs.shape[1:] == (128, 173)

    model, ckpt, device = load_cnn_model(MODELS_DIR / "cnn_melspec.pt", device=torch.device("cpu"))
    assert ckpt.get("num_classes") == 6
    assert "mel_mean" in ckpt and "mel_std" in ckpt

    probs_per_win = predict_cnn_probs(model, specs, device=device)
    assert probs_per_win.shape == (len(windows), 6)
    avg_probs = np.mean(probs_per_win, axis=0)
    assert np.all(np.isfinite(avg_probs))
    assert np.all(avg_probs >= 0.0) and np.all(avg_probs <= 1.0)
    assert float(np.sum(avg_probs)) == pytest.approx(1.0, abs=1e-4)
    assert 0 <= int(np.argmax(avg_probs)) < 6


def test_model_comparison_metrics_sanity_and_consistency() -> None:
    assert METRICS_PATH.exists(), f"Missing model_comparison.json: {METRICS_PATH}"
    data = json.loads(METRICS_PATH.read_text(encoding="utf-8"))
    assert isinstance(data, dict)
    assert "models" in data and "comparison_table" in data

    models_section = data["models"]
    assert set(("rf", "svm", "cnn")).issubset(models_section.keys())

    for key in ("rf", "svm", "cnn"):
        entry = models_section[key]
        assert float(entry["train_time_sec"]) > 0
        assert float(entry["avg_inference_ms"]) > 0
        assert float(entry["model_size_mb"]) > 0

        for split_name in ("val", "test", "field"):
            assert split_name in entry, f"Missing '{split_name}' metrics for {key}"
            m = entry[split_name]
            acc = float(m["accuracy"])
            f1 = float(m["macro_f1"])
            n_samples = int(m["num_samples"])
            cm = np.asarray(m["confusion_matrix"], dtype=np.int64)
            assert cm.shape == (6, 6)
            assert int(cm.sum()) == n_samples
            assert int(np.trace(cm)) == pytest.approx(acc * n_samples, abs=1.0)
            assert 0.0 <= acc <= 1.0
            assert 0.0 <= f1 <= 1.0
            if split_name in ("val", "test"):
                assert acc > 0.30, f"{key} {split_name} accuracy suspiciously low: {acc}"
                assert f1 > 0.25, f"{key} {split_name} macro_f1 suspiciously low: {f1}"

        # Ensure comparison_table agrees with models payload
        row = next(r for r in data["comparison_table"] if r["model_id"] == key)
        assert row["val_accuracy"] == pytest.approx(entry["val"]["accuracy"])
        assert row["test_accuracy"] == pytest.approx(entry["test"]["accuracy"])
        assert row["test_macro_f1"] == pytest.approx(entry["test"]["macro_f1"])
        assert row["field_accuracy"] == pytest.approx(entry["field"]["accuracy"])
