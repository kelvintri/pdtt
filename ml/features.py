"""Shared audio preprocessing, MFCC/Mel-Spectrogram extraction, and IEC 61672-1 dB(A) SPL estimation."""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import Union

import librosa
import numpy as np
import soundfile as sf
from scipy import signal

from ml.config import (
    A_WEIGHTING_RMS_EPS,
    CALIBRATION_OFFSET_DB,
    CLASS_TO_ID,
    DB_SPL_MAX,
    DB_SPL_MIN,
    FIELD_AUDIO_DIR,
    FIELD_DIR,
    FIELD_METADATA_PATH,
    HOP_LENGTH,
    MEL_FMAX,
    MEL_FMIN,
    MEL_TIME_FRAMES,
    N_FFT,
    N_MELS,
    N_MFCC,
    ROOT_DIR,
    SAMPLE_RATE,
    SLIDING_HOP_SAMPLES,
    US8K_AUDIO_DIR,
    US8K_DIR,
    US8K_METADATA_PATH,
    WINDOW_SAMPLES,
    classify_noise_status,
    get_noise_threshold_db,
)


def load_audio(
    file_path: Union[str, Path],
    sr: int = SAMPLE_RATE,
    mono: bool = True,
) -> tuple[np.ndarray, int]:
    """Load an audio file as a float32 waveform resampled to ``sr``.

    Supports WAV/FLAC/OGG directly via ``soundfile`` and falls back to
    ``librosa`` / ``pydub`` (FFmpeg) for MP3, M4A, WEBM, or non-PCM containers.
    """
    path = Path(file_path)
    if not path.exists():
        raise FileNotFoundError(f"Audio file not found: {path}")

    y: np.ndarray | None = None
    orig_sr: int = sr

    try:
        data, file_sr = sf.read(str(path), dtype="float32", always_2d=False)
        if data.ndim > 1 and mono:
            data = np.mean(data, axis=1)
        y = np.asarray(data, dtype=np.float32)
        orig_sr = int(file_sr)
    except Exception:
        try:
            y_lib, file_sr = librosa.load(str(path), sr=sr, mono=mono)
            y = np.asarray(y_lib, dtype=np.float32)
            orig_sr = int(file_sr)
        except Exception as librosa_err:
            # Fallback via pydub + FFmpeg for browser/mobile formats (webm, m4a, mp3)
            try:
                from pydub import AudioSegment

                seg = AudioSegment.from_file(str(path))
                if mono:
                    seg = seg.set_channels(1)
                seg = seg.set_frame_rate(sr)
                samples = np.array(seg.get_array_of_samples(), dtype=np.float32)
                max_val = float(1 << (8 * seg.sample_width - 1))
                y = (samples / max_val).astype(np.float32)
                orig_sr = sr
            except Exception as pydub_err:
                raise RuntimeError(
                    f"Failed to decode audio file '{path}': {librosa_err}; fallback error: {pydub_err}"
                ) from pydub_err

    if y is None or y.size == 0:
        raise ValueError(f"Audio file '{path}' contains zero samples.")

    if orig_sr != sr:
        y = librosa.resample(y, orig_sr=orig_sr, target_sr=sr).astype(np.float32)

    y = np.nan_to_num(y, nan=0.0, posinf=0.0, neginf=0.0).astype(np.float32)
    return y, sr


def pad_or_trim_window(
    y: np.ndarray,
    target_samples: int = WINDOW_SAMPLES,
) -> np.ndarray:
    """Right zero-pad signals shorter than ``target_samples`` or trim longer ones."""
    arr = np.asarray(y, dtype=np.float32).reshape(-1)
    if arr.shape[0] < target_samples:
        pad_width = target_samples - arr.shape[0]
        return np.pad(arr, (0, pad_width), mode="constant", constant_values=0.0)
    if arr.shape[0] > target_samples:
        return arr[:target_samples]
    return arr


def split_into_windows(
    y: np.ndarray,
    window_samples: int = WINDOW_SAMPLES,
    hop_samples: int = SLIDING_HOP_SAMPLES,
    min_tail_samples: int = int(0.25 * SAMPLE_RATE),
) -> list[np.ndarray]:
    """Split a waveform into fixed-length windows using sliding hop for clips > window_samples."""
    arr = np.asarray(y, dtype=np.float32).reshape(-1)
    if arr.shape[0] <= window_samples:
        return [pad_or_trim_window(arr, window_samples)]

    windows: list[np.ndarray] = []
    last_end = 0
    for start in range(0, arr.shape[0] - window_samples + 1, hop_samples):
        windows.append(arr[start : start + window_samples])
        last_end = start + window_samples

    # Cover meaningful trailing audio if clip length is not an exact hop multiple
    if arr.shape[0] - last_end >= min_tail_samples:
        windows.append(arr[-window_samples:])

    return windows


def extract_mfcc_features(
    y: np.ndarray,
    sr: int = SAMPLE_RATE,
) -> np.ndarray:
    """Extract the 244-dim MFCC + delta + delta2 + spectral/energy feature vector.

    Layout (244 floats):
    - mfcc mean (40), mfcc std (40)
    - delta mean (40), delta std (40)
    - delta2 mean (40), delta2 std (40)
    - [spectral_centroid_mean, spectral_rolloff_mean, zcr_mean, rms_mean] (4)
    """
    arr = np.asarray(y, dtype=np.float32).reshape(-1)
    if arr.shape[0] < WINDOW_SAMPLES:
        arr = pad_or_trim_window(arr, WINDOW_SAMPLES)

    mfcc = librosa.feature.mfcc(
        y=arr,
        sr=sr,
        n_mfcc=N_MFCC,
        n_fft=N_FFT,
        hop_length=HOP_LENGTH,
    )
    delta1 = librosa.feature.delta(mfcc, order=1)
    delta2 = librosa.feature.delta(mfcc, order=2)

    centroid = librosa.feature.spectral_centroid(
        y=arr, sr=sr, n_fft=N_FFT, hop_length=HOP_LENGTH
    )
    rolloff = librosa.feature.spectral_rolloff(
        y=arr, sr=sr, n_fft=N_FFT, hop_length=HOP_LENGTH
    )
    zcr = librosa.feature.zero_crossing_rate(
        y=arr, frame_length=N_FFT, hop_length=HOP_LENGTH
    )
    rms = librosa.feature.rms(
        y=arr, frame_length=N_FFT, hop_length=HOP_LENGTH
    )

    vec = np.concatenate(
        [
            np.mean(mfcc, axis=1),
            np.std(mfcc, axis=1),
            np.mean(delta1, axis=1),
            np.std(delta1, axis=1),
            np.mean(delta2, axis=1),
            np.std(delta2, axis=1),
            np.array(
                [
                    float(np.mean(centroid)),
                    float(np.mean(rolloff)),
                    float(np.mean(zcr)),
                    float(np.mean(rms)),
                ],
                dtype=np.float32,
            ),
        ]
    ).astype(np.float32)

    return np.nan_to_num(vec, nan=0.0, posinf=0.0, neginf=0.0).astype(np.float32)


def extract_mel_spectrogram(
    y: np.ndarray,
    sr: int = SAMPLE_RATE,
) -> np.ndarray:
    """Extract fixed-shape (128, 173) log-power Mel-Spectrogram using ref=np.max."""
    y_win = pad_or_trim_window(y, WINDOW_SAMPLES)
    mel_power = librosa.feature.melspectrogram(
        y=y_win,
        sr=sr,
        n_fft=N_FFT,
        hop_length=HOP_LENGTH,
        n_mels=N_MELS,
        fmin=MEL_FMIN,
        fmax=MEL_FMAX,
        power=2.0,
    )
    mel_db = librosa.power_to_db(mel_power, ref=np.max).astype(np.float32)

    # Guarantee exact (128, 173) tensor shape
    if mel_db.shape[1] > MEL_TIME_FRAMES:
        mel_db = mel_db[:, :MEL_TIME_FRAMES]
    elif mel_db.shape[1] < MEL_TIME_FRAMES:
        pad_cols = MEL_TIME_FRAMES - mel_db.shape[1]
        pad_val = float(np.min(mel_db)) if mel_db.size else -80.0
        mel_db = np.pad(mel_db, ((0, 0), (0, pad_cols)), mode="constant", constant_values=pad_val)

    return np.nan_to_num(mel_db, nan=-80.0, posinf=0.0, neginf=-80.0).astype(np.float32)


def extract_sliding_window_features(
    y: np.ndarray,
    sr: int = SAMPLE_RATE,
) -> tuple[np.ndarray, np.ndarray]:
    """Return (mfcc_batch, mel_batch) across sliding 4.0s windows (1.0s hop)."""
    windows = split_into_windows(y)
    mfcc_batch = np.stack([extract_mfcc_features(w, sr=sr) for w in windows], axis=0)
    mel_batch = np.stack([extract_mel_spectrogram(w, sr=sr) for w in windows], axis=0)
    return mfcc_batch.astype(np.float32), mel_batch.astype(np.float32)


@lru_cache(maxsize=8)
def design_a_weighting_sos(sr: int = SAMPLE_RATE) -> np.ndarray:
    """Design an IEC 61672-1 digital A-weighting IIR filter in Second-Order Sections (SOS).

    Uses analog corner frequencies f1..f4 mapped via ``scipy.signal.bilinear`` and
    converted to SOS for numerical stability, normalized to exact 0.0 dB gain at 1000 Hz.
    """
    f1 = 20.598997
    f2 = 107.65265
    f3 = 737.86223
    f4 = 12194.217
    a1000_db = 1.9997

    zeros_s = np.array([0.0, 0.0, 0.0, 0.0], dtype=np.float64)
    poles_s = np.array(
        [
            -2.0 * np.pi * f1,
            -2.0 * np.pi * f1,
            -2.0 * np.pi * f4,
            -2.0 * np.pi * f4,
            -2.0 * np.pi * f2,
            -2.0 * np.pi * f3,
        ],
        dtype=np.float64,
    )
    k_s = (10.0 ** (a1000_db / 20.0)) * ((2.0 * np.pi * f4) ** 2)

    b_s, a_s = signal.zpk2tf(zeros_s, poles_s, k_s)
    b_z, a_z = signal.bilinear(b_s, a_s, fs=sr)
    sos = signal.tf2sos(b_z, a_z)

    # Normalize digital gain at 1000 Hz to exactly 1.0 (0 dB)
    w_1k = 2.0 * np.pi * 1000.0 / float(sr)
    _, h_1k = signal.sosfreqz(sos, worN=[w_1k])
    mag_1k = float(np.abs(h_1k[0]))
    if mag_1k > 0.0:
        # Apply gain correction to the first section's feedforward coefficients
        sos = sos.copy()
        sos[0, :3] /= mag_1k

    return sos


def apply_a_weighting(y: np.ndarray, sr: int = SAMPLE_RATE) -> np.ndarray:
    """Filter waveform ``y`` using the IEC 61672-1 digital A-weighting SOS filter."""
    arr = np.asarray(y, dtype=np.float64).reshape(-1)
    if arr.size == 0:
        return np.zeros(0, dtype=np.float32)
    sos = design_a_weighting_sos(sr=sr)
    filtered = signal.sosfilt(sos, arr)
    return np.nan_to_num(filtered, nan=0.0, posinf=0.0, neginf=0.0).astype(np.float32)


def estimate_noise_level(
    y: np.ndarray,
    sr: int = SAMPLE_RATE,
    zone_type: str | None = "pasar",
) -> dict[str, float | str]:
    """Compute A-weighted equivalent continuous (Leq) and peak dB(A) SPL and KepmenLH status."""
    arr = np.asarray(y, dtype=np.float32).reshape(-1)
    if arr.shape[0] < N_FFT:
        arr = pad_or_trim_window(arr, N_FFT)

    y_a = apply_a_weighting(arr, sr=sr)
    rms_frames = librosa.feature.rms(
        y=y_a,
        frame_length=N_FFT,
        hop_length=HOP_LENGTH,
        center=True,
    )[0]

    dbfs_a = 20.0 * np.log10(rms_frames + A_WEIGHTING_RMS_EPS)
    db_spl_frame = np.clip(dbfs_a + CALIBRATION_OFFSET_DB, DB_SPL_MIN, DB_SPL_MAX)

    db_spl_avg = float(10.0 * np.log10(np.mean(10.0 ** (db_spl_frame / 10.0))))
    db_spl_peak = float(np.max(db_spl_frame))
    db_spl_p95 = float(np.percentile(db_spl_frame, 95))

    threshold = get_noise_threshold_db(zone_type)
    status = classify_noise_status(db_spl_avg, zone_type)

    return {
        "db_spl_avg": db_spl_avg,
        "db_spl_peak": db_spl_peak,
        "db_spl_p95": db_spl_p95,
        "noise_threshold_db": float(threshold),
        "status": status,
    }


def resolve_audio_path(
    rel_path: str | Path,
    base_dirs: tuple[Path, ...] = (US8K_DIR, US8K_AUDIO_DIR, FIELD_DIR, FIELD_AUDIO_DIR, ROOT_DIR),
) -> Path:
    """Resolve a metadata relative path against standard project directories."""
    candidate = Path(str(rel_path).replace("\\", "/"))
    if candidate.is_absolute() and candidate.exists():
        return candidate
    for base in base_dirs:
        full = base / candidate
        if full.exists():
            return full
    raise FileNotFoundError(f"Could not resolve audio path '{rel_path}' in {base_dirs}")


def load_us8k_metadata(metadata_path: Path = US8K_METADATA_PATH):
    """Load UrbanSound8K 6-class metadata DataFrame with validated 0..5 classID and audio_path."""
    import pandas as pd

    df = pd.read_csv(metadata_path)
    if "class" in df.columns:
        df["class"] = df["class"].astype(str).str.strip()
        df["classID"] = df["class"].map(CLASS_TO_ID)
    df["fold"] = df["fold"].astype(int)

    def _resolve_row(row) -> str:
        rel = row.get("rel_path", "")
        if rel:
            try:
                return str(resolve_audio_path(rel, (US8K_DIR, US8K_AUDIO_DIR, ROOT_DIR)))
            except FileNotFoundError:
                pass
        fname = row.get("slice_file_name", "")
        if fname:
            return str(resolve_audio_path(f"fold{int(row['fold'])}/{fname}", (US8K_AUDIO_DIR,)))
        raise FileNotFoundError(f"Cannot resolve audio path for US8K row: {dict(row)}")

    df["audio_path"] = df.apply(_resolve_row, axis=1)
    return df


def load_field_metadata(metadata_path: Path = FIELD_METADATA_PATH):
    """Load 60-clip field evaluation metadata DataFrame with validated classID and audio_path."""
    import pandas as pd

    df = pd.read_csv(metadata_path)
    if "true_class" in df.columns:
        df["true_class"] = df["true_class"].astype(str).str.strip()
        df["classID"] = df["true_class"].map(CLASS_TO_ID)
    elif "class" in df.columns:
        df["true_class"] = df["class"].astype(str).str.strip()
        df["classID"] = df["true_class"].map(CLASS_TO_ID)

    def _resolve_row(row) -> str:
        rel = row.get("rel_path", "") or row.get("filename", "") or row.get("file_name", "")
        return str(resolve_audio_path(rel, (FIELD_DIR, FIELD_AUDIO_DIR, ROOT_DIR)))

    df["audio_path"] = df.apply(_resolve_row, axis=1)
    return df
