import { beforeEach, describe, expect, it } from 'vitest';
import { useScoreStore, validateAndNormalizeScore } from './scoreStore';
import { TUNING_PRESETS } from '../types/score';

describe('useScoreStore', () => {
  beforeEach(() => {
    useScoreStore.getState().newProject();
  });

  it('supports single-digit and two-digit fret input within 600ms capped at 24', () => {
    const store = useScoreStore.getState();
    store.inputFretDigit(1, 1000);
    expect(useScoreStore.getState().score.measures[0].beats[0].notes).toEqual([
      { string: 1, fret: 1 },
    ]);

    useScoreStore.getState().inputFretDigit(2, 1300);
    expect(useScoreStore.getState().score.measures[0].beats[0].notes).toEqual([
      { string: 1, fret: 12 },
    ]);

    useScoreStore.getState().moveCursorDown();
    useScoreStore.getState().inputFretDigit(2, 2000);
    useScoreStore.getState().inputFretDigit(9, 2200);
    expect(
      useScoreStore
        .getState()
        .score.measures[0].beats[0].notes.find((n) => n.string === 2)?.fret,
    ).toBe(24);

    useScoreStore.getState().inputFretDigit(1, 3000);
    useScoreStore.getState().inputFretDigit(5, 3700);
    expect(
      useScoreStore
        .getState()
        .score.measures[0].beats[0].notes.find((n) => n.string === 2)?.fret,
    ).toBe(5);
  });

  it('supports undo/redo, delete note, rest toggle, and duration stepping', () => {
    useScoreStore.getState().inputFretDigit(7, 1000);
    expect(useScoreStore.getState().score.measures[0].beats[0].isRest).toBe(false);

    useScoreStore.getState().toggleRest();
    expect(useScoreStore.getState().score.measures[0].beats[0].isRest).toBe(true);

    useScoreStore.getState().toggleRest();
    expect(useScoreStore.getState().score.measures[0].beats[0].isRest).toBe(false);

    useScoreStore.getState().deleteCurrentNote();
    expect(useScoreStore.getState().score.measures[0].beats[0].notes).toEqual([]);
    expect(useScoreStore.getState().score.measures[0].beats[0].isRest).toBe(true);

    useScoreStore.getState().undo();
    expect(useScoreStore.getState().score.measures[0].beats[0].notes).toEqual([
      { string: 1, fret: 7 },
    ]);

    useScoreStore.getState().redo();
    expect(useScoreStore.getState().score.measures[0].beats[0].notes).toEqual([]);

    useScoreStore.getState().increaseDuration();
    expect(useScoreStore.getState().score.measures[0].beats[0].duration).toBe(2);
    useScoreStore.getState().decreaseDuration();
    expect(useScoreStore.getState().score.measures[0].beats[0].duration).toBe(4);
    useScoreStore.getState().decreaseDuration();
    expect(useScoreStore.getState().score.measures[0].beats[0].duration).toBe(8);
  });

  it('toggles and cycles guitar techniques with undo support', () => {
    useScoreStore.getState().setFret(7);

    useScoreStore.getState().toggleHammerOnPullOff();
    expect(useScoreStore.getState().score.measures[0].beats[0].notes[0].techniques).toEqual({
      hammerOnPullOff: true,
    });

    useScoreStore.getState().cycleSlide();
    expect(useScoreStore.getState().score.measures[0].beats[0].notes[0].techniques?.slide).toBe(
      'legato',
    );
    useScoreStore.getState().cycleSlide();
    expect(useScoreStore.getState().score.measures[0].beats[0].notes[0].techniques?.slide).toBe(
      'shift',
    );
    useScoreStore.getState().cycleSlide();
    expect(
      useScoreStore.getState().score.measures[0].beats[0].notes[0].techniques?.slide,
    ).toBeUndefined();

    useScoreStore.getState().cycleBend();
    expect(useScoreStore.getState().score.measures[0].beats[0].notes[0].techniques?.bend).toBe(
      'half',
    );
    useScoreStore.getState().cycleBend();
    expect(useScoreStore.getState().score.measures[0].beats[0].notes[0].techniques?.bend).toBe(
      'full',
    );

    useScoreStore.getState().toggleVibrato();
    useScoreStore.getState().toggleGhostNote();
    useScoreStore.getState().togglePalmMute();
    useScoreStore.getState().toggleDotted();

    const beat = useScoreStore.getState().score.measures[0].beats[0];
    expect(beat.notes[0].techniques).toEqual({
      hammerOnPullOff: true,
      bend: 'full',
      vibrato: true,
      ghostNote: true,
    });
    expect(beat.techniques).toEqual({ palmMute: true, dotted: true });

    useScoreStore.getState().undo();
    expect(useScoreStore.getState().score.measures[0].beats[0].techniques).toEqual({
      palmMute: true,
    });
  });

  it('manages loop ranges, playback speed, and tuning presets cleanly', () => {
    useScoreStore.getState().addMeasure();
    useScoreStore.getState().addMeasure();
    expect(useScoreStore.getState().score.measures.length).toBe(3);

    useScoreStore.getState().setLoopStartMeasure(2);
    useScoreStore.getState().setLoopEndMeasure(3);
    useScoreStore.getState().toggleLooping();
    expect(useScoreStore.getState().isLooping).toBe(true);
    expect(useScoreStore.getState().loopStartMeasure).toBe(2);
    expect(useScoreStore.getState().loopEndMeasure).toBe(3);

    // Deleting measure clamps loopEndMeasure cleanly
    useScoreStore.getState().deleteMeasure(2);
    expect(useScoreStore.getState().loopEndMeasure).toBe(2);

    useScoreStore.getState().setPlaybackSpeed(0.75);
    expect(useScoreStore.getState().playbackSpeed).toBe(0.75);

    const dropD = TUNING_PRESETS.find((p) => p.id === 'drop-d')!;
    useScoreStore.getState().setTuning(dropD.tuning);
    expect(useScoreStore.getState().score.tuning).toEqual([...dropD.tuning]);
  });

  it('auto-creates a new measure when moving right past a full measure', () => {
    expect(useScoreStore.getState().score.measures.length).toBe(1);
    useScoreStore.getState().moveCursorRight();
    useScoreStore.getState().moveCursorRight();
    useScoreStore.getState().moveCursorRight();
    expect(useScoreStore.getState().cursor).toMatchObject({
      measureIndex: 0,
      beatIndex: 3,
      stringIndex: 1,
    });

    useScoreStore.getState().moveCursorRight();
    expect(useScoreStore.getState().score.measures.length).toBe(2);
    expect(useScoreStore.getState().cursor).toMatchObject({
      measureIndex: 1,
      beatIndex: 0,
      stringIndex: 1,
    });
  });

  it('validates and normalizes loaded JSON scores including techniques', () => {
    const normalized = validateAndNormalizeScore({
      title: 'Loaded Song',
      tempo: 105,
      measures: [
        {
          beats: [
            {
              duration: 8,
              techniques: { palmMute: true, dotted: true },
              notes: [
                {
                  string: 3,
                  fret: 5,
                  techniques: { hammerOnPullOff: true, bend: 'full', slide: 'legato' },
                },
              ],
            },
          ],
        },
      ],
    });
    expect(normalized.title).toBe('Loaded Song');
    expect(normalized.timeSignature).toEqual([4, 4]);
    expect(normalized.tuning.length).toBe(6);
    expect(normalized.measures[0].beats[0].isRest).toBe(false);
    expect(normalized.measures[0].beats[0].techniques).toEqual({ palmMute: true, dotted: true });
    expect(normalized.measures[0].beats[0].notes[0].techniques).toEqual({
      hammerOnPullOff: true,
      bend: 'full',
      slide: 'legato',
    });
  });

  it('appends and replaces transcribed measures with full undo support', () => {
    const draftMeasures = [
      {
        id: 'ai-m1',
        beats: [
          { id: 'ai-b1', duration: 4 as const, isRest: false, notes: [{ string: 6 as const, fret: 3 }] },
          { id: 'ai-b2', duration: 4 as const, isRest: false, notes: [{ string: 5 as const, fret: 2 }] },
        ],
      },
    ];

    useScoreStore.getState().appendMeasures(draftMeasures);
    expect(useScoreStore.getState().score.measures.length).toBe(2);
    expect(useScoreStore.getState().cursor.measureIndex).toBe(1);

    useScoreStore.getState().undo();
    expect(useScoreStore.getState().score.measures.length).toBe(1);

    useScoreStore.getState().replaceMeasures(draftMeasures);
    expect(useScoreStore.getState().score.measures.length).toBe(1);
    expect(useScoreStore.getState().score.measures[0].beats[0].notes[0].fret).toBe(3);

    useScoreStore.getState().undo();
    expect(useScoreStore.getState().score.measures[0].beats[0].isRest).toBe(true);
  });

  it('supports Standard Notation editing: toggleEditMode, staffStep navigation, Enter toggle, and accidentals', () => {
    expect(useScoreStore.getState().cursor.editMode).toBe('tab');

    useScoreStore.getState().toggleEditMode();
    expect(useScoreStore.getState().cursor.editMode).toBe('notation');

    // Middle line B4 = staffStep 0 -> open string 2 (B3, fret 0)
    useScoreStore.getState().setCursor({ staffStep: 0, accidental: 0 });
    useScoreStore.getState().toggleNoteAtStaffStep();
    expect(useScoreStore.getState().score.measures[0].beats[0].notes).toEqual([
      { string: 2, fret: 0 },
    ]);

    // Move up 3 diatonic steps to E5 (staffStep +3 -> open string 1, E4) and insert chord note
    useScoreStore.getState().moveCursorUp();
    useScoreStore.getState().moveCursorUp();
    useScoreStore.getState().moveCursorUp();
    expect(useScoreStore.getState().cursor.staffStep).toBe(3);
    useScoreStore.getState().toggleNoteAtStaffStep();
    expect(useScoreStore.getState().score.measures[0].beats[0].notes).toEqual([
      { string: 1, fret: 0 },
      { string: 2, fret: 0 },
    ]);

    // Nudge sharp accidental on E4 -> F4 (string 1 fret 1)
    useScoreStore.getState().nudgeAccidental(1);
    expect(useScoreStore.getState().score.measures[0].beats[0].notes).toEqual([
      { string: 1, fret: 1 },
      { string: 2, fret: 0 },
    ]);

    // Pressing Enter again toggles off F4
    useScoreStore.getState().toggleNoteAtStaffStep();
    expect(useScoreStore.getState().score.measures[0].beats[0].notes).toEqual([
      { string: 2, fret: 0 },
    ]);

    // Delete at staffStep 0 removes B3 and turns beat back to rest
    useScoreStore.getState().setCursor({ staffStep: 0, accidental: 0 });
    useScoreStore.getState().deleteCurrentNote();
    expect(useScoreStore.getState().score.measures[0].beats[0].isRest).toBe(true);
  });
});
