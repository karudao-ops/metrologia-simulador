'use client';

import React, { useId, useRef, useState } from 'react';
import {
  computeLinearScaleLoupeViewport,
  computeVernierLoupeViewport,
  type LoupeWindowSpec,
} from '@/domain/loupe';
import type { InstrumentRenderProps } from '@/domain/types';
import { clamp, formatBrazilianNumber, quantizeToResolution } from '@/domain/units';

const VIEW_W = 920;
const VIEW_H = 540;

const GRANITE_Y = 472;
const COLUMN_X = 560;
const COLUMN_W = 46;
const PX_PER_MM = 1.32; // 300 mm -> 396 px (y = 472 down to y = 76)

export function HeightGaugeInstrument({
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
    startClientY: number;
    startRaw: number;
  } | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [presetOpen, setPresetOpen] = useState(false);
  const [customPresetInput, setCustomPresetInput] = useState(
    String(state.presetValue || 0)
  );
  const [loupeScanFrac, setLoupeScanFrac] = useState(0.4);

  const isDigital = variant.technology === 'digital';
  const clampedRaw = clamp(state.rawValue, variant.min, variant.max);

  // Parallax vertical shift on analog vernier
  const parallaxMm = (() => {
    if (isDigital || Math.abs(state.parallaxAngleDeg) < 0.05) return 0;
    const engineDiff = reading.canonicalApparentValue - reading.canonicalTrueValue;
    if (Math.abs(engineDiff) > 1e-6) return engineDiff;
    return Math.tan((state.parallaxAngleDeg * Math.PI) / 180) * 0.45;
  })();

  const apparentMm = clamp(clampedRaw + parallaxMm, variant.min, variant.max);

  const scriberTipY = GRANITE_Y - clampedRaw * PX_PER_MM;
  const visualVernierZeroY = GRANITE_Y - apparentMm * PX_PER_MM;

  // Workpiece resting on granite surface plate to the left of column
  const wpHeightMm = clamp(
    workpiece.nominal + workpiece.baseDeviation,
    10,
    variant.max - 10
  );
  const wpTopY = GRANITE_Y - wpHeightMm * PX_PER_MM;
  const isTouchingWorkpiece = Math.abs(clampedRaw - wpHeightMm) <= 0.4;

  const clientDeltaToMm = (deltaClientY: number): number => {
    const svg = svgRef.current;
    if (!svg) return -deltaClientY / PX_PER_MM;
    const rect = svg.getBoundingClientRect();
    if (rect.height <= 0) return -deltaClientY / PX_PER_MM;
    const svgUnitsPerPx = VIEW_H / rect.height;
    return -(deltaClientY * svgUnitsPerPx) / PX_PER_MM;
  };

  const handlePointerDown = (e: React.PointerEvent<SVGGElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      pointerId: e.pointerId,
      startClientY: e.clientY,
      startRaw: clampedRaw,
    };
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGGElement>) => {
    if (!dragRef.current || dragRef.current.pointerId !== e.pointerId) return;
    const deltaMm = clientDeltaToMm(e.clientY - dragRef.current.startClientY);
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
  const handlePower = (e: React.MouseEvent) => {
    e.stopPropagation();
    onStateChange({ isPoweredOn: !state.isPoweredOn });
  };

  const handleZero = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!state.isPoweredOn) return;
    const alreadyZero =
      state.zeroOffset !== 0 && Math.abs(state.zeroOffset - clampedRaw) < 1e-5;
    onStateChange({ zeroOffset: alreadyZero ? 0 : clampedRaw });
  };

  const handleUnit = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!state.isPoweredOn) return;
    onStateChange({ unit: state.unit === 'mm' ? 'in' : 'mm' });
  };

  const handleHold = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!state.isPoweredOn) return;
    onStateChange({
      isHeld: !state.isHeld,
      heldValue: !state.isHeld ? reading.canonicalApparentValue : null,
    });
  };

  const applyPresetValue = (val: number) => {
    const safe = clamp(val, -300, 300);
    onStateChange({ presetValue: safe });
    setCustomPresetInput(String(safe));
  };

  const lcdText = (() => {
    if (!state.isPoweredOn) return '';
    return state.unit === 'in'
      ? formatBrazilianNumber(reading.apparentValue, 4)
      : formatBrazilianNumber(reading.apparentValue, 2);
  })();

  // Analog vertical vernier: 50 divisions spanning 49 mm (0.02 mm resolution)
  const vernierStepMm = 49 / 50; // 0.98 mm
  const alignedIndex = clamp(reading.breakdown.vernierIndex ?? 0, 0, 50);
  const showParallaxBanner = Math.abs(state.parallaxAngleDeg) > 0.5 && !isDigital;

  // ==================== BULLETPROOF DUAL VERTICAL LOUPE ====================
  const loupe = { x: 16, y: 48, w: 262, h: 414 };
  const innerX = loupe.x + 8;
  const innerY = loupe.y + 30;
  const innerW = loupe.w - 16; // 246 px
  const innerH = loupe.h - 38; // 376 px

  // Reserve 18 px header for each of the two vertical panes (36 px total)
  const vernierViewport = computeVernierLoupeViewport({
    zeroPos: apparentMm,
    vernierSpan: 49,
    vernierDivisions: 50,
    alignedIndex,
    viewportPx: innerH - 36,
    minPxPerVernierTick: 20,
    marginUnits: 3.5,
    manualFocusFraction: loupeScanFrac,
    hideCoincidenceFocus: hideAnswerHints,
  });

  const digitalViewport = computeLinearScaleLoupeViewport({
    targetUnit: clampedRaw,
    halfSpanUnits: 12,
    scaleMin: variant.min,
    scaleMax: variant.max,
    viewportPx: innerH,
  });

  // Flatness waviness path when workpiece has flatness defect
  const hasFlatnessDefect =
    workpiece.defect.type === 'flatness' && workpiece.defect.amplitude > 0;

  /**
   * Renders one vertical optical loupe pane (height increases upward: y decreases as mm increases).
   */
  const renderVerticalVernierPane = (opts: {
    pane: LoupeWindowSpec;
    paneY: number;
    paneScaleH: number;
    clipId: string;
    title: string;
    accentColor: string;
    showZeroHighlight: boolean;
    showCoincidenceHighlight: boolean;
    keyPrefix: string;
  }) => {
    const {
      pane,
      paneY,
      paneScaleH,
      clipId,
      title,
      accentColor,
      showZeroHighlight,
      showCoincidenceHighlight,
      keyPrefix,
    } = opts;

    const scaleTopY = paneY + 18;
    const seamX = innerX + Math.round(innerW * 0.48);
    // Height increases UPWARD on column: mm = minUnit at bottom, maxUnit at top
    const toY = (mmVal: number) => scaleTopY + paneScaleH - pane.unitToPx(mmVal);

    const mainTickY = toY(reading.breakdown.mainScale);
    const zeroTickY = toY(apparentMm);
    const coincTickY = toY(vernierViewport.coincidentUnit);

    return (
      <g>
        {/* Pane Sub-Header */}
        <rect x={innerX} y={paneY} width={innerW} height="18" rx="3" fill="#1E293B" />
        <circle cx={innerX + 9} cy={paneY + 9} r="3" fill={accentColor} />
        <text
          x={innerX + 17}
          y={paneY + 12}
          fill="#E2E8F0"
          fontSize="8.2"
          fontWeight="700"
          letterSpacing="0.05em"
          fontFamily="ui-monospace, monospace"
        >
          {title}
        </text>

        <g clipPath={`url(#${clipId})`}>
          {/* Left half: Vernier plate | Right half: Main column */}
          <rect
            x={innerX}
            y={scaleTopY}
            width={seamX - innerX}
            height={paneScaleH}
            fill="#F8FAFC"
          />
          <rect
            x={seamX}
            y={scaleTopY}
            width={innerX + innerW - seamX}
            height={paneScaleH}
            fill={`url(#${uid}-steel-h)`}
          />
          {/* Bevel seam highlight */}
          <rect
            x={seamX - 4}
            y={scaleTopY}
            width="4"
            height={paneScaleH}
            fill="#CBD5E1"
            opacity="0.55"
          />
          <line
            x1={seamX}
            y1={scaleTopY}
            x2={seamX}
            y2={scaleTopY + paneScaleH}
            stroke="#334155"
            strokeWidth="1.6"
          />

          {/* Amber highlight band on main-scale integer mm below vernier 0 */}
          {!hideAnswerHints &&
            showZeroHighlight &&
            mainTickY >= scaleTopY + 3 &&
            mainTickY <= scaleTopY + paneScaleH - 3 && (
              <rect
                x={seamX}
                y={mainTickY - 4.5}
                width={innerX + innerW - seamX}
                height="9"
                fill="#F59E0B"
                opacity="0.25"
              />
            )}

          {/* Emerald coincidence crosshair spanning BOTH vernier & column */}
          {!hideAnswerHints &&
            showCoincidenceHighlight &&
            coincTickY >= scaleTopY + 3 &&
            coincTickY <= scaleTopY + paneScaleH - 3 && (
              <g>
                <rect
                  x={innerX + 2}
                  y={coincTickY - 5}
                  width={innerW - 4}
                  height="10"
                  fill="#10B981"
                  opacity="0.22"
                />
                <line
                  x1={innerX + 2}
                  y1={coincTickY}
                  x2={innerX + innerW - 2}
                  y2={coincTickY}
                  stroke="#15803D"
                  strokeWidth="1.8"
                  strokeDasharray="3 2"
                />
              </g>
            )}

          {/* Main Column Ticks (1 mm increments, 0..300) */}
          {Array.from({ length: 301 }).map((_, mm) => {
            const ty = toY(mm);
            if (ty < scaleTopY - 8 || ty > scaleTopY + paneScaleH + 8) return null;
            const isMajor = mm % 10 === 0;
            const isHalf = mm % 5 === 0 && !isMajor;
            const len = isMajor ? 34 : isHalf ? 24 : 15;
            const isMainHighlight =
              !hideAnswerHints &&
              showZeroHighlight &&
              mm === reading.breakdown.mainScale;
            return (
              <g key={`${keyPrefix}-mm-${mm}`}>
                <line
                  x1={seamX}
                  y1={ty}
                  x2={seamX + len}
                  y2={ty}
                  stroke={isMainHighlight ? '#B45309' : '#0F172A'}
                  strokeWidth={
                    isMainHighlight ? 2.4 : isMajor ? 1.8 : isHalf ? 1.3 : 0.95
                  }
                />
                {(isMajor || isHalf || isMainHighlight) && (
                  <text
                    x={seamX + (isMajor ? 40 : 32)}
                    y={ty + 3.8}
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
          })}

          {/* Vertical Vernier Ticks (0..50, 0.02 mm) */}
          {Array.from({ length: 51 }).map((_, idx) => {
            const ty = toY(apparentMm + idx * vernierStepMm);
            if (ty < scaleTopY - 8 || ty > scaleTopY + paneScaleH + 8) return null;
            const isMajor = idx % 5 === 0;
            const isAlignedHint =
              !hideAnswerHints &&
              showCoincidenceHighlight &&
              idx === alignedIndex;
            const isZero = idx === 0;
            const len = isMajor ? 30 : 17;
            return (
              <g key={`${keyPrefix}-v-${idx}`}>
                <line
                  x1={seamX}
                  y1={ty}
                  x2={seamX - len}
                  y2={ty}
                  stroke={
                    isAlignedHint ? '#15803D' : isZero ? '#D95D00' : '#0F172A'
                  }
                  strokeWidth={isAlignedHint || isZero ? 2.2 : isMajor ? 1.4 : 0.95}
                />
                {isMajor && (
                  <text
                    x={seamX - 36}
                    y={ty + 3.8}
                    textAnchor="end"
                    fill={
                      isAlignedHint ? '#15803D' : isZero ? '#D95D00' : '#0F172A'
                    }
                    fontSize="11"
                    fontWeight="700"
                    fontFamily="ui-monospace, monospace"
                  >
                    {idx === 50 ? '0' : idx / 5}
                  </text>
                )}
              </g>
            );
          })}

          {/* Vernier 0 Orange Pointer Arrow */}
          {zeroTickY >= scaleTopY + 6 && zeroTickY <= scaleTopY + paneScaleH - 6 && (
            <polygon
              points={`${innerX + 12},${zeroTickY - 4.5} ${innerX + 12},${zeroTickY + 4.5} ${innerX + 20},${zeroTickY}`}
              fill="#D95D00"
            />
          )}

          {/* Amber Pill for Main Scale Integer mm */}
          {!hideAnswerHints && showZeroHighlight && (
            <g transform={`translate(${innerX + innerW - 44}, ${scaleTopY + 13})`}>
              <rect
                x="-38"
                y="-9"
                width="76"
                height="16"
                rx="8"
                fill="#FEF3C7"
                stroke="#D97706"
                strokeWidth="1.1"
              />
              <text
                x="0"
                y="2.5"
                textAnchor="middle"
                fill="#92400E"
                fontSize="8.8"
                fontWeight="700"
                fontFamily="ui-monospace, monospace"
              >
                FIXA: {reading.breakdown.mainScale} mm
              </text>
            </g>
          )}

          {/* Emerald Coincidence Pill inside bottom pane */}
          {!hideAnswerHints && showCoincidenceHighlight && (
            <g
              transform={`translate(${innerX + innerW / 2}, ${scaleTopY + paneScaleH - 12})`}
            >
              <rect
                x="-114"
                y="-9"
                width="228"
                height="17"
                rx="8.5"
                fill="#0F172A"
                fillOpacity="0.88"
                stroke="#10B981"
                strokeWidth="1.1"
              />
              <text
                x="0"
                y="2.8"
                textAnchor="middle"
                fill="#4ADE80"
                fontSize="8.5"
                fontWeight="700"
                fontFamily="ui-monospace, monospace"
              >
                TRAÇO {alignedIndex} (+{formatBrazilianNumber(reading.breakdown.vernierValue, 2)}) •{' '}
                {reading.formattedApparent}
              </text>
            </g>
          )}
        </g>

        {/* Pane border */}
        <rect
          x={innerX}
          y={paneY}
          width={innerW}
          height={paneScaleH + 18}
          rx="4"
          fill="none"
          stroke="#475569"
          strokeWidth="1.1"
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
        aria-label={`Simulador de Traçador de Altura - ${variant.label}`}
      >
        <defs>
          <linearGradient id={`${uid}-steel-h`} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#CBD5E1" />
            <stop offset="28%" stopColor="#F8FAFC" />
            <stop offset="65%" stopColor="#CBD5E1" />
            <stop offset="100%" stopColor="#94A3B8" />
          </linearGradient>

          <linearGradient id={`${uid}-cast`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#334155" />
            <stop offset="50%" stopColor="#1E293B" />
            <stop offset="100%" stopColor="#0F172A" />
          </linearGradient>

          <linearGradient id={`${uid}-granite`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#475569" />
            <stop offset="14%" stopColor="#334155" />
            <stop offset="85%" stopColor="#1E293B" />
            <stop offset="100%" stopColor="#0F172A" />
          </linearGradient>

          <linearGradient id={`${uid}-workpiece`} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#94A3B8" />
            <stop offset="35%" stopColor="#E2E8F0" />
            <stop offset="85%" stopColor="#64748B" />
            <stop offset="100%" stopColor="#475569" />
          </linearGradient>

          <pattern id={`${uid}-knurl`} width="4" height="4" patternUnits="userSpaceOnUse">
            <rect width="4" height="4" fill="#64748B" />
            <path d="M0 0 L4 4 M4 0 L0 4" stroke="#1E293B" strokeWidth="0.9" />
          </pattern>

          <pattern id={`${uid}-speckle`} width="26" height="26" patternUnits="userSpaceOnUse">
            <circle cx="4" cy="6" r="1.2" fill="#94A3B8" opacity="0.4" />
            <circle cx="15" cy="4" r="0.9" fill="#0F172A" opacity="0.55" />
            <circle cx="11" cy="16" r="1.3" fill="#E2E8F0" opacity="0.28" />
            <circle cx="22" cy="19" r="1.1" fill="#0F172A" opacity="0.5" />
            <circle cx="6" cy="22" r="0.8" fill="#CBD5E1" opacity="0.35" />
            <circle cx="19" cy="11" r="0.7" fill="#F1F5F9" opacity="0.3" />
          </pattern>

          <clipPath id={`${uid}-loupe-dig`}>
            <rect x={innerX} y={innerY} width={innerW} height={innerH} rx="4" />
          </clipPath>

          {vernierViewport.mode === 'dual' && vernierViewport.dual && (
            <>
              <clipPath id={`${uid}-loupe-top`}>
                <rect
                  x={innerX}
                  y={innerY + 18}
                  width={innerW}
                  height={vernierViewport.dual.zeroPane.viewportPx}
                />
              </clipPath>
              <clipPath id={`${uid}-loupe-bot`}>
                <rect
                  x={innerX}
                  y={innerY + 18 + vernierViewport.dual.zeroPane.viewportPx + 14 + 18}
                  width={innerW}
                  height={vernierViewport.dual.coincidencePane.viewportPx}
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
              floodOpacity="0.2"
            />
          </filter>
        </defs>

        {/* Backdrop */}
        <rect x="0" y="0" width={VIEW_W} height={VIEW_H} fill="#F8FAFC" />

        {/* Header */}
        <g transform="translate(18, 16)">
          <text
            x="0"
            y="10"
            fill="#334155"
            fontSize="11"
            fontWeight="700"
            letterSpacing="0.06em"
            fontFamily="ui-monospace, monospace"
          >
            TRAÇADOR DE ALTURA DIN 862 • {variant.shortLabel.toUpperCase()} (0–300 mm)
          </text>
          <text x="0" y="24" fill="#64748B" fontSize="10">
            Arraste o carro verticalmente (ou use scroll) para encostar o riscador na peça
          </text>
          {showParallaxBanner && (
            <g transform="translate(658, -2)">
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

        {/* ==================== SPECKLED GRANITE SURFACE PLATE (DESEMPENO) ==================== */}
        <g filter={`url(#${uid}-shadow)`}>
          {/* Beveled top chamfer */}
          <polygon
            points={`24,${GRANITE_Y} ${VIEW_W - 24},${GRANITE_Y} ${VIEW_W - 18},${GRANITE_Y + 6} 18,${GRANITE_Y + 6}`}
            fill="#64748B"
            stroke="#334155"
            strokeWidth="1"
          />
          <rect
            x="18"
            y={GRANITE_Y + 6}
            width={VIEW_W - 36}
            height="44"
            rx="2"
            fill={`url(#${uid}-granite)`}
            stroke="#0F172A"
            strokeWidth="1.6"
          />
          <rect
            x="18"
            y={GRANITE_Y + 6}
            width={VIEW_W - 36}
            height="44"
            rx="2"
            fill={`url(#${uid}-speckle)`}
          />
          {/* Precision lapped datum edge specular line */}
          <line
            x1="24"
            y1={GRANITE_Y + 1}
            x2={VIEW_W - 24}
            y2={GRANITE_Y + 1}
            stroke="#E2E8F0"
            strokeWidth="2"
          />
          <text
            x="38"
            y={GRANITE_Y + 32}
            fill="#CBD5E1"
            fontSize="10.5"
            fontWeight="700"
            letterSpacing="0.11em"
            fontFamily="ui-monospace, monospace"
          >
            DESEMPENO DE GRANITO • CLASSE 0 • PLANO DE REFERÊNCIA Z = 0,00 mm
          </text>
        </g>

        {/* ==================== VIRTUAL MACHINED WORKPIECE ==================== */}
        <g>
          {hasFlatnessDefect ? (
            <path
              d={`M 296 ${GRANITE_Y}
                  L 296 ${wpTopY}
                  Q 329 ${wpTopY - 4} 363 ${wpTopY}
                  Q 397 ${wpTopY + 4} 430 ${wpTopY}
                  L 430 ${GRANITE_Y} Z`}
              fill={`url(#${uid}-workpiece)`}
              stroke={isTouchingWorkpiece ? '#15803D' : '#334155'}
              strokeWidth={isTouchingWorkpiece ? '2' : '1.4'}
            />
          ) : (
            <rect
              x="296"
              y={wpTopY}
              width="134"
              height={GRANITE_Y - wpTopY}
              rx="2"
              fill={`url(#${uid}-workpiece)`}
              stroke={isTouchingWorkpiece ? '#15803D' : '#334155'}
              strokeWidth={isTouchingWorkpiece ? '2' : '1.4'}
            />
          )}
          <line
            x1="298"
            y1={wpTopY + 2}
            x2="428"
            y2={wpTopY + 2}
            stroke="#F8FAFC"
            strokeWidth="1.6"
            opacity="0.7"
          />
          <text
            x="363"
            y={wpTopY + Math.max(20, (GRANITE_Y - wpTopY) / 2)}
            textAnchor="middle"
            fill="#0F172A"
            fontSize="10.5"
            fontWeight="700"
            fontFamily="ui-monospace, monospace"
          >
            {hideAnswerHints
              ? 'BLOCO PADRÃO'
              : `${formatBrazilianNumber(wpHeightMm, 2)} mm`}
          </text>
          {isTouchingWorkpiece && (
            <g transform={`translate(363, ${wpTopY - 14})`}>
              <rect
                x="-48"
                y="-10"
                width="96"
                height="17"
                rx="8"
                fill="#DCFCE7"
                stroke="#15803D"
                strokeWidth="1"
              />
              <text
                x="0"
                y="2"
                textAnchor="middle"
                fill="#15803D"
                fontSize="9"
                fontWeight="700"
              >
                CONTATO NO TOPO
              </text>
            </g>
          )}
        </g>

        {/* ==================== VERTICAL GRADUATED COLUMN & CAST-IRON BASE ==================== */}
        <g filter={`url(#${uid}-shadow)`}>
          {/* Twin-pillar support rod on right */}
          <rect
            x={COLUMN_X + COLUMN_W + 10}
            y={64}
            width="14"
            height={GRANITE_Y - 64}
            fill={`url(#${uid}-steel-h)`}
            stroke="#475569"
            strokeWidth="1.2"
          />

          {/* Main Graduated Stainless Column */}
          <rect
            x={COLUMN_X}
            y={56}
            width={COLUMN_W}
            height={GRANITE_Y - 56}
            rx="2"
            fill={`url(#${uid}-steel-h)`}
            stroke="#475569"
            strokeWidth="1.4"
          />

          {/* Top Yoke Bridge Cap */}
          <rect
            x={COLUMN_X - 4}
            y={46}
            width={COLUMN_W + 34}
            height="14"
            rx="3"
            fill={`url(#${uid}-cast)`}
            stroke="#0F172A"
            strokeWidth="1.4"
          />

          {/* Heavy Lacquered Cast-Iron Base with Recessed Finger Grip */}
          <path
            d={`M ${COLUMN_X - 66} ${GRANITE_Y}
                L ${COLUMN_X - 66} ${GRANITE_Y - 36}
                Q ${COLUMN_X - 58} ${GRANITE_Y - 62} ${COLUMN_X - 18} ${GRANITE_Y - 62}
                L ${COLUMN_X + COLUMN_W + 54} ${GRANITE_Y - 62}
                Q ${COLUMN_X + COLUMN_W + 78} ${GRANITE_Y - 62} ${COLUMN_X + COLUMN_W + 82} ${GRANITE_Y - 34}
                L ${COLUMN_X + COLUMN_W + 82} ${GRANITE_Y}
                Z`}
            fill={`url(#${uid}-cast)`}
            stroke="#0F172A"
            strokeWidth="1.8"
          />
          {/* Recessed ergonomic finger grip pocket */}
          <rect
            x={COLUMN_X - 42}
            y={GRANITE_Y - 46}
            width="126"
            height="16"
            rx="8"
            fill="#0F172A"
            stroke="#475569"
            strokeWidth="1"
          />
          {/* Ground steel foot pads flush on granite */}
          <rect
            x={COLUMN_X - 64}
            y={GRANITE_Y - 5}
            width="42"
            height="5"
            fill="#CBD5E1"
            stroke="#475569"
            strokeWidth="0.8"
          />
          <rect
            x={COLUMN_X + COLUMN_W + 36}
            y={GRANITE_Y - 5}
            width="44"
            height="5"
            fill="#CBD5E1"
            stroke="#475569"
            strokeWidth="0.8"
          />
          <text
            x={COLUMN_X + 22}
            y={GRANITE_Y - 14}
            textAnchor="middle"
            fill="#CBD5E1"
            fontSize="9"
            fontWeight="700"
            letterSpacing="0.08em"
            fontFamily="ui-monospace, monospace"
          >
            BASE RETIFICADA • FERRO FUNDIDO
          </text>
        </g>

        {/* Main Column Millimeter Graduations (0 to 300 mm) */}
        <g>
          {Array.from({ length: 61 }).map((_, idx) => {
            const mm = idx * 5;
            const y = GRANITE_Y - mm * PX_PER_MM;
            const isMajor = mm % 20 === 0;
            const isTen = mm % 10 === 0 && !isMajor;
            const len = isMajor ? 16 : isTen ? 11 : 7;
            return (
              <g key={`col-${mm}`}>
                <line
                  x1={COLUMN_X}
                  y1={y}
                  x2={COLUMN_X + len}
                  y2={y}
                  stroke="#0F172A"
                  strokeWidth={isMajor ? 1.2 : 0.75}
                />
                {isMajor && (
                  <text
                    x={COLUMN_X + 20}
                    y={y + 3}
                    fill="#0F172A"
                    fontSize="8.5"
                    fontWeight="700"
                    fontFamily="ui-monospace, monospace"
                  >
                    {mm}
                  </text>
                )}
              </g>
            );
          })}
        </g>

        {/* ==================== DRAGGABLE CARRIAGE + OFFSET CARBIDE SCRIBER ==================== */}
        <g
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className={isDragging ? 'cursor-grabbing' : 'cursor-ns-resize'}
        >
          {/* Offset Tungsten-Carbide Scriber Arm (Riscador) */}
          <path
            d={`M ${COLUMN_X - 10} ${scriberTipY - 18}
                L 462 ${scriberTipY - 18}
                L 430 ${scriberTipY}
                L 466 ${scriberTipY}
                L 486 ${scriberTipY - 6}
                L ${COLUMN_X - 10} ${scriberTipY - 6}
                Z`}
            fill={`url(#${uid}-steel-h)`}
            stroke="#334155"
            strokeWidth="1.4"
          />
          {/* Carbide Tip Highlight */}
          <polygon
            points={`430,${scriberTipY} 447,${scriberTipY - 9} 451,${scriberTipY}`}
            fill="#0F172A"
          />
          {/* Horizontal datum guide line across to workpiece */}
          <line
            x1="292"
            y1={scriberTipY}
            x2="430"
            y2={scriberTipY}
            stroke="#D95D00"
            strokeWidth="1.1"
            strokeDasharray="4 3"
            opacity="0.7"
          />

          {/* Scriber Clamp Bracket with Knurled Clamping Screw */}
          <rect
            x={COLUMN_X - 30}
            y={scriberTipY - 26}
            width="24"
            height="32"
            rx="3"
            fill="#334155"
            stroke="#0F172A"
            strokeWidth="1.3"
          />
          <rect
            x={COLUMN_X - 24}
            y={scriberTipY - 36}
            width="12"
            height="10"
            rx="2"
            fill={`url(#${uid}-knurl)`}
            stroke="#1E293B"
            strokeWidth="1"
          />

          {/* Machined Slider Carriage Body */}
          <rect
            x={COLUMN_X - 8}
            y={scriberTipY - 72}
            width={COLUMN_W + 46}
            height="84"
            rx="4"
            fill={isDigital ? '#1E293B' : `url(#${uid}-steel-h)`}
            stroke="#0F172A"
            strokeWidth="1.5"
            filter={`url(#${uid}-shadow)`}
          />

          {/* Locking Knurled Thumbscrew on top-right of carriage */}
          <rect
            x={COLUMN_X + COLUMN_W + 38}
            y={scriberTipY - 64}
            width="14"
            height="16"
            rx="2"
            fill={`url(#${uid}-knurl)`}
            stroke="#1E293B"
            strokeWidth="1.1"
          />

          {/* Fine-Feed Handwheel on Right Side of Carriage */}
          <g transform={`translate(${COLUMN_X + COLUMN_W + 48}, ${scriberTipY - 24})`}>
            <circle
              cx="0"
              cy="0"
              r="16"
              fill={`url(#${uid}-knurl)`}
              stroke="#0F172A"
              strokeWidth="1.6"
            />
            <circle cx="0" cy="0" r="6" fill="#CBD5E1" stroke="#475569" strokeWidth="1" />
            <circle cx="0" cy="-10" r="2.5" fill="#D95D00" />
          </g>

          {!isDigital ? (
            /* Analog Vertical Vernier Reading Window */
            <g>
              <rect
                x={COLUMN_X - 4}
                y={scriberTipY - 68}
                width="34"
                height="72"
                fill="#F1F5F9"
                stroke="#475569"
                strokeWidth="1"
              />
              {Array.from({ length: 11 }).map((_, idx) => {
                const vIdx = idx * 5;
                const vy = visualVernierZeroY - vIdx * vernierStepMm * PX_PER_MM;
                return (
                  <g key={`cv-${vIdx}`}>
                    <line
                      x1={COLUMN_X - 3}
                      y1={vy}
                      x2={COLUMN_X + 8}
                      y2={vy}
                      stroke={vIdx === 0 ? '#D95D00' : '#0F172A'}
                      strokeWidth={vIdx === 0 ? 1.5 : 0.9}
                    />
                  </g>
                );
              })}
              <text
                x={COLUMN_X + 2}
                y={scriberTipY + 6}
                fill="#D95D00"
                fontSize="8"
                fontWeight="700"
                fontFamily="ui-monospace, monospace"
              >
                0,02
              </text>
            </g>
          ) : (
            /* Digital Carriage LCD Housing */
            <g
              transform={`translate(${COLUMN_X + COLUMN_W + 72}, ${clamp(
                scriberTipY - 58,
                66,
                354
              )})`}
            >
              <line
                x1="-32"
                y1="30"
                x2="0"
                y2="30"
                stroke="#334155"
                strokeWidth="6"
              />
              <rect
                x="0"
                y="0"
                width="216"
                height="112"
                rx="8"
                fill="#1E293B"
                stroke="#0F172A"
                strokeWidth="1.8"
                filter={`url(#${uid}-shadow)`}
              />
              <rect
                x="10"
                y="10"
                width="196"
                height="48"
                rx="4"
                fill={state.isPoweredOn ? '#C5D4B2' : '#94A189'}
                stroke="#0F172A"
                strokeWidth="1.6"
              />
              {state.isPoweredOn ? (
                <>
                  <text
                    x="16"
                    y="21"
                    fill="#182418"
                    fontSize="7.5"
                    fontWeight="700"
                    fontFamily="ui-monospace, monospace"
                  >
                    {state.presetValue !== 0
                      ? `PRE:${state.presetValue}`
                      : state.zeroOffset !== 0
                        ? 'INC'
                        : 'ABS'}
                  </text>
                  <text
                    x="102"
                    y="21"
                    fill="#182418"
                    fontSize="7.5"
                    fontWeight="700"
                    fontFamily="ui-monospace, monospace"
                    opacity={state.isHeld ? 1 : 0.2}
                  >
                    HOLD
                  </text>
                  <text
                    x="198"
                    y="21"
                    textAnchor="end"
                    fill="#182418"
                    fontSize="8"
                    fontWeight="700"
                    fontFamily="ui-monospace, monospace"
                  >
                    {state.unit === 'in' ? 'in' : 'mm'}
                  </text>
                  <text
                    x="198"
                    y="48"
                    textAnchor="end"
                    fill="#182418"
                    fontSize="25"
                    fontWeight="700"
                    fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                    style={{ fontVariantNumeric: 'tabular-nums' }}
                  >
                    {lcdText}
                  </text>
                </>
              ) : (
                <text
                  x="108"
                  y="38"
                  textAnchor="middle"
                  fill="#475569"
                  fontSize="11"
                  fontWeight="700"
                  fontFamily="ui-monospace, monospace"
                >
                  OFF
                </text>
              )}

              {[
                {
                  label: 'PRESET',
                  fill: presetOpen || state.presetValue !== 0 ? '#B45309' : '#334155',
                  stroke: '#FCD34D',
                  onClick: (e: React.MouseEvent) => {
                    e.stopPropagation();
                    if (!state.isPoweredOn) return;
                    setPresetOpen((v) => !v);
                  },
                },
                { label: 'ZERO', fill: '#D95D00', stroke: '#FDBA74', onClick: handleZero },
                {
                  label: 'HOLD',
                  fill: state.isHeld ? '#B45309' : '#334155',
                  stroke: '#FCD34D',
                  onClick: handleHold,
                },
              ].map((b, i) => (
                <g
                  key={b.label}
                  transform={`translate(${10 + i * 66}, 64)`}
                  onClick={b.onClick}
                  onPointerDown={(e) => e.stopPropagation()}
                  className="cursor-pointer"
                >
                  <rect
                    x="0"
                    y="0"
                    width="62"
                    height="19"
                    rx="3.5"
                    fill={b.fill}
                    stroke={b.stroke}
                    strokeWidth="0.9"
                  />
                  <text
                    x="31"
                    y="12.5"
                    textAnchor="middle"
                    fill="#F8FAFC"
                    fontSize="8"
                    fontWeight="700"
                    fontFamily="ui-monospace, monospace"
                  >
                    {b.label}
                  </text>
                </g>
              ))}

              {[
                {
                  label: 'mm/in',
                  fill: '#475569',
                  stroke: '#CBD5E1',
                  onClick: handleUnit,
                  w: 94,
                  x: 10,
                },
                {
                  label: 'ON/OFF',
                  fill: state.isPoweredOn ? '#334155' : '#991B1B',
                  stroke: '#94A3B8',
                  onClick: handlePower,
                  w: 94,
                  x: 112,
                },
              ].map((b) => (
                <g
                  key={b.label}
                  transform={`translate(${b.x}, 87)`}
                  onClick={b.onClick}
                  onPointerDown={(e) => e.stopPropagation()}
                  className="cursor-pointer"
                >
                  <rect
                    x="0"
                    y="0"
                    width={b.w}
                    height="18"
                    rx="3.5"
                    fill={b.fill}
                    stroke={b.stroke}
                    strokeWidth="0.9"
                  />
                  <text
                    x={b.w / 2}
                    y="12"
                    textAnchor="middle"
                    fill="#F8FAFC"
                    fontSize="8"
                    fontWeight="700"
                    fontFamily="ui-monospace, monospace"
                  >
                    {b.label}
                  </text>
                </g>
              ))}
            </g>
          )}
        </g>

        {/* ==================== DUAL VERTICAL OPTICAL LOUPE ==================== */}
        {state.magnifierOpen && (
          <g filter={`url(#${uid}-shadow)`}>
            {/* Connector beam to vernier carriage */}
            <line
              x1={loupe.x + loupe.w}
              y1={loupe.y + loupe.h * 0.36}
              x2={COLUMN_X}
              y2={clamp(visualVernierZeroY, 70, GRANITE_Y - 12)}
              stroke="#D95D00"
              strokeWidth="1.5"
              strokeDasharray="4 3"
            />
            <rect
              x={loupe.x}
              y={loupe.y}
              width={loupe.w}
              height={loupe.h}
              rx="10"
              fill="#0F172A"
              stroke="#D95D00"
              strokeWidth="2.2"
            />
            <text
              x={loupe.x + 12}
              y={loupe.y + 19}
              fill="#F8FAFC"
              fontSize="9.5"
              fontWeight="700"
              letterSpacing="0.05em"
              fontFamily="ui-monospace, monospace"
            >
              {isDigital ? 'LUPA VERTICAL • COLUNA' : 'LUPA DUPLA VERTICAL • 0,02 mm'}
            </text>
            {showParallaxBanner && (
              <g transform={`translate(${loupe.x + loupe.w - 64}, ${loupe.y + 6})`}>
                <rect
                  x="0"
                  y="0"
                  width="54"
                  height="16"
                  rx="4"
                  fill="#FEF3C7"
                  stroke="#D97706"
                  strokeWidth="0.9"
                />
                <text
                  x="27"
                  y="11"
                  textAnchor="middle"
                  fill="#92400E"
                  fontSize="8"
                  fontWeight="700"
                  fontFamily="ui-monospace, monospace"
                >
                  {state.parallaxAngleDeg > 0 ? '+' : ''}
                  {state.parallaxAngleDeg.toFixed(0)}°
                </text>
              </g>
            )}

            {isDigital ? (
              <g clipPath={`url(#${uid}-loupe-dig)`}>
                <rect
                  x={innerX}
                  y={innerY}
                  width={innerW}
                  height={innerH}
                  fill={`url(#${uid}-steel-h)`}
                />
                {Array.from({ length: 301 }).map((_, mm) => {
                  const ty = innerY + innerH - digitalViewport.unitToPx(mm);
                  if (ty < innerY - 8 || ty > innerY + innerH + 8) return null;
                  const isMajor = mm % 10 === 0;
                  const isHalf = mm % 5 === 0 && !isMajor;
                  return (
                    <g key={`dhl-${mm}`}>
                      <line
                        x1={innerX + 86}
                        y1={ty}
                        x2={innerX + 86 + (isMajor ? 36 : isHalf ? 24 : 14)}
                        y2={ty}
                        stroke="#0F172A"
                        strokeWidth={isMajor ? 1.8 : isHalf ? 1.2 : 0.9}
                      />
                      {isMajor && (
                        <text
                          x={innerX + 132}
                          y={ty + 4}
                          fill="#0F172A"
                          fontSize="12"
                          fontWeight="700"
                          fontFamily="ui-monospace, monospace"
                        >
                          {mm} mm
                        </text>
                      )}
                    </g>
                  );
                })}
                <line
                  x1={innerX + 12}
                  y1={innerY + innerH - digitalViewport.targetPx}
                  x2={innerX + innerW - 12}
                  y2={innerY + innerH - digitalViewport.targetPx}
                  stroke="#D95D00"
                  strokeWidth="2.2"
                />
              </g>
            ) : vernierViewport.mode === 'dual' && vernierViewport.dual ? (
              <g>
                {/* Visor Superior: Zero do Nônio (mm inteiros) */}
                {renderVerticalVernierPane({
                  pane: vernierViewport.dual.zeroPane,
                  paneY: innerY,
                  paneScaleH: vernierViewport.dual.zeroPane.viewportPx,
                  clipId: `${uid}-loupe-top`,
                  title: 'VISOR SUPERIOR: ZERO DO NÔNIO (mm)',
                  accentColor: '#D97706',
                  showZeroHighlight: true,
                  showCoincidenceHighlight: false,
                  keyPrefix: 'hdt',
                })}

                {/* Divider */}
                <line
                  x1={innerX + 6}
                  y1={innerY + 18 + vernierViewport.dual.zeroPane.viewportPx + 7}
                  x2={innerX + innerW - 6}
                  y2={innerY + 18 + vernierViewport.dual.zeroPane.viewportPx + 7}
                  stroke="#334155"
                  strokeWidth="1.4"
                  strokeDasharray="3 3"
                />

                {/* Visor Inferior: Coincidência / Inspeção (0,02 mm) */}
                {renderVerticalVernierPane({
                  pane: vernierViewport.dual.coincidencePane,
                  paneY: innerY + 18 + vernierViewport.dual.zeroPane.viewportPx + 14,
                  paneScaleH: vernierViewport.dual.coincidencePane.viewportPx,
                  clipId: `${uid}-loupe-bot`,
                  title: hideAnswerHints
                    ? 'VISOR INFERIOR: INSPECIONAR NÔNIO'
                    : 'VISOR INFERIOR: COINCIDÊNCIA (0,02 mm)',
                  accentColor: '#10B981',
                  showZeroHighlight: false,
                  showCoincidenceHighlight: true,
                  keyPrefix: 'hdb',
                })}
              </g>
            ) : null}
          </g>
        )}
      </svg>

      {/* Interactive Vertical Vernier Scan Slider during Graded Exercises */}
      {state.magnifierOpen && !isDigital && hideAnswerHints && (
        <div className="mt-2.5 flex flex-wrap items-center gap-3 rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2 text-xs text-slate-700">
          <label
            htmlFor={`${uid}-vscan`}
            className="font-mono font-bold text-slate-800 whitespace-nowrap"
          >
            Inspecionar nônio vertical na lupa: 0,00 → 0,98 mm
          </label>
          <input
            id={`${uid}-vscan`}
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

      {/* Quick PRESET Adjustment Popover for Digital Height Gauge */}
      {isDigital && presetOpen && state.isPoweredOn && (
        <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-slate-800">
          <span className="font-mono font-bold text-amber-800">PRESET (mm):</span>
          {[0, 25, 50, 100].map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => applyPresetValue(v)}
              className={`rounded px-2 py-1 font-mono font-semibold transition-colors ${
                Math.abs(state.presetValue - v) < 1e-5
                  ? 'bg-amber-700 text-white'
                  : 'bg-white border border-slate-300 hover:bg-slate-100'
              }`}
            >
              {v} mm
            </button>
          ))}
          <form
            className="flex items-center gap-1"
            onSubmit={(e) => {
              e.preventDefault();
              const parsed = Number.parseFloat(customPresetInput.replace(',', '.'));
              if (Number.isFinite(parsed)) applyPresetValue(parsed);
            }}
          >
            <input
              type="text"
              value={customPresetInput}
              onChange={(e) => setCustomPresetInput(e.target.value)}
              className="w-20 rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs"
              aria-label="Valor personalizado de PRESET em mm"
            />
            <button
              type="submit"
              className="rounded bg-slate-800 px-2.5 py-1 font-semibold text-white hover:bg-slate-700"
            >
              Aplicar
            </button>
          </form>
          <button
            type="button"
            onClick={() => setPresetOpen(false)}
            className="ml-auto text-slate-500 hover:text-slate-800 font-semibold"
          >
            Fechar
          </button>
        </div>
      )}
    </div>
  );
}
