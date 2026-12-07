"""Ingest or replace smartphone field recordings into the 5.0s 22050 Hz mono dataset.

Supports WAV, MP3, M4A, OGG, WEBM, AAC, FLAC, and 3GP recordings from mobile phones.
Preserves natural loudness dynamics (no naive 0 dBFS peak normalization), extracts
a clean 5.0-second 22050 Hz mono PCM-16 WAV clip, validates against NaN/silence,
computes IEC 61672-1 A-weighted dB(A) SPL preview, and updates both
``data/field_recordings/metadata_field.csv`` and ``data/sources_manifest.json``.
"""

from __future__ import annotations

import argparse
import csv
import io
import json
import subprocess
import sys
from datetime import datetime
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
import soundfile as sf

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from ml.config import (  # noqa: E402
    CLASS_NAMES,
    CLASS_TO_ID,
    FIELD_AUDIO_DIR,
    FIELD_DIR,
    FIELD_METADATA_PATH,
    SAMPLE_RATE,
    SOURCES_MANIFEST_PATH,
    ZONE_LABELS_ID,
    classify_noise_status,
    get_noise_threshold_db,
)
from ml.features import estimate_noise_level  # noqa: E402

TARGET_DURATION_SEC = 5.0
TARGET_SAMPLES = int(round(TARGET_DURATION_SEC * SAMPLE_RATE))

DEFAULT_LOCATION_NAMES: dict[str, str] = {
    "pasar-besar": "Pasar Besar",
    "pasar-baru": "Pasar Baru",
    "terminal-induk": "Terminal Induk",
    "terminal-kota": "Terminal Kota",
    "wisata-alun-alun": "Alun-Alun Kota",
    "wisata-pantai": "Kawasan Wisata Pantai",
}

LOCATION_TO_ZONE: dict[str, str] = {
    "pasar-besar": "pasar",
    "pasar-baru": "pasar",
    "terminal-induk": "terminal",
    "terminal-kota": "terminal",
    "wisata-alun-alun": "kawasan_wisata",
    "wisata-pantai": "kawasan_wisata",
}


def decode_smartphone_audio(input_path: Path, target_sr: int = SAMPLE_RATE) -> np.ndarray:
    """Decode arbitrary smartphone audio format to mono float32 at ``target_sr`` Hz."""
    if not input_path.exists():
        raise FileNotFoundError(f"Input recording not found: {input_path}")

    cmd = [
        "ffmpeg",
        "-hide_banner",
        "-loglevel",
        "error",
        "-i",
        str(input_path),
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
    arr = np.asarray(y, dtype=np.float32).reshape(-1)
    if int(sr) != target_sr:
        raise RuntimeError(f"Unexpected decoded sample rate: {sr} != {target_sr}")
    if arr.size == 0 or not np.all(np.isfinite(arr)):
        raise ValueError(f"Decoded audio '{input_path}' is empty or contains non-finite values.")
    return arr


def extract_five_second_segment(
    y: np.ndarray,
    offset_sec: float | None = None,
    gain_db: float = 0.0,
) -> np.ndarray:
    """Extract a 5.0-second segment without naive peak normalization."""
    arr = np.asarray(y, dtype=np.float32).reshape(-1)

    if arr.shape[0] < TARGET_SAMPLES:
        pad_len = TARGET_SAMPLES - arr.shape[0]
        seg = np.pad(arr, (0, pad_len), mode="constant", constant_values=0.0)
    elif offset_sec is not None:
        start = max(0, int(round(offset_sec * SAMPLE_RATE)))
        if start + TARGET_SAMPLES > arr.shape[0]:
            start = max(0, arr.shape[0] - TARGET_SAMPLES)
        seg = arr[start : start + TARGET_SAMPLES]
    elif arr.shape[0] == TARGET_SAMPLES:
        seg = arr
    else:
        # Pick the 5.0s window with median-high RMS energy to capture the actual event
        step = SAMPLE_RATE
        best_start = 0
        best_rms = -1.0
        for start in range(0, arr.shape[0] - TARGET_SAMPLES + 1, step):
            win = arr[start : start + TARGET_SAMPLES]
            rms = float(np.sqrt(np.mean(win**2)))
            if rms > best_rms:
                best_rms = rms
                best_start = start
        seg = arr[best_start : best_start + TARGET_SAMPLES]

    if abs(gain_db) > 1e-6:
        scale = float(10.0 ** (gain_db / 20.0))
        seg = seg * scale

    seg = np.clip(seg, -0.99, 0.99).astype(np.float32)
    rms = float(np.sqrt(np.mean(seg**2)))
    if rms <= 1e-4:
        raise ValueError(f"Extracted 5.0s segment is silent or near-silent (RMS={rms:.2e}).")
    return seg


def ingest_single_clip(
    input_path: Path,
    location_id: str,
    zone_type: str | None = None,
    true_class: str = "car_horn",
    recorded_at: str | None = None,
    location_name: str | None = None,
    replace_clip_id: str | None = None,
    offset_sec: float | None = None,
    gain_db: float = 0.0,
    author: str = "Mahasiswa / Petugas Lapangan",
    license_name: str = "CC BY 4.0",
    source_url: str | None = None,
) -> dict[str, Any]:
    """Convert one smartphone recording and update ``metadata_field.csv`` + manifest."""
    if true_class not in CLASS_TO_ID:
        raise ValueError(f"Invalid true_class '{true_class}'. Must be one of: {CLASS_NAMES}")

    resolved_zone = (zone_type or LOCATION_TO_ZONE.get(location_id, "")).strip().lower()
    if resolved_zone not in ZONE_LABELS_ID:
        raise ValueError(f"Invalid zone_type '{resolved_zone}'. Must be one of: {list(ZONE_LABELS_ID)}")

    dt = (
        datetime.fromisoformat(recorded_at.replace("Z", "+00:00"))
        if recorded_at
        else datetime.now().astimezone().replace(microsecond=0)
    )
    recorded_iso = dt.isoformat()
    recorded_hour = int(dt.hour)
    loc_name = location_name or DEFAULT_LOCATION_NAMES.get(
        location_id, location_id.replace("-", " ").title()
    )

    FIELD_AUDIO_DIR.mkdir(parents=True, exist_ok=True)

    if FIELD_METADATA_PATH.exists():
        df = pd.read_csv(FIELD_METADATA_PATH)
    else:
        df = pd.DataFrame(
            columns=[
                "clip_id",
                "filename",
                "rel_path",
                "location_id",
                "location_name",
                "zone_type",
                "recorded_at",
                "recorded_hour",
                "true_class",
                "classID",
                "duration",
                "source_platform",
                "source_url",
                "source_file",
                "license",
                "attribution",
                "expected_db_spl_avg",
                "expected_status",
                "noise_threshold_db",
            ]
        )

    if replace_clip_id:
        clip_id = replace_clip_id
        matches = df.index[df["clip_id"].astype(str) == clip_id].tolist()
        if matches:
            old_rel = str(df.loc[matches[0], "rel_path"])
            old_path = FIELD_DIR / old_rel
            if old_path.exists():
                old_path.unlink()
            df = df.drop(index=matches).reset_index(drop=True)
    else:
        existing_nums = []
        for cid in df.get("clip_id", pd.Series(dtype=str)).astype(str):
            if cid.startswith("field_") and cid[6:].isdigit():
                existing_nums.append(int(cid[6:]))
        next_num = (max(existing_nums) + 1) if existing_nums else (len(df) + 1)
        clip_id = f"field_{next_num:03d}"

    safe_loc = location_id.strip().lower().replace(" ", "-")
    out_filename = f"{clip_id}_{safe_loc}_{true_class}_phone.wav"
    rel_path = f"audio/{out_filename}"
    out_path = FIELD_DIR / rel_path

    raw_audio = decode_smartphone_audio(input_path, target_sr=SAMPLE_RATE)
    seg = extract_five_second_segment(raw_audio, offset_sec=offset_sec, gain_db=gain_db)
    sf.write(str(out_path), seg, SAMPLE_RATE, subtype="PCM_16")

    noise_metrics = estimate_noise_level(seg, sr=SAMPLE_RATE, zone_type=resolved_zone)
    db_avg = round(float(noise_metrics["db_spl_avg"]), 2)
    threshold = get_noise_threshold_db(resolved_zone)
    status = classify_noise_status(db_avg, resolved_zone)

    new_row = {
        "clip_id": clip_id,
        "filename": out_filename,
        "rel_path": rel_path,
        "location_id": safe_loc,
        "location_name": loc_name,
        "zone_type": resolved_zone,
        "recorded_at": recorded_iso,
        "recorded_hour": recorded_hour,
        "true_class": true_class,
        "classID": int(CLASS_TO_ID[true_class]),
        "duration": TARGET_DURATION_SEC,
        "source_platform": "Smartphone Field Recording",
        "source_url": source_url or f"local://phone_recording/{input_path.name}",
        "source_file": input_path.name,
        "license": license_name,
        "attribution": author,
        "expected_db_spl_avg": db_avg,
        "expected_status": status,
        "noise_threshold_db": float(threshold),
    }

    df = pd.concat([df, pd.DataFrame([new_row])], ignore_index=True)
    df = df.sort_values("clip_id").reset_index(drop=True)
    df.to_csv(FIELD_METADATA_PATH, index=False)

    if SOURCES_MANIFEST_PATH.exists():
        manifest = json.loads(SOURCES_MANIFEST_PATH.read_text(encoding="utf-8"))
    else:
        manifest = {"field_recordings": []}

    if isinstance(manifest, dict):
        entries = manifest.setdefault("phone_ingested_recordings", [])
        entries = [e for e in entries if e.get("clip_id") != clip_id]
        entries.append(
            {
                "clip_id": clip_id,
                "rel_path": rel_path,
                "location_id": safe_loc,
                "zone_type": resolved_zone,
                "true_class": true_class,
                "source_file": input_path.name,
                "license": license_name,
                "attribution": author,
                "db_spl_avg": db_avg,
                "threshold_db": threshold,
                "status": status,
            }
        )
        manifest["phone_ingested_recordings"] = entries
        SOURCES_MANIFEST_PATH.write_text(json.dumps(manifest, indent=2), encoding="utf-8")

    return new_row


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Ingest or replace smartphone recordings in data/field_recordings/."
    )
    parser.add_argument("--input", type=Path, help="Path to smartphone audio file (.m4a, .mp3, .wav, ...)")
    parser.add_argument("--location-id", type=str, help="Location ID (e.g., pasar-besar, terminal-induk)")
    parser.add_argument("--zone-type", type=str, choices=list(ZONE_LABELS_ID.keys()), help="Zone type")
    parser.add_argument("--true-class", type=str, choices=CLASS_NAMES, help="True sound source class")
    parser.add_argument("--recorded-at", type=str, help="ISO8601 timestamp (e.g., 2026-12-05T08:15:00+07:00)")
    parser.add_argument("--location-name", type=str, default=None)
    parser.add_argument("--replace-clip-id", type=str, default=None, help="Existing clip_id to replace")
    parser.add_argument("--offset-sec", type=float, default=None, help="Start offset in seconds")
    parser.add_argument("--gain-db", type=float, default=0.0, help="Optional calibration gain adjustment in dB")
    parser.add_argument("--author", type=str, default="Mahasiswa / Petugas Lapangan")
    parser.add_argument("--license", type=str, default="CC BY 4.0")
    parser.add_argument("--source-url", type=str, default=None)
    parser.add_argument("--batch-csv", type=Path, default=None, help="CSV file for batch ingestion")
    args = parser.parse_args()

    if args.batch_csv:
        with open(args.batch_csv, "r", encoding="utf-8") as f:
            reader = csv.DictReader(f)
            results = []
            for row in reader:
                res = ingest_single_clip(
                    input_path=Path(row["input_path"]),
                    location_id=row["location_id"],
                    zone_type=row.get("zone_type") or None,
                    true_class=row["true_class"],
                    recorded_at=row.get("recorded_at") or None,
                    location_name=row.get("location_name") or None,
                    replace_clip_id=row.get("replace_clip_id") or None,
                    offset_sec=float(row["offset_sec"]) if row.get("offset_sec") else None,
                    gain_db=float(row["gain_db"]) if row.get("gain_db") else 0.0,
                    author=row.get("author") or args.author,
                    license_name=row.get("license") or args.license,
                    source_url=row.get("source_url") or None,
                )
                results.append(res)
        print(json.dumps({"ingested_count": len(results), "clips": results}, indent=2))
        return

    if not args.input or not args.location_id or not args.true_class:
        parser.error("Provide --input, --location-id, and --true-class (or use --batch-csv).")

    res = ingest_single_clip(
        input_path=args.input,
        location_id=args.location_id,
        zone_type=args.zone_type,
        true_class=args.true_class,
        recorded_at=args.recorded_at,
        location_name=args.location_name,
        replace_clip_id=args.replace_clip_id,
        offset_sec=args.offset_sec,
        gain_db=args.gain_db,
        author=args.author,
        license_name=args.license,
        source_url=args.source_url,
    )
    print(json.dumps(res, indent=2))


if __name__ == "__main__":
    main()
