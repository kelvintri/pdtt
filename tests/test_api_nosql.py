"""Integration tests for FastAPI endpoints and NoSQL persistence."""

from __future__ import annotations

import json
import shutil
import subprocess
from collections import Counter, defaultdict
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

ROOT_DIR = Path(__file__).resolve().parent.parent
FIELD_AUDIO_DIR = ROOT_DIR / "data" / "field_recordings" / "audio"
SEEDED_STORE_PATH = ROOT_DIR / "backend" / "data" / "nosql_store.json"


def _find_sample_wav() -> Path:
    wavs = sorted(FIELD_AUDIO_DIR.glob("*.wav"))
    assert wavs, f"No field WAVs found in {FIELD_AUDIO_DIR}"
    return wavs[0]


def _make_sample_mp3(src_wav: Path, dst_mp3: Path) -> Path:
    ffmpeg = shutil.which("ffmpeg")
    assert ffmpeg is not None, "ffmpeg executable not found on PATH"
    proc = subprocess.run(
        [ffmpeg, "-y", "-i", str(src_wav), "-codec:a", "libmp3lame", "-b:a", "128k", str(dst_mp3)],
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0, f"ffmpeg failed: {proc.stderr}"
    assert dst_mp3.exists() and dst_mp3.stat().st_size > 0
    return dst_mp3


def _configure_isolated_backend(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, copy_seeded: bool = True
) -> tuple[Path, Path]:
    temp_store = tmp_path / "nosql_store.json"
    temp_uploads = tmp_path / "uploads"
    temp_uploads.mkdir(parents=True, exist_ok=True)
    if copy_seeded and SEEDED_STORE_PATH.exists():
        shutil.copy2(SEEDED_STORE_PATH, temp_store)

    monkeypatch.setenv("PDTT_NOSQL_STORE", str(temp_store))
    monkeypatch.setenv("PDTT_USE_MONGOMOCK", "1")
    monkeypatch.setenv("PDTT_UPLOADS_DIR", str(temp_uploads))

    from backend.app import audio_utils, db

    monkeypatch.setattr(audio_utils, "UPLOADS_DIR", temp_uploads)
    monkeypatch.setattr(audio_utils, "AUDIO_UPLOADS_DIR", temp_uploads / "audio")
    monkeypatch.setattr(audio_utils, "SPECTROGRAM_UPLOADS_DIR", temp_uploads / "spectrograms")
    monkeypatch.setattr(audio_utils, "TMP_UPLOADS_DIR", temp_uploads / "tmp")
    db.reset_db_manager()
    return temp_store, temp_uploads


@pytest.fixture()
def isolated_client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    """Create an isolated TestClient backed by a copy of nosql_store.json in tmp_path."""
    assert SEEDED_STORE_PATH.exists(), f"Missing seeded NoSQL store: {SEEDED_STORE_PATH}"
    temp_store, temp_uploads = _configure_isolated_backend(tmp_path, monkeypatch, copy_seeded=True)

    from backend.app import db, main as app_main

    with TestClient(app_main.app) as client:
        yield client, temp_store, temp_uploads

    if db._db_manager is not None:
        db._db_manager.close()
        db._db_manager = None


def test_health_and_seeded_locations_and_metrics(isolated_client) -> None:
    client, _, _ = isolated_client

    r = client.get("/api/v1/health")
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "ok"
    assert body["db_connected"] is True
    assert body["models_loaded"] == {"cnn": True, "svm": True, "rf": True}
    assert body["locations_count"] >= 6
    assert body["recordings_count"] >= 50

    locs_resp = client.get("/api/v1/locations")
    assert locs_resp.status_code == 200
    locs_body = locs_resp.json()
    assert locs_body["total"] >= 6
    assert len(locs_body["items"]) == locs_body["total"]

    metrics_resp = client.get("/api/v1/models/metrics")
    assert metrics_resp.status_code == 200
    metrics_body = metrics_resp.json()
    assert set(("rf", "svm", "cnn")).issubset(metrics_body["models"].keys())


def test_locations_create_and_dashboard_aggregation_accuracy(isolated_client) -> None:
    client, _, _ = isolated_client

    summary_resp = client.get("/api/v1/dashboard/summary")
    assert summary_resp.status_code == 200
    summary = summary_resp.json()
    assert summary["kpis"]["total_recordings"] >= 50
    assert len(summary["locations"]) >= 6
    assert len(summary["hourly_curve"]) == 24

    pasar_summary = client.get("/api/v1/dashboard/summary", params={"zone_type": "pasar"})
    assert pasar_summary.status_code == 200
    pasar_body = pasar_summary.json()
    assert pasar_body["zone_filter"] == "pasar"
    assert all(loc["zone_type"] == "pasar" for loc in pasar_body["locations"])

    # Verify peak_hour & dominant_source for pasar-besar match raw recordings exactly
    recs_resp = client.get("/api/v1/recordings", params={"location_id": "pasar-besar", "limit": 200})
    assert recs_resp.status_code == 200
    recs = recs_resp.json()["items"]
    assert len(recs) > 0

    loc_dash_resp = client.get("/api/v1/dashboard/location/pasar-besar")
    assert loc_dash_resp.status_code == 200
    loc_dash = loc_dash_resp.json()

    hourly_dbs: dict[int, list[float]] = defaultdict(list)
    hourly_peaks: dict[int, list[float]] = defaultdict(list)
    sources: Counter[str] = Counter()
    source_dbs: dict[str, list[float]] = defaultdict(list)
    for rec in recs:
        hour = int(rec["recorded_hour"])
        hourly_dbs[hour].append(float(rec["db_spl_avg"]))
        hourly_peaks[hour].append(float(rec["db_spl_peak"]))
        cls_name = str(rec["predicted_class"])
        sources[cls_name] += 1
        source_dbs[cls_name].append(float(rec["db_spl_avg"]))

    expected_peak_hour = sorted(
        hourly_dbs.keys(),
        key=lambda h: (
            -(sum(hourly_dbs[h]) / len(hourly_dbs[h])),
            -max(hourly_peaks[h]),
            h,
        ),
    )[0]
    expected_dominant = sorted(
        sources.keys(),
        key=lambda c: (-sources[c], -(sum(source_dbs[c]) / len(source_dbs[c])), c),
    )[0]
    assert int(loc_dash["summary"]["peak_hour"]) == expected_peak_hour
    assert str(loc_dash["summary"]["dominant_source"]) == expected_dominant

    # POST /locations
    new_loc = {
        "location_id": "pasar-uji-tester",
        "location_name": "Pasar Uji Tester",
        "zone_type": "pasar",
        "latitude": -7.25,
        "longitude": 112.75,
        "noise_threshold_db": 70.0,
    }
    create_resp = client.post("/api/v1/locations", json=new_loc)
    assert create_resp.status_code == 201
    assert create_resp.json()["location_id"] == "pasar-uji-tester"

    locs_after = client.get("/api/v1/locations").json()["items"]
    assert any(loc["location_id"] == "pasar-uji-tester" for loc in locs_after)


def test_analyze_wav_mp3_invalid_and_recordings_lifecycle(isolated_client, tmp_path: Path) -> None:
    client, _, _ = isolated_client
    sample_wav = _find_sample_wav()
    sample_mp3 = _make_sample_mp3(sample_wav, tmp_path / "sample.mp3")

    # 1. Analyze real WAV
    with sample_wav.open("rb") as f:
        resp_wav = client.post(
            "/api/v1/analyze",
            data={
                "location_id": "pasar-besar",
                "location_name": "Pasar Besar",
                "zone_type": "pasar",
                "recorded_at": "2026-12-01T08:30:00",
                "model_type": "cnn",
            },
            files={"file": (sample_wav.name, f, "audio/wav")},
        )
    assert resp_wav.status_code == 200, resp_wav.text
    res_wav = resp_wav.json()
    rec_id = res_wav["recording_id"]
    assert res_wav["status"] in ("normal", "bising")
    assert 30.0 <= float(res_wav["db_spl_avg"]) <= 115.0
    assert float(res_wav["db_spl_peak"]) >= float(res_wav["db_spl_avg"]) - 1e-3
    assert float(res_wav["noise_threshold_db"]) == pytest.approx(70.0)
    probs = res_wav["probabilities"]
    assert len(probs) == 6
    assert sum(float(v) for v in probs.values()) == pytest.approx(1.0, abs=1e-3)

    # 2. Recording GET / filter / audio / spectrogram
    get_rec = client.get(f"/api/v1/recordings/{rec_id}")
    assert get_rec.status_code == 200

    filtered = client.get(
        "/api/v1/recordings",
        params={
            "location_id": "pasar-besar",
            "zone_type": "pasar",
            "status": res_wav["status"],
            "predicted_class": res_wav["predicted_class"],
            "limit": 10,
            "skip": 0,
        },
    )
    assert filtered.status_code == 200
    assert any(item["recording_id"] == rec_id for item in filtered.json()["items"])

    audio_resp = client.get(res_wav["audio_url"])
    assert audio_resp.status_code == 200
    assert audio_resp.headers.get("content-type", "").startswith("audio/")
    assert len(audio_resp.content) > 100

    spec_resp = client.get(res_wav["spectrogram_url"])
    assert spec_resp.status_code == 200
    assert spec_resp.headers.get("content-type", "").startswith("image/png")
    assert len(spec_resp.content) > 500

    # 3. Analyze real MP3
    with sample_mp3.open("rb") as f:
        resp_mp3 = client.post(
            "/api/v1/analyze",
            data={
                "location_id": "terminal-induk",
                "zone_type": "terminal",
                "recorded_at": "2026-12-01T17:15:00",
                "model_type": "svm",
            },
            files={"file": ("sample.mp3", f, "audio/mpeg")},
        )
    assert resp_mp3.status_code == 200, resp_mp3.text

    # 4. Invalid file returns 4xx
    resp_bad = client.post(
        "/api/v1/analyze",
        data={"location_id": "pasar-besar", "zone_type": "pasar", "recorded_at": "2026-12-01T08:30:00"},
        files={"file": ("not_audio.txt", b"not real audio data", "text/plain")},
    )
    assert 400 <= resp_bad.status_code < 500

    # 5. Delete recording and verify 404 afterwards
    del_resp = client.delete(f"/api/v1/recordings/{rec_id}")
    assert del_resp.status_code == 200
    assert del_resp.json()["deleted"] is True
    assert client.get(f"/api/v1/recordings/{rec_id}").status_code == 404


def test_nosql_persistence_across_reload(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    temp_store, _ = _configure_isolated_backend(tmp_path, monkeypatch, copy_seeded=True)

    from backend.app import db, main as app_main

    sample_wav = _find_sample_wav()
    with TestClient(app_main.app) as client1:
        create_loc = client1.post(
            "/api/v1/locations",
            json={
                "location_id": "wisata-persist-check",
                "location_name": "Wisata Persist Check",
                "zone_type": "kawasan_wisata",
                "noise_threshold_db": 70.0,
            },
        )
        assert create_loc.status_code == 201

        with sample_wav.open("rb") as f:
            analyze_resp = client1.post(
                "/api/v1/analyze",
                data={
                    "location_id": "wisata-persist-check",
                    "zone_type": "kawasan_wisata",
                    "recorded_at": "2026-12-01T19:00:00",
                    "model_type": "rf",
                },
                files={"file": (sample_wav.name, f, "audio/wav")},
            )
        assert analyze_resp.status_code == 200
        persisted_rec_id = analyze_resp.json()["recording_id"]

    assert temp_store.exists()
    raw = json.loads(temp_store.read_text(encoding="utf-8"))
    assert {"locations", "recordings", "model_evaluations"}.issubset(raw.keys())

    # Simulate fresh server restart reading the same JSON store from disk
    db.reset_db_manager()
    with TestClient(app_main.app) as client2:
        locs = client2.get("/api/v1/locations").json()["items"]
        assert any(l["location_id"] == "wisata-persist-check" for l in locs)
        rec_get = client2.get(f"/api/v1/recordings/{persisted_rec_id}")
        assert rec_get.status_code == 200
        assert rec_get.json()["location_id"] == "wisata-persist-check"

    if db._db_manager is not None:
        db._db_manager.close()
        db._db_manager = None
