"""Shared configuration, paths, labels, and signal-processing contracts for urban noise ML."""

from __future__ import annotations

from pathlib import Path

# ---------------------------------------------------------------------------
# Project Directory Layout
# ---------------------------------------------------------------------------
ROOT_DIR: Path = Path(__file__).resolve().parent.parent

DATA_DIR: Path = ROOT_DIR / "data"
US8K_DIR: Path = DATA_DIR / "urbansound8k"
US8K_AUDIO_DIR: Path = US8K_DIR / "audio"
US8K_METADATA_PATH: Path = US8K_DIR / "metadata_6class.csv"

FIELD_DIR: Path = DATA_DIR / "field_recordings"
FIELD_AUDIO_DIR: Path = FIELD_DIR / "audio"
FIELD_METADATA_PATH: Path = FIELD_DIR / "metadata_field.csv"
SOURCES_MANIFEST_PATH: Path = DATA_DIR / "sources_manifest.json"

MODELS_DIR: Path = ROOT_DIR / "models"
RF_MODEL_PATH: Path = MODELS_DIR / "rf_mfcc.joblib"
SVM_MODEL_PATH: Path = MODELS_DIR / "svm_mfcc.joblib"
CNN_MODEL_PATH: Path = MODELS_DIR / "cnn_melspec.pt"
LABEL_MAP_PATH: Path = MODELS_DIR / "label_map.json"

REPORTS_DIR: Path = ROOT_DIR / "reports"
METRICS_DIR: Path = REPORTS_DIR / "metrics"
FIGURES_DIR: Path = REPORTS_DIR / "figures"
MODEL_COMPARISON_PATH: Path = METRICS_DIR / "model_comparison.json"

NOTEBOOKS_DIR: Path = ROOT_DIR / "notebooks"
DELIVERABLES_DIR: Path = ROOT_DIR / "deliverables"
NOTEBOOK_PATH: Path = NOTEBOOKS_DIR / "Klasifikasi_Kebisingan_Kota_Colab.ipynb"
DELIVERABLE_NOTEBOOK_PATH: Path = DELIVERABLES_DIR / "Klasifikasi_Kebisingan_Kota_Colab.ipynb"

# ---------------------------------------------------------------------------
# 6-Class Taxonomy Contract (IDs 0..5)
# ---------------------------------------------------------------------------
CLASS_NAMES: list[str] = [
    "car_horn",
    "siren",
    "engine_idling",
    "street_music",
    "jackhammer",
    "children_playing",
]

CLASS_TO_ID: dict[str, int] = {name: idx for idx, name in enumerate(CLASS_NAMES)}
ID_TO_CLASS: dict[int, str] = {idx: name for idx, name in enumerate(CLASS_NAMES)}

CLASS_LABELS_ID: dict[str, str] = {
    "car_horn": "Klakson Kendaraan",
    "siren": "Sirene Darurat",
    "engine_idling": "Mesin Kendaraan",
    "street_music": "Musik Jalanan",
    "jackhammer": "Alat Berat / Konstruksi",
    "children_playing": "Keramaian / Pengunjung",
}

ID_TO_LABEL_ID: dict[int, str] = {
    idx: CLASS_LABELS_ID[name] for idx, name in ID_TO_CLASS.items()
}

# Original UrbanSound8K classID (0-9) -> project 6-class ID (0-5)
US8K_ORIG_ID_TO_PROJECT_ID: dict[int, int] = {
    1: 0,  # car_horn
    8: 1,  # siren
    5: 2,  # engine_idling
    9: 3,  # street_music
    7: 4,  # jackhammer
    2: 5,  # children_playing
}

# ---------------------------------------------------------------------------
# KepmenLH No. 48 Tahun 1996 Baku Tingkat Kebisingan (dB(A))
# ---------------------------------------------------------------------------
KEPMENLH_THRESHOLDS_DB: dict[str, float] = {
    "pasar": 70.0,           # Kawasan Perdagangan dan Jasa
    "terminal": 70.0,        # Terminal / Fasilitas Transportasi Umum
    "kawasan_wisata": 70.0,  # Kawasan Rekreasi / Wisata
}

ZONE_LABELS_ID: dict[str, str] = {
    "pasar": "Pasar",
    "terminal": "Terminal",
    "kawasan_wisata": "Kawasan Wisata",
}

DEFAULT_NOISE_THRESHOLD_DB: float = 70.0

# ---------------------------------------------------------------------------
# Audio Preprocessing & Feature Extraction Contract
# ---------------------------------------------------------------------------
SAMPLE_RATE: int = 22050
WINDOW_SEC: float = 4.0
WINDOW_SAMPLES: int = int(SAMPLE_RATE * WINDOW_SEC)  # 88200
SLIDING_HOP_SEC: float = 1.0
SLIDING_HOP_SAMPLES: int = int(SAMPLE_RATE * SLIDING_HOP_SEC)  # 22050

# MFCC feature vector (244 dimensions)
N_MFCC: int = 40
N_FFT: int = 2048
HOP_LENGTH: int = 512
MFCC_FEATURE_DIM: int = 244  # (40*2)*3 + 4 spectral/energy descriptors

# Mel-Spectrogram tensor (128 x 173)
N_MELS: int = 128
MEL_FMIN: float = 20.0
MEL_FMAX: float = 8000.0
MEL_TIME_FRAMES: int = 173
MEL_SPEC_SHAPE: tuple[int, int] = (N_MELS, MEL_TIME_FRAMES)

# ---------------------------------------------------------------------------
# IEC 61672-1 A-Weighting & SPL Calibration Contract
# ---------------------------------------------------------------------------
CALIBRATION_OFFSET_DB: float = 94.0
DB_SPL_MIN: float = 30.0
DB_SPL_MAX: float = 115.0
A_WEIGHTING_RMS_EPS: float = 1e-10

# ---------------------------------------------------------------------------
# Leak-Free UrbanSound8K Fold Partition
# ---------------------------------------------------------------------------
TRAIN_FOLDS: tuple[int, ...] = (1, 2, 3, 4, 5, 6, 7)
VAL_FOLDS: tuple[int, ...] = (8,)
TEST_FOLDS: tuple[int, ...] = (9, 10)

RANDOM_SEED: int = 42


def get_noise_threshold_db(zone_type: str | None) -> float:
    """Return KepmenLH No. 48/1996 noise threshold in dB(A) for a zone type."""
    if not zone_type:
        return DEFAULT_NOISE_THRESHOLD_DB
    normalized = zone_type.strip().lower()
    return KEPMENLH_THRESHOLDS_DB.get(normalized, DEFAULT_NOISE_THRESHOLD_DB)


def classify_noise_status(db_spl_avg: float, zone_type: str | None = "pasar") -> str:
    """Return 'bising' if Leq dB(A) exceeds KepmenLH threshold, else 'normal'."""
    threshold = get_noise_threshold_db(zone_type)
    return "bising" if float(db_spl_avg) > threshold else "normal"


def ensure_output_dirs() -> None:
    """Create ML output directories if they do not exist."""
    for directory in (MODELS_DIR, METRICS_DIR, FIGURES_DIR, NOTEBOOKS_DIR, DELIVERABLES_DIR):
        directory.mkdir(parents=True, exist_ok=True)
