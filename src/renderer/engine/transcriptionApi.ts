import {
  MAX_FRET,
  Measure,
  MIN_FRET,
  Note,
  STANDARD_TUNING,
  StringNumber,
} from '../types/score';
import { parseTuningNote, pitchToMidi } from './scoreToMusicXml';

export const BACKEND_BASE_URL = 'http://127.0.0.1:8765';

export interface BackendHealth {
  online: boolean;
  model?: string;
}

export interface TranscribeRequestParams {
  wavBlob: Blob;
  tempo: number;
  timeSignature: [number, number];
  tuning: readonly string[];
  grid: 8 | 16;
  onsetThreshold: number;
  minNoteMs?: number;
}

export interface TranscribeApiResponse {
  measures: Measure[];
  detected_notes_count: number;
}

/**
 * Checks whether the local FastAPI transcription service is reachable.
 */
export async function checkBackendHealth(
  baseUrl = BACKEND_BASE_URL,
): Promise<BackendHealth> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 2200);
  try {
    const res = await fetch(`${baseUrl}/health`, {
      method: 'GET',
      signal: controller.signal,
    });
    if (!res.ok) return { online: false };
    const data = (await res.json()) as { status?: string; model?: string };
    return {
      online: data.status === 'ok',
      model: data.model,
    };
  } catch {
    return { online: false };
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Uploads recorded WAV audio to the local FastAPI /transcribe endpoint.
 */
export async function transcribeAudio(
  params: TranscribeRequestParams,
  baseUrl = BACKEND_BASE_URL,
): Promise<TranscribeApiResponse> {
  const form = new FormData();
  form.append('file', params.wavBlob, 'recording.wav');
  form.append('tempo', String(Math.round(params.tempo)));
  form.append('time_signature', `${params.timeSignature[0]}/${params.timeSignature[1]}`);
  form.append('tuning', params.tuning.join(','));
  form.append('grid', String(params.grid));
  form.append('onset_threshold', String(params.onsetThreshold));
  form.append('min_note_ms', String(params.minNoteMs ?? 50));

  const res = await fetch(`${baseUrl}/transcribe`, {
    method: 'POST',
    body: form,
  });

  if (!res.ok) {
    let detail = `Transcription failed (HTTP ${res.status})`;
    try {
      const errBody = (await res.json()) as { detail?: string };
      if (errBody.detail) detail = errBody.detail;
    } catch {
      // ignore non-json error bodies
    }
    throw new Error(detail);
  }

  return (await res.json()) as TranscribeApiResponse;
}

/**
 * Moves a note to an adjacent string ('up' = string - 1 toward high E,
 * 'down' = string + 1 toward low E) while keeping the exact same sounding pitch.
 * Returns null if the target string is out of bounds, already occupied on the
 * beat, or requires a fret outside 0..24.
 */
export function shiftNoteToAdjacentString(
  note: Note,
  direction: 'up' | 'down',
  tuning: readonly string[],
  occupiedStrings: ReadonlySet<number>,
): Note | null {
  const safeTuning = tuning.length === 6 ? tuning : STANDARD_TUNING;
  const targetString = direction === 'up' ? note.string - 1 : note.string + 1;

  if (targetString < 1 || targetString > 6) return null;
  if (occupiedStrings.has(targetString)) return null;

  const currentOpenMidi = pitchToMidi(parseTuningNote(safeTuning[note.string - 1]));
  const targetOpenMidi = pitchToMidi(parseTuningNote(safeTuning[targetString - 1]));
  const soundingMidi = currentOpenMidi + note.fret;
  const targetFret = soundingMidi - targetOpenMidi;

  if (targetFret < MIN_FRET || targetFret > MAX_FRET) {
    return null;
  }

  return {
    ...note,
    string: targetString as StringNumber,
    fret: targetFret,
  };
}
