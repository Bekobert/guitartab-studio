from __future__ import annotations

import math
import re
from typing import Iterable, Sequence

from .schemas import BeatModel, MeasureModel, NoteModel, QuantizedBeat

STANDARD_TUNING: tuple[str, ...] = ("E4", "B3", "G3", "D3", "A2", "E2")
MAX_FRET = 24
DEFAULT_MAX_HAND_SPAN = 4

_STEP_TO_SEMITONE = {
    "C": 0,
    "D": 2,
    "E": 4,
    "F": 5,
    "G": 7,
    "A": 9,
    "B": 11,
}

_NOTE_RE = re.compile(r"^([A-Ga-g])([#b]?)(-?\d+)$")


def note_name_to_midi(note_name: str) -> int:
    """Converts scientific pitch notation (e.g., 'E2', 'Eb4', 'F#3') to MIDI note number."""
    match = _NOTE_RE.match(note_name.strip())
    if not match:
        raise ValueError(f"Invalid pitch name: {note_name!r}")
    step = match.group(1).upper()
    accidental = match.group(2)
    octave = int(match.group(3))
    alter = 1 if accidental == "#" else -1 if accidental == "b" else 0
    return (octave + 1) * 12 + _STEP_TO_SEMITONE[step] + alter


def parse_tuning(tuning: Sequence[str] | str | None) -> list[int]:
    """Parses 6-string tuning from string 1 (high) to string 6 (low) into MIDI note numbers."""
    if tuning is None:
        names = list(STANDARD_TUNING)
    elif isinstance(tuning, str):
        names = [token.strip() for token in tuning.split(",") if token.strip()]
    else:
        names = [str(token).strip() for token in tuning if str(token).strip()]

    if len(names) != 6:
        names = list(STANDARD_TUNING)

    return [note_name_to_midi(name) for name in names]


def get_playable_midi_range(tuning_midi: Sequence[int], max_fret: int = MAX_FRET) -> tuple[int, int]:
    """Returns (min_midi, max_midi) playable for the given 6-string tuning."""
    return (min(tuning_midi), max(tuning_midi) + max_fret)


def get_note_candidates(
    midi_pitch: int,
    tuning_midi: Sequence[int],
    max_fret: int = MAX_FRET,
) -> list[tuple[int, int]]:
    """Returns all valid (string_number, fret) positions for a MIDI pitch."""
    positions: list[tuple[int, int]] = []
    for idx, open_midi in enumerate(tuning_midi):
        fret = midi_pitch - open_midi
        if 0 <= fret <= max_fret:
            positions.append((idx + 1, fret))
    return positions


Fingering = tuple[tuple[int, int], ...]


def generate_beat_candidates(
    midi_pitches: Sequence[int],
    tuning_midi: Sequence[int],
    max_span: int = DEFAULT_MAX_HAND_SPAN,
    max_fret: int = MAX_FRET,
) -> list[Fingering]:
    """
    Generates all playable (string, fret) fingerings for a single beat:
    - No two notes on the same string
    - Fretted notes (fret > 0) fit within `max_span` frets
    Falls back cleanly if a noisy chord exceeds normal hand span or string count.
    """
    unique_pitches = sorted(set(midi_pitches))
    if not unique_pitches:
        return [()]

    # Filter to playable pitches and cap at 6 simultaneous notes (6 strings)
    playable_pitches = [
        p for p in unique_pitches if get_note_candidates(p, tuning_midi, max_fret)
    ]
    if not playable_pitches:
        return [()]
    if len(playable_pitches) > 6:
        playable_pitches = playable_pitches[:6]

    per_note_options = [get_note_candidates(p, tuning_midi, max_fret) for p in playable_pitches]

    def search(span_limit: int) -> list[Fingering]:
        results: list[Fingering] = []
        used_strings: set[int] = set()
        current: list[tuple[int, int]] = []

        def backtrack(
            idx: int,
            min_fretted: int | None,
            max_fretted: int | None,
        ) -> None:
            if idx == len(per_note_options):
                results.append(tuple(sorted(current, key=lambda pair: pair[0])))
                return

            for string_num, fret in per_note_options[idx]:
                if string_num in used_strings:
                    continue
                next_min = min_fretted
                next_max = max_fretted
                if fret > 0:
                    next_min = fret if next_min is None else min(next_min, fret)
                    next_max = fret if next_max is None else max(next_max, fret)
                    if next_max - next_min > span_limit:
                        continue

                used_strings.add(string_num)
                current.append((string_num, fret))
                backtrack(idx + 1, next_min, next_max)
                current.pop()
                used_strings.remove(string_num)

        backtrack(0, None, None)
        return results

    candidates = search(max_span)
    if candidates:
        return candidates

    # Relax hand span slightly for wide voicings
    candidates = search(max_span + 2)
    if candidates:
        return candidates

    # Greedy fallback if two detected pitches collide on the only available string
    used: set[int] = set()
    greedy: list[tuple[int, int]] = []
    for options in per_note_options:
        available = [opt for opt in options if opt[0] not in used]
        if available:
            best = min(available, key=lambda opt: opt[1])
            used.add(best[0])
            greedy.append(best)
    return [tuple(sorted(greedy, key=lambda pair: pair[0]))]


def _hand_position(fingering: Fingering) -> tuple[float, float, bool]:
    """
    Returns (avg_fretted_position, avg_string, all_open).
    """
    if not fingering:
        return (0.0, 3.5, True)
    avg_string = sum(s for s, _ in fingering) / len(fingering)
    fretted = [f for _, f in fingering if f > 0]
    if not fretted:
        return (0.0, avg_string, True)
    return (sum(fretted) / len(fretted), avg_string, False)


def compute_state_cost(fingering: Fingering) -> float:
    """
    State cost for a single beat fingering:
    - Strong preference for open strings (fret == 0)
    - Gentle preference for lower frets (1-12) over high frets (13-24)
    - Mild penalty for wide finger stretch and interior skipped strings in chords
    """
    if not fingering:
        return 0.0

    cost = 0.0
    fretted: list[int] = []
    strings: list[int] = []

    for string_num, fret in fingering:
        strings.append(string_num)
        if fret == 0:
            # Open string bonus
            cost += 0.0
        elif fret <= 12:
            cost += 0.35 * fret
            fretted.append(fret)
        else:
            cost += 0.35 * 12 + 0.95 * (fret - 12)
            fretted.append(fret)

    if len(fretted) > 1:
        span = max(fretted) - min(fretted)
        cost += 0.65 * span

    if len(strings) > 1:
        string_span = max(strings) - min(strings) + 1
        interior_gaps = max(0, string_span - len(strings))
        cost += 0.3 * interior_gaps

    return cost


def compute_transition_cost(prev_fingering: Fingering, curr_fingering: Fingering) -> float:
    """
    Transition cost between consecutive sounding beats:
    - Penalizes hand-position jumps abs(prev_avg_fret - curr_avg_fret)
    - Penalizes large string skips
    - Keeps open strings inexpensive to pluck from nearby positions
    """
    if not prev_fingering or not curr_fingering:
        return 0.0

    prev_fret, prev_str, prev_open = _hand_position(prev_fingering)
    curr_fret, curr_str, curr_open = _hand_position(curr_fingering)

    string_jump = abs(prev_str - curr_str)

    if curr_open and prev_open:
        return 0.25 * string_jump
    if curr_open:
        return 0.15 * prev_fret + 0.3 * string_jump
    if prev_open:
        return 0.45 * curr_fret + 0.3 * string_jump

    fret_jump = abs(prev_fret - curr_fret)
    large_shift_penalty = 1.0 * max(0.0, fret_jump - 4.0)
    return 1.45 * fret_jump + large_shift_penalty + 0.35 * string_jump


def optimize_beat_sequence(
    pitch_groups: Sequence[Sequence[int]],
    tuning: Sequence[str] | str | None = None,
    max_span: int = DEFAULT_MAX_HAND_SPAN,
) -> list[Fingering]:
    """
    Runs a Dynamic Programming (Viterbi) search across a sequence of beats (each
    a list of MIDI pitches; empty list represents a rest) and returns the globally
    minimum-cost playable sequence of (string, fret) fingerings.
    """
    tuning_midi = parse_tuning(tuning)
    if not pitch_groups:
        return []

    # Collect non-rest indices so Viterbi transitions directly across sounding beats
    sounding_indices: list[int] = []
    candidates_per_step: list[list[Fingering]] = []

    for idx, pitches in enumerate(pitch_groups):
        if not pitches:
            continue
        cands = generate_beat_candidates(pitches, tuning_midi, max_span=max_span)
        if cands and cands[0]:
            sounding_indices.append(idx)
            candidates_per_step.append(cands)

    result: list[Fingering] = [() for _ in pitch_groups]
    if not sounding_indices:
        return result

    num_steps = len(candidates_per_step)
    dp: list[list[float]] = []
    backptr: list[list[int]] = []

    # Base step (t = 0)
    first_costs = [compute_state_cost(cand) for cand in candidates_per_step[0]]
    dp.append(first_costs)
    backptr.append([-1] * len(first_costs))

    # Forward DP pass
    for t in range(1, num_steps):
        prev_cands = candidates_per_step[t - 1]
        curr_cands = candidates_per_step[t]
        prev_dp = dp[t - 1]

        curr_dp: list[float] = []
        curr_bp: list[int] = []

        for curr_cand in curr_cands:
            s_cost = compute_state_cost(curr_cand)
            best_total = math.inf
            best_prev = 0
            for prev_idx, prev_cand in enumerate(prev_cands):
                total = prev_dp[prev_idx] + compute_transition_cost(prev_cand, curr_cand) + s_cost
                if total < best_total:
                    best_total = total
                    best_prev = prev_idx
            curr_dp.append(best_total)
            curr_bp.append(best_prev)

        dp.append(curr_dp)
        backptr.append(curr_bp)

    # Backtrack optimal path
    best_last_idx = min(range(len(dp[-1])), key=lambda i: dp[-1][i])
    chosen_indices = [0] * num_steps
    chosen_indices[-1] = best_last_idx
    for t in range(num_steps - 1, 0, -1):
        chosen_indices[t - 1] = backptr[t][chosen_indices[t]]

    for step_idx, beat_idx in enumerate(sounding_indices):
        result[beat_idx] = candidates_per_step[step_idx][chosen_indices[step_idx]]

    return result


def optimize_quantized_measures(
    quantized_measures: Sequence[Sequence[QuantizedBeat]],
    tuning: Sequence[str] | str | None = None,
    id_prefix: str = "ai",
) -> list[MeasureModel]:
    """
    Runs Viterbi optimization across all beats across all measures (preserving
    hand-position continuity across bar lines!) and returns Pydantic MeasureModels.
    """
    flat_pitches: list[list[int]] = []
    measure_lengths: list[int] = []

    for measure_beats in quantized_measures:
        measure_lengths.append(len(measure_beats))
        for qbeat in measure_beats:
            flat_pitches.append([] if qbeat.is_rest else list(qbeat.midi_pitches))

    optimal_fingerings = optimize_beat_sequence(flat_pitches, tuning=tuning)

    measures: list[MeasureModel] = []
    flat_cursor = 0
    for m_idx, measure_beats in enumerate(quantized_measures):
        beats_out: list[BeatModel] = []
        for b_idx, qbeat in enumerate(measure_beats):
            fingering = optimal_fingerings[flat_cursor]
            flat_cursor += 1
            is_rest = qbeat.is_rest or len(fingering) == 0
            notes = (
                []
                if is_rest
                else [NoteModel(string=s, fret=f) for s, f in fingering]
            )
            techniques = {"dotted": True} if qbeat.dotted else None
            beats_out.append(
                BeatModel(
                    id=f"{id_prefix}-m{m_idx + 1}-b{b_idx + 1}",
                    duration=qbeat.duration,
                    notes=notes,
                    isRest=is_rest,
                    techniques=techniques,
                )
            )
        measures.append(
            MeasureModel(
                id=f"{id_prefix}-m{m_idx + 1}",
                beats=beats_out,
            )
        )

    return measures
