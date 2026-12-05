import { describe, expect, it } from 'vitest';
import * as alphaTab from '@coderline/alphatab';
import { scoreToAlphaTex, serializeBeat } from './scoreToAlphaTex';
import { Beat, Score, STANDARD_TUNING, TUNING_PRESETS } from '../types/score';

function parseWithAlphaTab(tex: string): alphaTab.model.Score {
  const importer = new alphaTab.importer.AlphaTexImporter();
  const bytes = new TextEncoder().encode(tex);
  importer.init(alphaTab.io.ByteBuffer.fromBuffer(bytes), new alphaTab.Settings());
  return importer.readScore();
}

describe('scoreToAlphaTex', () => {
  it('serializes single notes, chords, and rests accurately', () => {
    const singleNoteBeat: Beat = {
      id: 'b1',
      duration: 4,
      isRest: false,
      notes: [{ string: 1, fret: 5 }],
    };
    expect(serializeBeat(singleNoteBeat)).toBe('5.1.4');

    const chordBeat: Beat = {
      id: 'b2',
      duration: 2,
      isRest: false,
      notes: [
        { string: 1, fret: 0 },
        { string: 3, fret: 2 },
        { string: 6, fret: 0 },
      ],
    };
    expect(serializeBeat(chordBeat)).toBe('(0.6 2.3 0.1).2');

    const restBeat: Beat = {
      id: 'b3',
      duration: 8,
      isRest: true,
      notes: [],
    };
    expect(serializeBeat(restBeat)).toBe('r.8');

    const emptyNotesBeat: Beat = {
      id: 'b4',
      duration: 16,
      isRest: false,
      notes: [],
    };
    expect(serializeBeat(emptyNotesBeat)).toBe('r.16');
  });

  it('serializes single notes with techniques, chords with palm mute, and dotted durations', () => {
    const hammerVibrato: Beat = {
      id: 't1',
      duration: 8,
      isRest: false,
      notes: [
        {
          string: 2,
          fret: 7,
          techniques: { hammerOnPullOff: true, vibrato: true },
        },
      ],
    };
    expect(serializeBeat(hammerVibrato)).toBe('7.2{h v}.8');

    const bendSlideGhost: Beat = {
      id: 't2',
      duration: 4,
      isRest: false,
      notes: [
        {
          string: 3,
          fret: 9,
          techniques: { slide: 'legato', bend: 'full', ghostNote: true },
        },
      ],
    };
    expect(serializeBeat(bendSlideGhost)).toBe('9.3{sl b (0 4) g}.4');

    const halfBendShiftSlide: Beat = {
      id: 't3',
      duration: 4,
      isRest: false,
      notes: [
        {
          string: 1,
          fret: 12,
          techniques: { slide: 'shift', bend: 'half' },
        },
      ],
    };
    expect(serializeBeat(halfBendShiftSlide)).toBe('12.1{ss b (0 2)}.4');

    const palmMutedChordDotted: Beat = {
      id: 't4',
      duration: 8,
      isRest: false,
      techniques: { palmMute: true, dotted: true },
      notes: [
        { string: 6, fret: 0 },
        { string: 5, fret: 2 },
      ],
    };
    expect(serializeBeat(palmMutedChordDotted)).toBe('(0.6{pm} 2.5{pm}).8{d}');

    const dottedRest: Beat = {
      id: 't5',
      duration: 4,
      isRest: true,
      techniques: { dotted: true, palmMute: true },
      notes: [],
    };
    expect(serializeBeat(dottedRest)).toBe('r.4{d}');
  });

  it('parses all Phase 2 techniques cleanly via alphaTab AlphaTexImporter', () => {
    const score: Score = {
      title: 'Techniques Showcase',
      artist: 'Studio Player',
      tempo: 120,
      timeSignature: [4, 4],
      tuning: [...STANDARD_TUNING],
      measures: [
        {
          id: 'm1',
          beats: [
            {
              id: 'b1',
              duration: 8,
              isRest: false,
              notes: [{ string: 3, fret: 5, techniques: { hammerOnPullOff: true } }],
            },
            {
              id: 'b2',
              duration: 8,
              isRest: false,
              notes: [{ string: 3, fret: 7, techniques: { slide: 'legato', vibrato: true } }],
            },
            {
              id: 'b2b',
              duration: 8,
              isRest: false,
              notes: [{ string: 3, fret: 9, techniques: { ghostNote: true, slide: 'shift' } }],
            },
            {
              id: 'b2c',
              duration: 8,
              isRest: false,
              notes: [{ string: 3, fret: 10 }],
            },
            {
              id: 'b3',
              duration: 4,
              isRest: false,
              notes: [{ string: 2, fret: 10, techniques: { bend: 'full' } }],
            },
            {
              id: 'b4',
              duration: 4,
              isRest: false,
              techniques: { palmMute: true, dotted: true },
              notes: [
                { string: 6, fret: 0 },
                { string: 5, fret: 2 },
              ],
            },
          ],
        },
        {
          id: 'm2',
          beats: [
            {
              id: 'b6',
              duration: 4,
              isRest: false,
              notes: [{ string: 1, fret: 12, techniques: { bend: 'half' } }],
            },
            {
              id: 'b7',
              duration: 2,
              isRest: true,
              techniques: { dotted: true },
              notes: [],
            },
          ],
        },
      ],
    };

    const tex = scoreToAlphaTex(score);
    const parsed = parseWithAlphaTab(tex);
    const bar1Beats = parsed.tracks[0].staves[0].bars[0].voices[0].beats;
    const bar2Beats = parsed.tracks[0].staves[0].bars[1].voices[0].beats;

    expect(bar1Beats[0].notes[0].isHammerPullOrigin).toBe(true);
    expect(bar1Beats[1].notes[0].slideOutType).toBe(alphaTab.model.SlideOutType.Legato);
    expect(bar1Beats[1].notes[0].vibrato).not.toBe(alphaTab.model.VibratoType.None);
    expect(bar1Beats[2].notes[0].isGhost).toBe(true);
    expect(bar1Beats[2].notes[0].slideOutType).toBe(alphaTab.model.SlideOutType.Shift);
    expect(bar1Beats[4].notes[0].hasBend).toBe(true);
    expect(bar1Beats[4].notes[0].maxBendPoint?.value).toBe(4);
    expect(bar1Beats[5].dots).toBe(1);
    expect(bar1Beats[5].notes[0].isPalmMute).toBe(true);
    expect(bar1Beats[5].notes[1].isPalmMute).toBe(true);
    expect(bar2Beats[0].notes[0].hasBend).toBe(true);
    expect(bar2Beats[0].notes[0].maxBendPoint?.value).toBe(2);
    expect(bar2Beats[1].isRest).toBe(true);
    expect(bar2Beats[1].dots).toBe(1);
  });

  it('produces valid alphaTex for all tuning presets', () => {
    for (const preset of TUNING_PRESETS) {
      const score: Score = {
        title: preset.label,
        artist: 'Tester',
        tempo: 100,
        timeSignature: [4, 4],
        tuning: [...preset.tuning],
        measures: [
          {
            id: 'm1',
            beats: [{ id: 'b1', duration: 1, isRest: false, notes: [{ string: 6, fret: 0 }] }],
          },
        ],
      };
      const tex = scoreToAlphaTex(score);
      const parsed = parseWithAlphaTab(tex);
      expect(parsed.tracks[0].staves[0].tuning.length).toBe(6);
    }
  });

  it('produces valid alphaTex parseable by alphaTab AlphaTexImporter', () => {
    const score: Score = {
      title: 'Test "Riff"',
      artist: 'Studio Player',
      tempo: 128,
      timeSignature: [4, 4],
      tuning: [...STANDARD_TUNING],
      measures: [
        {
          id: 'm1',
          beats: [
            { id: 'b1', duration: 4, isRest: false, notes: [{ string: 6, fret: 0 }] },
            { id: 'b2', duration: 4, isRest: false, notes: [{ string: 5, fret: 2 }] },
            {
              id: 'b3',
              duration: 4,
              isRest: false,
              notes: [
                { string: 4, fret: 2 },
                { string: 3, fret: 0 },
              ],
            },
            { id: 'b4', duration: 4, isRest: true, notes: [] },
          ],
        },
        {
          id: 'm2',
          beats: [
            { id: 'b5', duration: 2, isRest: false, notes: [{ string: 1, fret: 12 }] },
            { id: 'b6', duration: 2, isRest: false, notes: [{ string: 2, fret: 15 }] },
          ],
        },
      ],
    };

    const tex = scoreToAlphaTex(score);
    expect(tex).toContain('\\title "Test \\"Riff\\""');
    expect(tex).toContain('\\artist "Studio Player"');
    expect(tex).toContain('\\tempo 128');
    expect(tex).toContain('\\tuning E4 B3 G3 D3 A2 E2');
    expect(tex).toContain('\\ts 4 4');

    const parsed = parseWithAlphaTab(tex);
    expect(parsed.title).toBe('Test "Riff"');
    expect(parsed.artist).toBe('Studio Player');
    expect(parsed.tempo).toBe(128);
    expect(parsed.masterBars.length).toBe(2);
    expect(parsed.masterBars[0].timeSignatureNumerator).toBe(4);
    expect(parsed.masterBars[0].timeSignatureDenominator).toBe(4);

    const bars = parsed.tracks[0].staves[0].bars;
    expect(bars.length).toBe(2);

    const bar1Beats = bars[0].voices[0].beats;
    expect(bar1Beats.length).toBe(4);
    expect(bar1Beats[0].notes[0].fret).toBe(0);
    expect(bar1Beats[1].notes[0].fret).toBe(2);
    expect(bar1Beats[2].notes.length).toBe(2);
    expect(bar1Beats[3].isRest).toBe(true);

    const bar2Beats = bars[1].voices[0].beats;
    expect(bar2Beats.length).toBe(2);
    expect(bar2Beats[0].notes[0].fret).toBe(12);
    expect(bar2Beats[1].notes[0].fret).toBe(15);
  });

  it('clamps out-of-range frets and tempo safely', () => {
    const score: Score = {
      title: 'Edge Case',
      artist: 'Tester',
      tempo: 999,
      timeSignature: [3, 4],
      tuning: [...STANDARD_TUNING],
      measures: [
        {
          id: 'm1',
          beats: [
            { id: 'b1', duration: 4, isRest: false, notes: [{ string: 1, fret: 30 }] },
            { id: 'b2', duration: 4, isRest: false, notes: [{ string: 6, fret: -3 }] },
            { id: 'b3', duration: 4, isRest: true, notes: [] },
          ],
        },
      ],
    };

    const tex = scoreToAlphaTex(score);
    expect(tex).toContain('\\tempo 240');
    expect(tex).toContain('24.1.4');
    expect(tex).toContain('0.6.4');

    const parsed = parseWithAlphaTab(tex);
    expect(parsed.tempo).toBe(240);
    expect(parsed.masterBars[0].timeSignatureNumerator).toBe(3);
  });

  it('handles an empty measure gracefully without throwing', () => {
    const score: Score = {
      title: 'Empty',
      artist: 'Tester',
      tempo: 100,
      timeSignature: [4, 4],
      tuning: [...STANDARD_TUNING],
      measures: [{ id: 'm1', beats: [] }],
    };

    const tex = scoreToAlphaTex(score);
    const parsed = parseWithAlphaTab(tex);
    expect(parsed.masterBars.length).toBe(1);
    expect(parsed.tracks[0].staves[0].bars[0].voices[0].beats[0].isRest).toBe(true);
  });
});
