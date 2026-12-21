'use client';

import React, { useId, useRef, useState } from 'react';
import { computeRadialLoupeViewport } from '@/domain/loupe';
import type { InstrumentRenderProps } from '@/domain/types';
import { clamp, formatBrazilianNumber } from '@/domain/units';

const VIEW_W = 980;
const VIEW_H = 496;

export function BoreGaugeInstrument({
  variant,
  state,
  reading,
  workpiece,
  hideAnswerHints,
  onStateChange,
}: InstrumentRenderProps) {
  const uid = useId().replace(/:/g, '');
  const dragRef = useRef<{
    pointerId: number;
    startClientX: number;
    startRock: number;
  } | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const isHighRes = variant.resolution <= 0.001; // 0.001 mm vs 0.01 mm
  const mmPerRev = isHighRes ? 0.1 : 1.0; // 100 divisions per full dial revolution
  const masterRingMm = state.presetValue > 0 ? state.presetValue : 50;

  const rockDeg = clamp(state.rockAngleDeg, -12, 12);
  const isAtInversionPoint = Math.abs(rockDeg) < 0.25;
  const showParallaxBanner = Math.abs(state.parallaxAngleDeg) > 0.5;

  // Dial deviation (mm) relative to master ring & bezel zero (matches computeBoreGaugeReading)
  const dialDeviationMm =
    reading.canonicalApparentValue - masterRingMm - state.zeroOffset;

  // Dial indicator rotation angles (0 mm deviation -> 12 o'clock)
  const totalDivisions =
    reading.breakdown.dialDivisions !== undefined
      ? reading.breakdown.dialDivisions +
        (reading.breakdown.revolutions ?? 0) * 100
      : dialDeviationMm / variant.resolution;

  const mainNeedleDeg = (totalDivisions / 100) * 360;
  const normalizedNeedleDeg = ((mainNeedleDeg % 360) + 360) % 360;
  const exactDialDiv = ((Math.round(totalDivisions) % 100) + 100) % 100;
  const revCount = dialDeviationMm / mmPerRev;
  const subNeedleDeg = (revCount / 10) * 360;
  const fullRevs = reading.breakdown.revolutions ?? Math.trunc(revCount);

  // Pointer drag horizontally on the bore gauge stem to rock the gauge (-12°..+12°)
  const handleRockPointerDown = (e: React.PointerEvent<SVGGElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startRock: rockDeg,
    };
    setIsDragging(true);
  };

  const handleRockPointerMove = (e: React.PointerEvent<SVGGElement>) => {
    if (!dragRef.current || dragRef.current.pointerId !== e.pointerId) return;
    const dx = e.clientX - dragRef.current.startClientX;
    const nextRock = clamp(
      Number((dragRef.current.startRock + dx * 0.14).toFixed(1)),
      -12,
      12
    );
    if (Math.abs(nextRock - state.rockAngleDeg) > 0.01) {
      onStateChange({ rockAngleDeg: nextRock });
    }
  };

  const handleRockPointerUp = (e: React.PointerEvent<SVGGElement>) => {
    if (dragRef.current && dragRef.current.pointerId === e.pointerId) {
      e.currentTarget.releasePointerCapture(e.pointerId);
      dragRef.current = null;
      setIsDragging(false);
    }
  };

  const handleWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    const dir = e.deltaY < 0 ? 0.5 : -0.5;
    const nextRock = clamp(Number((rockDeg + dir).toFixed(1)), -12, 12);
    onStateChange({ rockAngleDeg: nextRock });
  };

  const handleZeroOnMasterRing = () => {
    onStateChange({
      zeroOffset: 0,
      rockAngleDeg: 0,
    });
  };

  // Visual geometry of bore cutaway (left-center) and coupled dial indicator (right-top)
  const boreCenterX = 310;
  const boreTopY = 232;
  const boreBottomY = 440;
  const baseHalfW = 74;

  // Geometric defect visual cues (ovality & taper)
  const hasOvality =
    workpiece.defect.type === 'ovality' && workpiece.defect.amplitude > 0;
  const hasTaper =
    workpiece.defect.type === 'taper' && workpiece.defect.amplitude > 0;
  const taperSlopePx = hasTaper ? 12 : 0;
  const ovalFactor = hasOvality
    ? Math.cos(((state.workpieceAngleDeg * 2) * Math.PI) / 180) * 7
    : 0;
  const axialFrac = clamp(state.workpiecePositionMm / 100, 0, 1);
  const headY = boreTopY + 54 + axialFrac * 100;

  // Main Mitutoyo 511 dial center
  const dialCx = 695;
  const dialCy = 198;
  const dialR = 126;

  // ==================== DUAL-ZONE DIAL LOUPE (computeRadialLoupeViewport) ====================
  const loupe = { x: 472, y: 342, w: 488, h: 142 };
  const innerX = loupe.x + 8;
  const innerY = loupe.y + 28;
  const innerW = loupe.w - 16; // 472 px
  const innerH = loupe.h - 36; // 106 px
  const panel1W = 304;
  const panelGap = 10;
  const panel2X = innerX + panel1W + panelGap;
  const panel2W = innerW - panel1W - panelGap; // 158 px

  const visibleArcDeg = 54; // 15 dial divisions cleanly magnified across Panel 1
  const radialViewport = computeRadialLoupeViewport({
    pointerAngleDeg: normalizedNeedleDeg,
    visibleArcDeg,
  });

  // Magnified optical arc circle centered below Panel 1 so needle tip is ALWAYS dead center
  const arcR = 320;
  const arcCx = innerX + panel1W / 2;
  const arcCy = innerY + 26 + arcR;

  return (
    <div className="relative w-full select-none">
      <svg
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        onWheel={handleWheel}
        className="w-full h-auto rounded-xl bg-slate-100 border border-slate-300 shadow-inner"
        role="img"
        aria-label={`Simulador de Súbito (Medidor Interno) - ${variant.label}`}
      >
        <defs>
          <linearGradient id={`${uid}-steel-h`} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#94A3B8" />
            <stop offset="28%" stopColor="#F8FAFC" />
            <stop offset="65%" stopColor="#CBD5E1" />
            <stop offset="100%" stopColor="#64748B" />
          </linearGradient>

          <linearGradient id={`${uid}-bezel`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#E2E8F0" />
            <stop offset="45%" stopColor="#94A3B8" />
            <stop offset="100%" stopColor="#334155" />
          </linearGradient>

          <linearGradient id={`${uid}-bore-metal`} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#64748B" />
            <stop offset="50%" stopColor="#94A3B8" />
            <stop offset="100%" stopColor="#475569" />
          </linearGradient>

          <linearGradient id={`${uid}-ring-master`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#FEF3C7" />
            <stop offset="35%" stopColor="#D97706" />
            <stop offset="100%" stopColor="#92400E" />
          </linearGradient>

          <pattern
            id={`${uid}-hatch`}
            width="9"
            height="9"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <line
              x1="0"
              y1="0"
              x2="0"
              y2="9"
              stroke="#334155"
              strokeWidth="1.2"
              opacity="0.45"
            />
          </pattern>

          <pattern id={`${uid}-grip-ribs`} width="24" height="6" patternUnits="userSpaceOnUse">
            <rect width="24" height="6" fill="#1E293B" />
            <line x1="0" y1="2.5" x2="24" y2="2.5" stroke="#475569" strokeWidth="1.4" />
          </pattern>

          <clipPath id={`${uid}-loupe-p1`}>
            <rect x={innerX} y={innerY + 16} width={panel1W} height={innerH - 16} rx="4" />
          </clipPath>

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
            SÚBITO (MEDIDOR INTERNO SÉRIE 511) • {variant.shortLabel.toUpperCase()}
          </text>
          <text x="0" y="24" fill="#64748B" fontSize="10">
            Arraste a haste lateralmente para balançar o súbito e encontrar o ponto de inversão (leitura mínima)
          </text>
          {showParallaxBanner && (
            <g transform="translate(720, -2)">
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

        {/* ==================== MASTER RING REFERENCE CARD (ANEL PADRÃO) ==================== */}
        <g transform="translate(22, 62)" filter={`url(#${uid}-shadow)`}>
          <rect
            x="0"
            y="0"
            width="168"
            height="148"
            rx="10"
            fill="#FFFFFF"
            stroke="#CBD5E1"
            strokeWidth="1.5"
          />
          <text
            x="84"
            y="20"
            textAnchor="middle"
            fill="#B45309"
            fontSize="9.5"
            fontWeight="700"
            letterSpacing="0.06em"
            fontFamily="ui-monospace, monospace"
          >
            ANEL PADRÃO REF.
          </text>

          <circle
            cx="84"
            cy="64"
            r="30"
            fill="none"
            stroke={`url(#${uid}-ring-master)`}
            strokeWidth="12"
          />
          <circle cx="84" cy="64" r="24" fill="#F8FAFC" stroke="#92400E" strokeWidth="1" />
          <text
            x="84"
            y="67"
            textAnchor="middle"
            fill="#0F172A"
            fontSize="10.5"
            fontWeight="700"
            fontFamily="ui-monospace, monospace"
          >
            Ø {formatBrazilianNumber(masterRingMm, 2)}
          </text>

          <g
            transform="translate(12, 108)"
            onClick={handleZeroOnMasterRing}
            className="cursor-pointer"
          >
            <rect
              x="0"
              y="0"
              width="144"
              height="28"
              rx="6"
              fill="#D95D00"
              stroke="#9A3412"
              strokeWidth="1.2"
            />
            <text
              x="72"
              y="17.5"
              textAnchor="middle"
              fill="#FFFFFF"
              fontSize="9.5"
              fontWeight="700"
              fontFamily="ui-monospace, monospace"
            >
              Zerar no Anel Padrão
            </text>
          </g>
        </g>

        {/* ==================== OVALITY / TAPER GEOMETRY CUE BADGE ==================== */}
        {(hasOvality || hasTaper) && (
          <g transform="translate(22, 224)">
            <rect
              x="0"
              y="0"
              width="168"
              height="92"
              rx="8"
              fill="#FEF3C7"
              stroke="#B45309"
              strokeWidth="1.2"
            />
            <text
              x="84"
              y="18"
              textAnchor="middle"
              fill="#92400E"
              fontSize="9.5"
              fontWeight="700"
              fontFamily="ui-monospace, monospace"
            >
              {hasOvality ? 'DEFEITO: OVALIZAÇÃO' : 'DEFEITO: CONICIDADE'}
            </text>
            {hasOvality ? (
              <g transform="translate(84, 54)">
                <ellipse
                  cx="0"
                  cy="0"
                  rx="30"
                  ry="20"
                  fill="#FFFBEB"
                  stroke="#B45309"
                  strokeWidth="1.8"
                  strokeDasharray="4 2"
                />
                <line
                  x1={-28 * Math.cos((state.workpieceAngleDeg * Math.PI) / 180)}
                  y1={-28 * Math.sin((state.workpieceAngleDeg * Math.PI) / 180)}
                  x2={28 * Math.cos((state.workpieceAngleDeg * Math.PI) / 180)}
                  y2={28 * Math.sin((state.workpieceAngleDeg * Math.PI) / 180)}
                  stroke="#D95D00"
                  strokeWidth="2"
                />
                <text
                  x="0"
                  y="34"
                  textAnchor="middle"
                  fill="#78350F"
                  fontSize="8.5"
                  fontFamily="ui-monospace, monospace"
                >
                  Eixo: {Math.round(state.workpieceAngleDeg)}°
                </text>
              </g>
            ) : (
              <g transform="translate(84, 54)">
                <polygon
                  points="-26,-18 26,-18 18,18 -18,18"
                  fill="#FFFBEB"
                  stroke="#B45309"
                  strokeWidth="1.8"
                />
                <line
                  x1="-22"
                  y1={-14 + axialFrac * 28}
                  x2="22"
                  y2={-14 + axialFrac * 28}
                  stroke="#D95D00"
                  strokeWidth="2"
                />
                <text
                  x="0"
                  y="34"
                  textAnchor="middle"
                  fill="#78350F"
                  fontSize="8.5"
                  fontFamily="ui-monospace, monospace"
                >
                  Prof.: {Math.round(state.workpiecePositionMm)} mm
                </text>
              </g>
            )}
          </g>
        )}

        {/* ==================== CYLINDRICAL BORE CUTAWAY & ROCKING BORE GAUGE ==================== */}
        <g>
          {/* Left Cutaway Cylinder Wall */}
          <path
            d={`M 204 ${boreTopY}
                L ${boreCenterX - baseHalfW - ovalFactor} ${boreTopY}
                L ${boreCenterX - baseHalfW - ovalFactor + taperSlopePx} ${boreBottomY}
                L 204 ${boreBottomY} Z`}
            fill={`url(#${uid}-bore-metal)`}
            stroke="#334155"
            strokeWidth="1.6"
          />
          <path
            d={`M 204 ${boreTopY}
                L ${boreCenterX - baseHalfW - ovalFactor} ${boreTopY}
                L ${boreCenterX - baseHalfW - ovalFactor + taperSlopePx} ${boreBottomY}
                L 204 ${boreBottomY} Z`}
            fill={`url(#${uid}-hatch)`}
          />

          {/* Right Cutaway Cylinder Wall */}
          <path
            d={`M ${boreCenterX + baseHalfW + ovalFactor} ${boreTopY}
                L 446 ${boreTopY}
                L 446 ${boreBottomY}
                L ${boreCenterX + baseHalfW + ovalFactor - taperSlopePx} ${boreBottomY} Z`}
            fill={`url(#${uid}-bore-metal)`}
            stroke="#334155"
            strokeWidth="1.6"
          />
          <path
            d={`M ${boreCenterX + baseHalfW + ovalFactor} ${boreTopY}
                L 446 ${boreTopY}
                L 446 ${boreBottomY}
                L ${boreCenterX + baseHalfW + ovalFactor - taperSlopePx} ${boreBottomY} Z`}
            fill={`url(#${uid}-hatch)`}
          />

          {/* Ground Bore Interior Walls */}
          <line
            x1={boreCenterX - baseHalfW - ovalFactor}
            y1={boreTopY}
            x2={boreCenterX - baseHalfW - ovalFactor + taperSlopePx}
            y2={boreBottomY}
            stroke="#0F172A"
            strokeWidth="2.4"
          />
          <line
            x1={boreCenterX + baseHalfW + ovalFactor}
            y1={boreTopY}
            x2={boreCenterX + baseHalfW + ovalFactor - taperSlopePx}
            y2={boreBottomY}
            stroke="#0F172A"
            strokeWidth="2.4"
          />

          {/* True Perpendicular Centerline Reference */}
          <line
            x1={boreCenterX}
            y1="82"
            x2={boreCenterX}
            y2={boreBottomY + 14}
            stroke="#94A3B8"
            strokeWidth="1.2"
            strokeDasharray="6 4"
          />

          {/* Rocking Mitutoyo 511 Bore Gauge Assembly */}
          <g
            transform={`rotate(${rockDeg}, ${boreCenterX}, ${headY})`}
            onPointerDown={handleRockPointerDown}
            onPointerMove={handleRockPointerMove}
            onPointerUp={handleRockPointerUp}
            onPointerCancel={handleRockPointerUp}
            className={isDragging ? 'cursor-grabbing' : 'cursor-ew-resize'}
          >
            {/* Chrome Tubular Stem */}
            <rect
              x={boreCenterX - 7}
              y="72"
              width="14"
              height={headY - 72}
              fill={`url(#${uid}-steel-h)`}
              stroke="#334155"
              strokeWidth="1.2"
            />
            {/* Ribbed Thermal Insulating Grip Sleeve */}
            <rect
              x={boreCenterX - 13}
              y="102"
              width="26"
              height="90"
              rx="4"
              fill={`url(#${uid}-grip-ribs)`}
              stroke="#0F172A"
              strokeWidth="1.4"
            />
            <rect
              x={boreCenterX - 13}
              y="108"
              width="26"
              height="5"
              fill="#D95D00"
            />
            <rect
              x={boreCenterX - 13}
              y="180"
              width="26"
              height="5"
              fill="#D95D00"
            />

            {/* Top Dial Stem Mounting Clamp */}
            <rect
              x={boreCenterX - 16}
              y="60"
              width="32"
              height="18"
              rx="3"
              fill="#475569"
              stroke="#0F172A"
              strokeWidth="1.2"
            />

            {/* Precision 2-Point Head Housing */}
            <rect
              x={boreCenterX - 16}
              y={headY - 20}
              width="32"
              height="40"
              rx="4"
              fill={`url(#${uid}-steel-h)`}
              stroke="#334155"
              strokeWidth="1.4"
            />

            {/* Spring-Loaded Self-Centering Bridge & Contact Shoes */}
            <path
              d={`M ${boreCenterX - 14} ${headY - 22}
                  Q ${boreCenterX - 46} ${headY - 28} ${boreCenterX - 66} ${headY - 16}
                  L ${boreCenterX - 66} ${headY + 16}
                  Q ${boreCenterX - 46} ${headY + 28} ${boreCenterX - 14} ${headY + 22}`}
              fill="none"
              stroke="#64748B"
              strokeWidth="4.2"
              strokeLinecap="round"
            />
            <circle cx={boreCenterX - 66} cy={headY - 15} r="3.5" fill="#1E293B" />
            <circle cx={boreCenterX - 66} cy={headY + 15} r="3.5" fill="#1E293B" />

            {/* Fixed Left Interchangeable Anvil with Carbide Tip */}
            <rect
              x={boreCenterX - baseHalfW + 3}
              y={headY - 6}
              width={baseHalfW - 17}
              height="12"
              rx="2"
              fill={`url(#${uid}-steel-h)`}
              stroke="#334155"
              strokeWidth="1.2"
            />
            <circle cx={boreCenterX - baseHalfW + 3} cy={headY} r="5.2" fill="#0F172A" />
            <circle cx={boreCenterX - baseHalfW + 1.5} cy={headY - 1.5} r="1.5" fill="#94A3B8" />

            {/* Movable Right Carbide Measuring Plunger */}
            <rect
              x={boreCenterX + 14}
              y={headY - 5}
              width={baseHalfW - 17}
              height="10"
              rx="2"
              fill={`url(#${uid}-steel-h)`}
              stroke="#334155"
              strokeWidth="1.2"
            />
            <circle
              cx={boreCenterX + baseHalfW - 3}
              cy={headY}
              r="5.2"
              fill="#D95D00"
              stroke="#7C2D12"
              strokeWidth="1"
            />
          </g>

          {/* Rocking Drag Arc & Inversion Point Status Pill */}
          <g transform={`translate(${boreCenterX}, 470)`}>
            <rect
              x="-130"
              y="-14"
              width="260"
              height="24"
              rx="12"
              fill={isAtInversionPoint ? '#DCFCE7' : '#FEF3C7'}
              stroke={isAtInversionPoint ? '#15803D' : '#B45309'}
              strokeWidth="1.3"
            />
            <text
              x="0"
              y="2"
              textAnchor="middle"
              fill={isAtInversionPoint ? '#15803D' : '#92400E'}
              fontSize="10"
              fontWeight="700"
              fontFamily="ui-monospace, monospace"
            >
              {isAtInversionPoint
                ? `PONTO DE INVERSÃO ATINGIDO (${rockDeg.toFixed(1)}°)`
                : `BALANÇO: ${rockDeg > 0 ? '+' : ''}${rockDeg.toFixed(1)}° • PROCURE O MÍNIMO`}
            </text>
          </g>
        </g>

        {/* Mechanical Link Line from Stem Top to Coupled Dial Indicator */}
        <path
          d={`M ${boreCenterX + 16} 69 L 505 69 L 568 136`}
          fill="none"
          stroke="#64748B"
          strokeWidth="2.4"
          strokeDasharray="6 4"
        />

        {/* ==================== MITUTOYO-STYLE WHITE/IVORY DIAL INDICATOR HEAD ==================== */}
        <g filter={`url(#${uid}-shadow)`}>
          {/* Stem Collar below Dial */}
          <rect
            x={dialCx - 12}
            y={dialCy + dialR - 4}
            width="24"
            height="32"
            rx="3"
            fill={`url(#${uid}-steel-h)`}
            stroke="#334155"
            strokeWidth="1.3"
          />

          {/* Bezel Clamp Knurled Screw at 2 o'clock */}
          <g transform={`translate(${dialCx + dialR * 0.85}, ${dialCy - dialR * 0.72}) rotate(40)`}>
            <rect x="-5" y="-12" width="10" height="14" rx="2" fill="#475569" stroke="#0F172A" strokeWidth="1.1" />
          </g>

          {/* Outer Knurled Bezel Ring */}
          <circle
            cx={dialCx}
            cy={dialCy}
            r={dialR + 14}
            fill={`url(#${uid}-bezel)`}
            stroke="#1E293B"
            strokeWidth="2"
          />
          <circle
            cx={dialCx}
            cy={dialCy}
            r={dialR + 2}
            fill="#1E293B"
            stroke="#0F172A"
            strokeWidth="1.5"
          />
          {/* Mitutoyo Warm Anti-Glare Ivory/White Dial Face */}
          <circle
            cx={dialCx}
            cy={dialCy}
            r={dialR - 3}
            fill="#FFFDF7"
            stroke="#CBD5E1"
            strokeWidth="1.2"
          />

          {/* 100 Precision Radial Graduations */}
          {Array.from({ length: 100 }).map((_, idx) => {
            const angleRad = ((idx * 3.6 - 90) * Math.PI) / 180;
            const isTen = idx % 10 === 0;
            const isFive = idx % 5 === 0 && !isTen;
            const outerR = dialR - 9;
            const innerR = outerR - (isTen ? 18 : isFive ? 12 : 7);

            const x1 = dialCx + Math.cos(angleRad) * outerR;
            const y1 = dialCy + Math.sin(angleRad) * outerR;
            const x2 = dialCx + Math.cos(angleRad) * innerR;
            const y2 = dialCy + Math.sin(angleRad) * innerR;

            const labelR = dialR - 37;
            const lx = dialCx + Math.cos(angleRad) * labelR;
            const ly = dialCy + Math.sin(angleRad) * labelR;

            return (
              <g key={`bd-${idx}`}>
                <line
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke={idx === 0 ? '#D95D00' : '#0F172A'}
                  strokeWidth={idx === 0 ? 2.2 : isTen ? 1.6 : isFive ? 1.15 : 0.75}
                />
                {isTen && (
                  <text
                    x={lx}
                    y={ly + 4}
                    textAnchor="middle"
                    fill={idx === 0 ? '#D95D00' : '#0F172A'}
                    fontSize="11.5"
                    fontWeight="700"
                    fontFamily="ui-monospace, monospace"
                  >
                    {idx}
                  </text>
                )}
              </g>
            );
          })}

          {/* Dial Face Technical Legend */}
          <text
            x={dialCx}
            y={dialCy - 46}
            textAnchor="middle"
            fill="#334155"
            fontSize="9.5"
            fontWeight="700"
            fontFamily="ui-monospace, monospace"
          >
            {isHighRes ? '0,001 mm • 100 div' : '0,01 mm • 100 div'}
          </text>
          <text
            x={dialCx}
            y={dialCy + 54}
            textAnchor="middle"
            fill="#64748B"
            fontSize="8.5"
            fontWeight="700"
            fontFamily="ui-monospace, monospace"
          >
            REF: Ø {formatBrazilianNumber(masterRingMm, 2)} mm
          </text>

          {/* Sub-Dial: Revolution Counter */}
          <g transform={`translate(${dialCx - 38}, ${dialCy + 22})`}>
            <circle
              cx="0"
              cy="0"
              r="24"
              fill="#F8FAFC"
              stroke="#475569"
              strokeWidth="1.2"
            />
            {Array.from({ length: 10 }).map((_, rIdx) => {
              const a = ((rIdx * 36 - 90) * Math.PI) / 180;
              return (
                <g key={`sub-${rIdx}`}>
                  <line
                    x1={Math.cos(a) * 21}
                    y1={Math.sin(a) * 21}
                    x2={Math.cos(a) * 16}
                    y2={Math.sin(a) * 16}
                    stroke="#0F172A"
                    strokeWidth="1"
                  />
                  {rIdx % 2 === 0 && (
                    <text
                      x={Math.cos(a) * 11}
                      y={Math.sin(a) * 11 + 2.5}
                      textAnchor="middle"
                      fill="#0F172A"
                      fontSize="6.5"
                      fontWeight="700"
                      fontFamily="ui-monospace, monospace"
                    >
                      {rIdx}
                    </text>
                  )}
                </g>
              );
            })}
            <g transform={`rotate(${subNeedleDeg})`}>
              <line
                x1="0"
                y1="5"
                x2="0"
                y2="-16"
                stroke="#B45309"
                strokeWidth="1.8"
                strokeLinecap="round"
              />
              <circle cx="0" cy="0" r="2.5" fill="#0F172A" />
            </g>
          </g>

          {/* Main Precision Pointer Needle */}
          <g transform={`translate(${dialCx}, ${dialCy}) rotate(${mainNeedleDeg})`}>
            <line
              x1="0"
              y1="28"
              x2="0"
              y2="0"
              stroke="#0F172A"
              strokeWidth="3.5"
              strokeLinecap="round"
            />
            <polygon points="-2.4,0 2.4,0 0.7,-106 -0.7,-106" fill="#D95D00" />
            <circle cx="0" cy="0" r="8" fill="#1E293B" stroke="#94A3B8" strokeWidth="1.6" />
            <circle cx="0" cy="0" r="3" fill="#CBD5E1" />
          </g>

          {/* Educational Deviation Pill (hidden when hideAnswerHints is true) */}
          {!hideAnswerHints && (
            <g transform={`translate(${dialCx}, ${dialCy + 80})`}>
              <rect
                x="-64"
                y="-11"
                width="128"
                height="19"
                rx="4"
                fill="#F1F5F9"
                stroke="#CBD5E1"
                strokeWidth="1"
              />
              <text
                x="0"
                y="2"
                textAnchor="middle"
                fill="#0F172A"
                fontSize="9.5"
                fontWeight="700"
                fontFamily="ui-monospace, monospace"
              >
                Δ {dialDeviationMm >= 0 ? '+' : ''}
                {formatBrazilianNumber(dialDeviationMm, isHighRes ? 3 : 2)} mm
              </text>
            </g>
          )}
        </g>

        {/* ==================== DUAL-ZONE DIAL OPTICAL LOUPE (computeRadialLoupeViewport) ==================== */}
        {state.magnifierOpen && (
          <g filter={`url(#${uid}-shadow)`}>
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
              y={loupe.y + 18.5}
              fill="#F8FAFC"
              fontSize="9.5"
              fontWeight="700"
              letterSpacing="0.05em"
              fontFamily="ui-monospace, monospace"
            >
              LUPA DUPLA DO MOSTRADOR • PONTEIRO + VOLTAS ({isHighRes ? '0,001' : '0,01'} mm/div)
            </text>
            {showParallaxBanner && (
              <g transform={`translate(${loupe.x + loupe.w - 80}, ${loupe.y + 5})`}>
                <rect
                  x="0"
                  y="0"
                  width="70"
                  height="16"
                  rx="4"
                  fill="#FEF3C7"
                  stroke="#D97706"
                  strokeWidth="0.9"
                />
                <text
                  x="35"
                  y="11"
                  textAnchor="middle"
                  fill="#92400E"
                  fontSize="8"
                  fontWeight="700"
                  fontFamily="ui-monospace, monospace"
                >
                  PAR {state.parallaxAngleDeg > 0 ? '+' : ''}
                  {state.parallaxAngleDeg.toFixed(0)}°
                </text>
              </g>
            )}

            {/* ===== PANEL 1 (LEFT): ZOOMED MAIN POINTER TIP + CURVED DIAL ARC ===== */}
            <g>
              <rect
                x={innerX}
                y={innerY}
                width={panel1W}
                height="16"
                rx="3"
                fill="#1E293B"
              />
              <circle cx={innerX + 8} cy={innerY + 8} r="2.8" fill="#D95D00" />
              <text
                x={innerX + 16}
                y={innerY + 11}
                fill="#E2E8F0"
                fontSize="8"
                fontWeight="700"
                letterSpacing="0.05em"
                fontFamily="ui-monospace, monospace"
              >
                PONTA DO PONTEIRO PRINCIPAL (ARCO AMPLIADO)
              </text>

              <g clipPath={`url(#${uid}-loupe-p1)`}>
                <rect
                  x={innerX}
                  y={innerY + 16}
                  width={panel1W}
                  height={innerH - 16}
                  fill="#FFFDF7"
                />
                {/* Magnified outer dial rim curve */}
                <circle
                  cx={arcCx}
                  cy={arcCy}
                  r={arcR + 4}
                  fill="none"
                  stroke="#CBD5E1"
                  strokeWidth="2"
                />

                {/* Magnified Radial Graduations within [startAngleDeg, endAngleDeg] */}
                {Array.from({ length: 100 }).map((_, idx) => {
                  const tickDeg = idx * 3.6;
                  const deltaDeg =
                    (((tickDeg - radialViewport.centerAngleDeg + 540) % 360) + 360) %
                      360 -
                    180;
                  if (Math.abs(deltaDeg) > visibleArcDeg / 2 + 5) return null;

                  const rad = ((deltaDeg - 90) * Math.PI) / 180;
                  const isTen = idx % 10 === 0;
                  const isFive = idx % 5 === 0 && !isTen;
                  const isExactMatch = !hideAnswerHints && idx === exactDialDiv;
                  const tickLen = isTen ? 28 : isFive ? 20 : 13;

                  const x1 = arcCx + Math.cos(rad) * arcR;
                  const y1 = arcCy + Math.sin(rad) * arcR;
                  const x2 = arcCx + Math.cos(rad) * (arcR - tickLen);
                  const y2 = arcCy + Math.sin(rad) * (arcR - tickLen);
                  const lx = arcCx + Math.cos(rad) * (arcR - 42);
                  const ly = arcCy + Math.sin(rad) * (arcR - 42);

                  return (
                    <g key={`rl-${idx}`}>
                      {isExactMatch && (
                        <line
                          x1={x1}
                          y1={y1}
                          x2={arcCx + Math.cos(rad) * (arcR - 54)}
                          y2={arcCy + Math.sin(rad) * (arcR - 54)}
                          stroke="#10B981"
                          strokeWidth="7"
                          opacity="0.24"
                        />
                      )}
                      <line
                        x1={x1}
                        y1={y1}
                        x2={x2}
                        y2={y2}
                        stroke={
                          isExactMatch
                            ? '#15803D'
                            : idx === 0
                              ? '#D95D00'
                              : '#0F172A'
                        }
                        strokeWidth={
                          isExactMatch ? 2.6 : isTen ? 2 : isFive ? 1.45 : 1
                        }
                      />
                      {(isTen || isFive || isExactMatch) && (
                        <text
                          x={lx}
                          y={ly + 4}
                          textAnchor="middle"
                          fill={
                            isExactMatch
                              ? '#15803D'
                              : idx === 0
                                ? '#D95D00'
                                : '#0F172A'
                          }
                          fontSize={isTen ? '12' : '9.5'}
                          fontWeight="700"
                          fontFamily="ui-monospace, monospace"
                        >
                          {idx}
                        </text>
                      )}
                    </g>
                  );
                })}

                {/* Magnified Pointer Needle Tip (guaranteed non-clipping via pointerOffsetDeg) */}
                <g
                  transform={`translate(${arcCx}, ${arcCy}) rotate(${radialViewport.pointerOffsetDeg})`}
                >
                  <polygon
                    points={`-4,${-arcR + 86} 4,${-arcR + 86} 1,${-arcR + 4} -1,${-arcR + 4}`}
                    fill="#D95D00"
                  />
                  {!hideAnswerHints && (
                    <circle
                      cx="0"
                      cy={-arcR + 14}
                      r="7"
                      fill="none"
                      stroke="#15803D"
                      strokeWidth="1.8"
                    />
                  )}
                </g>

                {/* Emerald Exact-Division Pill (ONLY when !hideAnswerHints) */}
                {!hideAnswerHints && (
                  <g transform={`translate(${innerX + panel1W / 2}, ${innerY + innerH - 11})`}>
                    <rect
                      x="-96"
                      y="-8.5"
                      width="192"
                      height="16"
                      rx="8"
                      fill="#0F172A"
                      fillOpacity="0.88"
                      stroke="#10B981"
                      strokeWidth="1"
                    />
                    <text
                      x="0"
                      y="2.5"
                      textAnchor="middle"
                      fill="#4ADE80"
                      fontSize="8.5"
                      fontWeight="700"
                      fontFamily="ui-monospace, monospace"
                    >
                      DIV {exactDialDiv} • Δ {dialDeviationMm >= 0 ? '+' : ''}
                      {formatBrazilianNumber(dialDeviationMm, isHighRes ? 3 : 2)} mm
                    </text>
                  </g>
                )}
              </g>

              <rect
                x={innerX}
                y={innerY}
                width={panel1W}
                height={innerH}
                rx="4"
                fill="none"
                stroke="#475569"
                strokeWidth="1.1"
              />
            </g>

            {/* ===== PANEL 2 (RIGHT): REVOLUTION COUNTER + INVERSION-POINT INDICATOR ===== */}
            <g>
              <rect
                x={panel2X}
                y={innerY}
                width={panel2W}
                height={innerH}
                rx="4"
                fill="#1E293B"
                stroke="#475569"
                strokeWidth="1.1"
              />
              <text
                x={panel2X + panel2W / 2}
                y={innerY + 12}
                textAnchor="middle"
                fill="#E2E8F0"
                fontSize="8"
                fontWeight="700"
                letterSpacing="0.05em"
                fontFamily="ui-monospace, monospace"
              >
                CONTADOR &amp; INVERSÃO
              </text>

              {/* Top section: Zoomed Revolution Sub-Dial */}
              <g transform={`translate(${panel2X + 34}, ${innerY + 42})`}>
                <circle
                  cx="0"
                  cy="0"
                  r="22"
                  fill="#FFFDF7"
                  stroke="#94A3B8"
                  strokeWidth="1.2"
                />
                {Array.from({ length: 10 }).map((_, rIdx) => {
                  const a = ((rIdx * 36 - 90) * Math.PI) / 180;
                  return (
                    <g key={`lsub-${rIdx}`}>
                      <line
                        x1={Math.cos(a) * 19}
                        y1={Math.sin(a) * 19}
                        x2={Math.cos(a) * 14.5}
                        y2={Math.sin(a) * 14.5}
                        stroke="#0F172A"
                        strokeWidth="1"
                      />
                      {rIdx % 2 === 0 && (
                        <text
                          x={Math.cos(a) * 10}
                          y={Math.sin(a) * 10 + 2.5}
                          textAnchor="middle"
                          fill="#0F172A"
                          fontSize="6.5"
                          fontWeight="700"
                          fontFamily="ui-monospace, monospace"
                        >
                          {rIdx}
                        </text>
                      )}
                    </g>
                  );
                })}
                <g transform={`rotate(${subNeedleDeg})`}>
                  <line
                    x1="0"
                    y1="4"
                    x2="0"
                    y2="-15"
                    stroke="#D95D00"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                  <circle cx="0" cy="0" r="2.5" fill="#0F172A" />
                </g>
              </g>

              {/* Revolution numeric summary */}
              <text
                x={panel2X + 64}
                y={innerY + 34}
                fill="#CBD5E1"
                fontSize="8"
                fontWeight="700"
                fontFamily="ui-monospace, monospace"
              >
                VOLTAS:
              </text>
              <text
                x={panel2X + 64}
                y={innerY + 48}
                fill="#F8FAFC"
                fontSize="11"
                fontWeight="700"
                fontFamily="ui-monospace, monospace"
              >
                {hideAnswerHints
                  ? 'LER SUB'
                  : `${fullRevs >= 0 ? '+' : ''}${fullRevs} (${formatBrazilianNumber(mmPerRev, isHighRes ? 1 : 0)}mm)`}
              </text>

              {/* Bottom section: Live Inversion-Point Meter (-12° .. 0° .. +12°) */}
              <g transform={`translate(${panel2X + 10}, ${innerY + 72})`}>
                <text
                  x="0"
                  y="0"
                  fill={isAtInversionPoint ? '#4ADE80' : '#FCD34D'}
                  fontSize="7.8"
                  fontWeight="700"
                  fontFamily="ui-monospace, monospace"
                >
                  {isAtInversionPoint
                    ? '● PONTO MÍNIMO (0°)'
                    : `▲ BALANÇO: ${rockDeg > 0 ? '+' : ''}${rockDeg.toFixed(1)}°`}
                </text>
                {/* Meter track */}
                <rect
                  x="0"
                  y="7"
                  width={panel2W - 20}
                  height="10"
                  rx="5"
                  fill="#0F172A"
                  stroke="#475569"
                  strokeWidth="0.9"
                />
                {/* Center 0° emerald target zone */}
                <rect
                  x={(panel2W - 20) / 2 - 7}
                  y="7.5"
                  width="14"
                  height="9"
                  rx="2"
                  fill="#15803D"
                  opacity="0.7"
                />
                {/* Current rocking angle marker */}
                <circle
                  cx={((rockDeg + 12) / 24) * (panel2W - 20)}
                  cy="12"
                  r="4.5"
                  fill={isAtInversionPoint ? '#4ADE80' : '#F59E0B'}
                  stroke="#0F172A"
                  strokeWidth="1.2"
                />
                <text
                  x="0"
                  y="26"
                  fill="#94A3B8"
                  fontSize="7"
                  fontFamily="ui-monospace, monospace"
                >
                  -12°
                </text>
                <text
                  x={(panel2W - 20) / 2}
                  y="26"
                  textAnchor="middle"
                  fill="#4ADE80"
                  fontSize="7"
                  fontWeight="700"
                  fontFamily="ui-monospace, monospace"
                >
                  0°
                </text>
                <text
                  x={panel2W - 20}
                  y="26"
                  textAnchor="end"
                  fill="#94A3B8"
                  fontSize="7"
                  fontFamily="ui-monospace, monospace"
                >
                  +12°
                </text>
              </g>
            </g>
          </g>
        )}
      </svg>
    </div>
  );
}
