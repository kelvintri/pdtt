"""Audio upload validation, decoding via ml.features, timestamp parsing, and spectrogram rendering."""

from __future__ import annotations

import os
import re
import subprocess
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

import librosa
import librosa.display
import matplotlib
import numpy as np
import soundfile as sf
from matplotlib.backends.backend_agg import FigureCanvasAgg
from matplotlib.figure import Figure

matplotlib.use("Agg")

from ml.config import (
    HOP_LENGTH,
    MEL_FMAX,
    MEL_FMIN,
    N_FFT,
    N_MELS,
    SAMPLE_RATE,
)
from ml.features import load_audio

ROOT_DIR = Path(__file__).resolve().parent.parent.parent
UPLOADS_DIR = Path(os.getenv("PDTT_UPLOADS_DIR", str(ROOT_DIR / "backend" / "uploads")))
AUDIO_UPLOADS_DIR = UPLOADS_DIR / "audio"
SPECTROGRAM_UPLOADS_DIR = UPLOADS_DIR / "spectrograms"
TMP_UPLOADS_DIR = UPLOADS_DIR / "tmp"

ALLOWED_AUDIO_EXTENSIONS: set[str] = {".wav", ".mp3", ".ogg", ".m4a", ".webm"}
MAX_UPLOAD_BYTES: int = 50 * 1024 * 1024  # 50 MB safety cap

_PLOT_LOCK = threading.Lock()


class AudioValidationError(ValueError):
    """Raised when an uploaded audio file fails format, size, or decoding checks."""


def ensure_upload_dirs() -> None:
    """Create backend upload subdirectories if they do not exist."""
    for folder in (AUDIO_UPLOADS_DIR, SPECTROGRAM_UPLOADS_DIR, TMP_UPLOADS_DIR):
        folder.mkdir(parents=True, exist_ok=True)


def generate_recording_id(prefix: str = "rec") -> str:
    """Generate a URL-safe unique recording identifier."""
    stamp = datetime.now(timezone.utc).strftime("%Y%m%d%H%M%S")
    short_uid = uuid.uuid4().hex[:8]
    return f"{prefix}_{stamp}_{short_uid}"


def slugify_location_id(name: str) -> str:
    """Create a clean lowercase slug identifier from a location name."""
    cleaned = re.sub(r"[^a-zA-Z0-9]+", "-", name.strip().lower()).strip("-")
    return cleaned or f"lokasi-{uuid.uuid4().hex[:6]}"


def parse_recorded_at(recorded_at: Optional[str]) -> tuple[str, int]:
    """Parse ISO-8601 timestamp string and preserve its wall-clock hour (0..23)."""
    if not recorded_at or not recorded_at.strip():
        dt = datetime.now(timezone.utc).replace(microsecond=0)
        return dt.isoformat(), int(dt.hour)

    raw = recorded_at.strip()
    normalized = raw[:-1] + "+00:00" if raw.endswith("Z") else raw
    try:
        dt = datetime.fromisoformat(normalized)
    except ValueError as exc:
        raise AudioValidationError(
            f"Format waktu 'recorded_at' tidak valid ({raw}). Gunakan format ISO-8601, mis. 2026-12-07T08:30:00+07:00."
        ) from exc

    return dt.replace(microsecond=0).isoformat(), int(dt.hour)


def validate_audio_filename(filename: Optional[str]) -> str:
    """Validate audio filename extension and return lowercase suffix."""
    if not filename:
        raise AudioValidationError("Nama file audio wajib disertakan.")
    ext = Path(filename).suffix.lower()
    if ext not in ALLOWED_AUDIO_EXTENSIONS:
        allowed = ", ".join(sorted(ALLOWED_AUDIO_EXTENSIONS))
        raise AudioValidationError(
            f"Format audio '{ext or '(tanpa ekstensi)'}' tidak didukung. Gunakan: {allowed}."
        )
    return ext


def _write_canonical_wav(y: np.ndarray, target_wav_path: Path, sr: int = SAMPLE_RATE) -> None:
    target_wav_path.parent.mkdir(parents=True, exist_ok=True)
    clipped = np.clip(np.asarray(y, dtype=np.float32), -1.0, 1.0)
    sf.write(str(target_wav_path), clipped, sr, subtype="PCM_16")


def save_uploaded_audio(
    file_bytes: bytes,
    original_filename: str,
    recording_id: str,
) -> tuple[np.ndarray, int, float, Path]:
    """Validate, decode, and normalize an uploaded audio file into canonical 22050Hz mono WAV."""
    ensure_upload_dirs()
    ext = validate_audio_filename(original_filename)

    if not file_bytes:
        raise AudioValidationError("File audio kosong (0 byte).")
    if len(file_bytes) > MAX_UPLOAD_BYTES:
        raise AudioValidationError("Ukuran file audio melebihi batas maksimum 50 MB.")

    tmp_path = TMP_UPLOADS_DIR / f"{recording_id}{ext}"
    canonical_wav_path = AUDIO_UPLOADS_DIR / f"{recording_id}.wav"

    try:
        tmp_path.write_bytes(file_bytes)
        try:
            y, sr = load_audio(tmp_path, sr=SAMPLE_RATE, mono=True)
        except Exception:
            # Direct FFmpeg 9.1 transcode fallback for mp3/ogg/m4a/webm when pydub lacks audioop
            proc = subprocess.run(
                [
                    "ffmpeg",
                    "-y",
                    "-v",
                    "error",
                    "-i",
                    str(tmp_path),
                    "-ac",
                    "1",
                    "-ar",
                    str(SAMPLE_RATE),
                    "-acodec",
                    "pcm_s16le",
                    str(canonical_wav_path),
                ],
                capture_output=True,
                text=True,
                timeout=30,
            )
            if proc.returncode != 0 or not canonical_wav_path.exists():
                raise AudioValidationError(
                    f"Gagal mendekode file audio '{original_filename}': {proc.stderr.strip() or 'format tidak valid'}"
                )
            y, sr = load_audio(canonical_wav_path, sr=SAMPLE_RATE, mono=True)
    except AudioValidationError:
        raise
    except Exception as exc:
        raise AudioValidationError(
            f"Gagal membaca atau mendekode file audio '{original_filename}': {exc}"
        ) from exc
    finally:
        if tmp_path.exists():
            try:
                tmp_path.unlink()
            except OSError:
                pass

    duration_sec = float(len(y) / sr)
    if duration_sec < 0.05:
        raise AudioValidationError("Durasi audio terlalu pendek (< 0.05 detik).")

    _write_canonical_wav(y, canonical_wav_path, sr=sr)
    return y, sr, round(duration_sec, 3), canonical_wav_path


def ingest_local_audio(
    source_path: Path,
    recording_id: str,
) -> tuple[np.ndarray, int, float, Path]:
    """Decode an existing local audio file and copy canonical WAV into backend uploads."""
    ensure_upload_dirs()
    y, sr = load_audio(source_path, sr=SAMPLE_RATE, mono=True)
    duration_sec = float(len(y) / sr)
    canonical_wav_path = AUDIO_UPLOADS_DIR / f"{recording_id}.wav"
    _write_canonical_wav(y, canonical_wav_path, sr=sr)
    return y, sr, round(duration_sec, 3), canonical_wav_path


def render_spectrogram_png(
    y: np.ndarray,
    recording_id: str,
    sr: int = SAMPLE_RATE,
    title: Optional[str] = None,
) -> Path:
    """Render a Mel-Spectrogram PNG using matplotlib's thread-safe OO Agg canvas."""
    ensure_upload_dirs()
    out_path = SPECTROGRAM_UPLOADS_DIR / f"{recording_id}.png"

    arr = np.asarray(y, dtype=np.float32).reshape(-1)
    if arr.shape[0] < N_FFT:
        arr = np.pad(arr, (0, N_FFT - arr.shape[0]), mode="constant")

    mel_power = librosa.feature.melspectrogram(
        y=arr,
        sr=sr,
        n_fft=N_FFT,
        hop_length=HOP_LENGTH,
        n_mels=N_MELS,
        fmin=MEL_FMIN,
        fmax=MEL_FMAX,
        power=2.0,
    )
    mel_db = librosa.power_to_db(mel_power, ref=np.max)

    with _PLOT_LOCK:
        fig = Figure(figsize=(8.0, 3.4), dpi=130)
        canvas = FigureCanvasAgg(fig)
        ax = fig.add_subplot(1, 1, 1)
        img = librosa.display.specshow(
            mel_db,
            x_axis="time",
            y_axis="mel",
            sr=sr,
            hop_length=HOP_LENGTH,
            fmin=MEL_FMIN,
            fmax=MEL_FMAX,
            cmap="magma",
            ax=ax,
        )
        cbar = fig.colorbar(img, ax=ax, format="%+2.0f dB")
        cbar.ax.tick_params(labelsize=8)
        ax.set_xlabel("Waktu (detik)", fontsize=9)
        ax.set_ylabel("Frekuensi Mel (Hz)", fontsize=9)
        ax.set_title(title or "Mel-Spektrogram Sinyal Audio", fontsize=10, fontweight="bold")
        ax.tick_params(labelsize=8)
        fig.tight_layout()
        canvas.draw()
        fig.savefig(str(out_path), format="png", dpi=130)
        fig.clear()

    return out_path


def safe_delete_upload_file(file_path: Optional[str | Path]) -> None:
    """Delete a generated artifact only if it lives inside UPLOADS_DIR."""
    if not file_path:
        return
    try:
        target = Path(file_path).resolve()
        uploads_root = UPLOADS_DIR.resolve()
        if uploads_root in target.parents and target.exists() and target.is_file():
            target.unlink()
    except OSError:
        pass
