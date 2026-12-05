export interface SaveScoreResult {
  canceled: boolean;
  filePath?: string;
  error?: string;
}

export interface OpenScoreResult {
  canceled: boolean;
  filePath?: string;
  content?: string;
  error?: string;
}

export interface ExportResult {
  canceled: boolean;
  filePath?: string;
  error?: string;
}

export interface SoundFontStatus {
  exists: boolean;
  path: string;
}

export interface SoundFontReadResult {
  exists: boolean;
  data?: Uint8Array;
  path: string;
}

export interface ElectronAPI {
  saveScore: (jsonString: string, defaultFileName?: string) => Promise<SaveScoreResult>;
  openScore: () => Promise<OpenScoreResult>;
  exportMusicXml: (xmlString: string, defaultFileName?: string) => Promise<ExportResult>;
  exportPdf: (alphaTex: string, defaultFileName?: string) => Promise<ExportResult>;
  checkSoundFont: () => Promise<SoundFontStatus>;
  readSoundFont: () => Promise<SoundFontReadResult>;
  // Internal print window handshake channels
  notifyPrintReady: () => void;
  notifyPrintRendered: () => void;
  notifyPrintError: (message: string) => void;
  onPrintRender: (callback: (alphaTex: string) => void) => () => void;
}

declare global {
  interface Window {
    electronAPI?: ElectronAPI;
  }
}

export {};
