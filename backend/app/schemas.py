"""Pydantic v2 request and response schemas for SiBising Kota REST API."""

from __future__ import annotations

from typing import Any, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator


ZoneType = Literal["pasar", "terminal", "kawasan_wisata"]
ModelType = Literal["cnn", "svm", "rf"]
NoiseStatus = Literal["normal", "bising"]

VALID_ZONE_TYPES: tuple[str, ...] = ("pasar", "terminal", "kawasan_wisata")
VALID_MODEL_TYPES: tuple[str, ...] = ("cnn", "svm", "rf")

KEPMENLH_CATEGORY_MAP: dict[str, str] = {
    "pasar": "Perdagangan dan Jasa",
    "terminal": "Perdagangan dan Jasa (Terminal Transportasi)",
    "kawasan_wisata": "Rekreasi",
}


def normalize_zone_type(value: str) -> str:
    """Normalize and validate zone_type values."""
    cleaned = value.strip().lower().replace("-", "_").replace(" ", "_")
    if cleaned == "wisata":
        cleaned = "kawasan_wisata"
    if cleaned not in VALID_ZONE_TYPES:
        raise ValueError(
            f"zone_type '{value}' tidak valid. Pilihan: {', '.join(VALID_ZONE_TYPES)}"
        )
    return cleaned


class HealthResponse(BaseModel):
    """Health check response schema."""

    status: str = "ok"
    app_name: str = "SiBising Kota API"
    version: str = "1.0.0"
    db_backend: str
    db_connected: bool
    models_loaded: dict[str, bool]
    locations_count: int
    recordings_count: int
    timestamp: str


class LocationCreate(BaseModel):
    """Payload to register a new monitoring location."""

    location_id: Optional[str] = Field(
        default=None,
        description="Slug identifier unik lokasi (otomatis dibuat dari location_name jika kosong).",
    )
    location_name: str = Field(..., min_length=2, max_length=120)
    zone_type: str = Field(..., description="pasar | terminal | kawasan_wisata")
    noise_threshold_db: Optional[float] = Field(
        default=None,
        ge=30.0,
        le=120.0,
        description="Ambang batas Baku Tingkat Kebisingan KepmenLH No. 48/1996 dB(A).",
    )
    description: Optional[str] = Field(default=None, max_length=500)
    latitude: Optional[float] = Field(default=None, ge=-90.0, le=90.0)
    longitude: Optional[float] = Field(default=None, ge=-180.0, le=180.0)

    @field_validator("zone_type")
    @classmethod
    def validate_zone_type(cls, value: str) -> str:
        return normalize_zone_type(value)


class LocationResponse(BaseModel):
    """Location document returned by API."""

    model_config = ConfigDict(extra="ignore")

    location_id: str
    location_name: str
    zone_type: str
    zone_label_id: str
    kepmenlh_category: str
    noise_threshold_db: float
    description: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    created_at: str


class LocationListResponse(BaseModel):
    """Paginated/listed locations response."""

    items: list[LocationResponse]
    total: int


class RecordingDetail(BaseModel):
    """Analyzed audio recording metadata, acoustic SPL, and classification result."""

    model_config = ConfigDict(extra="ignore")

    recording_id: str
    filename: str
    original_filename: str
    location_id: str
    location_name: str
    zone_type: str
    zone_label_id: str
    recorded_at: str
    recorded_hour: int = Field(..., ge=0, le=23)
    duration_sec: float = Field(..., gt=0.0)
    sample_rate: int = Field(..., gt=0)
    model_type: str
    predicted_class: str
    predicted_class_id: int = Field(..., ge=0, le=5)
    predicted_label_id: str
    confidence: float = Field(..., ge=0.0, le=1.0)
    probabilities: dict[str, float]
    db_spl_avg: float
    db_spl_peak: float
    noise_threshold_db: float
    exceedance_db: float
    status: NoiseStatus
    audio_url: str
    spectrogram_url: str
    source_type: str = "upload"
    true_class: Optional[str] = None
    created_at: str


class RecordingListResponse(BaseModel):
    """Filtered recording list response."""

    items: list[RecordingDetail]
    total: int
    limit: int
    skip: int


class DeleteRecordingResponse(BaseModel):
    """Delete recording confirmation."""

    deleted: bool
    recording_id: str


class HourlyPoint(BaseModel):
    """Single 24-hour bucket aggregation point."""

    hour: int = Field(..., ge=0, le=23)
    hour_label: str
    avg_db_spl: Optional[float] = None
    max_db_spl: Optional[float] = None
    recordings_count: int = 0
    bising_count: int = 0
    threshold_db: float = 70.0


class SourceStat(BaseModel):
    """Aggregated noise source class statistics."""

    class_name: str
    label_id: str
    count: int
    percentage: float
    avg_db_spl: float


class LocationSummaryCard(BaseModel):
    """Per-location KPI and peak/dominant summary card."""

    location_id: str
    location_name: str
    zone_type: str
    zone_label_id: str
    noise_threshold_db: float
    total_recordings: int
    bising_count: int
    normal_count: int
    avg_db_spl: Optional[float] = None
    max_db_spl: Optional[float] = None
    peak_hour: Optional[int] = None
    peak_hour_label: Optional[str] = None
    peak_hour_avg_db: Optional[float] = None
    dominant_source: Optional[str] = None
    dominant_source_label_id: Optional[str] = None
    dominant_source_count: int = 0
    status_summary: str


class DashboardKpis(BaseModel):
    """Top-level dashboard KPI summary."""

    total_recordings: int
    total_locations: int
    bising_count: int
    normal_count: int
    bising_ratio_pct: float
    avg_db_spl: Optional[float] = None
    max_db_spl: Optional[float] = None
    peak_hour: Optional[int] = None
    peak_hour_label: Optional[str] = None
    peak_hour_avg_db: Optional[float] = None
    dominant_source: Optional[str] = None
    dominant_source_label_id: Optional[str] = None
    dominant_source_count: int = 0


class DashboardSummaryResponse(BaseModel):
    """Response schema for GET /api/v1/dashboard/summary."""

    zone_filter: Optional[str] = None
    kpis: DashboardKpis
    locations: list[LocationSummaryCard]
    hourly_curve: list[HourlyPoint]
    source_breakdown: list[SourceStat]


class StatusCounts(BaseModel):
    """Normal vs bising recording counts."""

    normal: int
    bising: int


class DashboardLocationResponse(BaseModel):
    """Response schema for GET /api/v1/dashboard/location/{location_id}."""

    location: LocationResponse
    summary: LocationSummaryCard
    hourly_curve: list[HourlyPoint]
    source_distribution: list[SourceStat]
    status_counts: StatusCounts
    recent_bising_alerts: list[RecordingDetail]


class ModelMetricsResponse(BaseModel):
    """Response schema for GET /api/v1/models/metrics."""

    model_config = ConfigDict(extra="allow")

    active_model: str = "cnn"
    best_model: Optional[str] = None
    dataset_info: dict[str, Any] = Field(default_factory=dict)
    models: dict[str, Any] = Field(default_factory=dict)
    comparison_table: list[dict[str, Any]] = Field(default_factory=list)
    updated_at: Optional[str] = None
