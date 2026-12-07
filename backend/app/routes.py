"""REST API v1 endpoints for SiBising Kota urban noise classification and monitoring."""

from __future__ import annotations

from pathlib import Path
from typing import Any, Optional

from fastapi import APIRouter, File, Form, HTTPException, Query, UploadFile, status
from fastapi.responses import FileResponse

from ml.config import (
    CLASS_LABELS_ID,
    CLASS_NAMES,
    ZONE_LABELS_ID,
    get_noise_threshold_db,
)
from backend.app import audio_utils
from backend.app.audio_utils import (
    AudioValidationError,
    generate_recording_id,
    parse_recorded_at,
    render_spectrogram_png,
    safe_delete_upload_file,
    save_uploaded_audio,
    slugify_location_id,
)
from backend.app.db import DatabaseManager, get_db_manager, strip_mongo_id, utc_now_iso
from backend.app.inference import ModelNotReadyError, get_inference_service
from backend.app.schemas import (
    KEPMENLH_CATEGORY_MAP,
    DashboardKpis,
    DashboardLocationResponse,
    DashboardSummaryResponse,
    DeleteRecordingResponse,
    HealthResponse,
    LocationCreate,
    LocationListResponse,
    LocationResponse,
    LocationSummaryCard,
    ModelMetricsResponse,
    RecordingDetail,
    RecordingListResponse,
    StatusCounts,
    normalize_zone_type,
)

router = APIRouter(prefix="/api/v1", tags=["SiBising Kota API v1"])


def _format_hour_label(hour: Optional[int]) -> Optional[str]:
    if hour is None:
        return None
    return f"{int(hour):02d}:00"


def _compute_status_summary(
    total: int, bising_count: int, avg_db: Optional[float], threshold_db: float
) -> str:
    if total == 0:
        return "Belum Ada Data"
    if avg_db is not None and avg_db > threshold_db:
        return "Bising"
    if bising_count > 0:
        return "Waspada"
    return "Normal"


def _build_location_summary_card(
    db: DatabaseManager,
    loc_doc: dict[str, Any],
) -> LocationSummaryCard:
    loc_id = loc_doc["location_id"]
    zone_type = loc_doc["zone_type"]
    threshold_db = float(loc_doc.get("noise_threshold_db") or get_noise_threshold_db(zone_type))
    match_filter = {"location_id": loc_id}

    overall = db.aggregate_overall_metrics(match_filter)
    peak = db.aggregate_peak_hour(match_filter)
    sources = db.aggregate_source_breakdown(match_filter)

    peak_hour = int(peak["_id"]) if peak and peak.get("_id") is not None else None
    peak_avg = round(float(peak["avg_db"]), 2) if peak and peak.get("avg_db") is not None else None

    dom = sources[0] if sources else None
    total = overall["total_recordings"]
    bising_count = overall["bising_count"]
    avg_db = overall["avg_db_spl"]

    return LocationSummaryCard(
        location_id=loc_id,
        location_name=loc_doc["location_name"],
        zone_type=zone_type,
        zone_label_id=loc_doc.get("zone_label_id") or ZONE_LABELS_ID.get(zone_type, zone_type),
        noise_threshold_db=threshold_db,
        total_recordings=total,
        bising_count=bising_count,
        normal_count=overall["normal_count"],
        avg_db_spl=avg_db,
        max_db_spl=overall["max_db_spl"],
        peak_hour=peak_hour,
        peak_hour_label=_format_hour_label(peak_hour),
        peak_hour_avg_db=peak_avg,
        dominant_source=dom["class_name"] if dom else None,
        dominant_source_label_id=dom["label_id"] if dom else None,
        dominant_source_count=int(dom["count"]) if dom else 0,
        status_summary=_compute_status_summary(total, bising_count, avg_db, threshold_db),
    )


def _to_recording_detail(doc: dict[str, Any]) -> RecordingDetail:
    clean = strip_mongo_id(doc) or {}
    return RecordingDetail.model_validate(clean)


@router.get("/health", response_model=HealthResponse)
def health_check() -> HealthResponse:
    """Report service status, NoSQL database backend, and loaded ML model readiness."""
    db = get_db_manager()
    svc = get_inference_service()
    return HealthResponse(
        status="ok",
        db_backend=db.backend_name,
        db_connected=db.connected,
        models_loaded=svc.models_loaded_status(),
        locations_count=db.locations.count_documents({}),
        recordings_count=db.recordings.count_documents({}),
        timestamp=utc_now_iso(),
    )


@router.get("/locations", response_model=LocationListResponse)
def list_locations(
    zone_type: Optional[str] = Query(default=None, description="Filter zona: pasar|terminal|kawasan_wisata"),
) -> LocationListResponse:
    """List registered urban monitoring locations."""
    db = get_db_manager()
    query: dict[str, Any] = {}
    if zone_type:
        try:
            query["zone_type"] = normalize_zone_type(zone_type)
        except ValueError as exc:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    docs = list(db.locations.find(query, {"_id": 0}).sort("location_name", 1))
    items = [LocationResponse.model_validate(doc) for doc in docs]
    return LocationListResponse(items=items, total=len(items))


@router.post(
    "/locations",
    response_model=LocationResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_location(payload: LocationCreate) -> LocationResponse:
    """Register a new noise monitoring location with KepmenLH No. 48/1996 threshold."""
    db = get_db_manager()
    loc_id = slugify_location_id(payload.location_id or payload.location_name)
    if db.locations.find_one({"location_id": loc_id}) is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Lokasi '{loc_id}' sudah terdaftar.",
        )

    threshold = (
        round(float(payload.noise_threshold_db), 2)
        if payload.noise_threshold_db is not None
        else get_noise_threshold_db(payload.zone_type)
    )
    doc = {
        "location_id": loc_id,
        "location_name": payload.location_name.strip(),
        "zone_type": payload.zone_type,
        "zone_label_id": ZONE_LABELS_ID[payload.zone_type],
        "kepmenlh_category": KEPMENLH_CATEGORY_MAP[payload.zone_type],
        "noise_threshold_db": threshold,
        "description": payload.description,
        "latitude": payload.latitude,
        "longitude": payload.longitude,
        "created_at": utc_now_iso(),
    }
    db.locations.insert_one(doc)
    return LocationResponse.model_validate(strip_mongo_id(doc))


@router.post("/analyze", response_model=RecordingDetail)
async def analyze_audio(
    file: UploadFile = File(..., description="Audio file (.wav, .mp3, .ogg, .m4a, .webm)"),
    location_id: str = Form(..., description="ID lokasi pemantauan"),
    location_name: Optional[str] = Form(default=None, description="Nama lokasi (opsional)"),
    zone_type: Optional[str] = Form(default=None, description="pasar | terminal | kawasan_wisata"),
    recorded_at: Optional[str] = Form(default=None, description="Timestamp ISO-8601"),
    model_type: str = Form(default="cnn", description="Model klasifikasi: cnn | svm | rf"),
) -> RecordingDetail:
    """Analyze an uploaded audio clip: classify dominant noise source, measure dB(A), and persist."""
    db = get_db_manager()
    svc = get_inference_service()

    cleaned_loc_id = slugify_location_id(location_id)
    existing_loc = db.locations.find_one({"location_id": cleaned_loc_id}, {"_id": 0})

    try:
        if zone_type and zone_type.strip():
            resolved_zone = normalize_zone_type(zone_type)
        elif existing_loc is not None:
            resolved_zone = existing_loc["zone_type"]
        else:
            resolved_zone = "pasar"
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    if existing_loc is not None:
        resolved_loc_name = (
            location_name.strip()
            if location_name and location_name.strip()
            else existing_loc["location_name"]
        )
        threshold_override = (
            float(existing_loc["noise_threshold_db"])
            if existing_loc["zone_type"] == resolved_zone
            else get_noise_threshold_db(resolved_zone)
        )
    else:
        resolved_loc_name = (
            location_name.strip()
            if location_name and location_name.strip()
            else cleaned_loc_id.replace("-", " ").title()
        )
        threshold_override = get_noise_threshold_db(resolved_zone)
        db.locations.insert_one(
            {
                "location_id": cleaned_loc_id,
                "location_name": resolved_loc_name,
                "zone_type": resolved_zone,
                "zone_label_id": ZONE_LABELS_ID[resolved_zone],
                "kepmenlh_category": KEPMENLH_CATEGORY_MAP[resolved_zone],
                "noise_threshold_db": threshold_override,
                "description": "Lokasi ditambahkan otomatis melalui analisis audio.",
                "latitude": None,
                "longitude": None,
                "created_at": utc_now_iso(),
            }
        )

    try:
        recorded_at_iso, recorded_hour = parse_recorded_at(recorded_at)
    except AudioValidationError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    recording_id = generate_recording_id("rec")
    audio_path: Optional[Path] = None
    spec_path: Optional[Path] = None

    try:
        raw_bytes = await file.read()
        y, sr, duration_sec, audio_path = save_uploaded_audio(
            raw_bytes, file.filename or "", recording_id
        )
        prediction = svc.predict(
            y=y,
            model_type=model_type,
            zone_type=resolved_zone,
            threshold_override_db=threshold_override,
        )
        spec_path = render_spectrogram_png(
            y=y,
            recording_id=recording_id,
            sr=sr,
            title=f"Mel-Spektrogram: {resolved_loc_name} ({prediction['predicted_label_id']})",
        )
    except AudioValidationError as exc:
        safe_delete_upload_file(audio_path)
        safe_delete_upload_file(spec_path)
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except ValueError as exc:
        safe_delete_upload_file(audio_path)
        safe_delete_upload_file(spec_path)
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except ModelNotReadyError as exc:
        safe_delete_upload_file(audio_path)
        safe_delete_upload_file(spec_path)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)
        ) from exc

    doc = {
        "recording_id": recording_id,
        "filename": audio_path.name,
        "original_filename": file.filename or audio_path.name,
        "audio_path": str(audio_path),
        "spectrogram_path": str(spec_path),
        "location_id": cleaned_loc_id,
        "location_name": resolved_loc_name,
        "zone_type": resolved_zone,
        "zone_label_id": ZONE_LABELS_ID[resolved_zone],
        "recorded_at": recorded_at_iso,
        "recorded_hour": recorded_hour,
        "duration_sec": duration_sec,
        "sample_rate": sr,
        "audio_url": f"/api/v1/recordings/{recording_id}/audio",
        "spectrogram_url": f"/api/v1/recordings/{recording_id}/spectrogram",
        "source_type": "upload",
        "true_class": None,
        "created_at": utc_now_iso(),
        **prediction,
    }
    db.recordings.insert_one(doc)
    return _to_recording_detail(doc)


@router.get("/recordings", response_model=RecordingListResponse)
def list_recordings(
    location_id: Optional[str] = Query(default=None),
    zone_type: Optional[str] = Query(default=None),
    status_filter: Optional[str] = Query(default=None, alias="status"),
    predicted_class: Optional[str] = Query(default=None),
    limit: int = Query(default=50, ge=1, le=500),
    skip: int = Query(default=0, ge=0),
) -> RecordingListResponse:
    """List analyzed recordings with optional filtering and pagination."""
    db = get_db_manager()
    query: dict[str, Any] = {}

    if location_id:
        query["location_id"] = slugify_location_id(location_id)
    if zone_type:
        try:
            query["zone_type"] = normalize_zone_type(zone_type)
        except ValueError as exc:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    if status_filter:
        norm_status = status_filter.strip().lower()
        if norm_status not in {"normal", "bising"}:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Parameter 'status' harus bernilai 'normal' atau 'bising'.",
            )
        query["status"] = norm_status
    if predicted_class:
        norm_cls = predicted_class.strip().lower()
        if norm_cls not in CLASS_NAMES:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"predicted_class '{predicted_class}' tidak valid.",
            )
        query["predicted_class"] = norm_cls

    total = db.recordings.count_documents(query)
    cursor = (
        db.recordings.find(query, {"_id": 0})
        .sort([("recorded_at", -1), ("created_at", -1)])
        .skip(skip)
        .limit(limit)
    )
    items = [_to_recording_detail(doc) for doc in cursor]
    return RecordingListResponse(items=items, total=total, limit=limit, skip=skip)


@router.get("/recordings/{recording_id}", response_model=RecordingDetail)
def get_recording(recording_id: str) -> RecordingDetail:
    """Fetch a single recording's metadata and analysis output."""
    db = get_db_manager()
    doc = db.recordings.find_one({"recording_id": recording_id}, {"_id": 0})
    if doc is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Rekaman '{recording_id}' tidak ditemukan.",
        )
    return _to_recording_detail(doc)


@router.delete("/recordings/{recording_id}", response_model=DeleteRecordingResponse)
def delete_recording(recording_id: str) -> DeleteRecordingResponse:
    """Delete a recording record and clean up its uploaded audio/spectrogram files."""
    db = get_db_manager()
    doc = db.recordings.find_one({"recording_id": recording_id})
    if doc is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Rekaman '{recording_id}' tidak ditemukan.",
        )

    db.recordings.delete_one({"recording_id": recording_id})
    safe_delete_upload_file(doc.get("audio_path"))
    safe_delete_upload_file(doc.get("spectrogram_path"))
    return DeleteRecordingResponse(deleted=True, recording_id=recording_id)


@router.get("/recordings/{recording_id}/audio")
def get_recording_audio(recording_id: str) -> FileResponse:
    """Serve normalized WAV audio file for HTML5 playback."""
    db = get_db_manager()
    doc = db.recordings.find_one({"recording_id": recording_id}, {"_id": 0})
    if doc is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Rekaman '{recording_id}' tidak ditemukan.",
        )
    audio_path = Path(doc.get("audio_path", ""))
    if not audio_path.exists():
        fallback_path = audio_utils.AUDIO_UPLOADS_DIR / (doc.get("filename") or f"{recording_id}.wav")
        if fallback_path.exists():
            audio_path = fallback_path
    if not audio_path.exists():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"File audio untuk '{recording_id}' tidak ditemukan di server.",
        )
    return FileResponse(
        path=str(audio_path),
        media_type="audio/wav",
        filename=doc.get("filename") or f"{recording_id}.wav",
    )


@router.get("/recordings/{recording_id}/spectrogram")
def get_recording_spectrogram(recording_id: str) -> FileResponse:
    """Serve Mel-Spectrogram PNG image for a recording."""
    db = get_db_manager()
    doc = db.recordings.find_one({"recording_id": recording_id}, {"_id": 0})
    if doc is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Rekaman '{recording_id}' tidak ditemukan.",
        )
    spec_path = Path(doc.get("spectrogram_path", ""))
    if not spec_path.exists():
        fallback_spec = audio_utils.SPECTROGRAM_UPLOADS_DIR / f"{recording_id}.png"
        if fallback_spec.exists():
            spec_path = fallback_spec
    if not spec_path.exists():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Gambar spektrogram untuk '{recording_id}' tidak ditemukan.",
        )
    return FileResponse(
        path=str(spec_path),
        media_type="image/png",
        filename=f"{recording_id}.png",
    )


@router.get("/dashboard/summary", response_model=DashboardSummaryResponse)
def get_dashboard_summary(
    zone_type: Optional[str] = Query(default=None, description="Optional zone filter"),
) -> DashboardSummaryResponse:
    """Return global/zone KPIs, per-location peak-hour & dominant-source cards, 24h curve, and source breakdown."""
    db = get_db_manager()
    norm_zone: Optional[str] = None
    if zone_type:
        try:
            norm_zone = normalize_zone_type(zone_type)
        except ValueError as exc:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    match_filter: dict[str, Any] = {"zone_type": norm_zone} if norm_zone else {}

    loc_docs = list(db.locations.find(match_filter, {"_id": 0}).sort("location_name", 1))
    location_cards = [_build_location_summary_card(db, loc_doc) for loc_doc in loc_docs]

    overall = db.aggregate_overall_metrics(match_filter)
    peak = db.aggregate_peak_hour(match_filter)
    sources = db.aggregate_source_breakdown(match_filter)
    threshold_db = get_noise_threshold_db(norm_zone)
    hourly_curve = db.aggregate_hourly_curve(match_filter, threshold_db=threshold_db)

    total_rec = overall["total_recordings"]
    bising_count = overall["bising_count"]
    bising_ratio = round((bising_count / total_rec) * 100.0, 2) if total_rec > 0 else 0.0
    peak_hour = int(peak["_id"]) if peak and peak.get("_id") is not None else None
    peak_avg = round(float(peak["avg_db"]), 2) if peak and peak.get("avg_db") is not None else None
    dom = sources[0] if sources else None

    kpis = DashboardKpis(
        total_recordings=total_rec,
        total_locations=len(loc_docs),
        bising_count=bising_count,
        normal_count=overall["normal_count"],
        bising_ratio_pct=bising_ratio,
        avg_db_spl=overall["avg_db_spl"],
        max_db_spl=overall["max_db_spl"],
        peak_hour=peak_hour,
        peak_hour_label=_format_hour_label(peak_hour),
        peak_hour_avg_db=peak_avg,
        dominant_source=dom["class_name"] if dom else None,
        dominant_source_label_id=dom["label_id"] if dom else None,
        dominant_source_count=int(dom["count"]) if dom else 0,
    )

    return DashboardSummaryResponse(
        zone_filter=norm_zone,
        kpis=kpis,
        locations=location_cards,
        hourly_curve=hourly_curve,
        source_breakdown=sources,
    )


@router.get("/dashboard/location/{location_id}", response_model=DashboardLocationResponse)
def get_dashboard_location(location_id: str) -> DashboardLocationResponse:
    """Return 24h noise analytics, peak hour, dominant source, and bising alerts for a location."""
    db = get_db_manager()
    cleaned_id = slugify_location_id(location_id)
    loc_doc = db.locations.find_one({"location_id": cleaned_id}, {"_id": 0})
    if loc_doc is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Lokasi '{location_id}' tidak ditemukan.",
        )

    loc_response = LocationResponse.model_validate(loc_doc)
    summary_card = _build_location_summary_card(db, loc_doc)
    match_filter = {"location_id": cleaned_id}
    hourly_curve = db.aggregate_hourly_curve(
        match_filter, threshold_db=loc_response.noise_threshold_db
    )
    source_dist = db.aggregate_source_breakdown(match_filter)
    status_counts = StatusCounts(
        normal=summary_card.normal_count,
        bising=summary_card.bising_count,
    )

    alert_cursor = (
        db.recordings.find({"location_id": cleaned_id, "status": "bising"}, {"_id": 0})
        .sort([("recorded_at", -1), ("db_spl_avg", -1)])
        .limit(10)
    )
    recent_alerts = [_to_recording_detail(doc) for doc in alert_cursor]

    return DashboardLocationResponse(
        location=loc_response,
        summary=summary_card,
        hourly_curve=hourly_curve,
        source_distribution=source_dist,
        status_counts=status_counts,
        recent_bising_alerts=recent_alerts,
    )


@router.get("/models/metrics", response_model=ModelMetricsResponse)
def get_models_metrics() -> ModelMetricsResponse:
    """Return RF vs SVM vs 2D-CNN benchmark metrics from model_evaluations collection."""
    db = get_db_manager()
    payload = db.get_model_evaluations_payload()
    return ModelMetricsResponse.model_validate(payload)
