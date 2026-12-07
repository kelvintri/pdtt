"""MongoDB / persistent JSON-backed mongomock database layer for SiBising Kota."""

from __future__ import annotations

import os
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

import mongomock
from bson import json_util
from pymongo import ASCENDING, DESCENDING, MongoClient

from ml.config import (
    CLASS_LABELS_ID,
    DEFAULT_NOISE_THRESHOLD_DB,
    MODEL_COMPARISON_PATH,
    ZONE_LABELS_ID,
    get_noise_threshold_db,
)
from backend.app.schemas import KEPMENLH_CATEGORY_MAP

ROOT_DIR = Path(__file__).resolve().parent.parent.parent
DEFAULT_STORE_PATH = ROOT_DIR / "backend" / "data" / "nosql_store.json"
COLLECTION_NAMES: tuple[str, ...] = ("locations", "recordings", "model_evaluations")

DEFAULT_LOCATIONS: list[dict[str, Any]] = [
    {
        "location_id": "pasar-besar",
        "location_name": "Pasar Besar",
        "zone_type": "pasar",
        "zone_label_id": ZONE_LABELS_ID["pasar"],
        "kepmenlh_category": KEPMENLH_CATEGORY_MAP["pasar"],
        "noise_threshold_db": get_noise_threshold_db("pasar"),
        "description": "Kawasan perdagangan tradisional dan aktivitas niaga pagi-sore.",
        "latitude": -7.9826,
        "longitude": 112.6308,
    },
    {
        "location_id": "pasar-baru",
        "location_name": "Pasar Baru",
        "zone_type": "pasar",
        "zone_label_id": ZONE_LABELS_ID["pasar"],
        "kepmenlh_category": KEPMENLH_CATEGORY_MAP["pasar"],
        "noise_threshold_db": get_noise_threshold_db("pasar"),
        "description": "Sentra perdagangan padat pengunjung dan bongkar muat barang.",
        "latitude": -7.9771,
        "longitude": 112.6345,
    },
    {
        "location_id": "terminal-induk",
        "location_name": "Terminal Induk",
        "zone_type": "terminal",
        "zone_label_id": ZONE_LABELS_ID["terminal"],
        "kepmenlh_category": KEPMENLH_CATEGORY_MAP["terminal"],
        "noise_threshold_db": get_noise_threshold_db("terminal"),
        "description": "Terminal bus antar-kota dengan intensitas mesin diesel dan klakson tinggi.",
        "latitude": -7.9347,
        "longitude": 112.6502,
    },
    {
        "location_id": "terminal-kota",
        "location_name": "Terminal Kota",
        "zone_type": "terminal",
        "zone_label_id": ZONE_LABELS_ID["terminal"],
        "kepmenlh_category": KEPMENLH_CATEGORY_MAP["terminal"],
        "noise_threshold_db": get_noise_threshold_db("terminal"),
        "description": "Simpul angkutan dalam kota dengan jam sibuk pagi dan sore.",
        "latitude": -8.0122,
        "longitude": 112.6204,
    },
    {
        "location_id": "wisata-alun-alun",
        "location_name": "Wisata Alun-Alun",
        "zone_type": "kawasan_wisata",
        "zone_label_id": ZONE_LABELS_ID["kawasan_wisata"],
        "kepmenlh_category": KEPMENLH_CATEGORY_MAP["kawasan_wisata"],
        "noise_threshold_db": get_noise_threshold_db("kawasan_wisata"),
        "description": "Kawasan rekreasi pusat kota dengan keramaian pengunjung dan musik jalanan.",
        "latitude": -7.9829,
        "longitude": 112.6306,
    },
    {
        "location_id": "wisata-pantai",
        "location_name": "Wisata Pantai",
        "zone_type": "kawasan_wisata",
        "zone_label_id": ZONE_LABELS_ID["kawasan_wisata"],
        "kepmenlh_category": KEPMENLH_CATEGORY_MAP["kawasan_wisata"],
        "noise_threshold_db": get_noise_threshold_db("kawasan_wisata"),
        "description": "Destinasi wisata pesisir dengan aktivitas rekreasi sore hingga malam.",
        "latitude": -8.4363,
        "longitude": 112.6791,
    },
]


def utc_now_iso() -> str:
    """Return current UTC timestamp in ISO-8601 format."""
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def strip_mongo_id(doc: Optional[dict[str, Any]]) -> Optional[dict[str, Any]]:
    """Return a shallow copy of a MongoDB document without internal '_id'."""
    if doc is None:
        return None
    return {k: v for k, v in doc.items() if k != "_id"}


class PersistentCollection:
    """Thread-safe mongomock collection wrapper backed by atomic JSON persistence."""

    def __init__(self, manager: "PersistentMockStore", name: str) -> None:
        self._manager = manager
        self._name = name

    @property
    def raw(self) -> Any:
        return self._manager.get_raw_collection(self._name)

    def create_index(self, keys: Any, **kwargs: Any) -> str:
        with self._manager.lock:
            self._manager.register_index(self._name, keys, kwargs)
            return self.raw.create_index(keys, **kwargs)

    def find(self, *args: Any, **kwargs: Any) -> Any:
        with self._manager.lock:
            self._manager.reload_if_stale()
            return self.raw.find(*args, **kwargs)

    def find_one(self, *args: Any, **kwargs: Any) -> Any:
        with self._manager.lock:
            self._manager.reload_if_stale()
            return self.raw.find_one(*args, **kwargs)

    def count_documents(self, *args: Any, **kwargs: Any) -> int:
        with self._manager.lock:
            self._manager.reload_if_stale()
            return int(self.raw.count_documents(*args, **kwargs))

    def aggregate(self, pipeline: list[dict[str, Any]], **kwargs: Any) -> Any:
        with self._manager.lock:
            self._manager.reload_if_stale()
            return self.raw.aggregate(pipeline, **kwargs)

    def insert_one(self, document: dict[str, Any], **kwargs: Any) -> Any:
        with self._manager.lock:
            self._manager.reload_if_stale()
            res = self.raw.insert_one(document, **kwargs)
            self._manager.save()
            return res

    def insert_many(self, documents: list[dict[str, Any]], **kwargs: Any) -> Any:
        with self._manager.lock:
            self._manager.reload_if_stale()
            res = self.raw.insert_many(documents, **kwargs)
            self._manager.save()
            return res

    def update_one(self, filter_spec: dict[str, Any], update_spec: dict[str, Any], **kwargs: Any) -> Any:
        with self._manager.lock:
            self._manager.reload_if_stale()
            res = self.raw.update_one(filter_spec, update_spec, **kwargs)
            self._manager.save()
            return res

    def update_many(self, filter_spec: dict[str, Any], update_spec: dict[str, Any], **kwargs: Any) -> Any:
        with self._manager.lock:
            self._manager.reload_if_stale()
            res = self.raw.update_many(filter_spec, update_spec, **kwargs)
            self._manager.save()
            return res

    def replace_one(self, filter_spec: dict[str, Any], replacement: dict[str, Any], **kwargs: Any) -> Any:
        with self._manager.lock:
            self._manager.reload_if_stale()
            res = self.raw.replace_one(filter_spec, replacement, **kwargs)
            self._manager.save()
            return res

    def delete_one(self, filter_spec: dict[str, Any], **kwargs: Any) -> Any:
        with self._manager.lock:
            self._manager.reload_if_stale()
            res = self.raw.delete_one(filter_spec, **kwargs)
            self._manager.save()
            return res

    def delete_many(self, filter_spec: dict[str, Any], **kwargs: Any) -> Any:
        with self._manager.lock:
            self._manager.reload_if_stale()
            res = self.raw.delete_many(filter_spec, **kwargs)
            self._manager.save()
            return res

    def drop(self) -> None:
        with self._manager.lock:
            self.raw.drop()
            self._manager.save()


class PersistentMockStore:
    """In-memory mongomock client synchronized with a JSON store on disk."""

    def __init__(self, store_path: Path, db_name: str) -> None:
        self.store_path = Path(store_path)
        self.db_name = db_name
        self.lock = threading.RLock()
        self._client = mongomock.MongoClient()
        self._db = self._client[db_name]
        self._indexes: dict[str, list[tuple[Any, dict[str, Any]]]] = {
            name: [] for name in COLLECTION_NAMES
        }
        self._last_mtime_ns: int = -1
        self._collections: dict[str, PersistentCollection] = {
            name: PersistentCollection(self, name) for name in COLLECTION_NAMES
        }
        self.load()

    def register_index(self, col_name: str, keys: Any, kwargs: dict[str, Any]) -> None:
        entries = self._indexes.setdefault(col_name, [])
        spec = (keys, kwargs)
        if spec not in entries:
            entries.append(spec)

    def get_raw_collection(self, name: str) -> Any:
        return self._db[name]

    def __getitem__(self, name: str) -> PersistentCollection:
        if name not in self._collections:
            self._collections[name] = PersistentCollection(self, name)
        return self._collections[name]

    def load(self) -> None:
        with self.lock:
            self._client = mongomock.MongoClient()
            self._db = self._client[self.db_name]
            if self.store_path.exists() and self.store_path.stat().st_size > 0:
                raw_text = self.store_path.read_text(encoding="utf-8")
                payload = json_util.loads(raw_text) if raw_text.strip() else {}
                for col_name, docs in payload.items():
                    if isinstance(docs, list) and docs:
                        self._db[col_name].insert_many(docs)
                self._last_mtime_ns = self.store_path.stat().st_mtime_ns
            else:
                self._last_mtime_ns = -1

            # Re-apply registered indexes cleanly after reload
            for col_name, idx_list in self._indexes.items():
                for keys, kwargs in idx_list:
                    self._db[col_name].create_index(keys, **kwargs)

    def reload_if_stale(self) -> None:
        with self.lock:
            if not self.store_path.exists():
                if self._last_mtime_ns != -1:
                    self.load()
                return
            current_mtime = self.store_path.stat().st_mtime_ns
            if current_mtime != self._last_mtime_ns:
                self.load()

    def save(self) -> None:
        with self.lock:
            self.store_path.parent.mkdir(parents=True, exist_ok=True)
            payload: dict[str, list[dict[str, Any]]] = {}
            try:
                existing_cols = set(self._db.list_collection_names())
            except Exception:
                existing_cols = set()
            for col_name in sorted(set(COLLECTION_NAMES) | existing_cols):
                payload[col_name] = list(self._db[col_name].find({}))
            serialized = json_util.dumps(payload, indent=2)
            tmp_path = self.store_path.with_suffix(".json.tmp")
            tmp_path.write_text(serialized, encoding="utf-8")
            os.replace(tmp_path, self.store_path)
            self._last_mtime_ns = self.store_path.stat().st_mtime_ns


class DatabaseManager:
    """Unified NoSQL database interface supporting MongoDB 7 and JSON-backed mongomock."""

    def __init__(
        self,
        mongodb_uri: Optional[str] = None,
        db_name: Optional[str] = None,
        store_path: Optional[Path] = None,
    ) -> None:
        self.mongodb_uri = mongodb_uri or os.getenv("MONGODB_URI", "mongodb://localhost:27017")
        self.db_name = db_name or os.getenv("MONGODB_DB", "pdtt_noise_db")
        resolved_store = store_path or Path(
            os.getenv("PDTT_NOSQL_STORE", str(DEFAULT_STORE_PATH))
        )
        self.store_path = Path(resolved_store)
        self.backend_name: str = "mongomock-json"
        self.connected: bool = False
        self._mongo_client: Optional[MongoClient] = None
        self._mock_store: Optional[PersistentMockStore] = None
        self.db: Any = None
        self._connect()
        self.ensure_indexes()

    def _connect(self) -> None:
        force_mock = os.getenv("PDTT_USE_MONGOMOCK", "").strip().lower() in {"1", "true", "yes"}
        if not force_mock:
            try:
                client = MongoClient(self.mongodb_uri, serverSelectionTimeoutMS=800)
                client.admin.command("ping")
                self._mongo_client = client
                self.db = client[self.db_name]
                self.backend_name = "mongodb"
                self.connected = True
                return
            except Exception:
                self._mongo_client = None

        self._mock_store = PersistentMockStore(self.store_path, self.db_name)
        self.db = self._mock_store
        self.backend_name = "mongomock-json"
        self.connected = True

    @property
    def locations(self) -> Any:
        return self.db["locations"]

    @property
    def recordings(self) -> Any:
        return self.db["recordings"]

    @property
    def model_evaluations(self) -> Any:
        return self.db["model_evaluations"]

    def ensure_indexes(self) -> None:
        """Create required indexes across all 3 NoSQL collections."""
        self.locations.create_index([("location_id", ASCENDING)], unique=True)
        self.locations.create_index([("zone_type", ASCENDING)])

        self.recordings.create_index([("recording_id", ASCENDING)], unique=True)
        self.recordings.create_index([("location_id", ASCENDING)])
        self.recordings.create_index([("zone_type", ASCENDING)])
        self.recordings.create_index([("status", ASCENDING)])
        self.recordings.create_index([("predicted_class", ASCENDING)])
        self.recordings.create_index([("recorded_hour", ASCENDING)])
        self.recordings.create_index([("location_id", ASCENDING), ("recorded_at", DESCENDING)])

        self.model_evaluations.create_index([("model_name", ASCENDING)], unique=True)

    def ensure_default_locations(self) -> int:
        """Insert the 6 default city monitoring locations if missing."""
        inserted = 0
        now_iso = utc_now_iso()
        for loc in DEFAULT_LOCATIONS:
            doc = {**loc, "created_at": now_iso}
            res = self.locations.update_one(
                {"location_id": loc["location_id"]},
                {"$setOnInsert": doc},
                upsert=True,
            )
            if getattr(res, "upserted_id", None) is not None:
                inserted += 1
        return inserted

    def sync_model_evaluations(self, metrics_path: Path = MODEL_COMPARISON_PATH) -> Optional[dict[str, Any]]:
        """Load reports/metrics/model_comparison.json and persist into model_evaluations."""
        if not metrics_path.exists():
            return None
        import json

        payload = json.loads(metrics_path.read_text(encoding="utf-8"))
        now_iso = utc_now_iso()
        models_block = payload.get("models", {})
        if isinstance(models_block, dict):
            for model_key, metrics in models_block.items():
                if not isinstance(metrics, dict):
                    continue
                doc = {
                    "model_name": model_key,
                    "metrics": metrics,
                    "best_model": payload.get("best_model"),
                    "dataset_info": payload.get("dataset_info", {}),
                    "updated_at": now_iso,
                }
                self.model_evaluations.replace_one(
                    {"model_name": model_key},
                    doc,
                    upsert=True,
                )
        # Also store full summary snapshot document for direct dashboard retrieval
        summary_doc = {
            "model_name": "_comparison_summary",
            "payload": payload,
            "source_mtime_ns": int(metrics_path.stat().st_mtime_ns),
            "updated_at": now_iso,
        }
        self.model_evaluations.replace_one(
            {"model_name": "_comparison_summary"},
            summary_doc,
            upsert=True,
        )
        return payload

    def get_model_evaluations_payload(self) -> dict[str, Any]:
        """Return model comparison payload from NoSQL collection or JSON file."""
        summary_doc = self.model_evaluations.find_one({"model_name": "_comparison_summary"})
        if MODEL_COMPARISON_PATH.exists():
            file_mtime = int(MODEL_COMPARISON_PATH.stat().st_mtime_ns)
            stored_mtime = (
                int(summary_doc.get("source_mtime_ns", -1)) if summary_doc else -1
            )
            if summary_doc is None or stored_mtime != file_mtime:
                synced = self.sync_model_evaluations(MODEL_COMPARISON_PATH)
                if synced is not None:
                    return synced

        if summary_doc and isinstance(summary_doc.get("payload"), dict):
            payload = dict(summary_doc["payload"])
            payload.setdefault("updated_at", summary_doc.get("updated_at"))
            return payload

        synced = self.sync_model_evaluations()
        if synced is not None:
            return synced

        return {
            "active_model": "cnn",
            "best_model": None,
            "dataset_info": {},
            "models": {},
            "comparison_table": [],
            "updated_at": None,
        }

    def aggregate_peak_hour(self, match_filter: dict[str, Any]) -> Optional[dict[str, Any]]:
        """Run MongoDB aggregation pipeline to find peak noise hour (jam paling bising)."""
        pipeline: list[dict[str, Any]] = []
        if match_filter:
            pipeline.append({"$match": match_filter})
        pipeline.extend(
            [
                {
                    "$group": {
                        "_id": "$recorded_hour",
                        "avg_db": {"$avg": "$db_spl_avg"},
                        "max_db": {"$max": "$db_spl_peak"},
                        "count": {"$sum": 1},
                    }
                },
                {"$sort": {"avg_db": -1, "max_db": -1, "_id": 1}},
                {"$limit": 1},
            ]
        )
        results = list(self.recordings.aggregate(pipeline))
        return results[0] if results else None

    def aggregate_source_breakdown(self, match_filter: dict[str, Any]) -> list[dict[str, Any]]:
        """Run MongoDB aggregation pipeline for dominant noise source & class distribution."""
        pipeline: list[dict[str, Any]] = []
        if match_filter:
            pipeline.append({"$match": match_filter})
        pipeline.extend(
            [
                {
                    "$group": {
                        "_id": "$predicted_class",
                        "count": {"$sum": 1},
                        "avg_db": {"$avg": "$db_spl_avg"},
                        "label_id": {"$first": "$predicted_label_id"},
                    }
                },
                {"$sort": {"count": -1, "avg_db": -1, "_id": 1}},
            ]
        )
        rows = list(self.recordings.aggregate(pipeline))
        total = sum(int(r.get("count", 0)) for r in rows)
        formatted: list[dict[str, Any]] = []
        for row in rows:
            cls_name = str(row["_id"])
            count = int(row.get("count", 0))
            pct = round((count / total) * 100.0, 2) if total > 0 else 0.0
            formatted.append(
                {
                    "class_name": cls_name,
                    "label_id": row.get("label_id") or CLASS_LABELS_ID.get(cls_name, cls_name),
                    "count": count,
                    "percentage": pct,
                    "avg_db_spl": round(float(row.get("avg_db", 0.0)), 2),
                }
            )
        return formatted

    def aggregate_hourly_curve(
        self,
        match_filter: dict[str, Any],
        threshold_db: float = DEFAULT_NOISE_THRESHOLD_DB,
    ) -> list[dict[str, Any]]:
        """Run MongoDB aggregation pipelines to build a 24-hour noise curve (0..23)."""
        all_pipeline: list[dict[str, Any]] = []
        if match_filter:
            all_pipeline.append({"$match": match_filter})
        all_pipeline.extend(
            [
                {
                    "$group": {
                        "_id": "$recorded_hour",
                        "avg_db": {"$avg": "$db_spl_avg"},
                        "max_db": {"$max": "$db_spl_peak"},
                        "count": {"$sum": 1},
                    }
                },
                {"$sort": {"_id": 1}},
            ]
        )
        bising_filter = {**match_filter, "status": "bising"}
        bising_pipeline = [
            {"$match": bising_filter},
            {"$group": {"_id": "$recorded_hour", "bising_count": {"$sum": 1}}},
        ]

        all_by_hour = {
            int(doc["_id"]): doc for doc in self.recordings.aggregate(all_pipeline) if doc.get("_id") is not None
        }
        bising_by_hour = {
            int(doc["_id"]): int(doc.get("bising_count", 0))
            for doc in self.recordings.aggregate(bising_pipeline)
            if doc.get("_id") is not None
        }

        curve: list[dict[str, Any]] = []
        for hour in range(24):
            row = all_by_hour.get(hour)
            curve.append(
                {
                    "hour": hour,
                    "hour_label": f"{hour:02d}:00",
                    "avg_db_spl": round(float(row["avg_db"]), 2) if row else None,
                    "max_db_spl": round(float(row["max_db"]), 2) if row else None,
                    "recordings_count": int(row["count"]) if row else 0,
                    "bising_count": bising_by_hour.get(hour, 0),
                    "threshold_db": float(threshold_db),
                }
            )
        return curve

    def aggregate_overall_metrics(self, match_filter: dict[str, Any]) -> dict[str, Any]:
        """Run MongoDB aggregation for total, avg_db, max_db, and bising count."""
        pipeline: list[dict[str, Any]] = []
        if match_filter:
            pipeline.append({"$match": match_filter})
        pipeline.append(
            {
                "$group": {
                    "_id": None,
                    "total_recordings": {"$sum": 1},
                    "avg_db": {"$avg": "$db_spl_avg"},
                    "max_db": {"$max": "$db_spl_peak"},
                }
            }
        )
        rows = list(self.recordings.aggregate(pipeline))
        bising_count = self.recordings.count_documents({**match_filter, "status": "bising"})
        if not rows:
            return {
                "total_recordings": 0,
                "bising_count": 0,
                "normal_count": 0,
                "avg_db_spl": None,
                "max_db_spl": None,
            }
        row = rows[0]
        total = int(row.get("total_recordings", 0))
        return {
            "total_recordings": total,
            "bising_count": int(bising_count),
            "normal_count": max(0, total - int(bising_count)),
            "avg_db_spl": round(float(row["avg_db"]), 2) if row.get("avg_db") is not None else None,
            "max_db_spl": round(float(row["max_db"]), 2) if row.get("max_db") is not None else None,
        }

    def close(self) -> None:
        if self._mongo_client is not None:
            self._mongo_client.close()


_db_lock = threading.RLock()
_db_manager: Optional[DatabaseManager] = None


def get_db_manager() -> DatabaseManager:
    """Return process-wide DatabaseManager singleton (creating or rebinding if store env changed)."""
    global _db_manager
    with _db_lock:
        env_store = os.getenv("PDTT_NOSQL_STORE")
        if _db_manager is None or (
            env_store and Path(env_store).resolve() != _db_manager.store_path.resolve()
        ):
            if _db_manager is not None:
                _db_manager.close()
            _db_manager = DatabaseManager()
        return _db_manager


def reset_db_manager() -> DatabaseManager:
    """Close and re-initialize DatabaseManager singleton (useful for testing reload)."""
    global _db_manager
    with _db_lock:
        if _db_manager is not None:
            _db_manager.close()
        _db_manager = DatabaseManager()
        return _db_manager
