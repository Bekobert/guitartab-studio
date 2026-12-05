import React, { useEffect, useState } from 'react';
import {
  Loader2,
  Mic,
  RefreshCw,
  Square,
  X,
} from 'lucide-react';
import { AudioInputDevice, listAudioInputDevices } from '../engine/audioRecorder';

export type RecordingPhase =
  | 'idle'
  | 'count-in'
  | 'recording'
  | 'transcribing';

interface RecordPanelProps {
  phase: RecordingPhase;
  backendOnline: boolean;
  onRefreshBackend: () => void;
  selectedDeviceId: string;
  onSelectDeviceId: (deviceId: string) => void;
  countInBeat: number;
  elapsedSeconds: number;
  inputLevel: number;
  bpm: number;
  errorMessage: string | null;
  hasCapturedWav: boolean;
  onStartRecording: () => void;
  onStopAndTranscribe: () => void;
  onRetryTranscribe: () => void;
  onCancel: () => void;
  onClose: () => void;
}

function formatElapsed(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const tenths = Math.floor((seconds % 1) * 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export const RecordPanel: React.FC<RecordPanelProps> = ({
  phase,
  backendOnline,
  onRefreshBackend,
  selectedDeviceId,
  onSelectDeviceId,
  countInBeat,
  elapsedSeconds,
  inputLevel,
  bpm,
  errorMessage,
  hasCapturedWav,
  onStartRecording,
  onStopAndTranscribe,
  onRetryTranscribe,
  onCancel,
  onClose,
}) => {
  const [devices, setDevices] = useState<AudioInputDevice[]>([]);

  const refreshDevices = async () => {
    try {
      const list = await listAudioInputDevices();
      setDevices(list);
    } catch {
      setDevices([]);
    }
  };

  useEffect(() => {
    void refreshDevices();
  }, [phase]);

  const meterPercent = Math.max(2, Math.min(100, Math.round(inputLevel * 100)));

  return (
    <div className="border-b border-rose-500/25 bg-zinc-900/95 px-4 py-2.5 text-xs shadow-inner">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* Left: Input device & Backend status */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5 font-semibold text-zinc-100">
            <Mic className="h-4 w-4 text-rose-400" />
            <span>Audio-to-Tab Recorder</span>
          </div>

          <label className="flex items-center gap-1.5 text-zinc-400">
            <span>Input</span>
            <select
              aria-label="Audio Input Device"
              disabled={phase !== 'idle'}
              value={selectedDeviceId}
              onChange={(e) => onSelectDeviceId(e.target.value)}
              className="max-w-[220px] rounded border border-zinc-800 bg-zinc-950 px-2 py-1 text-xs text-zinc-200 focus:border-rose-500/60 focus:outline-none disabled:opacity-50"
            >
              <option value="">Default Microphone / Interface</option>
              {devices.map((dev) => (
                <option key={dev.deviceId} value={dev.deviceId}>
                  {dev.label}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            disabled={phase !== 'idle'}
            onClick={() => void refreshDevices()}
            title="Refresh audio devices"
            className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 disabled:opacity-40"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>

          <div className="flex items-center gap-1.5 rounded-full border border-zinc-800 bg-zinc-950 px-2.5 py-0.5 text-[11px]">
            <span
              className={`h-2 w-2 rounded-full ${
                backendOnline
                  ? 'bg-emerald-400 shadow-[0_0_6px_#34d399]'
                  : 'bg-rose-500'
              }`}
            />
            <span className={backendOnline ? 'text-emerald-300' : 'text-rose-300'}>
              {backendOnline ? 'AI Backend Online (127.0.0.1:8765)' : 'AI Backend Offline'}
            </span>
            {!backendOnline && (
              <button
                type="button"
                onClick={onRefreshBackend}
                className="ml-1 text-[10px] underline text-zinc-400 hover:text-zinc-200"
              >
                Retry
              </button>
            )}
          </div>
        </div>

        {/* Center/Right: Recording Controls & Live Telemetry */}
        <div className="flex flex-wrap items-center gap-3">
          {/* Live Input Level Meter */}
          {(phase === 'count-in' || phase === 'recording') && (
            <div className="flex items-center gap-2">
              <span className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                Level
              </span>
              <div className="h-2.5 w-28 overflow-hidden rounded-full border border-zinc-800 bg-zinc-950">
                <div
                  className={`h-full transition-all duration-75 ${
                    meterPercent > 82
                      ? 'bg-rose-500'
                      : meterPercent > 50
                        ? 'bg-amber-400'
                        : 'bg-emerald-400'
                  }`}
                  style={{ width: `${meterPercent}%` }}
                />
              </div>
            </div>
          )}

          {phase === 'idle' && (
            <>
              <span className="font-mono text-[11px] text-zinc-400">
                4-beat count-in @ {bpm} BPM
              </span>
              <button
                type="button"
                onClick={onStartRecording}
                className="flex items-center gap-1.5 rounded-md bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-500 transition-colors shadow-sm shadow-rose-600/30"
              >
                <span className="h-2 w-2 rounded-full bg-white" />
                Start Recording
              </button>
              {hasCapturedWav && (
                <button
                  type="button"
                  onClick={onRetryTranscribe}
                  className="rounded-md bg-zinc-800 px-2.5 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-700 transition-colors"
                >
                  Re-Send Last Take
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label="Close recorder panel"
                className="rounded p-1 text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200"
              >
                <X className="h-4 w-4" />
              </button>
            </>
          )}

          {phase === 'count-in' && (
            <>
              <div className="flex items-center gap-2 rounded-md border border-amber-500/40 bg-amber-500/15 px-3 py-1 font-mono text-xs font-bold text-amber-300">
                <span>COUNT-IN</span>
                <span className="text-sm text-amber-200">{countInBeat} / 4</span>
              </div>
              <button
                type="button"
                onClick={onCancel}
                className="rounded-md bg-zinc-800 px-2.5 py-1.5 text-xs font-medium text-zinc-300 hover:bg-zinc-700"
              >
                Cancel
              </button>
            </>
          )}

          {phase === 'recording' && (
            <>
              <div className="flex items-center gap-2 rounded-md border border-rose-500/40 bg-rose-500/15 px-2.5 py-1 font-mono text-xs font-semibold text-rose-200">
                <span className="h-2 w-2 animate-pulse rounded-full bg-rose-500" />
                <span>REC</span>
                <span>{formatElapsed(elapsedSeconds)}</span>
              </div>
              <button
                type="button"
                onClick={onStopAndTranscribe}
                className="flex items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-emerald-500 transition-colors"
              >
                <Square className="h-3 w-3 fill-current" />
                Stop &amp; Transcribe
              </button>
              <button
                type="button"
                onClick={onCancel}
                className="rounded-md bg-zinc-800 px-2.5 py-1.5 text-xs font-medium text-zinc-300 hover:bg-zinc-700"
              >
                Cancel
              </button>
            </>
          )}

          {phase === 'transcribing' && (
            <div className="flex items-center gap-2 rounded-md border border-sky-500/35 bg-sky-500/10 px-3 py-1.5 text-xs font-medium text-sky-200">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-400" />
              <span>Transcribing audio with Basic Pitch &amp; optimizing fingerings…</span>
            </div>
          )}
        </div>
      </div>

      {errorMessage && (
        <div className="mt-2 rounded-md border border-rose-500/30 bg-rose-950/60 px-3 py-1.5 text-xs text-rose-200">
          {errorMessage}
        </div>
      )}
    </div>
  );
};
