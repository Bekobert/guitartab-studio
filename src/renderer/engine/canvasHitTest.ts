import type * as alphaTab from '@coderline/alphatab';
import { Cursor, StringNumber } from '../types/score';
import { clampStaffStep } from './pitchMapper';

export interface OverlayRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface TabHitResult {
  editMode: 'tab';
  measureIndex: number;
  beatIndex: number;
  stringIndex: StringNumber;
  rect: OverlayRect;
}

export interface NotationHitResult {
  editMode: 'notation';
  measureIndex: number;
  beatIndex: number;
  staffStep: number;
  rect: OverlayRect;
}

export type CanvasHitResult = TabHitResult | NotationHitResult;

export interface TabCursorGeometry {
  editMode: 'tab';
  /** Highlighted cell rectangle centered over the active (beat, string) intersection */
  cellRect: OverlayRect;
  /** Subtle vertical beat column across the full tab stave */
  columnRect: OverlayRect;
  centerX: number;
  centerY: number;
  stringSpacing: number;
}

export interface NotationCursorGeometry {
  editMode: 'notation';
  /** Subtle vertical beat highlight bar across the standard notation stave */
  columnRect: OverlayRect;
  /** Exact center point for the ghost notehead at staffStep */
  noteCenterX: number;
  noteCenterY: number;
  /** Half-line diatonic spacing in pixels (line-to-space distance) */
  stepHeight: number;
  /** Top staff line (F5, staffStep = +4) Y coordinate */
  staffTopY: number;
  /** Bottom staff line (E4, staffStep = -4) Y coordinate */
  staffBottomY: number;
  /** Y coordinates of any ledger lines needed for the current staffStep */
  ledgerLineYs: number[];
}

export type CursorOverlayGeometry = TabCursorGeometry | NotationCursorGeometry;

interface StaveGeometry {
  scoreBar: alphaTab.rendering.BarBounds | null;
  tabBar: alphaTab.rendering.BarBounds | null;
}

function extractStaveBars(mb: alphaTab.rendering.MasterBarBounds): StaveGeometry {
  if (!mb.bars || mb.bars.length === 0) {
    return { scoreBar: null, tabBar: null };
  }
  if (mb.bars.length === 1) {
    return { scoreBar: null, tabBar: mb.bars[0] };
  }
  // In StaveProfile.ScoreTab: bars[0] is Standard Notation (5 lines), bars[1] is Tablature (6 strings)
  return {
    scoreBar: mb.bars[0],
    tabBar: mb.bars[1],
  };
}

function findClosestBeatInBar(
  barBounds: alphaTab.rendering.BarBounds,
  x: number,
): alphaTab.rendering.BeatBounds | null {
  if (!barBounds.beats || barBounds.beats.length === 0) return null;

  // Prefer exact realBounds X containment
  for (const bb of barBounds.beats) {
    const rb = bb.realBounds;
    if (x >= rb.x && x <= rb.x + rb.w) {
      return bb;
    }
  }

  // Fallback to closest beat by onNotesX
  let best = barBounds.beats[0];
  let bestDist = Math.abs(x - best.onNotesX);
  for (let i = 1; i < barBounds.beats.length; i += 1) {
    const bb = barBounds.beats[i];
    const dist = Math.abs(x - bb.onNotesX);
    if (dist < bestDist) {
      best = bb;
      bestDist = dist;
    }
  }
  return best;
}

function getTabStringCenterY(
  tabBar: alphaTab.rendering.BarBounds,
  stringIndex: number,
): { centerY: number; stringSpacing: number } {
  const stringSpacing = tabBar.visualBounds.h / 5;
  const centerY = tabBar.visualBounds.y + (stringIndex - 1) * stringSpacing;
  return { centerY, stringSpacing };
}

function getNotationStepY(
  scoreBar: alphaTab.rendering.BarBounds,
  staffStep: number,
): {
  centerY: number;
  stepHeight: number;
  staffTopY: number;
  staffBottomY: number;
  ledgerLineYs: number[];
} {
  const staffTopY = scoreBar.visualBounds.y;
  const staffBottomY = scoreBar.visualBounds.y + scoreBar.visualBounds.h;
  const stepHeight = scoreBar.visualBounds.h / 8;
  const middleLineY = staffTopY + scoreBar.visualBounds.h / 2;
  const centerY = middleLineY - staffStep * stepHeight;

  // Staff lines sit at even steps: -4, -2, 0, +2, +4.
  // Ledger lines are drawn at even steps beyond [-4, +4]: +6, +8, +10... or -6, -8, -10...
  const ledgerLineYs: number[] = [];
  if (staffStep >= 6) {
    for (let s = 6; s <= staffStep; s += 2) {
      ledgerLineYs.push(middleLineY - s * stepHeight);
    }
  } else if (staffStep <= -6) {
    for (let s = -6; s >= staffStep; s -= 2) {
      ledgerLineYs.push(middleLineY - s * stepHeight);
    }
  }

  return { centerY, stepHeight, staffTopY, staffBottomY, ledgerLineYs };
}

/**
 * Hit-tests mouse coordinates `(x, y)` relative to the alphaTab surface element
 * against `boundsLookup`, resolving whether the click hit the 6-string Tablature
 * stave or the 5-line Standard Notation stave, along with the exact measure, beat,
 * and stringIndex or staffStep.
 */
export function hitTestAlphaTabCanvas(
  boundsLookup: alphaTab.rendering.BoundsLookup | null | undefined,
  x: number,
  y: number,
): CanvasHitResult | null {
  if (!boundsLookup || !boundsLookup.staffSystems || boundsLookup.staffSystems.length === 0) {
    return null;
  }

  // 1. Find the staff system containing `y` (with generous margin for ledger lines)
  let targetSystem: alphaTab.rendering.StaffSystemBounds | null = null;
  let bestSystemDist = Number.POSITIVE_INFINITY;

  for (const sys of boundsLookup.staffSystems) {
    const top = sys.realBounds.y - 24;
    const bottom = sys.realBounds.y + sys.realBounds.h + 24;
    if (y >= top && y <= bottom) {
      targetSystem = sys;
      break;
    }
    const center = sys.realBounds.y + sys.realBounds.h / 2;
    const dist = Math.abs(y - center);
    if (dist < bestSystemDist) {
      bestSystemDist = dist;
      targetSystem = sys;
    }
  }

  if (!targetSystem || targetSystem.bars.length === 0) return null;

  // 2. Find the MasterBarBounds in that system matching `x`
  let targetMasterBar: alphaTab.rendering.MasterBarBounds | null = null;
  let bestBarDist = Number.POSITIVE_INFINITY;

  for (const mb of targetSystem.bars) {
    const rb = mb.realBounds;
    if (x >= rb.x && x <= rb.x + rb.w) {
      targetMasterBar = mb;
      break;
    }
    const clampedX = Math.max(rb.x, Math.min(rb.x + rb.w, x));
    const dist = Math.abs(x - clampedX);
    if (dist < bestBarDist) {
      bestBarDist = dist;
      targetMasterBar = mb;
    }
  }

  if (!targetMasterBar) return null;

  const { scoreBar, tabBar } = extractStaveBars(targetMasterBar);
  if (!scoreBar && !tabBar) return null;

  const measureIndex = targetMasterBar.index;

  // 3. Determine whether `y` is in the Tablature stave or Standard Notation stave
  let hitTab = false;
  if (tabBar && !scoreBar) {
    hitTab = true;
  } else if (tabBar && scoreBar) {
    const stringSpacing = tabBar.visualBounds.h / 5;
    const tabRegionTop = tabBar.visualBounds.y - stringSpacing * 0.65;
    hitTab = y >= tabRegionTop;
  }

  if (hitTab && tabBar) {
    const beatBounds = findClosestBeatInBar(tabBar, x);
    if (!beatBounds) return null;
    const stringSpacing = tabBar.visualBounds.h / 5;
    const rawString = Math.round((y - tabBar.visualBounds.y) / stringSpacing) + 1;
    const stringIndex = Math.max(1, Math.min(6, rawString)) as StringNumber;
    const { centerY } = getTabStringCenterY(tabBar, stringIndex);

    const cellW = Math.max(24, Math.min(34, beatBounds.visualBounds.w + 8));
    const cellH = Math.max(15, stringSpacing + 2);

    return {
      editMode: 'tab',
      measureIndex,
      beatIndex: beatBounds.beat.index,
      stringIndex,
      rect: {
        x: beatBounds.onNotesX - cellW / 2,
        y: centerY - cellH / 2,
        w: cellW,
        h: cellH,
      },
    };
  }

  if (scoreBar) {
    const beatBounds = findClosestBeatInBar(scoreBar, x);
    if (!beatBounds) return null;

    const stepHeight = scoreBar.visualBounds.h / 8;
    const middleLineY = scoreBar.visualBounds.y + scoreBar.visualBounds.h / 2;
    const rawStep = Math.round((middleLineY - y) / stepHeight);
    const staffStep = clampStaffStep(rawStep);
    const { centerY } = getNotationStepY(scoreBar, staffStep);

    const noteW = Math.max(12, stepHeight * 2.6);
    const noteH = Math.max(8, stepHeight * 1.9);

    return {
      editMode: 'notation',
      measureIndex,
      beatIndex: beatBounds.beat.index,
      staffStep,
      rect: {
        x: beatBounds.onNotesX - noteW / 2,
        y: centerY - noteH / 2,
        w: noteW,
        h: noteH,
      },
    };
  }

  return null;
}

/**
 * Computes exact pixel geometry for `<CursorOverlay />` given the current `Cursor`
 * and alphaTab's `boundsLookup` + loaded `Score`.
 */
export function computeCursorOverlayGeometry(
  boundsLookup: alphaTab.rendering.BoundsLookup | null | undefined,
  alphaTabScore: alphaTab.model.Score | null | undefined,
  cursor: Cursor,
): CursorOverlayGeometry | null {
  if (!boundsLookup || !alphaTabScore) return null;

  const mb = boundsLookup.findMasterBarByIndex(cursor.measureIndex);
  if (!mb) return null;

  const { scoreBar, tabBar } = extractStaveBars(mb);
  const targetBarModel = alphaTabScore.tracks[0]?.staves[0]?.bars[cursor.measureIndex];
  const targetBeatModel = targetBarModel?.voices[0]?.beats[cursor.beatIndex];
  if (!targetBeatModel) return null;

  const allBeatBounds = boundsLookup.findBeats(targetBeatModel);

  if (cursor.editMode === 'tab' && tabBar) {
    const beatBounds =
      tabBar.beats.find((b) => b.beat.index === cursor.beatIndex) ??
      allBeatBounds?.[1] ??
      allBeatBounds?.[0];
    if (!beatBounds) return null;

    const { centerY, stringSpacing } = getTabStringCenterY(tabBar, cursor.stringIndex);
    const cellW = Math.max(24, Math.min(34, beatBounds.visualBounds.w + 8));
    const cellH = Math.max(15, stringSpacing + 3);
    const colW = Math.max(cellW + 4, beatBounds.visualBounds.w + 8);

    return {
      editMode: 'tab',
      centerX: beatBounds.onNotesX,
      centerY,
      stringSpacing,
      cellRect: {
        x: beatBounds.onNotesX - cellW / 2,
        y: centerY - cellH / 2,
        w: cellW,
        h: cellH,
      },
      columnRect: {
        x: beatBounds.onNotesX - colW / 2,
        y: tabBar.visualBounds.y - stringSpacing * 0.6,
        w: colW,
        h: tabBar.visualBounds.h + stringSpacing * 1.2,
      },
    };
  }

  if (cursor.editMode === 'notation' && scoreBar) {
    const beatBounds =
      scoreBar.beats.find((b) => b.beat.index === cursor.beatIndex) ??
      allBeatBounds?.[0];
    if (!beatBounds) return null;

    const { centerY, stepHeight, staffTopY, staffBottomY, ledgerLineYs } = getNotationStepY(
      scoreBar,
      cursor.staffStep,
    );
    const colW = Math.max(24, beatBounds.visualBounds.w + 10);
    const colTop = Math.min(staffTopY - stepHeight * 2, centerY - stepHeight * 2);
    const colBottom = Math.max(staffBottomY + stepHeight * 2, centerY + stepHeight * 2);

    return {
      editMode: 'notation',
      noteCenterX: beatBounds.onNotesX,
      noteCenterY: centerY,
      stepHeight,
      staffTopY,
      staffBottomY,
      ledgerLineYs,
      columnRect: {
        x: beatBounds.onNotesX - colW / 2,
        y: colTop,
        w: colW,
        h: colBottom - colTop,
      },
    };
  }

  return null;
}
