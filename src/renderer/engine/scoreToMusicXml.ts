import {
  Beat,
  Duration,
  MAX_FRET,
  MAX_TEMPO,
  MIN_FRET,
  MIN_TEMPO,
  Note,
  Score,
  STANDARD_TUNING,
} from '../types/score';

export interface MusicXmlPitch {
  step: 'C' | 'D' | 'E' | 'F' | 'G' | 'A' | 'B';
  alter?: number;
  octave: number;
}

const DIVISIONS_PER_QUARTER = 8;

const STEP_TO_SEMITONE: Record<string, number> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};

const SEMITONE_TO_PITCH: readonly { step: MusicXmlPitch['step']; alter?: number }[] = [
  { step: 'C' },
  { step: 'C', alter: 1 },
  { step: 'D' },
  { step: 'D', alter: 1 },
  { step: 'E' },
  { step: 'F' },
  { step: 'F', alter: 1 },
  { step: 'G' },
  { step: 'G', alter: 1 },
  { step: 'A' },
  { step: 'A', alter: 1 },
  { step: 'B' },
];

const DURATION_TO_TYPE: Record<Duration, string> = {
  1: 'whole',
  2: 'half',
  4: 'quarter',
  8: 'eighth',
  16: '16th',
};

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(value)));
}

/**
 * Parses a scientific pitch string (e.g. 'E4', 'Eb4', 'F#3') into MusicXML pitch parts.
 */
export function parseTuningNote(noteStr: string): MusicXmlPitch {
  const match = noteStr.trim().match(/^([A-Ga-g])([#b]?)(-?\d+)$/);
  if (!match) {
    return { step: 'E', octave: 4 };
  }
  const step = match[1].toUpperCase() as MusicXmlPitch['step'];
  const accidental = match[2];
  const octave = Number.parseInt(match[3], 10);
  const alter = accidental === '#' ? 1 : accidental === 'b' ? -1 : undefined;
  return alter !== undefined ? { step, alter, octave } : { step, octave };
}

/**
 * Converts a MusicXmlPitch into its MIDI note number (C4 = 60).
 */
export function pitchToMidi(pitch: MusicXmlPitch): number {
  const base = STEP_TO_SEMITONE[pitch.step] ?? 0;
  const alter = pitch.alter ?? 0;
  return (pitch.octave + 1) * 12 + base + alter;
}

/**
 * Calculates the exact sounding MusicXML pitch for a guitar string + fret.
 */
export function calculateNotePitch(
  tuning: readonly string[],
  stringNumber: number,
  fret: number,
): MusicXmlPitch {
  const safeTuning = tuning.length === 6 ? tuning : STANDARD_TUNING;
  const clampedString = clamp(stringNumber, 1, 6);
  const clampedFret = clamp(fret, MIN_FRET, MAX_FRET);
  const openPitch = parseTuningNote(safeTuning[clampedString - 1]);

  if (clampedFret === 0) {
    return openPitch;
  }

  const midi = pitchToMidi(openPitch) + clampedFret;
  const octave = Math.floor(midi / 12) - 1;
  const pitchClass = ((midi % 12) + 12) % 12;
  const template = SEMITONE_TO_PITCH[pitchClass];
  return template.alter !== undefined
    ? { step: template.step, alter: template.alter, octave }
    : { step: template.step, octave };
}

function getMusicXmlDuration(duration: Duration, dotted: boolean): number {
  const base = (DIVISIONS_PER_QUARTER * 4) / duration;
  return dotted ? Math.round(base * 1.5) : base;
}

function serializePitchXml(pitch: MusicXmlPitch, indent: string): string {
  const lines = [`${indent}<pitch>`, `${indent}  <step>${pitch.step}</step>`];
  if (pitch.alter !== undefined && pitch.alter !== 0) {
    lines.push(`${indent}  <alter>${pitch.alter}</alter>`);
  }
  lines.push(`${indent}  <octave>${pitch.octave}</octave>`);
  lines.push(`${indent}</pitch>`);
  return lines.join('\n');
}

function serializeStaffTuningXml(tuning: readonly string[]): string {
  const safeTuning = tuning.length === 6 ? tuning : STANDARD_TUNING;
  // MusicXML staff-tuning line="1" is the bottom line (string 6, low E)
  // and line="6" is the top line (string 1, high E).
  const lines: string[] = [];
  for (let line = 1; line <= 6; line += 1) {
    const stringIndex = 6 - line; // line 1 -> index 5 (string 6), line 6 -> index 0 (string 1)
    const parsed = parseTuningNote(safeTuning[stringIndex]);
    lines.push(`          <staff-tuning line="${line}">`);
    lines.push(`            <tuning-step>${parsed.step}</tuning-step>`);
    if (parsed.alter !== undefined && parsed.alter !== 0) {
      lines.push(`            <tuning-alter>${parsed.alter}</tuning-alter>`);
    }
    lines.push(`            <tuning-octave>${parsed.octave}</tuning-octave>`);
    lines.push(`          </staff-tuning>`);
  }
  return lines.join('\n');
}

interface ActiveConnections {
  hammerPullByString: Map<number, 'hammer' | 'pull'>;
  slideByString: Map<number, 'legato' | 'shift'>;
}

function findNextNoteOnString(
  allBeats: readonly Beat[],
  currentFlatIndex: number,
  stringNumber: number,
): Note | undefined {
  const nextBeat = allBeats[currentFlatIndex + 1];
  if (!nextBeat || nextBeat.isRest) return undefined;
  return nextBeat.notes.find((n) => n.string === stringNumber);
}

function serializeNoteXml(
  note: Note,
  beat: Beat,
  isChordMember: boolean,
  tuning: readonly string[],
  allBeats: readonly Beat[],
  flatBeatIndex: number,
  connections: ActiveConnections,
): string {
  const dotted = Boolean(beat.techniques?.dotted);
  const xmlDuration = getMusicXmlDuration(beat.duration, dotted);
  const xmlType = DURATION_TO_TYPE[beat.duration] ?? 'quarter';
  const pitch = calculateNotePitch(tuning, note.string, note.fret);
  const clampedFret = clamp(note.fret, MIN_FRET, MAX_FRET);
  const clampedString = clamp(note.string, 1, 6);
  const tech = note.techniques;

  const lines: string[] = ['      <note>'];
  if (isChordMember) {
    lines.push('        <chord/>');
  }
  lines.push(serializePitchXml(pitch, '        '));
  lines.push(`        <duration>${xmlDuration}</duration>`);
  lines.push('        <voice>1</voice>');
  lines.push(`        <type>${xmlType}</type>`);
  if (dotted) {
    lines.push('        <dot/>');
  }
  if (tech?.ghostNote) {
    lines.push('        <notehead parentheses="yes">normal</notehead>');
  }

  // Build <notations>
  const technicalLines: string[] = [
    `            <string>${clampedString}</string>`,
    `            <fret>${clampedFret}</fret>`,
  ];
  const notationExtras: string[] = [];

  // Close incoming hammer-on / pull-off from previous beat on same string
  const incomingHp = connections.hammerPullByString.get(clampedString);
  if (incomingHp) {
    if (incomingHp === 'hammer') {
      technicalLines.push('            <hammer-on type="stop" number="1"/>');
    } else {
      technicalLines.push('            <pull-off type="stop" number="1"/>');
    }
    connections.hammerPullByString.delete(clampedString);
  }

  // Close incoming slide from previous beat on same string
  const incomingSlide = connections.slideByString.get(clampedString);
  if (incomingSlide) {
    notationExtras.push('          <slide type="stop" number="1"/>');
    if (incomingSlide === 'legato') {
      notationExtras.push('          <slur type="stop" number="1"/>');
    }
    connections.slideByString.delete(clampedString);
  }

  // Outgoing hammer-on / pull-off
  if (tech?.hammerOnPullOff) {
    const nextNote = findNextNoteOnString(allBeats, flatBeatIndex, clampedString);
    const kind: 'hammer' | 'pull' =
      nextNote && nextNote.fret < clampedFret ? 'pull' : 'hammer';
    if (kind === 'hammer') {
      technicalLines.push('            <hammer-on type="start" number="1">H</hammer-on>');
    } else {
      technicalLines.push('            <pull-off type="start" number="1">P</pull-off>');
    }
    if (nextNote) {
      connections.hammerPullByString.set(clampedString, kind);
    }
  }

  // Outgoing bend (half = 1 semitone, full = 2 semitones)
  if (tech?.bend) {
    const semitones = tech.bend === 'full' ? 2 : 1;
    technicalLines.push('            <bend>');
    technicalLines.push(`              <bend-alter>${semitones}</bend-alter>`);
    technicalLines.push('            </bend>');
  }

  // Palm mute technical marker
  if (beat.techniques?.palmMute) {
    technicalLines.push('            <other-technical>P.M.</other-technical>');
  }

  // Outgoing slide
  if (tech?.slide) {
    const nextNote = findNextNoteOnString(allBeats, flatBeatIndex, clampedString);
    notationExtras.push('          <slide type="start" number="1" line-type="solid"/>');
    if (tech.slide === 'legato') {
      notationExtras.push('          <slur type="start" number="1"/>');
    }
    if (nextNote) {
      connections.slideByString.set(clampedString, tech.slide);
    }
  }

  // Vibrato ornament
  if (tech?.vibrato) {
    notationExtras.push(
      '          <ornaments>\n            <wavy-line type="start" number="1"/>\n            <wavy-line type="stop" number="1"/>\n          </ornaments>',
    );
  }

  lines.push('        <notations>');
  lines.push('          <technical>');
  lines.push(...technicalLines);
  lines.push('          </technical>');
  if (notationExtras.length > 0) {
    lines.push(...notationExtras);
  }
  lines.push('        </notations>');
  lines.push('      </note>');

  return lines.join('\n');
}

function serializeRestXml(beat: Beat): string {
  const dotted = Boolean(beat.techniques?.dotted);
  const xmlDuration = getMusicXmlDuration(beat.duration, dotted);
  const xmlType = DURATION_TO_TYPE[beat.duration] ?? 'quarter';

  const lines = [
    '      <note>',
    '        <rest/>',
    `        <duration>${xmlDuration}</duration>`,
    '        <voice>1</voice>',
    `        <type>${xmlType}</type>`,
  ];
  if (dotted) {
    lines.push('        <dot/>');
  }
  lines.push('      </note>');
  return lines.join('\n');
}

/**
 * Pure serializer converting the Zustand Score state into valid MusicXML 4.0
 * (<score-partwise version="4.0">) with exact guitar pitches, 6-string tuning,
 * <technical> string/fret fingerings, and expressive guitar techniques.
 */
export function scoreToMusicXml(score: Score): string {
  const title = escapeXml(score.title || 'Untitled Composition');
  const artist = escapeXml(score.artist || 'GuitarTab Studio');
  const tempo = clamp(score.tempo || 120, MIN_TEMPO, MAX_TEMPO);
  const [numerator, denominator] = score.timeSignature ?? [4, 4];
  const tuning =
    score.tuning && score.tuning.length === 6 ? score.tuning : [...STANDARD_TUNING];
  const measures =
    score.measures.length > 0
      ? score.measures
      : [{ id: 'empty', beats: [{ id: 'r1', duration: 1 as Duration, isRest: true, notes: [] }] }];

  const allBeats: Beat[] = measures.flatMap((m) =>
    m.beats.length > 0
      ? m.beats
      : [{ id: 'r', duration: 1 as Duration, isRest: true, notes: [] }],
  );

  const connections: ActiveConnections = {
    hammerPullByString: new Map(),
    slideByString: new Map(),
  };

  let flatBeatIndex = 0;
  const measureXmlBlocks: string[] = [];

  measures.forEach((measure, measureIdx) => {
    const mLines: string[] = [`    <measure number="${measureIdx + 1}">`];

    if (measureIdx === 0) {
      mLines.push('      <attributes>');
      mLines.push(`        <divisions>${DIVISIONS_PER_QUARTER}</divisions>`);
      mLines.push('        <key>');
      mLines.push('          <fifths>0</fifths>');
      mLines.push('        </key>');
      mLines.push('        <time>');
      mLines.push(`          <beats>${numerator}</beats>`);
      mLines.push(`          <beat-type>${denominator}</beat-type>`);
      mLines.push('        </time>');
      mLines.push('        <clef>');
      mLines.push('          <sign>TAB</sign>');
      mLines.push('          <line>5</line>');
      mLines.push('        </clef>');
      mLines.push('        <staff-details>');
      mLines.push('          <staff-lines>6</staff-lines>');
      mLines.push(serializeStaffTuningXml(tuning));
      mLines.push('        </staff-details>');
      mLines.push('      </attributes>');
      mLines.push('      <direction placement="above">');
      mLines.push('        <direction-type>');
      mLines.push('          <metronome>');
      mLines.push('            <beat-unit>quarter</beat-unit>');
      mLines.push(`            <per-minute>${tempo}</per-minute>`);
      mLines.push('          </metronome>');
      mLines.push('        </direction-type>');
      mLines.push(`        <sound tempo="${tempo}"/>`);
      mLines.push('      </direction>');
    }

    const beats: Beat[] =
      measure.beats.length > 0
        ? measure.beats
        : [{ id: 'r', duration: 1 as Duration, isRest: true, notes: [] }];

    for (const beat of beats) {
      if (beat.isRest || beat.notes.length === 0) {
        // Clear pending note-to-note connections on rest
        connections.hammerPullByString.clear();
        connections.slideByString.clear();
        mLines.push(serializeRestXml(beat));
      } else {
        // Sort low string (6) to high string (1) deterministically
        const byString = new Map<number, Note>();
        for (const n of beat.notes) {
          byString.set(n.string, n);
        }
        const sortedNotes = Array.from(byString.values()).sort((a, b) => b.string - a.string);

        sortedNotes.forEach((note, idx) => {
          mLines.push(
            serializeNoteXml(
              note,
              beat,
              idx > 0,
              tuning,
              allBeats,
              flatBeatIndex,
              connections,
            ),
          );
        });
      }
      flatBeatIndex += 1;
    }

    mLines.push('    </measure>');
    measureXmlBlocks.push(mLines.join('\n'));
  });

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">',
    '<score-partwise version="4.0">',
    '  <work>',
    `    <work-title>${title}</work-title>`,
    '  </work>',
    '  <identification>',
    `    <creator type="composer">${artist}</creator>`,
    '    <encoding>',
    '      <software>GuitarTab Studio</software>',
    '    </encoding>',
    '  </identification>',
    '  <part-list>',
    '    <score-part id="P1">',
    '      <part-name>Guitar</part-name>',
    '      <score-instrument id="P1-I1">',
    '        <instrument-name>Acoustic Guitar</instrument-name>',
    '      </score-instrument>',
    '      <midi-instrument id="P1-I1">',
    '        <midi-channel>1</midi-channel>',
    '        <midi-program>26</midi-program>',
    '      </midi-instrument>',
    '    </score-part>',
    '  </part-list>',
    '  <part id="P1">',
    ...measureXmlBlocks,
    '  </part>',
    '</score-partwise>',
  ].join('\n');
}
