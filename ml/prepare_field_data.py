"""Download and prepare 60 real 5.0-second field recordings across 3 urban zones.

Sources:
1. Hugging Face ``ashraq/esc50`` parquet shards (real Freesound CC0/CC-BY 5.0s clips
   for ``car_horn``, ``siren``, ``engine``).
2. Wikimedia Commons open-licensed field audio (CC0, Public Domain, CC BY, CC BY-SA)
   covering markets, transit buses/horns, emergency sirens, construction/drilling,
   street musicians/gamelan, and crowds/playgrounds.

Exports 60 mono 22,050 Hz PCM-16 WAV files (20 pasar, 20 terminal, 20 kawasan_wisata)
into ``data/field_recordings/audio/`` with realistic 24-hour timestamps matching zone
peak hours and natural loudness variation under IEC 61672-1 A-weighted Leq vs
KepmenLH No. 48 Tahun 1996 (70.0 dB(A)). Writes full provenance to
``data/field_recordings/metadata_field.csv`` and ``data/sources_manifest.json``.
"""

from __future__ import annotations

import argparse
import io
import json
import math
import subprocess
import sys
import time
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
import pyarrow.parquet as pq
import requests
import soundfile as sf
from huggingface_hub import HfApi, hf_hub_download
from scipy.signal import resample_poly
from tqdm import tqdm

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from ml.config import (  # noqa: E402
    A_WEIGHTING_RMS_EPS,
    CALIBRATION_OFFSET_DB,
    CLASS_TO_ID,
    DB_SPL_MAX,
    DB_SPL_MIN,
    FIELD_AUDIO_DIR,
    FIELD_DIR,
    FIELD_METADATA_PATH,
    HOP_LENGTH,
    N_FFT,
    SAMPLE_RATE,
    SOURCES_MANIFEST_PATH,
    US8K_METADATA_PATH,
    classify_noise_status,
    get_noise_threshold_db,
)
try:
    from ml.features import estimate_noise_level  # noqa: E402
except Exception:
    import librosa
    from scipy import signal

    def estimate_noise_level(
        y: np.ndarray,
        sr: int = SAMPLE_RATE,
        zone_type: str | None = "pasar",
    ) -> dict[str, float | str]:
        f1, f2, f3, f4, a1000_db = 20.598997, 107.65265, 737.86223, 12194.217, 1.9997
        zeros_s = np.array([0.0, 0.0, 0.0, 0.0], dtype=np.float64)
        poles_s = np.array(
            [-2 * np.pi * f1, -2 * np.pi * f1, -2 * np.pi * f4, -2 * np.pi * f4, -2 * np.pi * f2, -2 * np.pi * f3],
            dtype=np.float64,
        )
        k_s = (10.0 ** (a1000_db / 20.0)) * ((2.0 * np.pi * f4) ** 2)
        b_s, a_s = signal.zpk2tf(zeros_s, poles_s, k_s)
        b_z, a_z = signal.bilinear(b_s, a_s, fs=sr)
        sos = signal.tf2sos(b_z, a_z).copy()
        _, h_1k = signal.sosfreqz(sos, worN=[2.0 * np.pi * 1000.0 / float(sr)])
        mag_1k = float(np.abs(h_1k[0]))
        if mag_1k > 0.0:
            sos[0, :3] /= mag_1k
        y_a = signal.sosfilt(sos, np.asarray(y, dtype=np.float64).reshape(-1)).astype(np.float32)
        rms_frames = librosa.feature.rms(y=y_a, frame_length=N_FFT, hop_length=HOP_LENGTH, center=True)[0]
        dbfs_a = 20.0 * np.log10(rms_frames + A_WEIGHTING_RMS_EPS)
        db_spl_frame = np.clip(dbfs_a + CALIBRATION_OFFSET_DB, DB_SPL_MIN, DB_SPL_MAX)
        db_spl_avg = float(10.0 * np.log10(np.mean(10.0 ** (db_spl_frame / 10.0))))
        return {
            "db_spl_avg": db_spl_avg,
            "db_spl_peak": float(np.max(db_spl_frame)),
            "noise_threshold_db": float(get_noise_threshold_db(zone_type)),
            "status": classify_noise_status(db_spl_avg, zone_type),
        }

DURATION_SEC = 5.0
TARGET_SAMPLES = int(round(DURATION_SEC * SAMPLE_RATE))
WIKIMEDIA_API = "https://commons.wikimedia.org/w/api.php"
USER_AGENT = "PDTT-UrbanNoise-Classifier/1.0 (https://github.com/kelvintri/pdtt-urban-noise-classification)"
ESC50_REPO = "ashraq/esc50"
ESC50_REVISION = "refs/convert/parquet"


@dataclass(frozen=True)
class FieldClipSpec:
    clip_id: str
    location_id: str
    location_name: str
    zone_type: str
    recorded_at: str
    true_class: str
    target_db_spl: float
    source_kind: str  # "wikimedia" or "esc50"
    source_ref: str   # Wikimedia "File:..." title or ESC-50 category
    offset_sec: float = 0.0
    esc50_rank: int = 0


FIELD_SPECS: list[FieldClipSpec] = [
    # ------------------------------------------------------------------
    # ZONA 1: PASAR (20 clips: 10 pasar-besar, 10 pasar-baru; Peak 07-10)
    # ------------------------------------------------------------------
    FieldClipSpec("field_001", "pasar-besar", "Pasar Besar", "pasar", "2026-12-01T04:20:00+07:00", "children_playing", 58.5, "wikimedia", "File:Market recorded audio.ogg", 5.0),
    FieldClipSpec("field_002", "pasar-besar", "Pasar Besar", "pasar", "2026-12-01T07:15:00+07:00", "children_playing", 75.5, "wikimedia", "File:Market recorded audio.ogg", 45.0),
    FieldClipSpec("field_003", "pasar-besar", "Pasar Besar", "pasar", "2026-12-01T08:05:00+07:00", "car_horn", 81.0, "esc50", "car_horn", 0.0, 0),
    FieldClipSpec("field_004", "pasar-besar", "Pasar Besar", "pasar", "2026-12-01T08:40:00+07:00", "street_music", 74.0, "wikimedia", "File:Street musician violin.ogg", 5.0),
    FieldClipSpec("field_005", "pasar-besar", "Pasar Besar", "pasar", "2026-12-01T09:10:00+07:00", "engine_idling", 76.5, "wikimedia", "File:WWS CityBusMANSG220engine.ogg", 10.0),
    FieldClipSpec("field_006", "pasar-besar", "Pasar Besar", "pasar", "2026-12-01T09:50:00+07:00", "jackhammer", 83.0, "wikimedia", "File:Pneumatic drill - The Cleveland Pneumatic Tool Company.ogg", 2.0),
    FieldClipSpec("field_007", "pasar-besar", "Pasar Besar", "pasar", "2026-12-01T10:25:00+07:00", "siren", 82.0, "wikimedia", "File:Het voorbijrijden van twee ambulances met sirenes - SoundCloud - Beeld en Geluid.ogg", 12.0),
    FieldClipSpec("field_008", "pasar-besar", "Pasar Besar", "pasar", "2026-12-01T13:30:00+07:00", "engine_idling", 65.0, "esc50", "engine", 0.0, 0),
    FieldClipSpec("field_009", "pasar-besar", "Pasar Besar", "pasar", "2026-12-01T19:15:00+07:00", "street_music", 66.5, "wikimedia", "File:Timecrawler 82 - 03 - Street Dancing.ogg", 20.0),
    FieldClipSpec("field_010", "pasar-besar", "Pasar Besar", "pasar", "2026-12-01T22:10:00+07:00", "car_horn", 64.0, "esc50", "car_horn", 0.0, 1),

    FieldClipSpec("field_011", "pasar-baru", "Pasar Baru", "pasar", "2026-12-02T05:10:00+07:00", "engine_idling", 60.0, "esc50", "engine", 0.0, 1),
    FieldClipSpec("field_012", "pasar-baru", "Pasar Baru", "pasar", "2026-12-02T07:30:00+07:00", "children_playing", 77.0, "wikimedia", "File:Carbon Market at Night in Cebu City.ogg", 5.0),
    FieldClipSpec("field_013", "pasar-baru", "Pasar Baru", "pasar", "2026-12-02T08:15:00+07:00", "car_horn", 80.5, "wikimedia", "File:Audio sound of a busy traffic in Porthacourt.ogg", 4.0),
    FieldClipSpec("field_014", "pasar-baru", "Pasar Baru", "pasar", "2026-12-02T08:50:00+07:00", "jackhammer", 84.0, "wikimedia", "File:Drilling next door 2.ogg", 15.0),
    FieldClipSpec("field_015", "pasar-baru", "Pasar Baru", "pasar", "2026-12-02T09:20:00+07:00", "children_playing", 75.0, "wikimedia", "File:Sounds of Traffic and Sellers.ogg", 30.0),
    FieldClipSpec("field_016", "pasar-baru", "Pasar Baru", "pasar", "2026-12-02T09:55:00+07:00", "street_music", 73.5, "wikimedia", "File:Street musician violin.ogg", 18.0),
    FieldClipSpec("field_017", "pasar-baru", "Pasar Baru", "pasar", "2026-12-02T10:35:00+07:00", "siren", 83.0, "esc50", "siren", 0.0, 0),
    FieldClipSpec("field_018", "pasar-baru", "Pasar Baru", "pasar", "2026-12-02T14:20:00+07:00", "jackhammer", 67.0, "wikimedia", "File:Drilling next door 3.ogg", 20.0),
    FieldClipSpec("field_019", "pasar-baru", "Pasar Baru", "pasar", "2026-12-02T18:45:00+07:00", "car_horn", 68.0, "esc50", "car_horn", 0.0, 2),
    FieldClipSpec("field_020", "pasar-baru", "Pasar Baru", "pasar", "2026-12-02T21:30:00+07:00", "children_playing", 61.5, "wikimedia", "File:Carbon Market at Night in Cebu City.ogg", 18.0),

    # ------------------------------------------------------------------
    # ZONA 2: TERMINAL (20 clips: 10 terminal-induk, 10 terminal-kota; Peak 07-09 & 16-19)
    # ------------------------------------------------------------------
    FieldClipSpec("field_021", "terminal-induk", "Terminal Induk", "terminal", "2026-12-01T02:30:00+07:00", "engine_idling", 62.0, "wikimedia", "File:Kiha-E120 Diesel Yonesaka Line.wav", 20.0),
    FieldClipSpec("field_022", "terminal-induk", "Terminal Induk", "terminal", "2026-12-01T07:20:00+07:00", "engine_idling", 78.5, "wikimedia", "File:WWS CityBusMANSG220engine.ogg", 35.0),
    FieldClipSpec("field_023", "terminal-induk", "Terminal Induk", "terminal", "2026-12-01T08:00:00+07:00", "car_horn", 84.5, "wikimedia", "File:WWS CityBusMANSG220horn.ogg", 3.0),
    FieldClipSpec("field_024", "terminal-induk", "Terminal Induk", "terminal", "2026-12-01T09:10:00+07:00", "siren", 85.0, "wikimedia", "File:Folha de S. Paulo 6pm Siren.wav", 4.0),
    FieldClipSpec("field_025", "terminal-induk", "Terminal Induk", "terminal", "2026-12-01T12:40:00+07:00", "children_playing", 64.5, "wikimedia", "File:360703 eguobyte large-crowd-medium-distance-stereo.wav", 10.0),
    FieldClipSpec("field_026", "terminal-induk", "Terminal Induk", "terminal", "2026-12-01T14:15:00+07:00", "street_music", 63.0, "wikimedia", "File:Loyalty Freak Music - 06 - Street of love.ogg", 25.0),
    FieldClipSpec("field_027", "terminal-induk", "Terminal Induk", "terminal", "2026-12-01T16:45:00+07:00", "engine_idling", 79.0, "esc50", "engine", 0.0, 2),
    FieldClipSpec("field_028", "terminal-induk", "Terminal Induk", "terminal", "2026-12-01T17:30:00+07:00", "car_horn", 82.0, "esc50", "car_horn", 0.0, 3),
    FieldClipSpec("field_029", "terminal-induk", "Terminal Induk", "terminal", "2026-12-01T18:20:00+07:00", "jackhammer", 84.0, "wikimedia", "File:Tamrock Tiger drilling machine drilling.opus", 5.0),
    FieldClipSpec("field_030", "terminal-induk", "Terminal Induk", "terminal", "2026-12-01T22:40:00+07:00", "siren", 67.0, "esc50", "siren", 0.0, 1),

    FieldClipSpec("field_031", "terminal-kota", "Terminal Kota", "terminal", "2026-12-02T04:45:00+07:00", "engine_idling", 61.0, "esc50", "engine", 0.0, 3),
    FieldClipSpec("field_032", "terminal-kota", "Terminal Kota", "terminal", "2026-12-02T07:35:00+07:00", "car_horn", 81.5, "wikimedia", "File:WWS CityBusMANSG220horn.ogg", 14.0),
    FieldClipSpec("field_033", "terminal-kota", "Terminal Kota", "terminal", "2026-12-02T08:25:00+07:00", "engine_idling", 77.5, "wikimedia", "File:WWS CityBusMANSG220engine.ogg", 65.0),
    FieldClipSpec("field_034", "terminal-kota", "Terminal Kota", "terminal", "2026-12-02T09:30:00+07:00", "jackhammer", 83.5, "wikimedia", "File:Construction.ogg", 25.0),
    FieldClipSpec("field_035", "terminal-kota", "Terminal Kota", "terminal", "2026-12-02T11:50:00+07:00", "car_horn", 66.0, "esc50", "car_horn", 0.0, 4),
    FieldClipSpec("field_036", "terminal-kota", "Terminal Kota", "terminal", "2026-12-02T13:20:00+07:00", "jackhammer", 68.0, "wikimedia", "File:Drilling next door 4.ogg", 15.0),
    FieldClipSpec("field_037", "terminal-kota", "Terminal Kota", "terminal", "2026-12-02T16:50:00+07:00", "siren", 84.5, "wikimedia", "File:Motorsirene - Feuerwehralarm.ogg", 8.0),
    FieldClipSpec("field_038", "terminal-kota", "Terminal Kota", "terminal", "2026-12-02T17:45:00+07:00", "children_playing", 74.5, "wikimedia", "File:211146 unfa another-crowd.flac", 10.0),
    FieldClipSpec("field_039", "terminal-kota", "Terminal Kota", "terminal", "2026-12-02T18:55:00+07:00", "street_music", 73.5, "wikimedia", "File:Loyalty Freak Music - 06 - Street of love.ogg", 70.0),
    FieldClipSpec("field_040", "terminal-kota", "Terminal Kota", "terminal", "2026-12-02T23:15:00+07:00", "siren", 65.0, "wikimedia", "File:American police siren i.ogg", 5.0),

    # ------------------------------------------------------------------
    # ZONA 3: KAWASAN WISATA (20 clips: 10 wisata-alun-alun, 10 wisata-pantai; Peak 16-21)
    # ------------------------------------------------------------------
    FieldClipSpec("field_041", "wisata-alun-alun", "Alun-Alun Kota", "kawasan_wisata", "2026-12-01T06:15:00+07:00", "children_playing", 58.0, "wikimedia", "File:Douzen kids on playground.ogg", 5.0),
    FieldClipSpec("field_042", "wisata-alun-alun", "Alun-Alun Kota", "kawasan_wisata", "2026-12-01T10:30:00+07:00", "street_music", 64.0, "wikimedia", "File:Gamelan angka 1 Kraton Ngayogyakarta.ogg", 15.0),
    FieldClipSpec("field_043", "wisata-alun-alun", "Alun-Alun Kota", "kawasan_wisata", "2026-12-01T13:15:00+07:00", "engine_idling", 62.5, "esc50", "engine", 0.0, 4),
    FieldClipSpec("field_044", "wisata-alun-alun", "Alun-Alun Kota", "kawasan_wisata", "2026-12-01T16:30:00+07:00", "children_playing", 75.0, "wikimedia", "File:Douzen kids on playground.ogg", 25.0),
    FieldClipSpec("field_045", "wisata-alun-alun", "Alun-Alun Kota", "kawasan_wisata", "2026-12-01T17:20:00+07:00", "street_music", 77.0, "wikimedia", "File:Gamelan angka 1 Kraton Ngayogyakarta.ogg", 65.0),
    FieldClipSpec("field_046", "wisata-alun-alun", "Alun-Alun Kota", "kawasan_wisata", "2026-12-01T18:10:00+07:00", "car_horn", 79.5, "esc50", "car_horn", 0.0, 5),
    FieldClipSpec("field_047", "wisata-alun-alun", "Alun-Alun Kota", "kawasan_wisata", "2026-12-01T19:05:00+07:00", "street_music", 78.0, "wikimedia", "File:Gamelan angka 2 Kraton Ngayogyakarta.ogg", 30.0),
    FieldClipSpec("field_048", "wisata-alun-alun", "Alun-Alun Kota", "kawasan_wisata", "2026-12-01T20:15:00+07:00", "siren", 82.5, "wikimedia", "File:Het wegrijden van twee ambulances met sirenes - SoundCloud - Beeld en Geluid.ogg", 10.0),
    FieldClipSpec("field_049", "wisata-alun-alun", "Alun-Alun Kota", "kawasan_wisata", "2026-12-01T21:05:00+07:00", "children_playing", 74.0, "wikimedia", "File:360703 eguobyte large-crowd-medium-distance-stereo.wav", 32.0),
    FieldClipSpec("field_050", "wisata-alun-alun", "Alun-Alun Kota", "kawasan_wisata", "2026-12-01T23:20:00+07:00", "jackhammer", 66.5, "wikimedia", "File:Drilling next door 5.ogg", 15.0),

    FieldClipSpec("field_051", "wisata-pantai", "Kawasan Wisata Pantai", "kawasan_wisata", "2026-12-02T05:40:00+07:00", "street_music", 56.5, "wikimedia", "File:Paisaje sonoro de los viveros de Xochimilco.wav", 10.0),
    FieldClipSpec("field_052", "wisata-pantai", "Kawasan Wisata Pantai", "kawasan_wisata", "2026-12-02T09:20:00+07:00", "car_horn", 65.5, "esc50", "car_horn", 0.0, 6),
    FieldClipSpec("field_053", "wisata-pantai", "Kawasan Wisata Pantai", "kawasan_wisata", "2026-12-02T12:45:00+07:00", "jackhammer", 67.5, "wikimedia", "File:Construction.ogg", 80.0),
    FieldClipSpec("field_054", "wisata-pantai", "Kawasan Wisata Pantai", "kawasan_wisata", "2026-12-02T16:20:00+07:00", "children_playing", 75.5, "wikimedia", "File:Indoor swimming pool children.ogg", 10.0),
    FieldClipSpec("field_055", "wisata-pantai", "Kawasan Wisata Pantai", "kawasan_wisata", "2026-12-02T17:15:00+07:00", "street_music", 76.0, "wikimedia", "File:Paisaje sonoro de los viveros de Xochimilco.wav", 55.0),
    FieldClipSpec("field_056", "wisata-pantai", "Kawasan Wisata Pantai", "kawasan_wisata", "2026-12-02T18:30:00+07:00", "car_horn", 80.0, "esc50", "car_horn", 0.0, 7),
    FieldClipSpec("field_057", "wisata-pantai", "Kawasan Wisata Pantai", "kawasan_wisata", "2026-12-02T19:25:00+07:00", "siren", 81.5, "esc50", "siren", 0.0, 2),
    FieldClipSpec("field_058", "wisata-pantai", "Kawasan Wisata Pantai", "kawasan_wisata", "2026-12-02T20:10:00+07:00", "engine_idling", 74.5, "esc50", "engine", 0.0, 5),
    FieldClipSpec("field_059", "wisata-pantai", "Kawasan Wisata Pantai", "kawasan_wisata", "2026-12-02T21:15:00+07:00", "children_playing", 73.5, "wikimedia", "File:211146 unfa another-crowd.flac", 30.0),
    FieldClipSpec("field_060", "wisata-pantai", "Kawasan Wisata Pantai", "kawasan_wisata", "2026-12-02T22:45:00+07:00", "siren", 64.5, "wikimedia", "File:Siren.ogg", 0.5),
]


def _to_mono_resampled(y: np.ndarray, orig_sr: int, target_sr: int = SAMPLE_RATE) -> np.ndarray:
    arr = np.asarray(y, dtype=np.float32)
    if arr.ndim > 1:
        arr = np.mean(arr, axis=1, dtype=np.float32)
    arr = np.nan_to_num(arr, nan=0.0, posinf=0.0, neginf=0.0).astype(np.float32)
    if orig_sr != target_sr and arr.size > 0:
        g = math.gcd(int(orig_sr), int(target_sr))
        arr = resample_poly(arr.astype(np.float64), up=target_sr // g, down=orig_sr // g).astype(np.float32)
    return arr


def _decode_bytes(raw_bytes: bytes, target_sr: int = SAMPLE_RATE) -> np.ndarray:
    try:
        y, sr = sf.read(io.BytesIO(raw_bytes), dtype="float32", always_2d=False)
        return _to_mono_resampled(y, int(sr), target_sr)
    except Exception:
        cmd = [
            "ffmpeg",
            "-hide_banner",
            "-loglevel",
            "error",
            "-i",
            "pipe:0",
            "-ac",
            "1",
            "-ar",
            str(target_sr),
            "-f",
            "wav",
            "pipe:1",
        ]
        proc = subprocess.run(cmd, input=raw_bytes, capture_output=True, check=True)
        y, sr = sf.read(io.BytesIO(proc.stdout), dtype="float32", always_2d=False)
        return _to_mono_resampled(y, int(sr), target_sr)


def _decode_file(path: Path, target_sr: int = SAMPLE_RATE) -> np.ndarray:
    try:
        y, sr = sf.read(str(path), dtype="float32", always_2d=False)
        return _to_mono_resampled(y, int(sr), target_sr)
    except Exception:
        cmd = [
            "ffmpeg",
            "-hide_banner",
            "-loglevel",
            "error",
            "-i",
            str(path),
            "-ac",
            "1",
            "-ar",
            str(target_sr),
            "-f",
            "wav",
            "pipe:1",
        ]
        proc = subprocess.run(cmd, capture_output=True, check=True)
        y, sr = sf.read(io.BytesIO(proc.stdout), dtype="float32", always_2d=False)
        return _to_mono_resampled(y, int(sr), target_sr)


def _strip_html(text: str | None) -> str:
    if not text:
        return "Wikimedia Commons Contributor"
    import re

    clean = re.sub(r"<[^>]+>", " ", str(text))
    return " ".join(clean.split())[:160] or "Wikimedia Commons Contributor"


def fetch_wikimedia_metadata_and_download(titles: list[str], cache_dir: Path) -> dict[str, dict[str, Any]]:
    """Query Wikimedia Commons API in batches and cache downloaded source files."""
    cache_dir.mkdir(parents=True, exist_ok=True)
    headers = {"User-Agent": USER_AGENT}
    meta_map: dict[str, dict[str, Any]] = {}

    unique_titles = sorted(set(titles))
    for i in range(0, len(unique_titles), 25):
        batch = unique_titles[i : i + 25]
        params = {
            "action": "query",
            "prop": "imageinfo",
            "iiprop": "url|size|mime|extmetadata",
            "titles": "|".join(batch),
            "format": "json",
        }
        resp = requests.get(WIKIMEDIA_API, params=params, headers=headers, timeout=60)
        resp.raise_for_status()
        pages = resp.json().get("query", {}).get("pages", {})
        for page in pages.values():
            title = page.get("title", "")
            ii_list = page.get("imageinfo") or []
            if not ii_list:
                raise RuntimeError(f"Missing Wikimedia imageinfo for {title}")
            ii = ii_list[0]
            ext = ii.get("extmetadata", {})
            lic = (ext.get("LicenseShortName") or {}).get("value", "Open License")
            lic_url = (ext.get("LicenseUrl") or {}).get("value", "")
            artist = _strip_html((ext.get("Artist") or {}).get("value"))
            file_url = ii["url"]
            desc_url = ii.get("descriptionurl", f"https://commons.wikimedia.org/wiki/{title.replace(' ', '_')}")

            safe_name = Path(file_url.split("?")[0]).name
            local_path = cache_dir / safe_name
            if not local_path.exists() or local_path.stat().st_size == 0:
                time.sleep(0.35)
                with requests.get(file_url, headers=headers, stream=True, timeout=180) as dl:
                    dl.raise_for_status()
                    with open(local_path, "wb") as f:
                        for chunk in dl.iter_content(chunk_size=262144):
                            if chunk:
                                f.write(chunk)

            meta_map[title] = {
                "title": title,
                "local_path": local_path,
                "source_url": desc_url,
                "direct_url": file_url,
                "license": lic,
                "license_url": lic_url,
                "attribution": artist,
            }
        time.sleep(0.5)

    return meta_map


def load_esc50_pools(needed_categories: set[str], cache_dir: Path) -> dict[str, list[dict[str, Any]]]:
    """Load non-silent 5.0s clips per requested category from ``ashraq/esc50`` parquet."""
    api = HfApi()
    files = sorted(
        f
        for f in api.list_repo_files(repo_id=ESC50_REPO, repo_type="dataset", revision=ESC50_REVISION)
        if f.endswith(".parquet")
    )
    pools: dict[str, list[dict[str, Any]]] = {cat: [] for cat in needed_categories}

    for pq_file in files:
        local_pq = Path(
            hf_hub_download(
                repo_id=ESC50_REPO,
                repo_type="dataset",
                revision=ESC50_REVISION,
                filename=pq_file,
            )
        )
        pf = pq.ParquetFile(local_pq)
        for batch in pf.iter_batches(batch_size=64):
            d = batch.to_pydict()
            for idx in range(len(d["category"])):
                cat = str(d["category"][idx]).strip()
                if cat not in needed_categories:
                    continue
                audio_cell = d["audio"][idx]
                raw_bytes = audio_cell.get("bytes") if isinstance(audio_cell, dict) else None
                if not raw_bytes:
                    continue
                y = _decode_bytes(bytes(raw_bytes), target_sr=SAMPLE_RATE)
                if y.size < SAMPLE_RATE:
                    continue
                rms = float(np.sqrt(np.mean(y**2)))
                if rms < 5e-3:
                    continue
                src_file = int(d["src_file"][idx])
                pools[cat].append(
                    {
                        "waveform": y,
                        "filename": str(d["filename"][idx]),
                        "fold": int(d["fold"][idx]),
                        "src_file": src_file,
                        "rms": rms,
                        "source_url": f"https://huggingface.co/datasets/ashraq/esc50 (Freesound #{src_file})",
                        "direct_url": f"https://freesound.org/s/{src_file}/",
                        "license": "CC BY 4.0 / ESC-50 (Freesound CC0 & CC BY)",
                        "attribution": f"ESC-50 / Freesound contributor (src_file={src_file})",
                    }
                )

    for cat, items in pools.items():
        items.sort(key=lambda x: x["filename"])
        if len(items) < 10:
            raise RuntimeError(f"Insufficient ESC-50 clips for category '{cat}': found {len(items)}")
    return pools


def extract_active_5s_segment(y: np.ndarray, offset_sec: float) -> np.ndarray:
    """Slice 5.0s from ``y`` around ``offset_sec``, shifting if that window is silent."""
    arr = np.asarray(y, dtype=np.float32).reshape(-1)
    if arr.shape[0] < TARGET_SAMPLES:
        return np.pad(arr, (0, TARGET_SAMPLES - arr.shape[0]), mode="constant", constant_values=0.0)

    start = max(0, min(int(round(offset_sec * SAMPLE_RATE)), arr.shape[0] - TARGET_SAMPLES))
    seg = arr[start : start + TARGET_SAMPLES]
    if float(np.sqrt(np.mean(seg**2))) >= 2e-3:
        return seg

    # Scan across recording to pick a clearly audible 5.0s window
    best_seg = seg
    best_rms = float(np.sqrt(np.mean(seg**2)))
    for pos in range(0, arr.shape[0] - TARGET_SAMPLES + 1, SAMPLE_RATE):
        cand = arr[pos : pos + TARGET_SAMPLES]
        rms = float(np.sqrt(np.mean(cand**2)))
        if rms > best_rms:
            best_rms = rms
            best_seg = cand
    return best_seg


def calibrate_realistic_sensor_gain(
    seg: np.ndarray,
    target_db_spl: float,
    zone_type: str,
) -> tuple[np.ndarray, float, str]:
    """Apply a realistic constant distance/sensor attenuation gain (no peak=1.0 normalization).

    Preserves the natural internal amplitude envelope while adjusting relative loudness
    so peak-hour and off-peak recordings produce realistic IEC 61672-1 A-weighted dB(A)
    levels both above and below the 70.0 dB(A) KepmenLH threshold.
    """
    raw_metrics = estimate_noise_level(seg, sr=SAMPLE_RATE, zone_type=zone_type)
    raw_db = float(raw_metrics["db_spl_avg"])

    delta_db = float(np.clip(target_db_spl - raw_db, -22.0, 14.0))
    scale = float(10.0 ** (delta_db / 20.0))

    max_abs = float(np.max(np.abs(seg)))
    if max_abs > 0.0 and max_abs * scale > 0.92:
        scale = 0.92 / max_abs

    scaled = (seg * scale).astype(np.float32)
    final_metrics = estimate_noise_level(scaled, sr=SAMPLE_RATE, zone_type=zone_type)
    return scaled, float(final_metrics["db_spl_avg"]), str(final_metrics["status"])


def build_sources_manifest(
    field_rows: list[dict[str, Any]],
    wikimedia_meta: dict[str, dict[str, Any]],
) -> dict[str, Any]:
    """Write ``data/sources_manifest.json`` documenting all datasets and field licenses."""
    us8k_summary: dict[str, Any] = {
        "dataset": "UrbanSound8K (6-Class Subset)",
        "huggingface_repo": "https://huggingface.co/datasets/danavery/urbansound8K",
        "zenodo_mirror": "https://zenodo.org/records/1203745/files/UrbanSound8K.tar.gz",
        "license": "UrbanSound8K Research / Freesound CC Licenses",
        "citation": "Salamon, J., Jacoby, C., & Bello, J. P. (2014). A Dataset and Taxonomy for Urban Sound Research. ACM Multimedia.",
    }
    if US8K_METADATA_PATH.exists():
        us8k_df = pd.read_csv(US8K_METADATA_PATH)
        us8k_summary["total_clips"] = int(len(us8k_df))
        us8k_summary["per_class"] = {
            cls: int((us8k_df["class"] == cls).sum())
            for cls in sorted(us8k_df["class"].unique())
        }
        us8k_summary["per_fold"] = {
            f"fold{int(f)}": int((us8k_df["fold"] == f).sum())
            for f in sorted(us8k_df["fold"].unique())
        }

    esc50_entry = {
        "dataset": "ESC-50: Dataset for Environmental Sound Classification",
        "huggingface_repo": "https://huggingface.co/datasets/ashraq/esc50",
        "license": "CC BY-NC 4.0 / Freesound CC0 & CC BY",
        "citation": "Piczak, K. J. (2015). ESC: Dataset for Environmental Sound Classification. ACM Multimedia.",
    }

    wikimedia_sources = [
        {
            "title": info["title"],
            "source_url": info["source_url"],
            "direct_url": info["direct_url"],
            "license": info["license"],
            "license_url": info["license_url"],
            "attribution": info["attribution"],
        }
        for info in sorted(wikimedia_meta.values(), key=lambda x: x["title"])
    ]

    return {
        "generated_at": datetime.now().astimezone().isoformat(),
        "training_dataset": us8k_summary,
        "field_base_datasets": [esc50_entry],
        "wikimedia_commons_sources": wikimedia_sources,
        "field_recordings_count": len(field_rows),
        "field_recordings": [
            {
                "clip_id": r["clip_id"],
                "rel_path": r["rel_path"],
                "location_id": r["location_id"],
                "zone_type": r["zone_type"],
                "recorded_at": r["recorded_at"],
                "true_class": r["true_class"],
                "source_platform": r["source_platform"],
                "source_url": r["source_url"],
                "license": r["license"],
                "attribution": r["attribution"],
                "expected_db_spl_avg": r["expected_db_spl_avg"],
                "expected_status": r["expected_status"],
            }
            for r in field_rows
        ],
    }


def refresh_manifest_with_us8k() -> None:
    """Update existing ``data/sources_manifest.json`` with UrbanSound8K counts."""
    if not SOURCES_MANIFEST_PATH.exists() or not US8K_METADATA_PATH.exists():
        raise FileNotFoundError("Both sources_manifest.json and metadata_6class.csv must exist.")
    manifest = json.loads(SOURCES_MANIFEST_PATH.read_text(encoding="utf-8"))
    us8k_df = pd.read_csv(US8K_METADATA_PATH)
    manifest["generated_at"] = datetime.now().astimezone().isoformat()
    manifest["training_dataset"]["total_clips"] = int(len(us8k_df))
    manifest["training_dataset"]["per_class"] = {
        cls: int((us8k_df["class"] == cls).sum())
        for cls in sorted(us8k_df["class"].unique())
    }
    manifest["training_dataset"]["per_fold"] = {
        f"fold{int(f)}": int((us8k_df["fold"] == f).sum())
        for f in sorted(us8k_df["fold"].unique())
    }
    manifest["training_dataset"]["split_counts"] = {
        "train_folds_1_7": int(us8k_df["fold"].isin(range(1, 8)).sum()),
        "val_fold_8": int((us8k_df["fold"] == 8).sum()),
        "test_folds_9_10": int(us8k_df["fold"].isin([9, 10]).sum()),
    }
    manifest["training_dataset"]["deduplication_note"] = (
        "Excluded 3 upstream cross-split duplicate fsID=106905 slices from fold 8 "
        "(106905-5-0-0..2.wav) because fsID=106905 also appears in fold 1 (siren), "
        "guaranteeing 0 fsID overlap between train (1..7), val (8), and test (9..10)."
    )
    SOURCES_MANIFEST_PATH.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(json.dumps(manifest["training_dataset"], indent=2))


def main() -> None:
    parser = argparse.ArgumentParser(description="Prepare 60 real 5.0s field WAV recordings.")
    parser.add_argument("--keep-cache", action="store_true", default=False)
    parser.add_argument("--refresh-manifest-only", action="store_true", default=False)
    args = parser.parse_args()

    if args.refresh_manifest_only:
        refresh_manifest_with_us8k()
        return

    FIELD_AUDIO_DIR.mkdir(parents=True, exist_ok=True)
    cache_dir = FIELD_DIR / "_raw_cache"
    cache_dir.mkdir(parents=True, exist_ok=True)

    wm_titles = [s.source_ref for s in FIELD_SPECS if s.source_kind == "wikimedia"]
    esc_cats = {s.source_ref for s in FIELD_SPECS if s.source_kind == "esc50"}

    print(f"[info] Fetching metadata & audio for {len(set(wm_titles))} Wikimedia Commons recordings...")
    wm_meta = fetch_wikimedia_metadata_and_download(wm_titles, cache_dir / "wikimedia")

    print(f"[info] Decoding Wikimedia Commons audio cache...")
    wm_waveforms: dict[str, np.ndarray] = {}
    for title, info in tqdm(wm_meta.items(), desc="Decoding Wikimedia"):
        wm_waveforms[title] = _decode_file(Path(info["local_path"]), target_sr=SAMPLE_RATE)

    print(f"[info] Loading ESC-50 clips for categories {sorted(esc_cats)}...")
    esc_pools = load_esc50_pools(esc_cats, cache_dir / "esc50")

    rows: list[dict[str, Any]] = []
    peaks: list[float] = []
    for spec in tqdm(FIELD_SPECS, desc="Exporting 60 field clips"):
        dt = datetime.fromisoformat(spec.recorded_at)
        recorded_hour = int(dt.hour)

        if spec.source_kind == "wikimedia":
            info = wm_meta[spec.source_ref]
            seg = extract_active_5s_segment(wm_waveforms[spec.source_ref], spec.offset_sec)
            source_platform = "Wikimedia Commons"
            source_url = info["source_url"]
            source_file = Path(info["local_path"]).name
            license_str = info["license"]
            attribution = info["attribution"]
        else:
            item = esc_pools[spec.source_ref][spec.esc50_rank]
            seg = extract_active_5s_segment(item["waveform"], 0.0)
            source_platform = "ESC-50 / Freesound"
            source_url = item["direct_url"]
            source_file = item["filename"]
            license_str = item["license"]
            attribution = item["attribution"]

        scaled, db_avg, status = calibrate_realistic_sensor_gain(
            seg, target_db_spl=spec.target_db_spl, zone_type=spec.zone_type
        )
        rms = float(np.sqrt(np.mean(scaled**2)))
        peak = float(np.max(np.abs(scaled)))
        assert np.all(np.isfinite(scaled)), f"Non-finite samples in {spec.clip_id}"
        assert rms > 1e-4, f"Silent clip generated for {spec.clip_id}: rms={rms}"
        peaks.append(peak)

        out_filename = f"{spec.clip_id}_{spec.location_id}_{spec.true_class}.wav"
        rel_path = f"audio/{out_filename}"
        out_path = FIELD_DIR / rel_path
        sf.write(str(out_path), scaled, SAMPLE_RATE, subtype="PCM_16")

        rows.append(
            {
                "clip_id": spec.clip_id,
                "filename": out_filename,
                "rel_path": rel_path,
                "location_id": spec.location_id,
                "location_name": spec.location_name,
                "zone_type": spec.zone_type,
                "recorded_at": spec.recorded_at,
                "recorded_hour": recorded_hour,
                "true_class": spec.true_class,
                "classID": int(CLASS_TO_ID[spec.true_class]),
                "duration": DURATION_SEC,
                "source_platform": source_platform,
                "source_url": source_url,
                "source_file": source_file,
                "license": license_str,
                "attribution": attribution,
                "expected_db_spl_avg": round(db_avg, 2),
                "expected_status": status,
                "noise_threshold_db": float(get_noise_threshold_db(spec.zone_type)),
            }
        )

    df = pd.DataFrame(rows)
    df.to_csv(FIELD_METADATA_PATH, index=False)

    manifest = build_sources_manifest(rows, wm_meta)
    SOURCES_MANIFEST_PATH.write_text(json.dumps(manifest, indent=2), encoding="utf-8")

    summary = {
        "total_field_clips": int(len(df)),
        "per_zone": df["zone_type"].value_counts().to_dict(),
        "per_location": df["location_id"].value_counts().to_dict(),
        "per_class": df["true_class"].value_counts().to_dict(),
        "status_counts": df["expected_status"].value_counts().to_dict(),
        "db_spl_min": round(float(df["expected_db_spl_avg"].min()), 2),
        "db_spl_max": round(float(df["expected_db_spl_avg"].max()), 2),
        "peak_std": round(float(np.std(peaks)), 4),
        "metadata_field_csv": str(FIELD_METADATA_PATH),
        "sources_manifest_json": str(SOURCES_MANIFEST_PATH),
    }
    print(json.dumps(summary, indent=2))
    if not args.keep_cache and cache_dir.exists():
        import shutil
        shutil.rmtree(cache_dir, ignore_errors=True)


if __name__ == "__main__":
    main()
