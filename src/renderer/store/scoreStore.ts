import { create } from 'zustand';
import {
  Beat,
  BeatTechniques,
  BendType,
  Cursor,
  DURATIONS,
  Duration,
  EditMode,
  MAX_FRET,
  MAX_TEMPO,
  Measure,
  MIN_FRET,
  MIN_TEMPO,
  Note,
  NoteTechniques,
  PlaybackSpeed,
  Score,
  SlideType,
  StaffAccidental,
  STANDARD_TUNING,
  StringNumber,
} from '../types/score';
import {
  clampStaffStep,
  mapMidiToPlayableNote,
  midiToStaffStep,
  noteToMidi,
  staffStepToLabel,
  staffStepToMidi,
} from '../engine/pitchMapper';

let idCounter = 1;
export function createId(prefix: string): string {
  idCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${idCounter.toString(36)}`;
}

export function createRestBeat(duration: Duration = 4): Beat {
  return {
    id: createId('beat'),
    duration,
    notes: [],
    isRest: true,
  };
}

export function createEmptyMeasure(timeSignature: [number, number] = [4, 4]): Measure {
  const [numerator, denominator] = timeSignature;
  const validDuration: Duration = (DURATIONS as readonly number[]).includes(denominator)
    ? (denominator as Duration)
    : 4;
  const count = Math.max(1, Math.min(16, numerator));
  const beats: Beat[] = Array.from({ length: count }, () => createRestBeat(validDuration));
  return {
    id: createId('measure'),
    beats,
  };
}

export function createBlankScore(): Score {
  return {
    title: 'Untitled Composition',
    artist: 'GuitarTab Studio',
    tempo: 120,
    timeSignature: [4, 4],
    tuning: [...STANDARD_TUNING],
    measures: [createEmptyMeasure([4, 4])],
  };
}

/**
 * Starter 2-measure acoustic arpeggio so the canvas immediately renders rich
 * Standard Notation + 6-string Tablature and can be played right away.
 */
export function createStarterScore(): Score {
  return {
    title: 'Midnight Arpeggio',
    artist: 'GuitarTab Studio',
    tempo: 110,
    timeSignature: [4, 4],
    tuning: [...STANDARD_TUNING],
    measures: [
      {
        id: createId('measure'),
        beats: [
          { id: createId('beat'), duration: 8, isRest: false, notes: [{ string: 6, fret: 0 }] },
          { id: createId('beat'), duration: 8, isRest: false, notes: [{ string: 5, fret: 2 }] },
          { id: createId('beat'), duration: 8, isRest: false, notes: [{ string: 4, fret: 2 }] },
          { id: createId('beat'), duration: 8, isRest: false, notes: [{ string: 3, fret: 0 }] },
          { id: createId('beat'), duration: 8, isRest: false, notes: [{ string: 2, fret: 0 }] },
          { id: createId('beat'), duration: 8, isRest: false, notes: [{ string: 1, fret: 0 }] },
          { id: createId('beat'), duration: 8, isRest: false, notes: [{ string: 2, fret: 0 }] },
          { id: createId('beat'), duration: 8, isRest: false, notes: [{ string: 3, fret: 0 }] },
        ],
      },
      {
        id: createId('measure'),
        beats: [
          {
            id: createId('beat'),
            duration: 4,
            isRest: false,
            notes: [
              { string: 5, fret: 0 },
              { string: 4, fret: 2 },
              { string: 3, fret: 2 },
              { string: 2, fret: 1 },
              { string: 1, fret: 0 },
            ],
          },
          {
            id: createId('beat'),
            duration: 4,
            isRest: false,
            notes: [{ string: 2, fret: 3, techniques: { vibrato: true } }],
          },
          { id: createId('beat'), duration: 4, isRest: false, notes: [{ string: 1, fret: 0 }] },
          { id: createId('beat'), duration: 4, isRest: true, notes: [] },
        ],
      },
    ],
  };
}

function cleanNoteTechniques(tech?: NoteTechniques): NoteTechniques | undefined {
  if (!tech) return undefined;
  const cleaned: NoteTechniques = {};
  if (tech.hammerOnPullOff) cleaned.hammerOnPullOff = true;
  if (tech.slide === 'legato' || tech.slide === 'shift') cleaned.slide = tech.slide;
  if (tech.vibrato) cleaned.vibrato = true;
  if (tech.bend === 'half' || tech.bend === 'full') cleaned.bend = tech.bend;
  if (tech.ghostNote) cleaned.ghostNote = true;
  return Object.keys(cleaned).length > 0 ? cleaned : undefined;
}

function cleanBeatTechniques(tech?: BeatTechniques): BeatTechniques | undefined {
  if (!tech) return undefined;
  const cleaned: BeatTechniques = {};
  if (tech.palmMute) cleaned.palmMute = true;
  if (tech.dotted) cleaned.dotted = true;
  return Object.keys(cleaned).length > 0 ? cleaned : undefined;
}

function cloneScore(score: Score): Score {
  return {
    ...score,
    timeSignature: [score.timeSignature[0], score.timeSignature[1]],
    tuning: [...score.tuning],
    measures: score.measures.map((m) => ({
      ...m,
      beats: m.beats.map((b) => ({
        ...b,
        techniques: b.techniques ? { ...b.techniques } : undefined,
        notes: b.notes.map((n) => ({
          ...n,
          techniques: n.techniques ? { ...n.techniques } : undefined,
        })),
      })),
    })),
  };
}

function getBeatDurationFraction(beat: Beat): number {
  const base = 1 / beat.duration;
  return beat.techniques?.dotted ? base * 1.5 : base;
}

function getMeasureDurationFraction(measure: Measure): number {
  return measure.beats.reduce((sum, beat) => sum + getBeatDurationFraction(beat), 0);
}

function clampCursor(score: Score, cursor: Cursor): Cursor {
  const maxMeasure = Math.max(0, score.measures.length - 1);
  const measureIndex = Math.max(0, Math.min(maxMeasure, cursor.measureIndex));
  const measure = score.measures[measureIndex];
  const maxBeat = measure ? Math.max(0, measure.beats.length - 1) : 0;
  const beatIndex = Math.max(0, Math.min(maxBeat, cursor.beatIndex));
  const stringIndex = Math.max(1, Math.min(6, cursor.stringIndex)) as StringNumber;
  const editMode: EditMode = cursor.editMode === 'notation' ? 'notation' : 'tab';
  const staffStep = clampStaffStep(cursor.staffStep ?? 0);
  const accidental: StaffAccidental =
    cursor.accidental === 1 ? 1 : cursor.accidental === -1 ? -1 : 0;
  return { measureIndex, beatIndex, stringIndex, editMode, staffStep, accidental };
}

function clampLoopRange(
  measureCount: number,
  startMeasure: number,
  endMeasure: number,
): { loopStartMeasure: number; loopEndMeasure: number } {
  const max = Math.max(1, measureCount);
  const clampedStart = Math.max(1, Math.min(max, Math.round(startMeasure)));
  const clampedEnd = Math.max(clampedStart, Math.min(max, Math.round(endMeasure)));
  return { loopStartMeasure: clampedStart, loopEndMeasure: clampedEnd };
}

function sanitizeNoteTechniques(raw: unknown): NoteTechniques | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const tech: NoteTechniques = {};
  if (obj.hammerOnPullOff === true) tech.hammerOnPullOff = true;
  if (obj.slide === 'legato' || obj.slide === 'shift') tech.slide = obj.slide;
  if (obj.vibrato === true) tech.vibrato = true;
  if (obj.bend === 'half' || obj.bend === 'full') tech.bend = obj.bend;
  if (obj.ghostNote === true) tech.ghostNote = true;
  return Object.keys(tech).length > 0 ? tech : undefined;
}

function sanitizeBeatTechniques(raw: unknown): BeatTechniques | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const tech: BeatTechniques = {};
  if (obj.palmMute === true) tech.palmMute = true;
  if (obj.dotted === true) tech.dotted = true;
  return Object.keys(tech).length > 0 ? tech : undefined;
}

export function validateAndNormalizeScore(raw: unknown): Score {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Invalid project file: expected a JSON object.');
  }
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.measures) || obj.measures.length === 0) {
    throw new Error('Invalid project file: missing measures array.');
  }

  const timeSignature: [number, number] =
    Array.isArray(obj.timeSignature) &&
    obj.timeSignature.length === 2 &&
    typeof obj.timeSignature[0] === 'number' &&
    typeof obj.timeSignature[1] === 'number'
      ? [
          Math.max(1, Math.min(16, Math.round(obj.timeSignature[0]))),
          (DURATIONS as readonly number[]).includes(obj.timeSignature[1])
            ? obj.timeSignature[1]
            : 4,
        ]
      : [4, 4];

  const tuning =
    Array.isArray(obj.tuning) &&
    obj.tuning.length === 6 &&
    obj.tuning.every((t) => typeof t === 'string')
      ? (obj.tuning as string[])
      : [...STANDARD_TUNING];

  const tempo =
    typeof obj.tempo === 'number' && Number.isFinite(obj.tempo)
      ? Math.max(MIN_TEMPO, Math.min(MAX_TEMPO, Math.round(obj.tempo)))
      : 120;

  const measures: Measure[] = obj.measures.map((rawMeasure) => {
    const m = rawMeasure as Record<string, unknown>;
    const rawBeats = Array.isArray(m?.beats) && m.beats.length > 0 ? m.beats : [createRestBeat(4)];
    const beats: Beat[] = rawBeats.map((rawBeat) => {
      const b = rawBeat as Record<string, unknown>;
      const duration: Duration = (DURATIONS as readonly number[]).includes(Number(b?.duration))
        ? (Number(b.duration) as Duration)
        : 4;
      const rawNotes = Array.isArray(b?.notes) ? b.notes : [];
      const notes: Note[] = rawNotes
        .filter(
          (n): n is Record<string, unknown> =>
            Boolean(n) &&
            typeof (n as Record<string, unknown>).string === 'number' &&
            typeof (n as Record<string, unknown>).fret === 'number',
        )
        .map((n) => {
          const techniques = sanitizeNoteTechniques(n.techniques);
          return {
            string: Math.max(1, Math.min(6, Math.round(n.string as number))) as StringNumber,
            fret: Math.max(MIN_FRET, Math.min(MAX_FRET, Math.round(n.fret as number))),
            ...(techniques ? { techniques } : {}),
          };
        });
      const isRest = typeof b?.isRest === 'boolean' ? b.isRest : notes.length === 0;
      const techniques = sanitizeBeatTechniques(b?.techniques);
      return {
        id: typeof b?.id === 'string' && b.id ? b.id : createId('beat'),
        duration,
        notes,
        isRest: notes.length === 0 ? true : isRest,
        ...(techniques ? { techniques } : {}),
      };
    });
    return {
      id: typeof m?.id === 'string' && m.id ? m.id : createId('measure'),
      beats,
    };
  });

  return {
    title: typeof obj.title === 'string' ? obj.title : 'Untitled Composition',
    artist: typeof obj.artist === 'string' ? obj.artist : 'GuitarTab Studio',
    tempo,
    timeSignature,
    tuning,
    measures,
  };
}

interface PendingDigit {
  digit: number;
  timestamp: number;
  measureIndex: number;
  beatIndex: number;
  stringIndex: StringNumber;
}

const MAX_HISTORY = 100;
const TWO_DIGIT_WINDOW_MS = 600;

export interface ScoreStoreState {
  score: Score;
  cursor: Cursor;
  activeDuration: Duration;
  currentFilePath: string | null;
  isDirty: boolean;

  // Undo / Redo stacks
  past: Score[];
  future: Score[];

  // Two-digit fret buffer
  pendingDigit: PendingDigit | null;

  // Playback, Loop, Speed & SoundFont UI state
  isPlaying: boolean;
  isMetronomeEnabled: boolean;
  isLooping: boolean;
  loopStartMeasure: number;
  loopEndMeasure: number;
  playbackSpeed: PlaybackSpeed;
  playbackPosition: { measureIndex: number; beatIndex: number } | null;
  soundFontMissing: boolean;
  soundFontBannerDismissed: boolean;
  soundFontPath: string;
  statusMessage: string | null;

  // Project actions
  newProject: () => void;
  loadScore: (score: Score, filePath?: string | null) => void;
  markSaved: (filePath: string) => void;
  setTitle: (title: string) => void;
  setArtist: (artist: string) => void;
  setTempo: (tempo: number) => void;
  setTimeSignature: (numerator: number, denominator: number) => void;
  setTuning: (tuning: readonly string[]) => void;

  // Cursor & navigation actions
  setCursor: (partial: Partial<Cursor>) => void;
  toggleEditMode: () => void;
  moveCursorLeft: () => void;
  moveCursorRight: () => void;
  moveCursorUp: () => void;
  moveCursorDown: () => void;
  toggleSharpAccidental: () => void;
  nudgeAccidental: (delta: -1 | 1) => void;

  // Note & beat editing actions
  setFret: (fret: number) => void;
  inputFretDigit: (digit: number, now?: number) => void;
  toggleNoteAtStaffStep: () => void;
  deleteCurrentNote: () => void;
  toggleRest: () => void;
  setBeatDuration: (duration: Duration) => void;
  increaseDuration: () => void;
  decreaseDuration: () => void;

  // Technique actions (Phase 2)
  toggleHammerOnPullOff: () => void;
  cycleSlide: () => void;
  setSlide: (slide: SlideType | undefined) => void;
  toggleVibrato: () => void;
  cycleBend: () => void;
  setBend: (bend: BendType | undefined) => void;
  toggleGhostNote: () => void;
  togglePalmMute: () => void;
  toggleDotted: () => void;

  // Measure actions
  addMeasure: () => void;
  deleteMeasure: (measureIndex?: number) => void;
  appendMeasures: (measures: Measure[]) => void;
  replaceMeasures: (measures: Measure[]) => void;

  // History actions
  undo: () => void;
  redo: () => void;

  // Playback, Loop, Speed & UI setters
  setIsPlaying: (playing: boolean) => void;
  toggleMetronome: () => void;
  toggleLooping: () => void;
  setLoopStartMeasure: (measure: number) => void;
  setLoopEndMeasure: (measure: number) => void;
  setPlaybackSpeed: (speed: PlaybackSpeed) => void;
  setPlaybackPosition: (pos: { measureIndex: number; beatIndex: number } | null) => void;
  setSoundFontStatus: (missing: boolean, path?: string) => void;
  dismissSoundFontBanner: () => void;
  setStatusMessage: (message: string | null) => void;
}

const initialScore = createStarterScore();

export const useScoreStore = create<ScoreStoreState>((set, get) => {
  const commitScoreChange = (
    updater: (draft: Score) => void,
    options?: { coalesceHistory?: boolean; nextCursor?: Cursor },
  ) => {
    const state = get();
    const nextScore = cloneScore(state.score);
    updater(nextScore);

    const nextPast = options?.coalesceHistory
      ? state.past
      : [...state.past.slice(-(MAX_HISTORY - 1)), cloneScore(state.score)];

    const nextCursor = clampCursor(nextScore, options?.nextCursor ?? state.cursor);
    const currentBeat = nextScore.measures[nextCursor.measureIndex]?.beats[nextCursor.beatIndex];
    const loopRange = clampLoopRange(
      nextScore.measures.length,
      state.loopStartMeasure,
      state.loopEndMeasure,
    );

    set({
      score: nextScore,
      cursor: nextCursor,
      activeDuration: currentBeat ? currentBeat.duration : state.activeDuration,
      past: nextPast,
      future: [],
      isDirty: true,
      ...loopRange,
    });
  };

  const updateCurrentNoteTechniques = (updater: (tech: NoteTechniques) => void) => {
    const { score, cursor } = get();
    const beat = score.measures[cursor.measureIndex]?.beats[cursor.beatIndex];
    if (!beat || beat.isRest) return;
    const exists = beat.notes.some((n) => n.string === cursor.stringIndex);
    if (!exists) return;

    commitScoreChange((draft) => {
      const targetBeat = draft.measures[cursor.measureIndex]?.beats[cursor.beatIndex];
      if (!targetBeat) return;
      const note = targetBeat.notes.find((n) => n.string === cursor.stringIndex);
      if (!note) return;
      const nextTech: NoteTechniques = { ...(note.techniques ?? {}) };
      updater(nextTech);
      note.techniques = cleanNoteTechniques(nextTech);
    });
    set({ pendingDigit: null });
  };

  const updateCurrentBeatTechniques = (updater: (tech: BeatTechniques) => void) => {
    const { score, cursor } = get();
    const beat = score.measures[cursor.measureIndex]?.beats[cursor.beatIndex];
    if (!beat) return;

    commitScoreChange((draft) => {
      const targetBeat = draft.measures[cursor.measureIndex]?.beats[cursor.beatIndex];
      if (!targetBeat) return;
      const nextTech: BeatTechniques = { ...(targetBeat.techniques ?? {}) };
      updater(nextTech);
      targetBeat.techniques = cleanBeatTechniques(nextTech);
    });
    set({ pendingDigit: null });
  };

  return {
    score: initialScore,
    cursor: {
      measureIndex: 0,
      beatIndex: 0,
      stringIndex: 6,
      editMode: 'tab',
      staffStep: 0,
      accidental: 0,
    },
    activeDuration: initialScore.measures[0].beats[0].duration,
    currentFilePath: null,
    isDirty: false,

    past: [],
    future: [],
    pendingDigit: null,

    isPlaying: false,
    isMetronomeEnabled: false,
    isLooping: false,
    loopStartMeasure: 1,
    loopEndMeasure: initialScore.measures.length,
    playbackSpeed: 1,
    playbackPosition: null,
    soundFontMissing: false,
    soundFontBannerDismissed: false,
    soundFontPath: 'public/soundfont/default.sf2',
    statusMessage: null,

    newProject: () => {
      const blank = createBlankScore();
      set({
        score: blank,
        cursor: {
          measureIndex: 0,
          beatIndex: 0,
          stringIndex: 1,
          editMode: 'tab',
          staffStep: 0,
          accidental: 0,
        },
        activeDuration: blank.measures[0].beats[0].duration,
        currentFilePath: null,
        isDirty: false,
        past: [],
        future: [],
        pendingDigit: null,
        isPlaying: false,
        isLooping: false,
        loopStartMeasure: 1,
        loopEndMeasure: blank.measures.length,
        playbackPosition: null,
        statusMessage: 'Created new blank composition',
      });
    },

    loadScore: (score, filePath = null) => {
      const normalized = cloneScore(score);
      const firstDuration = normalized.measures[0]?.beats[0]?.duration ?? 4;
      set({
        score: normalized,
        cursor: {
          measureIndex: 0,
          beatIndex: 0,
          stringIndex: 1,
          editMode: 'tab',
          staffStep: 0,
          accidental: 0,
        },
        activeDuration: firstDuration,
        currentFilePath: filePath,
        isDirty: false,
        past: [],
        future: [],
        pendingDigit: null,
        isPlaying: false,
        isLooping: false,
        loopStartMeasure: 1,
        loopEndMeasure: normalized.measures.length,
        playbackPosition: null,
      });
    },

    markSaved: (filePath) => {
      set({
        currentFilePath: filePath,
        isDirty: false,
        statusMessage: `Saved to ${filePath}`,
      });
    },

    setTitle: (title) => {
      commitScoreChange((draft) => {
        draft.title = title;
      });
    },

    setArtist: (artist) => {
      commitScoreChange((draft) => {
        draft.artist = artist;
      });
    },

    setTempo: (tempo) => {
      const clamped = Math.max(MIN_TEMPO, Math.min(MAX_TEMPO, Math.round(tempo)));
      if (clamped === get().score.tempo) return;
      commitScoreChange((draft) => {
        draft.tempo = clamped;
      });
    },

    setTimeSignature: (numerator, denominator) => {
      const num = Math.max(1, Math.min(16, Math.round(numerator)));
      const den = (DURATIONS as readonly number[]).includes(denominator) ? denominator : 4;
      commitScoreChange((draft) => {
        draft.timeSignature = [num, den];
      });
    },

    setTuning: (tuning) => {
      if (tuning.length !== 6) return;
      commitScoreChange((draft) => {
        draft.tuning = [...tuning];
      });
    },

    setCursor: (partial) => {
      const state = get();
      const nextCursor = clampCursor(state.score, { ...state.cursor, ...partial });
      const beat = state.score.measures[nextCursor.measureIndex]?.beats[nextCursor.beatIndex];
      set({
        cursor: nextCursor,
        activeDuration: beat ? beat.duration : state.activeDuration,
        pendingDigit: null,
      });
    },

    toggleEditMode: () => {
      const { score, cursor } = get();
      if (cursor.editMode === 'tab') {
        const beat = score.measures[cursor.measureIndex]?.beats[cursor.beatIndex];
        const noteOnString =
          beat && !beat.isRest
            ? beat.notes.find((n) => n.string === cursor.stringIndex) ?? beat.notes[0]
            : undefined;
        if (noteOnString) {
          const mapped = midiToStaffStep(noteToMidi(noteOnString, score.tuning));
          get().setCursor({
            editMode: 'notation',
            staffStep: mapped.staffStep,
            accidental: mapped.accidental,
          });
        } else {
          get().setCursor({ editMode: 'notation', accidental: 0 });
        }
      } else {
        get().setCursor({ editMode: 'tab', accidental: 0 });
      }
    },

    moveCursorLeft: () => {
      const { score, cursor } = get();
      if (cursor.beatIndex > 0) {
        get().setCursor({ beatIndex: cursor.beatIndex - 1, accidental: 0 });
        return;
      }
      if (cursor.measureIndex > 0) {
        const prevMeasureIndex = cursor.measureIndex - 1;
        const prevBeatIndex = Math.max(0, score.measures[prevMeasureIndex].beats.length - 1);
        get().setCursor({
          measureIndex: prevMeasureIndex,
          beatIndex: prevBeatIndex,
          accidental: 0,
        });
      }
    },

    moveCursorRight: () => {
      const { score, cursor, activeDuration } = get();
      const currentMeasure = score.measures[cursor.measureIndex];
      if (!currentMeasure) return;

      if (cursor.beatIndex < currentMeasure.beats.length - 1) {
        get().setCursor({ beatIndex: cursor.beatIndex + 1, accidental: 0 });
        return;
      }

      if (cursor.measureIndex < score.measures.length - 1) {
        get().setCursor({
          measureIndex: cursor.measureIndex + 1,
          beatIndex: 0,
          accidental: 0,
        });
        return;
      }

      const [num, den] = score.timeSignature;
      const measureCapacity = num / den;
      const usedCapacity = getMeasureDurationFraction(currentMeasure);

      if (usedCapacity < measureCapacity - 1e-6) {
        const nextBeatIndex = currentMeasure.beats.length;
        commitScoreChange(
          (draft) => {
            draft.measures[cursor.measureIndex].beats.push(createRestBeat(activeDuration));
          },
          {
            nextCursor: {
              ...cursor,
              measureIndex: cursor.measureIndex,
              beatIndex: nextBeatIndex,
              accidental: 0,
            },
          },
        );
      } else {
        const nextMeasureIndex = score.measures.length;
        commitScoreChange(
          (draft) => {
            draft.measures.push({
              id: createId('measure'),
              beats: [createRestBeat(activeDuration)],
            });
          },
          {
            nextCursor: {
              ...cursor,
              measureIndex: nextMeasureIndex,
              beatIndex: 0,
              accidental: 0,
            },
          },
        );
      }
      set({ pendingDigit: null });
    },

    moveCursorUp: () => {
      const { cursor } = get();
      if (cursor.editMode === 'notation') {
        get().setCursor({
          staffStep: clampStaffStep(cursor.staffStep + 1),
          accidental: 0,
        });
        return;
      }
      if (cursor.stringIndex > 1) {
        get().setCursor({ stringIndex: (cursor.stringIndex - 1) as StringNumber });
      }
    },

    moveCursorDown: () => {
      const { cursor } = get();
      if (cursor.editMode === 'notation') {
        get().setCursor({
          staffStep: clampStaffStep(cursor.staffStep - 1),
          accidental: 0,
        });
        return;
      }
      if (cursor.stringIndex < 6) {
        get().setCursor({ stringIndex: (cursor.stringIndex + 1) as StringNumber });
      }
    },

    toggleSharpAccidental: () => {
      const { cursor } = get();
      const nextAcc: StaffAccidental = cursor.accidental === 1 ? 0 : 1;
      get().setCursor({ accidental: nextAcc });
    },

    nudgeAccidental: (delta) => {
      const { score, cursor } = get();
      if (cursor.editMode !== 'notation') return;

      const prevMidi = staffStepToMidi(cursor.staffStep, cursor.accidental);
      const nextAcc = Math.max(-1, Math.min(1, cursor.accidental + delta)) as StaffAccidental;
      const nextMidi = staffStepToMidi(cursor.staffStep, nextAcc);

      const beat = score.measures[cursor.measureIndex]?.beats[cursor.beatIndex];
      const existingAtPitch =
        beat && !beat.isRest
          ? beat.notes.find((n) => noteToMidi(n, score.tuning) === prevMidi)
          : undefined;

      if (existingAtPitch && nextMidi !== prevMidi) {
        const others = beat.notes.filter((n) => n.string !== existingAtPitch.string);
        const remapped = mapMidiToPlayableNote(nextMidi, score.tuning, others);
        if (remapped) {
          commitScoreChange(
            (draft) => {
              const targetBeat = draft.measures[cursor.measureIndex]?.beats[cursor.beatIndex];
              if (!targetBeat) return;
              const nextNotes = targetBeat.notes.filter(
                (n) => n.string !== existingAtPitch.string,
              );
              nextNotes.push({
                ...remapped,
                ...(existingAtPitch.techniques ? { techniques: existingAtPitch.techniques } : {}),
              });
              nextNotes.sort((a, b) => a.string - b.string);
              targetBeat.notes = nextNotes;
              targetBeat.isRest = false;
            },
            {
              nextCursor: {
                ...cursor,
                stringIndex: remapped.string,
                accidental: nextAcc,
              },
            },
          );
          return;
        }
      }

      get().setCursor({ accidental: nextAcc });
    },

    toggleNoteAtStaffStep: () => {
      const { score, cursor } = get();
      const targetBeat = score.measures[cursor.measureIndex]?.beats[cursor.beatIndex];
      if (!targetBeat) return;

      const targetMidi = staffStepToMidi(cursor.staffStep, cursor.accidental);
      const activeNotes = targetBeat.isRest ? [] : targetBeat.notes;
      const matchingNote = activeNotes.find((n) => noteToMidi(n, score.tuning) === targetMidi);

      if (matchingNote) {
        commitScoreChange((draft) => {
          const beat = draft.measures[cursor.measureIndex]?.beats[cursor.beatIndex];
          if (!beat) return;
          beat.notes = beat.notes.filter((n) => n.string !== matchingNote.string);
          if (beat.notes.length === 0) {
            beat.isRest = true;
          }
        });
        set({ pendingDigit: null });
        return;
      }

      const mapped = mapMidiToPlayableNote(targetMidi, score.tuning, activeNotes);
      if (!mapped) {
        set({
          statusMessage: `Pitch ${staffStepToLabel(cursor.staffStep, cursor.accidental)} is outside playable range or all strings are occupied`,
        });
        return;
      }

      commitScoreChange(
        (draft) => {
          const beat = draft.measures[cursor.measureIndex]?.beats[cursor.beatIndex];
          if (!beat) return;
          const baseNotes = beat.isRest ? [] : [...beat.notes];
          baseNotes.push(mapped);
          baseNotes.sort((a, b) => a.string - b.string);
          beat.notes = baseNotes;
          beat.isRest = false;
        },
        {
          nextCursor: {
            ...cursor,
            stringIndex: mapped.string,
          },
        },
      );
      set({
        pendingDigit: null,
        statusMessage: `Inserted ${staffStepToLabel(cursor.staffStep, cursor.accidental)} on S${mapped.string} · Fret ${mapped.fret}`,
      });
    },

    setFret: (fret) => {
      const clampedFret = Math.max(MIN_FRET, Math.min(MAX_FRET, Math.round(fret)));
      const { cursor } = get();
      commitScoreChange((draft) => {
        const beat = draft.measures[cursor.measureIndex]?.beats[cursor.beatIndex];
        if (!beat) return;
        const existing = beat.isRest
          ? undefined
          : beat.notes.find((n) => n.string === cursor.stringIndex);
        const baseNotes = beat.isRest
          ? []
          : beat.notes.filter((n) => n.string !== cursor.stringIndex);
        baseNotes.push({
          string: cursor.stringIndex,
          fret: clampedFret,
          ...(existing?.techniques ? { techniques: existing.techniques } : {}),
        });
        baseNotes.sort((a, b) => a.string - b.string);
        beat.notes = baseNotes;
        beat.isRest = false;
      });
      set({ pendingDigit: null });
    },

    inputFretDigit: (digit, now = Date.now()) => {
      if (digit < 0 || digit > 9) return;
      const state = get();
      const { cursor, pendingDigit } = state;

      const isContinuation =
        pendingDigit !== null &&
        pendingDigit.measureIndex === cursor.measureIndex &&
        pendingDigit.beatIndex === cursor.beatIndex &&
        pendingDigit.stringIndex === cursor.stringIndex &&
        now - pendingDigit.timestamp <= TWO_DIGIT_WINDOW_MS &&
        (pendingDigit.digit === 1 || pendingDigit.digit === 2);

      if (isContinuation) {
        const combined = Math.min(MAX_FRET, pendingDigit.digit * 10 + digit);
        commitScoreChange(
          (draft) => {
            const beat = draft.measures[cursor.measureIndex]?.beats[cursor.beatIndex];
            if (!beat) return;
            const existing = beat.isRest
              ? undefined
              : beat.notes.find((n) => n.string === cursor.stringIndex);
            const baseNotes = beat.isRest
              ? []
              : beat.notes.filter((n) => n.string !== cursor.stringIndex);
            baseNotes.push({
              string: cursor.stringIndex,
              fret: combined,
              ...(existing?.techniques ? { techniques: existing.techniques } : {}),
            });
            baseNotes.sort((a, b) => a.string - b.string);
            beat.notes = baseNotes;
            beat.isRest = false;
          },
          { coalesceHistory: true },
        );
        set({ pendingDigit: null });
        return;
      }

      commitScoreChange((draft) => {
        const beat = draft.measures[cursor.measureIndex]?.beats[cursor.beatIndex];
        if (!beat) return;
        const existing = beat.isRest
          ? undefined
          : beat.notes.find((n) => n.string === cursor.stringIndex);
        const baseNotes = beat.isRest
          ? []
          : beat.notes.filter((n) => n.string !== cursor.stringIndex);
        baseNotes.push({
          string: cursor.stringIndex,
          fret: digit,
          ...(existing?.techniques ? { techniques: existing.techniques } : {}),
        });
        baseNotes.sort((a, b) => a.string - b.string);
        beat.notes = baseNotes;
        beat.isRest = false;
      });

      if (digit === 1 || digit === 2) {
        set({
          pendingDigit: {
            digit,
            timestamp: now,
            measureIndex: cursor.measureIndex,
            beatIndex: cursor.beatIndex,
            stringIndex: cursor.stringIndex,
          },
        });
      } else {
        set({ pendingDigit: null });
      }
    },

    deleteCurrentNote: () => {
      const { cursor, score } = get();
      const targetBeat = score.measures[cursor.measureIndex]?.beats[cursor.beatIndex];
      if (!targetBeat) return;

      if (cursor.editMode === 'notation') {
        if (targetBeat.isRest || targetBeat.notes.length === 0) return;
        const targetMidi = staffStepToMidi(cursor.staffStep, cursor.accidental);
        const exactMatch = targetBeat.notes.find(
          (n) => noteToMidi(n, score.tuning) === targetMidi,
        );
        const stepMatch =
          exactMatch ??
          targetBeat.notes.find(
            (n) => midiToStaffStep(noteToMidi(n, score.tuning)).staffStep === cursor.staffStep,
          );
        if (!stepMatch) return;

        commitScoreChange((draft) => {
          const beat = draft.measures[cursor.measureIndex]?.beats[cursor.beatIndex];
          if (!beat) return;
          beat.notes = beat.notes.filter((n) => n.string !== stepMatch.string);
          if (beat.notes.length === 0) {
            beat.isRest = true;
          }
        });
        set({ pendingDigit: null });
        return;
      }

      const hasNoteOnString = targetBeat.notes.some((n) => n.string === cursor.stringIndex);
      if (!hasNoteOnString && targetBeat.isRest) return;

      commitScoreChange((draft) => {
        const beat = draft.measures[cursor.measureIndex]?.beats[cursor.beatIndex];
        if (!beat) return;
        beat.notes = beat.notes.filter((n) => n.string !== cursor.stringIndex);
        if (beat.notes.length === 0) {
          beat.isRest = true;
        }
      });
      set({ pendingDigit: null });
    },

    toggleRest: () => {
      const { cursor, score } = get();
      const targetBeat = score.measures[cursor.measureIndex]?.beats[cursor.beatIndex];
      if (!targetBeat) return;

      if (targetBeat.isRest && targetBeat.notes.length === 0) return;

      commitScoreChange((draft) => {
        const beat = draft.measures[cursor.measureIndex]?.beats[cursor.beatIndex];
        if (!beat) return;
        beat.isRest = !beat.isRest;
      });
      set({ pendingDigit: null });
    },

    setBeatDuration: (duration) => {
      const { cursor, score } = get();
      const targetBeat = score.measures[cursor.measureIndex]?.beats[cursor.beatIndex];
      if (!targetBeat) {
        set({ activeDuration: duration });
        return;
      }
      if (targetBeat.duration === duration) {
        set({ activeDuration: duration });
        return;
      }
      commitScoreChange((draft) => {
        const beat = draft.measures[cursor.measureIndex]?.beats[cursor.beatIndex];
        if (beat) {
          beat.duration = duration;
        }
      });
      set({ activeDuration: duration, pendingDigit: null });
    },

    increaseDuration: () => {
      const { activeDuration } = get();
      const idx = DURATIONS.indexOf(activeDuration);
      if (idx > 0) {
        get().setBeatDuration(DURATIONS[idx - 1]);
      }
    },

    decreaseDuration: () => {
      const { activeDuration } = get();
      const idx = DURATIONS.indexOf(activeDuration);
      if (idx >= 0 && idx < DURATIONS.length - 1) {
        get().setBeatDuration(DURATIONS[idx + 1]);
      }
    },

    // Phase 2 Technique actions
    toggleHammerOnPullOff: () => {
      updateCurrentNoteTechniques((tech) => {
        tech.hammerOnPullOff = !tech.hammerOnPullOff;
      });
    },

    cycleSlide: () => {
      updateCurrentNoteTechniques((tech) => {
        if (!tech.slide) {
          tech.slide = 'legato';
        } else if (tech.slide === 'legato') {
          tech.slide = 'shift';
        } else {
          delete tech.slide;
        }
      });
    },

    setSlide: (slide) => {
      updateCurrentNoteTechniques((tech) => {
        if (slide) {
          tech.slide = slide;
        } else {
          delete tech.slide;
        }
      });
    },

    toggleVibrato: () => {
      updateCurrentNoteTechniques((tech) => {
        tech.vibrato = !tech.vibrato;
      });
    },

    cycleBend: () => {
      updateCurrentNoteTechniques((tech) => {
        if (!tech.bend) {
          tech.bend = 'half';
        } else if (tech.bend === 'half') {
          tech.bend = 'full';
        } else {
          delete tech.bend;
        }
      });
    },

    setBend: (bend) => {
      updateCurrentNoteTechniques((tech) => {
        if (bend) {
          tech.bend = bend;
        } else {
          delete tech.bend;
        }
      });
    },

    toggleGhostNote: () => {
      updateCurrentNoteTechniques((tech) => {
        tech.ghostNote = !tech.ghostNote;
      });
    },

    togglePalmMute: () => {
      const { score, cursor } = get();
      const beat = score.measures[cursor.measureIndex]?.beats[cursor.beatIndex];
      if (!beat || beat.isRest || beat.notes.length === 0) return;
      updateCurrentBeatTechniques((tech) => {
        tech.palmMute = !tech.palmMute;
      });
    },

    toggleDotted: () => {
      updateCurrentBeatTechniques((tech) => {
        tech.dotted = !tech.dotted;
      });
    },

    addMeasure: () => {
      const { score, cursor } = get();
      const newIndex = score.measures.length;
      commitScoreChange(
        (draft) => {
          draft.measures.push(createEmptyMeasure(draft.timeSignature));
        },
        {
          nextCursor: {
            ...cursor,
            measureIndex: newIndex,
            beatIndex: 0,
            accidental: 0,
          },
        },
      );
      set({ pendingDigit: null });
    },

    deleteMeasure: (measureIndex) => {
      const { score, cursor } = get();
      const idx = measureIndex ?? cursor.measureIndex;
      if (idx < 0 || idx >= score.measures.length) return;

      if (score.measures.length === 1) {
        commitScoreChange(
          (draft) => {
            draft.measures = [createEmptyMeasure(draft.timeSignature)];
          },
          {
            nextCursor: { ...cursor, measureIndex: 0, beatIndex: 0, accidental: 0 },
          },
        );
        set({ pendingDigit: null });
        return;
      }

      const nextMeasureIdx = Math.min(idx, score.measures.length - 2);
      commitScoreChange(
        (draft) => {
          draft.measures.splice(idx, 1);
        },
        {
          nextCursor: {
            ...cursor,
            measureIndex: nextMeasureIdx,
            beatIndex: 0,
            accidental: 0,
          },
        },
      );
      set({ pendingDigit: null });
    },

    appendMeasures: (incoming) => {
      if (incoming.length === 0) return;
      const { score, cursor } = get();
      const firstNewIndex = score.measures.length;
      const cloned: Measure[] = incoming.map((m) => ({
        id: createId('measure'),
        beats: m.beats.map((b) => ({
          ...b,
          id: createId('beat'),
          techniques: b.techniques ? { ...b.techniques } : undefined,
          notes: b.notes.map((n) => ({
            ...n,
            techniques: n.techniques ? { ...n.techniques } : undefined,
          })),
        })),
      }));

      commitScoreChange(
        (draft) => {
          draft.measures.push(...cloned);
        },
        {
          nextCursor: {
            ...cursor,
            measureIndex: firstNewIndex,
            beatIndex: 0,
            accidental: 0,
          },
        },
      );
      set({
        pendingDigit: null,
        statusMessage: `Appended ${cloned.length} transcribed measure${cloned.length === 1 ? '' : 's'}`,
      });
    },

    replaceMeasures: (incoming) => {
      if (incoming.length === 0) return;
      const { cursor } = get();
      const cloned: Measure[] = incoming.map((m) => ({
        id: createId('measure'),
        beats: m.beats.map((b) => ({
          ...b,
          id: createId('beat'),
          techniques: b.techniques ? { ...b.techniques } : undefined,
          notes: b.notes.map((n) => ({
            ...n,
            techniques: n.techniques ? { ...n.techniques } : undefined,
          })),
        })),
      }));

      commitScoreChange(
        (draft) => {
          draft.measures = cloned;
        },
        {
          nextCursor: {
            ...cursor,
            measureIndex: 0,
            beatIndex: 0,
            stringIndex: 1,
            accidental: 0,
          },
        },
      );
      set({
        pendingDigit: null,
        statusMessage: `Replaced score with ${cloned.length} transcribed measure${cloned.length === 1 ? '' : 's'}`,
      });
    },

    undo: () => {
      const { past, score, future, cursor, loopStartMeasure, loopEndMeasure } = get();
      if (past.length === 0) return;
      const previous = past[past.length - 1];
      const nextPast = past.slice(0, -1);
      const nextCursor = clampCursor(previous, cursor);
      const beat = previous.measures[nextCursor.measureIndex]?.beats[nextCursor.beatIndex];
      const loopRange = clampLoopRange(previous.measures.length, loopStartMeasure, loopEndMeasure);

      set({
        score: previous,
        cursor: nextCursor,
        activeDuration: beat ? beat.duration : 4,
        past: nextPast,
        future: [cloneScore(score), ...future.slice(0, MAX_HISTORY - 1)],
        pendingDigit: null,
        isDirty: true,
        ...loopRange,
      });
    },

    redo: () => {
      const { future, score, past, cursor, loopStartMeasure, loopEndMeasure } = get();
      if (future.length === 0) return;
      const next = future[0];
      const nextFuture = future.slice(1);
      const nextCursor = clampCursor(next, cursor);
      const beat = next.measures[nextCursor.measureIndex]?.beats[nextCursor.beatIndex];
      const loopRange = clampLoopRange(next.measures.length, loopStartMeasure, loopEndMeasure);

      set({
        score: next,
        cursor: nextCursor,
        activeDuration: beat ? beat.duration : 4,
        past: [...past.slice(-(MAX_HISTORY - 1)), cloneScore(score)],
        future: nextFuture,
        pendingDigit: null,
        isDirty: true,
        ...loopRange,
      });
    },

    setIsPlaying: (isPlaying) => set({ isPlaying }),
    toggleMetronome: () => set((s) => ({ isMetronomeEnabled: !s.isMetronomeEnabled })),
    toggleLooping: () =>
      set((s) => {
        const range = clampLoopRange(s.score.measures.length, s.loopStartMeasure, s.loopEndMeasure);
        return { isLooping: !s.isLooping, ...range };
      }),
    setLoopStartMeasure: (measure) =>
      set((s) => {
        const max = Math.max(1, s.score.measures.length);
        const start = Math.max(1, Math.min(max, Math.round(measure)));
        const end = Math.max(start, Math.min(max, s.loopEndMeasure));
        return { loopStartMeasure: start, loopEndMeasure: end };
      }),
    setLoopEndMeasure: (measure) =>
      set((s) => {
        const max = Math.max(1, s.score.measures.length);
        const end = Math.max(1, Math.min(max, Math.round(measure)));
        const start = Math.min(s.loopStartMeasure, end);
        return { loopStartMeasure: start, loopEndMeasure: end };
      }),
    setPlaybackSpeed: (playbackSpeed) => set({ playbackSpeed }),
    setPlaybackPosition: (playbackPosition) => set({ playbackPosition }),
    setSoundFontStatus: (soundFontMissing, path) =>
      set((s) => ({
        soundFontMissing,
        soundFontPath: path ?? s.soundFontPath,
      })),
    dismissSoundFontBanner: () => set({ soundFontBannerDismissed: true }),
    setStatusMessage: (statusMessage) => set({ statusMessage }),
  };
});
