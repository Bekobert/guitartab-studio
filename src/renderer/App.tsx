import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Music2 } from 'lucide-react';
import { Toolbar } from './components/Toolbar';
import { TechniquesBar } from './components/TechniquesBar';
import { RecordPanel, RecordingPhase } from './components/RecordPanel';
import { TranscribeReviewModal } from './components/TranscribeReviewModal';
import { TabCanvas, TabCanvasHandle } from './components/TabCanvas';
import { FretboardBar } from './components/FretboardBar';
import { useKeyboardNavigation } from './hooks/useKeyboardNavigation';
import { GuitarAudioRecorder } from './engine/audioRecorder';
import { scoreToAlphaTex } from './engine/scoreToAlphaTex';
import { scoreToMusicXml } from './engine/scoreToMusicXml';
import { checkBackendHealth, transcribeAudio } from './engine/transcriptionApi';
import { useScoreStore, validateAndNormalizeScore } from './store/scoreStore';
import { Measure } from './types/score';

const TIME_SIGNATURES: readonly [number, number][] = [
  [4, 4],
  [3, 4],
  [2, 4],
  [6, 8],
];

function slugifyTitle(title: string): string {
  return (
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'guitartab-composition'
  );
}

export const App: React.FC = () => {
  const tabCanvasRef = useRef<TabCanvasHandle | null>(null);
  const recorderRef = useRef<GuitarAudioRecorder | null>(null);

  const [canvasFocused, setCanvasFocused] = useState(true);
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  // Phase 3: Recording & AI Transcription state
  const [backendOnline, setBackendOnline] = useState(false);
  const [isRecordPanelOpen, setIsRecordPanelOpen] = useState(false);
  const [recordingPhase, setRecordingPhase] = useState<RecordingPhase>('idle');
  const [selectedDeviceId, setSelectedDeviceId] = useState('');
  const [countInBeat, setCountInBeat] = useState(1);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [inputLevel, setInputLevel] = useState(0);
  const [recordError, setRecordError] = useState<string | null>(null);
  const [capturedWav, setCapturedWav] = useState<Blob | null>(null);

  // Draft Review Modal state
  const [reviewOpen, setReviewOpen] = useState(false);
  const [draftMeasures, setDraftMeasures] = useState<Measure[]>([]);
  const [detectedNotesCount, setDetectedNotesCount] = useState(0);
  const [transcribeGrid, setTranscribeGrid] = useState<8 | 16>(16);
  const [onsetThreshold, setOnsetThreshold] = useState(0.5);
  const [isRetranscribing, setIsRetranscribing] = useState(false);
  const [retranscribeError, setRetranscribeError] = useState<string | null>(null);

  const score = useScoreStore((s) => s.score);
  const currentFilePath = useScoreStore((s) => s.currentFilePath);
  const newProject = useScoreStore((s) => s.newProject);
  const loadScore = useScoreStore((s) => s.loadScore);
  const markSaved = useScoreStore((s) => s.markSaved);
  const setTitle = useScoreStore((s) => s.setTitle);
  const setArtist = useScoreStore((s) => s.setArtist);
  const setTimeSignature = useScoreStore((s) => s.setTimeSignature);
  const appendMeasures = useScoreStore((s) => s.appendMeasures);
  const replaceMeasures = useScoreStore((s) => s.replaceMeasures);
  const setStatusMessage = useScoreStore((s) => s.setStatusMessage);

  const refreshBackendStatus = useCallback(async () => {
    const health = await checkBackendHealth();
    setBackendOnline(health.online);
    return health.online;
  }, []);

  // Poll local FastAPI /health status cleanly
  useEffect(() => {
    void refreshBackendStatus();
    const timer = window.setInterval(() => {
      void refreshBackendStatus();
    }, 8000);
    return () => {
      window.clearInterval(timer);
      recorderRef.current?.cancel();
    };
  }, [refreshBackendStatus]);

  const refocusCanvas = useCallback(() => {
    tabCanvasRef.current?.focus();
  }, []);

  const handleTogglePlay = useCallback(() => {
    tabCanvasRef.current?.playPause();
  }, []);

  const handleStop = useCallback(() => {
    tabCanvasRef.current?.stop();
  }, []);

  const handleNewProject = useCallback(() => {
    tabCanvasRef.current?.stop();
    newProject();
  }, [newProject]);

  const handleSaveProject = useCallback(async () => {
    const currentScore = useScoreStore.getState().score;
    const jsonString = JSON.stringify(currentScore, null, 2);
    const defaultName = slugifyTitle(currentScore.title);

    if (window.electronAPI) {
      const result = await window.electronAPI.saveScore(jsonString, `${defaultName}.json`);
      if (result.error) {
        setStatusMessage(`Save failed: ${result.error}`);
      } else if (!result.canceled && result.filePath) {
        markSaved(result.filePath);
      }
      return;
    }

    const blob = new Blob([jsonString], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${defaultName}.json`;
    a.click();
    URL.revokeObjectURL(url);
    markSaved(`${defaultName}.json`);
  }, [markSaved, setStatusMessage]);

  const handleOpenProject = useCallback(async () => {
    tabCanvasRef.current?.stop();

    if (window.electronAPI) {
      const result = await window.electronAPI.openScore();
      if (result.error) {
        setStatusMessage(`Open failed: ${result.error}`);
        return;
      }
      if (result.canceled || !result.content) return;

      try {
        const parsed = JSON.parse(result.content);
        const normalized = validateAndNormalizeScore(parsed);
        loadScore(normalized, result.filePath ?? null);
        setStatusMessage(`Opened ${result.filePath ?? 'project'}`);
      } catch (err) {
        setStatusMessage(
          `Invalid project file: ${err instanceof Error ? err.message : 'Parse error'}`,
        );
      }
      return;
    }

    setStatusMessage('Native Open dialog requires Electron runtime');
  }, [loadScore, setStatusMessage]);

  const handleExportPdf = useCallback(async () => {
    if (isExportingPdf) return;
    const currentScore = useScoreStore.getState().score;
    const alphaTex = scoreToAlphaTex(currentScore);
    const defaultName = `${slugifyTitle(currentScore.title)}.pdf`;

    if (!window.electronAPI) {
      setStatusMessage('PDF export requires Electron runtime');
      return;
    }

    setIsExportingPdf(true);
    setStatusMessage('Rendering A4 vector PDF...');
    try {
      const result = await window.electronAPI.exportPdf(alphaTex, defaultName);
      if (result.error) {
        setStatusMessage(`PDF export failed: ${result.error}`);
      } else if (result.canceled) {
        setStatusMessage('PDF export canceled');
      } else if (result.filePath) {
        setStatusMessage(`Exported PDF to ${result.filePath}`);
      }
    } finally {
      setIsExportingPdf(false);
    }
  }, [isExportingPdf, setStatusMessage]);

  const handleExportMusicXml = useCallback(async () => {
    const currentScore = useScoreStore.getState().score;
    const xmlString = scoreToMusicXml(currentScore);
    const defaultName = `${slugifyTitle(currentScore.title)}.musicxml`;

    if (window.electronAPI) {
      const result = await window.electronAPI.exportMusicXml(xmlString, defaultName);
      if (result.error) {
        setStatusMessage(`MusicXML export failed: ${result.error}`);
      } else if (!result.canceled && result.filePath) {
        setStatusMessage(`Exported MusicXML to ${result.filePath}`);
      }
      return;
    }

    const blob = new Blob([xmlString], { type: 'application/vnd.recordare.musicxml+xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = defaultName;
    a.click();
    URL.revokeObjectURL(url);
    setStatusMessage(`Downloaded ${defaultName}`);
  }, [setStatusMessage]);

  // Phase 3: Recording & Transcription workflows
  const submitWavForTranscription = useCallback(
    async (
      wavBlob: Blob,
      grid: 8 | 16,
      threshold: number,
      fromModal = false,
    ) => {
      const currentScore = useScoreStore.getState().score;
      if (fromModal) {
        setIsRetranscribing(true);
        setRetranscribeError(null);
      } else {
        setRecordingPhase('transcribing');
        setRecordError(null);
      }

      try {
        const response = await transcribeAudio({
          wavBlob,
          tempo: currentScore.tempo,
          timeSignature: currentScore.timeSignature,
          tuning: currentScore.tuning,
          grid,
          onsetThreshold: threshold,
          minNoteMs: 50,
        });

        setBackendOnline(true);
        setTranscribeGrid(grid);
        setOnsetThreshold(threshold);
        setDraftMeasures(response.measures);
        setDetectedNotesCount(response.detected_notes_count);
        setReviewOpen(true);
        setStatusMessage(
          `Transcribed ${response.detected_notes_count} notes into ${response.measures.length} measure(s)`,
        );
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Could not reach local FastAPI backend at http://127.0.0.1:8765.';
        const friendly = msg.includes('Failed to fetch')
          ? 'Local AI backend is offline. Start it with `uvicorn app.main:app --port 8765` in backend/.'
          : msg;
        if (fromModal) {
          setRetranscribeError(friendly);
        } else {
          setRecordError(friendly);
        }
        void refreshBackendStatus();
      } finally {
        if (fromModal) {
          setIsRetranscribing(false);
        } else {
          setRecordingPhase('idle');
          setInputLevel(0);
          setElapsedSeconds(0);
        }
      }
    },
    [refreshBackendStatus, setStatusMessage],
  );

  const handleStartRecording = useCallback(async () => {
    tabCanvasRef.current?.stop();
    setRecordError(null);
    setCountInBeat(1);
    setElapsedSeconds(0);
    setInputLevel(0);

    const recorder = new GuitarAudioRecorder();
    recorderRef.current = recorder;
    setRecordingPhase('count-in');

    try {
      await recorder.start({
        deviceId: selectedDeviceId || undefined,
        bpm: useScoreStore.getState().score.tempo,
        onCountInBeat: (beat) => setCountInBeat(beat),
        onRecordingStarted: () => setRecordingPhase('recording'),
        onLevel: (level) => setInputLevel(level),
        onElapsed: (secs) => setElapsedSeconds(secs),
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setRecordingPhase('idle');
        setInputLevel(0);
        return;
      }
      setRecordingPhase('idle');
      setInputLevel(0);
      setRecordError(
        err instanceof Error
          ? err.message
          : 'Microphone access failed. Check Windows audio permissions.',
      );
    }
  }, [selectedDeviceId]);

  const handleStopAndTranscribe = useCallback(async () => {
    const recorder = recorderRef.current;
    if (!recorder) return;

    const result = recorder.stop();
    recorderRef.current = null;
    setCapturedWav(result.wavBlob);

    if (result.durationSeconds < 0.15) {
      setRecordingPhase('idle');
      setRecordError('Recording was too short. Play at least a note before stopping.');
      return;
    }

    await submitWavForTranscription(result.wavBlob, transcribeGrid, onsetThreshold, false);
  }, [onsetThreshold, submitWavForTranscription, transcribeGrid]);

  const handleCancelRecording = useCallback(() => {
    recorderRef.current?.cancel();
    recorderRef.current = null;
    setRecordingPhase('idle');
    setInputLevel(0);
    setElapsedSeconds(0);
  }, []);

  const handleToggleRecordPanel = useCallback(() => {
    setIsRecordPanelOpen((open) => {
      const next = !open;
      if (next) {
        void refreshBackendStatus();
      } else if (recordingPhase !== 'idle') {
        handleCancelRecording();
      }
      return next;
    });
  }, [handleCancelRecording, recordingPhase, refreshBackendStatus]);

  useKeyboardNavigation({
    enabled: canvasFocused && !reviewOpen,
    onTogglePlay: handleTogglePlay,
    onSaveProject: () => void handleSaveProject(),
    onOpenProject: () => void handleOpenProject(),
    onNewProject: handleNewProject,
  });

  const tsValue = `${score.timeSignature[0]}/${score.timeSignature[1]}`;

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-zinc-950 text-zinc-100">
      {/* Top Studio Transport, Record, Loop, Speed, Tuning & File Toolbar */}
      <Toolbar
        onNewProject={handleNewProject}
        onOpenProject={() => void handleOpenProject()}
        onSaveProject={() => void handleSaveProject()}
        onExportPdf={() => void handleExportPdf()}
        onExportMusicXml={() => void handleExportMusicXml()}
        isExportingPdf={isExportingPdf}
        onTogglePlay={handleTogglePlay}
        onStop={handleStop}
        isRecordPanelOpen={isRecordPanelOpen}
        isRecordingActive={recordingPhase === 'count-in' || recordingPhase === 'recording'}
        backendOnline={backendOnline}
        onToggleRecordPanel={handleToggleRecordPanel}
        onRefocusCanvas={refocusCanvas}
      />

      {/* Phase 3 Audio Recording & Live Meter Strip */}
      {isRecordPanelOpen && (
        <RecordPanel
          phase={recordingPhase}
          backendOnline={backendOnline}
          onRefreshBackend={() => void refreshBackendStatus()}
          selectedDeviceId={selectedDeviceId}
          onSelectDeviceId={setSelectedDeviceId}
          countInBeat={countInBeat}
          elapsedSeconds={elapsedSeconds}
          inputLevel={inputLevel}
          bpm={score.tempo}
          errorMessage={recordError}
          hasCapturedWav={capturedWav !== null}
          onStartRecording={() => void handleStartRecording()}
          onStopAndTranscribe={() => void handleStopAndTranscribe()}
          onRetryTranscribe={() => {
            if (capturedWav) {
              void submitWavForTranscription(capturedWav, transcribeGrid, onsetThreshold, false);
            }
          }}
          onCancel={handleCancelRecording}
          onClose={() => {
            handleCancelRecording();
            setIsRecordPanelOpen(false);
            refocusCanvas();
          }}
        />
      )}

      {/* Phase 2 Expressive Guitar Techniques Bar */}
      <TechniquesBar onRefocusCanvas={refocusCanvas} />

      {/* Compact Song Metadata Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800/80 bg-zinc-900/50 px-4 py-1.5 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5">
            <Music2 className="h-3.5 w-3.5 text-amber-400" />
            <input
              type="text"
              value={score.title}
              onChange={(e) => setTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') refocusCanvas();
              }}
              aria-label="Song Title"
              placeholder="Song Title"
              className="w-48 rounded border border-transparent bg-transparent px-1.5 py-0.5 font-semibold text-zinc-100 hover:border-zinc-800 focus:border-amber-500/60 focus:bg-zinc-950 focus:outline-none"
            />
          </div>

          <span className="text-zinc-700">/</span>

          <input
            type="text"
            value={score.artist}
            onChange={(e) => setArtist(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') refocusCanvas();
            }}
            aria-label="Artist Name"
            placeholder="Artist"
            className="w-40 rounded border border-transparent bg-transparent px-1.5 py-0.5 text-zinc-400 hover:border-zinc-800 focus:border-amber-500/60 focus:bg-zinc-950 focus:text-zinc-200 focus:outline-none"
          />

          <span className="text-zinc-700">|</span>

          <label className="flex items-center gap-1.5 text-zinc-500">
            <span>Time</span>
            <select
              value={tsValue}
              onChange={(e) => {
                const [n, d] = e.target.value.split('/').map(Number);
                setTimeSignature(n, d);
                refocusCanvas();
              }}
              className="rounded border border-zinc-800 bg-zinc-950 px-1.5 py-0.5 font-mono text-xs text-zinc-200 focus:border-amber-500/60 focus:outline-none"
            >
              {TIME_SIGNATURES.map(([n, d]) => (
                <option key={`${n}/${d}`} value={`${n}/${d}`}>
                  {n}/{d}
                </option>
              ))}
            </select>
          </label>

          <span className="hidden sm:inline font-mono text-[11px] text-zinc-500">
            Tuning: {score.tuning.join(' ')}
          </span>
        </div>

        <div className="truncate max-w-xs font-mono text-[11px] text-zinc-500">
          {currentFilePath ?? 'Unsaved Session'}
        </div>
      </div>

      {/* Main AlphaTab Workspace */}
      <TabCanvas ref={tabCanvasRef} onFocusChange={setCanvasFocused} />

      {/* Bottom 6-String Fretboard Reference & Cursor Status Bar */}
      <FretboardBar canvasFocused={canvasFocused} onRefocusCanvas={refocusCanvas} />

      {/* Phase 3 Draft Review Modal */}
      <TranscribeReviewModal
        isOpen={reviewOpen}
        initialMeasures={draftMeasures}
        detectedNotesCount={detectedNotesCount}
        tempo={score.tempo}
        timeSignature={score.timeSignature}
        tuning={score.tuning}
        grid={transcribeGrid}
        onsetThreshold={onsetThreshold}
        isRetranscribing={isRetranscribing}
        retranscribeError={retranscribeError}
        onRetranscribe={(nextGrid, nextThreshold) => {
          if (capturedWav) {
            void submitWavForTranscription(capturedWav, nextGrid, nextThreshold, true);
          }
        }}
        onAppendToScore={(measures) => {
          appendMeasures(measures);
          setReviewOpen(false);
          refocusCanvas();
        }}
        onReplaceScore={(measures) => {
          replaceMeasures(measures);
          setReviewOpen(false);
          refocusCanvas();
        }}
        onClose={() => {
          setReviewOpen(false);
          refocusCanvas();
        }}
      />
    </div>
  );
};

export default App;
