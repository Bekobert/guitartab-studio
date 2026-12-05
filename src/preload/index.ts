import { contextBridge, ipcRenderer } from 'electron';

const electronAPI = {
  saveScore: (jsonString: string, defaultFileName?: string) =>
    ipcRenderer.invoke('score:save', jsonString, defaultFileName),
  openScore: () => ipcRenderer.invoke('score:open'),
  exportMusicXml: (xmlString: string, defaultFileName?: string) =>
    ipcRenderer.invoke('export-musicxml', xmlString, defaultFileName),
  exportPdf: (alphaTex: string, defaultFileName?: string) =>
    ipcRenderer.invoke('export-pdf', alphaTex, defaultFileName),
  checkSoundFont: () => ipcRenderer.invoke('soundfont:check'),
  readSoundFont: () => ipcRenderer.invoke('soundfont:read'),
  notifyPrintReady: () => ipcRenderer.send('print:ready'),
  notifyPrintRendered: () => ipcRenderer.send('print:rendered'),
  notifyPrintError: (message: string) => ipcRenderer.send('print:error', message),
  onPrintRender: (callback: (alphaTex: string) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, alphaTex: string) => {
      callback(alphaTex);
    };
    ipcRenderer.on('print:render', listener);
    return () => {
      ipcRenderer.removeListener('print:render', listener);
    };
  },
};

contextBridge.exposeInMainWorld('electronAPI', electronAPI);
