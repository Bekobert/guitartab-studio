from __future__ import annotations

from app.quantizer import decompose_slots_to_durations, quantize_note_events
from app.schemas import RawNoteEvent
from app.transcriber import filter_note_events


def _beat_slots(duration: int, dotted: bool, grid: int) -> int:
    base = grid // duration
    return (base * 3) // 2 if dotted else base


def test_quantize_single_melody_quarter_notes_at_120_bpm() -> None:
    # At 120 BPM, 1 quarter note = 0.5 seconds
    events = [
        RawNoteEvent(start_time=0.01, end_time=0.48, midi_pitch=48),  # C3 beat 1
        RawNoteEvent(start_time=0.49, end_time=0.98, midi_pitch=50),  # D3 beat 2
        RawNoteEvent(start_time=1.02, end_time=1.49, midi_pitch=52),  # E3 beat 3
        RawNoteEvent(start_time=1.50, end_time=1.99, midi_pitch=53),  # F3 beat 4
    ]

    measures = quantize_note_events(events, tempo=120, time_signature="4/4", grid=16)
    assert len(measures) == 1
    beats = measures[0]
    assert len(beats) == 4
    assert [b.duration for b in beats] == [4, 4, 4, 4]
    assert [b.midi_pitches for b in beats] == [[48], [50], [52], [53]]
    assert all(not b.is_rest for b in beats)


def test_quantize_groups_simultaneous_notes_into_chord_and_fills_rests() -> None:
    # At 120 BPM, 1 quarter = 0.5s; chord on beat 1 (0.0-0.5s), rest on beat 2 (0.5-1.0s),
    # single note on beat 3 (1.0-1.5s), rest on beat 4 (1.5-2.0s)
    events = [
        RawNoteEvent(start_time=0.00, end_time=0.49, midi_pitch=40),  # E2
        RawNoteEvent(start_time=0.02, end_time=0.48, midi_pitch=47),  # B2 (same 1/8 slot)
        RawNoteEvent(start_time=0.01, end_time=0.50, midi_pitch=52),  # E3
        RawNoteEvent(start_time=1.00, end_time=1.49, midi_pitch=55),  # G3 on beat 3
    ]

    measures = quantize_note_events(events, tempo=120, time_signature="4/4", grid=8)
    assert len(measures) == 1
    beats = measures[0]
    assert len(beats) == 4

    # Beat 1: chord [40, 47, 52]
    assert not beats[0].is_rest
    assert beats[0].midi_pitches == [40, 47, 52]
    assert beats[0].duration == 4

    # Beat 2: quarter rest
    assert beats[1].is_rest
    assert beats[1].duration == 4

    # Beat 3: G3 quarter note
    assert not beats[2].is_rest
    assert beats[2].midi_pitches == [55]
    assert beats[2].duration == 4

    # Beat 4: trailing quarter rest
    assert beats[3].is_rest
    assert beats[3].duration == 4


def test_quantize_splits_across_multiple_measures_in_3_4_time() -> None:
    # At 120 BPM in 3/4, each measure is 1.5s (3 quarter notes = 12 sixteenth slots)
    events = [
        RawNoteEvent(start_time=0.0, end_time=0.5, midi_pitch=64),   # Bar 1 beat 1
        RawNoteEvent(start_time=0.5, end_time=1.0, midi_pitch=62),   # Bar 1 beat 2
        RawNoteEvent(start_time=1.0, end_time=1.5, midi_pitch=60),   # Bar 1 beat 3
        RawNoteEvent(start_time=1.5, end_time=2.0, midi_pitch=59),   # Bar 2 beat 1
    ]

    measures = quantize_note_events(events, tempo=120, time_signature="3/4", grid=16)
    assert len(measures) == 2

    # Every measure sums cleanly to 12 sixteenth slots (3/4)
    for m in measures:
        total_slots = sum(_beat_slots(b.duration, b.dotted, 16) for b in m)
        assert total_slots == 12

    assert [b.midi_pitches for b in measures[0]] == [[64], [62], [60]]
    assert measures[1][0].midi_pitches == [59]
    assert measures[1][1].is_rest
    assert measures[1][1].duration == 2


def test_decompose_slots_and_filter_note_events() -> None:
    assert decompose_slots_to_durations(6, grid=16) == [(4, True)]  # dotted quarter
    assert decompose_slots_to_durations(3, grid=16) == [(8, True)]  # dotted eighth

    raw = [
        RawNoteEvent(start_time=0.0, end_time=0.02, midi_pitch=52),   # 20ms buzz -> filtered
        RawNoteEvent(start_time=0.1, end_time=0.4, midi_pitch=30),    # below low E2 (40) -> filtered
        RawNoteEvent(start_time=0.2, end_time=0.6, midi_pitch=52),    # valid E3 -> kept
        RawNoteEvent(start_time=0.3, end_time=0.7, midi_pitch=105),   # above high E4+24 (88) -> filtered
    ]
    kept = filter_note_events(raw, tuning="E4,B3,G3,D3,A2,E2", min_note_ms=50)
    assert len(kept) == 1
    assert kept[0].midi_pitch == 52
