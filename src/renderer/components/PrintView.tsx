import { useEffect, useRef } from 'react';
import * as alphaTab from '@coderline/alphatab';

/**
 * Dedicated white-background, black-ink A4 print view rendered inside a hidden
 * offscreen Electron BrowserWindow for clean vector PDF generation via printToPDF.
 */
export const PrintView = () => {
  const mountRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    document.documentElement.classList.remove('dark');
    document.documentElement.style.backgroundColor = '#ffffff';
    document.body.style.backgroundColor = '#ffffff';
    document.body.style.color = '#000000';
    document.body.style.overflow = 'visible';

    const mountEl = mountRef.current;
    if (!mountEl) return;

    const settings: alphaTab.json.SettingsJson = {
      core: {
        tex: false,
        engine: 'svg',
        fontDirectory: '/font/',
        logLevel: alphaTab.LogLevel.Error,
        useWorkers: true,
      },
      display: {
        layoutMode: alphaTab.LayoutMode.Page,
        staveProfile: alphaTab.StaveProfile.ScoreTab,
        scale: 0.92,
        padding: [8, 8, 8, 8],
        resources: {
          staffLineColor: '#999999',
          barSeparatorColor: '#222222',
          barNumberColor: '#444444',
          mainGlyphColor: '#000000',
          secondaryGlyphColor: '#333333',
          scoreInfoColor: '#000000',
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
    let hasReceivedTex = false;

    const offPostRender = api.postRenderFinished.on(() => {
      if (!hasReceivedTex) return;
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          window.electronAPI?.notifyPrintRendered();
        });
      });
    });

    const offError = api.error.on((err) => {
      window.electronAPI?.notifyPrintError(err?.message ?? 'alphaTab print render error');
    });

    const unsubscribe = window.electronAPI?.onPrintRender((tex) => {
      hasReceivedTex = true;
      try {
        api.tex(tex);
      } catch (err) {
        window.electronAPI?.notifyPrintError(
          err instanceof Error ? err.message : 'Failed to parse alphaTex for PDF',
        );
      }
    });

    window.electronAPI?.notifyPrintReady();

    return () => {
      unsubscribe?.();
      offPostRender();
      offError();
      api.destroy();
    };
  }, []);

  return (
    <div className="min-h-screen w-full bg-white text-black p-2">
      <div ref={mountRef} className="w-full bg-white" />
    </div>
  );
};

export default PrintView;
