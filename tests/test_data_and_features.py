"""Tests for UrbanSound8K 6-class dataset, field recordings, and signal feature contracts."""

from __future__ import annotations

import json
from datetime import datetime
from pathlib import Path

import numpy as np
import pandas as pd
import pytest
import soundfile as sf

ROOT_DIR = Path(__file__).resolve().parent.parent
US8K_DIR = ROOT_DIR / "data" / "urbansound8k"
US8K_META = US8K_DIR / "metadata_6class.csv"
FIELD_DIR = ROOT_DIR / "data" / "field_recordings"
FIELD_META = FIELD_DIR / "metadata_field.csv"
MANIFEST_PATH = ROOT_DIR / "data" / "sources_manifest.json"
PHONE_GUIDE_PATH = FIELD_DIR / "README_REKAM_PONSEL.md"

EXPECTED_CLASSES = {
    0: "car_horn",
    1: "siren",
    2: "engine_idling",
    3: "street_music",
    4: "jackhammer",
    5: "children_playing",
}
EXPECTED_ZONES = {"pasar", "terminal", "kawasan_wisata"}
TARGET_SR = 22050


def _resolve_us8k_wav(rel_path: str) -> Path:
    candidate = US8K_DIR / rel_path
    if candidate.exists():
        return candidate
    alt = US8K_DIR / "audio" / rel_path
    if alt.exists():
        return alt
    return candidate


def _resolve_field_wav(row: pd.Series) -> Path:
    for col in ("rel_path", "file_path", "filename", "path"):
        if col in row and pd.notna(row[col]):
            val = str(row[col])
            for base in (FIELD_DIR, FIELD_DIR / "audio", ROOT_DIR):
                p = base / val
                if p.exists():
                    return p
    raise FileNotFoundError(f"Could not resolve field WAV path from row: {row.to_dict()}")


def test_urbansound8k_metadata_and_zero_fold_leakage() -> None:
    assert US8K_META.exists(), f"Missing UrbanSound8K metadata: {US8K_META}"
    df = pd.read_csv(US8K_META)
    assert len(df) > 1000, f"Expected full 6-class UrbanSound8K (>1000 rows), got {len(df)}"

    required_cols = {"fold", "fsID", "classID", "class", "rel_path", "duration"}
    missing = required_cols - set(df.columns)
    assert not missing, f"Missing columns in metadata_6class.csv: {missing}"

    assert set(df["classID"].unique()) == set(EXPECTED_CLASSES.keys())
    for cid, cname in EXPECTED_CLASSES.items():
        subset = df[df["classID"] == cid]
        assert len(subset) > 50, f"Class {cname} has suspiciously few clips: {len(subset)}"
        assert set(subset["class"].unique()) == {cname}

    folds = set(df["fold"].astype(int).unique())
    assert folds == set(range(1, 11)), f"Expected folds 1..10, got {sorted(folds)}"

    train_df = df[df["fold"].isin(range(1, 8))]
    val_df = df[df["fold"] == 8]
    test_df = df[df["fold"].isin((9, 10))]
    assert len(train_df) > 0 and len(val_df) > 0 and len(test_df) > 0

    train_fsids = set(train_df["fsID"].astype(str))
    val_fsids = set(val_df["fsID"].astype(str))
    test_fsids = set(test_df["fsID"].astype(str))
    assert not (train_fsids & val_fsids), "fsID leakage between train (1..7) and val (8)"
    assert not (train_fsids & test_fsids), "fsID leakage between train (1..7) and test (9..10)"
    assert not (val_fsids & test_fsids), "fsID leakage between val (8) and test (9..10)"

    assert not (set(train_df["rel_path"]) & set(val_df["rel_path"]))
    assert not (set(train_df["rel_path"]) & set(test_df["rel_path"]))
    assert not (set(val_df["rel_path"]) & set(test_df["rel_path"]))


def test_urbansound8k_wav_integrity() -> None:
    df = pd.read_csv(US8K_META)

    # Header check across ALL files in metadata_6class.csv
    for row in df.itertuples(index=False):
        wav_path = _resolve_us8k_wav(str(row.rel_path))
        assert wav_path.exists(), f"Missing US8K audio file: {wav_path}"
        info = sf.info(str(wav_path))
        assert info.samplerate == TARGET_SR, f"{wav_path}: expected 22050 Hz, got {info.samplerate}"
        assert info.channels == 1, f"{wav_path}: expected mono, got {info.channels} channels"
        assert info.frames > 0, f"{wav_path}: empty audio file"

    # Full waveform decode check on a stratified sample across every fold & class
    sample_df = df.groupby(["fold", "classID"], group_keys=False).head(1)
    for row in sample_df.itertuples(index=False):
        wav_path = _resolve_us8k_wav(str(row.rel_path))
        y, sr = sf.read(str(wav_path), dtype="float32")
        assert sr == TARGET_SR
        assert y.ndim == 1
        assert np.all(np.isfinite(y)), f"Non-finite samples in {wav_path}"
        rms = float(np.sqrt(np.mean(y**2)))
        assert rms > 1e-5, f"Silent clip detected in US8K: {wav_path}"


def test_field_recordings_manifest_and_wav_integrity() -> None:
    assert FIELD_META.exists(), f"Missing field metadata: {FIELD_META}"
    assert MANIFEST_PATH.exists(), f"Missing sources manifest: {MANIFEST_PATH}"
    assert PHONE_GUIDE_PATH.exists(), f"Missing phone recording guide: {PHONE_GUIDE_PATH}"
    assert PHONE_GUIDE_PATH.read_text(encoding="utf-8").strip(), "README_REKAM_PONSEL.md is empty"

    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    assert isinstance(manifest, (dict, list)) and len(manifest) > 0

    df = pd.read_csv(FIELD_META)
    assert len(df) >= 50, f"Expected >= 50 field recordings, found {len(df)}"
    assert set(df["zone_type"].unique()) == EXPECTED_ZONES
    for zone in EXPECTED_ZONES:
        zone_count = int((df["zone_type"] == zone).sum())
        assert zone_count >= 15, f"Zone {zone} has too few clips: {zone_count}"

    assert set(df["true_class"].unique()).issubset(set(EXPECTED_CLASSES.values()))

    peaks: list[float] = []
    for _, row in df.iterrows():
        dt = datetime.fromisoformat(str(row["recorded_at"]).replace("Z", "+00:00"))
        hour = int(row["recorded_hour"])
        assert 0 <= hour <= 23
        assert dt.hour == hour, f"recorded_hour mismatch for {row.to_dict()}"

        wav_path = _resolve_field_wav(row)
        y, sr = sf.read(str(wav_path), dtype="float32")
        assert sr == TARGET_SR, f"{wav_path}: expected {TARGET_SR} Hz, got {sr}"
        assert y.ndim == 1, f"{wav_path}: expected mono, got shape {y.shape}"
        dur = len(y) / sr
        assert 4.8 <= dur <= 5.2, f"{wav_path}: expected ~5.0s, got {dur:.3f}s"
        assert np.all(np.isfinite(y)), f"Non-finite samples in {wav_path}"
        rms = float(np.sqrt(np.mean(y**2)))
        assert rms > 1e-4, f"Silent field recording detected: {wav_path}"
        peaks.append(float(np.max(np.abs(y))))

    # Verify realistic loudness variation rather than naive peak=1.0 normalization everywhere
    peaks_arr = np.array(peaks, dtype=np.float64)
    assert float(np.std(peaks_arr)) > 0.02, (
        "All field clips appear peak-normalized identically; expected natural loudness variation"
    )


def test_feature_shapes_and_a_weighted_dba_monotonicity() -> None:
    from ml import config, features  # noqa: WPS433

    assert config.SAMPLE_RATE == TARGET_SR
    assert config.WINDOW_SAMPLES == int(TARGET_SR * 4.0)

    # 1. Exact 4.0s window -> MFCC (244,) and Mel-Spec (128, 173)
    rng = np.random.default_rng(42)
    y_4s = (0.05 * rng.standard_normal(config.WINDOW_SAMPLES)).astype(np.float32)

    mfcc_vec = features.extract_mfcc_features(y_4s, sr=TARGET_SR)
    assert mfcc_vec.shape == (244,), f"Expected MFCC shape (244,), got {mfcc_vec.shape}"
    assert np.all(np.isfinite(mfcc_vec))

    melspec = features.extract_mel_spectrogram(y_4s, sr=TARGET_SR)
    assert melspec.shape == (128, 173), f"Expected Mel-Spec shape (128, 173), got {melspec.shape}"
    assert np.all(np.isfinite(melspec))

    # 2. Short clip (<4.0s) pads cleanly and preserves exact shapes
    y_short = (0.05 * rng.standard_normal(TARGET_SR * 2)).astype(np.float32)
    windows_short = features.split_into_windows(y_short)
    assert len(windows_short) == 1
    assert len(windows_short[0]) == config.WINDOW_SAMPLES
    assert features.extract_mfcc_features(windows_short[0], sr=TARGET_SR).shape == (244,)
    assert features.extract_mel_spectrogram(windows_short[0], sr=TARGET_SR).shape == (128, 173)

    # 3. 5.0s clip produces 2 sliding windows (4.0s window, 1.0s hop)
    y_5s = (0.05 * rng.standard_normal(TARGET_SR * 5)).astype(np.float32)
    windows_5s = features.split_into_windows(y_5s)
    assert len(windows_5s) == 2

    # 4. IEC 61672-1 A-weighted dB(A) monotonicity & physical sanity
    t = np.linspace(0.0, 2.0, TARGET_SR * 2, endpoint=False, dtype=np.float64)
    sine_1khz = np.sin(2.0 * np.pi * 1000.0 * t).astype(np.float32)

    amps = [0.002, 0.01, 0.05, 0.25]
    leqs: list[float] = []
    peaks_db: list[float] = []
    for amp in amps:
        res = features.estimate_noise_level(sine_1khz * amp, sr=TARGET_SR, zone_type="pasar")
        leq = float(res["db_spl_avg"])
        pk = float(res["db_spl_peak"])
        assert 30.0 <= leq <= 115.0
        assert 30.0 <= pk <= 115.0
        assert pk >= leq - 1e-4
        leqs.append(leq)
        peaks_db.append(pk)

    for prev, curr in zip(leqs, leqs[1:]):
        assert curr > prev + 10.0, f"Expected strict monotonic dB(A) rise, got {leqs}"
    for prev, curr in zip(peaks_db, peaks_db[1:]):
        assert curr > prev + 10.0, f"Expected strict monotonic peak dB(A) rise, got {peaks_db}"

    # Verify A-weighting attenuates 50 Hz strongly compared to 1000 Hz at identical RMS
    sine_50hz = (0.05 * np.sin(2.0 * np.pi * 50.0 * t)).astype(np.float32)
    db_1k = float(features.estimate_noise_level(sine_1khz * 0.05, sr=TARGET_SR)["db_spl_avg"])
    db_50 = float(features.estimate_noise_level(sine_50hz, sr=TARGET_SR)["db_spl_avg"])
    assert db_1k - db_50 > 20.0, (
        f"A-weighting filter must attenuate 50 Hz vs 1 kHz by ~30 dB, got {db_1k - db_50:.2f} dB"
    )
