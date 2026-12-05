import React, { useEffect, useState } from 'react';
import {
  FileCode2,
  FilePlus2,
  FileText,
  FolderOpen,
  Guitar,
  Mic,
  MinusSquare,
  Pause,
  Play,
  PlusSquare,
  Redo2,
  Repeat,
  Save,
  Square,
  Timer,
  Undo2,
} from 'lucide-react';
import { useScoreStore } from '../store/scoreStore';
import {
  DURATIONS,
  Duration,
  MAX_TEMPO,
  MIN_TEMPO,
  PLAYBACK_SPEEDS,
  PlaybackSpeed,
  TUNING_PRESETS,
} from '../types/score';

interface ToolbarProps {
  onNewProject: () => void;
  onOpenProject: () => void;
  onSaveProject: () => void;
  onExportPdf: () => void;
  onExportMusicXml: () => void;
  isExportingPdf: boolean;
  onTogglePlay: () => void;
  onStop: () => void;
  isRecordPanelOpen: boolean;
  isRecordingActive: boolean;
  backendOnline: boolean;
  onToggleRecordPanel: () => void;
  onRefocusCanvas: () => void;
}

const DURATION_LABELS: Record<Duration, { short: string; title: string }> = {
  1: { short: '1/1', title: 'Whole note (1/1)' },
  2: { short: '1/2', title: 'Half note (1/2)' },
  4: { short: '1/4', title: 'Quarter note (1/4)' },
  8: { short: '1/8', title: 'Eighth note (1/8)' },
  16: { short: '1/16', title: 'Sixteenth note (1/16)' },
};

function findMatchingTuningPresetId(tuning: string[]): string {
  const normalized = tuning.map((n) => n.trim().toUpperCase()).join(',');
  const match = TUNING_PRESETS.find(
    (preset) => preset.tuning.map((n) => n.toUpperCase()).join(',') === normalized,
  );
  return match ? match.id : 'custom';
}

export const Toolbar: React.FC<ToolbarProps> = ({
  onNewProject,
  onOpenProject,
  onSaveProject,
  onExportPdf,
  onExportMusicXml,
  isExportingPdf,
  onTogglePlay,
  onStop,
  isRecordPanelOpen,
  isRecordingActive,
  backendOnline,
  onToggleRecordPanel,
  onRefocusCanvas,
}) => {
  const score = useScoreStore((s) => s.score);
  const cursor = useScoreStore((s) => s.cursor);
  const activeDuration = useScoreStore((s) => s.activeDuration);
  const isPlaying = useScoreStore((s) => s.isPlaying);
  const isMetronomeEnabled = useScoreStore((s) => s.isMetronomeEnabled);
  const isLooping = useScoreStore((s) => s.isLooping);
  const loopStartMeasure = useScoreStore((s) => s.loopStartMeasure);
  const loopEndMeasure = useScoreStore((s) => s.loopEndMeasure);
  const playbackSpeed = useScoreStore((s) => s.playbackSpeed);
  const isDirty = useScoreStore((s) => s.isDirty);
  const canUndo = useScoreStore((s) => s.past.length > 0);
  const canRedo = useScoreStore((s) => s.future.length > 0);

  const setTempo = useScoreStore((s) => s.setTempo);
  const setTuning = useScoreStore((s) => s.setTuning);
  const setBeatDuration = useScoreStore((s) => s.setBeatDuration);
  const toggleRest = useScoreStore((s) => s.toggleRest);
  const addMeasure = useScoreStore((s) => s.addMeasure);
  const deleteMeasure = useScoreStore((s) => s.deleteMeasure);
  const undo = useScoreStore((s) => s.undo);
  const redo = useScoreStore((s) => s.redo);
  const toggleMetronome = useScoreStore((s) => s.toggleMetronome);
  const toggleLooping = useScoreStore((s) => s.toggleLooping);
  const setLoopStartMeasure = useScoreStore((s) => s.setLoopStartMeasure);
  const setLoopEndMeasure = useScoreStore((s) => s.setLoopEndMeasure);
  const setPlaybackSpeed = useScoreStore((s) => s.setPlaybackSpeed);

  const currentBeat = score.measures[cursor.measureIndex]?.beats[cursor.beatIndex];
  const isCurrentRest = Boolean(currentBeat?.isRest);
  const measureCount = score.measures.length;
  const activePresetId = findMatchingTuningPresetId(score.tuning);

  const [tempoInput, setTempoInput] = useState(String(score.tempo));

  useEffect(() => {
    setTempoInput(String(score.tempo));
  }, [score.tempo]);

  const commitTempo = () => {
    const parsed = Number.parseInt(tempoInput, 10);
    if (!Number.isNaN(parsed)) {
      const clamped = Math.max(MIN_TEMPO, Math.min(MAX_TEMPO, parsed));
      setTempo(clamped);
      setTempoInput(String(clamped));
    } else {
      setTempoInput(String(score.tempo));
    }
  };

  const withRefocus = (fn: () => void) => () => {
    fn();
    onRefocusCanvas();
  };

  return (
    <header className="flex flex-wrap items-center gap-2 border-b border-zinc-800 bg-zinc-900/95 px-3 py-2 select-none shadow-md">
      {/* Brand Badge */}
      <div className="flex items-center gap-2 pr-2 border-r border-zinc-800">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-amber-500 to-orange-600 text-zinc-950 shadow-sm shadow-amber-500/20">
          <Guitar className="h-4.5 w-4.5 stroke-[2.25]" />
        </div>
        <div className="leading-tight">
          <div className="flex items-center gap-1.5 text-sm font-semibold tracking-tight text-zinc-100">
            GuitarTab Studio
            {isDirty && (
              <span
                className="h-1.5 w-1.5 rounded-full bg-amber-400"
                title="Unsaved changes"
              />
            )}
          </div>
          <div className="text-[10px] font-medium uppercase tracking-wider text-zinc-500">
            AI Studio v0.3
          </div>
        </div>
      </div>

      {/* File & Export Operations */}
      <div className="flex items-center gap-1 pr-2 border-r border-zinc-800">
        <button
          type="button"
          onClick={withRefocus(onNewProject)}
          title="New Project (Ctrl+N)"
          className="flex items-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium text-zinc-300 hover:bg-zinc-800 hover:text-zinc-100 transition-colors"
        >
          <FilePlus2 className="h-3.5 w-3.5 text-zinc-400" />
          <span className="hidden 2xl:inline">New</span>
        </button>
        <button
          type="button"
          onClick={withRefocus(onOpenProject)}
          title="Open Project .json (Ctrl+O)"
          className="flex items-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium text-zinc-300 hover:bg-zinc-800 hover:text-zinc-100 transition-colors"
        >
          <FolderOpen className="h-3.5 w-3.5 text-zinc-400" />
          <span className="hidden 2xl:inline">Open</span>
        </button>
        <button
          type="button"
          onClick={withRefocus(onSaveProject)}
          title="Save Project .json (Ctrl+S)"
          className="flex items-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium text-zinc-300 hover:bg-zinc-800 hover:text-zinc-100 transition-colors"
        >
          <Save className="h-3.5 w-3.5 text-amber-400" />
          <span className="hidden 2xl:inline">Save</span>
        </button>
        <button
          type="button"
          disabled={isExportingPdf}
          onClick={withRefocus(onExportPdf)}
          title="Export Print-Ready A4 Vector PDF"
          className="flex items-center gap-1 rounded-md bg-zinc-800/70 px-2 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-700 disabled:opacity-50 transition-colors"
        >
          <FileText className="h-3.5 w-3.5 text-rose-400" />
          <span>{isExportingPdf ? 'PDF…' : 'PDF'}</span>
        </button>
        <button
          type="button"
          onClick={withRefocus(onExportMusicXml)}
          title="Export MusicXML 4.0 (.musicxml)"
          className="flex items-center gap-1 rounded-md bg-zinc-800/70 px-2 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-700 transition-colors"
        >
          <FileCode2 className="h-3.5 w-3.5 text-sky-400" />
          <span>XML</span>
        </button>
      </div>

      {/* Undo / Redo */}
      <div className="flex items-center gap-1 pr-2 border-r border-zinc-800">
        <button
          type="button"
          onClick={withRefocus(undo)}
          disabled={!canUndo}
          title="Undo (Ctrl+Z)"
          className="rounded-md p-1.5 text-zinc-300 hover:bg-zinc-800 hover:text-zinc-100 disabled:opacity-30 disabled:hover:bg-transparent transition-colors"
        >
          <Undo2 className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={withRefocus(redo)}
          disabled={!canRedo}
          title="Redo (Ctrl+Y)"
          className="rounded-md p-1.5 text-zinc-300 hover:bg-zinc-800 hover:text-zinc-100 disabled:opacity-30 disabled:hover:bg-transparent transition-colors"
        >
          <Redo2 className="h-4 w-4" />
        </button>
      </div>

      {/* Transport, Tempo, Speed & Loop Range */}
      <div className="flex flex-wrap items-center gap-1.5 pr-2 border-r border-zinc-800">
        <button
          type="button"
          onClick={withRefocus(onTogglePlay)}
          title="Play / Pause (Space)"
          className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold transition-all ${
            isPlaying
              ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/50 hover:bg-emerald-500/30'
              : 'bg-emerald-600 text-zinc-950 hover:bg-emerald-500'
          }`}
        >
          {isPlaying ? (
            <Pause className="h-3.5 w-3.5 fill-current" />
          ) : (
            <Play className="h-3.5 w-3.5 fill-current" />
          )}
          <span>{isPlaying ? 'Pause' : 'Play'}</span>
        </button>

        <button
          type="button"
          onClick={withRefocus(onStop)}
          title="Stop Playback"
          className="rounded-md bg-zinc-800/80 p-1.5 text-zinc-300 hover:bg-zinc-700 hover:text-zinc-100 transition-colors"
        >
          <Square className="h-3.5 w-3.5 fill-current" />
        </button>

        {/* Record (Audio-to-Tab) Button + Local Backend Status Dot */}
        <button
          type="button"
          onClick={onToggleRecordPanel}
          title={
            backendOnline
              ? 'Record Guitar & Transcribe to Tab (AI Backend Online: 127.0.0.1:8765)'
              : 'Record Guitar & Transcribe to Tab (AI Backend Offline — start uvicorn app.main:app --port 8765)'
          }
          className={`relative flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold transition-all ${
            isRecordingActive
              ? 'bg-rose-600 text-white ring-1 ring-rose-400 animate-pulse'
              : isRecordPanelOpen
                ? 'bg-rose-500/20 text-rose-200 ring-1 ring-rose-500/50 hover:bg-rose-500/30'
                : 'bg-zinc-800/80 text-zinc-200 hover:bg-zinc-700'
          }`}
        >
          <Mic className="h-3.5 w-3.5 text-rose-400" />
          <span>Rec</span>
          <span
            className={`h-2 w-2 rounded-full ${
              backendOnline
                ? 'bg-emerald-400 shadow-[0_0_5px_#34d399]'
                : 'bg-zinc-500'
            }`}
          />
        </button>

        <button
          type="button"
          onClick={withRefocus(toggleMetronome)}
          title="Toggle Metronome Click"
          className={`flex items-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium transition-colors ${
            isMetronomeEnabled
              ? 'bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/50'
              : 'bg-zinc-800/60 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200'
          }`}
        >
          <Timer className="h-3.5 w-3.5" />
        </button>

        {/* BPM Input */}
        <label className="flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1 text-xs">
          <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
            BPM
          </span>
          <input
            type="number"
            min={MIN_TEMPO}
            max={MAX_TEMPO}
            value={tempoInput}
            onChange={(e) => setTempoInput(e.target.value)}
            onBlur={commitTempo}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                commitTempo();
                onRefocusCanvas();
              }
            }}
            aria-label="Tempo BPM"
            className="w-11 bg-transparent text-right font-mono text-xs font-semibold text-amber-300 focus:outline-none"
          />
        </label>

        {/* Playback Speed Selector */}
        <div
          className="flex items-center rounded-md border border-zinc-800 bg-zinc-950 p-0.5"
          title="Playback Speed"
        >
          {PLAYBACK_SPEEDS.map((speed) => {
            const active = playbackSpeed === speed;
            return (
              <button
                key={speed}
                type="button"
                onClick={withRefocus(() => setPlaybackSpeed(speed as PlaybackSpeed))}
                className={`rounded px-1.5 py-1 font-mono text-[11px] font-semibold transition-colors ${
                  active
                    ? 'bg-emerald-500/25 text-emerald-300'
                    : 'text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200'
                }`}
              >
                {speed === 1 ? '1.0x' : `${speed}x`}
              </button>
            );
          })}
        </div>

        {/* Loop Range Controls */}
        <div className="flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-950 px-1.5 py-0.5">
          <button
            type="button"
            onClick={withRefocus(toggleLooping)}
            title="Toggle Measure Range Loop"
            className={`flex items-center gap-1 rounded px-1.5 py-1 text-xs font-semibold transition-colors ${
              isLooping
                ? 'bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/50'
                : 'text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200'
            }`}
          >
            <Repeat className="h-3.5 w-3.5" />
            <span className="hidden xl:inline">Loop</span>
          </button>
          <input
            type="number"
            min={1}
            max={measureCount}
            value={loopStartMeasure}
            onChange={(e) => {
              const v = Number.parseInt(e.target.value, 10);
              if (!Number.isNaN(v)) setLoopStartMeasure(v);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') onRefocusCanvas();
            }}
            aria-label="Loop Start Measure"
            title="Loop Start Measure"
            className="w-10 rounded bg-zinc-900 px-1 py-0.5 text-center font-mono text-xs text-zinc-200 focus:outline-none focus:ring-1 focus:ring-amber-500/60"
          />
          <span className="text-[10px] text-zinc-500">–</span>
          <input
            type="number"
            min={1}
            max={measureCount}
            value={loopEndMeasure}
            onChange={(e) => {
              const v = Number.parseInt(e.target.value, 10);
              if (!Number.isNaN(v)) setLoopEndMeasure(v);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') onRefocusCanvas();
            }}
            aria-label="Loop End Measure"
            title="Loop End Measure"
            className="w-10 rounded bg-zinc-900 px-1 py-0.5 text-center font-mono text-xs text-zinc-200 focus:outline-none focus:ring-1 focus:ring-amber-500/60"
          />
        </div>
      </div>

      {/* Duration Selector + Rest Toggle */}
      <div className="flex items-center gap-1 pr-2 border-r border-zinc-800">
        <div className="flex items-center rounded-md border border-zinc-800 bg-zinc-950 p-0.5">
          {DURATIONS.map((dur) => {
            const isActive = activeDuration === dur;
            return (
              <button
                key={dur}
                type="button"
                onClick={withRefocus(() => setBeatDuration(dur))}
                title={`${DURATION_LABELS[dur].title} (+/- to change)`}
                className={`rounded px-1.5 py-1 font-mono text-xs font-semibold transition-colors ${
                  isActive
                    ? 'bg-amber-500 text-zinc-950 shadow-sm'
                    : 'text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100'
                }`}
              >
                {DURATION_LABELS[dur].short}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={withRefocus(toggleRest)}
          title="Toggle Rest on Current Beat (R)"
          className={`rounded-md px-2 py-1.5 font-mono text-xs font-bold transition-colors ${
            isCurrentRest
              ? 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-500/50'
              : 'bg-zinc-800/70 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100'
          }`}
        >
          R
        </button>
      </div>

      {/* Tuning Presets Dropdown */}
      <div className="flex items-center gap-1 pr-2 border-r border-zinc-800">
        <select
          aria-label="Guitar Tuning Preset"
          title="Guitar Tuning Preset"
          value={activePresetId}
          onChange={(e) => {
            const preset = TUNING_PRESETS.find((p) => p.id === e.target.value);
            if (preset) {
              setTuning(preset.tuning);
            }
            onRefocusCanvas();
          }}
          className="rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1.5 text-xs font-medium text-zinc-200 hover:border-zinc-700 focus:border-amber-500/60 focus:outline-none"
        >
          {TUNING_PRESETS.map((preset) => (
            <option key={preset.id} value={preset.id}>
              {preset.label}
            </option>
          ))}
          {activePresetId === 'custom' && (
            <option value="custom">Custom ({score.tuning.join(' ')})</option>
          )}
        </select>
      </div>

      {/* Measure Management */}
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={withRefocus(addMeasure)}
          title="Add New Measure"
          className="flex items-center gap-1 rounded-md bg-zinc-800/70 px-2 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-700 transition-colors"
        >
          <PlusSquare className="h-3.5 w-3.5 text-emerald-400" />
          <span className="hidden xl:inline">Add Bar</span>
        </button>
        <button
          type="button"
          onClick={withRefocus(() => deleteMeasure())}
          title="Delete Current Measure"
          className="flex items-center gap-1 rounded-md bg-zinc-800/70 px-2 py-1.5 text-xs font-medium text-zinc-300 hover:bg-rose-950/70 hover:text-rose-300 transition-colors"
        >
          <MinusSquare className="h-3.5 w-3.5 text-rose-400" />
          <span className="hidden xl:inline">Del Bar</span>
        </button>
      </div>
    </header>
  );
};
