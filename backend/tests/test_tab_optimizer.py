from __future__ import annotations

from app.quantizer import quantize_note_events
from app.schemas import RawNoteEvent
from app.tab_optimizer import (
    note_name_to_midi,
    optimize_beat_sequence,
    optimize_quantized_measures,
    parse_tuning,
)

STANDARD_TUNING = ["E4", "B3", "G3", "D3", "A2", "E2"]


def _verify_pitches_match(
    fingering: tuple[tuple[int, int], ...],
    expected_pitches: list[int],
    tuning: list[str],
) -> None:
    tuning_midi = parse_tuning(tuning)
    strings_used = [s for s, _ in fingering]
    assert len(strings_used) == len(set(strings_used)), "Duplicate string used in single beat"
    actual_pitches = sorted(tuning_midi[s - 1] + f for s, f in fingering)
    assert actual_pitches == sorted(expected_pitches)


def test_c_major_scale_stays_in_playable_low_position_with_minimal_jumps() -> None:
    # C3 D3 E3 F3 G3 A3 B3 C4
    scale_pitches = [[48], [50], [52], [53], [55], [57], [59], [60]]
    path = optimize_beat_sequence(scale_pitches, tuning=STANDARD_TUNING)

    assert len(path) == len(scale_pitches)
    for fingering, expected in zip(path, scale_pitches):
        _verify_pitches_match(fingering, expected, STANDARD_TUNING)
        # All notes should comfortably stay in open position (frets 0..5)
        assert all(0 <= fret <= 5 for _, fret in fingering)

    # Check hand jump between consecutive fretted notes never exceeds 3 frets
    fretted_positions = [
        sum(f for _, f in fingering if f > 0) / len([f for _, f in fingering if f > 0])
        for fingering in path
        if any(f > 0 for _, f in fingering)
    ]
    for a, b in zip(fretted_positions, fretted_positions[1:]):
        assert abs(a - b) <= 3.0


def test_common_open_chords_em_c_g() -> None:
    # Em: E2 B2 E3 G3 B3 E4
    em = [40, 47, 52, 55, 59, 64]
    # C: C3 E3 G3 C4 E4
    c_maj = [48, 52, 55, 60, 64]
    # G: G2 B2 D3 G3 B3 G4
    g_maj = [43, 47, 50, 55, 59, 67]

    path = optimize_beat_sequence([em, c_maj, g_maj], tuning=STANDARD_TUNING)

    _verify_pitches_match(path[0], em, STANDARD_TUNING)
    _verify_pitches_match(path[1], c_maj, STANDARD_TUNING)
    _verify_pitches_match(path[2], g_maj, STANDARD_TUNING)

    # Exact canonical open chord grips (sorted string 1 -> 6)
    assert path[0] == ((1, 0), (2, 0), (3, 0), (4, 2), (5, 2), (6, 0))
    assert path[1] == ((1, 0), (2, 1), (3, 0), (4, 2), (5, 3))
    assert path[2] == ((1, 3), (2, 0), (3, 0), (4, 0), (5, 2), (6, 3))


def test_high_register_phrase_preserves_hand_position_continuity() -> None:
    # High E5 -> D5 -> C5 -> B4 phrase around fret 12
    # E5=76, D5=74, C5=72, B4=71
    phrase = [[76], [74], [72], [71]]
    path = optimize_beat_sequence(phrase, tuning=STANDARD_TUNING)

    for fingering, expected in zip(path, phrase):
        _verify_pitches_match(fingering, expected, STANDARD_TUNING)

    frets = [f[0][1] for f in path]
    # B4 should stay near frets 7-12 rather than jumping all the way back to fret 0 open B3 (which is lower anyway)
    # Specifically max jump between consecutive notes should be <= 4 frets
    for a, b in zip(frets, frets[1:]):
        assert abs(a - b) <= 4


def test_drop_d_tuning_and_end_to_end_measure_pipeline() -> None:
    drop_d = ["E4", "B3", "G3", "D3", "A2", "D2"]
    assert note_name_to_midi("D2") == 38

    events = [
        RawNoteEvent(start_time=0.0, end_time=0.49, midi_pitch=38),  # Open Drop D (string 6 fret 0)
        RawNoteEvent(start_time=0.0, end_time=0.49, midi_pitch=45),  # Open A2 (string 5 fret 0)
        RawNoteEvent(start_time=0.0, end_time=0.49, midi_pitch=50),  # Open D3 (string 4 fret 0)
        RawNoteEvent(start_time=0.5, end_time=0.99, midi_pitch=40),  # E2 on string 6 fret 2
    ]

    quantized = quantize_note_events(events, tempo=120, time_signature="4/4", grid=16)
    measures = optimize_quantized_measures(quantized, tuning=drop_d)

    assert len(measures) == 1
    first_beat = measures[0].beats[0]
    assert not first_beat.isRest
    assert [(n.string, n.fret) for n in first_beat.notes] == [(4, 0), (5, 0), (6, 0)]

    second_beat = measures[0].beats[1]
    assert [(n.string, n.fret) for n in second_beat.notes] == [(6, 2)]
