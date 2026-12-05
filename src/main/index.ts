import { app, BrowserWindow, dialog, ipcMain, net, protocol, shell } from 'electron';
import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { BackendManager } from './backendManager';

const backendManager = new BackendManager({ host: '127.0.0.1', port: 8765 });

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'app',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
]);

function getRendererEntryUrl(query = ''): string {
  const rendererUrl = process.env['ELECTRON_RENDERER_URL'];
  if (rendererUrl) {
    return `${rendererUrl}${query}`;
  }
  return `app://renderer/index.html${query}`;
}

function createMainWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1080,
    minHeight: 700,
    title: 'GuitarTab Studio',
    backgroundColor: '#09090b',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  win.on('ready-to-show', () => {
    win.show();
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url);
    return { action: 'deny' };
  });

  void win.loadURL(getRendererEntryUrl());

  return win;
}

/**
 * Renders alphaTex inside a hidden white-background BrowserWindow and exports
 * a print-ready A4 vector PDF buffer, then destroys the window cleanly.
 */
async function renderAlphaTexToPdfBuffer(alphaTex: string): Promise<Buffer> {
  const printWin = new BrowserWindow({
    width: 794,
    height: 1123,
    show: false,
    backgroundColor: '#ffffff',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  try {
    await new Promise<void>((resolveReady, rejectReady) => {
      const targetWebContentsId = printWin.webContents.id;
      const timeout = setTimeout(() => {
        cleanup();
        rejectReady(new Error('Timed out while rendering sheet music for PDF export.'));
      }, 25000);

      const onReady = (evt: Electron.IpcMainEvent) => {
        if (evt.sender.id !== targetWebContentsId) return;
        printWin.webContents.send('print:render', alphaTex);
      };

      const onRendered = (evt: Electron.IpcMainEvent) => {
        if (evt.sender.id !== targetWebContentsId) return;
        cleanup();
        resolveReady();
      };

      const onError = (evt: Electron.IpcMainEvent, message: string) => {
        if (evt.sender.id !== targetWebContentsId) return;
        cleanup();
        rejectReady(new Error(message || 'PDF notation rendering failed.'));
      };

      const onDidFailLoad = (_evt: Electron.Event, _code: number, desc: string) => {
        cleanup();
        rejectReady(new Error(`Failed to load print view: ${desc}`));
      };

      const cleanup = () => {
        clearTimeout(timeout);
        ipcMain.removeListener('print:ready', onReady);
        ipcMain.removeListener('print:rendered', onRendered);
        ipcMain.removeListener('print:error', onError);
        if (!printWin.isDestroyed()) {
          printWin.webContents.removeListener('did-fail-load', onDidFailLoad);
        }
      };

      ipcMain.on('print:ready', onReady);
      ipcMain.on('print:rendered', onRendered);
      ipcMain.on('print:error', onError);
      printWin.webContents.on('did-fail-load', onDidFailLoad);

      void printWin.loadURL(getRendererEntryUrl('?print=1'));
    });

    const pdfBuffer = await printWin.webContents.printToPDF({
      pageSize: 'A4',
      printBackground: true,
      margins: {
        top: 0.4,
        bottom: 0.4,
        left: 0.4,
        right: 0.4,
      },
    });

    return pdfBuffer;
  } finally {
    if (!printWin.isDestroyed()) {
      printWin.destroy();
    }
  }
}

function registerIpcHandlers(): void {
  ipcMain.handle(
    'score:save',
    async (event, jsonString: string, defaultFileName?: string) => {
      try {
        const owner = BrowserWindow.fromWebContents(event.sender) ?? undefined;
        const safeName =
          defaultFileName && defaultFileName.trim().length > 0
            ? defaultFileName.endsWith('.json')
              ? defaultFileName
              : `${defaultFileName}.json`
            : 'untitled-composition.json';

        const result = await dialog.showSaveDialog(owner!, {
          title: 'Save GuitarTab Studio Project',
          defaultPath: safeName,
          filters: [
            { name: 'GuitarTab Studio Project (*.json)', extensions: ['json'] },
            { name: 'All Files', extensions: ['*'] },
          ],
        });

        if (result.canceled || !result.filePath) {
          return { canceled: true };
        }

        await writeFile(result.filePath, jsonString, 'utf-8');
        return { canceled: false, filePath: result.filePath };
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to save project file.';
        return { canceled: false, error: message };
      }
    },
  );

  ipcMain.handle('score:open', async (event) => {
    try {
      const owner = BrowserWindow.fromWebContents(event.sender) ?? undefined;
      const result = await dialog.showOpenDialog(owner!, {
        title: 'Open GuitarTab Studio Project',
        properties: ['openFile'],
        filters: [
          { name: 'GuitarTab Studio Project (*.json)', extensions: ['json'] },
          { name: 'All Files', extensions: ['*'] },
        ],
      });

      if (result.canceled || result.filePaths.length === 0) {
        return { canceled: true };
      }

      const filePath = result.filePaths[0];
      const content = await readFile(filePath, 'utf-8');
      return { canceled: false, filePath, content };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to open project file.';
      return { canceled: false, error: message };
    }
  });

  ipcMain.handle(
    'export-musicxml',
    async (event, xmlString: string, defaultFileName?: string) => {
      try {
        const owner = BrowserWindow.fromWebContents(event.sender) ?? undefined;
        const safeName =
          defaultFileName && defaultFileName.trim().length > 0
            ? defaultFileName.endsWith('.musicxml')
              ? defaultFileName
              : `${defaultFileName}.musicxml`
            : 'composition.musicxml';

        const result = await dialog.showSaveDialog(owner!, {
          title: 'Export MusicXML 4.0',
          defaultPath: safeName,
          filters: [
            { name: 'MusicXML 4.0 (*.musicxml)', extensions: ['musicxml', 'xml'] },
            { name: 'All Files', extensions: ['*'] },
          ],
        });

        if (result.canceled || !result.filePath) {
          return { canceled: true };
        }

        await writeFile(result.filePath, xmlString, 'utf-8');
        return { canceled: false, filePath: result.filePath };
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to export MusicXML.';
        return { canceled: false, error: message };
      }
    },
  );

  ipcMain.handle(
    'export-pdf',
    async (event, alphaTex: string, defaultFileName?: string) => {
      try {
        const owner = BrowserWindow.fromWebContents(event.sender) ?? undefined;
        const pdfBuffer = await renderAlphaTexToPdfBuffer(alphaTex);

        const safeName =
          defaultFileName && defaultFileName.trim().length > 0
            ? defaultFileName.endsWith('.pdf')
              ? defaultFileName
              : `${defaultFileName}.pdf`
            : 'composition.pdf';

        const result = await dialog.showSaveDialog(owner!, {
          title: 'Export Vector PDF (A4)',
          defaultPath: safeName,
          filters: [
            { name: 'PDF Document (*.pdf)', extensions: ['pdf'] },
            { name: 'All Files', extensions: ['*'] },
          ],
        });

        if (result.canceled || !result.filePath) {
          return { canceled: true };
        }

        await writeFile(result.filePath, pdfBuffer);
        return { canceled: false, filePath: result.filePath };
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to export PDF.';
        return { canceled: false, error: message };
      }
    },
  );

  const findSoundFontFile = (): string | undefined => {
    const candidates = [
      join(process.resourcesPath, 'soundfont', 'default.sf2'),
      join(app.getAppPath(), 'public', 'soundfont', 'default.sf2'),
      join(__dirname, '../renderer/soundfont/default.sf2'),
      join(process.cwd(), 'public', 'soundfont', 'default.sf2'),
    ];
    return candidates.find((p) => existsSync(p));
  };

  ipcMain.handle('soundfont:check', () => {
    const foundPath = findSoundFontFile();
    return {
      exists: Boolean(foundPath),
      path: 'public/soundfont/default.sf2',
    };
  });

  ipcMain.handle('soundfont:read', async () => {
    const foundPath = findSoundFontFile();
    if (!foundPath) {
      return {
        exists: false,
        path: 'public/soundfont/default.sf2',
      };
    }
    try {
      const buffer = await readFile(foundPath);
      return {
        exists: true,
        data: new Uint8Array(buffer),
        path: 'public/soundfont/default.sf2',
      };
    } catch {
      return {
        exists: false,
        path: 'public/soundfont/default.sf2',
      };
    }
  });
}

function registerAppProtocol(): void {
  const rendererRoot = resolve(__dirname, '../renderer');
  protocol.handle('app', (request) => {
    const url = new URL(request.url);
    const relPath = decodeURIComponent(url.pathname).replace(/^\/+/, '') || 'index.html';
    const targetPath = resolve(rendererRoot, relPath);
    if (!targetPath.startsWith(rendererRoot)) {
      return new Response('Forbidden', { status: 403 });
    }
    return net.fetch(pathToFileURL(targetPath).toString());
  });
}

app.whenReady().then(() => {
  registerAppProtocol();
  registerIpcHandlers();
  backendManager.start();
  createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('before-quit', () => {
  backendManager.stop();
});

app.on('will-quit', () => {
  backendManager.stop();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
