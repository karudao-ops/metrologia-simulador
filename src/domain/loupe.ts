import { clamp } from './units';

export interface VernierLoupeParams {
  /** Position of the vernier '0' mark on the main scale (in scale units: mm, in, or deg) */
  zeroPos: number;
  /** Total span of the vernier scale (in the same scale units) */
  vernierSpan: number;
  /** Number of vernier divisions (e.g. 20 for 0.05 mm, 50 for 0.02 mm, 8 for 1/128", 12 for 5') */
  vernierDivisions: number;
  /** Index of the coincident vernier graduation (0..vernierDivisions) */
  alignedIndex: number;
  /** Available pixel width (or height for vertical loupe) of the full loupe viewport */
  viewportPx: number;
  /** Minimum desired pixels per single vernier tick for crisp readability */
  minPxPerVernierTick: number;
  /** Safety margin on each side of the vernier in scale units */
  marginUnits: number;
  /** Optional user-controlled focus position (0..1 fraction of vernier) used in dual mode during exercises */
  manualFocusFraction?: number;
  /** When true (graded exercise before submission), dual pane 2 uses manualFocusFraction instead of auto-centering on coincidence */
  hideCoincidenceFocus?: boolean;
  /** Minimum pixel padding from inner viewport edges */
  edgePaddingPx?: number;
}

export interface LoupeWindowSpec {
  /** Start of visible main-scale interval in scale units */
  minUnit: number;
  /** End of visible main-scale interval in scale units */
  maxUnit: number;
  /** Pixels per scale unit */
  pxPerUnit: number;
  /** Inner pixel width/height of this window */
  viewportPx: number;
  /** Convert any scale unit coordinate into local pixel coordinate inside [0, viewportPx] */
  unitToPx: (unitValue: number) => number;
}

export interface VernierLoupeViewport {
  mode: 'single' | 'dual';
  /** Coincident position on the main scale (zeroPos + alignedIndex * tickStep) */
  coincidentUnit: number;
  /** Position of the end of the vernier scale (zeroPos + vernierSpan) */
  vernierEndUnit: number;
  /** Primary full-span window (when mode === 'single') */
  single?: LoupeWindowSpec & {
    zeroPx: number;
    coincidentPx: number;
    vernierEndPx: number;
  };
  /** Split dual-window spec (when mode === 'dual': left/top = zero pane, right/bottom = coincidence/scan pane) */
  dual?: {
    zeroPane: LoupeWindowSpec & {
      zeroPx: number;
    };
    coincidencePane: LoupeWindowSpec & {
      focusUnit: number;
      coincidentPx: number;
      isCoincidenceVisible: boolean;
    };
  };
}

function buildWindow(minUnit: number, maxUnit: number, viewportPx: number): LoupeWindowSpec {
  const safeSpan = Math.max(maxUnit - minUnit, 1e-6);
  const pxPerUnit = viewportPx / safeSpan;
  return {
    minUnit,
    maxUnit,
    pxPerUnit,
    viewportPx,
    unitToPx: (unitValue: number) => (unitValue - minUnit) * pxPerUnit,
  };
}

/**
 * Compute a guaranteed non-clipping optical loupe viewport for any vernier instrument.
 *
 * Guarantees:
 * - In 'single' mode: vernier 0, the coincident mark, AND the end of the vernier are
 *   ALL simultaneously inside [edgePaddingPx, viewportPx - edgePaddingPx] for every
 *   possible reading (including traço 0 and the last vernier division).
 * - In 'dual' mode (used when vernier has many dense divisions like 50-div 0.02 mm):
 *   - zeroPane ALWAYS frames vernier 0 cleanly for reading whole main-scale units.
 *   - coincidencePane zooms tightly onto the coincident mark (or onto manualFocusFraction
 *     during graded exercises so the student scans the vernier without answer leakage).
 */
export function computeVernierLoupeViewport(
  params: VernierLoupeParams
): VernierLoupeViewport {
  const divisions = Math.max(1, Math.round(params.vernierDivisions));
  const safeIndex = clamp(Math.round(params.alignedIndex), 0, divisions);
  const safeSpan = Math.max(params.vernierSpan, 1e-4);
  const tickStep = safeSpan / divisions;
  const zeroPos = Number.isFinite(params.zeroPos) ? params.zeroPos : 0;
  const coincidentUnit = zeroPos + safeIndex * tickStep;
  const vernierEndUnit = zeroPos + safeSpan;
  const viewportPx = Math.max(params.viewportPx, 120);
  const edgePaddingPx = params.edgePaddingPx ?? 16;
  const marginUnits = Math.max(params.marginUnits, tickStep * 1.5);

  const fullMin = zeroPos - marginUnits;
  const fullMax = vernierEndUnit + marginUnits;
  const fullSpanUnits = fullMax - fullMin;
  const usablePx = Math.max(viewportPx - edgePaddingPx * 2, 80);
  const singlePxPerUnit = usablePx / fullSpanUnits;
  const singlePxPerVernierTick = singlePxPerUnit * tickStep;

  // Use single panoramic loupe whenever each vernier tick stays crisp and legible
  if (singlePxPerVernierTick >= params.minPxPerVernierTick) {
    const padUnits = edgePaddingPx / singlePxPerUnit;
    const win = buildWindow(fullMin - padUnits, fullMax + padUnits, viewportPx);
    return {
      mode: 'single',
      coincidentUnit,
      vernierEndUnit,
      single: {
        ...win,
        zeroPx: win.unitToPx(zeroPos),
        coincidentPx: win.unitToPx(coincidentUnit),
        vernierEndPx: win.unitToPx(vernierEndUnit),
      },
    };
  }

  // Otherwise use Dual Synchronized Loupe: Pane 1 = Zero (main scale integer), Pane 2 = Coincidence / Scan
  const gapPx = 14;
  const zeroPanePx = Math.round((viewportPx - gapPx) * 0.44);
  const coincPanePx = Math.max(viewportPx - gapPx - zeroPanePx, 100);

  // Zero pane frames ~4.5 units left and ~5.5 units right of vernier 0 (scales proportionally for small spans)
  const zeroLeftSpan = Math.max(marginUnits * 1.35, tickStep * 3.5);
  const zeroRightSpan = Math.max(marginUnits * 1.85, tickStep * 5.0);
  const zeroWin = buildWindow(zeroPos - zeroLeftSpan, zeroPos + zeroRightSpan, zeroPanePx);

  // Coincidence pane shows ~12 vernier ticks centered on focusUnit
  const focusFraction = clamp(params.manualFocusFraction ?? 0.5, 0, 1);
  const focusUnit = params.hideCoincidenceFocus
    ? zeroPos + focusFraction * safeSpan
    : coincidentUnit;

  const halfCoincUnits = Math.max(tickStep * 6.5, marginUnits * 1.6);
  // Keep focusUnit safely inside the pane while avoiding wasted empty space far past vernier ends
  let cMin = focusUnit - halfCoincUnits;
  let cMax = focusUnit + halfCoincUnits;
  const hardLeft = zeroPos - marginUnits * 1.2;
  const hardRight = vernierEndUnit + marginUnits * 1.2;
  if (cMin < hardLeft) {
    const shift = hardLeft - cMin;
    cMin = hardLeft;
    cMax = Math.min(hardRight, cMax + shift);
  }
  if (cMax > hardRight) {
    const shift = cMax - hardRight;
    cMax = hardRight;
    cMin = Math.max(hardLeft, cMin - shift);
  }

  const coincWin = buildWindow(cMin, cMax, coincPanePx);
  const coincidentPx = coincWin.unitToPx(coincidentUnit);
  const isCoincidenceVisible =
    coincidentPx >= edgePaddingPx * 0.5 && coincidentPx <= coincPanePx - edgePaddingPx * 0.5;

  return {
    mode: 'dual',
    coincidentUnit,
    vernierEndUnit,
    dual: {
      zeroPane: {
        ...zeroWin,
        zeroPx: zeroWin.unitToPx(zeroPos),
      },
      coincidencePane: {
        ...coincWin,
        focusUnit,
        coincidentPx,
        isCoincidenceVisible,
      },
    },
  };
}

export interface LinearScaleLoupeParams {
  /** Target reading position in scale units (e.g. mm on ruler/tape, divisions on spirit level) */
  targetUnit: number;
  /** Visible half-span on each side of targetUnit in scale units */
  halfSpanUnits: number;
  /** Optional physical minimum bound of scale */
  scaleMin?: number;
  /** Optional physical maximum bound of scale */
  scaleMax?: number;
  /** Inner pixel width of the loupe window */
  viewportPx: number;
}

export interface LinearScaleLoupeViewport extends LoupeWindowSpec {
  targetPx: number;
}

/**
 * Compute a guaranteed centered linear-scale optical loupe (ruler, tape measure, spirit level vial, micrometer sleeve).
 * Even at scaleMin or scaleMax, targetPx remains safely inside the visible viewport.
 */
export function computeLinearScaleLoupeViewport(
  params: LinearScaleLoupeParams
): LinearScaleLoupeViewport {
  const target = Number.isFinite(params.targetUnit) ? params.targetUnit : 0;
  const halfSpan = Math.max(params.halfSpanUnits, 1e-4);
  const viewportPx = Math.max(params.viewportPx, 80);

  let minUnit = target - halfSpan;
  let maxUnit = target + halfSpan;

  // Keep a small overshoot margin past scaleMin/scaleMax so target at exact boundary is never clipped at pixel 0
  if (params.scaleMin !== undefined) {
    const minAllowed = params.scaleMin - halfSpan * 0.35;
    if (minUnit < minAllowed) {
      const shift = minAllowed - minUnit;
      minUnit = minAllowed;
      maxUnit += shift;
    }
  }
  if (params.scaleMax !== undefined) {
    const maxAllowed = params.scaleMax + halfSpan * 0.35;
    if (maxUnit > maxAllowed) {
      const shift = maxUnit - maxAllowed;
      maxUnit = maxAllowed;
      minUnit -= shift;
    }
  }

  const win = buildWindow(minUnit, maxUnit, viewportPx);
  return {
    ...win,
    targetPx: win.unitToPx(target),
  };
}

export interface RadialLoupeParams {
  /** Current pointer angle in degrees (clockwise from 12 o'clock or standard dial angle) */
  pointerAngleDeg: number;
  /** Total angular arc visible inside the loupe in degrees (e.g. 40° for dial, 36° for protractor) */
  visibleArcDeg: number;
  /** Optional clamp for bounded angular scales like 0°..180° protractor */
  minAngleDeg?: number;
  maxAngleDeg?: number;
}

export interface RadialLoupeViewport {
  centerAngleDeg: number;
  startAngleDeg: number;
  endAngleDeg: number;
  /** Relative offset of pointer from centerAngleDeg in degrees (always inside [-visibleArcDeg/2, +visibleArcDeg/2]) */
  pointerOffsetDeg: number;
}

/**
 * Compute a guaranteed non-clipping angular window around a dial/protractor pointer.
 */
export function computeRadialLoupeViewport(
  params: RadialLoupeParams
): RadialLoupeViewport {
  const pointer = Number.isFinite(params.pointerAngleDeg) ? params.pointerAngleDeg : 0;
  const arc = Math.max(params.visibleArcDeg, 6);
  const halfArc = arc / 2;

  let center = pointer;
  if (params.minAngleDeg !== undefined && params.maxAngleDeg !== undefined) {
    const minCenter = params.minAngleDeg + halfArc * 0.35;
    const maxCenter = params.maxAngleDeg - halfArc * 0.35;
    if (minCenter <= maxCenter) {
      center = clamp(pointer, minCenter, maxCenter);
    } else {
      center = (params.minAngleDeg + params.maxAngleDeg) / 2;
    }
  }

  return {
    centerAngleDeg: center,
    startAngleDeg: center - halfArc,
    endAngleDeg: center + halfArc,
    pointerOffsetDeg: pointer - center,
  };
}
