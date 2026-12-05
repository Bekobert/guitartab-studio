import { describe, expect, it } from 'vitest';
import { calculateNotePitch, parseTuningNote, scoreToMusicXml } from './scoreToMusicXml';
import { Score, STANDARD_TUNING, TUNING_PRESETS } from '../types/score';

describe('scoreToMusicXml', () => {
  it('calculates exact pitches from string tuning and fret', () => {
    // Standard tuning: E4 B3 G3 D3 A2 E2
    expect(calculateNotePitch(STANDARD_TUNING, 6, 0)).toEqual({ step: 'E', octave: 2 });
    expect(calculateNotePitch(STANDARD_TUNING, 6, 1)).toEqual({ step: 'F', octave: 2 });
    expect(calculateNotePitch(STANDARD_TUNING, 6, 2)).toEqual({ step: 'F', alter: 1, octave: 2 });
    expect(calculateNotePitch(STANDARD_TUNING, 6, 5)).toEqual({ step: 'A', octave: 2 });
    expect(calculateNotePitch(STANDARD_TUNING, 5, 3)).toEqual({ step: 'C', octave: 3 });
    expect(calculateNotePitch(STANDARD_TUNING, 1, 0)).toEqual({ step: 'E', octave: 4 });
    expect(calculateNotePitch(STANDARD_TUNING, 1, 12)).toEqual({ step: 'E', octave: 5 });

    // Drop D tuning (low string = D2)
    const dropD = TUNING_PRESETS.find((p) => p.id === 'drop-d')!.tuning;
    expect(calculateNotePitch(dropD, 6, 0)).toEqual({ step: 'D', octave: 2 });
    expect(calculateNotePitch(dropD, 6, 2)).toEqual({ step: 'E', octave: 2 });

    // Half-Step Down tuning (preserves flat on open string)
    const eb = TUNING_PRESETS.find((p) => p.id === 'half-step-down')!.tuning;
    expect(parseTuningNote('Eb4')).toEqual({ step: 'E', alter: -1, octave: 4 });
    expect(calculateNotePitch(eb, 1, 0)).toEqual({ step: 'E', alter: -1, octave: 4 });
    expect(calculateNotePitch(eb, 1, 1)).toEqual({ step: 'E', octave: 4 });
  });

  it('generates valid MusicXML 4.0 structure with tuning, tempo, chords, and technical fingerings', () => {
    const score: Score = {
      title: 'Blues & Rock <Demo>',
      artist: 'J. Studio',
      tempo: 118,
      timeSignature: [4, 4],
      tuning: [...STANDARD_TUNING],
      measures: [
        {
          id: 'm1',
          beats: [
            {
              id: 'b1',
              duration: 4,
              isRest: false,
              notes: [
                { string: 6, fret: 0 },
                { string: 5, fret: 2 },
              ],
            },
            {
              id: 'b2',
              duration: 8,
              isRest: false,
              techniques: { dotted: true },
              notes: [
                {
                  string: 3,
                  fret: 5,
                  techniques: { hammerOnPullOff: true, vibrato: true },
                },
              ],
            },
            {
              id: 'b3',
              duration: 8,
              isRest: false,
              notes: [
                {
                  string: 3,
                  fret: 7,
                  techniques: { slide: 'legato', bend: 'full' },
                },
              ],
            },
            {
              id: 'b4',
              duration: 8,
              isRest: false,
              notes: [{ string: 3, fret: 9, techniques: { bend: 'half', ghostNote: true } }],
            },
            {
              id: 'b5',
              duration: 4,
              isRest: true,
              notes: [],
            },
          ],
        },
      ],
    };

    const xml = scoreToMusicXml(score);

    // Header & metadata
    expect(xml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(xml).toContain('<score-partwise version="4.0">');
    expect(xml).toContain('<work-title>Blues &amp; Rock &lt;Demo&gt;</work-title>');
    expect(xml).toContain('<creator type="composer">J. Studio</creator>');
    expect(xml).toContain('<sound tempo="118"/>');
    expect(xml).toContain('<per-minute>118</per-minute>');

    // Attributes & 6-string tuning (line 1 = low E2, line 6 = high E4)
    expect(xml).toContain('<divisions>8</divisions>');
    expect(xml).toContain('<beats>4</beats>');
    expect(xml).toContain('<beat-type>4</beat-type>');
    expect(xml).toContain('<staff-lines>6</staff-lines>');
    expect(xml).toMatch(
      /<staff-tuning line="1">\s*<tuning-step>E<\/tuning-step>\s*<tuning-octave>2<\/tuning-octave>\s*<\/staff-tuning>/,
    );
    expect(xml).toMatch(
      /<staff-tuning line="6">\s*<tuning-step>E<\/tuning-step>\s*<tuning-octave>4<\/tuning-octave>\s*<\/staff-tuning>/,
    );

    // Chord marker on second note of beat 1
    expect(xml).toContain('<chord/>');

    // Technical string/fret tags
    expect(xml).toContain('<string>6</string>');
    expect(xml).toContain('<fret>0</fret>');
    expect(xml).toContain('<string>5</string>');
    expect(xml).toContain('<fret>2</fret>');

    // Dotted eighth note (duration = 4 * 1.5 = 6 + <dot/>)
    expect(xml).toContain('<duration>6</duration>');
    expect(xml).toContain('<dot/>');

    // Guitar techniques
    expect(xml).toContain('<hammer-on type="start" number="1">H</hammer-on>');
    expect(xml).toContain('<hammer-on type="stop" number="1"/>');
    expect(xml).toContain('<wavy-line type="start" number="1"/>');
    expect(xml).toContain('<slide type="start" number="1" line-type="solid"/>');
    expect(xml).toContain('<slide type="stop" number="1"/>');
    expect(xml).toContain('<slur type="start" number="1"/>');
    expect(xml).toContain('<slur type="stop" number="1"/>');
    expect(xml).toContain('<bend-alter>2</bend-alter>');
    expect(xml).toContain('<bend-alter>1</bend-alter>');
    expect(xml).toContain('<notehead parentheses="yes">normal</notehead>');

    // Rest
    expect(xml).toContain('<rest/>');

    // Balanced root closing tag
    expect(xml.trim().endsWith('</score-partwise>')).toBe(true);
  });
});
