from __future__ import annotations

import math
from typing import Literal, Sequence

from .schemas import QuantizedBeat, RawNoteEvent

DurationLiteral = Literal[1, 2, 4, 8, 16]


def parse_time_signature(time_signature: str | tuple[int, int]) -> tuple[int, int]:
    """Parses '4/4' or (4, 4) into a validated (numerator, denominator) tuple."""
    if isinstance(time_signature, tuple) and len(time_signature) == 2:
        num, den = int(time_signature[0]), int(time_signature[1])
    else:
        parts = str(time_signature).strip().split("/")
        if len(parts) != 2:
            return (4, 4)
        num, den = int(parts[0]), int(parts[1])

    num = max(1, min(16, num))
    if den not in (1, 2, 4, 8, 16):
        den = 4
    return (num, den)


def decompose_slots_to_durations(
    slot_count: int,
    grid: int,
    allow_dotted: bool = True,
) -> list[tuple[DurationLiteral, bool]]:
    """
    Decomposes an integer number of grid slots (where grid is 8 or 16) into a
    greedy list of valid (duration, dotted) pairs summing exactly to slot_count.
    """
    if slot_count <= 0:
        return []

    # Candidate rhythmic values in descending slot length
    # e.g., for grid=16: 1/1 = 16 slots, 1/2. = 12, 1/2 = 8, 1/4. = 6, 1/4 = 4, 1/8. = 3, 1/8 = 2, 1/16 = 1
    candidates: list[tuple[int, DurationLiteral, bool]] = []
    for dur in (1, 2, 4, 8, 16):
        if dur > grid:
            continue
        base_slots = grid // dur
        if allow_dotted and base_slots >= 2 and (base_slots * 3) % 2 == 0:
            dotted_slots = (base_slots * 3) // 2
            candidates.append((dotted_slots, dur, True))
        candidates.append((base_slots, dur, False))

    # Sort descending by slot length, preferring non-dotted on ties
    candidates.sort(key=lambda item: (item[0], not item[2]), reverse=True)

    result: list[tuple[DurationLiteral, bool]] = []
    remaining = slot_count
    while remaining > 0:
        matched = False
        for slots, dur, dotted in candidates:
            if slots <= remaining:
                result.append((dur, dotted))
                remaining -= slots
                matched = True
                break
        if not matched:
            break
    return result


def quantize_note_events(
    events: Sequence[RawNoteEvent],
    tempo: int = 120,
    time_signature: str | tuple[int, int] = "4/4",
    grid: int = 16,
) -> list[list[QuantizedBeat]]:
    """
    Quantizes raw note events onto a BPM-aware 1/8 or 1/16 grid:
    - Snaps start_time and duration to the nearest grid slot
    - Groups simultaneous onsets into polyphonic chord beats
    - Fills gaps with rests and splits cleanly into measures respecting time_signature
    """
    safe_tempo = max(40, min(240, int(tempo)))
    safe_grid = 8 if int(grid) <= 8 else 16
    num, den = parse_time_signature(time_signature)

    slots_per_quarter = safe_grid // 4
    slot_seconds = (60.0 / safe_tempo) / slots_per_quarter
    measure_slots = max(1, int(round(num * (safe_grid / den))))

    if not events:
        rest_durs = decompose_slots_to_durations(measure_slots, safe_grid, allow_dotted=False)
        return [
            [QuantizedBeat(duration=dur, midi_pitches=[], is_rest=True, dotted=dot) for dur, dot in rest_durs]
        ]

    # Snap each note event to integer start_slot and slot duration
    # Group by start_slot -> dict[midi_pitch, max_slot_duration]
    onsets: dict[int, dict[int, int]] = {}
    max_end_slot = 0

    for ev in events:
        start_slot = max(0, int(round(ev.start_time / slot_seconds)))
        end_slot = max(start_slot + 1, int(round(ev.end_time / slot_seconds)))
        dur_slots = max(1, end_slot - start_slot)
        max_end_slot = max(max_end_slot, start_slot + 1, end_slot)

        slot_group = onsets.setdefault(start_slot, {})
        prev_dur = slot_group.get(ev.midi_pitch, 0)
        if dur_slots > prev_dur:
            slot_group[ev.midi_pitch] = dur_slots

    total_measures = max(1, math.ceil(max_end_slot / measure_slots))
    measures_out: list[list[QuantizedBeat]] = []

    for m_idx in range(total_measures):
        m_start = m_idx * measure_slots
        m_end = m_start + measure_slots

        # Onsets occurring within this measure
        measure_onset_slots = sorted(s for s in onsets.keys() if m_start <= s < m_end)
        beats: list[QuantizedBeat] = []
        cursor = m_start

        for idx, onset_slot in enumerate(measure_onset_slots):
            # Fill any leading gap before this onset with rests
            if onset_slot > cursor:
                gap = onset_slot - cursor
                for dur, dotted in decompose_slots_to_durations(gap, safe_grid):
                    beats.append(
                        QuantizedBeat(duration=dur, midi_pitches=[], is_rest=True, dotted=dotted)
                    )
                cursor = onset_slot

            next_boundary = (
                measure_onset_slots[idx + 1] if idx + 1 < len(measure_onset_slots) else m_end
            )
            available_slots = max(1, next_boundary - onset_slot)
            group = onsets[onset_slot]
            pitches = sorted(group.keys())
            desired_slots = max(group.values())

            # Fit the sounding beat into available space before the next onset / barline
            sounding_slots = min(available_slots, desired_slots)
            note_parts = decompose_slots_to_durations(sounding_slots, safe_grid)
            primary_dur, primary_dotted = note_parts[0]
            primary_slots = (safe_grid // primary_dur) * (3 if primary_dotted else 2) // 2

            beats.append(
                QuantizedBeat(
                    duration=primary_dur,
                    midi_pitches=pitches,
                    is_rest=False,
                    dotted=primary_dotted,
                )
            )
            cursor = onset_slot + primary_slots

        # Fill trailing space to complete the measure cleanly
        if cursor < m_end:
            trailing = m_end - cursor
            for dur, dotted in decompose_slots_to_durations(trailing, safe_grid):
                beats.append(
                    QuantizedBeat(duration=dur, midi_pitches=[], is_rest=True, dotted=dotted)
                )

        measures_out.append(beats)

    return measures_out
