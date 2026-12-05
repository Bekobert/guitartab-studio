export type Duration = 1 | 2 | 4 | 8 | 16;

export type StringNumber = 1 | 2 | 3 | 4 | 5 | 6;

export type SlideType = 'legato' | 'shift';

export type BendType = 'half' | 'full';

export interface NoteTechniques {
  hammerOnPullOff?: boolean;
  slide?: SlideType;
  vibrato?: boolean;
  bend?: BendType;
  ghostNote?: boolean;
}

export interface BeatTechniques {
  palmMute?: boolean;
  dotted?: boolean;
}

export interface Note {
  /** Guitar string number: 1 = high E, 6 = low E */
  string: StringNumber;
  /** Fret number: 0 (open) to 24 */
  fret: number;
  /** Optional expressive guitar techniques on this note */
  techniques?: NoteTechniques;
}

export interface Beat {
  id: string;
  duration: Duration;
  notes: Note[];
  isRest: boolean;
  /** Optional beat-level techniques (palm mute, dotted duration) */
  techniques?: BeatTechniques;
}

export interface Measure {
  id: string;
  beats: Beat[];
}

export interface Score {
  title: string;
  artist: string;
  tempo: number;
  timeSignature: [number, number];
  /** Tuning from string 1 (high E) to string 6 (low E), e.g. ['E4', 'B3', 'G3', 'D3', 'A2', 'E2'] */
  tuning: string[];
  measures: Measure[];
}

export type EditMode = 'tab' | 'notation';

export type StaffAccidental = -1 | 0 | 1;

export interface Cursor {
  measureIndex: number;
  beatIndex: number;
  stringIndex: StringNumber;
  /** Direct editing target: 6-string tablature or 5-line standard notation */
  editMode: EditMode;
  /** Diatonic step relative to treble-clef middle line B4 = 0 (supports ledger lines) */
  staffStep: number;
  /** Optional accidental applied in notation mode (-1 = flat, 0 = natural, +1 = sharp) */
  accidental: StaffAccidental;
}

export type PlaybackSpeed = 0.5 | 0.75 | 1 | 1.25;

export interface TuningPreset {
  id: string;
  label: string;
  tuning: readonly [string, string, string, string, string, string];
}

export const DURATIONS: readonly Duration[] = [1, 2, 4, 8, 16] as const;

export const PLAYBACK_SPEEDS: readonly PlaybackSpeed[] = [0.5, 0.75, 1, 1.25] as const;

export const STANDARD_TUNING: readonly string[] = [
  'E4',
  'B3',
  'G3',
  'D3',
  'A2',
  'E2',
] as const;

export const TUNING_PRESETS: readonly TuningPreset[] = [
  {
    id: 'standard-e',
    label: 'Standard E',
    tuning: ['E4', 'B3', 'G3', 'D3', 'A2', 'E2'],
  },
  {
    id: 'drop-d',
    label: 'Drop D',
    tuning: ['E4', 'B3', 'G3', 'D3', 'A2', 'D2'],
  },
  {
    id: 'half-step-down',
    label: 'Half-Step Down',
    tuning: ['Eb4', 'Bb3', 'Gb3', 'Db3', 'Ab2', 'Eb2'],
  },
  {
    id: 'dadgad',
    label: 'DADGAD',
    tuning: ['D4', 'A3', 'G3', 'D3', 'A2', 'D2'],
  },
] as const;

export const MIN_FRET = 0;
export const MAX_FRET = 24;
export const MIN_TEMPO = 40;
export const MAX_TEMPO = 240;
