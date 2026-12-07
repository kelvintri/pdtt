"""Seed all 60 real field recordings through the trained CNN + IEC 61672-1 dB(A) pipeline."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

import pandas as pd

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from ml.config import FIELD_METADATA_PATH, ZONE_LABELS_ID, get_noise_threshold_db
from ml.features import load_field_metadata
from backend.app.audio_utils import (
    ensure_upload_dirs,
    ingest_local_audio,
    parse_recorded_at,
    render_spectrogram_png,
    safe_delete_upload_file,
    slugify_location_id,
)
from backend.app.db import get_db_manager, utc_now_iso
from backend.app.inference import get_inference_service
from backend.app.schemas import KEPMENLH_CATEGORY_MAP, normalize_zone_type


def export_openapi_schema(output_path: Path = ROOT_DIR / "backend" / "openapi.json") -> Path:
    """Export FastAPI OpenAPI JSON specification without starting a live HTTP server."""
    from backend.app.main import app

    schema = app.openapi()
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(schema, indent=2, ensure_ascii=False), encoding="utf-8")
    return output_path


def seed_field_recordings(
    metadata_path: Path = FIELD_METADATA_PATH,
    model_type: str = "cnn",
    reset_existing_seed: bool = True,
) -> dict[str, Any]:
    """Ingest real field recordings through the ML inference + dB(A) pipeline into NoSQL."""
    ensure_upload_dirs()
    db = get_db_manager()
    db.ensure_indexes()
    db.ensure_default_locations()
    db.sync_model_evaluations()

    svc = get_inference_service()
    loaded = svc.load_available_models()
    if not loaded.get(model_type, False):
        raise RuntimeError(
            f"Model '{model_type}' belum siap/tersedia di models/. Jalankan training ML terlebih dahulu."
        )

    if reset_existing_seed:
        old_docs = list(db.recordings.find({"source_type": "field_seed"}))
        for old in old_docs:
            safe_delete_upload_file(old.get("audio_path"))
            safe_delete_upload_file(old.get("spectrogram_path"))
        db.recordings.delete_many({"source_type": "field_seed"})

    field_df = load_field_metadata(metadata_path)
    docs_to_insert: list[dict[str, Any]] = []
    correct_count = 0
    bising_count = 0
    location_counts: dict[str, int] = {}
    zone_counts: dict[str, int] = {}

    for idx, (_, row) in enumerate(field_df.iterrows(), start=1):
        raw_loc_id = str(row.get("location_id") or row.get("zone_type") or "pasar-besar")
        loc_id = slugify_location_id(raw_loc_id)
        zone_type = normalize_zone_type(str(row.get("zone_type") or "pasar"))
        loc_name = str(
            row.get("location_name") or loc_id.replace("-", " ").title()
        ).strip()

        loc_doc = db.locations.find_one({"location_id": loc_id})
        if loc_doc is None:
            threshold_db = get_noise_threshold_db(zone_type)
            db.locations.insert_one(
                {
                    "location_id": loc_id,
                    "location_name": loc_name,
                    "zone_type": zone_type,
                    "zone_label_id": ZONE_LABELS_ID[zone_type],
                    "kepmenlh_category": KEPMENLH_CATEGORY_MAP[zone_type],
                    "noise_threshold_db": threshold_db,
                    "description": f"Lokasi pemantauan lapangan zona {ZONE_LABELS_ID[zone_type]}.",
                    "latitude": None,
                    "longitude": None,
                    "created_at": utc_now_iso(),
                }
            )
        else:
            threshold_db = float(loc_doc.get("noise_threshold_db") or get_noise_threshold_db(zone_type))
            loc_name = str(loc_doc.get("location_name") or loc_name)

        src_path = Path(str(row["audio_path"]))
        recording_id = f"field_{idx:03d}_{slugify_location_id(src_path.stem)}"

        y, sr, duration_sec, canonical_wav_path = ingest_local_audio(src_path, recording_id)
        prediction = svc.predict(
            y=y,
            model_type=model_type,
            zone_type=zone_type,
            threshold_override_db=threshold_db,
        )
        spec_path = render_spectrogram_png(
            y=y,
            recording_id=recording_id,
            sr=sr,
            title=f"Mel-Spektrogram: {loc_name} ({prediction['predicted_label_id']})",
        )

        recorded_at_raw = row.get("recorded_at")
        recorded_at_str = (
            str(recorded_at_raw)
            if recorded_at_raw is not None and not pd.isna(recorded_at_raw)
            else None
        )
        recorded_at_iso, parsed_hour = parse_recorded_at(recorded_at_str)
        raw_hour = row.get("recorded_hour")
        recorded_hour = (
            int(raw_hour)
            if raw_hour is not None and not pd.isna(raw_hour) and str(raw_hour).strip() != ""
            else parsed_hour
        )

        raw_true = row.get("true_class")
        true_class = (
            str(raw_true).strip()
            if raw_true is not None and not pd.isna(raw_true) and str(raw_true).strip()
            else None
        )
        if true_class and prediction["predicted_class"] == true_class:
            correct_count += 1
        if prediction["status"] == "bising":
            bising_count += 1

        location_counts[loc_id] = location_counts.get(loc_id, 0) + 1
        zone_counts[zone_type] = zone_counts.get(zone_type, 0) + 1

        doc = {
            "recording_id": recording_id,
            "filename": canonical_wav_path.name,
            "original_filename": src_path.name,
            "audio_path": str(canonical_wav_path),
            "spectrogram_path": str(spec_path),
            "location_id": loc_id,
            "location_name": loc_name,
            "zone_type": zone_type,
            "zone_label_id": ZONE_LABELS_ID[zone_type],
            "recorded_at": recorded_at_iso,
            "recorded_hour": recorded_hour,
            "duration_sec": duration_sec,
            "sample_rate": sr,
            "audio_url": f"/api/v1/recordings/{recording_id}/audio",
            "spectrogram_url": f"/api/v1/recordings/{recording_id}/spectrogram",
            "source_type": "field_seed",
            "true_class": true_class,
            "created_at": utc_now_iso(),
            **prediction,
        }
        docs_to_insert.append(doc)

    if docs_to_insert:
        db.recordings.insert_many(docs_to_insert)

    total = len(docs_to_insert)
    summary = {
        "seeded_count": total,
        "model_type": model_type,
        "db_backend": db.backend_name,
        "store_path": str(db.store_path),
        "bising_count": bising_count,
        "normal_count": total - bising_count,
        "correct_count": correct_count,
        "accuracy": round(correct_count / total, 4) if total else 0.0,
        "zone_counts": zone_counts,
        "location_counts": location_counts,
    }
    return summary


def main() -> None:
    parser = argparse.ArgumentParser(description="Seed real field recordings into SiBising Kota NoSQL store.")
    parser.add_argument("--model", default="cnn", choices=["cnn", "svm", "rf"], help="Model for seeding inference.")
    parser.add_argument("--no-reset", action="store_true", help="Keep prior field_seed recordings instead of replacing.")
    parser.add_argument("--skip-openapi", action="store_true", help="Skip exporting backend/openapi.json.")
    args = parser.parse_args()

    result = seed_field_recordings(
        model_type=args.model,
        reset_existing_seed=not args.no_reset,
    )
    print(f"[Seed] Seeded {result['seeded_count']} recordings -> {result['store_path']}")
    print(
        f"[Seed] Bising={result['bising_count']}, Normal={result['normal_count']}, "
        f"CNN Accuracy={result['accuracy']:.4f} ({result['correct_count']}/{result['seeded_count']})"
    )
    print(f"[Seed] Zones: {result['zone_counts']}")
    print(f"[Seed] Locations: {result['location_counts']}")

    if not args.skip_openapi:
        openapi_path = export_openapi_schema()
        print(f"[Seed] Exported OpenAPI schema -> {openapi_path}")


if __name__ == "__main__":
    main()
