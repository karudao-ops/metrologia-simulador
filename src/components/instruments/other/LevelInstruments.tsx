'use client';

import React, { useRef, useState } from 'react';
import { computeLinearScaleLoupeViewport } from '@/domain/loupe';
import type { InstrumentRenderProps } from '@/domain/types';
import {
  clamp,
  degToMmPerM,
  degToPercentSlope,
  formatBrazilianNumber,
  quantizeToResolution,
} from '@/domain/units';

const BASE_LENGTH_OPTIONS = [200, 500, 1000, 2000] as const;

export function SpiritLevelInstrument({
  variant,
  state,
  reading,
  hideAnswerHints,
  onStateChange,
}: InstrumentRenderProps) {
  const [dragging, setDragging] = useState(false);
  const dragRef = useRef({ startY: 0, startRaw: 0 });

  const sensitivity = variant.sensitivityMmPerM ?? variant.resolution ?? 0.02;
  const trueMmPerM = clamp(reading.trueValue, variant.min, variant.max);
  const apparentMmPerM = clamp(reading.apparentValue, variant.min * 1.15, variant.max * 1.15);

  const apparentBubbleDivs = apparentMmPerM / sensitivity;
  const trueBubbleDivs = reading.breakdown.bubbleDivisions ?? trueMmPerM / sensitivity;
  const clampedVisualDivs = clamp(apparentBubbleDivs, -10.0, 10.0);

  // Subtle realistic visual tilt of the machine bed & spirit level
  const visualTiltDeg = clamp(-(trueMmPerM / Math.max(variant.max, 0.2)) * 3.1, -3.3, 3.3);
  const heightDiffMm = (trueMmPerM * state.levelBaseLengthMm) / 1000;

  // Main Spirit Level layout shifts slightly downward when panoramic top loupe is open
  const levelShiftY = state.magnifierOpen ? 58 : 0;
  const vialCx = 294;
  const vialCy = 168 + levelShiftY;
  const divSpacingPx = 11.2;
  const bubbleWidthPx = 4 * divSpacingPx; // bubble spans exactly -2..+2 inner reference marks (4 divisions)
  const bubbleCenterX = vialCx + clampedVisualDivs * divSpacingPx;
  const trueBubbleCenterX = vialCx + clamp(trueBubbleDivs, -10.0, 10.0) * divSpacingPx;

  // Panoramic Optical Vial Loupe computed via computeLinearScaleLoupeViewport
  // Guarantees ALL graduation lines (-10..+10) AND both bubble meniscus edges (-12..+12) NEVER clip at full tilt!
  const loupeOuterX = 28;
  const loupeOuterY = 10;
  const loupeOuterW = 704;
  const loupeOuterH = 148;
  const loupeInnerX = 46;
  const loupeInnerY = 38;
  const loupeInnerW = 668;
  const loupeInnerH = 66;
  const vialLoupe = computeLinearScaleLoupeViewport({
    targetUnit: clampedVisualDivs,
    halfSpanUnits: 12.6,
    scaleMin: -10,
    scaleMax: 10,
    viewportPx: loupeInnerW,
  });
  const loupeBubbleLeftPx = loupeInnerX + vialLoupe.unitToPx(clampedVisualDivs - 2);
  const loupeBubbleRightPx = loupeInnerX + vialLoupe.unitToPx(clampedVisualDivs + 2);
  const loupeBubbleCenterPx = loupeInnerX + vialLoupe.targetPx;
  const loupeZeroPx = loupeInnerX + vialLoupe.unitToPx(0);
  const loupeDivCountRounded = Math.round(apparentBubbleDivs * 2) / 2;

  function handlePointerDown(e: React.PointerEvent<SVGGElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { startY: e.clientY, startRaw: state.rawValue };
    setDragging(true);
  }

  function handlePointerMove(e: React.PointerEvent<SVGGElement>) {
    if (!dragging) return;
    const dy = dragRef.current.startY - e.clientY;
    const stepScale = sensitivity * 0.14;
    const nextVal = quantizeToResolution(
      clamp(dragRef.current.startRaw + dy * stepScale, variant.min, variant.max),
      variant.canonicalStep
    );
    onStateChange({ rawValue: nextVal, coupledToWorkpiece: false });
  }

  function handlePointerUp(e: React.PointerEvent<SVGGElement>) {
    if (dragging) {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      setDragging(false);
    }
  }

  return (
    <div className="w-full space-y-2.5 select-none">
      <svg
        viewBox={state.magnifierOpen ? '0 0 760 442' : '0 0 760 390'}
        className="w-full h-auto max-h-[450px] touch-none"
        role="img"
        aria-label={`Nível de bolha graduada DIN 877 de precisão ${formatBrazilianNumber(sensitivity, 2)} mm/m`}
      >
        <defs>
          <linearGradient id="sl-cast" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#475569" />
            <stop offset="45%" stopColor="#334155" />
            <stop offset="100%" stopColor="#1E293B" />
          </linearGradient>
          <linearGradient id="sl-cast-rib" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#1E293B" />
            <stop offset="100%" stopColor="#0F172A" />
          </linearGradient>
          <linearGradient id="sl-steel" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#94A3B8" />
            <stop offset="30%" stopColor="#F1F5F9" />
            <stop offset="70%" stopColor="#CBD5E1" />
            <stop offset="100%" stopColor="#64748B" />
          </linearGradient>
          <linearGradient id="sl-vial-liquid" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#B8D456" />
            <stop offset="28%" stopColor="#E6F6A1" />
            <stop offset="68%" stopColor="#D4EC7A" />
            <stop offset="100%" stopColor="#8AA830" />
          </linearGradient>
          <linearGradient id="sl-bubble" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="42%" stopColor="#FAFEE8" />
            <stop offset="85%" stopColor="#E4F2AE" />
            <stop offset="100%" stopColor="#B8D062" />
          </linearGradient>
          <linearGradient id="sl-brass" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#78350F" />
            <stop offset="38%" stopColor="#F59E0B" />
            <stop offset="72%" stopColor="#FDE68A" />
            <stop offset="100%" stopColor="#78350F" />
          </linearGradient>
          <clipPath id="sl-vial-clip">
            <rect x="158" y={vialCy - 20} width="272" height="40" rx="20" />
          </clipPath>
          <clipPath id="sl-loupe-vial-clip">
            <rect x={loupeInnerX} y={loupeInnerY} width={loupeInnerW} height={loupeInnerH} rx="28" />
          </clipPath>
          <filter id="sl-shadow" x="-10%" y="-10%" width="120%" height="125%">
            <feDropShadow dx="0" dy="3" stdDeviation="3.5" floodColor="#0F172A" floodOpacity="0.22" />
          </filter>
        </defs>

        {/* PANORAMIC OPTICAL VIAL LOUPE (when magnifierOpen) — Powered by computeLinearScaleLoupeViewport */}
        {state.magnifierOpen && (
          <g>
            {/* Leader lines connecting main vial to panoramic optical loupe */}
            <line x1="164" y1={vialCy - 22} x2={loupeOuterX + 20} y2={loupeOuterY + loupeOuterH} stroke="#D95D00" strokeWidth="1.1" strokeDasharray="4 3" opacity="0.7" />
            <line x1="424" y1={vialCy - 22} x2={loupeOuterX + loupeOuterW - 20} y2={loupeOuterY + loupeOuterH} stroke="#D95D00" strokeWidth="1.1" strokeDasharray="4 3" opacity="0.7" />

            <rect
              x={loupeOuterX}
              y={loupeOuterY}
              width={loupeOuterW}
              height={loupeOuterH}
              rx="8"
              fill="#0F172A"
              stroke="#D95D00"
              strokeWidth="2"
            />
            <text x={loupeOuterX + 14} y={loupeOuterY + 21} fontSize="9.5" fontWeight="800" fontFamily="monospace" fill="#F8FAFC">
              LUPA PANORÂMICA DA AMPOLA DIN 877 — TODAS AS GRADUAÇÕES (−10 A +10) • 1 DIV = {formatBrazilianNumber(sensitivity, 2)} mm/m
            </text>

            {/* Protective Metal Vial Housing Bezel inside Loupe */}
            <rect
              x={loupeInnerX - 6}
              y={loupeInnerY - 5}
              width={loupeInnerW + 12}
              height={loupeInnerH + 10}
              rx="32"
              fill="#1E293B"
              stroke="#64748B"
              strokeWidth="1.6"
            />

            {/* Magnified Glass Vial Tube */}
            <g clipPath="url(#sl-loupe-vial-clip)">
              <rect
                x={loupeInnerX}
                y={loupeInnerY}
                width={loupeInnerW}
                height={loupeInnerH}
                rx="28"
                fill="url(#sl-vial-liquid)"
              />

              {/* Subtle Parallax Ghost Bubble in Loupe */}
              {Math.abs(state.parallaxAngleDeg) > 1 && (
                <rect
                  x={loupeInnerX + vialLoupe.unitToPx(clamp(trueBubbleDivs, -10, 10) - 2)}
                  y={loupeInnerY + 7}
                  width={Math.max(16, loupeBubbleRightPx - loupeBubbleLeftPx)}
                  height={loupeInnerH - 18}
                  rx="22"
                  fill="none"
                  stroke="#D95D00"
                  strokeWidth="1.5"
                  strokeDasharray="4 3"
                  opacity="0.75"
                />
              )}

              {/* Realistic Meniscus Air Bubble (NEVER clipped even at ±10 div!) */}
              <g>
                {/* Outer dark meniscus curvature rim */}
                <rect
                  x={loupeBubbleLeftPx}
                  y={loupeInnerY + 6}
                  width={Math.max(20, loupeBubbleRightPx - loupeBubbleLeftPx)}
                  height={loupeInnerH - 16}
                  rx="24"
                  fill="url(#sl-bubble)"
                  stroke="#536B1B"
                  strokeWidth="2.4"
                />
                {/* Left & right meniscus inner dark arcs */}
                <path
                  d={`M ${loupeBubbleLeftPx + 12} ${loupeInnerY + 9} Q ${loupeBubbleLeftPx + 2} ${loupeInnerY + loupeInnerH / 2 - 2} ${loupeBubbleLeftPx + 12} ${loupeInnerY + loupeInnerH - 13}`}
                  fill="none"
                  stroke="#658024"
                  strokeWidth="1.8"
                  opacity="0.65"
                />
                <path
                  d={`M ${loupeBubbleRightPx - 12} ${loupeInnerY + 9} Q ${loupeBubbleRightPx - 2} ${loupeInnerY + loupeInnerH / 2 - 2} ${loupeBubbleRightPx - 12} ${loupeInnerY + loupeInnerH - 13}`}
                  fill="none"
                  stroke="#658024"
                  strokeWidth="1.8"
                  opacity="0.65"
                />
                {/* Crisp top glass specular highlight */}
                <rect
                  x={loupeBubbleLeftPx + 12}
                  y={loupeInnerY + 10}
                  width={Math.max(8, loupeBubbleRightPx - loupeBubbleLeftPx - 24)}
                  height="9"
                  rx="4.5"
                  fill="#FFFFFF"
                  opacity="0.92"
                />
                {/* Bubble center reticle dot */}
                <circle cx={loupeBubbleCenterPx} cy={loupeInnerY + loupeInnerH / 2 - 2} r="2.4" fill="#536B1B" opacity="0.55" />
              </g>

              {/* ALL Etched Graduation Lines (-10..0..+10) */}
              {Array.from({ length: 21 }).map((_, idx) => {
                const div = idx - 10;
                const xPos = loupeInnerX + vialLoupe.unitToPx(div);
                const isZeroFrame = Math.abs(div) === 2;
                const isMajor = div === 0 || Math.abs(div) === 5 || Math.abs(div) === 10;
                return (
                  <g key={div}>
                    <line
                      x1={xPos}
                      y1={loupeInnerY}
                      x2={xPos}
                      y2={loupeInnerY + (isZeroFrame ? loupeInnerH : isMajor ? 46 : 34)}
                      stroke={isZeroFrame ? '#D95D00' : '#0F172A'}
                      strokeWidth={isZeroFrame ? 2.6 : isMajor ? 1.8 : 1.1}
                      opacity="0.9"
                    />
                  </g>
                );
              })}

              {/* Top tube glass reflection band */}
              <rect
                x={loupeInnerX + 14}
                y={loupeInnerY + 3}
                width={loupeInnerW - 28}
                height="7"
                rx="3.5"
                fill="#FFFFFF"
                opacity="0.34"
                pointerEvents="none"
              />
            </g>

            {/* Graduation Scale Numbers beneath Panoramic Vial */}
            {Array.from({ length: 21 }).map((_, idx) => {
              const div = idx - 10;
              const xPos = loupeInnerX + vialLoupe.unitToPx(div);
              const showLabel = div % 2 === 0 || Math.abs(div) === 5;
              if (!showLabel) return null;
              return (
                <text
                  key={div}
                  x={xPos}
                  y={loupeInnerY + loupeInnerH + 17}
                  textAnchor="middle"
                  fontSize={div === 0 || Math.abs(div) === 5 || Math.abs(div) === 10 ? '9.5' : '8'}
                  fontWeight={div === 0 || Math.abs(div) === 2 ? '800' : '700'}
                  fontFamily="monospace"
                  fill={Math.abs(div) === 2 ? '#FDBA74' : div === 0 ? '#34D399' : '#CBD5E1'}
                >
                  {div > 0 ? `+${div}` : div}
                </text>
              );
            })}

            {/* Division-Count Markers & Formula Callout when !hideAnswerHints */}
            {!hideAnswerHints ? (
              <g>
                {/* Displacement span bracket from 0 to bubble center */}
                {Math.abs(clampedVisualDivs) >= 0.25 && (
                  <g>
                    <line
                      x1={loupeZeroPx}
                      y1={loupeInnerY + loupeInnerH + 24}
                      x2={loupeBubbleCenterPx}
                      y2={loupeInnerY + loupeInnerH + 24}
                      stroke="#10B981"
                      strokeWidth="2.2"
                    />
                    <circle cx={loupeZeroPx} cy={loupeInnerY + loupeInnerH + 24} r="3" fill="#FDBA74" />
                    <circle cx={loupeBubbleCenterPx} cy={loupeInnerY + loupeInnerH + 24} r="3.5" fill="#10B981" />
                  </g>
                )}
                <rect x={loupeOuterX + 14} y={loupeOuterY + loupeOuterH - 25} width="430" height="19" rx="3" fill="#052E16" stroke="#10B981" strokeWidth="1" />
                <text x={loupeOuterX + 24} y={loupeOuterY + loupeOuterH - 12.5} fontSize="9.2" fontWeight="800" fontFamily="monospace" fill="#A7F3D0">
                  {Math.abs(apparentBubbleDivs) < 0.05
                    ? '0 div × ' + formatBrazilianNumber(sensitivity, 2) + ' = 0,00 mm/m (NIVELADO)'
                    : `${loupeDivCountRounded > 0 ? '+' : ''}${formatBrazilianNumber(loupeDivCountRounded, Math.abs(loupeDivCountRounded % 1) > 0.01 ? 1 : 0)} div × ${formatBrazilianNumber(sensitivity, 2)} = ${apparentMmPerM > 0 ? '+' : ''}${formatBrazilianNumber(apparentMmPerM, 2)} mm/m`}
                </text>
                <text x={loupeOuterX + loupeOuterW - 14} y={loupeOuterY + loupeOuterH - 12.5} textAnchor="end" fontSize="8.8" fontWeight="700" fontFamily="monospace" fill="#FDBA74">
                  Δh (L={state.levelBaseLengthMm}mm) = {heightDiffMm >= 0 ? '+' : ''}{formatBrazilianNumber(heightDiffMm, 3)} mm
                </text>
              </g>
            ) : (
              <text x={loupeOuterX + loupeOuterW / 2} y={loupeOuterY + loupeOuterH - 10} textAnchor="middle" fontSize="8.8" fontFamily="monospace" fill="#CBD5E1">
                Conte quantas divisões a bolha deslocou a partir das marcas laranja (±2 = posição zero).
              </text>
            )}
          </g>
        )}

        {/* Reference Horizontal True Level Datum Line */}
        <line x1="32" y1={274 + levelShiftY} x2="548" y2={274 + levelShiftY} stroke="#94A3B8" strokeWidth="1" strokeDasharray="6 4" opacity="0.55" />
        <text x="38" y={266 + levelShiftY} fontSize="8" fontFamily="monospace" fill="#64748B">
          PLANO HORIZONTAL 0,00 mm/m
        </text>

        {/* Tilting Machine Bed + DIN 877 Precision Machinist Spirit Level Assembly */}
        <g transform={`rotate(${visualTiltDeg} 96 ${274 + levelShiftY})`}>
          {/* Ground Cast-Iron Machine Bed (Barramento) */}
          <rect x="38" y={256 + levelShiftY} width="496" height="34" rx="2" fill="url(#sl-steel)" stroke="#334155" strokeWidth="1.6" />
          <rect x="38" y={280 + levelShiftY} width="496" height="10" fill="#475569" />
          <text x="54" y={274 + levelShiftY} fontSize="8.8" fontWeight="700" fontFamily="monospace" fill="#1E293B">
            BARRAMENTO DE MÁQUINA-FERRAMENTA
          </text>

          {/* DIN 877 Ribbed Cast-Iron / Enamel Precision Spirit Level Body */}
          <g filter="url(#sl-shadow)">
            {/* Main Cast-Iron Ribbed Frame */}
            <rect x="66" y={110 + levelShiftY} width="456" height="146" rx="8" fill="url(#sl-cast)" stroke="#0F172A" strokeWidth="2" />
            {/* Cast-iron lightening recess & structural ribs */}
            <rect x="74" y={118 + levelShiftY} width="440" height="118" rx="5" fill="none" stroke="#64748B" strokeWidth="1" opacity="0.55" />

            {/* Machined Brass / Steel End Covers with Retaining Screws */}
            <rect x="64" y={114 + levelShiftY} width="12" height="122" rx="2" fill="url(#sl-brass)" stroke="#78350F" strokeWidth="1" />
            <rect x="512" y={114 + levelShiftY} width="12" height="122" rx="2" fill="url(#sl-brass)" stroke="#78350F" strokeWidth="1" />
            {[130, 220].map((sy) => (
              <g key={sy}>
                <circle cx="70" cy={sy + levelShiftY} r="2.6" fill="#1E293B" stroke="#FDE68A" strokeWidth="0.6" />
                <circle cx="518" cy={sy + levelShiftY} r="2.6" fill="#1E293B" stroke="#FDE68A" strokeWidth="0.6" />
              </g>
            ))}

            {/* Precision-Ground Steel Base Sole with V-Groove Profile */}
            <rect x="66" y={238 + levelShiftY} width="456" height="18" rx="1" fill="url(#sl-steel)" stroke="#334155" strokeWidth="1.4" />
            {/* Longitudinal V-groove prism detail */}
            <line x1="78" y1={244 + levelShiftY} x2="510" y2={244 + levelShiftY} stroke="#64748B" strokeWidth="1" strokeDasharray="12 5" />
            <line x1="78" y1={250 + levelShiftY} x2="510" y2={250 + levelShiftY} stroke="#475569" strokeWidth="0.9" />
            <text x="506" y={251 + levelShiftY} textAnchor="end" fontSize="6.8" fontWeight="700" fontFamily="monospace" fill="#334155">
              BASE PRISMÁTICA (V-GROOVE)
            </text>

            {/* Left Ribbed Thermal Insulating Hand Grip */}
            <rect x="86" y={130 + levelShiftY} width="46" height="96" rx="4" fill="url(#sl-cast-rib)" stroke="#64748B" strokeWidth="1.2" />
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <line key={i} x1="92" y1={142 + levelShiftY + i * 13} x2="126" y2={142 + levelShiftY + i * 13} stroke="#475569" strokeWidth="2.2" />
            ))}

            {/* Right Cheek: Transverse Cross-Check Vial + Ribbed Thermal Grip */}
            <rect x="454" y={130 + levelShiftY} width="48" height="96" rx="4" fill="url(#sl-cast-rib)" stroke="#64748B" strokeWidth="1.2" />
            {/* Small Cross-Check Vial (Ampola Transversal) */}
            <rect x="461" y={138 + levelShiftY} width="34" height="16" rx="8" fill="#0F172A" stroke="#94A3B8" strokeWidth="1" />
            <rect x="463" y={140 + levelShiftY} width="30" height="12" rx="6" fill="url(#sl-vial-liquid)" />
            <rect x="473" y={142 + levelShiftY} width="10" height="8" rx="4" fill="url(#sl-bubble)" stroke="#536B1B" strokeWidth="0.9" />
            <line x1="473" y1={140 + levelShiftY} x2="473" y2={152 + levelShiftY} stroke="#0F172A" strokeWidth="0.9" />
            <line x1="483" y1={140 + levelShiftY} x2="483" y2={152 + levelShiftY} stroke="#0F172A" strokeWidth="0.9" />
            <text x="478" y={164 + levelShiftY} textAnchor="middle" fontSize="5.8" fontWeight="700" fontFamily="monospace" fill="#94A3B8">
              TRANSV.
            </text>
            {[0, 1, 2, 3].map((i) => (
              <line key={i} x1="460" y1={174 + levelShiftY + i * 12} x2="496" y2={174 + levelShiftY + i * 12} stroke="#475569" strokeWidth="2.2" />
            ))}

            {/* Engraved Brass Specification Plaque */}
            <rect x="190" y={118 + levelShiftY} width="208" height="20" rx="2" fill="url(#sl-brass)" stroke="#78350F" strokeWidth="1" />
            <text x="294" y={131.5 + levelShiftY} textAnchor="middle" fontSize="9.2" fontWeight="800" fontFamily="monospace" fill="#1E293B">
              DIN 877 • 1 DIV = {formatBrazilianNumber(sensitivity, 2)} mm/m
            </text>

            {/* Recessed Main Glass Vial Window with Protective Metal Bezel */}
            <rect x="148" y={vialCy - 25} width="292" height="50" rx="25" fill="#1E293B" stroke="#94A3B8" strokeWidth="2" />
            <rect x="154" y={vialCy - 22} width="280" height="44" rx="22" fill="#0F172A" stroke="#475569" strokeWidth="1" />

            {/* Glass Vial & Pale Yellow-Green Spirit Liquid */}
            <g clipPath="url(#sl-vial-clip)">
              <rect x="158" y={vialCy - 20} width="272" height="40" rx="20" fill="url(#sl-vial-liquid)" />

              {/* Parallax ghost bubble outline */}
              {Math.abs(state.parallaxAngleDeg) > 1 && (
                <rect
                  x={trueBubbleCenterX - bubbleWidthPx / 2}
                  y={vialCy - 17}
                  width={bubbleWidthPx}
                  height="26"
                  rx="13"
                  fill="none"
                  stroke="#D95D00"
                  strokeWidth="1.2"
                  strokeDasharray="3 2"
                  opacity="0.72"
                />
              )}

              {/* Live Moving Air Bubble with Realistic Meniscus Curvature */}
              <g>
                <rect
                  x={bubbleCenterX - bubbleWidthPx / 2}
                  y={vialCy - 18}
                  width={bubbleWidthPx}
                  height="28"
                  rx="14"
                  fill="url(#sl-bubble)"
                  stroke="#536B1B"
                  strokeWidth="1.8"
                />
                <rect
                  x={bubbleCenterX - bubbleWidthPx / 2 + 6}
                  y={vialCy - 15}
                  width={bubbleWidthPx - 12}
                  height="5"
                  rx="2.5"
                  fill="#FFFFFF"
                  opacity="0.92"
                />
                <circle cx={bubbleCenterX} cy={vialCy - 4} r="1.8" fill="#536B1B" opacity="0.48" />
              </g>

              {/* Etched Symmetric Graduation Lines (-10..0..+10) */}
              {Array.from({ length: 21 }).map((_, idx) => {
                const div = idx - 10;
                const xPos = vialCx + div * divSpacingPx;
                const isZeroFrame = Math.abs(div) === 2;
                const isMajor = div === 0 || Math.abs(div) === 5 || Math.abs(div) === 10;
                return (
                  <line
                    key={div}
                    x1={xPos}
                    y1={vialCy - 20}
                    x2={xPos}
                    y2={vialCy + (isZeroFrame ? 20 : isMajor ? 14 : 6)}
                    stroke={isZeroFrame ? '#D95D00' : '#0F172A'}
                    strokeWidth={isZeroFrame ? 2.1 : isMajor ? 1.5 : 1}
                    opacity="0.88"
                  />
                );
              })}

              {/* Top glass tube reflection band */}
              <rect x="164" y={vialCy - 19} width="260" height="5" rx="2.5" fill="#FFFFFF" opacity="0.34" pointerEvents="none" />
            </g>

            {/* Graduation Scale Numbers beneath Vial */}
            {[-10, -5, 0, 5, 10].map((div) => (
              <text
                key={div}
                x={vialCx + div * divSpacingPx}
                y={vialCy + 40}
                textAnchor="middle"
                fontSize="8.5"
                fontWeight="700"
                fontFamily="monospace"
                fill={div === 0 ? '#D95D00' : '#CBD5E1'}
              >
                {div > 0 ? `+${div}` : div}
              </text>
            ))}
            <text x={vialCx} y={vialCy + 56} textAnchor="middle" fontSize="7.8" fontFamily="monospace" fill="#94A3B8">
              DESLOCAMENTO EM DIVISÕES (TRAÇOS LARANJA = ZERO)
            </text>
          </g>

          {/* Draggable Precision Leveling Screw Handle on Right End of Bed */}
          <g
            className="cursor-ns-resize"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
          >
            <rect x="514" y={290 + levelShiftY} width="14" height="32" fill="url(#sl-steel)" stroke="#334155" strokeWidth="1.2" />
            <circle cx="521" cy={272 + levelShiftY} r="14" fill="#D95D00" stroke="#FFFFFF" strokeWidth="2" />
            <text x="521" y={276 + levelShiftY} textAnchor="middle" fontSize="11" fontWeight="800" fill="#FFFFFF">
              ↕
            </text>
            <circle cx="521" cy={272 + levelShiftY} r="24" fill="transparent" />
          </g>
        </g>

        {/* Left Pivot Fulcrum under Machine Bed */}
        <polygon points={`80,${316 + levelShiftY} 96,${290 + levelShiftY} 112,${316 + levelShiftY}`} fill="#1E293B" stroke="#64748B" strokeWidth="1.4" />
        <rect x="38" y={316 + levelShiftY} width="510" height="8" rx="1" fill="#475569" />

        {/* Base Length Dimension Indicator (L = levelBaseLengthMm) */}
        <g transform={`translate(0, ${340 + levelShiftY})`}>
          <line x1="96" y1="0" x2="96" y2="18" stroke="#64748B" strokeWidth="1.2" />
          <line x1="521" y1="0" x2="521" y2="18" stroke="#64748B" strokeWidth="1.2" />
          <line x1="100" y1="10" x2="517" y2="10" stroke="#D95D00" strokeWidth="1.5" />
          <polygon points="96,10 105,6 105,14" fill="#D95D00" />
          <polygon points="521,10 512,6 512,14" fill="#D95D00" />
          <rect x="226" y="-1" width="166" height="22" rx="3" fill="#F8FAFC" stroke="#CBD5E1" strokeWidth="1" className="dark:fill-[#1E293B] dark:stroke-[#334155]" />
          <text x="309" y="13" textAnchor="middle" fontSize="9.5" fontWeight="700" fontFamily="monospace" fill="#0F172A" className="dark:fill-slate-100">
            BASE L = {state.levelBaseLengthMm} mm
          </text>
        </g>

        {/* RIGHT SIDE TELEMETRY CARD (always fits cleanly right of bed) */}
        <g transform={`translate(556, ${state.magnifierOpen ? 174 : 44})`}>
          <rect
            x="0"
            y="0"
            width="184"
            height="196"
            rx="6"
            fill="#F8FAFC"
            stroke="#CBD5E1"
            strokeWidth="1.2"
            className="dark:fill-[#1E293B] dark:stroke-[#334155]"
          />
          <text x="12" y="22" fontSize="9.5" fontWeight="700" fontFamily="sans-serif" fill="#0F172A" className="dark:fill-slate-100">
            LEITURA DO NÍVEL
          </text>
          <line x1="12" y1="30" x2="172" y2="30" stroke="#CBD5E1" strokeWidth="1" className="dark:stroke-slate-700" />
          <text x="12" y="48" fontSize="8.8" fontFamily="sans-serif" fill="#334155" className="dark:fill-slate-300">
            • Arraste o botão ↕ no parafuso
          </text>
          <text x="12" y="65" fontSize="8.8" fontFamily="sans-serif" fill="#334155" className="dark:fill-slate-300">
            • Bolha move para o lado alto
          </text>
          <text x="12" y="82" fontSize="8.8" fontFamily="sans-serif" fill="#334155" className="dark:fill-slate-300">
            • 1 div = {formatBrazilianNumber(sensitivity, 2)} mm/m
          </text>

          <rect x="12" y="96" width="160" height="86" rx="4" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="1" className="dark:fill-[#0F172A] dark:stroke-slate-700" />
          <text x="20" y="113" fontSize="8" fontWeight="700" fontFamily="monospace" fill="#64748B">
            DESNÍVEL NA BASE L
          </text>
          <text x="20" y="130" fontSize="8.5" fontFamily="monospace" fill="#475569" className="dark:fill-slate-300">
            Δh = incl. × (L / 1000)
          </text>
          {!hideAnswerHints ? (
            <>
              <text x="20" y="152" fontSize="11.8" fontWeight="700" fontFamily="monospace" fill="#D95D00">
                Δh = {heightDiffMm >= 0 ? '+' : ''}
                {formatBrazilianNumber(heightDiffMm, 3)} mm
              </text>
              <text x="20" y="170" fontSize="8.5" fontFamily="monospace" fill="#64748B">
                Bolha: {trueBubbleDivs >= 0 ? '+' : ''}
                {formatBrazilianNumber(trueBubbleDivs, 1)} div
              </text>
            </>
          ) : (
            <text x="20" y="156" fontSize="8.5" fontFamily="monospace" fill="#64748B">
              Conte as divisões na ampola
            </text>
          )}
        </g>
      </svg>

      {/* Base Length Quick Selector Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-slate-300 dark:border-[#2B3642] bg-slate-50 dark:bg-[#171E26] px-3 py-2 text-xs">
        <span className="font-mono text-[11px] font-semibold text-slate-700 dark:text-slate-300">
          Comprimento da Base de Inspeção (L):
        </span>
        <div className="flex items-center gap-1.5">
          {BASE_LENGTH_OPTIONS.map((len) => {
            const active = state.levelBaseLengthMm === len;
            return (
              <button
                key={len}
                type="button"
                onClick={() => onStateChange({ levelBaseLengthMm: len })}
                className={`px-2 py-0.5 rounded-sm font-mono text-[11px] font-semibold border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#D95D00] text-white border-[#D95D00]'
                    : 'bg-white dark:bg-[#0F1419] text-slate-700 dark:text-slate-300 border-slate-300 dark:border-[#2B3642] hover:border-slate-400'
                }`}
              >
                {len} mm
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function DigitalInclinometerInstrument({
  variant,
  state,
  reading,
  hideAnswerHints,
  onStateChange,
}: InstrumentRenderProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [dragging, setDragging] = useState(false);

  const pivotX = 112;
  const pivotY = 304;

  const trueDeg = clamp(reading.canonicalApparentValue, -45, 45);
  const physicalDeg = clamp(reading.canonicalTrueValue + state.zeroOffset, -45, 45);
  const displayValue = reading.apparentValue;

  const isLeveled = Math.abs(displayValue) < 0.005;
  const tiltDirection: 'up' | 'down' | 'level' = isLeveled
    ? 'level'
    : displayValue > 0
      ? 'up'
      : 'down';

  const lcdDecimals = state.unit === 'deg' ? 2 : state.unit === 'mm/m' ? 1 : 2;
  const lcdSign = displayValue > 1e-9 ? '+' : displayValue < -1e-9 ? '-' : ' ';
  const lcdDigits = `${lcdSign}${formatBrazilianNumber(Math.abs(displayValue), lcdDecimals)}`;
  const unitSuffix = state.unit === 'deg' ? '°' : state.unit === 'mm/m' ? 'mm/m' : '%';

  function updateAngleFromPointer(clientX: number, clientY: number) {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * 760;
    const y = ((clientY - rect.top) / rect.height) * 400;
    const deg = (Math.atan2(pivotY - y, Math.max(x - pivotX, 40)) * 180) / Math.PI;
    const clamped = clamp(deg, variant.min, variant.max);
    const quantized = quantizeToResolution(clamped, variant.canonicalStep);
    onStateChange({ rawValue: quantized, coupledToWorkpiece: false });
  }

  function handlePointerDown(e: React.PointerEvent<SVGGElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    updateAngleFromPointer(e.clientX, e.clientY);
  }

  function handlePointerMove(e: React.PointerEvent<SVGGElement>) {
    if (!dragging) return;
    updateAngleFromPointer(e.clientX, e.clientY);
  }

  function handlePointerUp(e: React.PointerEvent<SVGGElement>) {
    if (dragging) {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      setDragging(false);
    }
  }

  function cycleUnit() {
    const order: Array<'deg' | 'mm/m' | 'percent'> = ['deg', 'mm/m', 'percent'];
    const currIdx = order.indexOf(state.unit as 'deg' | 'mm/m' | 'percent');
    const nextUnit = order[(currIdx + 1) % order.length];
    onStateChange({ unit: nextUnit });
  }

  return (
    <div className="w-full select-none">
      <svg
        ref={svgRef}
        viewBox="0 0 760 400"
        className="w-full h-auto max-h-[420px] touch-none"
        role="img"
        aria-label="Inclinômetro digital CNC com base magnética V-groove e conversão entre graus, mm/m e porcentagem"
      >
        <defs>
          <linearGradient id="inc-alu" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#334155" />
            <stop offset="48%" stopColor="#1E293B" />
            <stop offset="100%" stopColor="#0F172A" />
          </linearGradient>
          <linearGradient id="inc-chamfer" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#CBD5E1" />
            <stop offset="45%" stopColor="#64748B" />
            <stop offset="100%" stopColor="#334155" />
          </linearGradient>
          <linearGradient id="inc-bevel" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#94A3B8" />
            <stop offset="50%" stopColor="#F1F5F9" />
            <stop offset="100%" stopColor="#64748B" />
          </linearGradient>
          <linearGradient id="inc-lcd" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#D4E3BE" />
            <stop offset="100%" stopColor="#B8CA9F" />
          </linearGradient>
          <filter id="inc-shadow" x="-12%" y="-12%" width="124%" height="124%">
            <feDropShadow dx="0" dy="4" stdDeviation="4" floodColor="#0F172A" floodOpacity="0.25" />
          </filter>
        </defs>

        {/* Horizontal Reference Datum Line */}
        <line x1="68" y1={pivotY} x2="508" y2={pivotY} stroke="#94A3B8" strokeWidth="1.2" strokeDasharray="6 4" />
        <text x="488" y={pivotY + 16} textAnchor="end" fontSize="8.5" fontFamily="monospace" fill="#64748B">
          REFERÊNCIA 0,00°
        </text>

        {/* Angle Arc Indicator from Horizontal to Inclined Plane */}
        {Math.abs(physicalDeg) > 0.2 && (
          <g>
            {(() => {
              const arcR = 264;
              const rad = (-physicalDeg * Math.PI) / 180;
              const endX = pivotX + Math.cos(rad) * arcR;
              const endY = pivotY + Math.sin(rad) * arcR;
              const sweep = physicalDeg > 0 ? 0 : 1;
              return (
                <path
                  d={`M ${pivotX + arcR} ${pivotY} A ${arcR} ${arcR} 0 0 ${sweep} ${endX} ${endY}`}
                  fill="none"
                  stroke="#D95D00"
                  strokeWidth="2"
                  strokeDasharray="4 3"
                />
              );
            })()}
          </g>
        )}

        {/* Pivoting Inclined Plane + CNC Chamfered Magnetic Digital Inclinometer */}
        <g transform={`rotate(${-physicalDeg} ${pivotX} ${pivotY})`}>
          {/* Machined Inclined Steel Plane (Draggable) */}
          <g
            className="cursor-ns-resize"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
          >
            <rect x={pivotX - 18} y={pivotY - 4} width="372" height="24" rx="2" fill="url(#inc-bevel)" stroke="#334155" strokeWidth="1.6" />
            <text x={pivotX + 16} y={pivotY + 11} fontSize="8.5" fontWeight="700" fontFamily="monospace" fill="#1E293B">
              PLANO INCLINADO (ARRASTE ↕)
            </text>
            {/* Interactive Tilt Handle */}
            <circle cx={pivotX + 340} cy={pivotY + 8} r="13" fill="#D95D00" stroke="#FFFFFF" strokeWidth="2" />
            <text x={pivotX + 340} y={pivotY + 12} textAnchor="middle" fontSize="11" fontWeight="800" fill="#FFFFFF">
              ↕
            </text>
            <circle cx={pivotX + 340} cy={pivotY + 8} r="24" fill="transparent" />
          </g>

          {/* CNC-Machined Chamfered Aluminum Digital Inclinometer Box */}
          <g filter="url(#inc-shadow)">
            {/* Outer CNC-chamfered octagonal aluminum shell */}
            <path
              d={`
                M ${pivotX + 66} ${pivotY - 182}
                L ${pivotX + 286} ${pivotY - 182}
                L ${pivotX + 298} ${pivotY - 170}
                L ${pivotX + 298} ${pivotY - 14}
                L ${pivotX + 288} ${pivotY - 4}
                L ${pivotX + 64} ${pivotY - 4}
                L ${pivotX + 54} ${pivotY - 14}
                L ${pivotX + 54} ${pivotY - 170}
                Z
              `}
              fill="url(#inc-chamfer)"
              stroke="#475569"
              strokeWidth="1.6"
            />
            {/* Anodized recessed main faceplate */}
            <path
              d={`
                M ${pivotX + 70} ${pivotY - 176}
                L ${pivotX + 282} ${pivotY - 176}
                L ${pivotX + 292} ${pivotY - 166}
                L ${pivotX + 292} ${pivotY - 18}
                L ${pivotX + 60} ${pivotY - 18}
                L ${pivotX + 60} ${pivotY - 166}
                Z
              `}
              fill="url(#inc-alu)"
              stroke="#334155"
              strokeWidth="1.3"
            />
            {/* 4 CNC Corner Hex Socket Cap Screws */}
            {[
              { sx: pivotX + 70, sy: pivotY - 166 },
              { sx: pivotX + 282, sy: pivotY - 166 },
              { sx: pivotX + 70, sy: pivotY - 26 },
              { sx: pivotX + 282, sy: pivotY - 26 },
            ].map((s, idx) => (
              <g key={idx}>
                <circle cx={s.sx} cy={s.sy} r="3.4" fill="#475569" stroke="#94A3B8" strokeWidth="0.8" />
                <circle cx={s.sx} cy={s.sy} r="1.4" fill="#0F172A" />
              </g>
            ))}

            {/* Neodymium Magnetic V-Groove Base Bar with V-channel relief */}
            <rect x={pivotX + 62} y={pivotY - 18} width="228" height="14" rx="1.5" fill="#D95D00" stroke="#7C2D12" strokeWidth="0.9" />
            <polygon
              points={`${pivotX + 166},${pivotY - 4} ${pivotX + 176},${pivotY - 9} ${pivotX + 186},${pivotY - 4}`}
              fill="#0F172A"
              opacity="0.7"
            />
            <text x={pivotX + 176} y={pivotY - 8.5} textAnchor="middle" fontSize="7.4" fontWeight="800" fontFamily="monospace" fill="#FFFFFF">
              BASE MAGNÉTICA NEODÍMIO • V-GROOVE
            </text>

            {/* Header Engraving */}
            <text x={pivotX + 176} y={pivotY - 157} textAnchor="middle" fontSize="8.4" fontWeight="800" fontFamily="sans-serif" fill="#CBD5E1" letterSpacing="0.06em">
              METROLAB CNC • {variant.shortLabel}
            </text>

            {/* Deep Recessed Olive-Green LCD Display */}
            <rect x={pivotX + 66} y={pivotY - 148} width="220" height="84" rx="5" fill="#0F172A" stroke="#475569" strokeWidth="1.2" />
            <rect
              x={pivotX + 70}
              y={pivotY - 144}
              width="212"
              height="76"
              rx="3.5"
              fill={state.isPoweredOn ? 'url(#inc-lcd)' : '#94A18A'}
              stroke="#1E293B"
              strokeWidth="1.5"
            />

            {state.isPoweredOn && (
              <g>
                {/* Status Flags */}
                <text x={pivotX + 78} y={pivotY - 131} fontSize="7.8" fontWeight="800" fontFamily="monospace" fill="#182418" opacity={state.zeroOffset !== 0 ? 1 : 0.22}>
                  ZERO/REL
                </text>
                <text x={pivotX + 134} y={pivotY - 131} fontSize="7.8" fontWeight="800" fontFamily="monospace" fill="#182418" opacity={state.isHeld ? 1 : 0.22}>
                  HOLD
                </text>

                {/* Directional Tilt Arrow Indicator */}
                <text x={pivotX + 274} y={pivotY - 131} textAnchor="end" fontSize="9.2" fontWeight="800" fontFamily="monospace" fill="#182418">
                  {tiltDirection === 'level'
                    ? '● NIVEL'
                    : tiltDirection === 'up'
                      ? '▲ SUBIDA'
                      : '▼ DESCIDA'}
                </text>

                {/* Big Directional Arrow Symbol left of digits */}
                <text x={pivotX + 82} y={pivotY - 84} fontSize="24" fontWeight="800" fill="#182418">
                  {tiltDirection === 'level' ? '●' : tiltDirection === 'up' ? '▲' : '▼'}
                </text>

                {/* Main Numeric Readout */}
                <text
                  x={pivotX + (state.unit === 'mm/m' ? 236 : 254)}
                  y={pivotY - 84}
                  textAnchor="end"
                  fontSize={state.unit === 'mm/m' ? '26' : '30'}
                  fontWeight="700"
                  fontFamily="monospace"
                  fill="#182418"
                >
                  {lcdDigits}
                </text>
                <text
                  x={pivotX + (state.unit === 'mm/m' ? 240 : 258)}
                  y={pivotY - 84}
                  fontSize={state.unit === 'mm/m' ? '11' : '15'}
                  fontWeight="700"
                  fontFamily="monospace"
                  fill="#182418"
                >
                  {unitSuffix}
                </text>
              </g>
            )}

            {/* Sealed Tactile Molded Control Buttons: ON/OFF, ZERO, HOLD, °|mm/m|% */}
            {[
              {
                label: 'ON/OFF',
                x: pivotX + 68,
                w: 46,
                active: state.isPoweredOn,
                accent: '#D95D00',
                onClick: () => onStateChange({ isPoweredOn: !state.isPoweredOn }),
              },
              {
                label: 'ZERO',
                x: pivotX + 118,
                w: 42,
                active: Math.abs(state.zeroOffset) > 1e-6,
                accent: '#15803D',
                onClick: () =>
                  onStateChange({
                    zeroOffset:
                      Math.abs(state.zeroOffset - state.rawValue) < 1e-5
                        ? 0
                        : quantizeToResolution(state.rawValue, variant.canonicalStep),
                  }),
              },
              {
                label: 'HOLD',
                x: pivotX + 164,
                w: 42,
                active: state.isHeld,
                accent: '#B45309',
                onClick: () =>
                  onStateChange({
                    isHeld: !state.isHeld,
                    heldValue: !state.isHeld ? reading.canonicalApparentValue : null,
                  }),
              },
              {
                label: '°|mm/m|%',
                x: pivotX + 210,
                w: 74,
                active: true,
                accent: '#475569',
                onClick: cycleUnit,
              },
            ].map((btn) => (
              <g key={btn.label} className="cursor-pointer" onClick={btn.onClick}>
                <rect
                  x={btn.x}
                  y={pivotY - 54}
                  width={btn.w}
                  height="28"
                  rx="5"
                  fill={btn.active ? btn.accent : '#334155'}
                  stroke="#94A3B8"
                  strokeWidth="1.2"
                />
                <rect x={btn.x + 3} y={pivotY - 51} width={btn.w - 6} height="8" rx="3" fill="#FFFFFF" opacity="0.14" />
                <text
                  x={btn.x + btn.w / 2}
                  y={pivotY - 37}
                  textAnchor="middle"
                  fontSize="8"
                  fontWeight="800"
                  fontFamily="monospace"
                  fill="#FFFFFF"
                >
                  {btn.label}
                </text>
              </g>
            ))}
          </g>
        </g>

        {/* Hinge Pivot Pin */}
        <circle cx={pivotX} cy={pivotY + 8} r="10" fill="#1E293B" stroke="#94A3B8" strokeWidth="2" />
        <circle cx={pivotX} cy={pivotY + 8} r="4" fill="#F59E0B" />

        {/* RIGHT SIDE: Unit Selector & Real-Time Conversion Table */}
        <g transform="translate(520, 56)">
          <rect
            x="0"
            y="0"
            width="220"
            height="244"
            rx="6"
            fill="#F8FAFC"
            stroke="#CBD5E1"
            strokeWidth="1.2"
            className="dark:fill-[#1E293B] dark:stroke-[#334155]"
          />
          <text x="14" y="24" fontSize="10" fontWeight="700" fontFamily="sans-serif" fill="#0F172A" className="dark:fill-slate-100">
            SELETOR DE UNIDADE
          </text>
          <line x1="14" y1="32" x2="206" y2="32" stroke="#CBD5E1" strokeWidth="1" className="dark:stroke-slate-700" />

          {/* 3 Clickable Direct Unit Pills */}
          {(
            [
              { unit: 'deg', label: 'Graus (°)' },
              { unit: 'mm/m', label: 'mm/m' },
              { unit: 'percent', label: 'Incl. (%)' },
            ] as const
          ).map((item, idx) => {
            const active = state.unit === item.unit;
            return (
              <g
                key={item.unit}
                className="cursor-pointer"
                onClick={() => onStateChange({ unit: item.unit })}
              >
                <rect
                  x={14 + idx * 65}
                  y="44"
                  width="60"
                  height="26"
                  rx="4"
                  fill={active ? '#D95D00' : '#FFFFFF'}
                  stroke={active ? '#D95D00' : '#94A3B8'}
                  strokeWidth="1.2"
                />
                <text
                  x={44 + idx * 65}
                  y="60"
                  textAnchor="middle"
                  fontSize="9"
                  fontWeight="700"
                  fontFamily="monospace"
                  fill={active ? '#FFFFFF' : '#0F172A'}
                >
                  {item.label}
                </text>
              </g>
            );
          })}

          {/* Multi-Unit Conversion Box */}
          <rect x="14" y="84" width="192" height="108" rx="4" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="1" className="dark:fill-[#0F172A] dark:stroke-slate-700" />
          <text x="24" y="102" fontSize="8.5" fontWeight="700" fontFamily="monospace" fill="#64748B">
            EQUIVALÊNCIAS (° | mm/m | %)
          </text>
          {state.isPoweredOn && !hideAnswerHints ? (
            <>
              <text x="24" y="124" fontSize="11" fontWeight="700" fontFamily="monospace" fill="#0F172A" className="dark:fill-slate-100">
                Graus: {formatBrazilianNumber(trueDeg, 2)}°
              </text>
              <text x="24" y="146" fontSize="11" fontWeight="700" fontFamily="monospace" fill="#0F172A" className="dark:fill-slate-100">
                mm/m: {formatBrazilianNumber(degToMmPerM(trueDeg), 1)} mm/m
              </text>
              <text x="24" y="168" fontSize="11" fontWeight="700" fontFamily="monospace" fill="#D95D00">
                Ramp: {formatBrazilianNumber(degToPercentSlope(trueDeg), 2)}%
              </text>
            </>
          ) : (
            <text x="24" y="140" fontSize="9.5" fontFamily="monospace" fill="#64748B">
              {state.isPoweredOn
                ? 'Leia a unidade ativa no LCD'
                : 'Visor desligado (ON/OFF)'}
            </text>
          )}

          {/* Quick Level 0° Button */}
          <g
            className="cursor-pointer"
            onClick={() => onStateChange({ rawValue: 0, zeroOffset: 0, coupledToWorkpiece: false })}
          >
            <rect x="14" y="204" width="192" height="26" rx="4" fill="#15803D" />
            <text x="110" y="220" textAnchor="middle" fontSize="9.5" fontWeight="700" fontFamily="monospace" fill="#FFFFFF">
              NIVELAR EM 0,00°
            </text>
          </g>
        </g>
      </svg>
    </div>
  );
}
