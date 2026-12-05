import React from 'react';
import { Sparkles } from 'lucide-react';
import { useScoreStore } from '../store/scoreStore';

interface TechniquesBarProps {
  onRefocusCanvas: () => void;
}

export const TechniquesBar: React.FC<TechniquesBarProps> = ({ onRefocusCanvas }) => {
  const score = useScoreStore((s) => s.score);
  const cursor = useScoreStore((s) => s.cursor);

  const toggleHammerOnPullOff = useScoreStore((s) => s.toggleHammerOnPullOff);
  const cycleSlide = useScoreStore((s) => s.cycleSlide);
  const toggleVibrato = useScoreStore((s) => s.toggleVibrato);
  const cycleBend = useScoreStore((s) => s.cycleBend);
  const toggleGhostNote = useScoreStore((s) => s.toggleGhostNote);
  const togglePalmMute = useScoreStore((s) => s.togglePalmMute);
  const toggleDotted = useScoreStore((s) => s.toggleDotted);

  const currentBeat = score.measures[cursor.measureIndex]?.beats[cursor.beatIndex];
  const currentNote =
    currentBeat && !currentBeat.isRest
      ? currentBeat.notes.find((n) => n.string === cursor.stringIndex)
      : undefined;

  const hasNote = Boolean(currentNote);
  const hasPlayableBeat = Boolean(currentBeat && !currentBeat.isRest && currentBeat.notes.length > 0);
  const noteTech = currentNote?.techniques;
  const beatTech = currentBeat?.techniques;

  const withRefocus = (fn: () => void) => () => {
    fn();
    onRefocusCanvas();
  };

  const slideLabel =
    noteTech?.slide === 'legato'
      ? 'Slide: Legato'
      : noteTech?.slide === 'shift'
        ? 'Slide: Shift'
        : 'Slide';

  const bendLabel =
    noteTech?.bend === 'half'
      ? 'Bend: 1/2'
      : noteTech?.bend === 'full'
        ? 'Bend: Full'
        : 'Bend';

  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-zinc-800/90 bg-zinc-900/75 px-3 py-1.5 text-xs select-none">
      <div className="flex items-center gap-1.5 pr-2 border-r border-zinc-800 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
        <Sparkles className="h-3.5 w-3.5 text-amber-400" />
        <span>Techniques</span>
      </div>

      {/* Note-Level Techniques */}
      <div className="flex flex-wrap items-center gap-1 pr-2 border-r border-zinc-800">
        <button
          type="button"
          disabled={!hasNote}
          onClick={withRefocus(toggleHammerOnPullOff)}
          title="Toggle Hammer-On / Pull-Off (H)"
          className={`flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-colors disabled:opacity-35 disabled:cursor-not-allowed ${
            noteTech?.hammerOnPullOff
              ? 'bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/50'
              : 'bg-zinc-800/70 text-zinc-300 hover:bg-zinc-800 hover:text-zinc-100'
          }`}
        >
          <span>H/P</span>
          <kbd className="rounded bg-zinc-950/70 px-1 font-mono text-[10px] text-zinc-400">H</kbd>
        </button>

        <button
          type="button"
          disabled={!hasNote}
          onClick={withRefocus(cycleSlide)}
          title="Cycle Slide: None -> Legato -> Shift (S)"
          className={`flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-colors disabled:opacity-35 disabled:cursor-not-allowed ${
            noteTech?.slide
              ? 'bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/50'
              : 'bg-zinc-800/70 text-zinc-300 hover:bg-zinc-800 hover:text-zinc-100'
          }`}
        >
          <span>{slideLabel}</span>
          <kbd className="rounded bg-zinc-950/70 px-1 font-mono text-[10px] text-zinc-400">S</kbd>
        </button>

        <button
          type="button"
          disabled={!hasNote}
          onClick={withRefocus(toggleVibrato)}
          title="Toggle Vibrato (V)"
          className={`flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-colors disabled:opacity-35 disabled:cursor-not-allowed ${
            noteTech?.vibrato
              ? 'bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/50'
              : 'bg-zinc-800/70 text-zinc-300 hover:bg-zinc-800 hover:text-zinc-100'
          }`}
        >
          <span>Vibrato</span>
          <kbd className="rounded bg-zinc-950/70 px-1 font-mono text-[10px] text-zinc-400">V</kbd>
        </button>

        <button
          type="button"
          disabled={!hasNote}
          onClick={withRefocus(cycleBend)}
          title="Cycle Bend: None -> Half-Step -> Full-Step (B)"
          className={`flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-colors disabled:opacity-35 disabled:cursor-not-allowed ${
            noteTech?.bend
              ? 'bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/50'
              : 'bg-zinc-800/70 text-zinc-300 hover:bg-zinc-800 hover:text-zinc-100'
          }`}
        >
          <span>{bendLabel}</span>
          <kbd className="rounded bg-zinc-950/70 px-1 font-mono text-[10px] text-zinc-400">B</kbd>
        </button>

        <button
          type="button"
          disabled={!hasNote}
          onClick={withRefocus(toggleGhostNote)}
          title="Toggle Ghost Note (G)"
          className={`flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-colors disabled:opacity-35 disabled:cursor-not-allowed ${
            noteTech?.ghostNote
              ? 'bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/50'
              : 'bg-zinc-800/70 text-zinc-300 hover:bg-zinc-800 hover:text-zinc-100'
          }`}
        >
          <span>Ghost</span>
          <kbd className="rounded bg-zinc-950/70 px-1 font-mono text-[10px] text-zinc-400">G</kbd>
        </button>
      </div>

      {/* Beat-Level Techniques */}
      <div className="flex items-center gap-1">
        <button
          type="button"
          disabled={!hasPlayableBeat}
          onClick={withRefocus(togglePalmMute)}
          title="Toggle Palm Mute on Beat (P)"
          className={`flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-colors disabled:opacity-35 disabled:cursor-not-allowed ${
            beatTech?.palmMute
              ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/50'
              : 'bg-zinc-800/70 text-zinc-300 hover:bg-zinc-800 hover:text-zinc-100'
          }`}
        >
          <span>Palm Mute</span>
          <kbd className="rounded bg-zinc-950/70 px-1 font-mono text-[10px] text-zinc-400">P</kbd>
        </button>

        <button
          type="button"
          disabled={!currentBeat}
          onClick={withRefocus(toggleDotted)}
          title="Toggle Dotted Duration (.)"
          className={`flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-colors disabled:opacity-35 disabled:cursor-not-allowed ${
            beatTech?.dotted
              ? 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-500/50'
              : 'bg-zinc-800/70 text-zinc-300 hover:bg-zinc-800 hover:text-zinc-100'
          }`}
        >
          <span>Dotted</span>
          <kbd className="rounded bg-zinc-950/70 px-1 font-mono text-[10px] text-zinc-400">.</kbd>
        </button>
      </div>
    </div>
  );
};
