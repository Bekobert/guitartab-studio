from __future__ import annotations

import sys
from pathlib import Path
from typing import Sequence

from .schemas import RawNoteEvent
from .tab_optimizer import get_playable_midi_range, parse_tuning


def midi_to_hz(midi_note: int) -> float:
    return 440.0 * (2.0 ** ((midi_note - 69) / 12.0))


def filter_note_events(
    events: Sequence[RawNoteEvent],
    tuning: Sequence[str] | str | None = None,
    min_note_ms: int = 50,
) -> list[RawNoteEvent]:
    """
    Filters out sub-threshold noise/fret buzz shorter than `min_note_ms` and any
    pitches outside the playable guitar range for the active tuning (up to fret 24).
    """
    tuning_midi = parse_tuning(tuning)
    min_midi, max_midi = get_playable_midi_range(tuning_midi)

    filtered: list[RawNoteEvent] = []
    for ev in events:
        if ev.duration_ms < float(min_note_ms):
            continue
        if ev.midi_pitch < min_midi or ev.midi_pitch > max_midi:
            continue
        filtered.append(ev)
    return filtered


def _resolve_basic_pitch_model_path() -> str:
    """
    Prefers the lightweight ONNX model path when available for fast CPU inference,
    supporting both normal Python environments and frozen PyInstaller --onedir bundles.
    """
    if getattr(sys, "frozen", False) and hasattr(sys, "_MEIPASS"):
        meipass_onnx = (
            Path(getattr(sys, "_MEIPASS"))
            / "basic_pitch"
            / "saved_models"
            / "icassp_2022"
            / "nmp.onnx"
        )
        if meipass_onnx.exists():
            return str(meipass_onnx)

    from basic_pitch import ICASSP_2022_MODEL_PATH

    base_path = Path(str(ICASSP_2022_MODEL_PATH))
    onnx_candidate = base_path.with_suffix(".onnx")
    if onnx_candidate.exists():
        return str(onnx_candidate)
    if base_path.is_dir():
        nested_onnx = base_path / "nmp.onnx"
        if nested_onnx.exists():
            return str(nested_onnx)
    return str(ICASSP_2022_MODEL_PATH)


def transcribe_wav(
    wav_path: str,
    tuning: Sequence[str] | str | None = None,
    onset_threshold: float = 0.5,
    min_note_ms: int = 50,
) -> list[RawNoteEvent]:
    """
    Runs Spotify Basic Pitch on a local WAV file and returns filtered guitar RawNoteEvents.
    """
    try:
        from basic_pitch.inference import predict
    except ImportError as exc:
        raise RuntimeError(
            "basic-pitch is not installed. Run `pip install -r requirements.txt` inside backend/."
        ) from exc

    tuning_midi = parse_tuning(tuning)
    min_midi, max_midi = get_playable_midi_range(tuning_midi)
    min_freq = midi_to_hz(min_midi) * 0.95
    max_freq = midi_to_hz(max_midi) * 1.05

    model_path = _resolve_basic_pitch_model_path()
    _model_output, _midi_data, note_events = predict(
        wav_path,
        model_or_model_path=model_path,
        onset_threshold=float(onset_threshold),
        minimum_note_length=float(min_note_ms),
        minimum_frequency=min_freq,
        maximum_frequency=max_freq,
    )

    raw_events = [
        RawNoteEvent(
            start_time=float(ev[0]),
            end_time=float(ev[1]),
            midi_pitch=int(round(ev[2])),
            amplitude=float(ev[3]),
        )
        for ev in note_events
    ]

    return filter_note_events(raw_events, tuning=tuning, min_note_ms=min_note_ms)
