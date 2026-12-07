"""Train and Fold-8-tune classical ML models (Random Forest & RBF SVM) on 244-dim MFCC features."""

from __future__ import annotations

import json
import time
from itertools import product

import joblib
import numpy as np
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import accuracy_score, f1_score
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.svm import SVC
from tqdm import tqdm

from ml.config import (
    METRICS_DIR,
    RANDOM_SEED,
    RF_MODEL_PATH,
    SAMPLE_RATE,
    SVM_MODEL_PATH,
    TEST_FOLDS,
    TRAIN_FOLDS,
    VAL_FOLDS,
    ensure_output_dirs,
)
from ml.features import extract_mfcc_features, load_audio, load_us8k_metadata


def extract_mfcc_dataset(df) -> tuple[np.ndarray, np.ndarray]:
    """Extract (N, 244) MFCC feature matrix and integer labels for a metadata DataFrame."""
    features: list[np.ndarray] = []
    labels: list[int] = []
    for _, row in tqdm(df.iterrows(), total=len(df), desc="Extracting MFCC", leave=False):
        y, _ = load_audio(row["audio_path"], sr=SAMPLE_RATE, mono=True)
        feat = extract_mfcc_features(y, sr=SAMPLE_RATE)
        features.append(feat)
        labels.append(int(row["classID"]))
    return np.stack(features, axis=0).astype(np.float32), np.asarray(labels, dtype=np.int64)


def tune_random_forest(
    X_train: np.ndarray,
    y_train: np.ndarray,
    X_val: np.ndarray,
    y_val: np.ndarray,
) -> tuple[RandomForestClassifier, dict, float, dict]:
    """Tune RandomForestClassifier on Fold 8 validation Macro-F1."""
    param_grid = {
        "n_estimators": [200, 400],
        "max_depth": [None, 20, 30],
        "min_samples_leaf": [1, 2],
        "max_features": ["sqrt", 0.25],
    }
    keys = list(param_grid.keys())
    best_score = -1.0
    best_params: dict = {}

    tune_start = time.perf_counter()
    for values in product(*(param_grid[k] for k in keys)):
        params = dict(zip(keys, values))
        clf = RandomForestClassifier(
            class_weight="balanced",
            random_state=RANDOM_SEED,
            n_jobs=-1,
            **params,
        )
        clf.fit(X_train, y_train)
        val_pred = clf.predict(X_val)
        macro_f1 = float(f1_score(y_val, val_pred, average="macro"))
        if macro_f1 > best_score:
            best_score = macro_f1
            best_params = params
    tuning_time_sec = time.perf_counter() - tune_start

    # Refit best configuration to measure exact clean training time
    fit_start = time.perf_counter()
    best_model = RandomForestClassifier(
        class_weight="balanced",
        random_state=RANDOM_SEED,
        n_jobs=-1,
        **best_params,
    )
    best_model.fit(X_train, y_train)
    train_time_sec = time.perf_counter() - fit_start

    val_pred = best_model.predict(X_val)
    val_metrics = {
        "val_accuracy": float(accuracy_score(y_val, val_pred)),
        "val_macro_f1": float(f1_score(y_val, val_pred, average="macro")),
        "tuning_time_sec": float(tuning_time_sec),
    }
    return best_model, best_params, float(train_time_sec), val_metrics


def tune_svm_rbf(
    X_train: np.ndarray,
    y_train: np.ndarray,
    X_val: np.ndarray,
    y_val: np.ndarray,
) -> tuple[Pipeline, dict, float, dict]:
    """Tune StandardScaler + RBF SVC on Fold 8 validation Macro-F1."""
    param_grid = {
        "C": [1.0, 3.0, 10.0, 30.0],
        "gamma": ["scale", 0.01, 0.003, 0.001],
    }
    keys = list(param_grid.keys())
    best_score = -1.0
    best_params: dict = {}

    tune_start = time.perf_counter()
    for values in product(*(param_grid[k] for k in keys)):
        params = dict(zip(keys, values))
        pipe = Pipeline(
            [
                ("scaler", StandardScaler()),
                (
                    "svc",
                    SVC(
                        kernel="rbf",
                        probability=True,
                        class_weight="balanced",
                        random_state=RANDOM_SEED,
                        C=params["C"],
                        gamma=params["gamma"],
                    ),
                ),
            ]
        )
        pipe.fit(X_train, y_train)
        val_pred = pipe.predict(X_val)
        macro_f1 = float(f1_score(y_val, val_pred, average="macro"))
        if macro_f1 > best_score:
            best_score = macro_f1
            best_params = params
    tuning_time_sec = time.perf_counter() - tune_start

    fit_start = time.perf_counter()
    best_pipe = Pipeline(
        [
            ("scaler", StandardScaler()),
            (
                "svc",
                SVC(
                    kernel="rbf",
                    probability=True,
                    class_weight="balanced",
                    random_state=RANDOM_SEED,
                    C=best_params["C"],
                    gamma=best_params["gamma"],
                ),
            ),
        ]
    )
    best_pipe.fit(X_train, y_train)
    train_time_sec = time.perf_counter() - fit_start

    val_pred = best_pipe.predict(X_val)
    val_metrics = {
        "val_accuracy": float(accuracy_score(y_val, val_pred)),
        "val_macro_f1": float(f1_score(y_val, val_pred, average="macro")),
        "tuning_time_sec": float(tuning_time_sec),
    }
    return best_pipe, best_params, float(train_time_sec), val_metrics


def train_classical_models() -> dict:
    """Train Random Forest and SVM (RBF) using strict fold splits (1..7 train, 8 val)."""
    ensure_output_dirs()
    df = load_us8k_metadata()

    train_df = df[df["fold"].isin(TRAIN_FOLDS)].reset_index(drop=True)
    val_df = df[df["fold"].isin(VAL_FOLDS)].reset_index(drop=True)
    test_df = df[df["fold"].isin(TEST_FOLDS)].reset_index(drop=True)

    print(
        f"[Classical] Fold split counts -> train={len(train_df)}, val={len(val_df)}, test={len(test_df)}"
    )

    feat_start = time.perf_counter()
    X_train, y_train = extract_mfcc_dataset(train_df)
    X_val, y_val = extract_mfcc_dataset(val_df)
    feat_time_sec = time.perf_counter() - feat_start
    print(f"[Classical] Extracted MFCC features in {feat_time_sec:.2f}s (dim={X_train.shape[1]})")

    rf_model, rf_params, rf_time, rf_val = tune_random_forest(X_train, y_train, X_val, y_val)
    joblib.dump(rf_model, RF_MODEL_PATH)
    print(
        f"[Classical] Saved RF -> {RF_MODEL_PATH} | params={rf_params} | "
        f"val_acc={rf_val['val_accuracy']:.4f} | val_macro_f1={rf_val['val_macro_f1']:.4f} | "
        f"train_time={rf_time:.2f}s"
    )

    svm_model, svm_params, svm_time, svm_val = tune_svm_rbf(X_train, y_train, X_val, y_val)
    joblib.dump(svm_model, SVM_MODEL_PATH)
    print(
        f"[Classical] Saved SVM -> {SVM_MODEL_PATH} | params={svm_params} | "
        f"val_acc={svm_val['val_accuracy']:.4f} | val_macro_f1={svm_val['val_macro_f1']:.4f} | "
        f"train_time={svm_time:.2f}s"
    )

    summary = {
        "feature_extraction_time_sec": float(feat_time_sec),
        "train_samples": int(len(train_df)),
        "val_samples": int(len(val_df)),
        "test_samples": int(len(test_df)),
        "rf": {
            "model_path": str(RF_MODEL_PATH),
            "best_params": rf_params,
            "train_time_sec": rf_time,
            **rf_val,
        },
        "svm": {
            "model_path": str(SVM_MODEL_PATH),
            "best_params": svm_params,
            "train_time_sec": svm_time,
            **svm_val,
        },
    }
    summary_path = METRICS_DIR / "classical_training_summary.json"
    with open(summary_path, "w", encoding="utf-8") as f:
        json.dump(summary, f, indent=2)
    return summary


if __name__ == "__main__":
    train_classical_models()
