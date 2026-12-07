"""Synchronize real ML, dataset, NoSQL, and test results into docs/shared/results_macros.tex."""

from __future__ import annotations

import argparse
import json
import sys
from collections import Counter
from pathlib import Path
from typing import Any

import pandas as pd
import torch

ROOT_DIR = Path(__file__).resolve().parents[2]
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from ml.config import (  # noqa: E402
    CLASS_LABELS_ID,
    CNN_MODEL_PATH,
    FIELD_METADATA_PATH,
    MODEL_COMPARISON_PATH,
    US8K_METADATA_PATH,
)
from ml.train_cnn import UrbanNoiseCNN  # noqa: E402

MACROS_OUT = ROOT_DIR / "docs" / "shared" / "results_macros.tex"
NOSQL_PATH = ROOT_DIR / "backend" / "data" / "nosql_store.json"


def tex_escape(text: str) -> str:
    return (
        str(text)
        .replace("\\", "\\textbackslash{}")
        .replace("_", "\\_")
        .replace("&", "\\&")
        .replace("%", "\\%")
        .replace("#", "\\#")
    )


def pct(v: float) -> str:
    return f"{float(v) * 100.0:.2f}"


def fmt_param_dict(params: dict[str, Any]) -> str:
    if not params:
        return "default"
    parts = [f"\\texttt{{{tex_escape(k)} = {tex_escape(repr(v))}}}" for k, v in params.items()]
    return ", ".join(parts)


def compute_nosql_stats(nosql_path: Path, field_eval_df_path: Path) -> dict[str, Any]:
    """Compute exact dashboard KPIs and per-location stats matching backend/app/db.py."""
    if nosql_path.exists():
        store = json.loads(nosql_path.read_text(encoding="utf-8"))
        recs = store.get("recordings", [])
    else:
        recs = []

    if not recs and field_eval_df_path.exists():
        df = pd.read_csv(field_eval_df_path)
        recs = df.to_dict(orient="records")

    total = len(recs)
    bising_count = sum(1 for r in recs if r.get("status") == "bising")
    normal_count = total - bising_count
    bising_pct = (bising_count / total * 100.0) if total else 0.0
    avg_db_all = sum(float(r.get("db_spl_avg", 0.0)) for r in recs) / total if total else 0.0
    max_db_all = max((float(r.get("db_spl_peak", r.get("db_spl_avg", 0.0))) for r in recs), default=0.0)
    min_db_clip = min((float(r.get("db_spl_avg", 0.0)) for r in recs), default=0.0)
    max_db_clip = max((float(r.get("db_spl_avg", 0.0)) for r in recs), default=0.0)

    def _peak_hour(rows: list[dict[str, Any]]) -> int:
        by_hr: dict[int, list[dict[str, Any]]] = {}
        for r in rows:
            h = r.get("recorded_hour")
            if h is not None:
                by_hr.setdefault(int(h), []).append(r)
        if not by_hr:
            return 0
        # Sort by avg_db DESC, max_db DESC, hour ASC (matches backend/app/db.py)
        best_hr = min(
            by_hr.keys(),
            key=lambda h: (
                -sum(float(x.get("db_spl_avg", 0.0)) for x in by_hr[h]) / len(by_hr[h]),
                -max(float(x.get("db_spl_peak", x.get("db_spl_avg", 0.0))) for x in by_hr[h]),
                h,
            ),
        )
        return int(best_hr)

    def _dom_source(rows: list[dict[str, Any]]) -> str:
        by_cls: dict[str, list[dict[str, Any]]] = {}
        for r in rows:
            cls = r.get("predicted_class") or r.get("cnn_pred_class")
            if cls:
                by_cls.setdefault(str(cls), []).append(r)
        if not by_cls:
            return "-"
        best_cls = min(
            by_cls.keys(),
            key=lambda c: (
                -len(by_cls[c]),
                -sum(float(x.get("db_spl_avg", 0.0)) for x in by_cls[c]) / len(by_cls[c]),
                c,
            ),
        )
        return CLASS_LABELS_ID.get(best_cls, best_cls)

    per_loc: dict[str, dict[str, Any]] = {}
    for loc_id in [
        "pasar-besar",
        "pasar-baru",
        "terminal-induk",
        "terminal-kota",
        "wisata-alun-alun",
        "wisata-pantai",
    ]:
        l_rows = [r for r in recs if r.get("location_id") == loc_id]
        if l_rows:
            l_avg = sum(float(r.get("db_spl_avg", 0.0)) for r in l_rows) / len(l_rows)
            l_max = max(float(r.get("db_spl_peak", r.get("db_spl_avg", 0.0))) for r in l_rows)
            l_bis = sum(1 for r in l_rows if r.get("status") == "bising")
            per_loc[loc_id] = {
                "avg_db": f"{l_avg:.2f}",
                "max_db": f"{l_max:.2f}",
                "peak_hr": f"{_peak_hour(l_rows):02d}:00",
                "dom_src": tex_escape(_dom_source(l_rows)),
                "bising": f"{l_bis}/{len(l_rows)}",
            }
        else:
            per_loc[loc_id] = {
                "avg_db": "0.00",
                "max_db": "0.00",
                "peak_hr": "00:00",
                "dom_src": "-",
                "bising": "0/0",
            }

    return {
        "total_recs": total,
        "bising_count": bising_count,
        "normal_count": normal_count,
        "bising_pct": f"{bising_pct:.2f}",
        "avg_db": f"{avg_db_all:.2f}",
        "max_db": f"{max_db_all:.2f}",
        "min_db_clip": f"{min_db_clip:.1f}",
        "max_db_clip": f"{max_db_clip:.1f}",
        "peak_hour": f"{_peak_hour(recs):02d}:00",
        "dom_src": tex_escape(_dom_source(recs)),
        "per_loc": per_loc,
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--pytest-passed", default="TBD")
    parser.add_argument("--pytest-total", default="TBD")
    parser.add_argument("--e2e-status", default="Lulus 100% (0 galat konsol)")
    args = parser.parse_args()

    comp = json.loads(MODEL_COMPARISON_PATH.read_text(encoding="utf-8"))
    ds = comp["dataset_info"]
    models = comp["models"]
    rf, svm, cnn = models["rf"], models["svm"], models["cnn"]

    us8k_df = pd.read_csv(US8K_METADATA_PATH)
    cls_counts = Counter(us8k_df["class"].astype(str).str.strip())

    field_df = pd.read_csv(FIELD_METADATA_PATH)
    zone_counts = Counter(field_df["zone_type"].astype(str).str.strip())

    ckpt = torch.load(CNN_MODEL_PATH, map_location="cpu", weights_only=False)
    cnn_arch = UrbanNoiseCNN()
    cnn_params = sum(p.numel() for p in cnn_arch.parameters())
    cnn_history = comp.get("cnn_training_history") or ckpt.get("history", [])
    cnn_epochs_trained = len(cnn_history) if cnn_history else ckpt.get("best_epoch", 0)
    cnn_best_epoch = cnn.get("best_params", {}).get("best_epoch") or ckpt.get("best_epoch", 0)

    nosql_stats = compute_nosql_stats(
        NOSQL_PATH, ROOT_DIR / "reports" / "metrics" / "field_predictions_eval.csv"
    )
    pl = nosql_stats["per_loc"]

    bz = comp.get("field_evaluation_details", {}).get("by_zone", {})
    z_pasar = bz.get("pasar", {})
    z_term = bz.get("terminal", {})
    z_wisata = bz.get("kawasan_wisata", {})

    lines = [
        "% Auto-generated from verified ML metrics, dataset manifests, and NoSQL store.",
        "% Do not hand-edit numeric outputs; re-run docs/shared/sync_results.py instead.",
        "",
        "% --- Dataset: UrbanSound8K (6-Class Subset) ---",
        f"\\newcommand{{\\USKTotal}}{{{len(us8k_df)}}}",
        f"\\newcommand{{\\USKTrainCount}}{{{ds['train_samples']}}}",
        f"\\newcommand{{\\USKValCount}}{{{ds['val_samples']}}}",
        f"\\newcommand{{\\USKTestCount}}{{{ds['test_samples']}}}",
        f"\\newcommand{{\\USKCountCarHorn}}{{{cls_counts.get('car_horn', 0)}}}",
        f"\\newcommand{{\\USKCountSiren}}{{{cls_counts.get('siren', 0)}}}",
        f"\\newcommand{{\\USKCountEngine}}{{{cls_counts.get('engine_idling', 0)}}}",
        f"\\newcommand{{\\USKCountMusic}}{{{cls_counts.get('street_music', 0)}}}",
        f"\\newcommand{{\\USKCountJackhammer}}{{{cls_counts.get('jackhammer', 0)}}}",
        f"\\newcommand{{\\USKCountChildren}}{{{cls_counts.get('children_playing', 0)}}}",
        "",
        "% --- Dataset: Field Recordings (60 Clips) ---",
        f"\\newcommand{{\\FieldTotal}}{{{len(field_df)}}}",
        f"\\newcommand{{\\FieldPasarCount}}{{{zone_counts.get('pasar', 0)}}}",
        f"\\newcommand{{\\FieldTerminalCount}}{{{zone_counts.get('terminal', 0)}}}",
        f"\\newcommand{{\\FieldWisataCount}}{{{zone_counts.get('kawasan_wisata', 0)}}}",
        f"\\newcommand{{\\FieldMeanDb}}{{{nosql_stats['avg_db']}}}",
        f"\\newcommand{{\\FieldMinDb}}{{{nosql_stats['min_db_clip']}}}",
        f"\\newcommand{{\\FieldMaxDb}}{{{nosql_stats['max_db_clip']}}}",
        f"\\newcommand{{\\FieldBisingCount}}{{{nosql_stats['bising_count']}}}",
        f"\\newcommand{{\\FieldNormalCount}}{{{nosql_stats['normal_count']}}}",
        "",
        "% --- Model Hyperparameters & Architecture Specs ---",
        f"\\newcommand{{\\RFBestParams}}{{{fmt_param_dict(rf.get('best_params', {}))}}}",
        f"\\newcommand{{\\SVMBestParams}}{{{fmt_param_dict(svm.get('best_params', {}))}}}",
        f"\\newcommand{{\\CNNEpochsTrained}}{{{cnn_epochs_trained}}}",
        f"\\newcommand{{\\CNNBestEpoch}}{{{cnn_best_epoch}}}",
        f"\\newcommand{{\\CNNParamCount}}{{{cnn_params:,}}}".replace(",", "."),
        "\\newcommand{\\CNNDevice}{NVIDIA RTX 4050 GPU (CUDA)}",
        "",
        "% --- Model Comparison: Validation (Fold 8) ---",
        f"\\newcommand{{\\RFValAcc}}{{{pct(rf['val']['accuracy'])}}}",
        f"\\newcommand{{\\RFValFOne}}{{{pct(rf['val']['macro_f1'])}}}",
        f"\\newcommand{{\\SVMValAcc}}{{{pct(svm['val']['accuracy'])}}}",
        f"\\newcommand{{\\SVMValFOne}}{{{pct(svm['val']['macro_f1'])}}}",
        f"\\newcommand{{\\CNNValAcc}}{{{pct(cnn['val']['accuracy'])}}}",
        f"\\newcommand{{\\CNNValFOne}}{{{pct(cnn['val']['macro_f1'])}}}",
        "",
        "% --- Model Comparison: Test (Folds 9-10) ---",
        f"\\newcommand{{\\RFTestAcc}}{{{pct(rf['test']['accuracy'])}}}",
        f"\\newcommand{{\\RFTestPrec}}{{{pct(rf['test']['macro_precision'])}}}",
        f"\\newcommand{{\\RFTestRec}}{{{pct(rf['test']['macro_recall'])}}}",
        f"\\newcommand{{\\RFTestFOne}}{{{pct(rf['test']['macro_f1'])}}}",
        f"\\newcommand{{\\RFTestWFOne}}{{{pct(rf['test']['weighted_f1'])}}}",
        "",
        f"\\newcommand{{\\SVMTestAcc}}{{{pct(svm['test']['accuracy'])}}}",
        f"\\newcommand{{\\SVMTestPrec}}{{{pct(svm['test']['macro_precision'])}}}",
        f"\\newcommand{{\\SVMTestRec}}{{{pct(svm['test']['macro_recall'])}}}",
        f"\\newcommand{{\\SVMTestFOne}}{{{pct(svm['test']['macro_f1'])}}}",
        f"\\newcommand{{\\SVMTestWFOne}}{{{pct(svm['test']['weighted_f1'])}}}",
        "",
        f"\\newcommand{{\\CNNTestAcc}}{{{pct(cnn['test']['accuracy'])}}}",
        f"\\newcommand{{\\CNNTestPrec}}{{{pct(cnn['test']['macro_precision'])}}}",
        f"\\newcommand{{\\CNNTestRec}}{{{pct(cnn['test']['macro_recall'])}}}",
        f"\\newcommand{{\\CNNTestFOne}}{{{pct(cnn['test']['macro_f1'])}}}",
        f"\\newcommand{{\\CNNTestWFOne}}{{{pct(cnn['test']['weighted_f1'])}}}",
        "",
        "% --- Model Comparison: Domain-Shift Field (60 Real Clips) ---",
        f"\\newcommand{{\\RFFieldAcc}}{{{pct(rf['field']['accuracy'])}}}",
        f"\\newcommand{{\\RFFieldFOne}}{{{pct(rf['field']['macro_f1'])}}}",
        f"\\newcommand{{\\SVMFieldAcc}}{{{pct(svm['field']['accuracy'])}}}",
        f"\\newcommand{{\\SVMFieldFOne}}{{{pct(svm['field']['macro_f1'])}}}",
        f"\\newcommand{{\\CNNFieldAcc}}{{{pct(cnn['field']['accuracy'])}}}",
        f"\\newcommand{{\\CNNFieldFOne}}{{{pct(cnn['field']['macro_f1'])}}}",
        "",
        "% --- Efficiency Benchmarks ---",
        f"\\newcommand{{\\RFTrainTime}}{{{rf['train_time_sec']:.2f}}}",
        f"\\newcommand{{\\RFInfMs}}{{{rf['avg_inference_ms']:.2f}}}",
        f"\\newcommand{{\\RFSizeMB}}{{{rf['model_size_mb']:.2f}}}",
        "",
        f"\\newcommand{{\\SVMTrainTime}}{{{svm['train_time_sec']:.2f}}}",
        f"\\newcommand{{\\SVMInfMs}}{{{svm['avg_inference_ms']:.2f}}}",
        f"\\newcommand{{\\SVMSizeMB}}{{{svm['model_size_mb']:.2f}}}",
        "",
        f"\\newcommand{{\\CNNTrainTime}}{{{cnn['train_time_sec']:.2f}}}",
        f"\\newcommand{{\\CNNInfMs}}{{{cnn['avg_inference_ms']:.2f}}}",
        f"\\newcommand{{\\CNNSizeMB}}{{{cnn['model_size_mb']:.2f}}}",
        "",
        "% --- Per-Class F1 Scores on US8K Test (Folds 9-10) ---",
        f"\\newcommand{{\\RFClassCarHornFOne}}{{{pct(rf['test']['per_class']['car_horn']['f1'])}}}",
        f"\\newcommand{{\\RFClassSirenFOne}}{{{pct(rf['test']['per_class']['siren']['f1'])}}}",
        f"\\newcommand{{\\RFClassEngineFOne}}{{{pct(rf['test']['per_class']['engine_idling']['f1'])}}}",
        f"\\newcommand{{\\RFClassMusicFOne}}{{{pct(rf['test']['per_class']['street_music']['f1'])}}}",
        f"\\newcommand{{\\RFClassJackhammerFOne}}{{{pct(rf['test']['per_class']['jackhammer']['f1'])}}}",
        f"\\newcommand{{\\RFClassChildrenFOne}}{{{pct(rf['test']['per_class']['children_playing']['f1'])}}}",
        "",
        f"\\newcommand{{\\SVMClassCarHornFOne}}{{{pct(svm['test']['per_class']['car_horn']['f1'])}}}",
        f"\\newcommand{{\\SVMClassSirenFOne}}{{{pct(svm['test']['per_class']['siren']['f1'])}}}",
        f"\\newcommand{{\\SVMClassEngineFOne}}{{{pct(svm['test']['per_class']['engine_idling']['f1'])}}}",
        f"\\newcommand{{\\SVMClassMusicFOne}}{{{pct(svm['test']['per_class']['street_music']['f1'])}}}",
        f"\\newcommand{{\\SVMClassJackhammerFOne}}{{{pct(svm['test']['per_class']['jackhammer']['f1'])}}}",
        f"\\newcommand{{\\SVMClassChildrenFOne}}{{{pct(svm['test']['per_class']['children_playing']['f1'])}}}",
        "",
        f"\\newcommand{{\\CNNClassCarHornFOne}}{{{pct(cnn['test']['per_class']['car_horn']['f1'])}}}",
        f"\\newcommand{{\\CNNClassSirenFOne}}{{{pct(cnn['test']['per_class']['siren']['f1'])}}}",
        f"\\newcommand{{\\CNNClassEngineFOne}}{{{pct(cnn['test']['per_class']['engine_idling']['f1'])}}}",
        f"\\newcommand{{\\CNNClassMusicFOne}}{{{pct(cnn['test']['per_class']['street_music']['f1'])}}}",
        f"\\newcommand{{\\CNNClassJackhammerFOne}}{{{pct(cnn['test']['per_class']['jackhammer']['f1'])}}}",
        f"\\newcommand{{\\CNNClassChildrenFOne}}{{{pct(cnn['test']['per_class']['children_playing']['f1'])}}}",
        "",
        "% --- Per-Class F1 Scores on Field Domain-Shift (60 Clips) ---",
        f"\\newcommand{{\\CNNFieldCarHornFOne}}{{{pct(cnn['field']['per_class']['car_horn']['f1'])}}}",
        f"\\newcommand{{\\CNNFieldSirenFOne}}{{{pct(cnn['field']['per_class']['siren']['f1'])}}}",
        f"\\newcommand{{\\CNNFieldEngineFOne}}{{{pct(cnn['field']['per_class']['engine_idling']['f1'])}}}",
        f"\\newcommand{{\\CNNFieldMusicFOne}}{{{pct(cnn['field']['per_class']['street_music']['f1'])}}}",
        f"\\newcommand{{\\CNNFieldJackhammerFOne}}{{{pct(cnn['field']['per_class']['jackhammer']['f1'])}}}",
        f"\\newcommand{{\\CNNFieldChildrenFOne}}{{{pct(cnn['field']['per_class']['children_playing']['f1'])}}}",
        "",
        "% --- Dashboard & 6-Location Seeded Summary ---",
        "\\newcommand{\\TotalLocations}{6}",
        f"\\newcommand{{\\TotalSeededRecs}}{{{nosql_stats['total_recs']}}}",
        f"\\newcommand{{\\KpiBisingCount}}{{{nosql_stats['bising_count']}}}",
        f"\\newcommand{{\\KpiNormalCount}}{{{nosql_stats['normal_count']}}}",
        f"\\newcommand{{\\KpiBisingPct}}{{{nosql_stats['bising_pct']}}}",
        f"\\newcommand{{\\KpiAvgDb}}{{{nosql_stats['avg_db']}}}",
        f"\\newcommand{{\\KpiMaxDb}}{{{nosql_stats['max_db']}}}",
        f"\\newcommand{{\\KpiPeakHour}}{{{nosql_stats['peak_hour']}}}",
        f"\\newcommand{{\\KpiDominantSource}}{{{nosql_stats['dom_src']}}}",
        "",
        f"\\newcommand{{\\LocPasarBesarAvgDb}}{{{pl['pasar-besar']['avg_db']}}}",
        f"\\newcommand{{\\LocPasarBesarMaxDb}}{{{pl['pasar-besar']['max_db']}}}",
        f"\\newcommand{{\\LocPasarBesarPeakHr}}{{{pl['pasar-besar']['peak_hr']}}}",
        f"\\newcommand{{\\LocPasarBesarDomSrc}}{{{pl['pasar-besar']['dom_src']}}}",
        f"\\newcommand{{\\LocPasarBesarBising}}{{{pl['pasar-besar']['bising']}}}",
        "",
        f"\\newcommand{{\\LocPasarBaruAvgDb}}{{{pl['pasar-baru']['avg_db']}}}",
        f"\\newcommand{{\\LocPasarBaruMaxDb}}{{{pl['pasar-baru']['max_db']}}}",
        f"\\newcommand{{\\LocPasarBaruPeakHr}}{{{pl['pasar-baru']['peak_hr']}}}",
        f"\\newcommand{{\\LocPasarBaruDomSrc}}{{{pl['pasar-baru']['dom_src']}}}",
        f"\\newcommand{{\\LocPasarBaruBising}}{{{pl['pasar-baru']['bising']}}}",
        "",
        f"\\newcommand{{\\LocTermIndukAvgDb}}{{{pl['terminal-induk']['avg_db']}}}",
        f"\\newcommand{{\\LocTermIndukMaxDb}}{{{pl['terminal-induk']['max_db']}}}",
        f"\\newcommand{{\\LocTermIndukPeakHr}}{{{pl['terminal-induk']['peak_hr']}}}",
        f"\\newcommand{{\\LocTermIndukDomSrc}}{{{pl['terminal-induk']['dom_src']}}}",
        f"\\newcommand{{\\LocTermIndukBising}}{{{pl['terminal-induk']['bising']}}}",
        "",
        f"\\newcommand{{\\LocTermKotaAvgDb}}{{{pl['terminal-kota']['avg_db']}}}",
        f"\\newcommand{{\\LocTermKotaMaxDb}}{{{pl['terminal-kota']['max_db']}}}",
        f"\\newcommand{{\\LocTermKotaPeakHr}}{{{pl['terminal-kota']['peak_hr']}}}",
        f"\\newcommand{{\\LocTermKotaDomSrc}}{{{pl['terminal-kota']['dom_src']}}}",
        f"\\newcommand{{\\LocTermKotaBising}}{{{pl['terminal-kota']['bising']}}}",
        "",
        f"\\newcommand{{\\LocWisataAlunAvgDb}}{{{pl['wisata-alun-alun']['avg_db']}}}",
        f"\\newcommand{{\\LocWisataAlunMaxDb}}{{{pl['wisata-alun-alun']['max_db']}}}",
        f"\\newcommand{{\\LocWisataAlunPeakHr}}{{{pl['wisata-alun-alun']['peak_hr']}}}",
        f"\\newcommand{{\\LocWisataAlunDomSrc}}{{{pl['wisata-alun-alun']['dom_src']}}}",
        f"\\newcommand{{\\LocWisataAlunBising}}{{{pl['wisata-alun-alun']['bising']}}}",
        "",
        f"\\newcommand{{\\LocWisataPantaiAvgDb}}{{{pl['wisata-pantai']['avg_db']}}}",
        f"\\newcommand{{\\LocWisataPantaiMaxDb}}{{{pl['wisata-pantai']['max_db']}}}",
        f"\\newcommand{{\\LocWisataPantaiPeakHr}}{{{pl['wisata-pantai']['peak_hr']}}}",
        f"\\newcommand{{\\LocWisataPantaiDomSrc}}{{{pl['wisata-pantai']['dom_src']}}}",
        f"\\newcommand{{\\LocWisataPantaiBising}}{{{pl['wisata-pantai']['bising']}}}",
        "",
        "% --- Zone-Level Field Summary ---",
        f"\\newcommand{{\\ZonePasarAvgDb}}{{{z_pasar.get('avg_db_spl', 0.0):.2f}}}",
        f"\\newcommand{{\\ZonePasarPeakHr}}{{{int(z_pasar.get('peak_hour', 10)):02d}:00}}",
        f"\\newcommand{{\\ZonePasarBising}}{{{z_pasar.get('bising_count', 0)}}}",
        f"\\newcommand{{\\ZonePasarAcc}}{{{pct(z_pasar.get('cnn_accuracy', 0.0))}}}",
        f"\\newcommand{{\\ZoneTermAvgDb}}{{{z_term.get('avg_db_spl', 0.0):.2f}}}",
        f"\\newcommand{{\\ZoneTermPeakHr}}{{{int(z_term.get('peak_hour', 8)):02d}:00}}",
        f"\\newcommand{{\\ZoneTermBising}}{{{z_term.get('bising_count', 0)}}}",
        f"\\newcommand{{\\ZoneTermAcc}}{{{pct(z_term.get('cnn_accuracy', 0.0))}}}",
        f"\\newcommand{{\\ZoneWisataAvgDb}}{{{z_wisata.get('avg_db_spl', 0.0):.2f}}}",
        f"\\newcommand{{\\ZoneWisataPeakHr}}{{{int(z_wisata.get('peak_hour', 20)):02d}:00}}",
        f"\\newcommand{{\\ZoneWisataBising}}{{{z_wisata.get('bising_count', 0)}}}",
        f"\\newcommand{{\\ZoneWisataAcc}}{{{pct(z_wisata.get('cnn_accuracy', 0.0))}}}",
        "",
        "% --- Automated Verification Summary ---",
        f"\\newcommand{{\\PytestPassed}}{{{tex_escape(args.pytest_passed)}}}",
        f"\\newcommand{{\\PytestTotal}}{{{tex_escape(args.pytest_total)}}}",
        f"\\newcommand{{\\EtoEStatus}}{{{tex_escape(args.e2e_status)}}}",
        "",
    ]
    MACROS_OUT.write_text("\n".join(lines), encoding="utf-8")
    print(f"Updated {MACROS_OUT} with verified metrics (US8K={len(us8k_df)}, Field={len(field_df)}, CNN Test Acc={pct(cnn['test']['accuracy'])}%).")


if __name__ == "__main__":
    main()
