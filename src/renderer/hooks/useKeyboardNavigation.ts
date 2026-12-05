import { useEffect } from 'react';
import { useScoreStore } from '../store/scoreStore';

interface UseKeyboardNavigationOptions {
  enabled: boolean;
  onTogglePlay: () => void;
  onSaveProject: () => void;
  onOpenProject: () => void;
  onNewProject: () => void;
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.isContentEditable) return true;
  return false;
}

/**
 * Guitar Pro-style keyboard-first composition handler supporting both
 * Tablature mode (0-9 fret entry) and Standard Notation mode (Enter to toggle
 * note at staffStep, # / Shift+Up/Down for accidentals, Tab to switch modes).
 */
export function useKeyboardNavigation({
  enabled,
  onTogglePlay,
  onSaveProject,
  onOpenProject,
  onNewProject,
}: UseKeyboardNavigationOptions): void {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const mod = event.ctrlKey || event.metaKey;

      // Global file shortcuts
      if (mod && event.key.toLowerCase() === 's') {
        event.preventDefault();
        onSaveProject();
        return;
      }
      if (mod && event.key.toLowerCase() === 'o') {
        event.preventDefault();
        onOpenProject();
        return;
      }
      if (mod && event.key.toLowerCase() === 'n') {
        event.preventDefault();
        onNewProject();
        return;
      }

      // Never hijack typing inside text/number inputs or selects
      if (isEditableElement(event.target)) return;

      const store = useScoreStore.getState();

      // Undo / Redo (global when not in text input)
      if (mod && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) {
          store.redo();
        } else {
          store.undo();
        }
        return;
      }
      if (mod && event.key.toLowerCase() === 'y') {
        event.preventDefault();
        store.redo();
        return;
      }

      // Canvas composition controls only when workspace is focused
      if (!enabled) return;

      // Space -> Play / Pause
      if (event.code === 'Space' || event.key === ' ') {
        event.preventDefault();
        onTogglePlay();
        return;
      }

      if (mod || event.altKey) return;

      // Tab -> Toggle between Tablature mode and Standard Notation mode
      if (event.key === 'Tab') {
        event.preventDefault();
        store.toggleEditMode();
        return;
      }

      // Notation-mode specific controls
      if (store.cursor.editMode === 'notation') {
        if (event.key === 'Enter') {
          event.preventDefault();
          store.toggleNoteAtStaffStep();
          return;
        }
        if (event.key === '#') {
          event.preventDefault();
          store.toggleSharpAccidental();
          return;
        }
        if (event.shiftKey && event.key === 'ArrowUp') {
          event.preventDefault();
          store.nudgeAccidental(1);
          return;
        }
        if (event.shiftKey && event.key === 'ArrowDown') {
          event.preventDefault();
          store.nudgeAccidental(-1);
          return;
        }
      }

      // Arrow navigation & editing & Phase 2 guitar techniques
      switch (event.key) {
        case 'ArrowLeft':
          event.preventDefault();
          store.moveCursorLeft();
          return;
        case 'ArrowRight':
          event.preventDefault();
          store.moveCursorRight();
          return;
        case 'ArrowUp':
          event.preventDefault();
          store.moveCursorUp();
          return;
        case 'ArrowDown':
          event.preventDefault();
          store.moveCursorDown();
          return;
        case 'Delete':
        case 'Backspace':
          event.preventDefault();
          store.deleteCurrentNote();
          return;
        case '+':
        case '=':
          event.preventDefault();
          store.increaseDuration();
          return;
        case '-':
        case '_':
          event.preventDefault();
          store.decreaseDuration();
          return;
        case 'r':
        case 'R':
          event.preventDefault();
          store.toggleRest();
          return;
        // Phase 2 Guitar Technique shortcuts
        case 'h':
        case 'H':
          event.preventDefault();
          store.toggleHammerOnPullOff();
          return;
        case 's':
        case 'S':
          event.preventDefault();
          store.cycleSlide();
          return;
        case 'v':
        case 'V':
          event.preventDefault();
          store.toggleVibrato();
          return;
        case 'b':
        case 'B':
          event.preventDefault();
          store.cycleBend();
          return;
        case 'g':
        case 'G':
          event.preventDefault();
          store.toggleGhostNote();
          return;
        case 'p':
        case 'P':
          event.preventDefault();
          store.togglePalmMute();
          return;
        case '.':
          event.preventDefault();
          store.toggleDotted();
          return;
      }

      // Numpad +/- fallback
      if (event.code === 'NumpadAdd') {
        event.preventDefault();
        store.increaseDuration();
        return;
      }
      if (event.code === 'NumpadSubtract') {
        event.preventDefault();
        store.decreaseDuration();
        return;
      }

      // Number keys 0-9 (top row & numpad) in Tab mode
      if (!event.shiftKey && /^[0-9]$/.test(event.key) && store.cursor.editMode === 'tab') {
        event.preventDefault();
        store.inputFretDigit(Number(event.key));
        return;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [enabled, onTogglePlay, onSaveProject, onOpenProject, onNewProject]);
}
