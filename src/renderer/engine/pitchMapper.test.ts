import { describe, expect, it } from 'vitest';
import * as alphaTab from '@coderline/alphatab';
import {
  mapMidiToPlayableNote,
  midiToStaffStep,
  noteToMidi,
  staffStepToLabel,
  staffStepToMidi,
} from './pitchMapper';
import { computeCursorOverlayGeometry, hitTestAlphaTabCanvas } from './canvasHitTest';
import { STANDARD_TUNING, TUNING_PRESETS } from '../types/score';

describe('pitchMapper (staffStep -> MIDI -> guitar string/fret)', () => {
  it('maps treble-clef 8vb staffSteps to exact guitar sounding MIDI pitches', () => {
    // Open strings in Standard E tuning (written 1 octave above sounding)
    expect(staffStepToMidi(3)).toBe(64); // Written E5 -> sounding E4 (open string 1)
    expect(staffStepToMidi(0)).toBe(59); // Written B4 -> sounding B3 (open string 2)
    expect(staffStepToMidi(-2)).toBe(55); // Written G4 -> sounding G3 (open string 3)
    expect(staffStepToMidi(-5)).toBe(50); // Written D4 -> sounding D3 (open string 4)
    expect(staffStepToMidi(-8)).toBe(45); // Written A3 -> sounding A2 (open string 5)
    expect(staffStepToMidi(-11)).toBe(40); // Written E3 -> sounding E2 (open string 6)
    expect(staffStepToMidi(-12)).toBe(38); // Written D3 -> sounding D2 (Drop D)

    // Accidentals
    expect(staffStepToMidi(1, 0)).toBe(60); // C4
    expect(staffStepToMidi(1, 1)).toBe(61); // C#4
    expect(staffStepToMidi(0, -1)).toBe(58); // Bb3
    expect(staffStepToLabel(1, 1)).toBe('C#4');
    expect(staffStepToLabel(-11, 0)).toBe('E2');
  });

  it('round-trips MIDI pitches via midiToStaffStep', () => {
    expect(midiToStaffStep(59)).toEqual({ staffStep: 0, accidental: 0 });
    expect(midiToStaffStep(64)).toEqual({ staffStep: 3, accidental: 0 });
    expect(midiToStaffStep(61)).toEqual({ staffStep: 1, accidental: 1 });
    expect(midiToStaffStep(40)).toEqual({ staffStep: -11, accidental: 0 });
  });

  it('maps MIDI pitches to optimal playable (string, fret) and avoids chord collisions', () => {
    // Open strings preferred
    expect(mapMidiToPlayableNote(64, STANDARD_TUNING)).toEqual({ string: 1, fret: 0 });
    expect(mapMidiToPlayableNote(59, STANDARD_TUNING)).toEqual({ string: 2, fret: 0 });
    expect(mapMidiToPlayableNote(40, STANDARD_TUNING)).toEqual({ string: 6, fret: 0 });

    // If string 1 is already occupied, E4 (64) falls back to string 2 fret 5!
    const fallback = mapMidiToPlayableNote(64, STANDARD_TUNING, [{ string: 1, fret: 3 }]);
    expect(fallback).toEqual({ string: 2, fret: 5 });
    expect(noteToMidi(fallback!, STANDARD_TUNING)).toBe(64);

    // Drop D tuning maps D2 (38) cleanly to string 6 fret 0
    const dropD = TUNING_PRESETS.find((p) => p.id === 'drop-d')!.tuning;
    expect(mapMidiToPlayableNote(38, dropD)).toEqual({ string: 6, fret: 0 });
    expect(mapMidiToPlayableNote(38, STANDARD_TUNING)).toBeNull();
  });

  it('hit-tests both Standard Notation and Tablature staves via real alphaTab boundsLookup', () => {
    const settings = new alphaTab.Settings();
    settings.core.engine = 'svg';
    settings.core.includeNoteBounds = true;
    settings.display.staveProfile = alphaTab.StaveProfile.ScoreTab;

    const importer = new alphaTab.importer.AlphaTexImporter();
    importer.init(
      alphaTab.io.ByteBuffer.fromBuffer(
        new TextEncoder().encode('\\tuning E4 B3 G3 D3 A2 E2 . \\ts 4 4 0.6.4 2.5.4 0.1.4 r.4'),
      ),
      settings,
    );
    const parsedScore = importer.readScore();

    const renderer = new alphaTab.rendering.ScoreRenderer(settings);
    renderer.width = 900;
    let renderedLookup: alphaTab.rendering.BoundsLookup | null = null;
    renderer.postRenderFinished.on(() => {
      renderedLookup = renderer.boundsLookup;
    });
    renderer.renderScore(parsedScore, [0]);

    expect(renderedLookup).not.toBeNull();
    const lookup = renderedLookup!;
    const mb = lookup.findMasterBarByIndex(0)!;
    const scoreBar = mb.bars[0];
    const tabBar = mb.bars[1];
    const beat1X = tabBar.beats[1].onNotesX;

    // Click top tab string (string 1) on beat 1
    const tabHitTop = hitTestAlphaTabCanvas(lookup, beat1X, tabBar.visualBounds.y);
    expect(tabHitTop?.editMode).toBe('tab');
    if (tabHitTop?.editMode === 'tab') {
      expect(tabHitTop.measureIndex).toBe(0);
      expect(tabHitTop.beatIndex).toBe(1);
      expect(tabHitTop.stringIndex).toBe(1);
    }

    // Click bottom tab string (string 6) on beat 1
    const tabHitBottom = hitTestAlphaTabCanvas(
      lookup,
      beat1X,
      tabBar.visualBounds.y + tabBar.visualBounds.h,
    );
    expect(tabHitBottom?.editMode).toBe('tab');
    if (tabHitBottom?.editMode === 'tab') {
      expect(tabHitBottom.stringIndex).toBe(6);
    }

    // Click middle line of Standard Notation staff (B4 -> staffStep 0)
    const middleY = scoreBar.visualBounds.y + scoreBar.visualBounds.h / 2;
    const notationHitMid = hitTestAlphaTabCanvas(lookup, beat1X, middleY);
    expect(notationHitMid?.editMode).toBe('notation');
    if (notationHitMid?.editMode === 'notation') {
      expect(notationHitMid.measureIndex).toBe(0);
      expect(notationHitMid.beatIndex).toBe(1);
      expect(notationHitMid.staffStep).toBe(0);
    }

    // Verify overlay geometry generates ledger lines for staffStep = -8 (A2)
    const overlay = computeCursorOverlayGeometry(lookup, parsedScore, {
      measureIndex: 0,
      beatIndex: 1,
      stringIndex: 5,
      editMode: 'notation',
      staffStep: -8,
      accidental: 0,
    });
    expect(overlay?.editMode).toBe('notation');
    if (overlay?.editMode === 'notation') {
      expect(overlay.ledgerLineYs.length).toBe(2); // ledger lines at -6 (C3) and -8 (A2)
    }
  });
});
