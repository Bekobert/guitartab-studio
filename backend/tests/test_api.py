from __future__ import annotations

import struct
from fastapi.testclient import TestClient

from app import main as app_main
from app.schemas import RawNoteEvent


def _make_minimal_wav_bytes(num_samples: int = 100, sample_rate: int = 22050) -> bytes:
    data_size = num_samples * 2
    header = struct.pack(
        "<4sI4s4sIHHIIHH4sI",
        b"RIFF",
        36 + data_size,
        b"WAVE",
        b"fmt ",
        16,
        1,
        1,
        sample_rate,
        sample_rate * 2,
        2,
        16,
        b"data",
        data_size,
    )
    return header + b"\x00" * data_size


def test_health_endpoint() -> None:
    client = TestClient(app_main.app)
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json() == {"status": "ok", "model": "basic-pitch"}


def test_transcribe_endpoint_with_mocked_basic_pitch(monkeypatch) -> None:
    def fake_transcribe_wav(wav_path: str, tuning, onset_threshold: float, min_note_ms: int):
        return [
            RawNoteEvent(start_time=0.0, end_time=0.49, midi_pitch=40, amplitude=0.9),
            RawNoteEvent(start_time=0.01, end_time=0.49, midi_pitch=47, amplitude=0.85),
            RawNoteEvent(start_time=0.50, end_time=0.99, midi_pitch=52, amplitude=0.8),
        ]

    monkeypatch.setattr(app_main, "transcribe_wav", fake_transcribe_wav)
    client = TestClient(app_main.app)

    wav_bytes = _make_minimal_wav_bytes()
    res = client.post(
        "/transcribe",
        files={"file": ("take.wav", wav_bytes, "audio/wav")},
        data={
            "tempo": "120",
            "time_signature": "4/4",
            "tuning": "E4,B3,G3,D3,A2,E2",
            "grid": "16",
            "onset_threshold": "0.5",
            "min_note_ms": "50",
        },
    )

    assert res.status_code == 200
    payload = res.json()
    assert payload["detected_notes_count"] == 3
    assert len(payload["measures"]) == 1
    first_beat = payload["measures"][0]["beats"][0]
    assert first_beat["isRest"] is False
    assert [(n["string"], n["fret"]) for n in first_beat["notes"]] == [(5, 2), (6, 0)]
