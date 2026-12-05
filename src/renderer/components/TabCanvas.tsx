import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import * as alphaTab from '@coderline/alphatab';
import { AlertTriangle, RefreshCw, X } from 'lucide-react';
import {
  computeCursorOverlayGeometry,
  CursorOverlayGeometry,
  hitTestAlphaTabCanvas,
} from '../engine/canvasHitTest';
import { scoreToAlphaTex } from '../engine/scoreToAlphaTex';
import { useScoreStore } from '../store/scoreStore';
import { CursorOverlay } from './CursorOverlay';

export interface TabCanvasHandle {
  playPause: () => void;
  stop: () => void;
  focus: () => void;
}

interface TabCanvasProps {
  onFocusChange: (focused: boolean) => void;
}

const SOUNDFONT_URL = './soundfont/default.sf2';

export const TabCanvas = forwardRef<TabCanvasHandle, TabCanvasProps>(
  ({ onFocusChange }, ref) => {
    const score = useScoreStore((s) => s.score);
    const cursor = useScoreStore((s) => s.cursor);
    const pendingDigit = useScoreStore((s) => s.pendingDigit);
    const isMetronomeEnabled = useScoreStore((s) => s.isMetronomeEnabled);
    const isLooping = useScoreStore((s) => s.isLooping);
    const loopStartMeasure = useScoreStore((s) => s.loopStartMeasure);
    const loopEndMeasure = useScoreStore((s) => s.loopEndMeasure);
    const playbackSpeed = useScoreStore((s) => s.playbackSpeed);
    const soundFontMissing = useScoreStore((s) => s.soundFontMissing);
    const soundFontBannerDismissed = useScoreStore((s) => s.soundFontBannerDismissed);
    const soundFontPath = useScoreStore((s) => s.soundFontPath);

    const setCursor = useScoreStore((s) => s.setCursor);
    const setIsPlaying = useScoreStore((s) => s.setIsPlaying);
    const setPlaybackPosition = useScoreStore((s) => s.setPlaybackPosition);
    const setSoundFontStatus = useScoreStore((s) => s.setSoundFontStatus);
    const dismissSoundFontBanner = useScoreStore((s) => s.dismissSoundFontBanner);
    const setStatusMessage = useScoreStore((s) => s.setStatusMessage);

    const workspaceRef = useRef<HTMLDivElement | null>(null);
    const scrollViewportRef = useRef<HTMLDivElement | null>(null);
    const sheetCardRef = useRef<HTMLDivElement | null>(null);
    const alphaTabMountRef = useRef<HTMLDivElement | null>(null);
    const apiRef = useRef<alphaTab.AlphaTabApi | null>(null);
    const soundFontLoadedRef = useRef<boolean>(false);

    const [overlayGeometry, setOverlayGeometry] = useState<CursorOverlayGeometry | null>(null);
    const [surfaceOffset, setSurfaceOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
    const [isFocused, setIsFocused] = useState(true);
    const [renderError, setRenderError] = useState<string | null>(null);

    const alphaTex = useMemo(() => scoreToAlphaTex(score), [score]);

    const getSurfaceElement = useCallback((): HTMLElement | null => {
      const mountEl = alphaTabMountRef.current;
      if (!mountEl) return null;
      return (mountEl.querySelector('.at-surface') as HTMLElement | null) ?? mountEl;
    }, []);

    const updateCursorOverlay = useCallback(() => {
      const api = apiRef.current;
      const cardEl = sheetCardRef.current;
      const surfaceEl = getSurfaceElement();

      if (!api || !api.score || !api.boundsLookup || !cardEl || !surfaceEl) {
        setOverlayGeometry(null);
        return;
      }

      const cardRect = cardEl.getBoundingClientRect();
      const surfaceRect = surfaceEl.getBoundingClientRect();
      setSurfaceOffset({
        x: surfaceRect.left - cardRect.left,
        y: surfaceRect.top - cardRect.top,
      });

      const { cursor: currentCursor } = useScoreStore.getState();
      const geometry = computeCursorOverlayGeometry(
        api.boundsLookup,
        api.score,
        currentCursor,
      );
      setOverlayGeometry(geometry);
    }, [getSurfaceElement]);

    const syncPlaybackSettings = useCallback(() => {
      const api = apiRef.current;
      if (!api) return;

      const {
        isLooping: loopEnabled,
        loopStartMeasure: startMeasure,
        loopEndMeasure: endMeasure,
        playbackSpeed: speed,
      } = useScoreStore.getState();

      api.playbackSpeed = speed;
      api.isLooping = loopEnabled;

      if (loopEnabled && api.score && api.score.masterBars.length > 0) {
        const maxIdx = api.score.masterBars.length - 1;
        const startIdx = Math.max(0, Math.min(maxIdx, startMeasure - 1));
        const endIdx = Math.max(startIdx, Math.min(maxIdx, endMeasure - 1));
        const startBar = api.score.masterBars[startIdx];
        const endBar = api.score.masterBars[endIdx];
        const startTick = startBar.start;
        const endTick = endBar.start + endBar.calculateDuration();
        api.playbackRange = { startTick, endTick };
      } else {
        api.playbackRange = null;
      }
    }, []);

    const verifyAndLoadSoundFont = useCallback(async (api: alphaTab.AlphaTabApi) => {
      try {
        if (window.electronAPI) {
          const result = await window.electronAPI.readSoundFont();
          if (!result.exists || !result.data || result.data.byteLength < 64) {
            soundFontLoadedRef.current = false;
            setSoundFontStatus(true, result.path);
            return;
          }
          setSoundFontStatus(false, result.path);
          api.loadSoundFont(result.data, false);
          return;
        }

        const response = await fetch(SOUNDFONT_URL);
        if (!response.ok) {
          soundFontLoadedRef.current = false;
          setSoundFontStatus(true, 'public/soundfont/default.sf2');
          return;
        }
        const bytes = new Uint8Array(await response.arrayBuffer());
        const isRiff =
          bytes.byteLength >= 12 &&
          bytes[0] === 0x52 &&
          bytes[1] === 0x49 &&
          bytes[2] === 0x46 &&
          bytes[3] === 0x46;
        if (!isRiff) {
          soundFontLoadedRef.current = false;
          setSoundFontStatus(true, 'public/soundfont/default.sf2');
          return;
        }
        setSoundFontStatus(false, 'public/soundfont/default.sf2');
        api.loadSoundFont(bytes, false);
      } catch {
        soundFontLoadedRef.current = false;
        setSoundFontStatus(true, 'public/soundfont/default.sf2');
      }
    }, [setSoundFontStatus]);

    // Initialize alphaTab once on mount
    useEffect(() => {
      const mountEl = alphaTabMountRef.current;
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
          scale: 1.05,
          padding: [28, 28, 36, 28],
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
          enablePlayer: true,
          enableCursor: true,
          enableUserInteraction: false,
          scrollElement: scrollViewportRef.current ?? undefined,
          scrollMode: alphaTab.ScrollMode.Continuous,
        },
      };

      const api = new alphaTab.AlphaTabApi(mountEl, settings);
      apiRef.current = api;

      api.metronomeVolume = useScoreStore.getState().isMetronomeEnabled ? 1 : 0;
      api.playbackSpeed = useScoreStore.getState().playbackSpeed;

      const offRenderFinished = api.renderFinished.on(() => {
        updateCursorOverlay();
      });

      const offPostRender = api.postRenderFinished.on(() => {
        setRenderError(null);
        updateCursorOverlay();
        syncPlaybackSettings();
      });

      const offPlayerState = api.playerStateChanged.on((args) => {
        setIsPlaying(args.state === alphaTab.synth.PlayerState.Playing);
      });

      const offPosition = api.playerPositionChanged.on((args) => {
        if (!api.tickCache) return;
        const lookup = api.tickCache.findBeat(new Set([0]), args.currentTick);
        if (lookup?.beat) {
          setPlaybackPosition({
            measureIndex: lookup.beat.voice.bar.index,
            beatIndex: lookup.beat.index,
          });
        }
      });

      const offSoundFontLoaded = api.soundFontLoaded.on(() => {
        soundFontLoadedRef.current = true;
        setSoundFontStatus(false, 'public/soundfont/default.sf2');
      });

      const offError = api.error.on((err) => {
        const msg = err?.message ?? String(err);
        if (msg.toLowerCase().includes('soundfont') || msg.toLowerCase().includes('.sf2')) {
          soundFontLoadedRef.current = false;
          setSoundFontStatus(true, 'public/soundfont/default.sf2');
        } else {
          setRenderError(msg);
        }
      });

      api.tex(scoreToAlphaTex(useScoreStore.getState().score));
      void verifyAndLoadSoundFont(api);
      workspaceRef.current?.focus();

      return () => {
        offRenderFinished();
        offPostRender();
        offPlayerState();
        offPosition();
        offSoundFontLoaded();
        offError();
        api.destroy();
        apiRef.current = null;
      };
    }, [
      setIsPlaying,
      setPlaybackPosition,
      setSoundFontStatus,
      syncPlaybackSettings,
      updateCursorOverlay,
      verifyAndLoadSoundFont,
    ]);

    // Re-compute overlay cleanly on window resize or container resize
    useEffect(() => {
      const handleResize = () => {
        requestAnimationFrame(() => updateCursorOverlay());
      };
      window.addEventListener('resize', handleResize);

      let observer: ResizeObserver | null = null;
      if (typeof ResizeObserver !== 'undefined' && sheetCardRef.current) {
        observer = new ResizeObserver(handleResize);
        observer.observe(sheetCardRef.current);
      }

      return () => {
        window.removeEventListener('resize', handleResize);
        observer?.disconnect();
      };
    }, [updateCursorOverlay]);

    // Push regenerated alphaTex to alphaTab whenever the Score state changes
    useEffect(() => {
      const api = apiRef.current;
      if (!api) return;
      try {
        api.tex(alphaTex);
      } catch (err) {
        setRenderError(err instanceof Error ? err.message : 'Failed to render alphaTex');
      }
    }, [alphaTex]);

    // Sync visual selection overlay whenever cursor moves
    useEffect(() => {
      updateCursorOverlay();
    }, [cursor, updateCursorOverlay]);

    // Sync metronome volume with store toggle
    useEffect(() => {
      const api = apiRef.current;
      if (!api) return;
      api.metronomeVolume = isMetronomeEnabled ? 1 : 0;
    }, [isMetronomeEnabled]);

    // Sync loop range & playback speed with alphaTab
    useEffect(() => {
      syncPlaybackSettings();
    }, [isLooping, loopStartMeasure, loopEndMeasure, playbackSpeed, syncPlaybackSettings]);

    useImperativeHandle(
      ref,
      () => ({
        playPause: () => {
          const api = apiRef.current;
          if (!api) return;
          if (useScoreStore.getState().soundFontMissing && !soundFontLoadedRef.current) {
            setStatusMessage('Audio unavailable: add public/soundfont/default.sf2');
            return;
          }
          api.playPause();
        },
        stop: () => {
          const api = apiRef.current;
          if (!api) return;
          api.stop();
          setIsPlaying(false);
          setPlaybackPosition(null);
        },
        focus: () => {
          workspaceRef.current?.focus();
        },
      }),
      [setIsPlaying, setPlaybackPosition, setStatusMessage],
    );

    // Direct Guitar Pro-style click-to-select on both Tablature strings and Standard Notation lines/spaces
    const handleSheetMouseDown = useCallback(
      (event: React.MouseEvent<HTMLDivElement>) => {
        if (event.button !== 0) return;
        workspaceRef.current?.focus();

        const api = apiRef.current;
        const surfaceEl = getSurfaceElement();
        if (!api?.boundsLookup || !surfaceEl) return;

        const rect = surfaceEl.getBoundingClientRect();
        const x = event.clientX - rect.left;
        const y = event.clientY - rect.top;

        const hit = hitTestAlphaTabCanvas(api.boundsLookup, x, y);
        if (!hit) return;

        if (hit.editMode === 'tab') {
          setCursor({
            editMode: 'tab',
            measureIndex: hit.measureIndex,
            beatIndex: hit.beatIndex,
            stringIndex: hit.stringIndex,
            accidental: 0,
          });
        } else {
          setCursor({
            editMode: 'notation',
            measureIndex: hit.measureIndex,
            beatIndex: hit.beatIndex,
            staffStep: hit.staffStep,
            accidental: 0,
          });
        }
      },
      [getSurfaceElement, setCursor],
    );

    const activePendingDigit =
      pendingDigit &&
      cursor.editMode === 'tab' &&
      pendingDigit.measureIndex === cursor.measureIndex &&
      pendingDigit.beatIndex === cursor.beatIndex &&
      pendingDigit.stringIndex === cursor.stringIndex
        ? pendingDigit.digit
        : null;

    return (
      <div
        ref={workspaceRef}
        tabIndex={0}
        onFocus={() => {
          setIsFocused(true);
          onFocusChange(true);
        }}
        onBlur={(e) => {
          if (!workspaceRef.current?.contains(e.relatedTarget as Node | null)) {
            setIsFocused(false);
            onFocusChange(false);
          }
        }}
        onMouseDown={() => {
          workspaceRef.current?.focus();
        }}
        className="relative flex flex-1 flex-col overflow-hidden bg-zinc-950 focus:outline-none"
      >
        {/* Non-blocking SoundFont Missing Banner */}
        {soundFontMissing && !soundFontBannerDismissed && (
          <div className="flex items-center justify-between gap-3 border-b border-amber-500/30 bg-amber-500/10 px-4 py-2 text-xs text-amber-200">
            <div className="flex items-center gap-2.5">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
              <span>
                <strong>SoundFont missing:</strong> Place any General MIDI{' '}
                <code className="rounded bg-zinc-900/80 px-1.5 py-0.5 font-mono text-[11px] text-amber-300">
                  .sf2
                </code>{' '}
                file at{' '}
                <code className="rounded bg-zinc-900/80 px-1.5 py-0.5 font-mono text-[11px] text-amber-300">
                  {soundFontPath}
                </code>{' '}
                to enable audio playback. Composition and notation editing remain fully active.
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (apiRef.current) {
                    void verifyAndLoadSoundFont(apiRef.current);
                  }
                }}
                className="flex items-center gap-1 rounded bg-amber-500/20 px-2 py-1 text-[11px] font-medium text-amber-200 hover:bg-amber-500/30 transition-colors"
              >
                <RefreshCw className="h-3 w-3" />
                Retry
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  dismissSoundFontBanner();
                }}
                aria-label="Dismiss banner"
                className="rounded p-1 text-amber-300/70 hover:bg-amber-500/20 hover:text-amber-100 transition-colors"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Non-blocking alphaTex Render Error Banner */}
        {renderError && (
          <div className="border-b border-rose-500/30 bg-rose-950/60 px-4 py-1.5 text-xs text-rose-200">
            Notation engine warning: {renderError}
          </div>
        )}

        {/* Scrollable Sheet Music & Tablature Viewport */}
        <div
          ref={scrollViewportRef}
          className="relative flex-1 overflow-auto bg-[radial-gradient(circle_at_top,_rgba(39,39,42,0.28),_rgba(9,9,11,1)_65%)] p-5"
        >
          <div
            ref={sheetCardRef}
            onMouseDown={handleSheetMouseDown}
            className="relative mx-auto min-h-[420px] max-w-6xl cursor-pointer rounded-xl border border-zinc-800/90 bg-zinc-900/70 shadow-2xl shadow-black/60 backdrop-blur-sm select-none"
          >
            {/* alphaTab renders Standard Notation + 6-String Tablature here */}
            <div ref={alphaTabMountRef} className="relative w-full" />

            {/* Synchronized Guitar Pro-Style Visual Selection Overlay */}
            <CursorOverlay
              geometry={overlayGeometry}
              focused={isFocused}
              pendingDigit={activePendingDigit}
              staffStep={cursor.staffStep}
              accidental={cursor.accidental}
              offsetX={surfaceOffset.x}
              offsetY={surfaceOffset.y}
            />
          </div>
        </div>
      </div>
    );
  },
);

TabCanvas.displayName = 'TabCanvas';
