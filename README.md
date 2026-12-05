# GuitarTab Studio — Phases 1, 2 & 3

A Windows-compatible desktop guitar composition, tablature, and AI audio-to-tab application built with **Electron, React, TypeScript, Vite, Tailwind CSS, Zustand, `@coderline/alphatab`, and a local Python FastAPI + Basic Pitch transcription service**.

## Architecture
1. **Zustand Store** (`src/renderer/store/scoreStore.ts`): Holds the full strongly typed song tree (`Score -> Measure[] -> Beat[] -> Note[]`), expressive techniques, active editing cursor, loop range, playback speed, tuning presets, and undo/redo history stack.
2. **Pure AlphaTex Serializer** (`src/renderer/engine/scoreToAlphaTex.ts`): Converts `Score` state (including hammer-ons/pull-offs, slides, vibrato, bends, ghost notes, palm mutes, and dotted rhythms) into valid **alphaTex** notation for synchronized Standard Notation + 6-string Tablature.
3. **Pure MusicXML 4.0 Serializer** (`src/renderer/engine/scoreToMusicXml.ts`): Exports standard `<score-partwise version="4.0">` files with exact sounding pitches, 6-string `<staff-tuning>`, `<technical><string>/<fret>` fingerings, and guitar techniques.
4. **Vector A4 PDF Export** (`src/main/index.ts` + `src/renderer/components/PrintView.tsx`): Renders light-theme A4 vector sheet music inside a hidden offscreen Electron `BrowserWindow` and prints cleanly via `webContents.printToPDF`.
5. **Audio Recording & AI Audio-to-Tab Pipeline**:
   - **Frontend Recorder** (`src/renderer/engine/audioRecorder.ts`): Captures clean mono 16-bit PCM `.wav` audio via Web Audio API with a 4-beat BPM count-in, live input volume meter, and audio device selector.
   - **Local Python FastAPI Backend** (`backend/app/`): Runs Spotify **Basic Pitch** (`transcriber.py`, preferring ONNX runtime), BPM-aware rhythm quantization (`quantizer.py`), and a **Dynamic Programming (Viterbi) Fret/String Optimizer** (`tab_optimizer.py`).
   - **Draft Review Modal** (`src/renderer/components/TranscribeReviewModal.tsx`): Previews transcribed measures in `alphaTab`, allows re-quantizing (`1/8` vs `1/16`), tuning `onset_threshold`, shifting individual notes up/down strings while preserving pitch, and committing via **Append to Score** or **Replace Score** (fully undoable).

---

## Running the Desktop App (Frontend + Electron)

```powershell
npm install
npm run dev
```

### Frontend Scripts
- `npm test` — Run Vitest unit tests (alphaTex + alphaTab parser, MusicXML 4.0, WAV encoder, Zustand store)
- `npm run typecheck` — Strict TypeScript verification (`tsconfig.node.json` & `tsconfig.web.json`)
- `npm run build` — Typecheck + production Electron/Vite build
- `npm start` — Launch the built Electron app (`electron-vite preview`)

---

## Running the Local AI Transcription Backend (FastAPI + Basic Pitch)

Start the Python service in a separate terminal alongside GuitarTab Studio (works on Python 3.10–3.13 using lightweight ONNX Runtime without TensorFlow):

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
pip install --no-deps basic-pitch==0.4.0
uvicorn app.main:app --host 127.0.0.1 --port 8765
```

Once running on `http://127.0.0.1:8765`, the status indicator on the **Rec** button in GuitarTab Studio turns green automatically.

### Backend Unit Tests
```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest -v
```

---

## Cross-Platform Packaging (Windows `.exe` & macOS `.dmg`)

GuitarTab Studio bundles the Python FastAPI + Basic Pitch ONNX backend via PyInstaller (`--onedir`) and packages standalone installers via `electron-builder`:

```powershell
# 1. Freeze the local Python backend into backend/dist/transcribe-server/
npm run build:backend

# 2. Build Windows NSIS installer + Portable .exe into release/
npm run dist:win

# Or on macOS: build .dmg and .zip (arm64 & x64) into release/
npm run dist:mac
```

In packaged production builds (`app.isPackaged === true`), Electron automatically spawns the bundled `transcribe-server` sidecar on startup and terminates it cleanly on quit — zero manual Python or Node.js setup required.

Automated cross-platform builds are configured in `.github/workflows/release.yml` (triggered on `v*` version tags or manual `workflow_dispatch`).

---

## Audio Playback (SoundFont)
Place any General MIDI `.sf2` file at `public/soundfont/default.sf2` (or copy the SoundFont bundled with `@coderline/alphatab`):

```powershell
Copy-Item ".\node_modules\@coderline\alphatab\dist\soundfont\sonivox.sf2" ".\public\soundfont\default.sf2"
```

---

## Keyboard Shortcuts (Guitar Pro Style)
| Shortcut | Action |
| --- | --- |
| `←` / `→` | Move to previous / next beat (auto-adds beat or measure at end) |
| `↑` / `↓` | Move between strings 1 (high E) and 6 (low E) |
| `0`–`9` | Enter fret number (two-digit frets supported within 600ms, capped at 24) |
| `Delete` / `Backspace` | Clear note on current string (converts to rest if beat becomes empty) |
| `+` / `-` | Increase / decrease beat duration |
| `R` | Toggle rest on current beat |
| `H` | Toggle Hammer-On / Pull-Off (`{h}`) |
| `S` | Cycle Slide (`none` -> `legato` `{sl}` -> `shift` `{ss}`) |
| `V` | Toggle Vibrato (`{v}`) |
| `B` | Cycle Bend (`none` -> `half` `{b (0 2)}` -> `full` `{b (0 4)}`) |
| `G` | Toggle Ghost Note (`{g}`) |
| `P` | Toggle Palm Mute (`{pm}`) |
| `.` | Toggle Dotted duration (`{d}`) |
| `Space` | Play / Pause |
| `Ctrl+Z` / `Ctrl+Y` | Undo / Redo |
| `Ctrl+N` / `Ctrl+O` / `Ctrl+S` | New / Open / Save `.json` project |
