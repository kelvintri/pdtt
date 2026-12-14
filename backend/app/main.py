"""FastAPI application entry point for SiBising Kota."""

from __future__ import annotations

import os
import threading
from contextlib import asynccontextmanager
from typing import AsyncIterator

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from backend.app.audio_utils import ensure_upload_dirs
from backend.app.db import get_db_manager
from backend.app.inference import get_inference_service
from backend.app.routes import router as api_v1_router


def _run_background_auto_seed() -> None:
    """Seed initial 60 field clips in the background when recordings collection is empty."""
    try:
        from backend.seed_field_data import seed_field_recordings

        result = seed_field_recordings(reset_existing_seed=False)
        print(
            f"[AutoSeed] Seeded {result['seeded_count']} recordings "
            f"(db={result['db_backend']}, accuracy={result['accuracy']:.4f})."
        )
    except Exception as exc:
        print(f"[AutoSeed] Skipped or failed: {exc}")


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    """Initialize upload directories, NoSQL indexes/locations, and preload ML models."""
    ensure_upload_dirs()
    db = get_db_manager()
    db.ensure_indexes()
    db.ensure_default_locations()
    db.sync_model_evaluations()
    get_inference_service().load_available_models()

    auto_seed = os.getenv("AUTO_SEED_FIELD_DATA", "false").strip().lower() in {
        "1",
        "true",
        "yes",
    }
    if auto_seed and db.recordings.count_documents({}) == 0:
        threading.Thread(target=_run_background_auto_seed, daemon=True).start()

    yield
    db.close()


app = FastAPI(
    title="SiBising Kota API",
    description=(
        "REST API Klasifikasi Sumber Kebisingan Kota & Estimasi Baku Mutu dB(A) "
        "(KepmenLH No. 48 Tahun 1996) untuk Satpol PP dan Dinas Lingkungan Hidup."
    ),
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(api_v1_router)


@app.get("/", tags=["Root"])
def root() -> dict[str, str]:
    """Root metadata pointing to Swagger UI and health endpoint."""
    return {
        "app": "SiBising Kota API",
        "version": "1.0.0",
        "docs": "/docs",
        "openapi": "/openapi.json",
        "health": "/api/v1/health",
    }
