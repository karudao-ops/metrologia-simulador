'use client';

import React, { useId, useRef, useState } from 'react';
import { computeLinearScaleLoupeViewport } from '@/domain/loupe';
import type { InstrumentRenderProps } from '@/domain/types';
import { clamp, formatBrazilianNumber, quantizeToResolution } from '@/domain/units';

const VIEW_W = 980;
const VIEW_H = 410;

export function RulerTapeInstrument({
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

  const isTape = variant.subtype === 'tape';
  const hasHalfMm = variant.resolution <= 0.5;
  const clampedRaw = clamp(state.rawValue, variant.min, variant.max);

  // Visual parallax shift in mm
  const parallaxMm = (() => {
    if (Math.abs(state.parallaxAngleDeg) < 0.05) return 0;
    const engineDiff = reading.canonicalApparentValue - reading.canonicalTrueValue;
    if (Math.abs(engineDiff) > 1e-6) return engineDiff;
    return Math.tan((state.parallaxAngleDeg * Math.PI) / 180) * 1.4;
  })();

  const apparentMm = clamp(clampedRaw + parallaxMm, variant.min, variant.max);
  const showParallaxBanner = Math.abs(state.parallaxAngleDeg) > 0.5;

  // Viewport scale parameters
  const pxPerMm = isTape ? 5.6 : 7.6;
  const scaleLeftX = isTape ? 136 : 94;
  const scaleRightX = isTape ? 790 : 920;
  const visibleSpanMm = (scaleRightX - scaleLeftX) / pxPerMm;

  // Smart sliding viewport so 0 mm stays anchored when possible, and high readings stay centered
  const viewStartMm = (() => {
    const anchorTarget = visibleSpanMm * 0.68;
    if (clampedRaw <= anchorTarget) return 0;
    return clamp(
      clampedRaw - anchorTarget,
      0,
      Math.max(0, variant.max - visibleSpanMm + 8)
    );
  })();

  const mmToX = (mm: number) => scaleLeftX + (mm - viewStartMm) * pxPerMm;
  const edgeX = mmToX(clampedRaw);
  const apparentX = mmToX(apparentMm);

  const clientDeltaToMm = (deltaClientX: number): number => {
    const svg = svgRef.current;
    if (!svg) return deltaClientX / pxPerMm;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0) return deltaClientX / pxPerMm;
    const svgUnitsPerPx = VIEW_W / rect.width;
    return (deltaClientX * svgUnitsPerPx) / pxPerMm;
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

  // ==================== BULLETPROOF 4× OPTICAL LOUPE ====================
  const loupe = { x: 200, y: 242, w: 580, h: 156 };
  const loupeInnerX = loupe.x + 8;
  const loupeInnerY = loupe.y + 28;
  const loupeInnerW = loupe.w - 16; // 564 px
  const loupeInnerH = loupe.h - 36; // 120 px

  const loupeViewport = computeLinearScaleLoupeViewport({
    targetUnit: apparentMm,
    halfSpanUnits: hasHalfMm ? 6.5 : 9,
    scaleMin: variant.min,
    scaleMax: variant.max,
    viewportPx: loupeInnerW,
  });

  const firstVisibleMm = Math.max(0, Math.floor(viewStartMm) - 1);
  const lastVisibleMm = Math.min(
    variant.max,
    Math.ceil(viewStartMm + visibleSpanMm) + 1
  );

  const wpNominal = clamp(
    workpiece.nominal + workpiece.baseDeviation,
    5,
    variant.max
  );

  // Tape hook sliding physics: external (pull) shifts hook outward (-5 px visual), internal (push) shifts inward (+5 px visual)
  const hookShiftPx = state.tapeMode === 'external' ? -5 : 5;

  const loupeFirstMm = Math.max(variant.min, Math.floor(loupeViewport.minUnit) - 1);
  const loupeLastMm = Math.min(variant.max, Math.ceil(loupeViewport.maxUnit) + 1);
  const loupeTrueEdgeX = loupeInnerX + loupeViewport.unitToPx(clampedRaw);
  const loupeApparentX = loupeInnerX + loupeViewport.targetPx;

  return (
    <div className="relative w-full select-none">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        onWheel={handleWheel}
        className="w-full h-auto rounded-xl bg-slate-100 border border-slate-300 shadow-inner"
        role="img"
        aria-label={`Simulador de ${isTape ? 'Trena Metálica' : 'Régua de Aço'} - ${variant.label}`}
      >
        <defs>
          <linearGradient id={`${uid}-steel-v`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#F8FAFC" />
            <stop offset="16%" stopColor="#E2E8F0" />
            <stop offset="62%" stopColor="#CBD5E1" />
            <stop offset="100%" stopColor="#94A3B8" />
          </linearGradient>

          <linearGradient id={`${uid}-tape-blade`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#FEF08A" />
            <stop offset="22%" stopColor="#FACC15" />
            <stop offset="72%" stopColor="#EAB308" />
            <stop offset="100%" stopColor="#CA8A04" />
          </linearGradient>

          <linearGradient id={`${uid}-block`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#CBD5E1" />
            <stop offset="40%" stopColor="#94A3B8" />
            <stop offset="100%" stopColor="#64748B" />
          </linearGradient>

          <linearGradient id={`${uid}-tape-case`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#334155" />
            <stop offset="48%" stopColor="#1E293B" />
            <stop offset="100%" stopColor="#0F172A" />
          </linearGradient>

          <linearGradient id={`${uid}-tape-yellow`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#FDE047" />
            <stop offset="50%" stopColor="#EAB308" />
            <stop offset="100%" stopColor="#A16207" />
          </linearGradient>

          <clipPath id={`${uid}-scale-clip`}>
            <rect
              x={scaleLeftX - 6}
              y="152"
              width={scaleRightX - scaleLeftX + 12}
              height="92"
            />
          </clipPath>

          <clipPath id={`${uid}-loupe-clip`}>
            <rect
              x={loupeInnerX}
              y={loupeInnerY}
              width={loupeInnerW}
              height={loupeInnerH}
              rx="6"
            />
          </clipPath>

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

        {/* Lab Background */}
        <rect x="0" y="0" width={VIEW_W} height={VIEW_H} fill="#F8FAFC" />

        {/* Header Strip */}
        <g transform="translate(20, 18)">
          <text
            x="0"
            y="10"
            fill="#334155"
            fontSize="11"
            fontWeight="700"
            letterSpacing="0.06em"
            fontFamily="ui-monospace, monospace"
          >
            {isTape
              ? 'TRENA METÁLICA INDUSTRIAL • GANCHO MÓVEL COMPENSADO (1 mm)'
              : `RÉGUA DE AÇO INOX DIN 866 • RESOLUÇÃO ${variant.resolution === 0.5 ? '0,5 mm' : '1 mm'}`}
          </text>
          <text x="0" y="24" fill="#64748B" fontSize="10">
            Arraste a borda de medição (ou use o scroll) para ajustar o comprimento medido
          </text>
          {showParallaxBanner && (
            <g transform="translate(610, -2)">
              <rect
                x="0"
                y="0"
                width="214"
                height="20"
                rx="4"
                fill="#FEF3C7"
                stroke="#B45309"
                strokeWidth="1"
              />
              <text
                x="107"
                y="13.5"
                textAnchor="middle"
                fill="#92400E"
                fontSize="10"
                fontWeight="700"
                fontFamily="ui-monospace, monospace"
              >
                PARALAXE VISUAL: {state.parallaxAngleDeg > 0 ? '+' : ''}
                {state.parallaxAngleDeg.toFixed(0)}°
              </text>
            </g>
          )}
        </g>

        {/* ==================== MODE 1: DIN 866 STEEL RULE ==================== */}
        {!isTape && (
          <g>
            {/* Precision Datum Stop Block at Left (0 mm) */}
            {viewStartMm < 1 && (
              <g>
                <rect
                  x={scaleLeftX - 24}
                  y="78"
                  width="24"
                  height="158"
                  rx="2"
                  fill="#334155"
                  stroke="#0F172A"
                  strokeWidth="1.4"
                />
                <line
                  x1={scaleLeftX - 2}
                  y1="80"
                  x2={scaleLeftX - 2}
                  y2="234"
                  stroke="#CBD5E1"
                  strokeWidth="1.2"
                />
                <text
                  x={scaleLeftX - 12}
                  y="154"
                  textAnchor="middle"
                  fill="#CBD5E1"
                  fontSize="8.5"
                  fontWeight="700"
                  transform={`rotate(-90 ${scaleLeftX - 12} 154)`}
                  fontFamily="ui-monospace, monospace"
                >
                  ENCOSTO ZERO
                </text>
              </g>
            )}

            {/* Machined Workpiece Resting Above Chamfered Ruler Edge */}
            <g
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              className={isDragging ? 'cursor-grabbing' : 'cursor-ew-resize'}
            >
              <rect
                x={Math.max(scaleLeftX, mmToX(0))}
                y="92"
                width={Math.max(18, edgeX - Math.max(scaleLeftX, mmToX(0)))}
                height="68"
                rx="2"
                fill={`url(#${uid}-block)`}
                stroke="#334155"
                strokeWidth="1.5"
                filter={`url(#${uid}-shadow)`}
              />
              <line
                x1={Math.max(scaleLeftX, mmToX(0)) + 2}
                y1="96"
                x2={edgeX - 2}
                y2="96"
                stroke="#F8FAFC"
                strokeWidth="1.6"
                opacity="0.7"
              />
              <text
                x={(Math.max(scaleLeftX, mmToX(0)) + edgeX) / 2}
                y="130"
                textAnchor="middle"
                fill="#0F172A"
                fontSize="11"
                fontWeight="700"
                fontFamily="ui-monospace, monospace"
              >
                {edgeX - Math.max(scaleLeftX, mmToX(0)) > 96
                  ? hideAnswerHints
                    ? 'PEÇA USINADA (ARRASTE A BORDA)'
                    : `PEÇA • NOMINAL ${formatBrazilianNumber(wpNominal, 1)} mm`
                  : 'PEÇA'}
              </text>

              {/* Draggable Measurement Edge Handle */}
              <line
                x1={edgeX}
                y1="82"
                x2={edgeX}
                y2="162"
                stroke="#D95D00"
                strokeWidth="2.4"
              />
              <polygon
                points={`${edgeX - 7},80 ${edgeX + 7},80 ${edgeX},91`}
                fill="#D95D00"
              />
            </g>

            {/* Parallax Sightline Ray */}
            {showParallaxBanner && (
              <g>
                {(() => {
                  const eyeShiftX = -(apparentX - edgeX) * 2.1;
                  const eyeX = clamp(edgeX + eyeShiftX, 110, VIEW_W - 110);
                  const eyeY = 50;
                  return (
                    <>
                      <ellipse
                        cx={eyeX}
                        cy={eyeY}
                        rx="13"
                        ry="7"
                        fill="#FFFFFF"
                        stroke="#B45309"
                        strokeWidth="1.6"
                      />
                      <circle cx={eyeX} cy={eyeY} r="3.5" fill="#B45309" />
                      <line
                        x1={eyeX}
                        y1={eyeY + 7}
                        x2={apparentX}
                        y2="184"
                        stroke="#B45309"
                        strokeWidth="1.6"
                        strokeDasharray="5 3"
                      />
                      <circle cx={apparentX} cy="164" r="4" fill="#B45309" />
                    </>
                  );
                })()}
              </g>
            )}

            {/* Chamfered Satin Stainless Steel Rule Body (DIN 866) */}
            <g filter={`url(#${uid}-shadow)`}>
              <rect
                x={scaleLeftX}
                y="162"
                width={scaleRightX - scaleLeftX}
                height="68"
                rx="2"
                fill={`url(#${uid}-steel-v)`}
                stroke="#475569"
                strokeWidth="1.5"
              />
              {/* Chamfered upper bevel edge */}
              <rect
                x={scaleLeftX + 1}
                y="162"
                width={scaleRightX - scaleLeftX - 2}
                height="9"
                fill="#FFFFFF"
                opacity="0.45"
              />
              <line
                x1={scaleLeftX}
                y1="171"
                x2={scaleRightX}
                y2="171"
                stroke="#94A3B8"
                strokeWidth="0.7"
              />
              <text
                x={scaleRightX - 18}
                y="218"
                textAnchor="end"
                fill="#475569"
                fontSize="9"
                fontWeight="700"
                letterSpacing="0.08em"
                fontFamily="ui-monospace, monospace"
              >
                DIN 866 • AÇO INOX TEMPERADO • 300 mm
              </text>
            </g>

            {/* Laser-Etched Ruler Graduations */}
            <g clipPath={`url(#${uid}-scale-clip)`}>
              {Array.from({ length: lastVisibleMm - firstVisibleMm + 1 }).map((_, idx) => {
                const mm = firstVisibleMm + idx;
                const x = mmToX(mm);
                const isMajor = mm % 10 === 0;
                const isFive = mm % 5 === 0 && !isMajor;
                const len = isMajor ? 25 : isFive ? 18 : 11.5;

                return (
                  <g key={`rmm-${mm}`}>
                    <line
                      x1={x}
                      y1="162"
                      x2={x}
                      y2={162 + len}
                      stroke="#0F172A"
                      strokeWidth={isMajor ? 1.5 : isFive ? 1.15 : 0.85}
                    />
                    {hasHalfMm && mm < variant.max && (
                      <line
                        x1={mmToX(mm + 0.5)}
                        y1="162"
                        x2={mmToX(mm + 0.5)}
                        y2={162 + 7.5}
                        stroke="#0F172A"
                        strokeWidth="0.65"
                      />
                    )}
                    {isMajor && (
                      <text
                        x={x}
                        y="201"
                        textAnchor="middle"
                        fill="#0F172A"
                        fontSize="10.5"
                        fontWeight="700"
                        fontFamily="ui-monospace, monospace"
                      >
                        {mm}
                      </text>
                    )}
                  </g>
                );
              })}
              {/* Projected reading line on scale */}
              <line
                x1={apparentX}
                y1="160"
                x2={apparentX}
                y2="192"
                stroke={showParallaxBanner ? '#B45309' : '#D95D00'}
                strokeWidth="1.7"
                opacity="0.8"
              />
            </g>
          </g>
        )}

        {/* ==================== MODE 2: INDUSTRIAL POCKET TAPE MEASURE ==================== */}
        {isTape && (
          <g>
            {/* Interactive External / Internal Hook Mode Toggle Buttons */}
            <g transform="translate(22, 54)">
              <g
                onClick={() => onStateChange({ tapeMode: 'external' })}
                className="cursor-pointer"
              >
                <rect
                  x="0"
                  y="0"
                  width="174"
                  height="26"
                  rx="6"
                  fill={state.tapeMode === 'external' ? '#D95D00' : '#E2E8F0'}
                  stroke={state.tapeMode === 'external' ? '#9A3412' : '#94A3B8'}
                  strokeWidth="1.2"
                />
                <text
                  x="87"
                  y="16.5"
                  textAnchor="middle"
                  fill={state.tapeMode === 'external' ? '#FFFFFF' : '#334155'}
                  fontSize="10"
                  fontWeight="700"
                  fontFamily="ui-monospace, monospace"
                >
                  PUXAR • MEDIÇÃO EXTERNA
                </text>
              </g>
              <g
                transform="translate(184, 0)"
                onClick={() => onStateChange({ tapeMode: 'internal' })}
                className="cursor-pointer"
              >
                <rect
                  x="0"
                  y="0"
                  width="174"
                  height="26"
                  rx="6"
                  fill={state.tapeMode === 'internal' ? '#D95D00' : '#E2E8F0'}
                  stroke={state.tapeMode === 'internal' ? '#9A3412' : '#94A3B8'}
                  strokeWidth="1.2"
                />
                <text
                  x="87"
                  y="16.5"
                  textAnchor="middle"
                  fill={state.tapeMode === 'internal' ? '#FFFFFF' : '#334155'}
                  fontSize="10"
                  fontWeight="700"
                  fontFamily="ui-monospace, monospace"
                >
                  EMPURRAR • MEDIÇÃO INTERNA
                </text>
              </g>
              <text
                x="374"
                y="16.5"
                fill="#475569"
                fontSize="10"
                fontFamily="ui-sans-serif, system-ui, sans-serif"
              >
                {state.tapeMode === 'external'
                  ? 'Gancho puxado (+1 mm folga): face interna do gancho coincide com 0 mm'
                  : 'Gancho empurrado (-1 mm recuo): face externa encosta na parede em 0 mm'}
              </text>
            </g>

            {/* Reference Surface Wall / Edge Demonstrating Hook Contact */}
            {viewStartMm < 1 ? (
              state.tapeMode === 'external' ? (
                <rect
                  x={scaleLeftX}
                  y="102"
                  width={Math.max(24, edgeX - scaleLeftX)}
                  height="54"
                  rx="2"
                  fill={`url(#${uid}-block)`}
                  stroke="#334155"
                  strokeWidth="1.4"
                />
              ) : (
                <g>
                  <rect
                    x={scaleLeftX - 34}
                    y="96"
                    width="34"
                    height="146"
                    fill="#334155"
                    stroke="#0F172A"
                    strokeWidth="1.4"
                  />
                  <text
                    x={scaleLeftX - 17}
                    y="168"
                    textAnchor="middle"
                    fill="#CBD5E1"
                    fontSize="8.5"
                    fontWeight="700"
                    transform={`rotate(-90 ${scaleLeftX - 17} 168)`}
                    fontFamily="ui-monospace, monospace"
                  >
                    PAREDE INTERNA
                  </text>
                </g>
              )
            ) : (
              <g transform={`translate(${scaleLeftX - 46}, 162)`}>
                <rect
                  x="0"
                  y="0"
                  width="42"
                  height="62"
                  rx="4"
                  fill="#FEF9C3"
                  stroke="#CA8A04"
                  strokeWidth="1.2"
                />
                <text
                  x="21"
                  y="28"
                  textAnchor="middle"
                  fill="#854D0E"
                  fontSize="9"
                  fontWeight="700"
                  fontFamily="ui-monospace, monospace"
                >
                  0 mm
                </text>
                <text
                  x="21"
                  y="44"
                  textAnchor="middle"
                  fill="#854D0E"
                  fontSize="11"
                  fontWeight="700"
                >
                  ···
                </text>
              </g>
            )}

            {/* Curved Yellow Coated Steel Tape Blade */}
            <g filter={`url(#${uid}-shadow)`}>
              <rect
                x={scaleLeftX}
                y="160"
                width={scaleRightX - scaleLeftX + 16}
                height="66"
                fill={`url(#${uid}-tape-blade)`}
                stroke="#854D0E"
                strokeWidth="1.4"
              />
              {/* Concave steel blade specular highlight */}
              <rect
                x={scaleLeftX}
                y="164"
                width={scaleRightX - scaleLeftX + 16}
                height="8"
                fill="#FEF9C3"
                opacity="0.45"
              />
            </g>

            {/* Tape Blade Millimeter & Centimeter Graduations */}
            <g clipPath={`url(#${uid}-scale-clip)`}>
              {Array.from({ length: lastVisibleMm - firstVisibleMm + 1 }).map((_, idx) => {
                const mm = firstVisibleMm + idx;
                const x = mmToX(mm);
                const isHundred = mm % 100 === 0;
                const isMajor = mm % 10 === 0;
                const isFive = mm % 5 === 0 && !isMajor;
                const len = isMajor ? 22 : isFive ? 15 : 9;

                return (
                  <g key={`tmm-${mm}`}>
                    <line
                      x1={x}
                      y1="160"
                      x2={x}
                      y2={160 + len}
                      stroke={isHundred ? '#B91C1C' : '#0F172A'}
                      strokeWidth={isHundred ? 1.8 : isMajor ? 1.35 : 0.85}
                    />
                    {isMajor && (
                      <text
                        x={x}
                        y="198"
                        textAnchor="middle"
                        fill={isHundred ? '#B91C1C' : '#0F172A'}
                        fontSize={isHundred ? '11.5' : '10'}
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

            {/* Realistic Riveted Steel End Hook with Slotted 1 mm Play */}
            {viewStartMm < 1 && (
              <g transform={`translate(${hookShiftPx}, 0)`}>
                <path
                  d={`M ${scaleLeftX - 5} 140
                      L ${scaleLeftX + 2} 140
                      L ${scaleLeftX + 2} 226
                      L ${scaleLeftX + 42} 226
                      L ${scaleLeftX + 42} 160
                      L ${scaleLeftX - 5} 160 Z`}
                  fill={`url(#${uid}-steel-v)`}
                  stroke="#0F172A"
                  strokeWidth="1.4"
                />
                {/* Top & bottom elongated rivet slots visibly shifting against fixed rivets */}
                <rect
                  x={scaleLeftX + 10}
                  y="172"
                  width="14"
                  height="5.5"
                  rx="2.7"
                  fill="#0F172A"
                />
                <circle
                  cx={scaleLeftX + 17 - hookShiftPx * 0.6}
                  cy="174.75"
                  r="3.4"
                  fill="#FDE68A"
                  stroke="#78350F"
                  strokeWidth="1"
                />
                <rect
                  x={scaleLeftX + 10}
                  y="206"
                  width="14"
                  height="5.5"
                  rx="2.7"
                  fill="#0F172A"
                />
                <circle
                  cx={scaleLeftX + 17 - hookShiftPx * 0.6}
                  cy="208.75"
                  r="3.4"
                  fill="#FDE68A"
                  stroke="#78350F"
                  strokeWidth="1"
                />
              </g>
            )}

            {/* Draggable Measurement Reference Pointer on Tape */}
            <g
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              className={isDragging ? 'cursor-grabbing' : 'cursor-ew-resize'}
            >
              <line
                x1={edgeX}
                y1="100"
                x2={edgeX}
                y2="232"
                stroke="#D95D00"
                strokeWidth="2.4"
              />
              <rect
                x={edgeX - 18}
                y="98"
                width="36"
                height="20"
                rx="4"
                fill="#D95D00"
                stroke="#7C2D12"
                strokeWidth="1"
              />
              <text
                x={edgeX}
                y="111.5"
                textAnchor="middle"
                fill="#FFFFFF"
                fontSize="9"
                fontWeight="700"
                fontFamily="ui-monospace, monospace"
              >
                ◄►
              </text>
            </g>

            {/* Rugged Yellow & Black Rubberized ABS Industrial Tape Measure Housing */}
            <g
              transform={`translate(${scaleRightX}, 116)`}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              className={isDragging ? 'cursor-grabbing' : 'cursor-ew-resize'}
              filter={`url(#${uid}-shadow)`}
            >
              {/* Outer Black Rubberized Overmold Bumper */}
              <path
                d="M 0 18
                   Q 0 0 24 0
                   L 124 0
                   Q 166 0 166 44
                   L 166 96
                   Q 166 128 124 128
                   L 14 128
                   Q 0 128 0 112 Z"
                fill={`url(#${uid}-tape-case)`}
                stroke="#0F172A"
                strokeWidth="2"
              />
              {/* Yellow High-Impact ABS Core Shell */}
              <path
                d="M 14 12 L 118 12 Q 152 12 152 46 L 152 92 Q 152 116 118 116 L 14 116 Z"
                fill={`url(#${uid}-tape-yellow)`}
                stroke="#713F12"
                strokeWidth="1.4"
              />
              {/* Thumb Lock Slide Switch */}
              <rect
                x="-8"
                y="32"
                width="18"
                height="30"
                rx="3"
                fill="#D95D00"
                stroke="#7C2D12"
                strokeWidth="1.3"
              />
              <line x1="-4" y1="41" x2="6" y2="41" stroke="#FDBA74" strokeWidth="1.4" />
              <line x1="-4" y1="47" x2="6" y2="47" stroke="#FDBA74" strokeWidth="1.4" />
              <line x1="-4" y1="53" x2="6" y2="53" stroke="#FDBA74" strokeWidth="1.4" />
              {/* Center Industrial Spec Badge */}
              <circle
                cx="82"
                cy="64"
                r="34"
                fill="#0F172A"
                stroke="#475569"
                strokeWidth="2"
              />
              <text
                x="82"
                y="59"
                textAnchor="middle"
                fill="#F8FAFC"
                fontSize="13"
                fontWeight="700"
                fontFamily="ui-monospace, monospace"
              >
                3 m
              </text>
              <text
                x="82"
                y="74"
                textAnchor="middle"
                fill="#FACC15"
                fontSize="8"
                fontWeight="700"
                fontFamily="ui-monospace, monospace"
              >
                16 mm • CL II
              </text>
            </g>
          </g>
        )}

        {/* ==================== BULLETPROOF 4× OPTICAL LOUPE ==================== */}
        {state.magnifierOpen && (
          <g filter={`url(#${uid}-shadow)`}>
            <line
              x1={clamp(apparentX, 80, VIEW_W - 80)}
              y1="196"
              x2={loupe.x + loupe.w / 2}
              y2={loupe.y}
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
              x={loupe.x + 14}
              y={loupe.y + 18.5}
              fill="#F8FAFC"
              fontSize="10"
              fontWeight="700"
              letterSpacing="0.06em"
              fontFamily="ui-monospace, monospace"
            >
              LUPA ÓPTICA 4× • BORDA DE LEITURA ({hasHalfMm ? '0,5 mm' : '1 mm'})
            </text>

            {/* Parallax Banner or Emerald Reading Pill in Loupe Header */}
            {showParallaxBanner && (
              <g transform={`translate(${loupe.x + 340}, ${loupe.y + 5})`}>
                <rect
                  x="0"
                  y="0"
                  width="110"
                  height="17"
                  rx="4"
                  fill="#FEF3C7"
                  stroke="#D97706"
                  strokeWidth="1"
                />
                <text
                  x="55"
                  y="11.5"
                  textAnchor="middle"
                  fill="#92400E"
                  fontSize="8.5"
                  fontWeight="700"
                  fontFamily="ui-monospace, monospace"
                >
                  PARALAXE {state.parallaxAngleDeg > 0 ? '+' : ''}
                  {state.parallaxAngleDeg.toFixed(0)}°
                </text>
              </g>
            )}
            {!hideAnswerHints && (
              <text
                x={loupe.x + loupe.w - 14}
                y={loupe.y + 18.5}
                textAnchor="end"
                fill="#4ADE80"
                fontSize="10"
                fontWeight="700"
                fontFamily="ui-monospace, monospace"
              >
                LEITURA: {reading.formattedApparent}
              </text>
            )}

            <g clipPath={`url(#${uid}-loupe-clip)`}>
              {/* Scale background */}
              <rect
                x={loupeInnerX}
                y={loupeInnerY}
                width={loupeInnerW}
                height={loupeInnerH}
                fill={isTape ? '#FEF08A' : '#E2E8F0'}
              />

              {/* Magnified Workpiece Edge above Scale */}
              <rect
                x={loupeInnerX}
                y={loupeInnerY}
                width={Math.max(0, loupeTrueEdgeX - loupeInnerX)}
                height="34"
                fill={`url(#${uid}-block)`}
                stroke="#334155"
                strokeWidth="1.2"
              />
              {/* Scale upper edge datum line */}
              <line
                x1={loupeInnerX}
                y1={loupeInnerY + 34}
                x2={loupeInnerX + loupeInnerW}
                y2={loupeInnerY + 34}
                stroke="#0F172A"
                strokeWidth="1.6"
              />

              {/* Emerald Reading Reticle Band when !hideAnswerHints */}
              {!hideAnswerHints && (
                <rect
                  x={loupeApparentX - 5}
                  y={loupeInnerY + 34}
                  width="10"
                  height={loupeInnerH - 34}
                  fill="#10B981"
                  opacity="0.22"
                />
              )}

              {/* Magnified Ticks */}
              {Array.from({ length: Math.max(0, loupeLastMm - loupeFirstMm + 1) }).map(
                (_, idx) => {
                  const mm = loupeFirstMm + idx;
                  const tx = loupeInnerX + loupeViewport.unitToPx(mm);
                  if (tx < loupeInnerX - 8 || tx > loupeInnerX + loupeInnerW + 8) {
                    return null;
                  }
                  const isMajor = mm % 10 === 0;
                  const isFive = mm % 5 === 0 && !isMajor;
                  const len = isMajor ? 44 : isFive ? 32 : 21;
                  const isAlignedInt =
                    !hideAnswerHints && Math.abs(mm - apparentMm) < 0.05;
                  const isAlignedHalf =
                    !hideAnswerHints &&
                    hasHalfMm &&
                    Math.abs(mm + 0.5 - apparentMm) < 0.05;

                  return (
                    <g key={`lrt-${mm}`}>
                      <line
                        x1={tx}
                        y1={loupeInnerY + 34}
                        x2={tx}
                        y2={loupeInnerY + 34 + len}
                        stroke={
                          isAlignedInt
                            ? '#15803D'
                            : isTape && mm % 100 === 0
                              ? '#B91C1C'
                              : '#0F172A'
                        }
                        strokeWidth={
                          isAlignedInt ? 2.6 : isMajor ? 2.1 : isFive ? 1.55 : 1.1
                        }
                      />
                      {hasHalfMm && mm < variant.max && (
                        <line
                          x1={loupeInnerX + loupeViewport.unitToPx(mm + 0.5)}
                          y1={loupeInnerY + 34}
                          x2={loupeInnerX + loupeViewport.unitToPx(mm + 0.5)}
                          y2={loupeInnerY + 34 + 14}
                          stroke={isAlignedHalf ? '#15803D' : '#0F172A'}
                          strokeWidth={isAlignedHalf ? 2.4 : 0.95}
                        />
                      )}
                      {(isMajor || isFive) && (
                        <text
                          x={tx}
                          y={loupeInnerY + 96}
                          textAnchor="middle"
                          fill={
                            isAlignedInt
                              ? '#15803D'
                              : isTape && mm % 100 === 0
                                ? '#B91C1C'
                                : '#0F172A'
                          }
                          fontSize={isMajor ? '13' : '10'}
                          fontWeight="700"
                          fontFamily="ui-monospace, monospace"
                        >
                          {mm}
                        </text>
                      )}
                    </g>
                  );
                }
              )}

              {/* True Workpiece Edge Reference (dashed when parallax active) */}
              {showParallaxBanner && (
                <line
                  x1={loupeTrueEdgeX}
                  y1={loupeInnerY}
                  x2={loupeTrueEdgeX}
                  y2={loupeInnerY + 84}
                  stroke="#475569"
                  strokeWidth="1.4"
                  strokeDasharray="3 3"
                />
              )}

              {/* Parallax Angled Sightline Ray inside Loupe */}
              {showParallaxBanner && (
                <line
                  x1={clamp(
                    loupeTrueEdgeX - (loupeApparentX - loupeTrueEdgeX) * 1.1,
                    loupeInnerX + 10,
                    loupeInnerX + loupeInnerW - 10
                  )}
                  y1={loupeInnerY}
                  x2={loupeApparentX}
                  y2={loupeInnerY + 82}
                  stroke="#B45309"
                  strokeWidth="2"
                  strokeDasharray="5 3"
                />
              )}

              {/* Reading Edge Sightline Marker in Loupe */}
              <line
                x1={loupeApparentX}
                y1={loupeInnerY + (showParallaxBanner ? 34 : 0)}
                x2={loupeApparentX}
                y2={loupeInnerY + 114}
                stroke={
                  !hideAnswerHints
                    ? '#15803D'
                    : showParallaxBanner
                      ? '#B45309'
                      : '#D95D00'
                }
                strokeWidth="2.2"
              />
              {!hideAnswerHints && (
                <circle
                  cx={loupeApparentX}
                  cy={loupeInnerY + 56}
                  r="6"
                  fill="none"
                  stroke="#15803D"
                  strokeWidth="1.8"
                />
              )}
            </g>
          </g>
        )}
      </svg>
    </div>
  );
}
