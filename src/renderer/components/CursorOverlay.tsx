import React from 'react';
import { CursorOverlayGeometry } from '../engine/canvasHitTest';
import { staffStepToLabel } from '../engine/pitchMapper';
import { StaffAccidental } from '../types/score';

interface CursorOverlayProps {
  geometry: CursorOverlayGeometry | null;
  focused: boolean;
  pendingDigit: number | null;
  staffStep: number;
  accidental: StaffAccidental;
  offsetX?: number;
  offsetY?: number;
}

/**
 * Synchronized Guitar Pro-style visual selection overlay aligned 1:1 with
 * alphaTab's `boundsLookup` coordinates for both Tablature and Standard Notation.
 */
export const CursorOverlay: React.FC<CursorOverlayProps> = ({
  geometry,
  focused,
  pendingDigit,
  staffStep,
  accidental,
  offsetX = 0,
  offsetY = 0,
}) => {
  if (!geometry) return null;

  if (geometry.editMode === 'tab') {
    const { cellRect, columnRect } = geometry;
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-20 overflow-visible"
      >
        {/* Subtle vertical beat guide across the 6-string tab stave */}
        <div
          className="absolute rounded-sm border-x border-amber-400/20 bg-amber-400/[0.06] transition-all duration-75"
          style={{
            left: `${columnRect.x + offsetX}px`,
            top: `${columnRect.y + offsetY}px`,
            width: `${columnRect.w}px`,
            height: `${columnRect.h}px`,
          }}
        />

        {/* Guitar Pro-style highlighted cell rectangle centered on (beat, string) */}
        <div
          className={`absolute flex items-center justify-center rounded-[3px] border-2 transition-all duration-75 ${
            focused
              ? 'border-amber-400 bg-amber-400/25 shadow-[0_0_10px_rgba(245,158,11,0.45)]'
              : 'border-amber-400/50 bg-amber-400/10'
          }`}
          style={{
            left: `${cellRect.x + offsetX}px`,
            top: `${cellRect.y + offsetY}px`,
            width: `${cellRect.w}px`,
            height: `${cellRect.h}px`,
          }}
        >
          {pendingDigit !== null && (
            <span className="rounded bg-amber-400 px-1 font-mono text-[11px] font-extrabold leading-none text-zinc-950 shadow">
              {pendingDigit}_
            </span>
          )}
        </div>
      </div>
    );
  }

  // Standard Notation mode overlay
  const { columnRect, noteCenterX, noteCenterY, stepHeight, ledgerLineYs } = geometry;
  const noteW = Math.max(12, stepHeight * 2.5);
  const noteH = Math.max(8, stepHeight * 1.85);
  const ledgerW = noteW + 10;
  const pitchLabel = staffStepToLabel(staffStep, accidental);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-20 overflow-visible"
    >
      {/* Subtle vertical beat highlight bar across the standard notation stave */}
      <div
        className={`absolute rounded-sm border-x transition-all duration-75 ${
          focused
            ? 'border-sky-400/35 bg-sky-400/[0.09]'
            : 'border-sky-400/15 bg-sky-400/[0.04]'
        }`}
        style={{
          left: `${columnRect.x + offsetX}px`,
          top: `${columnRect.y + offsetY}px`,
          width: `${columnRect.w}px`,
          height: `${columnRect.h}px`,
        }}
      >
        <div className="absolute -top-5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded bg-sky-500 px-1.5 py-0.5 font-mono text-[10px] font-bold text-zinc-950 shadow">
          {pitchLabel}
        </div>
      </div>

      {/* Mini ledger lines whenever ghost notehead sits outside the 5-line staff */}
      {ledgerLineYs.map((ly, idx) => (
        <div
          key={idx}
          className="absolute bg-sky-300/80"
          style={{
            left: `${noteCenterX + offsetX - ledgerW / 2}px`,
            top: `${ly + offsetY - 0.75}px`,
            width: `${ledgerW}px`,
            height: '1.5px',
          }}
        />
      ))}

      {/* Optional sharp/flat accidental indicator beside ghost notehead */}
      {accidental !== 0 && (
        <span
          className="absolute font-serif text-sm font-bold leading-none text-sky-300 drop-shadow-[0_0_4px_rgba(56,189,248,0.65)]"
          style={{
            left: `${noteCenterX + offsetX - noteW / 2 - 11}px`,
            top: `${noteCenterY + offsetY - 7}px`,
          }}
        >
          {accidental === 1 ? '♯' : '♭'}
        </span>
      )}

      {/* Hollow / ghost angled notehead snapped to exact line or space */}
      <div
        className={`absolute rounded-full border-2 transition-all duration-75 ${
          focused
            ? 'border-sky-400 bg-sky-400/20 shadow-[0_0_10px_rgba(56,189,248,0.6)]'
            : 'border-sky-400/50 bg-sky-400/10'
        }`}
        style={{
          left: `${noteCenterX + offsetX - noteW / 2}px`,
          top: `${noteCenterY + offsetY - noteH / 2}px`,
          width: `${noteW}px`,
          height: `${noteH}px`,
          transform: 'rotate(-20deg)',
        }}
      />
    </div>
  );
};
