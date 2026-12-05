import {
  MAX_FRET,
  MIN_FRET,
  Note,
  STANDARD_TUNING,
  StringNumber,
} from '../types/score';
import { parseTuningNote, pitchToMidi } from './scoreToMusicXml';

export type Accidental = -1 | 0 | 1;

/**
 * Diatonic staff step bounds relative to Treble Clef middle line B4 = 0.
 * Guitar sounds one octave lower than written (treble 8vb):
 *  -12 = written D3 (sounding D2, Drop D open 6th string)
 *  -11 = written E3 (sounding E2, Standard open 6th string)
 *    0 = written B4 (sounding B3, Standard open 2nd string)
 *   +3 = written E5 (sounding E4, Standard open 1st string)
 *  +14 = written B6 (sounding B5, 1st string fret 19)
 */
export const MIN_STAFF_STEP = -12;
export const MAX_STAFF_STEP = 14;

const DIATONIC_NAMES = ['C', 'D', 'E', 'F', 'G', 'A', 'B'] as const;
const DIATONIC_SEMITONES = [0, 2, 4, 5, 7, 9, 11] as const;

/** Sounding diatonic index from C0 for written middle line B4 (= sounding B3 = 3*7 + 6). */
const SOUNDING_B3_DIATONIC = 27;

/**
 * Clamps a diatonic staff step within the supported guitar notation range.
 */
export function clampStaffStep(step: number): number {
  return Math.max(MIN_STAFF_STEP, Math.min(MAX_STAFF_STEP, Math.round(step)));
}

/**
 * Converts a treble-clef guitar `staffStep` (middle line B4 = 0, sounding one octave
 * lower as B3 = MIDI 59) + optional accidental (-1 flat, 0 natural, +1 sharp)
 * into an exact sounding MIDI pitch number.
 */
export function staffStepToMidi(staffStep: number, accidental: Accidental = 0): number {
  const clamped = clampStaffStep(staffStep);
  const totalDiatonic = SOUNDING_B3_DIATONIC + clamped;
  const octave = Math.floor(totalDiatonic / 7);
  const degree = ((totalDiatonic % 7) + 7) % 7;
  return (octave + 1) * 12 + DIATONIC_SEMITONES[degree] + accidental;
}

/**
 * Returns a human-readable sounding pitch label for a staffStep + accidental (e.g. 'E2', 'C#4').
 */
export function staffStepToLabel(staffStep: number, accidental: Accidental = 0): string {
  const clamped = clampStaffStep(staffStep);
  const totalDiatonic = SOUNDING_B3_DIATONIC + clamped;
  const octave = Math.floor(totalDiatonic / 7);
  const degree = ((totalDiatonic % 7) + 7) % 7;
  const accStr = accidental === 1 ? '#' : accidental === -1 ? 'b' : '';
  return `${DIATONIC_NAMES[degree]}${accStr}${octave}`;
}

/**
 * Converts a sounding MIDI pitch to its nearest natural diatonic `staffStep`
 * (and accidental if chromatic) in treble clef 8vb.
 */
export function midiToStaffStep(midi: number): { staffStep: number; accidental: Accidental } {
  const octave = Math.floor(midi / 12) - 1;
  const pc = ((midi % 12) + 12) % 12;

  const pcToDegreeAcc: readonly [number, Accidental][] = [
    [0, 0], // C
    [0, 1], // C#
    [1, 0], // D
    [1, 1], // D#
    [2, 0], // E
    [3, 0], // F
    [3, 1], // F#
    [4, 0], // G
    [4, 1], // G#
    [5, 0], // A
    [5, 1], // A#
    [6, 0], // B
  ];

  const [degree, accidental] = pcToDegreeAcc[pc];
  const totalDiatonic = octave * 7 + degree;
  return {
    staffStep: clampStaffStep(totalDiatonic - SOUNDING_B3_DIATONIC),
    accidental,
  };
}

/**
 * Computes the sounding MIDI pitch of a guitar Note for the active tuning.
 */
export function noteToMidi(note: Note, tuning: readonly string[]): number {
  const safeTuning = tuning.length === 6 ? tuning : STANDARD_TUNING;
  const openMidi = pitchToMidi(parseTuningNote(safeTuning[note.string - 1]));
  return openMidi + note.fret;
}

/**
 * Maps a sounding MIDI pitch to the most playable unoccupied `(string, fret)`
 * for the active guitar tuning, preferring open strings and frets 0-12 while
 * avoiding collisions with existing notes in the same beat.
 */
export function mapMidiToPlayableNote(
  targetMidi: number,
  tuning: readonly string[],
  existingNotes: readonly Note[] = [],
): Note | null {
  const safeTuning = tuning.length === 6 ? tuning : STANDARD_TUNING;
  const occupiedStrings = new Set(existingNotes.map((n) => n.string));

  const existingFretted = existingNotes.filter((n) => n.fret > 0).map((n) => n.fret);
  const avgExistingFret =
    existingFretted.length > 0
      ? existingFretted.reduce((sum, f) => sum + f, 0) / existingFretted.length
      : null;

  let best: { string: StringNumber; fret: number; cost: number } | null = null;

  for (let str = 1; str <= 6; str += 1) {
    if (occupiedStrings.has(str as StringNumber)) continue;
    const openMidi = pitchToMidi(parseTuningNote(safeTuning[str - 1]));
    const fret = targetMidi - openMidi;
    if (fret < MIN_FRET || fret > MAX_FRET) continue;

    // Cost model: prefer open strings, frets 0-12, and hand proximity to chord notes
    let cost = fret === 0 ? 0 : fret <= 12 ? 0.5 + fret * 1.0 : 12.5 + (fret - 12) * 3.0;

    if (avgExistingFret !== null && fret > 0) {
      const dist = Math.abs(fret - avgExistingFret);
      cost += dist * 1.25;
      if (dist > 4) {
        cost += (dist - 4) * 3.0;
      }
    }

    if (!best || cost < best.cost) {
      best = { string: str as StringNumber, fret, cost };
    }
  }

  return best ? { string: best.string, fret: best.fret } : null;
}
