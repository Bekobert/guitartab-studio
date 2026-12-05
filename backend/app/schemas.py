from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Literal, Optional

from pydantic import BaseModel, Field


@dataclass(frozen=True)
class RawNoteEvent:
    """Single note event extracted from audio transcription (e.g. Basic Pitch)."""

    start_time: float
    end_time: float
    midi_pitch: int
    amplitude: float = 0.8

    @property
    def duration_ms(self) -> float:
        return max(0.0, (self.end_time - self.start_time) * 1000.0)


@dataclass
class QuantizedBeat:
    """Intermediate quantized beat prior to guitar string/fret optimization."""

    duration: Literal[1, 2, 4, 8, 16]
    midi_pitches: list[int] = field(default_factory=list)
    is_rest: bool = True
    dotted: bool = False


class NoteModel(BaseModel):
    string: int = Field(..., ge=1, le=6)
    fret: int = Field(..., ge=0, le=24)
    techniques: Optional[dict[str, Any]] = None


class BeatModel(BaseModel):
    id: str
    duration: Literal[1, 2, 4, 8, 16]
    notes: list[NoteModel] = Field(default_factory=list)
    isRest: bool = False
    techniques: Optional[dict[str, Any]] = None


class MeasureModel(BaseModel):
    id: str
    beats: list[BeatModel] = Field(default_factory=list)


class HealthResponse(BaseModel):
    status: str = "ok"
    model: str = "basic-pitch"


class TranscribeResponse(BaseModel):
    measures: list[MeasureModel]
    detected_notes_count: int
