import { describe, expect, it } from 'vitest';
import { buildWavBuffer, mergeFloat32Chunks } from './audioRecorder';
import { shiftNoteToAdjacentString } from './transcriptionApi';
import { STANDARD_TUNING } from '../types/score';

describe('audioRecorder WAV encoding & string shift helper', () => {
  it('builds a valid 44-byte mono 16-bit PCM WAV header and sample payload', () => {
    const c1 = new Float32Array([0, 0.5, -0.5]);
    const c2 = new Float32Array([1.0, -1.0]);
    const merged = mergeFloat32Chunks([c1, c2]);
    expect(merged.length).toBe(5);

    const buf = buildWavBuffer(merged, 44100);
    expect(buf.byteLength).toBe(44 + 5 * 2);

    const view = new DataView(buf);
    const ascii = (offset: number, len: number) =>
      Array.from({ length: len }, (_, i) => String.fromCharCode(view.getUint8(offset + i))).join('');

    expect(ascii(0, 4)).toBe('RIFF');
    expect(view.getUint32(4, true)).toBe(36 + 10);
    expect(ascii(8, 4)).toBe('WAVE');
    expect(ascii(12, 4)).toBe('fmt ');
    expect(view.getUint16(20, true)).toBe(1); // PCM
    expect(view.getUint16(22, true)).toBe(1); // Mono
    expect(view.getUint32(24, true)).toBe(44100); // Sample rate
    expect(view.getUint16(34, true)).toBe(16); // Bits per sample
    expect(ascii(36, 4)).toBe('data');
    expect(view.getUint32(40, true)).toBe(10);

    // Samples: 0, ~16384, ~-16384, 32767, -32768
    expect(view.getInt16(44, true)).toBe(0);
    expect(view.getInt16(46, true)).toBeGreaterThan(16000);
    expect(view.getInt16(48, true)).toBeLessThan(-16000);
    expect(view.getInt16(50, true)).toBe(32767);
    expect(view.getInt16(52, true)).toBe(-32768);
  });

  it('shifts a note to adjacent strings while preserving exact pitch', () => {
    // String 5 fret 5 (D3) -> shift up to string 4 fret 0 (open D3)
    const shiftedUp = shiftNoteToAdjacentString(
      { string: 5, fret: 5 },
      'up',
      STANDARD_TUNING,
      new Set([5]),
    );
    expect(shiftedUp).toEqual({ string: 4, fret: 0 });

    // String 4 fret 0 (D3) -> shift down to string 5 fret 5 (D3)
    const shiftedDown = shiftNoteToAdjacentString(
      { string: 4, fret: 0 },
      'down',
      STANDARD_TUNING,
      new Set([4]),
    );
    expect(shiftedDown).toEqual({ string: 5, fret: 5 });

    // String 5 fret 2 (B2) cannot shift up to string 4 (open D3 is higher)
    expect(
      shiftNoteToAdjacentString({ string: 5, fret: 2 }, 'up', STANDARD_TUNING, new Set([5])),
    ).toBeNull();

    // Blocked if target string is already occupied in the same chord
    expect(
      shiftNoteToAdjacentString({ string: 5, fret: 5 }, 'up', STANDARD_TUNING, new Set([4, 5])),
    ).toBeNull();
  });
});
