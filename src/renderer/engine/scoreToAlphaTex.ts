import {
  Beat,
  BeatTechniques,
  MAX_FRET,
  MAX_TEMPO,
  Measure,
  MIN_FRET,
  MIN_TEMPO,
  Note,
  NoteTechniques,
  Score,
  STANDARD_TUNING,
} from '../types/score';

/**
 * Escapes double quotes and backslashes for alphaTex string literals.
 */
function escapeAlphaTexString(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').trim();
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(value)));
}

/**
 * Collects alphaTex note-level effect tokens for a note.
 */
function getNoteEffectTokens(techniques?: NoteTechniques, palmMute?: boolean): string[] {
  const tokens: string[] = [];
  if (techniques?.hammerOnPullOff) {
    tokens.push('h');
  }
  if (techniques?.slide === 'legato') {
    tokens.push('sl');
  } else if (techniques?.slide === 'shift') {
    tokens.push('ss');
  }
  if (techniques?.vibrato) {
    tokens.push('v');
  }
  if (techniques?.bend === 'half') {
    tokens.push('b (0 2)');
  } else if (techniques?.bend === 'full') {
    tokens.push('b (0 4)');
  }
  if (techniques?.ghostNote) {
    tokens.push('g');
  }
  if (palmMute) {
    tokens.push('pm');
  }
  return tokens;
}

/**
 * Collects alphaTex beat-level effect tokens for a beat.
 */
function getBeatEffectTokens(techniques?: BeatTechniques): string[] {
  const tokens: string[] = [];
  if (techniques?.dotted) {
    tokens.push('d');
  }
  return tokens;
}

/**
 * Serializes a single Note into alphaTex `fret.string{effects}` notation.
 */
function serializeNote(note: Note, palmMute = false): string {
  const fret = clamp(note.fret, MIN_FRET, MAX_FRET);
  const str = clamp(note.string, 1, 6);
  const noteEffects = getNoteEffectTokens(note.techniques, palmMute);
  const effectsBlock = noteEffects.length > 0 ? `{${noteEffects.join(' ')}}` : '';
  return `${fret}.${str}${effectsBlock}`;
}

/**
 * Serializes a single Beat into alphaTex beat notation.
 * - Rest or empty notes -> `r.<duration>{beatEffects}`
 * - Single note         -> `<fret>.<string>{noteEffects}.<duration>{beatEffects}`
 * - Multiple notes      -> `(<fret>.<string>{noteEffects} ...).<duration>{beatEffects}`
 */
export function serializeBeat(beat: Beat): string {
  const duration = beat.duration;
  const beatEffects = getBeatEffectTokens(beat.techniques);
  const beatEffectsBlock = beatEffects.length > 0 ? `{${beatEffects.join(' ')}}` : '';

  if (beat.isRest || beat.notes.length === 0) {
    return `r.${duration}${beatEffectsBlock}`;
  }

  // Deduplicate by string (keeping last occurrence) and sort from string 6 (low) to string 1 (high)
  const byString = new Map<number, Note>();
  for (const note of beat.notes) {
    byString.set(note.string, note);
  }
  const uniqueNotes = Array.from(byString.values()).sort((a, b) => b.string - a.string);
  const isPalmMuted = Boolean(beat.techniques?.palmMute);

  if (uniqueNotes.length === 1) {
    return `${serializeNote(uniqueNotes[0], isPalmMuted)}.${duration}${beatEffectsBlock}`;
  }

  const chordBody = uniqueNotes.map((n) => serializeNote(n, isPalmMuted)).join(' ');
  return `(${chordBody}).${duration}${beatEffectsBlock}`;
}

/**
 * Serializes a single Measure into space-separated alphaTex beats.
 */
function serializeMeasure(measure: Measure, isFirst: boolean, timeSignature: [number, number]): string {
  const prefix = isFirst ? `\\ts ${timeSignature[0]} ${timeSignature[1]} ` : '';
  if (measure.beats.length === 0) {
    return `${prefix}r.1`;
  }
  const beatsTex = measure.beats.map(serializeBeat).join(' ');
  return `${prefix}${beatsTex}`;
}

/**
 * Pure serializer converting the Zustand Score state into valid alphaTex notation
 * for `@coderline/alphatab` (synchronized Standard Notation + 6-string Tablature).
 */
export function scoreToAlphaTex(score: Score): string {
  const title = escapeAlphaTexString(score.title || 'Untitled');
  const artist = escapeAlphaTexString(score.artist || 'Unknown Artist');
  const tempo = clamp(score.tempo || 120, MIN_TEMPO, MAX_TEMPO);
  const tuning =
    score.tuning && score.tuning.length === 6 ? score.tuning : [...STANDARD_TUNING];
  const [numerator, denominator] = score.timeSignature ?? [4, 4];

  const headerLines = [
    `\\title "${title}"`,
    `\\artist "${artist}"`,
    `\\tempo ${tempo}`,
    `\\instrument 25`,
    `\\tuning ${tuning.join(' ')}`,
    '.',
  ];

  const measures = score.measures.length > 0 ? score.measures : [{ id: 'empty', beats: [] }];
  const measureStrings = measures.map((measure, index) =>
    serializeMeasure(measure, index === 0, [numerator, denominator]),
  );

  return `${headerLines.join('\n')}\n${measureStrings.join(' |\n')}`;
}
