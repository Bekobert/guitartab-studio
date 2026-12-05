import React from 'react';
import { staffStepToLabel } from '../engine/pitchMapper';
import { useScoreStore } from '../store/scoreStore';
import { StringNumber } from '../types/score';

interface FretboardBarProps {
  canvasFocused: boolean;
  onRefocusCanvas: () => void;
}

const STRING_NUMBERS: readonly StringNumber[] = [1, 2, 3, 4, 5, 6];
const QUICK_FRETS = [0, 1, 2, 3, 5, 7, 8, 9, 10, 12, 14, 15, 17, 19, 21, 24] as const;

export const FretboardBar: React.FC<FretboardBarProps> = ({
  canvasFocused,
  onRefocusCanvas,
}) => {
  const score = useScoreStore((s) => s.score);
  const cursor = useScoreStore((s) => s.cursor);
  const pendingDigit = useScoreStore((s) => s.pendingDigit);
  const statusMessage = useScoreStore((s) => s.statusMessage);
  const setCursor = useScoreStore((s) => s.setCursor);
  const toggleEditMode = useScoreStore((s) => s.toggleEditMode);
  const setFret = useScoreStore((s) => s.setFret);

  const measure = score.measures[cursor.measureIndex];
  const beat = measure?.beats[cursor.beatIndex];
  const noteOnCursor = beat && !beat.isRest
    ? beat.notes.find((n) => n.string === cursor.stringIndex)
    : undefined;

  return (
    <footer className="border-t border-zinc-800 bg-zinc-900/95 select-none">
      {/* Quick 6-String Active Beat Inspector & Fret Picker */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800/80 px-4 py-2">
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
            Strings
          </span>
          <div className="flex items-center gap-1">
            {STRING_NUMBERS.map((strNum) => {
              const tuningLabel = score.tuning[strNum - 1] ?? `S${strNum}`;
              const note =
                beat && !beat.isRest ? beat.notes.find((n) => n.string === strNum) : undefined;
              const isSelected = cursor.stringIndex === strNum;
              return (
                <button
                  key={strNum}
                  type="button"
                  onClick={() => {
                    setCursor({ editMode: 'tab', stringIndex: strNum, accidental: 0 });
                    onRefocusCanvas();
                  }}
                  title={`String ${strNum} (${tuningLabel})`}
                  className={`flex items-center gap-1.5 rounded-md border px-2 py-1 font-mono text-xs transition-colors ${
                    isSelected
                      ? 'border-amber-500/80 bg-amber-500/15 text-amber-200'
                      : note
                        ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300 hover:border-emerald-500/60'
                        : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                  }`}
                >
                  <span className="text-[10px] text-zinc-500">{tuningLabel}</span>
                  <span className="min-w-[1.25rem] text-center font-bold">
                    {note !== undefined ? note.fret : '–'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Quick Fret Buttons */}
        <div className="hidden lg:flex items-center gap-1">
          <span className="mr-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
            Fret
          </span>
          {QUICK_FRETS.map((fret) => {
            const isActiveFret = noteOnCursor?.fret === fret;
            return (
              <button
                key={fret}
                type="button"
                onClick={() => {
                  setFret(fret);
                  onRefocusCanvas();
                }}
                className={`h-6 min-w-[1.6rem] rounded px-1 font-mono text-[11px] font-semibold transition-colors ${
                  isActiveFret
                    ? 'bg-amber-500 text-zinc-950'
                    : 'bg-zinc-950 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100'
                }`}
              >
                {fret}
              </button>
            );
          })}
        </div>
      </div>

      {/* Cursor Telemetry & Keyboard Cheat-Sheet Status Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-zinc-950 px-4 py-1.5 text-[11px] text-zinc-400">
        <div className="flex flex-wrap items-center gap-3 font-mono">
          <span className="inline-flex items-center gap-1.5">
            <span
              className={`h-2 w-2 rounded-full ${
                canvasFocused ? 'bg-emerald-400 shadow-[0_0_6px_#34d399]' : 'bg-zinc-600'
              }`}
            />
            <span className={canvasFocused ? 'text-emerald-300' : 'text-zinc-500'}>
              {canvasFocused ? 'KEYBOARD ACTIVE' : 'CLICK TAB TO EDIT'}
            </span>
          </span>

          <span className="text-zinc-700">|</span>

          <button
            type="button"
            onClick={() => {
              toggleEditMode();
              onRefocusCanvas();
            }}
            title="Toggle Edit Mode: Tablature / Standard Notation (Tab)"
            className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider transition-colors ${
              cursor.editMode === 'notation'
                ? 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-500/50 hover:bg-sky-500/30'
                : 'bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/50 hover:bg-amber-500/30'
            }`}
          >
            {cursor.editMode === 'notation' ? 'NOTATION' : 'TAB'}
          </button>

          <span>
            Bar{' '}
            <strong className="text-zinc-100">
              {cursor.measureIndex + 1}/{score.measures.length}
            </strong>
          </span>
          <span>
            Beat{' '}
            <strong className="text-zinc-100">
              {cursor.beatIndex + 1}/{measure?.beats.length ?? 1}
            </strong>
          </span>
          {cursor.editMode === 'tab' ? (
            <span>
              String{' '}
              <strong className="text-amber-300">
                {cursor.stringIndex} ({score.tuning[cursor.stringIndex - 1] ?? ''})
              </strong>
            </span>
          ) : (
            <span>
              Staff{' '}
              <strong className="text-sky-300">
                {staffStepToLabel(cursor.staffStep, cursor.accidental)} (step {cursor.staffStep})
              </strong>
            </span>
          )}
          <span>
            Dur{' '}
            <strong className="text-zinc-100">
              1/{beat?.duration ?? 4}
              {beat?.techniques?.dotted ? '.' : ''}
            </strong>
          </span>
          <span>
            Value{' '}
            <strong className="text-emerald-300">
              {beat?.isRest
                ? 'REST'
                : noteOnCursor !== undefined
                  ? `Fret ${noteOnCursor.fret}`
                  : 'Empty'}
            </strong>
          </span>

          {pendingDigit && (
            <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-amber-300">
              2-digit: {pendingDigit.digit}_
            </span>
          )}

          {statusMessage && (
            <>
              <span className="text-zinc-700">|</span>
              <span className="text-zinc-300 truncate max-w-[260px]">{statusMessage}</span>
            </>
          )}
        </div>

        <div className="hidden md:flex items-center gap-2.5 text-[10px] text-zinc-500">
          <span>
            <kbd className="rounded bg-zinc-900 px-1 py-0.5 font-mono text-zinc-300 border border-zinc-800">
              ←↑↓→
            </kbd>{' '}
            Move
          </span>
          <span>
            <kbd className="rounded bg-zinc-900 px-1 py-0.5 font-mono text-zinc-300 border border-zinc-800">
              Tab
            </kbd>{' '}
            Mode
          </span>
          {cursor.editMode === 'notation' ? (
            <>
              <span>
                <kbd className="rounded bg-zinc-900 px-1 py-0.5 font-mono text-zinc-300 border border-zinc-800">
                  Enter
                </kbd>{' '}
                Note
              </span>
              <span>
                <kbd className="rounded bg-zinc-900 px-1 py-0.5 font-mono text-zinc-300 border border-zinc-800">
                  #/Shift+↑↓
                </kbd>{' '}
                Acc
              </span>
            </>
          ) : (
            <span>
              <kbd className="rounded bg-zinc-900 px-1 py-0.5 font-mono text-zinc-300 border border-zinc-800">
                0-9
              </kbd>{' '}
              Fret
            </span>
          )}
          <span>
            <kbd className="rounded bg-zinc-900 px-1 py-0.5 font-mono text-zinc-300 border border-zinc-800">
              Del
            </kbd>{' '}
            Clear
          </span>
          <span>
            <kbd className="rounded bg-zinc-900 px-1 py-0.5 font-mono text-zinc-300 border border-zinc-800">
              +/-
            </kbd>{' '}
            Dur
          </span>
          <span>
            <kbd className="rounded bg-zinc-900 px-1 py-0.5 font-mono text-zinc-300 border border-zinc-800">
              R
            </kbd>{' '}
            Rest
          </span>
          <span>
            <kbd className="rounded bg-zinc-900 px-1 py-0.5 font-mono text-zinc-300 border border-zinc-800">
              H/S/V/B/P/.
            </kbd>{' '}
            Tech
          </span>
          <span>
            <kbd className="rounded bg-zinc-900 px-1 py-0.5 font-mono text-zinc-300 border border-zinc-800">
              Space
            </kbd>{' '}
            Play
          </span>
          <span>
            <kbd className="rounded bg-zinc-900 px-1 py-0.5 font-mono text-zinc-300 border border-zinc-800">
              Ctrl+Z/Y
            </kbd>{' '}
            Undo/Redo
          </span>
        </div>
      </div>
    </footer>
  );
};
