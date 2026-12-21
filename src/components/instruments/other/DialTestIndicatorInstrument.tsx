'use client';

import React, { useRef, useState } from 'react';
import { computeRadialLoupeViewport } from '@/domain/loupe';
import type { InstrumentRenderProps } from '@/domain/types';
import { clamp, formatBrazilianNumber, quantizeToResolution } from '@/domain/units';

const DIAL_CX = 238;
const DIAL_CY = 146;
const DIAL_R = 90;
const PIVOT_X = 274;
const PIVOT_Y = 278;
const LEVER_LEN = 114;

function polar(cx: number, cy: number, r: number, degFromTop: number) {
  const rad = ((degFromTop - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

export function DialTestIndicatorInstrument({
  variant,
  state,
  reading,
  workpiece,
  hideAnswerHints,
  onStateChange,
}: InstrumentRenderProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [dragMode, setDragMode] = useState<'none' | 'stylus' | 'cosine' | 'bezel' | 'workpiece'>('none');
  const dragRef = useRef({
    clientX: 0,
    clientY: 0,
    startRaw: 0,
    startCosine: 0,
    startZero: 0,
    startWpAngle: 0,
    startWpPos: 0,
    startAngleDeg: 0,
  });

  const isDigital = variant.technology === 'digital';
  const isRunout = workpiece.defect.type === 'runout';

  const cosineDeg = clamp(state.cosineAngleDeg, 0, 30);
  const cosineRad = (cosineDeg * Math.PI) / 180;
  const cosineFactor = reading.breakdown.cosineFactor ?? 1 / Math.max(Math.cos(cosineRad), 0.5);

  // Balanced ±0.40 mm dial: 80 divisions around 360° -> 4.5° per 0.01 mm (450° per 1.00 mm)
  const bezelAngleDeg = state.zeroOffset * 450;
  const apparentDeltaMm = clamp(reading.canonicalApparentValue, -0.42, 0.42);
  const trueDeltaMm = clamp(reading.canonicalTrueValue, -0.42, 0.42);
  const apparentRelativeDeg = apparentDeltaMm * 450;
  const needleAbsoluteDeg = bezelAngleDeg + apparentRelativeDeg;
  const parallaxShadowDeg =
    Math.abs(state.parallaxAngleDeg) > 0.5 ? -state.parallaxAngleDeg * 0.25 : 0;

  // Radial loupe strictly centered on balanced dial needle tip
  const radialLoupe = computeRadialLoupeViewport({
    pointerAngleDeg: apparentRelativeDeg,
    visibleArcDeg: 52,
  });

  // Ruby stylus ball position based on cosineAngleDeg and deflection
  const visualDeflectionPx = clamp(trueDeltaMm, -0.4, 0.4) * 28;
  const leverAngleRad = ((180 - cosineDeg) * Math.PI) / 180;
  const rubyX = PIVOT_X + Math.cos(leverAngleRad) * LEVER_LEN;
  const rubyY = PIVOT_Y + Math.sin(leverAngleRad) * LEVER_LEN - visualDeflectionPx;
  const surfaceY = rubyY + 6.5;

  // Tolerance limits
  const passFail =
    reading.passFailStatus ??
    (trueDeltaMm < state.toleranceLower
      ? 'fail-low'
      : trueDeltaMm > state.toleranceUpper
        ? 'fail-high'
        : 'pass');
  const tolLowDeg = bezelAngleDeg + clamp(state.toleranceLower, -0.38, 0.38) * 450;
  const tolHighDeg = bezelAngleDeg + clamp(state.toleranceUpper, -0.38, 0.38) * 450;

  // Digital LCD formatting
  const lcdValue = reading.apparentValue;
  const lcdDecimals = state.unit === 'in' ? 4 : 3;
  const lcdSign = lcdValue > 1e-9 ? '+' : lcdValue < -1e-9 ? '-' : ' ';
  const lcdDigits = `${lcdSign}${formatBrazilianNumber(Math.abs(lcdValue), lcdDecimals)}`;

  // Bargraph for digital test indicator
  const barNorm = clamp(
    apparentDeltaMm / Math.max(Math.abs(state.toleranceUpper - state.toleranceLower) * 0.9, 0.08),
    -1,
    1
  );
  const activeBarIdx = Math.round(10 + barNorm * 10);

  function getSvgPoint(clientX: number, clientY: number) {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * 760,
      y: ((clientY - rect.top) / rect.height) * 430,
    };
  }

  function handlePointerDown(
    mode: 'stylus' | 'cosine' | 'bezel' | 'workpiece',
    e: React.PointerEvent<SVGGElement>
  ) {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getSvgPoint(e.clientX, e.clientY);
    const startAngleDeg = (Math.atan2(pt.y - DIAL_CY, pt.x - DIAL_CX) * 180) / Math.PI + 90;
    dragRef.current = {
      clientX: e.clientX,
      clientY: e.clientY,
      startRaw: state.rawValue,
      startCosine: state.cosineAngleDeg,
      startZero: state.zeroOffset,
      startWpAngle: state.workpieceAngleDeg,
      startWpPos: state.workpiecePositionMm,
      startAngleDeg,
    };
    setDragMode(mode);
  }

  function handlePointerMove(e: React.PointerEvent<SVGGElement>) {
    if (dragMode === 'none') return;
    const orig = dragRef.current;
    if (dragMode === 'stylus') {
      const dy = orig.clientY - e.clientY;
      const nextRaw = quantizeToResolution(
        clamp(orig.startRaw + dy * 0.004, variant.min, variant.max),
        variant.canonicalStep
      );
      onStateChange({ rawValue: nextRaw, coupledToWorkpiece: false });
    } else if (dragMode === 'cosine') {
      const dy = orig.clientY - e.clientY;
      const nextCosine = Math.round(clamp(orig.startCosine + dy * 0.35, 0, 30));
      onStateChange({ cosineAngleDeg: nextCosine });
    } else if (dragMode === 'bezel') {
      const pt = getSvgPoint(e.clientX, e.clientY);
      const curr = (Math.atan2(pt.y - DIAL_CY, pt.x - DIAL_CX) * 180) / Math.PI + 90;
      let delta = curr - orig.startAngleDeg;
      if (delta > 180) delta -= 360;
      if (delta < -180) delta += 360;
      const nextZero = quantizeToResolution(clamp(orig.startZero + delta / 450, -0.4, 0.4), 0.01);
      onStateChange({ zeroOffset: nextZero });
    } else if (dragMode === 'workpiece') {
      const dx = e.clientX - orig.clientX;
      if (isRunout) {
        const nextAngle = ((Math.round(orig.startWpAngle + dx * 1.2) % 360) + 360) % 360;
        onStateChange({ workpieceAngleDeg: nextAngle });
      } else {
        const nextPos = Math.round(clamp(orig.startWpPos + dx * 0.45, 0, 100));
        onStateChange({ workpiecePositionMm: nextPos });
      }
    }
  }

  function handlePointerUp(e: React.PointerEvent<SVGGElement>) {
    if (dragMode !== 'none') {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      setDragMode('none');
    }
  }

  const tipPt = polar(DIAL_CX, DIAL_CY, DIAL_R - 14, needleAbsoluteDeg);

  // Precision Optical Loupe geometry (right side: x=450..748)
  const loupeX = 450;
  const loupeY = 22;
  const loupeW = 298;
  const loupeH = 286;
  const paneX = loupeX + 10;
  const paneY = loupeY + 34;
  const paneW = loupeW - 20;
  const paneH = 188;
  const arcPivotX = paneX + paneW / 2;
  const arcZoomR = 220;
  const arcPivotY = paneY + arcZoomR + 34;
  const centerDivInt = Math.round(radialLoupe.centerAngleDeg / 4.5);
  const apparentDivRounded = Math.round(apparentDeltaMm * 100);

  return (
    <div className="w-full select-none">
      <svg
        ref={svgRef}
        viewBox="0 0 760 430"
        className="w-full h-auto max-h-[440px] touch-none"
        role="img"
        aria-label={
          isDigital
            ? 'Relógio Apalpador Digital 0,002 mm com simulação de erro de cosseno'
            : 'Relógio Apalpador Analógico 0,01 mm com haste de metal duro e ponta de rubi articulada'
        }
      >
        <defs>
          <linearGradient id="dti-steel" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#64748B" />
            <stop offset="28%" stopColor="#F1F5F9" />
            <stop offset="62%" stopColor="#CBD5E1" />
            <stop offset="100%" stopColor="#475569" />
          </linearGradient>
          <linearGradient id="dti-chrome-bezel" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#64748B" />
            <stop offset="26%" stopColor="#F8FAFC" />
            <stop offset="55%" stopColor="#94A3B8" />
            <stop offset="82%" stopColor="#E2E8F0" />
            <stop offset="100%" stopColor="#334155" />
          </linearGradient>
          <linearGradient id="dti-body" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#475569" />
            <stop offset="45%" stopColor="#334155" />
            <stop offset="100%" stopColor="#0F172A" />
          </linearGradient>
          <linearGradient id="dti-brass" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#78350F" />
            <stop offset="38%" stopColor="#F59E0B" />
            <stop offset="70%" stopColor="#FDE68A" />
            <stop offset="100%" stopColor="#78350F" />
          </linearGradient>
          <linearGradient id="dti-carbide" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#94A3B8" />
            <stop offset="40%" stopColor="#334155" />
            <stop offset="100%" stopColor="#0F172A" />
          </linearGradient>
          <linearGradient id="dti-lcd" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#D3E2BE" />
            <stop offset="100%" stopColor="#B8CA9F" />
          </linearGradient>
          <radialGradient id="dti-ruby" cx="35%" cy="30%" r="70%">
            <stop offset="0%" stopColor="#FDA4AF" />
            <stop offset="35%" stopColor="#E11D48" />
            <stop offset="80%" stopColor="#BE123C" />
            <stop offset="100%" stopColor="#881337" />
          </radialGradient>
          <radialGradient id="dti-face" cx="44%" cy="34%" r="68%">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="76%" stopColor="#FCF9EE" />
            <stop offset="100%" stopColor="#E7E2CE" />
          </radialGradient>
          <clipPath id="dti-loupe-rect-clip">
            <rect x={paneX} y={paneY} width={paneW} height={paneH} rx="5" />
          </clipPath>
          <filter id="dti-shadow" x="-15%" y="-15%" width="130%" height="130%">
            <feDropShadow dx="0" dy="3" stdDeviation="3.5" floodColor="#0F172A" floodOpacity="0.24" />
          </filter>
        </defs>

        {/* Articulated Clamp Arm holding Dovetail Rail */}
        <g>
          <rect x="316" y="96" width="96" height="13" rx="2" fill="url(#dti-steel)" stroke="#475569" strokeWidth="1.2" />
          {/* Dovetail clamp jaws gripping rear rail */}
          <polygon points="306,89 322,94 322,112 306,117" fill="#334155" stroke="#1E293B" strokeWidth="1.1" />
          <rect x="400" y="50" width="20" height="338" rx="2" fill="url(#dti-steel)" stroke="#475569" strokeWidth="1.2" />
          <rect x="388" y="88" width="44" height="30" rx="4" fill="#1E293B" stroke="#475569" strokeWidth="1.2" />
          <circle cx="410" cy="103" r="7" fill="url(#dti-brass)" stroke="#78350F" strokeWidth="1" />
          <rect x="376" y="348" width="64" height="44" rx="3" fill="#B91C1C" stroke="#7F1D1D" strokeWidth="1.5" />
          <text x="408" y="373" textAnchor="middle" fontSize="8" fontWeight="700" fontFamily="monospace" fill="#FFFFFF">
            SUPORTE
          </text>
        </g>

        {/* Granite Base Plate */}
        <rect x="28" y="390" width="424" height="24" rx="2" fill="#334155" stroke="#0F172A" strokeWidth="1.4" />
        <line x1="28" y1="393" x2="452" y2="393" stroke="#94A3B8" strokeWidth="0.9" opacity="0.5" />
        <text x="40" y="406" fontSize="8.8" fontFamily="monospace" fill="#CBD5E1">
          DESEMPENO DE REFERÊNCIA
        </text>

        {/* Virtual Workpiece Contacting Ruby Ball */}
        <g
          className="cursor-ew-resize"
          onPointerDown={(e) => handlePointerDown('workpiece', e)}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
        >
          <rect
            x="48"
            y={clamp(surfaceY, 278, 368)}
            width="242"
            height={Math.max(22, 390 - clamp(surfaceY, 278, 368))}
            rx="2"
            fill="url(#dti-steel)"
            stroke="#334155"
            strokeWidth="1.5"
          />
          {isRunout ? (
            <line
              x1="52"
              y1={clamp(surfaceY, 278, 368) + 12 + Math.sin((state.workpieceAngleDeg * Math.PI) / 180) * 6}
              x2="286"
              y2={clamp(surfaceY, 278, 368) + 12 + Math.sin((state.workpieceAngleDeg * Math.PI) / 180) * 6}
              stroke="#D95D00"
              strokeWidth="2"
              strokeDasharray="6 4"
            />
          ) : (
            <line
              x1={84 + (state.workpiecePositionMm / 100) * 164}
              y1={clamp(surfaceY, 278, 368)}
              x2={84 + (state.workpiecePositionMm / 100) * 164}
              y2={390}
              stroke="#D95D00"
              strokeWidth="2"
              strokeDasharray="4 3"
            />
          )}
          <rect x="64" y="370" width="210" height="16" rx="3" fill="#0F172A" opacity="0.82" />
          <text x="169" y="381" textAnchor="middle" fontSize="8.5" fontWeight="700" fontFamily="monospace" fill="#F8FAFC">
            {isRunout
              ? `PEÇA ROTATIVA • ${Math.round(state.workpieceAngleDeg)}° ↔`
              : `PEÇA USINADA • X = ${Math.round(state.workpiecePositionMm)} mm ↔`}
          </text>
        </g>

        {/* Machined Satin-Chrome / Brass Dovetail Lever Indicator Body */}
        <g filter="url(#dti-shadow)">
          {/* Top Dovetail Rail (classic Mitutoyo top mount rail) */}
          <polygon
            points={`${DIAL_CX - 34},${DIAL_CY - DIAL_R - 18} ${DIAL_CX + 34},${DIAL_CY - DIAL_R - 18} ${DIAL_CX + 28},${DIAL_CY - DIAL_R - 9} ${DIAL_CX - 28},${DIAL_CY - DIAL_R - 9}`}
            fill="url(#dti-steel)"
            stroke="#334155"
            strokeWidth="1.2"
          />
          {/* Rear Dovetail Rail */}
          <polygon
            points="296,120 314,114 314,198 296,192"
            fill="url(#dti-steel)"
            stroke="#334155"
            strokeWidth="1.2"
          />
          <line x1="305" y1="118" x2="305" y2="194" stroke="#475569" strokeWidth="1" />

          {/* Tapered Satin-Chrome Body Trunk connecting Dial Head to Bearing Hub */}
          <path
            d="M 260 214 L 314 214 L 300 292 L 258 292 Z"
            fill="url(#dti-body)"
            stroke="#64748B"
            strokeWidth="1.4"
          />
          {/* Brass reversing direction clutch plate */}
          <rect x="272" y="230" width="28" height="14" rx="2" fill="url(#dti-brass)" stroke="#78350F" strokeWidth="0.9" />
          <line x1="277" y1="237" x2="295" y2="237" stroke="#78350F" strokeWidth="1.4" />

          {/* Pivoting Bearing Hub Knuckle */}
          <circle cx={PIVOT_X} cy={PIVOT_Y} r="14.5" fill="url(#dti-steel)" stroke="#334155" strokeWidth="1.5" />
          <circle cx={PIVOT_X} cy={PIVOT_Y} r="9" fill="#1E293B" stroke="#64748B" strokeWidth="0.9" />
          <circle cx={PIVOT_X} cy={PIVOT_Y} r="5.5" fill="url(#dti-brass)" stroke="#78350F" strokeWidth="1" />
        </g>

        {/* Cosine Error Geometry Diagram Overlay */}
        <g>
          {/* Ideal horizontal reference tangent line (theta = 0°) */}
          <line
            x1={PIVOT_X}
            y1={PIVOT_Y}
            x2={PIVOT_X - LEVER_LEN - 26}
            y2={PIVOT_Y}
            stroke="#15803D"
            strokeWidth="1.3"
            strokeDasharray="4 3"
            opacity="0.88"
          />
          <text
            x={PIVOT_X - LEVER_LEN - 24}
            y={PIVOT_Y + 11}
            fontSize="7.5"
            fontWeight="700"
            fontFamily="monospace"
            fill="#15803D"
          >
            θ = 0° (ideal)
          </text>

          {cosineDeg > 0 && (
            <>
              {/* Crisp angle arc theta */}
              {(() => {
                const arcR = 54;
                const x1 = PIVOT_X - arcR;
                const y1 = PIVOT_Y;
                const x2 = PIVOT_X + Math.cos(leverAngleRad) * arcR;
                const y2 = PIVOT_Y + Math.sin(leverAngleRad) * arcR;
                return (
                  <>
                    <path
                      d={`M ${PIVOT_X} ${PIVOT_Y} L ${x1} ${y1} A ${arcR} ${arcR} 0 0 1 ${x2} ${y2} Z`}
                      fill="#D95D00"
                      opacity="0.14"
                    />
                    <path
                      d={`M ${x1} ${y1} A ${arcR} ${arcR} 0 0 1 ${x2} ${y2}`}
                      fill="none"
                      stroke="#D95D00"
                      strokeWidth="2.2"
                    />
                  </>
                );
              })()}
              <text
                x={PIVOT_X - 78}
                y={PIVOT_Y - 12}
                fontSize="10"
                fontWeight="800"
                fontFamily="monospace"
                fill="#D95D00"
              >
                θ = {cosineDeg}°
              </text>

              {/* True vertical displacement h vs apparent lever projection h / cos θ */}
              <line
                x1={rubyX}
                y1={rubyY}
                x2={rubyX}
                y2={rubyY - 38}
                stroke="#15803D"
                strokeWidth="2"
                strokeDasharray="3 2"
              />
              <polygon points={`${rubyX},${rubyY - 41} ${rubyX - 3},${rubyY - 34} ${rubyX + 3},${rubyY - 34}`} fill="#15803D" />
              <line
                x1={rubyX}
                y1={rubyY}
                x2={rubyX + Math.sin(cosineRad) * 40}
                y2={rubyY - Math.cos(cosineRad) * 40}
                stroke="#D95D00"
                strokeWidth="2.2"
              />
              <rect x={rubyX - 46} y={rubyY - 36} width="40" height="14" rx="2" fill="#F0FDF4" stroke="#15803D" strokeWidth="0.8" />
              <text x={rubyX - 26} y={rubyY - 26} textAnchor="middle" fontSize="8" fontWeight="800" fontFamily="monospace" fill="#15803D">
                h real
              </text>
              <rect x={rubyX + 10} y={rubyY - 49} width="54" height="14" rx="2" fill="#FFF7ED" stroke="#D95D00" strokeWidth="0.8" />
              <text x={rubyX + 37} y={rubyY - 39} textAnchor="middle" fontSize="8" fontWeight="800" fontFamily="monospace" fill="#D95D00">
                h / cos θ
              </text>
            </>
          )}
        </g>

        {/* Slender Tungsten-Carbide Lever Arm + Bright Ruby-Red Contact Ball (Draggable vertically) */}
        <g
          className="cursor-ns-resize"
          onPointerDown={(e) => handlePointerDown('stylus', e)}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
        >
          {/* Tapered carbide lever shaft */}
          <line
            x1={PIVOT_X}
            y1={PIVOT_Y}
            x2={rubyX}
            y2={rubyY}
            stroke="#0F172A"
            strokeWidth="5.4"
            strokeLinecap="round"
          />
          <line
            x1={PIVOT_X}
            y1={PIVOT_Y}
            x2={rubyX}
            y2={rubyY}
            stroke="url(#dti-carbide)"
            strokeWidth="3.6"
            strokeLinecap="round"
          />
          <line
            x1={PIVOT_X}
            y1={PIVOT_Y - 1}
            x2={rubyX}
            y2={rubyY - 1}
            stroke="#CBD5E1"
            strokeWidth="0.9"
            strokeLinecap="round"
            opacity="0.7"
          />
          {/* Carbide stem collar near ruby */}
          <circle
            cx={rubyX + (PIVOT_X - rubyX) * 0.12}
            cy={rubyY + (PIVOT_Y - rubyY) * 0.12}
            r="3"
            fill="#64748B"
            stroke="#1E293B"
            strokeWidth="0.8"
          />
          {/* Bright Ruby-Red Contact Ball */}
          <circle cx={rubyX} cy={rubyY} r="7.2" fill="url(#dti-ruby)" stroke="#881337" strokeWidth="1.1" />
          <circle cx={rubyX - 2.2} cy={rubyY - 2.2} r="2.2" fill="#FFFFFF" opacity="0.9" />
          {/* Wide invisible drag hit region */}
          <circle cx={rubyX} cy={rubyY} r="20" fill="transparent" />
        </g>

        {/* Draggable Cosine Angle Tilt Handle */}
        <g
          className="cursor-ns-resize"
          onPointerDown={(e) => handlePointerDown('cosine', e)}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
        >
          <circle
            cx={(PIVOT_X + rubyX) / 2}
            cy={(PIVOT_Y + rubyY) / 2 - 22}
            r="9.5"
            fill={cosineDeg > 0 ? '#D95D00' : '#15803D'}
            stroke="#FFFFFF"
            strokeWidth="1.5"
          />
          <text
            x={(PIVOT_X + rubyX) / 2}
            y={(PIVOT_Y + rubyY) / 2 - 19}
            textAnchor="middle"
            fontSize="9"
            fontWeight="800"
            fill="#FFFFFF"
          >
            θ
          </text>
        </g>

        {/* ANALOG BALANCED 0-40-0 DIAL HEAD */}
        {!isDigital ? (
          <g filter="url(#dti-shadow)">
            {/* Rotatable Knurled Satin-Chrome Bezel */}
            <g
              className="cursor-grab active:cursor-grabbing"
              onPointerDown={(e) => handlePointerDown('bezel', e)}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
            >
              <circle cx={DIAL_CX} cy={DIAL_CY} r={DIAL_R + 12} fill="url(#dti-chrome-bezel)" stroke="#334155" strokeWidth="2" />
              {Array.from({ length: 56 }).map((_, idx) => {
                const p1 = polar(DIAL_CX, DIAL_CY, DIAL_R + 8, idx * (360 / 56));
                const p2 = polar(DIAL_CX, DIAL_CY, DIAL_R + 12, idx * (360 / 56));
                return <line key={idx} x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} stroke="#334155" strokeWidth="1" opacity="0.6" />;
              })}
            </g>

            {/* Warm Cream / Ivory Dial Face */}
            <circle cx={DIAL_CX} cy={DIAL_CY} r={DIAL_R + 2} fill="#1E293B" />
            <circle cx={DIAL_CX} cy={DIAL_CY} r={DIAL_R} fill="url(#dti-face)" stroke="#64748B" strokeWidth="1" />

            {/* Tolerance Zone Green Arc */}
            {(() => {
              const s = polar(DIAL_CX, DIAL_CY, DIAL_R + 4, tolLowDeg);
              const e = polar(DIAL_CX, DIAL_CY, DIAL_R + 4, tolHighDeg);
              const sweep = (((tolHighDeg - tolLowDeg) % 360) + 360) % 360;
              return (
                <path
                  d={`M ${s.x} ${s.y} A ${DIAL_R + 4} ${DIAL_R + 4} 0 ${sweep > 180 ? 1 : 0} 1 ${e.x} ${e.y}`}
                  fill="none"
                  stroke="#15803D"
                  strokeWidth="4"
                  strokeLinecap="round"
                />
              );
            })()}

            {/* Balanced Dial Graduations: 0 at top, 0..40 CW (+), 0..40 CCW (-) */}
            <g transform={`rotate(${bezelAngleDeg} ${DIAL_CX} ${DIAL_CY})`}>
              {/* Subtle Quadrant Arcs indicating + (right) vs - (left) */}
              <path
                d={`M ${DIAL_CX + 6} ${DIAL_CY - DIAL_R + 22} A ${DIAL_R - 22} ${DIAL_R - 22} 0 0 1 ${DIAL_CX + DIAL_R - 22} ${DIAL_CY}`}
                fill="none"
                stroke="#0F172A"
                strokeWidth="1"
                opacity="0.2"
              />
              <path
                d={`M ${DIAL_CX - 6} ${DIAL_CY - DIAL_R + 22} A ${DIAL_R - 22} ${DIAL_R - 22} 0 0 0 ${DIAL_CX - DIAL_R + 22} ${DIAL_CY}`}
                fill="none"
                stroke="#B91C1C"
                strokeWidth="1"
                opacity="0.25"
              />

              {Array.from({ length: 80 }).map((_, idx) => {
                const signedDiv = idx <= 40 ? idx : idx - 80;
                const deg = signedDiv * 4.5;
                const absDiv = Math.abs(signedDiv);
                const isMajor = absDiv % 10 === 0;
                const isMedium = absDiv % 5 === 0 && !isMajor;
                const p1 = polar(DIAL_CX, DIAL_CY, DIAL_R - 3.5, deg);
                const p2 = polar(
                  DIAL_CX,
                  DIAL_CY,
                  isMajor ? DIAL_R - 17.5 : isMedium ? DIAL_R - 12.5 : DIAL_R - 8.5,
                  deg
                );
                const lp = polar(DIAL_CX, DIAL_CY, DIAL_R - 28.5, deg);
                const tickColor = signedDiv === 0 ? '#D95D00' : signedDiv < 0 ? '#B91C1C' : '#0F172A';
                return (
                  <g key={idx}>
                    <line
                      x1={p1.x}
                      y1={p1.y}
                      x2={p2.x}
                      y2={p2.y}
                      stroke={tickColor}
                      strokeWidth={isMajor ? 1.8 : isMedium ? 1.2 : 0.72}
                    />
                    {isMajor && (
                      <text
                        x={lp.x}
                        y={lp.y + 3.5}
                        textAnchor="middle"
                        fontSize="10.2"
                        fontWeight="800"
                        fontFamily="monospace"
                        fill={tickColor}
                        transform={`rotate(${-bezelAngleDeg} ${lp.x} ${lp.y})`}
                      >
                        {absDiv}
                      </text>
                    )}
                  </g>
                );
              })}

              {/* Crisp +/- Quadrant Badges */}
              <circle cx={DIAL_CX + 26} cy={DIAL_CY - 28} r="8" fill="#F1F5F9" stroke="#334155" strokeWidth="0.8" />
              <text x={DIAL_CX + 26} y={DIAL_CY - 24.5} textAnchor="middle" fontSize="11" fontWeight="800" fill="#0F172A">
                +
              </text>
              <circle cx={DIAL_CX - 26} cy={DIAL_CY - 28} r="8" fill="#FEE2E2" stroke="#B91C1C" strokeWidth="0.8" />
              <text x={DIAL_CX - 26} y={DIAL_CY - 24.5} textAnchor="middle" fontSize="11.5" fontWeight="800" fill="#B91C1C">
                −
              </text>

              <text x={DIAL_CX} y={DIAL_CY + 24} textAnchor="middle" fontSize="8.2" fontWeight="800" fontFamily="monospace" fill="#1E293B">
                0,01 mm • 0–40–0
              </text>
              <text x={DIAL_CX} y={DIAL_CY + 36} textAnchor="middle" fontSize="7.2" fontWeight="700" fontFamily="sans-serif" fill="#64748B" letterSpacing="0.06em">
                METROLAB RUBI
              </text>
            </g>

            {/* Parallax Shadow Needle */}
            <g
              transform={`rotate(${needleAbsoluteDeg + parallaxShadowDeg} ${DIAL_CX} ${DIAL_CY})`}
              opacity={Math.abs(state.parallaxAngleDeg) > 1 ? 0.34 : 0.14}
            >
              <polygon
                points={`${DIAL_CX},${DIAL_CY - DIAL_R + 7} ${DIAL_CX - 2.3},${DIAL_CY + 18} ${DIAL_CX + 2.3},${DIAL_CY + 18}`}
                fill="#0F172A"
              />
            </g>

            {/* Main Pointer Needle */}
            <g transform={`rotate(${needleAbsoluteDeg} ${DIAL_CX} ${DIAL_CY})`}>
              <polygon
                points={`${DIAL_CX},${DIAL_CY - DIAL_R + 6} ${DIAL_CX - 2.5},${DIAL_CY + 18} ${DIAL_CX + 2.5},${DIAL_CY + 18}`}
                fill="#D95D00"
                stroke="#7C2D12"
                strokeWidth="0.6"
              />
              <circle cx={DIAL_CX} cy={DIAL_CY} r="6.5" fill="url(#dti-brass)" stroke="#78350F" strokeWidth="1" />
              <circle cx={DIAL_CX} cy={DIAL_CY} r="2.5" fill="#0F172A" />
            </g>

            {/* Glass Highlight */}
            <path
              d={`M ${DIAL_CX - 62} ${DIAL_CY - 40} A ${DIAL_R - 8} ${DIAL_R - 8} 0 0 1 ${DIAL_CX + 46} ${DIAL_CY - 60} L ${DIAL_CX + 18} ${DIAL_CY - 16} A ${DIAL_R - 42} ${DIAL_R - 42} 0 0 0 ${DIAL_CX - 38} ${DIAL_CY - 4} Z`}
              fill="#FFFFFF"
              opacity="0.18"
              pointerEvents="none"
            />
          </g>
        ) : (
          /* DIGITAL DIAL TEST INDICATOR HEAD (0.002 mm) */
          <g filter="url(#dti-shadow)">
            <rect x="134" y="60" width="212" height="168" rx="14" fill="url(#dti-body)" stroke="#64748B" strokeWidth="2.2" />
            <rect x="140" y="66" width="200" height="156" rx="10" fill="none" stroke="#94A3B8" strokeWidth="0.9" opacity="0.32" />
            <text x="148" y="81" fontSize="8.2" fontWeight="700" fontFamily="sans-serif" fill="#CBD5E1">
              APALPADOR DIGITAL • 0,002
            </text>
            <g transform="translate(274, 69)">
              <rect
                x="0"
                y="0"
                width="62"
                height="16"
                rx="3"
                fill={!state.isPoweredOn ? '#334155' : passFail === 'pass' ? '#15803D' : '#B91C1C'}
              />
              <text x="31" y="11" textAnchor="middle" fontSize="8" fontWeight="700" fontFamily="monospace" fill="#FFFFFF">
                {!state.isPoweredOn ? 'OFF' : passFail === 'pass' ? 'PASSA' : 'NÃO-P'}
              </text>
            </g>

            {/* Olive-Green LCD */}
            <rect
              x="146"
              y="91"
              width="188"
              height="84"
              rx="4.5"
              fill={state.isPoweredOn ? 'url(#dti-lcd)' : '#94A18A'}
              stroke="#0F172A"
              strokeWidth="2"
            />
            {state.isPoweredOn && (
              <g>
                <text x="154" y="103" fontSize="7.5" fontWeight="700" fontFamily="monospace" fill="#182418" opacity={state.zeroOffset !== 0 ? 1 : 0.2}>
                  ZERO
                </text>
                <text x="196" y="103" fontSize="7.5" fontWeight="700" fontFamily="monospace" fill="#182418" opacity={state.isHeld ? 1 : 0.2}>
                  HOLD
                </text>
                <text x="326" y="103" textAnchor="end" fontSize="8" fontWeight="800" fontFamily="monospace" fill="#182418">
                  {passFail === 'pass' ? 'GO' : passFail === 'fail-low' ? '-NG' : '+NG'}
                </text>
                <text x="300" y="136" textAnchor="end" fontSize="27" fontWeight="700" fontFamily="monospace" fill="#182418">
                  {lcdDigits}
                </text>
                <text x="305" y="136" fontSize="11" fontWeight="700" fontFamily="monospace" fill="#182418">
                  {state.unit === 'in' ? 'in' : 'mm'}
                </text>
                {/* Trend Bargraph */}
                <g transform="translate(158, 148)">
                  {Array.from({ length: 21 }).map((_, idx) => {
                    const filled =
                      idx === 10 ||
                      (activeBarIdx > 10 && idx > 10 && idx <= activeBarIdx) ||
                      (activeBarIdx < 10 && idx < 10 && idx >= activeBarIdx);
                    return (
                      <rect
                        key={idx}
                        x={idx * 7.8}
                        y={idx === activeBarIdx ? 0 : 2}
                        width="5.8"
                        height={idx === activeBarIdx ? 12 : 9}
                        rx="0.8"
                        fill="#182418"
                        opacity={filled ? 0.92 : 0.16}
                      />
                    );
                  })}
                  <text x="0" y="21" fontSize="6.5" fontFamily="monospace" fill="#182418">-0,40</text>
                  <text x="82" y="21" textAnchor="middle" fontSize="6.5" fontFamily="monospace" fill="#182418">0</text>
                  <text x="164" y="21" textAnchor="end" fontSize="6.5" fontFamily="monospace" fill="#182418">+0,40</text>
                </g>
              </g>
            )}

            {/* Tactile Buttons */}
            {[
              {
                label: 'ON/OFF',
                x: 146,
                active: state.isPoweredOn,
                accent: '#D95D00',
                onClick: () => onStateChange({ isPoweredOn: !state.isPoweredOn }),
              },
              {
                label: 'ZERO',
                x: 194,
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
                label: 'mm/in',
                x: 242,
                active: state.unit === 'in',
                accent: '#D95D00',
                onClick: () => onStateChange({ unit: state.unit === 'mm' ? 'in' : 'mm' }),
              },
              {
                label: 'HOLD',
                x: 290,
                active: state.isHeld,
                accent: '#B45309',
                onClick: () =>
                  onStateChange({
                    isHeld: !state.isHeld,
                    heldValue: !state.isHeld ? reading.canonicalApparentValue : null,
                  }),
              },
            ].map((btn) => (
              <g key={btn.label} className="cursor-pointer" onClick={btn.onClick}>
                <rect
                  x={btn.x}
                  y="186"
                  width="44"
                  height="27"
                  rx="4"
                  fill={btn.active ? btn.accent : '#334155'}
                  stroke="#64748B"
                  strokeWidth="1.2"
                />
                <text x={btn.x + 22} y="203" textAnchor="middle" fontSize="8.5" fontWeight="700" fontFamily="monospace" fill="#FFFFFF">
                  {btn.label}
                </text>
              </g>
            ))}
          </g>
        )}

        {/* RIGHT SIDE: Bulletproof Radial Optical Loupe OR Cosine Error Geometry Panel */}
        {!isDigital && state.magnifierOpen ? (
          <g>
            <line x1={tipPt.x} y1={tipPt.y} x2={loupeX} y2={paneY + 52} stroke="#D95D00" strokeWidth="1.2" strokeDasharray="4 3" />
            <circle cx={tipPt.x} cy={tipPt.y} r="12" fill="none" stroke="#D95D00" strokeWidth="1.3" strokeDasharray="3 2" />

            <rect x={loupeX} y={loupeY} width={loupeW} height={loupeH} rx="8" fill="#0F172A" stroke="#D95D00" strokeWidth="2" />
            <text x={loupeX + 12} y={loupeY + 21} fontSize="9.5" fontWeight="800" fontFamily="monospace" fill="#F8FAFC">
              LUPA ÓPTICA 3× — ESCALA 0–40–0
            </text>

            <rect x={paneX} y={paneY} width={paneW} height={paneH} rx="5" fill="#FCF9EE" stroke="#64748B" strokeWidth="1.3" />

            <g clipPath="url(#dti-loupe-rect-clip)">
              <circle cx={arcPivotX} cy={arcPivotY} r={arcZoomR + 12} fill="#CBD5E1" stroke="#475569" strokeWidth="1.4" />
              <circle cx={arcPivotX} cy={arcPivotY} r={arcZoomR} fill="#FCF9EE" stroke="#64748B" strokeWidth="1" />

              {/* Centered Balanced Graduations around radialLoupe.centerAngleDeg */}
              {Array.from({ length: 17 }).map((_, offsetIdx) => {
                const rawDiv = centerDivInt + (offsetIdx - 8);
                // Wrap into balanced -39..0..+40 domain (80 divisions per full turn)
                const mod80 = ((rawDiv % 80) + 80) % 80;
                const signedDiv = mod80 <= 40 ? mod80 : mod80 - 80;
                const absDiv = Math.abs(signedDiv);
                const relAngle = rawDiv * 4.5 - radialLoupe.centerAngleDeg;
                const isMajor = absDiv % 10 === 0;
                const isMedium = absDiv % 5 === 0 && !isMajor;
                const pOuter = polar(arcPivotX, arcPivotY, arcZoomR - 2, relAngle);
                const pInner = polar(
                  arcPivotX,
                  arcPivotY,
                  isMajor ? arcZoomR - 36 : isMedium ? arcZoomR - 25 : arcZoomR - 17,
                  relAngle
                );
                const lp = polar(arcPivotX, arcPivotY, arcZoomR - 54, relAngle);
                const isTarget = !hideAnswerHints && signedDiv === clamp(apparentDivRounded, -40, 40);
                const tickColor = isTarget
                  ? '#059669'
                  : signedDiv === 0
                    ? '#D95D00'
                    : signedDiv < 0
                      ? '#B91C1C'
                      : '#0F172A';
                return (
                  <g key={rawDiv}>
                    <line
                      x1={pOuter.x}
                      y1={pOuter.y}
                      x2={pInner.x}
                      y2={pInner.y}
                      stroke={tickColor}
                      strokeWidth={isTarget ? 2.6 : isMajor ? 2.1 : isMedium ? 1.5 : 1.05}
                    />
                    {isMajor && (
                      <text
                        x={lp.x}
                        y={lp.y + 4}
                        textAnchor="middle"
                        fontSize="13.5"
                        fontWeight="800"
                        fontFamily="monospace"
                        fill={tickColor}
                      >
                        {signedDiv === 0 ? '0' : `${signedDiv > 0 ? '+' : '−'}${absDiv}`}
                      </text>
                    )}
                  </g>
                );
              })}

              {/* Parallax Shadow Needle inside Loupe */}
              {Math.abs(state.parallaxAngleDeg) > 1 && (
                <g transform={`rotate(${radialLoupe.pointerOffsetDeg + parallaxShadowDeg} ${arcPivotX} ${arcPivotY})`} opacity="0.3">
                  <polygon
                    points={`${arcPivotX},${arcPivotY - arcZoomR + 7} ${arcPivotX - 3.6},${arcPivotY - arcZoomR + 145} ${arcPivotX + 3.6},${arcPivotY - arcZoomR + 145}`}
                    fill="#0F172A"
                  />
                </g>
              )}

              {/* Emerald Reading Reticle when !hideAnswerHints */}
              {!hideAnswerHints && (
                <g transform={`rotate(${radialLoupe.pointerOffsetDeg} ${arcPivotX} ${arcPivotY})`}>
                  <line
                    x1={arcPivotX}
                    y1={arcPivotY - arcZoomR - 4}
                    x2={arcPivotX}
                    y2={arcPivotY - arcZoomR + 68}
                    stroke="#10B981"
                    strokeWidth="2.4"
                    strokeDasharray="4 2"
                  />
                  <circle cx={arcPivotX} cy={arcPivotY - arcZoomR + 15} r="8.5" fill="none" stroke="#10B981" strokeWidth="2" />
                </g>
              )}

              {/* Centered Orange Needle Tip */}
              <g transform={`rotate(${radialLoupe.pointerOffsetDeg} ${arcPivotX} ${arcPivotY})`}>
                <polygon
                  points={`${arcPivotX},${arcPivotY - arcZoomR + 6} ${arcPivotX - 3.6},${arcPivotY - arcZoomR + 146} ${arcPivotX + 3.6},${arcPivotY - arcZoomR + 146}`}
                  fill="#D95D00"
                  stroke="#7C2D12"
                  strokeWidth="0.7"
                />
              </g>

              {/* Left / Right Sign Direction Badges inside Loupe */}
              <rect x={paneX + 8} y={paneY + 8} width="58" height="17" rx="3" fill="#FEE2E2" stroke="#B91C1C" strokeWidth="0.9" />
              <text x={paneX + 37} y={paneY + 19.5} textAnchor="middle" fontSize="8.2" fontWeight="800" fontFamily="monospace" fill="#B91C1C">
                ← (−) NEG
              </text>
              <rect x={paneX + paneW - 66} y={paneY + 8} width="58" height="17" rx="3" fill="#F1F5F9" stroke="#334155" strokeWidth="0.9" />
              <text x={paneX + paneW - 37} y={paneY + 19.5} textAnchor="middle" fontSize="8.2" fontWeight="800" fontFamily="monospace" fill="#0F172A">
                (+) POS →
              </text>
            </g>

            {/* Loupe Footer: Exact Reading + Cosine Error Note when !hideAnswerHints */}
            {!hideAnswerHints ? (
              <g transform={`translate(${loupeX + 10}, ${loupeY + loupeH - 54})`}>
                <rect x="0" y="0" width={loupeW - 20} height="44" rx="4" fill="#1E293B" stroke="#334155" strokeWidth="1" />
                <text x="10" y="17" fontSize="10" fontWeight="800" fontFamily="monospace" fill="#34D399">
                  Leitura aparente: {apparentDeltaMm >= 0 ? '+' : ''}
                  {formatBrazilianNumber(apparentDeltaMm, 2)} mm ({apparentDivRounded >= 0 ? '+' : ''}
                  {apparentDivRounded} div)
                </text>
                <text
                  x="10"
                  y="34"
                  fontSize="8.4"
                  fontWeight="700"
                  fontFamily="monospace"
                  fill={cosineDeg > 0 ? '#FDBA74' : '#94A3B8'}
                >
                  {cosineDeg > 0
                    ? `⚠ Erro cosseno θ=${cosineDeg}° (×${formatBrazilianNumber(cosineFactor, 3)}) | Real: ${trueDeltaMm >= 0 ? '+' : ''}${formatBrazilianNumber(trueDeltaMm, 2)} mm`
                    : 'Haste alinhada (θ = 0°): sem erro de cosseno.'}
                </text>
              </g>
            ) : (
              <g transform={`translate(${loupeX + 10}, ${loupeY + loupeH - 48})`}>
                <text x="4" y="15" fontSize="8.6" fontFamily="sans-serif" fill="#CBD5E1">
                  Observe o sinal (+ sentido horário / − anti-horário)
                </text>
                <text x="4" y="31" fontSize="8.6" fontFamily="sans-serif" fill="#CBD5E1">
                  e verifique se a haste está paralela à peça (θ = 0°).
                </text>
              </g>
            )}
          </g>
        ) : (
          <g transform="translate(490, 52)">
            <rect
              x="0"
              y="0"
              width="246"
              height="248"
              rx="6"
              fill="#F8FAFC"
              stroke="#CBD5E1"
              strokeWidth="1.2"
              className="dark:fill-[#1E293B] dark:stroke-[#334155]"
            />
            <text x="14" y="24" fontSize="10.5" fontWeight="700" fontFamily="sans-serif" fill="#0F172A" className="dark:fill-slate-100">
              GEOMETRIA DO APALPADOR
            </text>
            <line x1="14" y1="32" x2="232" y2="32" stroke="#CBD5E1" strokeWidth="1" className="dark:stroke-slate-700" />

            <text x="14" y="52" fontSize="9.5" fontFamily="sans-serif" fill="#334155" className="dark:fill-slate-300">
              • Arraste a ponta de rubi (↕) para defletir
            </text>
            <text x="14" y="70" fontSize="9.5" fontFamily="sans-serif" fill="#334155" className="dark:fill-slate-300">
              • Arraste o botão θ (↕) para inclinar haste
            </text>

            {/* Cosine Error Card */}
            <rect
              x="14"
              y="84"
              width="218"
              height="104"
              rx="4"
              fill={cosineDeg > 0 ? '#FFF7ED' : '#F0FDF4'}
              stroke={cosineDeg > 0 ? '#D95D00' : '#15803D'}
              strokeWidth="1.2"
            />
            <text
              x="24"
              y="102"
              fontSize="9"
              fontWeight="700"
              fontFamily="monospace"
              fill={cosineDeg > 0 ? '#D95D00' : '#15803D'}
            >
              ERRO DE COSSENO (θ = {cosineDeg}°)
            </text>
            <text x="24" y="121" fontSize="10.5" fontWeight="700" fontFamily="monospace" fill="#0F172A">
              Fator 1/cos(θ) = {formatBrazilianNumber(cosineFactor, 4)}×
            </text>
            <text x="24" y="138" fontSize="8.8" fontFamily="sans-serif" fill="#334155">
              {cosineDeg === 0
                ? 'Haste paralela à superfície: leitura real sem erro.'
                : `Inclinação amplifica leitura em +${formatBrazilianNumber((cosineFactor - 1) * 100, 1)}%.`}
            </text>
            {cosineDeg > 0 && (
              <g className="cursor-pointer" onClick={() => onStateChange({ cosineAngleDeg: 0 })}>
                <rect x="24" y="152" width="132" height="24" rx="4" fill="#D95D00" />
                <text x="90" y="167" textAnchor="middle" fontSize="9" fontWeight="700" fontFamily="monospace" fill="#FFFFFF">
                  ALINHAR HASTE (0°)
                </text>
              </g>
            )}

            {/* Quick Zero Bezel for Analog */}
            {!isDigital && (
              <g
                className="cursor-pointer"
                onClick={() =>
                  onStateChange({
                    zeroOffset: quantizeToResolution(state.rawValue, 0.01),
                  })
                }
              >
                <rect x="14" y="202" width="114" height="26" rx="4" fill="#1E293B" />
                <text x="71" y="218" textAnchor="middle" fontSize="9" fontWeight="700" fontFamily="monospace" fill="#FFFFFF">
                  ZERAR ARO
                </text>
              </g>
            )}
            {!isDigital && Math.abs(state.zeroOffset) > 1e-5 && (
              <g className="cursor-pointer" onClick={() => onStateChange({ zeroOffset: 0 })}>
                <rect x="136" y="202" width="96" height="26" rx="4" fill="#64748B" />
                <text x="184" y="218" textAnchor="middle" fontSize="9" fontWeight="700" fontFamily="monospace" fill="#FFFFFF">
                  RESET 0
                </text>
              </g>
            )}
          </g>
        )}

        {/* Quick Status Footer Pill */}
        {!hideAnswerHints && !isDigital && (
          <g transform={`translate(${state.magnifierOpen ? 450 : 490}, 320)`}>
            <rect
              x="0"
              y="0"
              width={state.magnifierOpen ? 298 : 246}
              height="32"
              rx="4"
              fill={passFail === 'pass' ? '#DCFCE7' : '#FEE2E2'}
              stroke={passFail === 'pass' ? '#15803D' : '#B91C1C'}
              strokeWidth="1"
            />
            <text
              x={(state.magnifierOpen ? 298 : 246) / 2}
              y="20"
              textAnchor="middle"
              fontSize="9.5"
              fontWeight="700"
              fontFamily="monospace"
              fill={passFail === 'pass' ? '#15803D' : '#B91C1C'}
            >
              {passFail === 'pass'
                ? 'CONFORMIDADE: PASSA (OK)'
                : passFail === 'fail-low'
                  ? 'NÃO-PASSA: ABAIXO DA TOLERÂNCIA'
                  : 'NÃO-PASSA: ACIMA DA TOLERÂNCIA'}
            </text>
          </g>
        )}
      </svg>
    </div>
  );
}
