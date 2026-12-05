import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as alphaTab from '@coderline/alphatab';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Loader2,
  Plus,
  RefreshCw,
  Replace,
  Sliders,
  X,
} from 'lucide-react';
import { scoreToAlphaTex } from '../engine/scoreToAlphaTex';
import { shiftNoteToAdjacentString } from '../engine/transcriptionApi';
import { Measure, Score, StringNumber } from '../types/score';

interface TranscribeReviewModalProps {
  isOpen: boolean;
  initialMeasures: Measure[];
  detectedNotesCount: number;
  tempo: number;
  timeSignature: [number, number];
  tuning: string[];
  grid: 8 | 16;
  onsetThreshold: number;
  isRetranscribing: boolean;
  retranscribeError: string | null;
  onRetranscribe: (grid: 8 | 16, onsetThreshold: number) => void;
  onAppendToScore: (measures: Measure[]) => void;
  onReplaceScore: (measures: Measure[]) => void;
  onClose: () => void;
}

interface SelectedDraftNote {
  measureIndex: number;
  beatIndex: number;
  stringIndex: StringNumber;
}

function cloneMeasures(measures: Measure[]): Measure[] {
  return measures.map((m) => ({
    ...m,
    beats: m.beats.map((b) => ({
      ...b,
      techniques: b.techniques ? { ...b.techniques } : undefined,
      notes: b.notes.map((n) => ({
        ...n,
        techniques: n.techniques ? { ...n.techniques } : undefined,
      })),
    })),
  }));
}

function findFirstNoteSelection(measures: Measure[]): SelectedDraftNote | null {
  for (let m = 0; m < measures.length; m += 1) {
    for (let b = 0; b < measures[m].beats.length; b += 1) {
      const beat = measures[m].beats[b];
      if (!beat.isRest && beat.notes.length > 0) {
        return {
          measureIndex: m,
          beatIndex: b,
          stringIndex: beat.notes[0].string,
        };
      }
    }
  }
  return null;
}

export const TranscribeReviewModal: React.FC<TranscribeReviewModalProps> = ({
  isOpen,
  initialMeasures,
  detectedNotesCount,
  tempo,
  timeSignature,
  tuning,
  grid,
  onsetThreshold,
  isRetranscribing,
  retranscribeError,
  onRetranscribe,
  onAppendToScore,
  onReplaceScore,
  onClose,
}) => {
  const [draftMeasures, setDraftMeasures] = useState<Measure[]>(() =>
    cloneMeasures(initialMeasures),
  );
  const [localGrid, setLocalGrid] = useState<8 | 16>(grid);
  const [localOnset, setLocalOnset] = useState<number>(onsetThreshold);
  const [selected, setSelected] = useState<SelectedDraftNote | null>(() =>
    findFirstNoteSelection(initialMeasures),
  );

  const previewMountRef = useRef<HTMLDivElement | null>(null);
  const apiRef = useRef<alphaTab.AlphaTabApi | null>(null);

  // Sync whenever fresh transcription arrives
  useEffect(() => {
    const cloned = cloneMeasures(initialMeasures);
    setDraftMeasures(cloned);
    setSelected(findFirstNoteSelection(cloned));
  }, [initialMeasures]);

  useEffect(() => {
    setLocalGrid(grid);
  }, [grid]);

  useEffect(() => {
    setLocalOnset(onsetThreshold);
  }, [onsetThreshold]);

  const previewScore: Score = useMemo(
    () => ({
      title: 'Transcription Draft Preview',
      artist: `${detectedNotesCount} detected notes`,
      tempo,
      timeSignature,
      tuning,
      measures: draftMeasures,
    }),
    [detectedNotesCount, tempo, timeSignature, tuning, draftMeasures],
  );

  const previewTex = useMemo(() => scoreToAlphaTex(previewScore), [previewScore]);

  // Mount isolated alphaTab preview inside modal
  useEffect(() => {
    if (!isOpen) return;
    const mountEl = previewMountRef.current;
    if (!mountEl) return;

    const settings: alphaTab.json.SettingsJson = {
      core: {
        tex: false,
        engine: 'svg',
        fontDirectory: '/font/',
        logLevel: alphaTab.LogLevel.Warning,
        useWorkers: true,
        includeNoteBounds: true,
      },
      display: {
        layoutMode: alphaTab.LayoutMode.Page,
        staveProfile: alphaTab.StaveProfile.ScoreTab,
        scale: 0.92,
        padding: [16, 16, 20, 16],
        resources: {
          staffLineColor: '#3f3f46',
          barSeparatorColor: '#71717a',
          barNumberColor: '#f59e0b',
          mainGlyphColor: '#f4f4f5',
          secondaryGlyphColor: '#a1a1aa',
          scoreInfoColor: '#fafafa',
        },
      },
      notation: {
        rhythmMode: alphaTab.TabRhythmMode.Automatic,
      },
      player: {
        enablePlayer: false,
      },
    };

    const api = new alphaTab.AlphaTabApi(mountEl, settings);
    apiRef.current = api;

    const offBeatClick = api.beatMouseDown.on((beat) => {
      const mIdx = beat.voice.bar.index;
      const bIdx = beat.index;
      setDraftMeasures((current) => {
        const targetBeat = current[mIdx]?.beats[bIdx];
        if (targetBeat && !targetBeat.isRest && targetBeat.notes.length > 0) {
          setSelected({
            measureIndex: mIdx,
            beatIndex: bIdx,
            stringIndex: targetBeat.notes[0].string,
          });
        }
        return current;
      });
    });

    api.tex(previewTex);

    return () => {
      offBeatClick();
      api.destroy();
      apiRef.current = null;
    };
  }, [isOpen]);

  // Re-render alphaTab preview whenever draft measures change
  useEffect(() => {
    if (!isOpen || !apiRef.current) return;
    try {
      apiRef.current.tex(previewTex);
    } catch {
      // ignore transient alphaTex errors
    }
  }, [isOpen, previewTex]);

  if (!isOpen) return null;

  const selectedBeat =
    selected !== null
      ? draftMeasures[selected.measureIndex]?.beats[selected.beatIndex]
      : undefined;
  const selectedNote =
    selected !== null && selectedBeat && !selectedBeat.isRest
      ? selectedBeat.notes.find((n) => n.string === selected.stringIndex)
      : undefined;

  const occupiedStrings = new Set<number>(
    selectedBeat && !selectedBeat.isRest ? selectedBeat.notes.map((n) => n.string) : [],
  );

  const shiftUpCandidate = selectedNote
    ? shiftNoteToAdjacentString(selectedNote, 'up', tuning, occupiedStrings)
    : null;
  const shiftDownCandidate = selectedNote
    ? shiftNoteToAdjacentString(selectedNote, 'down', tuning, occupiedStrings)
    : null;

  const applyShift = (direction: 'up' | 'down') => {
    if (!selected || !selectedNote) return;
    const candidate = direction === 'up' ? shiftUpCandidate : shiftDownCandidate;
    if (!candidate) return;

    setDraftMeasures((prev) => {
      const next = cloneMeasures(prev);
      const beat = next[selected.measureIndex]?.beats[selected.beatIndex];
      if (!beat) return prev;
      beat.notes = beat.notes
        .map((n) => (n.string === selected.stringIndex ? candidate : n))
        .sort((a, b) => a.string - b.string);
      return next;
    });

    setSelected({
      ...selected,
      stringIndex: candidate.string,
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Transcription Draft Review"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
    >
      <div className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-zinc-700/90 bg-zinc-900 shadow-2xl">
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-3.5">
          <div>
            <h2 className="text-base font-semibold text-zinc-100">
              AI Transcription Draft Review
            </h2>
            <p className="text-xs text-zinc-400">
              {draftMeasures.length} measure{draftMeasures.length === 1 ? '' : 's'} ·{' '}
              {detectedNotesCount} detected note{detectedNotesCount === 1 ? '' : 's'} ·{' '}
              {tempo} BPM ({timeSignature[0]}/{timeSignature[1]})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close review modal"
            className="rounded-md p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Re-Quantization & Threshold Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 bg-zinc-950/60 px-5 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-1.5 text-zinc-400">
              <Sliders className="h-3.5 w-3.5 text-amber-400" />
              <span className="font-medium text-zinc-300">Grid</span>
              <div className="flex items-center rounded border border-zinc-800 bg-zinc-950 p-0.5">
                {([8, 16] as const).map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setLocalGrid(g)}
                    className={`rounded px-2 py-0.5 font-mono text-xs font-semibold transition-colors ${
                      localGrid === g
                        ? 'bg-amber-500 text-zinc-950'
                        : 'text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200'
                    }`}
                  >
                    1/{g}
                  </button>
                ))}
              </div>
            </div>

            <label className="flex items-center gap-2 text-zinc-400">
              <span className="font-medium text-zinc-300">Onset Threshold</span>
              <input
                type="range"
                min={0.2}
                max={0.85}
                step={0.05}
                value={localOnset}
                onChange={(e) => setLocalOnset(Number(e.target.value))}
                className="w-28 accent-amber-500"
              />
              <span className="w-8 font-mono text-amber-300">{localOnset.toFixed(2)}</span>
            </label>
          </div>

          <button
            type="button"
            disabled={isRetranscribing}
            onClick={() => onRetranscribe(localGrid, localOnset)}
            className="flex items-center gap-1.5 rounded-md bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-100 hover:bg-zinc-700 disabled:opacity-50 transition-colors"
          >
            {isRetranscribing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-400" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5 text-amber-400" />
            )}
            <span>{isRetranscribing ? 'Re-transcribing…' : 'Re-Transcribe'}</span>
          </button>
        </div>

        {retranscribeError && (
          <div className="border-b border-rose-500/30 bg-rose-950/60 px-5 py-2 text-xs text-rose-200">
            {retranscribeError}
          </div>
        )}

        {/* AlphaTab Preview Viewport */}
        <div className="flex-1 overflow-auto bg-zinc-950 p-4">
          <div className="mx-auto min-h-[260px] rounded-lg border border-zinc-800 bg-zinc-900/70">
            <div ref={previewMountRef} className="w-full" />
          </div>
        </div>

        {/* Selected Note Fingering Adjuster */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-800 bg-zinc-950/80 px-5 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold uppercase tracking-wider text-[10px] text-zinc-500">
              Selected Beat
            </span>
            {selected && selectedBeat ? (
              <>
                <span className="font-mono text-zinc-300">
                  Bar {selected.measureIndex + 1}, Beat {selected.beatIndex + 1}
                </span>
                <div className="flex items-center gap-1">
                  {selectedBeat.notes.map((n) => {
                    const active = n.string === selected.stringIndex;
                    return (
                      <button
                        key={n.string}
                        type="button"
                        onClick={() =>
                          setSelected({ ...selected, stringIndex: n.string })
                        }
                        className={`rounded border px-2 py-0.5 font-mono text-xs transition-colors ${
                          active
                            ? 'border-amber-500 bg-amber-500/20 text-amber-200'
                            : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:border-zinc-700'
                        }`}
                      >
                        S{n.string} ({tuning[n.string - 1] ?? ''}) · F{n.fret}
                      </button>
                    );
                  })}
                </div>
              </>
            ) : (
              <span className="text-zinc-500">Click any note beat above to adjust fingering</span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={!shiftUpCandidate}
              onClick={() => applyShift('up')}
              title={
                shiftUpCandidate
                  ? `Move to String ${shiftUpCandidate.string}, Fret ${shiftUpCandidate.fret}`
                  : 'Cannot shift higher string for this pitch'
              }
              className="flex items-center gap-1 rounded-md bg-zinc-800 px-2.5 py-1 text-xs font-medium text-zinc-200 hover:bg-zinc-700 disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
            >
              <ArrowUp className="h-3.5 w-3.5 text-amber-400" />
              <span>
                Shift String Up
                {shiftUpCandidate ? ` (S${shiftUpCandidate.string}·F${shiftUpCandidate.fret})` : ''}
              </span>
            </button>
            <button
              type="button"
              disabled={!shiftDownCandidate}
              onClick={() => applyShift('down')}
              title={
                shiftDownCandidate
                  ? `Move to String ${shiftDownCandidate.string}, Fret ${shiftDownCandidate.fret}`
                  : 'Cannot shift lower string for this pitch'
              }
              className="flex items-center gap-1 rounded-md bg-zinc-800 px-2.5 py-1 text-xs font-medium text-zinc-200 hover:bg-zinc-700 disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
            >
              <ArrowDown className="h-3.5 w-3.5 text-amber-400" />
              <span>
                Shift String Down
                {shiftDownCandidate
                  ? ` (S${shiftDownCandidate.string}·F${shiftDownCandidate.fret})`
                  : ''}
              </span>
            </button>
          </div>
        </div>

        {/* Modal Footer Commit Actions */}
        <div className="flex items-center justify-between border-t border-zinc-800 bg-zinc-900 px-5 py-3">
          <span className="flex items-center gap-1.5 text-[11px] text-zinc-500">
            <Check className="h-3.5 w-3.5 text-emerald-400" />
            Both commit options are fully undoable (Ctrl+Z)
          </span>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md px-3 py-1.5 text-xs font-medium text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 transition-colors"
            >
              Discard
            </button>
            <button
              type="button"
              disabled={draftMeasures.length === 0}
              onClick={() => onReplaceScore(draftMeasures)}
              className="flex items-center gap-1.5 rounded-md border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/25 disabled:opacity-40 transition-colors"
            >
              <Replace className="h-3.5 w-3.5" />
              Replace Score
            </button>
            <button
              type="button"
              disabled={draftMeasures.length === 0}
              onClick={() => onAppendToScore(draftMeasures)}
              className="flex items-center gap-1.5 rounded-md bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-emerald-500 disabled:opacity-40 transition-colors"
            >
              <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
              Append to Score
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
