"""Thread-safe model loader and sliding-window inference service reusing ml.* contracts."""

from __future__ import annotations

import threading
from pathlib import Path
from typing import Any, Optional

import joblib
import numpy as np

from ml.config import (
    CLASS_LABELS_ID,
    CLASS_NAMES,
    CNN_MODEL_PATH,
    ID_TO_CLASS,
    ID_TO_LABEL_ID,
    RF_MODEL_PATH,
    SAMPLE_RATE,
    SVM_MODEL_PATH,
)
from ml.features import estimate_noise_level, extract_sliding_window_features
from ml.train_cnn import load_cnn_model, predict_cnn_probs
from backend.app.schemas import VALID_MODEL_TYPES


class ModelNotReadyError(RuntimeError):
    """Raised when inference is requested for a model artifact not yet trained/available."""


class ModelInferenceService:
    """Loads RF, SVM, and 2D-CNN checkpoints and runs sliding-window inference."""

    def __init__(self) -> None:
        self._lock = threading.RLock()
        self._cnn_model: Any = None
        self._cnn_device: Any = None
        self._rf_model: Any = None
        self._svm_model: Any = None
        self._mtimes: dict[str, int] = {}

    def _file_mtime(self, path: Path) -> int:
        return path.stat().st_mtime_ns if path.exists() else -1

    def _ensure_cnn_loaded(self) -> Any:
        with self._lock:
            mtime = self._file_mtime(CNN_MODEL_PATH)
            if mtime < 0:
                raise ModelNotReadyError(
                    f"Model CNN belum tersedia di '{CNN_MODEL_PATH}'. Jalankan training ML terlebih dahulu."
                )
            if self._cnn_model is None or self._mtimes.get("cnn", -1) != mtime:
                model, _, device = load_cnn_model(CNN_MODEL_PATH)
                self._cnn_model = model
                self._cnn_device = device
                self._mtimes["cnn"] = mtime
            return self._cnn_model

    def _ensure_sklearn_loaded(self, key: str, path: Path, attr_name: str) -> Any:
        with self._lock:
            mtime = self._file_mtime(path)
            if mtime < 0:
                raise ModelNotReadyError(
                    f"Model {key.upper()} belum tersedia di '{path}'. Jalankan training ML terlebih dahulu."
                )
            current = getattr(self, attr_name)
            if current is None or self._mtimes.get(key, -1) != mtime:
                loaded = joblib.load(path)
                setattr(self, attr_name, loaded)
                self._mtimes[key] = mtime
            return getattr(self, attr_name)

    def load_available_models(self) -> dict[str, bool]:
        """Attempt to preload any trained model artifacts currently on disk."""
        status: dict[str, bool] = {}
        loaders = (
            ("cnn", self._ensure_cnn_loaded),
            ("svm", lambda: self._ensure_sklearn_loaded("svm", SVM_MODEL_PATH, "_svm_model")),
            ("rf", lambda: self._ensure_sklearn_loaded("rf", RF_MODEL_PATH, "_rf_model")),
        )
        for name, loader in loaders:
            try:
                loader()
                status[name] = True
            except Exception:
                status[name] = False
        return status

    def models_loaded_status(self) -> dict[str, bool]:
        """Return whether each model artifact is loaded or available on disk."""
        return {
            "cnn": self._cnn_model is not None or CNN_MODEL_PATH.exists(),
            "svm": self._svm_model is not None or SVM_MODEL_PATH.exists(),
            "rf": self._rf_model is not None or RF_MODEL_PATH.exists(),
        }

    def predict(
        self,
        y: np.ndarray,
        model_type: str = "cnn",
        zone_type: str = "pasar",
        threshold_override_db: Optional[float] = None,
    ) -> dict[str, Any]:
        """Classify audio waveform and compute IEC 61672-1 A-weighted dB(A) SPL."""
        chosen = model_type.strip().lower()
        if chosen not in VALID_MODEL_TYPES:
            raise ValueError(
                f"model_type '{model_type}' tidak valid. Pilihan: {', '.join(VALID_MODEL_TYPES)}."
            )

        mfcc_batch, mel_batch = extract_sliding_window_features(y, sr=SAMPLE_RATE)

        if chosen == "cnn":
            cnn_model = self._ensure_cnn_loaded()
            win_probs = predict_cnn_probs(cnn_model, mel_batch, device=self._cnn_device)
        elif chosen == "svm":
            svm_model = self._ensure_sklearn_loaded("svm", SVM_MODEL_PATH, "_svm_model")
            win_probs = np.asarray(svm_model.predict_proba(mfcc_batch), dtype=np.float64)
        else:
            rf_model = self._ensure_sklearn_loaded("rf", RF_MODEL_PATH, "_rf_model")
            win_probs = np.asarray(rf_model.predict_proba(mfcc_batch), dtype=np.float64)

        avg_probs = np.mean(win_probs, axis=0)
        prob_sum = float(np.sum(avg_probs))
        if prob_sum > 0.0:
            avg_probs = avg_probs / prob_sum

        pred_id = int(np.argmax(avg_probs))
        pred_class = ID_TO_CLASS[pred_id]
        pred_label_id = ID_TO_LABEL_ID[pred_id]
        confidence = round(float(avg_probs[pred_id]), 6)

        probabilities = {
            CLASS_NAMES[idx]: round(float(avg_probs[idx]), 6)
            for idx in range(len(CLASS_NAMES))
        }

        spl = estimate_noise_level(y, sr=SAMPLE_RATE, zone_type=zone_type)
        db_spl_avg = round(float(spl["db_spl_avg"]), 2)
        db_spl_peak = round(float(spl["db_spl_peak"]), 2)
        threshold = (
            round(float(threshold_override_db), 2)
            if threshold_override_db is not None
            else round(float(spl["noise_threshold_db"]), 2)
        )
        status = "bising" if db_spl_avg > threshold else "normal"
        exceedance_db = round(db_spl_avg - threshold, 2)

        return {
            "model_type": chosen,
            "predicted_class": pred_class,
            "predicted_class_id": pred_id,
            "predicted_label_id": pred_label_id,
            "confidence": confidence,
            "probabilities": probabilities,
            "db_spl_avg": db_spl_avg,
            "db_spl_peak": db_spl_peak,
            "noise_threshold_db": threshold,
            "exceedance_db": exceedance_db,
            "status": status,
        }


_inference_lock = threading.RLock()
_inference_service: Optional[ModelInferenceService] = None


def get_inference_service() -> ModelInferenceService:
    """Return process-wide ModelInferenceService singleton."""
    global _inference_service
    with _inference_lock:
        if _inference_service is None:
            _inference_service = ModelInferenceService()
        return _inference_service
