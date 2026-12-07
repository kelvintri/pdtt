"""Download and export the 6-class UrbanSound8K dataset cleanly on Windows.

Reads Hugging Face ``danavery/urbansound8K`` parquet shards via ``pyarrow`` and
decodes raw audio bytes with ``soundfile`` (falling back to ``ffmpeg``) so
``torchcodec`` is never required. Falls back to the official Zenodo archive if
Hugging Face is unreachable.

Exports mono 22,050 Hz PCM-16 WAV files into ``data/urbansound8k/audio/fold{1..10}/``
and writes ``data/urbansound8k/metadata_6class.csv`` preserving official folds and
``fsID`` values with zero cross-fold leakage.
"""

from __future__ import annotations

import argparse
import io
import json
import math
import subprocess
import sys
import tarfile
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
    CLASS_NAMES,
    CLASS_TO_ID,
    SAMPLE_RATE,
    TEST_FOLDS,
    TRAIN_FOLDS,
    US8K_AUDIO_DIR,
    US8K_DIR,
    US8K_METADATA_PATH,
    VAL_FOLDS,
)

HF_DATASET_REPO = "danavery/urbansound8K"
HF_PARQUET_REVISION = "refs/convert/parquet"
HF_PARQUET_API = f"https://datasets-server.huggingface.co/parquet?dataset={HF_DATASET_REPO}"
ZENODO_US8K_URL = "https://zenodo.org/records/1203745/files/UrbanSound8K.tar.gz"
TARGET_CLASS_SET = set(CLASS_NAMES)


def _to_mono_resampled(y: np.ndarray, orig_sr: int, target_sr: int = SAMPLE_RATE) -> np.ndarray:
    """Convert audio array to finite float32 mono at ``target_sr`` Hz."""
    arr = np.asarray(y, dtype=np.float32)
    if arr.ndim > 1:
        arr = np.mean(arr, axis=1, dtype=np.float32)
    arr = np.nan_to_num(arr, nan=0.0, posinf=0.0, neginf=0.0).astype(np.float32)

    if orig_sr != target_sr and arr.size > 0:
        g = math.gcd(int(orig_sr), int(target_sr))
        up = int(target_sr) // g
        down = int(orig_sr) // g
        arr = resample_poly(arr.astype(np.float64), up=up, down=down).astype(np.float32)

    arr = np.clip(arr, -1.0, 1.0).astype(np.float32)
    return arr


def _decode_bytes_ffmpeg(raw_bytes: bytes, target_sr: int = SAMPLE_RATE) -> tuple[np.ndarray, int]:
    """Fallback decoder using FFmpeg stdin/stdout pipe to PCM WAV."""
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
    return _to_mono_resampled(y, int(sr), target_sr), target_sr


def decode_audio_bytes(raw_bytes: bytes, target_sr: int = SAMPLE_RATE) -> tuple[np.ndarray, int]:
    """Decode raw audio bytes with ``soundfile``, falling back to ``ffmpeg``."""
    try:
        y, sr = sf.read(io.BytesIO(raw_bytes), dtype="float32", always_2d=False)
        return _to_mono_resampled(y, int(sr), target_sr), target_sr
    except Exception:
        return _decode_bytes_ffmpeg(raw_bytes, target_sr=target_sr)


def _list_hf_parquet_paths() -> list[str]:
    """Return sorted parquet file paths inside ``danavery/urbansound8K``."""
    try:
        api = HfApi()
        files = api.list_repo_files(
            repo_id=HF_DATASET_REPO,
            repo_type="dataset",
            revision=HF_PARQUET_REVISION,
        )
        parquet_files = sorted(f for f in files if f.endswith(".parquet"))
        if parquet_files:
            return parquet_files
    except Exception as exc:
        print(f"[warn] HfApi listing failed ({exc}); querying datasets-server API...")

    resp = requests.get(HF_PARQUET_API, timeout=60)
    resp.raise_for_status()
    data = resp.json()
    return [item["url"] for item in data.get("parquet_files", [])]


def _extract_audio_bytes(audio_cell: Any) -> bytes | None:
    """Extract raw bytes from a HF parquet audio struct cell."""
    if isinstance(audio_cell, dict):
        raw = audio_cell.get("bytes")
        if raw is not None:
            return bytes(raw)
        path_val = audio_cell.get("path")
        if path_val and Path(path_val).exists():
            return Path(path_val).read_bytes()
    return None


def _process_hf_parquet(skip_existing: bool = True) -> pd.DataFrame:
    """Download Hugging Face parquet shards and export filtered 6-class WAVs."""
    for fold in range(1, 11):
        (US8K_AUDIO_DIR / f"fold{fold}").mkdir(parents=True, exist_ok=True)

    parquet_entries = _list_hf_parquet_paths()
    if not parquet_entries:
        raise RuntimeError("No parquet files found for danavery/urbansound8K")

    rows_meta: list[dict[str, Any]] = []
    skipped_decode = 0

    for entry in tqdm(parquet_entries, desc="US8K parquet shards"):
        if entry.startswith("http://") or entry.startswith("https://"):
            local_parquet = US8K_DIR / "_cache" / Path(entry.split("?")[0]).name
            local_parquet.parent.mkdir(parents=True, exist_ok=True)
            if not local_parquet.exists():
                with requests.get(entry, stream=True, timeout=180) as r:
                    r.raise_for_status()
                    with open(local_parquet, "wb") as f:
                        for chunk in r.iter_content(chunk_size=1024 * 1024):
                            if chunk:
                                f.write(chunk)
        else:
            local_parquet = Path(
                hf_hub_download(
                    repo_id=HF_DATASET_REPO,
                    repo_type="dataset",
                    revision=HF_PARQUET_REVISION,
                    filename=entry,
                )
            )

        pf = pq.ParquetFile(local_parquet)
        for batch in pf.iter_batches(batch_size=64):
            batch_dict = batch.to_pydict()
            n_rows = len(batch_dict["class"])
            for idx in range(n_rows):
                cls_name = str(batch_dict["class"][idx]).strip()
                if cls_name not in TARGET_CLASS_SET:
                    continue

                fold = int(batch_dict["fold"][idx])
                fs_id = int(batch_dict["fsID"][idx])
                orig_cid = int(batch_dict["classID"][idx])
                slice_name = Path(str(batch_dict["slice_file_name"][idx])).name
                out_name = slice_name if slice_name.lower().endswith(".wav") else f"{Path(slice_name).stem}.wav"
                rel_path = f"audio/fold{fold}/{out_name}"
                out_path = US8K_DIR / rel_path

                if skip_existing and out_path.exists() and out_path.stat().st_size > 44:
                    info = sf.info(str(out_path))
                    if info.samplerate == SAMPLE_RATE and info.channels == 1 and info.frames > 0:
                        duration = round(info.frames / float(info.samplerate), 6)
                        rows_meta.append(
                            {
                                "slice_file_name": out_name,
                                "fsID": fs_id,
                                "start": float(batch_dict["start"][idx]),
                                "end": float(batch_dict["end"][idx]),
                                "salience": int(batch_dict["salience"][idx]),
                                "fold": fold,
                                "orig_classID": orig_cid,
                                "classID": int(CLASS_TO_ID[cls_name]),
                                "class": cls_name,
                                "rel_path": rel_path,
                                "duration": duration,
                            }
                        )
                        continue

                raw_bytes = _extract_audio_bytes(batch_dict["audio"][idx])
                if not raw_bytes:
                    skipped_decode += 1
                    continue

                try:
                    y, sr = decode_audio_bytes(raw_bytes, target_sr=SAMPLE_RATE)
                    if y.size == 0 or not np.all(np.isfinite(y)):
                        skipped_decode += 1
                        continue
                    rms = float(np.sqrt(np.mean(y**2)))
                    if rms <= 1e-6:
                        skipped_decode += 1
                        continue
                    sf.write(str(out_path), y, sr, subtype="PCM_16")
                    duration = round(len(y) / float(sr), 6)
                except Exception as exc:
                    print(f"[warn] Failed decoding {slice_name} (fold {fold}): {exc}")
                    skipped_decode += 1
                    continue

                rows_meta.append(
                    {
                        "slice_file_name": out_name,
                        "fsID": fs_id,
                        "start": float(batch_dict["start"][idx]),
                        "end": float(batch_dict["end"][idx]),
                        "salience": int(batch_dict["salience"][idx]),
                        "fold": fold,
                        "orig_classID": orig_cid,
                        "classID": int(CLASS_TO_ID[cls_name]),
                        "class": cls_name,
                        "rel_path": rel_path,
                        "duration": duration,
                    }
                )

    if skipped_decode:
        print(f"[info] Skipped {skipped_decode} corrupted/silent rows during export.")

    return pd.DataFrame(rows_meta)


def _process_zenodo_fallback(skip_existing: bool = True) -> pd.DataFrame:
    """Fallback downloader using official Zenodo UrbanSound8K.tar.gz."""
    cache_dir = US8K_DIR / "_cache"
    cache_dir.mkdir(parents=True, exist_ok=True)
    tgz_path = cache_dir / "UrbanSound8K.tar.gz"
    if not tgz_path.exists():
        print(f"[info] Downloading UrbanSound8K from Zenodo: {ZENODO_US8K_URL}")
        with requests.get(ZENODO_US8K_URL, stream=True, timeout=300) as r:
            r.raise_for_status()
            total = int(r.headers.get("content-length", 0))
            with open(tgz_path, "wb") as f, tqdm(
                total=total, unit="B", unit_scale=True, desc="UrbanSound8K.tar.gz"
            ) as pbar:
                for chunk in r.iter_content(chunk_size=1024 * 1024):
                    if chunk:
                        f.write(chunk)
                        pbar.update(len(chunk))

    rows_meta: list[dict[str, Any]] = []
    for fold in range(1, 11):
        (US8K_AUDIO_DIR / f"fold{fold}").mkdir(parents=True, exist_ok=True)

    with tarfile.open(tgz_path, "r:gz") as tf:
        meta_member = tf.getmember("UrbanSound8K/metadata/UrbanSound8K.csv")
        meta_file = tf.extractfile(meta_member)
        assert meta_file is not None
        raw_df = pd.read_csv(meta_file)
        filtered = raw_df[raw_df["class"].isin(TARGET_CLASS_SET)].copy()

        needed = {
            f"UrbanSound8K/audio/fold{int(r.fold)}/{r.slice_file_name}": r
            for r in filtered.itertuples(index=False)
        }
        for member in tqdm(tf, desc="Extracting 6-class Zenodo audio"):
            if member.name not in needed:
                continue
            r = needed[member.name]
            fold = int(r.fold)
            cls_name = str(r._8 if hasattr(r, "_8") else getattr(r, "class")).strip()
            slice_name = Path(str(r.slice_file_name)).name
            out_name = slice_name if slice_name.lower().endswith(".wav") else f"{Path(slice_name).stem}.wav"
            rel_path = f"audio/fold{fold}/{out_name}"
            out_path = US8K_DIR / rel_path

            if not (skip_existing and out_path.exists() and out_path.stat().st_size > 44):
                extracted = tf.extractfile(member)
                if extracted is None:
                    continue
                y, sr = decode_audio_bytes(extracted.read(), target_sr=SAMPLE_RATE)
                if y.size == 0 or not np.all(np.isfinite(y)) or float(np.sqrt(np.mean(y**2))) <= 1e-6:
                    continue
                sf.write(str(out_path), y, sr, subtype="PCM_16")

            info = sf.info(str(out_path))
            rows_meta.append(
                {
                    "slice_file_name": out_name,
                    "fsID": int(r.fsID),
                    "start": float(r.start),
                    "end": float(r.end),
                    "salience": int(r.salience),
                    "fold": fold,
                    "orig_classID": int(r.classID),
                    "classID": int(CLASS_TO_ID[cls_name]),
                    "class": cls_name,
                    "rel_path": rel_path,
                    "duration": round(info.frames / float(info.samplerate), 6),
                }
            )

    return pd.DataFrame(rows_meta)


def validate_and_summarize(df: pd.DataFrame) -> dict[str, Any]:
    """Validate zero fold leakage across splits, deduplicate upstream overlap, and write CSV."""
    df = df.drop_duplicates(subset=["slice_file_name", "fold"]).sort_values(
        ["fold", "classID", "slice_file_name"]
    ).reset_index(drop=True)

    train_fsids = set(df[df["fold"].isin(TRAIN_FOLDS)]["fsID"].astype(str))
    val_mask = df["fold"].isin(VAL_FOLDS)
    test_mask = df["fold"].isin(TEST_FOLDS)

    # Upstream UrbanSound8K contains a known cross-split fsID (106905: siren in fold 1,
    # engine_idling in fold 8). Remove conflicting val/test slices to ensure strict zero leakage.
    val_conflict = val_mask & df["fsID"].astype(str).isin(train_fsids)
    remaining_train_val_fsids = train_fsids | set(df[val_mask & ~val_conflict]["fsID"].astype(str))
    test_conflict = test_mask & df["fsID"].astype(str).isin(remaining_train_val_fsids)
    conflict_mask = val_conflict | test_conflict

    removed_clips: list[str] = []
    if conflict_mask.any():
        for row in df[conflict_mask].itertuples(index=False):
            removed_clips.append(str(row.slice_file_name))
            conflict_wav = US8K_DIR / str(row.rel_path)
            if conflict_wav.exists():
                conflict_wav.unlink()
        print(
            f"[info] Removed {len(removed_clips)} cross-split fsID slice(s) from val/test "
            f"to enforce zero leakage: {removed_clips}"
        )
        df = df[~conflict_mask].reset_index(drop=True)

    train_fsids = set(df[df["fold"].isin(TRAIN_FOLDS)]["fsID"].astype(str))
    val_fsids = set(df[df["fold"].isin(VAL_FOLDS)]["fsID"].astype(str))
    test_fsids = set(df[df["fold"].isin(TEST_FOLDS)]["fsID"].astype(str))
    assert not (train_fsids & val_fsids), "fsID leakage detected between train and val!"
    assert not (train_fsids & test_fsids), "fsID leakage detected between train and test!"
    assert not (val_fsids & test_fsids), "fsID leakage detected between val and test!"

    US8K_METADATA_PATH.parent.mkdir(parents=True, exist_ok=True)
    df.to_csv(US8K_METADATA_PATH, index=False)

    per_class = {
        cname: int((df["class"] == cname).sum()) for cname in CLASS_NAMES
    }
    per_fold = {
        f"fold{fold}": int((df["fold"] == fold).sum()) for fold in range(1, 11)
    }
    split_counts = {
        "train_folds_1_7": int(df["fold"].isin(TRAIN_FOLDS).sum()),
        "val_fold_8": int(df["fold"].isin(VAL_FOLDS).sum()),
        "test_folds_9_10": int(df["fold"].isin(TEST_FOLDS).sum()),
    }
    summary = {
        "total_clips": int(len(df)),
        "per_class": per_class,
        "per_fold": per_fold,
        "split_counts": split_counts,
        "metadata_path": str(US8K_METADATA_PATH),
    }
    print(json.dumps(summary, indent=2))
    return summary


def main() -> None:
    parser = argparse.ArgumentParser(description="Download & export 6-class UrbanSound8K dataset.")
    parser.add_argument("--no-skip-existing", action="store_true", help="Re-export WAVs even if already present.")
    parser.add_argument("--source", choices=["auto", "hf", "zenodo"], default="auto")
    args = parser.parse_args()

    skip_existing = not args.no_skip_existing
    US8K_DIR.mkdir(parents=True, exist_ok=True)

    if args.source in ("auto", "hf"):
        try:
            df = _process_hf_parquet(skip_existing=skip_existing)
            validate_and_summarize(df)
            return
        except Exception as exc:
            if args.source == "hf":
                raise
            print(f"[warn] Hugging Face download failed ({exc}); falling back to Zenodo...")

    df = _process_zenodo_fallback(skip_existing=skip_existing)
    validate_and_summarize(df)


if __name__ == "__main__":
    main()
