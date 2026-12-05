from __future__ import annotations

import argparse
import os
import tempfile
from pathlib import Path

import uvicorn
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware

from .quantizer import quantize_note_events
from .schemas import HealthResponse, TranscribeResponse
from .tab_optimizer import optimize_quantized_measures
from .transcriber import transcribe_wav

app = FastAPI(
    title="GuitarTab Studio Transcription Service",
    version="0.3.0",
    description="Local Basic Pitch + Viterbi DP guitar audio-to-tablature backend.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health", response_model=HealthResponse)
def health() -> HealthResponse:
    return HealthResponse(status="ok", model="basic-pitch")


@app.post("/transcribe", response_model=TranscribeResponse)
async def transcribe(
    file: UploadFile = File(...),
    tempo: int = Form(120),
    time_signature: str = Form("4/4"),
    tuning: str = Form("E4,B3,G3,D3,A2,E2"),
    grid: int = Form(16),
    onset_threshold: float = Form(0.5),
    min_note_ms: int = Form(50),
) -> TranscribeResponse:
    if grid not in (8, 16):
        raise HTTPException(status_code=400, detail="grid must be 8 or 16.")

    audio_bytes = await file.read()
    if len(audio_bytes) < 44:
        raise HTTPException(status_code=400, detail="Uploaded WAV audio file is empty or invalid.")

    suffix = Path(file.filename or "recording.wav").suffix or ".wav"
    tmp_path: str | None = None

    try:
        with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as tmp:
            tmp.write(audio_bytes)
            tmp_path = tmp.name

        raw_events = transcribe_wav(
            wav_path=tmp_path,
            tuning=tuning,
            onset_threshold=onset_threshold,
            min_note_ms=min_note_ms,
        )

        quantized = quantize_note_events(
            events=raw_events,
            tempo=tempo,
            time_signature=time_signature,
            grid=grid,
        )

        measures = optimize_quantized_measures(
            quantized_measures=quantized,
            tuning=tuning,
        )

        return TranscribeResponse(
            measures=measures,
            detected_notes_count=len(raw_events),
        )
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Transcription failed: {exc}") from exc
    finally:
        if tmp_path and os.path.exists(tmp_path):
            try:
                os.unlink(tmp_path)
            except OSError:
                pass


def run_server(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(
        description="GuitarTab Studio local AI transcription server"
    )
    parser.add_argument("--host", default="127.0.0.1", help="Host interface to bind")
    parser.add_argument("--port", type=int, default=8765, help="Port to listen on")
    args = parser.parse_args(argv)

    uvicorn.run(
        app,
        host=args.host,
        port=args.port,
        log_level="info",
    )


if __name__ == "__main__":
    run_server()
