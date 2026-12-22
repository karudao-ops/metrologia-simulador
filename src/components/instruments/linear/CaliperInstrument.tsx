'use client';

import React, { useId, useRef, useState } from 'react';
import { Caliper005PrecisionView } from '@/components/instruments/linear/Caliper005PrecisionView';
import {
  computeLinearScaleLoupeViewport,
  computeVernierLoupeViewport,
  type LoupeWindowSpec,
} from '@/domain/loupe';
import type { InstrumentRenderProps } from '@/domain/types';
import {
  MM_PER_INCH,
  clamp,
  formatBrazilianNumber,
  formatFractionalInch,
  quantizeToResolution,
} from '@/domain/units';

const VIEW_W = 980;
const VIEW_H = 420;
const JAW_ZERO_X = 96;
const BEAM_Y = 120;
const BEAM_H = 54;
const PX_PER_MM = 4.55; // 150 mm -> 682.5 px (x = 778.5); 6" (152.4 mm) -> x = 789.4; beam ends cleanly at 852

interface VernierGeometry {
  mode: 'mm-005' | 'mm-002' | 'in-128' | 'in-0001';
  divisions: number;
  /** Physical spacing in mm between adjacent vernier ticks */
  tickStepMm: number;
  /** Major label interval in vernier divisions */
  majorEvery: number;
  /** Label formatter for a given vernier division index */
  labelFor: (index: number) => string;
  /** Vernier plate total width in mm */
  spanMm: number;
}

function getVernierGeometry(variantId: string): VernierGeometry {
  switch (variantId) {
    case 'analog-002':
      return {
        mode: 'mm-002',
        divisions: 50,
        tickStepMm: 49 / 50, // 0.98 mm -> 50 div = 49 mm
        majorEvery: 5,
        labelFor: (i) => (i === 50 ? '0' : String(i / 5)),
        spanMm: 49,
      };
    case 'analog-1-128':
      return {
        mode: 'in-128',
        divisions: 8,
        tickStepMm: (7 / 128) * MM_PER_INCH, // 8 div = 7/16"
        majorEvery: 2,
        labelFor: (i) => String(i),
        spanMm: (7 / 16) * MM_PER_INCH,
      };
    case 'analog-0001in':
      return {
        mode: 'in-0001',
        divisions: 25,
        tickStepMm: 0.049 * MM_PER_INCH, // extended 25 div = 1.225" (49 * 0.025")
        majorEvery: 5,
        labelFor: (i) => String(i),
        spanMm: 25 * 0.049 * MM_PER_INCH,
      };
    case 'analog-005':
    default:
      return {
        mode: 'mm-005',
        divisions: 20,
        tickStepMm: 39 / 20, // extended 20 div = 39 mm (1.95 mm/div)
        majorEvery: 2,
        labelFor: (i) => (i === 20 ? '0' : String(i / 2)),
        spanMm: 39,
      };
  }
}

export function CaliperInstrument(props: InstrumentRenderProps) {
  if (props.variant.id === 'analog-005') {
    return <Caliper005PrecisionView {...props} />;
  }
  return <CaliperStandardInstrument {...props} />;
}

function CaliperStandardInstrument({
  variant,
  state,
  reading,
  workpiece,
  hideAnswerHints,
  onStateChange,
}: InstrumentRenderProps) {
  const uid = useId().replace(/:/g, '');
  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startClientX: number;
    startRaw: number;
  } | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [loupeScanFrac, setLoupeScanFrac] = useState(0.4);

  const isDigital = variant.technology === 'digital';
  const isInchVernier =
    variant.id === 'analog-1-128' || variant.id === 'analog-0001in';
  const vernier = getVernierGeometry(variant.id);

  const clampedRaw = clamp(state.rawValue, variant.min, variant.max);

  // Parallax visual displacement (mm) between vernier scale and main beam
  const parallaxMm = (() => {
    if (isDigital || Math.abs(state.parallaxAngleDeg) < 0.05) return 0;
    const engineDiff = reading.canonicalApparentValue - reading.canonicalTrueValue;
    if (Math.abs(engineDiff) > 1e-6) return engineDiff;
    return Math.tan((state.parallaxAngleDeg * Math.PI) / 180) * 0.45;
  })();

  const apparentMm = clamp(clampedRaw + parallaxMm, variant.min, variant.max);

  const jawOffsetPx = clampedRaw * PX_PER_MM;
  const sliderX = JAW_ZERO_X + jawOffsetPx;
  const visualVernierZeroX = JAW_ZERO_X + apparentMm * PX_PER_MM;

  // Virtual workpiece dimension clamped against the fixed external jaw
  const workpieceActualMm = clamp(
    workpiece.nominal + workpiece.baseDeviation,
    4,
    variant.max - 2
  );
  const workpieceWidthPx = workpieceActualMm * PX_PER_MM;
  const isTouchingWorkpiece =
    Math.abs(clampedRaw - workpieceActualMm) <=
    Math.max(variant.canonicalStep * 1.5, 0.15);

  // Extended right beam margin so 150 / mm and 6" / in NEVER overlap
  const beamEndX = 852;
  const depthRodEndX = Math.min(VIEW_W - 14, beamEndX + 14 + jawOffsetPx * 0.14);

  // Slider geometry sized to comfortably enclose the active vernier or digital housing
  const sliderWidthPx = isDigital
    ? 228
    : Math.max(156, vernier.spanMm * PX_PER_MM + 46);

  const clientDeltaToMm = (deltaClientX: number): number => {
    const svg = svgRef.current;
    if (!svg) return deltaClientX / PX_PER_MM;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0) return deltaClientX / PX_PER_MM;
    const svgUnitsPerClientPx = VIEW_W / rect.width;
    return (deltaClientX * svgUnitsPerClientPx) / PX_PER_MM;
  };

  const handlePointerDown = (e: React.PointerEvent<SVGGElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startRaw: clampedRaw,
    };
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGGElement>) => {
    if (!dragRef.current || dragRef.current.pointerId !== e.pointerId) return;
    const deltaMm = clientDeltaToMm(e.clientX - dragRef.current.startClientX);
    const next = clamp(
      quantizeToResolution(
        dragRef.current.startRaw + deltaMm,
        variant.canonicalStep
      ),
      variant.min,
      variant.max
    );
    if (Math.abs(next - state.rawValue) > 1e-7) {
      onStateChange({ rawValue: next });
    }
  };

  const handlePointerUp = (e: React.PointerEvent<SVGGElement>) => {
    if (dragRef.current && dragRef.current.pointerId === e.pointerId) {
      e.currentTarget.releasePointerCapture(e.pointerId);
      dragRef.current = null;
      setIsDragging(false);
    }
  };

  const handleWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    const dir = e.deltaY < 0 ? 1 : -1;
    const mult = e.shiftKey ? 10 : 1;
    const next = clamp(
      quantizeToResolution(
        clampedRaw + dir * variant.canonicalStep * mult,
        variant.canonicalStep
      ),
      variant.min,
      variant.max
    );
    onStateChange({ rawValue: next });
  };

  // Digital LCD actions
  const togglePower = (e: React.MouseEvent) => {
    e.stopPropagation();
    onStateChange({ isPoweredOn: !state.isPoweredOn });
  };

  const handleZero = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!state.isPoweredOn) return;
    const isAlreadyZeroed =
      state.zeroOffset !== 0 && Math.abs(state.zeroOffset - clampedRaw) < 1e-5;
    onStateChange({ zeroOffset: isAlreadyZeroed ? 0 : clampedRaw });
  };

  const handleUnitToggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!state.isPoweredOn) return;
    const nextUnit = state.unit === 'mm' ? 'in' : 'mm';
    onStateChange({ unit: nextUnit });
  };

  const handleHoldToggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!state.isPoweredOn) return;
    onStateChange({
      isHeld: !state.isHeld,
      heldValue: !state.isHeld ? reading.canonicalApparentValue : null,
    });
  };

  // Digital LCD formatted string
  const lcdDisplayText = (() => {
    if (!state.isPoweredOn) return '';
    if (state.unit === 'in') {
      return formatBrazilianNumber(reading.apparentValue, 4);
    }
    return formatBrazilianNumber(reading.apparentValue, 2);
  })();

  // Precompute main scale ticks (metric lower 0..150 mm, inch upper 0..6")
  const metricTicks = [];
  for (let mm = 0; mm <= 150; mm++) {
    const x = JAW_ZERO_X + mm * PX_PER_MM;
    const isMajor = mm % 10 === 0;
    const isHalf = mm % 5 === 0 && !isMajor;
    metricTicks.push({ mm, x, isMajor, isHalf });
  }

  const inchTicks = [];
  if (variant.id === 'analog-0001in') {
    for (let i = 0; i <= 240; i++) {
      const inches = i * 0.025;
      const x = JAW_ZERO_X + inches * MM_PER_INCH * PX_PER_MM;
      const isWhole = i % 40 === 0;
      const isTenth = i % 4 === 0 && !isWhole;
      inchTicks.push({
        i,
        x,
        isWhole,
        isTenth,
        label: isWhole ? `${i / 40}"` : isTenth ? `${(i % 40) / 4}` : '',
      });
    }
  } else {
    for (let i = 0; i <= 96; i++) {
      const inches = i / 16;
      const x = JAW_ZERO_X + inches * MM_PER_INCH * PX_PER_MM;
      const isWhole = i % 16 === 0;
      const isHalf = i % 8 === 0 && !isWhole;
      const isQuarter = i % 4 === 0 && !isWhole && !isHalf;
      inchTicks.push({
        i,
        x,
        isWhole,
        isTenth: isHalf || isQuarter,
        label: isWhole ? `${i / 16}"` : '',
      });
    }
  }

  // ==================== BULLETPROOF OPTICAL LOUPE ENGINE ====================
  const alignedIndex = clamp(reading.breakdown.vernierIndex ?? 0, 0, vernier.divisions);
  const loupeBox = { x: 100, y: 204, w: 780, h: 206 };
  const innerX = loupeBox.x + 10;
  const innerY = loupeBox.y + 30;
  const innerW = loupeBox.w - 20; // 760 px
  const innerH = loupeBox.h - 40; // 166 px

  const vernierViewport = computeVernierLoupeViewport({
    zeroPos: apparentMm,
    vernierSpan: vernier.spanMm,
    vernierDivisions: vernier.divisions,
    alignedIndex,
    viewportPx: innerW,
    minPxPerVernierTick: vernier.divisions === 50 ? 20 : 12,
    marginUnits: vernier.mode === 'in-128' ? 2.5 : 3.5,
    manualFocusFraction: loupeScanFrac,
    hideCoincidenceFocus: hideAnswerHints,
  });

  const digitalViewport = computeLinearScaleLoupeViewport({
    targetUnit: clampedRaw,
    halfSpanUnits: 12,
    scaleMin: variant.min,
    scaleMax: variant.max,
    viewportPx: innerW,
  });

  // Exact main-scale integer/subdivision position immediately before vernier 0
  const mainTickMm = (() => {
    if (vernier.mode === 'in-128' || vernier.mode === 'in-0001') {
      return reading.breakdown.mainScale * MM_PER_INCH;
    }
    return reading.breakdown.mainScale;
  })();

  const mainTickLabel = (() => {
    if (vernier.mode === 'in-128') {
      return formatFractionalInch(reading.breakdown.mainScale);
    }
    if (vernier.mode === 'in-0001') {
      return `${formatBrazilianNumber(reading.breakdown.mainScale, 3)}"`;
    }
    return `${reading.breakdown.mainScale} mm`;
  })();

  const vernierContributionLabel = (() => {
    if (vernier.mode === 'in-128') {
      return `${alignedIndex}/128"`;
    }
    if (vernier.mode === 'in-0001') {
      return `${formatBrazilianNumber(alignedIndex * 0.001, 3)}"`;
    }
    return `${formatBrazilianNumber(alignedIndex * variant.resolution, 2)} mm`;
  })();

  const showParallaxBanner = Math.abs(state.parallaxAngleDeg) > 0.5 && !isDigital;

  /**
   * Renders one optical loupe pane (either the full single panoramic window or one side of the dual loupe).
   */
  const renderVernierLoupePane = (opts: {
    pane: LoupeWindowSpec;
    paneX: number;
    paneY: number;
    paneW: number;
    paneH: number;
    clipId: string;
    showZeroHighlight: boolean;
    showCoincidenceHighlight: boolean;
    paneTitle?: string;
    paneAccent?: string;
    keyPrefix: string;
  }) => {
    const {
      pane,
      paneX,
      paneY,
      paneW,
      paneH,
      clipId,
      showZeroHighlight,
      showCoincidenceHighlight,
      paneTitle,
      paneAccent,
      keyPrefix,
    } = opts;

    const headerOffset = paneTitle ? 18 : 0;
    const scaleTopY = paneY + headerOffset;
    const scaleH = paneH - headerOffset;
    const seamY = scaleTopY + Math.round(scaleH * 0.5);
    const toX = (mmVal: number) => paneX + pane.unitToPx(mmVal);

    const mainTickX = toX(mainTickMm);
    const zeroTickX = toX(apparentMm);
    const coincTickX = toX(vernierViewport.coincidentUnit);

    return (
      <g>
        {paneTitle && (
          <g>
            <rect
              x={paneX}
              y={paneY}
              width={paneW}
              height={18}
              fill="#1E293B"
            />
            <circle cx={paneX + 9} cy={paneY + 9} r="3" fill={paneAccent ?? '#D95D00'} />
            <text
              x={paneX + 17}
              y={paneY + 12.5}
              fill="#E2E8F0"
              fontSize="8.5"
              fontWeight="700"
              letterSpacing="0.06em"
              fontFamily="ui-monospace, monospace"
            >
              {paneTitle}
            </text>
          </g>
        )}

        <g clipPath={`url(#${clipId})`}>
          {/* Main beam stainless upper half */}
          <rect
            x={paneX}
            y={scaleTopY}
            width={paneW}
            height={seamY - scaleTopY}
            fill={`url(#${uid}-steel-v)`}
          />
          {/* Beveled vernier plate lower half */}
          <rect
            x={paneX}
            y={seamY}
            width={paneW}
            height={paneY + paneH - seamY}
            fill="#F8FAFC"
          />
          {/* Subtle chamfer highlight directly below seam */}
          <rect
            x={paneX}
            y={seamY}
            width={paneW}
            height="5"
            fill="#CBD5E1"
            opacity="0.55"
          />
          {/* Interface seam line */}
          <line
            x1={paneX}
            y1={seamY}
            x2={paneX + paneW}
            y2={seamY}
            stroke="#334155"
            strokeWidth="1.6"
          />

          {/* Pedagogical Amber Band on exact main-scale integer mark before vernier 0 */}
          {!hideAnswerHints &&
            showZeroHighlight &&
            mainTickX >= paneX + 4 &&
            mainTickX <= paneX + paneW - 4 && (
              <g>
                <rect
                  x={mainTickX - 5}
                  y={scaleTopY + 2}
                  width="10"
                  height={seamY - scaleTopY - 2}
                  fill="#F59E0B"
                  opacity="0.22"
                />
                <line
                  x1={mainTickX}
                  y1={scaleTopY + 18}
                  x2={mainTickX}
                  y2={seamY}
                  stroke="#D97706"
                  strokeWidth="2.4"
                />
              </g>
            )}

          {/* Pedagogical Emerald Crosshair through exact coincident tick */}
          {!hideAnswerHints &&
            showCoincidenceHighlight &&
            coincTickX >= paneX + 4 &&
            coincTickX <= paneX + paneW - 4 && (
              <g>
                <rect
                  x={coincTickX - 5}
                  y={scaleTopY + 2}
                  width="10"
                  height={scaleH - 4}
                  fill="#10B981"
                  opacity="0.2"
                />
                <line
                  x1={coincTickX}
                  y1={scaleTopY + 2}
                  x2={coincTickX}
                  y2={paneY + paneH - 2}
                  stroke="#15803D"
                  strokeWidth="2"
                  strokeDasharray="3 2"
                />
              </g>
            )}

          {/* Magnified Main Scale Ticks */}
          {!isInchVernier
            ? Array.from({ length: 155 }).map((_, mm) => {
                const tx = toX(mm);
                if (tx < paneX - 8 || tx > paneX + paneW + 8) return null;
                const isMajor = mm % 10 === 0;
                const isHalf = mm % 5 === 0 && !isMajor;
                const len = isMajor ? 30 : isHalf ? 22 : 14;
                const isMainHighlight =
                  !hideAnswerHints &&
                  showZeroHighlight &&
                  mm === reading.breakdown.mainScale;
                return (
                  <g key={`${keyPrefix}-mm-${mm}`}>
                    <line
                      x1={tx}
                      y1={seamY}
                      x2={tx}
                      y2={seamY - len}
                      stroke={isMainHighlight ? '#B45309' : '#0F172A'}
                      strokeWidth={
                        isMainHighlight ? 2.4 : isMajor ? 1.8 : isHalf ? 1.3 : 1
                      }
                    />
                    {(isMajor || (pane.pxPerUnit >= 22 && isHalf)) && (
                      <text
                        x={tx}
                        y={seamY - 34}
                        textAnchor="middle"
                        fill={isMainHighlight ? '#B45309' : '#0F172A'}
                        fontSize={isMajor ? '11.5' : '9.5'}
                        fontWeight="700"
                        fontFamily="ui-monospace, monospace"
                      >
                        {mm}
                      </text>
                    )}
                  </g>
                );
              })
            : variant.id === 'analog-0001in'
              ? Array.from({ length: 241 }).map((_, i) => {
                  const mmVal = i * 0.025 * MM_PER_INCH;
                  const tx = toX(mmVal);
                  if (tx < paneX - 8 || tx > paneX + paneW + 8) return null;
                  const isWhole = i % 40 === 0;
                  const isTenth = i % 4 === 0 && !isWhole;
                  const len = isWhole ? 32 : isTenth ? 23 : 14;
                  const isMainHighlight =
                    !hideAnswerHints &&
                    showZeroHighlight &&
                    Math.abs(mmVal - mainTickMm) < 0.02;
                  return (
                    <g key={`${keyPrefix}-in001-${i}`}>
                      <line
                        x1={tx}
                        y1={seamY}
                        x2={tx}
                        y2={seamY - len}
                        stroke={isMainHighlight ? '#B45309' : '#0F172A'}
                        strokeWidth={
                          isMainHighlight ? 2.3 : isWhole ? 1.9 : isTenth ? 1.35 : 0.95
                        }
                      />
                      {(isWhole || isTenth) && (
                        <text
                          x={tx}
                          y={seamY - 35}
                          textAnchor="middle"
                          fill={isMainHighlight ? '#B45309' : '#0F172A'}
                          fontSize={isWhole ? '11.5' : '9.5'}
                          fontWeight="700"
                          fontFamily="ui-monospace, monospace"
                        >
                          {isWhole ? `${i / 40}"` : `${(i % 40) / 4}`}
                        </text>
                      )}
                    </g>
                  );
                })
              : Array.from({ length: 97 }).map((_, i) => {
                  const mmVal = (i / 16) * MM_PER_INCH;
                  const tx = toX(mmVal);
                  if (tx < paneX - 8 || tx > paneX + paneW + 8) return null;
                  const isWhole = i % 16 === 0;
                  const isHalf = i % 8 === 0 && !isWhole;
                  const isQuarter = i % 4 === 0 && !isWhole && !isHalf;
                  const len = isWhole ? 32 : isHalf ? 25 : isQuarter ? 19 : 13;
                  const isMainHighlight =
                    !hideAnswerHints &&
                    showZeroHighlight &&
                    Math.abs(mmVal - mainTickMm) < 0.02;
                  return (
                    <g key={`${keyPrefix}-in128-${i}`}>
                      <line
                        x1={tx}
                        y1={seamY}
                        x2={tx}
                        y2={seamY - len}
                        stroke={isMainHighlight ? '#B45309' : '#0F172A'}
                        strokeWidth={
                          isMainHighlight ? 2.4 : isWhole ? 1.9 : isHalf ? 1.4 : 1
                        }
                      />
                      {(isWhole || isHalf || isQuarter) && (
                        <text
                          x={tx}
                          y={seamY - 35}
                          textAnchor="middle"
                          fill={isMainHighlight ? '#B45309' : '#0F172A'}
                          fontSize={isWhole ? '11.5' : isHalf ? '10' : '8.5'}
                          fontWeight="700"
                          fontFamily="ui-monospace, monospace"
                        >
                          {isWhole
                            ? `${i / 16}"`
                            : isHalf
                              ? `${Math.floor(i / 16)}½`
                              : `${(i % 16) / 4}/4`}
                        </text>
                      )}
                    </g>
                  );
                })}

          {/* Magnified Vernier Scale Ticks */}
          {Array.from({ length: vernier.divisions + 1 }).map((_, idx) => {
            const mmVal = apparentMm + idx * vernier.tickStepMm;
            const tx = toX(mmVal);
            if (tx < paneX - 8 || tx > paneX + paneW + 8) return null;
            const isMajor = idx % vernier.majorEvery === 0;
            const isAlignedHint =
              !hideAnswerHints &&
              showCoincidenceHighlight &&
              idx === alignedIndex;
            const isZeroTick = idx === 0;
            const len = isMajor ? 28 : 17;

            return (
              <g key={`${keyPrefix}-v-${idx}`}>
                <line
                  x1={tx}
                  y1={seamY}
                  x2={tx}
                  y2={seamY + len}
                  stroke={
                    isAlignedHint
                      ? '#15803D'
                      : isZeroTick
                        ? '#D95D00'
                        : '#0F172A'
                  }
                  strokeWidth={
                    isAlignedHint || isZeroTick ? 2.2 : isMajor ? 1.45 : 1
                  }
                />
                {isMajor && (
                  <text
                    x={tx}
                    y={seamY + 42}
                    textAnchor="middle"
                    fill={
                      isAlignedHint
                        ? '#15803D'
                        : isZeroTick
                          ? '#D95D00'
                          : '#0F172A'
                    }
                    fontSize={vernier.divisions === 50 ? '10.5' : '11.5'}
                    fontWeight="700"
                    fontFamily="ui-monospace, monospace"
                  >
                    {vernier.labelFor(idx)}
                  </text>
                )}
              </g>
            );
          })}

          {/* Amber Callout Pill for Integer Main-Scale Tick before Vernier 0 */}
          {!hideAnswerHints &&
            showZeroHighlight &&
            mainTickX >= paneX + 10 &&
            mainTickX <= paneX + paneW - 10 && (
              <g
                transform={`translate(${clamp(
                  mainTickX,
                  paneX + 42,
                  paneX + paneW - 42
                )}, ${scaleTopY + 12})`}
              >
                <rect
                  x="-36"
                  y="-9"
                  width="72"
                  height="16"
                  rx="8"
                  fill="#FEF3C7"
                  stroke="#D97706"
                  strokeWidth="1.2"
                />
                <text
                  x="0"
                  y="2.5"
                  textAnchor="middle"
                  fill="#92400E"
                  fontSize="9"
                  fontWeight="700"
                  fontFamily="ui-monospace, monospace"
                >
                  FIXA: {mainTickLabel}
                </text>
              </g>
            )}

          {/* Subtle "0" Vernier Pointer Arrow */}
          {zeroTickX >= paneX + 6 && zeroTickX <= paneX + paneW - 6 && (
            <polygon
              points={`${zeroTickX - 4.5},${seamY + 54} ${zeroTickX + 4.5},${seamY + 54} ${zeroTickX},${seamY + 46}`}
              fill="#D95D00"
            />
          )}

          {/* Emerald Coincidence Tag inside pane bottom */}
          {!hideAnswerHints &&
            showCoincidenceHighlight &&
            coincTickX >= paneX + 8 &&
            coincTickX <= paneX + paneW - 8 && (
              <g
                transform={`translate(${clamp(
                  coincTickX,
                  paneX + 54,
                  paneX + paneW - 54
                )}, ${paneY + paneH - 13})`}
              >
                <rect
                  x="-48"
                  y="-8"
                  width="96"
                  height="16"
                  rx="8"
                  fill="#DCFCE7"
                  stroke="#15803D"
                  strokeWidth="1.2"
                />
                <text
                  x="0"
                  y="3"
                  textAnchor="middle"
                  fill="#15803D"
                  fontSize="8.8"
                  fontWeight="700"
                  fontFamily="ui-monospace, monospace"
                >
                  TRAÇO {alignedIndex} (+{vernierContributionLabel})
                </text>
              </g>
            )}
        </g>

        {/* Crisp pane frame border */}
        <rect
          x={paneX}
          y={paneY}
          width={paneW}
          height={paneH}
          rx="5"
          fill="none"
          stroke="#475569"
          strokeWidth="1.2"
        />
      </g>
    );
  };

  return (
    <div className="relative w-full select-none">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        onWheel={handleWheel}
        className="w-full h-auto rounded-xl bg-slate-100 border border-slate-300 shadow-inner"
        role="img"
        aria-label={`Simulador de Paquímetro Universal - ${variant.label}`}
      >
        <defs>
          {/* Satin-Chrome DIN 862 Stainless Steel Gradients */}
          <linearGradient id={`${uid}-steel-v`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#F8FAFC" />
            <stop offset="18%" stopColor="#E2E8F0" />
            <stop offset="52%" stopColor="#CBD5E1" />
            <stop offset="86%" stopColor="#94A3B8" />
            <stop offset="100%" stopColor="#CBD5E1" />
          </linearGradient>

          <linearGradient id={`${uid}-steel-h`} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#94A3B8" />
            <stop offset="28%" stopColor="#E2E8F0" />
            <stop offset="68%" stopColor="#CBD5E1" />
            <stop offset="100%" stopColor="#94A3B8" />
          </linearGradient>

          <linearGradient id={`${uid}-bevel-down`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#F1F5F9" />
            <stop offset="35%" stopColor="#CBD5E1" />
            <stop offset="100%" stopColor="#94A3B8" />
          </linearGradient>

          <linearGradient id={`${uid}-bevel-up`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#94A3B8" />
            <stop offset="65%" stopColor="#CBD5E1" />
            <stop offset="100%" stopColor="#F1F5F9" />
          </linearGradient>

          <linearGradient id={`${uid}-steel-dark`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#CBD5E1" />
            <stop offset="50%" stopColor="#94A3B8" />
            <stop offset="100%" stopColor="#64748B" />
          </linearGradient>

          <linearGradient id={`${uid}-brass`} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#B45309" />
            <stop offset="45%" stopColor="#FCD34D" />
            <stop offset="100%" stopColor="#92400E" />
          </linearGradient>

          <linearGradient id={`${uid}-housing`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#334155" />
            <stop offset="45%" stopColor="#1E293B" />
            <stop offset="100%" stopColor="#0F172A" />
          </linearGradient>

          <linearGradient id={`${uid}-workpiece`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#FDE68A" />
            <stop offset="35%" stopColor="#D97706" />
            <stop offset="75%" stopColor="#B45309" />
            <stop offset="100%" stopColor="#78350F" />
          </linearGradient>

          <pattern
            id={`${uid}-knurl`}
            width="4"
            height="4"
            patternUnits="userSpaceOnUse"
          >
            <rect width="4" height="4" fill="#64748B" />
            <path d="M0 0 L4 4 M4 0 L0 4" stroke="#1E293B" strokeWidth="0.9" />
          </pattern>

          <clipPath id={`${uid}-loupe-single`}>
            <rect x={innerX} y={innerY} width={innerW} height={innerH} rx="5" />
          </clipPath>

          {vernierViewport.mode === 'dual' && vernierViewport.dual && (
            <>
              <clipPath id={`${uid}-loupe-dual-l`}>
                <rect
                  x={innerX}
                  y={innerY + 18}
                  width={vernierViewport.dual.zeroPane.viewportPx}
                  height={innerH - 18}
                  rx="4"
                />
              </clipPath>
              <clipPath id={`${uid}-loupe-dual-r`}>
                <rect
                  x={innerX + vernierViewport.dual.zeroPane.viewportPx + 14}
                  y={innerY + 18}
                  width={vernierViewport.dual.coincidencePane.viewportPx}
                  height={innerH - 18}
                  rx="4"
                />
              </clipPath>
            </>
          )}

          <filter id={`${uid}-shadow`} x="-10%" y="-10%" width="125%" height="125%">
            <feDropShadow
              dx="0"
              dy="3"
              stdDeviation="3"
              floodColor="#0F172A"
              floodOpacity="0.18"
            />
          </filter>
        </defs>

        {/* Clean Lab Workbench Backdrop Grid */}
        <rect x="0" y="0" width={VIEW_W} height={VIEW_H} fill="#F8FAFC" />
        <g opacity="0.32">
          {Array.from({ length: 24 }).map((_, i) => (
            <line
              key={`gv-${i}`}
              x1={i * 42}
              y1="0"
              x2={i * 42}
              y2={VIEW_H}
              stroke="#CBD5E1"
              strokeWidth="0.7"
            />
          ))}
          {Array.from({ length: 11 }).map((_, i) => (
            <line
              key={`gh-${i}`}
              x1="0"
              y1={i * 40}
              x2={VIEW_W}
              y2={i * 40}
              stroke="#CBD5E1"
              strokeWidth="0.7"
            />
          ))}
        </g>

        {/* Top status strip */}
        <g transform="translate(18, 16)">
          <text
            x="0"
            y="11"
            fill="#334155"
            fontSize="11"
            fontWeight="700"
            letterSpacing="0.06em"
            fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
          >
            PAQUÍMETRO UNIVERSAL DIN 862 • {variant.shortLabel.toUpperCase()}
          </text>
          <text
            x="0"
            y="25"
            fill="#64748B"
            fontSize="10"
            fontFamily="ui-sans-serif, system-ui, sans-serif"
          >
            Arraste o cursor ou role o scroll para ajustar a abertura
          </text>
          {showParallaxBanner && (
            <g transform="translate(500, 1)">
              <rect
                x="0"
                y="0"
                width="210"
                height="20"
                rx="4"
                fill="#FEF3C7"
                stroke="#B45309"
                strokeWidth="1"
              />
              <text
                x="105"
                y="13.5"
                textAnchor="middle"
                fill="#92400E"
                fontSize="10"
                fontWeight="700"
                fontFamily="ui-monospace, monospace"
              >
                PARALAXE ATIVA: {state.parallaxAngleDeg > 0 ? '+' : ''}
                {state.parallaxAngleDeg.toFixed(0)}°
              </text>
            </g>
          )}
        </g>

        {/* ==================== DEPTH ROD (HASTE DE PROFUNDIDADE) ==================== */}
        <g>
          <rect
            x={beamEndX - 18}
            y={BEAM_Y + BEAM_H / 2 - 4}
            width={Math.max(16, depthRodEndX - (beamEndX - 18))}
            height="8"
            rx="1"
            fill={`url(#${uid}-steel-dark)`}
            stroke="#475569"
            strokeWidth="1"
          />
          <line
            x1={beamEndX}
            y1={BEAM_Y + BEAM_H / 2 - 1.5}
            x2={depthRodEndX - 6}
            y2={BEAM_Y + BEAM_H / 2 - 1.5}
            stroke="#F8FAFC"
            strokeWidth="0.9"
            opacity="0.7"
          />
          {/* Step notch at end of depth rod */}
          <rect
            x={depthRodEndX - 5}
            y={BEAM_Y + BEAM_H / 2 - 2}
            width="5"
            height="4"
            fill="#0F172A"
          />
        </g>

        {/* ==================== VIRTUAL WORKPIECE (CLAMPED BETWEEN JAWS) ==================== */}
        {!state.magnifierOpen && (
          <g>
            <rect
              x={JAW_ZERO_X + 0.5}
              y={236}
              width={Math.max(10, workpieceWidthPx - 1)}
              height={58}
              rx="3"
              fill={`url(#${uid}-workpiece)`}
              stroke={isTouchingWorkpiece ? '#15803D' : '#92400E'}
              strokeWidth={isTouchingWorkpiece ? '2' : '1.2'}
            />
            <line
              x1={JAW_ZERO_X + 4}
              y1={246}
              x2={JAW_ZERO_X + workpieceWidthPx - 4}
              y2={246}
              stroke="#FEF3C7"
              strokeWidth="1.6"
              opacity="0.65"
            />
            <line
              x1={JAW_ZERO_X + 4}
              y1={284}
              x2={JAW_ZERO_X + workpieceWidthPx - 4}
              y2={284}
              stroke="#451A03"
              strokeWidth="1.2"
              opacity="0.45"
            />
            <text
              x={JAW_ZERO_X + workpieceWidthPx / 2}
              y={269}
              textAnchor="middle"
              fill="#FFFBEB"
              fontSize="10"
              fontWeight="700"
              fontFamily="ui-monospace, monospace"
            >
              {workpieceWidthPx > 54
                ? hideAnswerHints
                  ? 'PEÇA'
                  : `${formatBrazilianNumber(workpieceActualMm, 2)} mm`
                : '•'}
            </text>
            {isTouchingWorkpiece && (
              <g transform={`translate(${JAW_ZERO_X + workpieceWidthPx / 2}, 312)`}>
                <rect
                  x="-54"
                  y="-11"
                  width="108"
                  height="18"
                  rx="9"
                  fill="#DCFCE7"
                  stroke="#15803D"
                  strokeWidth="1"
                />
                <text
                  x="0"
                  y="1.5"
                  textAnchor="middle"
                  fill="#15803D"
                  fontSize="9.5"
                  fontWeight="700"
                >
                  CONTATO NA PEÇA
                </text>
              </g>
            )}
          </g>
        )}

        {/* ==================== INTEGRATED FIXED MONOBLOCK BEAM & JAWS ==================== */}
        <g filter={`url(#${uid}-shadow)`}>
          {/* Single unified DIN 862 stainless-steel fixed jaw + internal ear + main beam */}
          <path
            d={`M ${JAW_ZERO_X} 54
                L ${JAW_ZERO_X - 6} 54
                L ${JAW_ZERO_X - 11} 72
                L ${JAW_ZERO_X - 31} 102
                L ${JAW_ZERO_X - 42} ${BEAM_Y}
                L ${JAW_ZERO_X - 46} ${BEAM_Y + 4}
                L ${JAW_ZERO_X - 46} 238
                Q ${JAW_ZERO_X - 44} 292 ${JAW_ZERO_X - 14} 316
                L ${JAW_ZERO_X} 316
                L ${JAW_ZERO_X} ${BEAM_Y + BEAM_H}
                L ${beamEndX - 3} ${BEAM_Y + BEAM_H}
                L ${beamEndX} ${BEAM_Y + BEAM_H - 3}
                L ${beamEndX} ${BEAM_Y + 3}
                L ${beamEndX - 3} ${BEAM_Y}
                L ${JAW_ZERO_X} ${BEAM_Y}
                Z`}
            fill={`url(#${uid}-steel-v)`}
            stroke="#475569"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />

          {/* Subtle satin bevel highlights along fixed internal ear & external jaw */}
          <path
            d={`M ${JAW_ZERO_X - 6} 58 L ${JAW_ZERO_X - 27} 104 L ${JAW_ZERO_X - 36} ${BEAM_Y}`}
            fill="none"
            stroke="#F8FAFC"
            strokeWidth="1.2"
            opacity="0.75"
          />
          <path
            d={`M ${JAW_ZERO_X - 42} ${BEAM_Y + BEAM_H + 4} L ${JAW_ZERO_X - 42} 238 Q ${JAW_ZERO_X - 40} 286 ${JAW_ZERO_X - 14} 312`}
            fill="none"
            stroke="#F8FAFC"
            strokeWidth="1.3"
            opacity="0.65"
          />
          {/* Step relief groove on fixed jaw head */}
          <line
            x1={JAW_ZERO_X - 38}
            y1={BEAM_Y + BEAM_H}
            x2={JAW_ZERO_X}
            y2={BEAM_Y + BEAM_H}
            stroke="#94A3B8"
            strokeWidth="1"
          />
          {/* Hardened ground knife-edge measuring faces */}
          <line
            x1={JAW_ZERO_X - 0.8}
            y1={55}
            x2={JAW_ZERO_X - 0.8}
            y2={BEAM_Y - 2}
            stroke="#0F172A"
            strokeWidth="1.5"
          />
          <line
            x1={JAW_ZERO_X - 0.8}
            y1={BEAM_Y + BEAM_H + 6}
            x2={JAW_ZERO_X - 0.8}
            y2={315}
            stroke="#0F172A"
            strokeWidth="1.7"
          />

          {/* Recessed central brushed track on main beam */}
          <rect
            x={JAW_ZERO_X - 6}
            y={BEAM_Y + 21}
            width={beamEndX - JAW_ZERO_X - 6}
            height="12"
            fill="#CBD5E1"
            opacity="0.52"
          />
          <line
            x1={JAW_ZERO_X - 6}
            y1={BEAM_Y + 21}
            x2={beamEndX - 12}
            y2={BEAM_Y + 21}
            stroke="#94A3B8"
            strokeWidth="0.7"
          />
          <line
            x1={JAW_ZERO_X - 6}
            y1={BEAM_Y + 33}
            x2={beamEndX - 12}
            y2={BEAM_Y + 33}
            stroke="#F8FAFC"
            strokeWidth="0.7"
          />
        </g>

        {/* ==================== MAIN SCALE GRADUATIONS (LASER-ETCHED #0F172A) ==================== */}
        <g>
          {/* Lower Scale: Millimeters (0..150 mm) */}
          {metricTicks.map((t) => {
            const len = t.isMajor ? 15 : t.isHalf ? 11 : 7;
            const opacity = isInchVernier ? 0.35 : 1;
            return (
              <g key={`mm-${t.mm}`} opacity={opacity}>
                <line
                  x1={t.x}
                  y1={BEAM_Y + BEAM_H}
                  x2={t.x}
                  y2={BEAM_Y + BEAM_H - len}
                  stroke="#0F172A"
                  strokeWidth={t.isMajor ? 1.15 : t.isHalf ? 0.9 : 0.65}
                />
                {t.isMajor && (
                  <text
                    x={t.x}
                    y={BEAM_Y + BEAM_H - 18}
                    textAnchor="middle"
                    fill="#0F172A"
                    fontSize="8.5"
                    fontWeight="700"
                    fontFamily="ui-monospace, monospace"
                  >
                    {t.mm}
                  </text>
                )}
              </g>
            );
          })}
          {/* Dedicated right-margin mm unit label (clearly separated from 150) */}
          <text
            x={beamEndX - 12}
            y={BEAM_Y + BEAM_H - 18}
            textAnchor="end"
            fill="#0F172A"
            fontSize="8"
            fontWeight="700"
            fontFamily="ui-monospace, monospace"
          >
            mm
          </text>

          {/* Upper Scale: Inches (0..6") */}
          {inchTicks.map((t) => {
            if (t.x > beamEndX - 28) return null;
            const len = t.isWhole ? 14 : t.isTenth ? 10 : 6.5;
            const opacity = isInchVernier ? 1 : 0.45;
            return (
              <g key={`in-${t.i}`} opacity={opacity}>
                <line
                  x1={t.x}
                  y1={BEAM_Y}
                  x2={t.x}
                  y2={BEAM_Y + len}
                  stroke="#0F172A"
                  strokeWidth={t.isWhole ? 1.15 : t.isTenth ? 0.85 : 0.6}
                />
                {t.label && (
                  <text
                    x={t.x}
                    y={BEAM_Y + 21}
                    textAnchor="middle"
                    fill="#0F172A"
                    fontSize={t.isWhole ? '8.5' : '6.5'}
                    fontWeight="700"
                    fontFamily="ui-monospace, monospace"
                  >
                    {t.label}
                  </text>
                )}
              </g>
            );
          })}
          {/* Dedicated right-margin in unit label (clearly separated from 6") */}
          <text
            x={beamEndX - 12}
            y={BEAM_Y + 20}
            textAnchor="end"
            fill="#0F172A"
            fontSize="8"
            fontWeight="700"
            fontFamily="ui-monospace, monospace"
          >
            in
          </text>
        </g>

        {/* ==================== INTEGRATED MOVABLE SLIDER + JAWS + VERNIER / LCD ==================== */}
        <g
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className={isDragging ? 'cursor-grabbing' : 'cursor-ew-resize'}
        >
          {/* Top Knurled Locking Screw with Brass/Steel Collar */}
          <g
            transform={`translate(${sliderX + Math.max(68, sliderWidthPx * 0.56)}, ${BEAM_Y - 40})`}
          >
            {/* Threaded collar */}
            <rect
              x="-6"
              y="14"
              width="12"
              height="6"
              rx="1"
              fill={`url(#${uid}-brass)`}
              stroke="#78350F"
              strokeWidth="0.9"
            />
            {/* Steel stem */}
            <rect
              x="-4"
              y="8"
              width="8"
              height="7"
              fill={`url(#${uid}-steel-dark)`}
              stroke="#475569"
              strokeWidth="0.9"
            />
            {/* Knurled cap */}
            <rect
              x="-12"
              y="0"
              width="24"
              height="9"
              rx="2.5"
              fill={`url(#${uid}-knurl)`}
              stroke="#1E293B"
              strokeWidth="1.1"
            />
          </g>

          {/* Ergonomic Knurled Thumb Roller on Lower Right of Slider */}
          <g
            transform={`translate(${sliderX + sliderWidthPx - 20}, ${BEAM_Y + BEAM_H + 22})`}
          >
            {/* Roller shroud bracket */}
            <path
              d="M -16 -6 L 16 -6 L 14 14 Q 0 22 -14 14 Z"
              fill={`url(#${uid}-steel-dark)`}
              stroke="#475569"
              strokeWidth="1.1"
            />
            {/* Knurled thumb wheel */}
            <circle
              cx="0"
              cy="6"
              r="13.5"
              fill={`url(#${uid}-knurl)`}
              stroke="#1E293B"
              strokeWidth="1.4"
            />
            <circle
              cx="0"
              cy="6"
              r="4.5"
              fill="#CBD5E1"
              stroke="#475569"
              strokeWidth="1"
            />
          </g>

          {isDigital ? (
            /* ==================== DIGITAL CALIPER MOVABLE JAWS + HOUSING ==================== */
            <g filter={`url(#${uid}-shadow)`}>
              {/* Integrated movable upper ear & lower external jaw */}
              <path
                d={`M ${sliderX} ${BEAM_Y}
                    L ${sliderX} 54
                    L ${sliderX + 6} 54
                    L ${sliderX + 11} 72
                    L ${sliderX + 31} 102
                    L ${sliderX + 42} ${BEAM_Y} Z`}
                fill={`url(#${uid}-steel-h)`}
                stroke="#475569"
                strokeWidth="1.3"
              />
              <path
                d={`M ${sliderX} ${BEAM_Y + BEAM_H}
                    L ${sliderX} 316
                    L ${sliderX + 14} 316
                    Q ${sliderX + 44} 292 ${sliderX + 46} 238
                    L ${sliderX + 46} ${BEAM_Y + BEAM_H} Z`}
                fill={`url(#${uid}-steel-h)`}
                stroke="#475569"
                strokeWidth="1.3"
              />
              <line
                x1={sliderX + 0.8}
                y1={55}
                x2={sliderX + 0.8}
                y2={BEAM_Y - 2}
                stroke="#0F172A"
                strokeWidth="1.5"
              />
              <line
                x1={sliderX + 0.8}
                y1={BEAM_Y + BEAM_H + 6}
                x2={sliderX + 0.8}
                y2={315}
                stroke="#0F172A"
                strokeWidth="1.7"
              />

              {/* Outer dark composite + stainless digital housing */}
              <rect
                x={sliderX + 2}
                y={BEAM_Y - 20}
                width={sliderWidthPx}
                height={BEAM_H + 46}
                rx="8"
                fill={`url(#${uid}-housing)`}
                stroke="#0F172A"
                strokeWidth="1.6"
              />
              <rect
                x={sliderX + 10}
                y={BEAM_Y - 14}
                width={sliderWidthPx - 16}
                height={BEAM_H + 34}
                rx="5"
                fill="none"
                stroke="#475569"
                strokeWidth="1"
              />

              {/* Olive-Green Industrial LCD Screen */}
              <rect
                x={sliderX + 18}
                y={BEAM_Y - 8}
                width={sliderWidthPx - 32}
                height="46"
                rx="4"
                fill={state.isPoweredOn ? '#C5D4B2' : '#94A189'}
                stroke="#1E293B"
                strokeWidth="2"
              />
              <rect
                x={sliderX + 20}
                y={BEAM_Y - 6}
                width={sliderWidthPx - 36}
                height="42"
                rx="3"
                fill="none"
                stroke="#8A9B76"
                strokeWidth="0.9"
              />

              {state.isPoweredOn ? (
                <>
                  <text
                    x={sliderX + 26}
                    y={BEAM_Y + 4}
                    fill="#182418"
                    fontSize="7.5"
                    fontWeight="700"
                    fontFamily="ui-monospace, monospace"
                    opacity={state.zeroOffset !== 0 ? 1 : 0.2}
                  >
                    INC
                  </text>
                  <text
                    x={sliderX + 50}
                    y={BEAM_Y + 4}
                    fill="#182418"
                    fontSize="7.5"
                    fontWeight="700"
                    fontFamily="ui-monospace, monospace"
                    opacity={state.isHeld ? 1 : 0.2}
                  >
                    HOLD
                  </text>
                  <text
                    x={sliderX + sliderWidthPx - 20}
                    y={BEAM_Y + 4}
                    textAnchor="end"
                    fill="#182418"
                    fontSize="8"
                    fontWeight="700"
                    fontFamily="ui-monospace, monospace"
                  >
                    {state.unit === 'in' ? 'in' : 'mm'}
                  </text>
                  <text
                    x={sliderX + sliderWidthPx - 20}
                    y={BEAM_Y + 31}
                    textAnchor="end"
                    fill="#182418"
                    fontSize="26"
                    fontWeight="700"
                    fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                    style={{ fontVariantNumeric: 'tabular-nums' }}
                  >
                    {lcdDisplayText}
                  </text>
                </>
              ) : (
                <text
                  x={sliderX + sliderWidthPx / 2 + 2}
                  y={BEAM_Y + 20}
                  textAnchor="middle"
                  fill="#475569"
                  fontSize="11"
                  fontWeight="700"
                  letterSpacing="0.14em"
                  fontFamily="ui-monospace, monospace"
                  opacity="0.55"
                >
                  OFF
                </text>
              )}

              {/* Clickable Physical Buttons on Digital Housing */}
              {[
                {
                  label: 'ON/OFF',
                  x: sliderX + 20,
                  fill: state.isPoweredOn ? '#334155' : '#991B1B',
                  stroke: '#94A3B8',
                  onClick: togglePower,
                },
                {
                  label: 'ZERO',
                  x: sliderX + 70,
                  fill: '#D95D00',
                  stroke: '#FDBA74',
                  onClick: handleZero,
                },
                {
                  label: 'mm/in',
                  x: sliderX + 120,
                  fill: '#475569',
                  stroke: '#CBD5E1',
                  onClick: handleUnitToggle,
                },
                {
                  label: 'HOLD',
                  x: sliderX + 170,
                  fill: state.isHeld ? '#B45309' : '#334155',
                  stroke: '#FCD34D',
                  onClick: handleHoldToggle,
                },
              ].map((btn) => (
                <g
                  key={btn.label}
                  onClick={btn.onClick}
                  onPointerDown={(e) => e.stopPropagation()}
                  className="cursor-pointer"
                  transform={`translate(${btn.x}, ${BEAM_Y + 44})`}
                >
                  <rect
                    x="0"
                    y="0"
                    width="44"
                    height="22"
                    rx="4"
                    fill={btn.fill}
                    stroke={btn.stroke}
                    strokeWidth="1"
                  />
                  <text
                    x="22"
                    y="14"
                    textAnchor="middle"
                    fill="#F8FAFC"
                    fontSize="8.5"
                    fontWeight="700"
                    fontFamily="ui-monospace, monospace"
                  >
                    {btn.label}
                  </text>
                </g>
              ))}
            </g>
          ) : (
            /* ==================== DIN 862 INTEGRATED ANALOG MONOBLOCK SLIDER ==================== */
            <g filter={`url(#${uid}-shadow)`}>
              {/* Integrated Upper Movable Internal Ear + Upper Rail (ONE continuous machined contour, NO overlapping bar!) */}
              <path
                d={`M ${sliderX} ${BEAM_Y}
                    L ${sliderX} 54
                    L ${sliderX + 6} 54
                    L ${sliderX + 11} 72
                    L ${sliderX + 31} ${BEAM_Y - 22}
                    L ${sliderX + sliderWidthPx} ${BEAM_Y - 22}
                    L ${sliderX + sliderWidthPx} ${BEAM_Y}
                    Z`}
                fill={`url(#${uid}-bevel-up)`}
                stroke="#475569"
                strokeWidth="1.3"
                strokeLinejoin="round"
              />
              {/* Upper chamfered bevel strip flush with inch scale */}
              <rect
                x={sliderX + 1}
                y={BEAM_Y - 7}
                width={sliderWidthPx - 2}
                height="7"
                fill="#F8FAFC"
                opacity="0.55"
              />
              <line
                x1={sliderX}
                y1={BEAM_Y}
                x2={sliderX + sliderWidthPx}
                y2={BEAM_Y}
                stroke="#334155"
                strokeWidth="1.2"
              />

              {/* Integrated Lower Movable External Jaw + Lower Beveled Vernier Plate (ONE continuous machined contour!) */}
              <path
                d={`M ${sliderX} ${BEAM_Y + BEAM_H}
                    L ${sliderX + sliderWidthPx} ${BEAM_Y + BEAM_H}
                    L ${sliderX + sliderWidthPx} ${BEAM_Y + BEAM_H + 28}
                    L ${sliderX + 46} ${BEAM_Y + BEAM_H + 28}
                    L ${sliderX + 46} 238
                    Q ${sliderX + 44} 292 ${sliderX + 14} 316
                    L ${sliderX} 316
                    Z`}
                fill={`url(#${uid}-bevel-down)`}
                stroke="#475569"
                strokeWidth="1.3"
                strokeLinejoin="round"
              />
              {/* Lower chamfered bevel strip flush with millimeter scale */}
              <rect
                x={sliderX + 1}
                y={BEAM_Y + BEAM_H}
                width={sliderWidthPx - 2}
                height="8"
                fill="#F8FAFC"
                opacity="0.6"
              />
              <line
                x1={sliderX}
                y1={BEAM_Y + BEAM_H}
                x2={sliderX + sliderWidthPx}
                y2={BEAM_Y + BEAM_H}
                stroke="#334155"
                strokeWidth="1.2"
              />

              {/* Right Closing Bridge of Reading Window (cleanly outside graduation zone) */}
              <rect
                x={sliderX + sliderWidthPx - 14}
                y={BEAM_Y - 22}
                width="14"
                height={BEAM_H + 50}
                rx="2"
                fill={`url(#${uid}-steel-dark)`}
                stroke="#475569"
                strokeWidth="1.2"
              />

              {/* Hardened ground knife-edge measuring faces on movable jaw & ear */}
              <line
                x1={sliderX + 0.8}
                y1={55}
                x2={sliderX + 0.8}
                y2={BEAM_Y - 2}
                stroke="#0F172A"
                strokeWidth="1.5"
              />
              <line
                x1={sliderX + 0.8}
                y1={BEAM_Y + BEAM_H + 6}
                x2={sliderX + 0.8}
                y2={315}
                stroke="#0F172A"
                strokeWidth="1.7"
              />
              {/* Satin specular edge highlights on movable jaw/ear */}
              <path
                d={`M ${sliderX + 42} ${BEAM_Y + BEAM_H + 28} L ${sliderX + 42} 238 Q ${sliderX + 40} 286 ${sliderX + 14} 312`}
                fill="none"
                stroke="#F8FAFC"
                strokeWidth="1.2"
                opacity="0.6"
              />

              {/* Active Vernier Graduations on chamfered reading edges (projected with parallaxMm) */}
              <g>
                {Array.from({ length: vernier.divisions + 1 }).map((_, idx) => {
                  const tx = visualVernierZeroX + idx * vernier.tickStepMm * PX_PER_MM;
                  const isMajor = idx % vernier.majorEvery === 0;
                  const yBase = isInchVernier ? BEAM_Y : BEAM_Y + BEAM_H;
                  const dir = isInchVernier ? -1 : 1;
                  const len = isMajor ? 11 : 6.5;

                  return (
                    <g key={`v-${idx}`}>
                      <line
                        x1={tx}
                        y1={yBase}
                        x2={tx}
                        y2={yBase + dir * len}
                        stroke={idx === 0 ? '#D95D00' : '#0F172A'}
                        strokeWidth={idx === 0 ? 1.35 : isMajor ? 1.05 : 0.7}
                      />
                      {isMajor && (
                        <text
                          x={tx}
                          y={isInchVernier ? yBase - 12.5 : yBase + 21}
                          textAnchor="middle"
                          fill={idx === 0 ? '#D95D00' : '#0F172A'}
                          fontSize={vernier.divisions === 50 ? '6.5' : '7.5'}
                          fontWeight="700"
                          fontFamily="ui-monospace, monospace"
                        >
                          {vernier.labelFor(idx)}
                        </text>
                      )}
                    </g>
                  );
                })}
                {/* Engraved Resolution Stamp on opposite rail */}
                <text
                  x={sliderX + sliderWidthPx - 20}
                  y={isInchVernier ? BEAM_Y + BEAM_H + 17 : BEAM_Y - 7}
                  textAnchor="end"
                  fill="#334155"
                  fontSize="7.5"
                  fontWeight="700"
                  fontFamily="ui-monospace, monospace"
                >
                  {variant.shortLabel}
                </text>
              </g>
            </g>
          )}
        </g>

        {/* ==================== BULLETPROOF INLINE SVG OPTICAL LOUPE ==================== */}
        {state.magnifierOpen && (
          <g filter={`url(#${uid}-shadow)`}>
            {/* Connector beam from vernier zone to loupe */}
            <line
              x1={clamp(visualVernierZeroX + 18, 120, VIEW_W - 120)}
              y1={isInchVernier ? BEAM_Y : BEAM_Y + BEAM_H + 4}
              x2={loupeBox.x + loupeBox.w / 2}
              y2={loupeBox.y}
              stroke="#D95D00"
              strokeWidth="1.6"
              strokeDasharray="4 3"
            />
            <circle
              cx={clamp(visualVernierZeroX + 18, 120, VIEW_W - 120)}
              cy={isInchVernier ? BEAM_Y : BEAM_Y + BEAM_H}
              r="7"
              fill="none"
              stroke="#D95D00"
              strokeWidth="1.8"
            />

            {/* Loupe Housing */}
            <rect
              x={loupeBox.x}
              y={loupeBox.y}
              width={loupeBox.w}
              height={loupeBox.h}
              rx="10"
              fill="#0F172A"
              stroke="#D95D00"
              strokeWidth="2.2"
            />

            {/* Loupe Top Header Bar */}
            <text
              x={loupeBox.x + 14}
              y={loupeBox.y + 19}
              fill="#F8FAFC"
              fontSize="10"
              fontWeight="700"
              letterSpacing="0.06em"
              fontFamily="ui-monospace, monospace"
            >
              {isDigital
                ? `LUPA ÓPTICA • REFERÊNCIA DA ESCALA (${variant.shortLabel})`
                : vernierViewport.mode === 'dual'
                  ? `LUPA DUPLA SINCRONIZADA • ${variant.shortLabel.toUpperCase()}`
                  : `LUPA ÓPTICA PANORÂMICA • ${variant.shortLabel.toUpperCase()}`}
            </text>

            {/* Parallax warning inside loupe header */}
            {showParallaxBanner && (
              <g transform={`translate(${loupeBox.x + 332}, ${loupeBox.y + 6})`}>
                <rect
                  x="0"
                  y="0"
                  width="148"
                  height="17"
                  rx="4"
                  fill="#FEF3C7"
                  stroke="#D97706"
                  strokeWidth="1"
                />
                <text
                  x="74"
                  y="11.5"
                  textAnchor="middle"
                  fill="#92400E"
                  fontSize="8.8"
                  fontWeight="700"
                  fontFamily="ui-monospace, monospace"
                >
                  PARALAXE {state.parallaxAngleDeg > 0 ? '+' : ''}
                  {state.parallaxAngleDeg.toFixed(0)}°
                </text>
              </g>
            )}

            {/* Right-aligned Pedagogical Reading Summary Badge (ONLY when !hideAnswerHints && !isDigital) */}
            {!hideAnswerHints && !isDigital && (
              <g transform={`translate(${loupeBox.x + loupeBox.w - 14}, ${loupeBox.y + 19})`}>
                <text
                  x="0"
                  y="0"
                  textAnchor="end"
                  fill="#4ADE80"
                  fontSize="9.8"
                  fontWeight="700"
                  fontFamily="ui-monospace, monospace"
                >
                  COINCIDÊNCIA: TRAÇO {alignedIndex} (+{vernierContributionLabel}) • LEITURA:{' '}
                  {reading.formattedApparent}
                </text>
              </g>
            )}

            {/* Loupe Body Content */}
            {isDigital ? (
              <g clipPath={`url(#${uid}-loupe-single)`}>
                <rect
                  x={innerX}
                  y={innerY}
                  width={innerW}
                  height={innerH}
                  fill={`url(#${uid}-steel-v)`}
                />
                <line
                  x1={innerX}
                  y1={innerY + innerH * 0.56}
                  x2={innerX + innerW}
                  y2={innerY + innerH * 0.56}
                  stroke="#334155"
                  strokeWidth="1.5"
                />
                {Array.from({ length: 155 }).map((_, mm) => {
                  const tx = innerX + digitalViewport.unitToPx(mm);
                  if (tx < innerX - 6 || tx > innerX + innerW + 6) return null;
                  const isMajor = mm % 10 === 0;
                  const isHalf = mm % 5 === 0 && !isMajor;
                  const len = isMajor ? 34 : isHalf ? 24 : 15;
                  return (
                    <g key={`dl-${mm}`}>
                      <line
                        x1={tx}
                        y1={innerY + innerH * 0.56}
                        x2={tx}
                        y2={innerY + innerH * 0.56 - len}
                        stroke="#0F172A"
                        strokeWidth={isMajor ? 1.9 : isHalf ? 1.3 : 1}
                      />
                      {isMajor && (
                        <text
                          x={tx}
                          y={innerY + innerH * 0.56 - 40}
                          textAnchor="middle"
                          fill="#0F172A"
                          fontSize="12"
                          fontWeight="700"
                          fontFamily="ui-monospace, monospace"
                        >
                          {mm}
                        </text>
                      )}
                    </g>
                  );
                })}
                {/* Cursor reference line */}
                <line
                  x1={innerX + digitalViewport.targetPx}
                  y1={innerY + 14}
                  x2={innerX + digitalViewport.targetPx}
                  y2={innerY + innerH - 22}
                  stroke="#D95D00"
                  strokeWidth="2.4"
                />
                <text
                  x={innerX + digitalViewport.targetPx}
                  y={innerY + innerH - 8}
                  textAnchor="middle"
                  fill="#D95D00"
                  fontSize="10"
                  fontWeight="700"
                  fontFamily="ui-monospace, monospace"
                >
                  REFERÊNCIA DO CURSOR
                </text>
              </g>
            ) : vernierViewport.mode === 'single' && vernierViewport.single ? (
              renderVernierLoupePane({
                pane: vernierViewport.single,
                paneX: innerX,
                paneY: innerY,
                paneW: innerW,
                paneH: innerH,
                clipId: `${uid}-loupe-single`,
                showZeroHighlight: true,
                showCoincidenceHighlight: true,
                keyPrefix: 'ls',
              })
            ) : vernierViewport.mode === 'dual' && vernierViewport.dual ? (
              <g>
                {/* Visor Esquerdo: Zero do Nônio (mm inteiros) */}
                {renderVernierLoupePane({
                  pane: vernierViewport.dual.zeroPane,
                  paneX: innerX,
                  paneY: innerY,
                  paneW: vernierViewport.dual.zeroPane.viewportPx,
                  paneH: innerH,
                  clipId: `${uid}-loupe-dual-l`,
                  showZeroHighlight: true,
                  showCoincidenceHighlight: false,
                  paneTitle: 'ZERO DO NÔNIO — MM INTEIROS',
                  paneAccent: '#D97706',
                  keyPrefix: 'ldl',
                })}

                {/* Divider between synchronized panes */}
                <line
                  x1={innerX + vernierViewport.dual.zeroPane.viewportPx + 7}
                  y1={innerY + 4}
                  x2={innerX + vernierViewport.dual.zeroPane.viewportPx + 7}
                  y2={innerY + innerH - 4}
                  stroke="#334155"
                  strokeWidth="1.5"
                  strokeDasharray="3 3"
                />

                {/* Visor Direito: Coincidência / Inspeção do Nônio (0,02 mm) */}
                {renderVernierLoupePane({
                  pane: vernierViewport.dual.coincidencePane,
                  paneX: innerX + vernierViewport.dual.zeroPane.viewportPx + 14,
                  paneY: innerY,
                  paneW: vernierViewport.dual.coincidencePane.viewportPx,
                  paneH: innerH,
                  clipId: `${uid}-loupe-dual-r`,
                  showZeroHighlight: false,
                  showCoincidenceHighlight: true,
                  paneTitle: hideAnswerHints
                    ? 'INSPEÇÃO DO NÔNIO — CENTÉSIMOS (USE O CONTROLE ABAIXO)'
                    : 'COINCIDÊNCIA DO NÔNIO — CENTÉSIMOS (0,02 mm)',
                  paneAccent: '#10B981',
                  keyPrefix: 'ldr',
                })}
              </g>
            ) : null}
          </g>
        )}
      </svg>

      {/* Interactive Vernier Scan Slider for Dual Loupe during Graded Exercises (zero answer leakage!) */}
      {state.magnifierOpen &&
        !isDigital &&
        vernierViewport.mode === 'dual' &&
        hideAnswerHints && (
          <div className="mt-2.5 flex flex-wrap items-center gap-3 rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2 text-xs text-slate-700">
            <label
              htmlFor={`${uid}-scan`}
              className="font-mono font-bold text-slate-800 whitespace-nowrap"
            >
              Inspecionar nônio na lupa: 0,00 → 0,98 mm
            </label>
            <input
              id={`${uid}-scan`}
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={loupeScanFrac}
              onChange={(e) => setLoupeScanFrac(Number(e.target.value))}
              className="h-2 flex-1 min-w-[160px] cursor-pointer accent-orange-600"
            />
            <span className="font-mono font-semibold text-orange-700 tabular-nums">
              Zona ~{formatBrazilianNumber(loupeScanFrac * 0.98, 2)} mm
            </span>
          </div>
        )}
    </div>
  );
}
