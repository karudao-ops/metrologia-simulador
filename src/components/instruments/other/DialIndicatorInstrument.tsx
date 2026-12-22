'use client';

import React, { useRef, useState } from 'react';
import { DialIndicatorCadView } from '@/components/instruments/other/DialIndicatorCadView';
import { computeRadialLoupeViewport } from '@/domain/loupe';
import type { InstrumentRenderProps } from '@/domain/types';
import { clamp, formatBrazilianNumber, quantizeToResolution } from '@/domain/units';

const DIAL_CX = 232;
const DIAL_CY = 162;
const DIAL_R = 110;
const SUB_CX = DIAL_CX - 28;
const SUB_CY = DIAL_CY + 14;
const SUB_R = 23;

function polarToCartesian(cx: number, cy: number, r: number, angleDegFromTop: number) {
  const rad = ((angleDegFromTop - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

export function DialIndicatorInstrument(props: InstrumentRenderProps) {
  if (props.variant.technology === 'analog') {
    return <DialIndicatorCadView {...props} />;
  }
  return <DialIndicatorStandardInstrument {...props} />;
}

function DialIndicatorStandardInstrument({
  variant,
  state,
  reading,
  workpiece,
  hideAnswerHints,
  onStateChange,
}: InstrumentRenderProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [dragMode, setDragMode] = useState<'none' | 'plunger' | 'bezel' | 'workpiece'>('none');
  const dragOriginRef = useRef<{
    clientX: number;
    clientY: number;
    startRaw: number;
    startZero: number;
    startWpAngle: number;
    startWpPos: number;
    startAngleDeg: number;
  }>({
    clientX: 0,
    clientY: 0,
    startRaw: 0,
    startZero: 0,
    startWpAngle: 0,
    startWpPos: 0,
    startAngleDeg: 0,
  });

  const isDigital = variant.technology === 'digital';
  const effectivePlungerMm = clamp(
    reading.canonicalTrueValue + state.zeroOffset,
    variant.min,
    variant.max
  );
  const trueDeltaMm = reading.canonicalTrueValue;
  const apparentDeltaMm = reading.canonicalApparentValue;

  const isRunout = workpiece.defect.type === 'runout';
  const plungerTravelNorm = clamp(
    (effectivePlungerMm - variant.min) / Math.max(variant.max - variant.min, 0.001),
    0,
    1
  );
  // Plunger retracts upward as value increases
  const plungerTipY = 358 - plungerTravelNorm * 26;

  // Bezel & needle angles for analog dial (1 rev = 1.00 mm = 360 deg)
  const bezelAngleDeg = (((state.zeroOffset % 1) + 1) % 1) * 360;
  const apparentRelativeDeg = apparentDeltaMm * 360;
  const trueRelativeDeg = trueDeltaMm * 360;
  const needleAbsoluteDeg = bezelAngleDeg + apparentRelativeDeg;
  const needleShadowOffsetDeg =
    Math.abs(apparentRelativeDeg - trueRelativeDeg) > 0.1
      ? -(apparentRelativeDeg - trueRelativeDeg)
      : -state.parallaxAngleDeg * 0.22;

  const revHandDeg = clamp(effectivePlungerMm, 0, 10) * 36;
  const completedTurns = Math.floor(clamp(effectivePlungerMm, 0, 10) + 1e-6);
  const hundredthsDiv =
    ((Math.round((apparentRelativeDeg / 3.6) % 100) + 100) % 100);

  // Radial loupe viewport strictly centered on the main pointer tip (never clipped at 0..99)
  const radialLoupe = computeRadialLoupeViewport({
    pointerAngleDeg: apparentRelativeDeg,
    visibleArcDeg: 40,
  });

  // Tolerance marker angles on bezel (relative to bezel 0)
  const tolLowAngleDeg = bezelAngleDeg + clamp(state.toleranceLower, -0.45, 0.45) * 360;
  const tolHighAngleDeg = bezelAngleDeg + clamp(state.toleranceUpper, -0.45, 0.45) * 360;

  // Digital bargraph computation
  const tolSpan = Math.max(Math.abs(state.toleranceUpper - state.toleranceLower), 0.04);
  const tolMid = (state.toleranceLower + state.toleranceUpper) / 2;
  const barNorm = clamp((trueDeltaMm - tolMid) / (tolSpan * 0.9), -1, 1);
  const barSegments = 21;
  const barCenterIndex = 10;
  const activeBarIndex = Math.round(barCenterIndex + barNorm * 10);

  const passFail =
    reading.passFailStatus ??
    (trueDeltaMm < state.toleranceLower
      ? 'fail-low'
      : trueDeltaMm > state.toleranceUpper
        ? 'fail-high'
        : 'pass');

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
    mode: 'plunger' | 'bezel' | 'workpiece',
    e: React.PointerEvent<SVGGElement>
  ) {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getSvgPoint(e.clientX, e.clientY);
    const startAngleDeg =
      (Math.atan2(pt.y - DIAL_CY, pt.x - DIAL_CX) * 180) / Math.PI + 90;
    dragOriginRef.current = {
      clientX: e.clientX,
      clientY: e.clientY,
      startRaw: state.rawValue,
      startZero: state.zeroOffset,
      startWpAngle: state.workpieceAngleDeg,
      startWpPos: state.workpiecePositionMm,
      startAngleDeg,
    };
    setDragMode(mode);
  }

  function handlePointerMove(e: React.PointerEvent<SVGGElement>) {
    if (dragMode === 'none') return;
    const orig = dragOriginRef.current;
    if (dragMode === 'plunger') {
      const dy = orig.clientY - e.clientY;
      const sensitivity = isDigital ? 0.008 : 0.02;
      const nextRaw = quantizeToResolution(
        clamp(orig.startRaw + dy * sensitivity, variant.min, variant.max),
        variant.canonicalStep
      );
      onStateChange({ rawValue: nextRaw, coupledToWorkpiece: false });
    } else if (dragMode === 'bezel') {
      const pt = getSvgPoint(e.clientX, e.clientY);
      const currAngle = (Math.atan2(pt.y - DIAL_CY, pt.x - DIAL_CX) * 180) / Math.PI + 90;
      let deltaDeg = currAngle - orig.startAngleDeg;
      if (deltaDeg > 180) deltaDeg -= 360;
      if (deltaDeg < -180) deltaDeg += 360;
      const nextZero = quantizeToResolution(
        clamp(orig.startZero + deltaDeg / 360, -1, 1),
        0.01
      );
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

  // Digital LCD string formatting
  const lcdNumericValue = reading.apparentValue;
  const lcdDecimals = state.unit === 'in' ? 5 : 3;
  const lcdSign = lcdNumericValue > 1e-9 ? '+' : lcdNumericValue < -1e-9 ? '-' : ' ';
  const lcdDigits = `${lcdSign}${formatBrazilianNumber(Math.abs(lcdNumericValue), lcdDecimals)}`;

  // Magnifier sight origin on main dial
  const tipPt = polarToCartesian(DIAL_CX, DIAL_CY, DIAL_R - 14, needleAbsoluteDeg);

  // Dual-compartment optical loupe geometry (right side: x=382..748)
  const loupeBoxX = 382;
  const loupeBoxY = 22;
  const loupeBoxW = 366;
  const loupeBoxH = 294;
  // Left compartment: 3x radial arc centered on pointer tip
  const leftCompX = loupeBoxX + 10;
  const leftCompY = loupeBoxY + 34;
  const leftCompW = 212;
  const leftCompH = 198;
  const arcPivotX = leftCompX + leftCompW / 2;
  const arcZoomR = 236;
  const arcPivotY = leftCompY + arcZoomR + 36;
  const centerDivFloat = radialLoupe.centerAngleDeg / 3.6;
  const centerDivInt = Math.round(centerDivFloat);

  // Right compartment: magnified revolution counter (0-10 mm)
  const rightCompX = leftCompX + leftCompW + 8;
  const rightCompY = leftCompY;
  const rightCompW = 126;
  const rightCompH = leftCompH;
  const revZoomCx = rightCompX + rightCompW / 2;
  const revZoomCy = rightCompY + 104;
  const revZoomR = 48;

  return (
    <div className="w-full select-none">
      <svg
        ref={svgRef}
        viewBox="0 0 760 430"
        className="w-full h-auto max-h-[440px] touch-none"
        role="img"
        aria-label={
          isDigital
            ? 'Relógio Comparador Digital 0,001 mm com barra de tendência e Passa/Não-Passa'
            : 'Relógio Comparador Analógico DIN 878 0,01 mm com contador de voltas e aro giratório'
        }
      >
        <defs>
          <linearGradient id="di-steel-v" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#64748B" />
            <stop offset="22%" stopColor="#F1F5F9" />
            <stop offset="52%" stopColor="#CBD5E1" />
            <stop offset="82%" stopColor="#F8FAFC" />
            <stop offset="100%" stopColor="#475569" />
          </linearGradient>
          <linearGradient id="di-bezel" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#64748B" />
            <stop offset="26%" stopColor="#F1F5F9" />
            <stop offset="52%" stopColor="#94A3B8" />
            <stop offset="78%" stopColor="#F8FAFC" />
            <stop offset="100%" stopColor="#334155" />
          </linearGradient>
          <linearGradient id="di-chrome-rim" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#F8FAFC" />
            <stop offset="50%" stopColor="#94A3B8" />
            <stop offset="100%" stopColor="#475569" />
          </linearGradient>
          <linearGradient id="di-brass" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#78350F" />
            <stop offset="35%" stopColor="#F59E0B" />
            <stop offset="68%" stopColor="#FDE68A" />
            <stop offset="100%" stopColor="#78350F" />
          </linearGradient>
          <linearGradient id="di-housing" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#334155" />
            <stop offset="48%" stopColor="#1E293B" />
            <stop offset="100%" stopColor="#0F172A" />
          </linearGradient>
          <linearGradient id="di-lcd" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#D3E2BE" />
            <stop offset="100%" stopColor="#B8CA9F" />
          </linearGradient>
          <linearGradient id="di-granite" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#1E293B" />
            <stop offset="50%" stopColor="#334155" />
            <stop offset="100%" stopColor="#0F172A" />
          </linearGradient>
          <linearGradient id="di-workpiece" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#F1F5F9" />
            <stop offset="48%" stopColor="#94A3B8" />
            <stop offset="100%" stopColor="#475569" />
          </linearGradient>
          <radialGradient id="di-dial-face" cx="42%" cy="34%" r="68%">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="76%" stopColor="#FCFBF5" />
            <stop offset="100%" stopColor="#E6E2D3" />
          </radialGradient>
          <radialGradient id="di-contact-ball" cx="35%" cy="30%" r="70%">
            <stop offset="0%" stopColor="#F8FAFC" />
            <stop offset="45%" stopColor="#64748B" />
            <stop offset="100%" stopColor="#0F172A" />
          </radialGradient>
          <clipPath id="di-loupe-main-clip">
            <rect x={leftCompX} y={leftCompY} width={leftCompW} height={leftCompH} rx="5" />
          </clipPath>
          <filter id="di-shadow" x="-15%" y="-15%" width="130%" height="130%">
            <feDropShadow dx="0" dy="3" stdDeviation="4" floodColor="#0F172A" floodOpacity="0.24" />
          </filter>
        </defs>

        {/* Laboratory Backdrop */}
        <rect x="0" y="0" width="760" height="430" fill="transparent" />

        {/* Magnetic Stand Column & Crossbar (left side) */}
        <g opacity="0.95">
          <rect x="34" y="48" width="16" height="338" rx="2" fill="url(#di-steel-v)" stroke="#475569" strokeWidth="1" />
          {/* Cast magnetic base */}
          <rect x="18" y="348" width="64" height="44" rx="3" fill="#B91C1C" stroke="#7F1D1D" strokeWidth="1.5" />
          <rect x="24" y="355" width="52" height="13" rx="1.5" fill="#1E293B" />
          <text x="50" y="364.5" textAnchor="middle" fill="#F8FAFC" fontSize="7.5" fontFamily="monospace" fontWeight="700">
            BASE MAG
          </text>
          <circle cx="50" cy="380" r="6" fill="#E2E8F0" stroke="#334155" strokeWidth="1" />
          <line x1="46" y1="380" x2="54" y2="380" stroke="#0F172A" strokeWidth="1.5" />
          {/* Horizontal clamp arm to rear mounting lug */}
          <rect x="30" y="154" width="90" height="15" rx="2" fill="url(#di-steel-v)" stroke="#475569" strokeWidth="1" />
          <rect x="26" y="147" width="30" height="29" rx="3" fill="#1E293B" stroke="#475569" strokeWidth="1" />
          <circle cx="41" cy="161.5" r="6" fill="url(#di-brass)" stroke="#78350F" strokeWidth="1" />
        </g>

        {/* Granite Surface Plate (Desempeno) */}
        <g>
          <rect x="96" y="392" width="304" height="24" rx="2" fill="url(#di-granite)" stroke="#0F172A" strokeWidth="1.5" />
          <line x1="96" y1="395" x2="400" y2="395" stroke="#94A3B8" strokeWidth="1" opacity="0.5" />
          <text x="392" y="408" textAnchor="end" fill="#CBD5E1" fontSize="8.5" fontFamily="monospace">
            DESEMPENO GRANITO CLASSE 00
          </text>
        </g>

        {/* Virtual Workpiece beneath Plunger (Draggable) */}
        <g
          className="cursor-ew-resize"
          onPointerDown={(e) => handlePointerDown('workpiece', e)}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
        >
          {isRunout ? (
            <g>
              {/* V-Block supporting rotating shaft */}
              <polygon
                points="170,392 184,364 208,364 232,382 256,364 280,364 294,392"
                fill="#334155"
                stroke="#0F172A"
                strokeWidth="1.2"
              />
              {/* Rotating Shaft with eccentric wobble */}
              <g transform={`translate(0, ${plungerTipY - 340})`}>
                <rect
                  x="156"
                  y="340"
                  width="152"
                  height="34"
                  rx="4"
                  fill="url(#di-workpiece)"
                  stroke="#334155"
                  strokeWidth="1.4"
                />
                {/* Rotation index groove moving with workpieceAngleDeg */}
                <line
                  x1="158"
                  y1={357 + Math.sin((state.workpieceAngleDeg * Math.PI) / 180) * 12}
                  x2="306"
                  y2={357 + Math.sin((state.workpieceAngleDeg * Math.PI) / 180) * 12}
                  stroke="#D95D00"
                  strokeWidth="2"
                  strokeDasharray="6 4"
                />
                {/* Side circular end-cap */}
                <ellipse cx="308" cy="357" rx="7" ry="17" fill="#64748B" stroke="#1E293B" strokeWidth="1.2" />
                <line
                  x1="308"
                  y1="357"
                  x2={308 + Math.cos((state.workpieceAngleDeg * Math.PI) / 180) * 6}
                  y2={357 + Math.sin((state.workpieceAngleDeg * Math.PI) / 180) * 14}
                  stroke="#FDE68A"
                  strokeWidth="2"
                />
              </g>
              {/* Crisp non-clipping label pill on granite surface */}
              <rect x="128" y="395" width="166" height="17" rx="3" fill="#0F172A" stroke="#475569" strokeWidth="0.8" />
              <text x="211" y="406.5" textAnchor="middle" fill="#F8FAFC" fontSize="8.2" fontFamily="monospace" fontWeight="700">
                EIXO BATIMENTO • {Math.round(state.workpieceAngleDeg)}° ↔
              </text>
            </g>
          ) : (
            <g>
              {/* Sliding machined plate for flatness/height check */}
              <g transform={`translate(${(state.workpiecePositionMm - 50) * 0.55}, 0)`}>
                <rect
                  x="144"
                  y={plungerTipY}
                  width="176"
                  height={Math.max(24, 392 - plungerTipY)}
                  rx="2"
                  fill="url(#di-workpiece)"
                  stroke="#334155"
                  strokeWidth="1.4"
                />
                {/* Machined hatching marks */}
                {Array.from({ length: 11 }).map((_, idx) => (
                  <line
                    key={idx}
                    x1={154 + idx * 15}
                    y1={plungerTipY + 4}
                    x2={148 + idx * 15}
                    y2={388}
                    stroke="#64748B"
                    strokeWidth="0.7"
                    opacity="0.45"
                  />
                ))}
                {/* Reference position scale line */}
                <line x1={DIAL_CX} y1={plungerTipY} x2={DIAL_CX} y2={plungerTipY + 12} stroke="#D95D00" strokeWidth="2" />
              </g>
              <rect x="134" y="395" width="154" height="17" rx="3" fill="#0F172A" stroke="#475569" strokeWidth="0.8" />
              <text x="211" y="406.5" textAnchor="middle" fill="#F8FAFC" fontSize="8.2" fontFamily="monospace" fontWeight="700">
                PEÇA • X = {Math.round(state.workpiecePositionMm)} mm ↔
              </text>
            </g>
          )}
        </g>

        {/* Top Dust Cap & Hardened Mounting Stem + Interactive Plunger */}
        <g
          className="cursor-ns-resize"
          onPointerDown={(e) => handlePointerDown('plunger', e)}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
        >
          {/* Top threaded dust cap & lifting stem */}
          <rect
            x={DIAL_CX - 6}
            y={30 - plungerTravelNorm * 12}
            width="12"
            height="36"
            rx="1.5"
            fill="url(#di-steel-v)"
            stroke="#475569"
            strokeWidth="1"
          />
          <rect
            x={DIAL_CX - 10}
            y={18 - plungerTravelNorm * 12}
            width="20"
            height="14"
            rx="3"
            fill="url(#di-chrome-rim)"
            stroke="#334155"
            strokeWidth="1.2"
          />
          {[-6, -3, 0, 3, 6].map((dx) => (
            <line
              key={dx}
              x1={DIAL_CX + dx}
              y1={20 - plungerTravelNorm * 12}
              x2={DIAL_CX + dx}
              y2={30 - plungerTravelNorm * 12}
              stroke="#475569"
              strokeWidth="0.8"
            />
          ))}
          {/* Top boss collar */}
          <rect x={DIAL_CX - 13} y="38" width="26" height="14" rx="2" fill="url(#di-steel-v)" stroke="#475569" strokeWidth="1" />

          {/* Lower mounting stem Ø8h6 with clamping collar */}
          <rect x={DIAL_CX - 14} y="254" width="28" height="54" rx="2" fill="url(#di-steel-v)" stroke="#475569" strokeWidth="1.2" />
          <rect x={DIAL_CX - 18} y="272" width="36" height="13" rx="1.5" fill="#475569" stroke="#1E293B" strokeWidth="1" />
          <line x1={DIAL_CX - 14} y1="296" x2={DIAL_CX + 14} y2="296" stroke="#64748B" strokeWidth="1" />

          {/* Hardened sliding plunger spindle */}
          <rect
            x={DIAL_CX - 5.5}
            y="306"
            width="11"
            height={Math.max(14, plungerTipY - 306 - 5)}
            fill="url(#di-steel-v)"
            stroke="#475569"
            strokeWidth="1"
          />
          {/* Threaded tip collar */}
          <rect
            x={DIAL_CX - 6.5}
            y={plungerTipY - 12}
            width="13"
            height="5"
            rx="1"
            fill="#64748B"
            stroke="#334155"
            strokeWidth="0.8"
          />
          {/* Hardened spherical steel contact tip */}
          <circle cx={DIAL_CX} cy={plungerTipY - 4} r="5.5" fill="url(#di-contact-ball)" stroke="#1E293B" strokeWidth="1.1" />
          <circle cx={DIAL_CX - 1.8} cy={plungerTipY - 5.8} r="1.6" fill="#FFFFFF" opacity="0.9" />
          {/* Invisible wider hit area for smooth plunger drag */}
          <rect x={DIAL_CX - 26} y="264" width="52" height="98" fill="transparent" />
        </g>

        {/* ANALOG DIN 878 DIAL INDICATOR HEAD */}
        {!isDigital ? (
          <g filter="url(#di-shadow)">
            {/* Outer Knurled Satin-Chrome Bezel (Draggable to rotate zeroOffset) */}
            <g
              className="cursor-grab active:cursor-grabbing"
              onPointerDown={(e) => handlePointerDown('bezel', e)}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
            >
              <circle cx={DIAL_CX} cy={DIAL_CY} r={DIAL_R + 15} fill="url(#di-bezel)" stroke="#334155" strokeWidth="2" />
              <circle cx={DIAL_CX} cy={DIAL_CY} r={DIAL_R + 9} fill="none" stroke="#F8FAFC" strokeWidth="1" opacity="0.65" />
              {/* Fine knurling notches around rotating bezel */}
              {Array.from({ length: 72 }).map((_, idx) => {
                const p1 = polarToCartesian(DIAL_CX, DIAL_CY, DIAL_R + 10.5, idx * 5);
                const p2 = polarToCartesian(DIAL_CX, DIAL_CY, DIAL_R + 15, idx * 5);
                return (
                  <line
                    key={idx}
                    x1={p1.x}
                    y1={p1.y}
                    x2={p2.x}
                    y2={p2.y}
                    stroke="#334155"
                    strokeWidth="1"
                    opacity="0.58"
                  />
                );
              })}
              {/* Outer Bezel Locking Clamp Screw at 1:30 */}
              <g transform={`translate(${DIAL_CX + 86}, ${DIAL_CY - 86}) rotate(45)`}>
                <rect x="-5" y="-4" width="10" height="8" rx="1" fill="#475569" stroke="#1E293B" strokeWidth="0.9" />
                <rect x="-9" y="-17" width="18" height="14" rx="2.5" fill="url(#di-brass)" stroke="#78350F" strokeWidth="1.1" />
                <line x1="-5.5" y1="-14" x2="-5.5" y2="-5" stroke="#78350F" strokeWidth="0.9" />
                <line x1="-1.8" y1="-14" x2="-1.8" y2="-5" stroke="#78350F" strokeWidth="0.9" />
                <line x1="1.8" y1="-14" x2="1.8" y2="-5" stroke="#78350F" strokeWidth="0.9" />
                <line x1="5.5" y1="-14" x2="5.5" y2="-5" stroke="#78350F" strokeWidth="0.9" />
              </g>
            </g>

            {/* Inner Machined Chrome Ring & High-Contrast Ivory Dial Face */}
            <circle cx={DIAL_CX} cy={DIAL_CY} r={DIAL_R + 3} fill="#1E293B" />
            <circle cx={DIAL_CX} cy={DIAL_CY} r={DIAL_R} fill="url(#di-dial-face)" stroke="#64748B" strokeWidth="1" />
            {/* Subtle chapter ring circle */}
            <circle cx={DIAL_CX} cy={DIAL_CY} r={DIAL_R - 4} fill="none" stroke="#94A3B8" strokeWidth="0.6" opacity="0.6" />

            {/* Tolerance GO / NO-GO Arc & Clips on Bezel Rim */}
            <g>
              {(() => {
                const startPt = polarToCartesian(DIAL_CX, DIAL_CY, DIAL_R + 5, tolLowAngleDeg);
                const endPt = polarToCartesian(DIAL_CX, DIAL_CY, DIAL_R + 5, tolHighAngleDeg);
                const sweepAngle = (((tolHighAngleDeg - tolLowAngleDeg) % 360) + 360) % 360;
                const largeArc = sweepAngle > 180 ? 1 : 0;
                return (
                  <>
                    <path
                      d={`M ${startPt.x} ${startPt.y} A ${DIAL_R + 5} ${DIAL_R + 5} 0 ${largeArc} 1 ${endPt.x} ${endPt.y}`}
                      fill="none"
                      stroke="#15803D"
                      strokeWidth="4.2"
                      strokeLinecap="round"
                      opacity="0.88"
                    />
                    <g transform={`rotate(${tolLowAngleDeg} ${DIAL_CX} ${DIAL_CY})`}>
                      <polygon
                        points={`${DIAL_CX},${DIAL_CY - DIAL_R + 3} ${DIAL_CX - 5},${DIAL_CY - DIAL_R - 10} ${DIAL_CX + 5},${DIAL_CY - DIAL_R - 10}`}
                        fill="#15803D"
                        stroke="#052E16"
                        strokeWidth="1"
                      />
                    </g>
                    <g transform={`rotate(${tolHighAngleDeg} ${DIAL_CX} ${DIAL_CY})`}>
                      <polygon
                        points={`${DIAL_CX},${DIAL_CY - DIAL_R + 3} ${DIAL_CX - 5},${DIAL_CY - DIAL_R - 10} ${DIAL_CX + 5},${DIAL_CY - DIAL_R - 10}`}
                        fill="#B91C1C"
                        stroke="#450A0A"
                        strokeWidth="1"
                      />
                    </g>
                  </>
                );
              })()}
            </g>

            {/* Rotating Dial Face Graduations (rotated by bezelAngleDeg) */}
            <g transform={`rotate(${bezelAngleDeg} ${DIAL_CX} ${DIAL_CY})`}>
              {Array.from({ length: 100 }).map((_, i) => {
                const deg = i * 3.6;
                const isMajor = i % 10 === 0;
                const isMedium = i % 5 === 0 && !isMajor;
                const rOuter = DIAL_R - 4;
                const rInner = isMajor ? DIAL_R - 19 : isMedium ? DIAL_R - 13.5 : DIAL_R - 9.5;
                const p1 = polarToCartesian(DIAL_CX, DIAL_CY, rOuter, deg);
                const p2 = polarToCartesian(DIAL_CX, DIAL_CY, rInner, deg);
                const labelPt = polarToCartesian(DIAL_CX, DIAL_CY, DIAL_R - 29.5, deg);
                const redLabelPt = polarToCartesian(DIAL_CX, DIAL_CY, DIAL_R - 42.5, deg);
                const ccwValue = i === 0 ? 0 : 100 - i;
                return (
                  <g key={i}>
                    <line
                      x1={p1.x}
                      y1={p1.y}
                      x2={p2.x}
                      y2={p2.y}
                      stroke={i === 0 ? '#D95D00' : '#0F172A'}
                      strokeWidth={isMajor ? 1.8 : isMedium ? 1.2 : 0.72}
                    />
                    {isMajor && (
                      <>
                        <text
                          x={labelPt.x}
                          y={labelPt.y + 3.5}
                          textAnchor="middle"
                          fontSize="10.8"
                          fontWeight="800"
                          fontFamily="monospace"
                          fill={i === 0 ? '#D95D00' : '#0F172A'}
                          transform={`rotate(${-bezelAngleDeg} ${labelPt.x} ${labelPt.y})`}
                        >
                          {i}
                        </text>
                        {i !== 0 && (
                          <text
                            x={redLabelPt.x}
                            y={redLabelPt.y + 2.5}
                            textAnchor="middle"
                            fontSize="7"
                            fontWeight="700"
                            fontFamily="monospace"
                            fill="#B91C1C"
                            opacity="0.78"
                            transform={`rotate(${-bezelAngleDeg} ${redLabelPt.x} ${redLabelPt.y})`}
                          >
                            {ccwValue}
                          </text>
                        )}
                      </>
                    )}
                  </g>
                );
              })}

              {/* Center Dial Nomenclature (strictly clear of inner red ring & sub-dial) */}
              <text x={DIAL_CX} y={DIAL_CY - 39} textAnchor="middle" fontSize="8.8" fontWeight="800" fill="#0F172A" fontFamily="sans-serif" letterSpacing="0.08em">
                METROLAB
              </text>
              <text x={DIAL_CX} y={DIAL_CY - 28} textAnchor="middle" fontSize="7.4" fontWeight="700" fill="#475569" fontFamily="monospace">
                0,01 mm • 0–10 mm
              </text>
              <text x={DIAL_CX + 26} y={DIAL_CY + 16} textAnchor="middle" fontSize="6.8" fontWeight="700" fill="#64748B" fontFamily="monospace">
                DIN 878
              </text>
              <text x={DIAL_CX + 26} y={DIAL_CY + 25} textAnchor="middle" fontSize="6.2" fontWeight="600" fill="#64748B" fontFamily="monospace">
                JEWELED
              </text>
            </g>

            {/* Secondary Revolution Counter Sub-Dial (0-10 mm) — Positioned strictly inside r < 56 for ZERO overlap */}
            <g>
              <circle cx={SUB_CX} cy={SUB_CY} r={SUB_R + 1.5} fill="#CBD5E1" stroke="#64748B" strokeWidth="1" />
              <circle cx={SUB_CX} cy={SUB_CY} r={SUB_R} fill="#FCFBF5" stroke="#94A3B8" strokeWidth="0.8" />
              {Array.from({ length: 10 }).map((_, n) => {
                const deg = n * 36;
                const p1 = polarToCartesian(SUB_CX, SUB_CY, SUB_R - 1.5, deg);
                const p2 = polarToCartesian(SUB_CX, SUB_CY, SUB_R - 5.5, deg);
                const lp = polarToCartesian(SUB_CX, SUB_CY, SUB_R - 10.5, deg);
                return (
                  <g key={n}>
                    <line x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} stroke="#0F172A" strokeWidth="1" />
                    <text
                      x={lp.x}
                      y={lp.y + 2.2}
                      textAnchor="middle"
                      fontSize="6.8"
                      fontWeight="700"
                      fontFamily="monospace"
                      fill="#0F172A"
                    >
                      {n}
                    </text>
                  </g>
                );
              })}
              {/* Revolution counter needle */}
              <g transform={`rotate(${revHandDeg} ${SUB_CX} ${SUB_CY})`}>
                <polygon
                  points={`${SUB_CX},${SUB_CY - SUB_R + 4} ${SUB_CX - 2},${SUB_CY + 5} ${SUB_CX + 2},${SUB_CY + 5}`}
                  fill="#B91C1C"
                />
              </g>
              <circle cx={SUB_CX} cy={SUB_CY} r="2.6" fill="#1E293B" />
              {/* Cleanly positioned VOLTAS (mm) label inside clear center area */}
              <text x={SUB_CX} y={SUB_CY - SUB_R - 4} textAnchor="middle" fontSize="5.8" fontWeight="800" fontFamily="monospace" fill="#475569">
                VOLTAS (mm)
              </text>
            </g>

            {/* Main Pointer Needle Shadow (Parallax Cue) */}
            <g
              transform={`rotate(${needleAbsoluteDeg + needleShadowOffsetDeg} ${DIAL_CX} ${DIAL_CY})`}
              opacity={Math.abs(state.parallaxAngleDeg) > 1 ? 0.34 : 0.16}
            >
              <polygon
                points={`${DIAL_CX},${DIAL_CY - DIAL_R + 7} ${DIAL_CX - 2.4},${DIAL_CY + 22} ${DIAL_CX + 2.4},${DIAL_CY + 22}`}
                fill="#0F172A"
              />
            </g>

            {/* Main Pointer Needle */}
            <g transform={`rotate(${needleAbsoluteDeg} ${DIAL_CX} ${DIAL_CY})`}>
              <polygon
                points={`${DIAL_CX},${DIAL_CY - DIAL_R + 6} ${DIAL_CX - 2.6},${DIAL_CY + 20} ${DIAL_CX + 2.6},${DIAL_CY + 20}`}
                fill="#0F172A"
              />
              <circle cx={DIAL_CX} cy={DIAL_CY + 18} r="4.2" fill="#D95D00" stroke="#7C2D12" strokeWidth="0.8" />
              <circle cx={DIAL_CX} cy={DIAL_CY} r="7.2" fill="url(#di-brass)" stroke="#78350F" strokeWidth="1.2" />
              <circle cx={DIAL_CX} cy={DIAL_CY} r="2.8" fill="#0F172A" />
            </g>

            {/* Glass Crystal Specular Reflection */}
            <path
              d={`M ${DIAL_CX - 80} ${DIAL_CY - 46} A ${DIAL_R - 8} ${DIAL_R - 8} 0 0 1 ${DIAL_CX + 60} ${DIAL_CY - 76} L ${DIAL_CX + 24} ${DIAL_CY - 22} A ${DIAL_R - 45} ${DIAL_R - 45} 0 0 0 ${DIAL_CX - 50} ${DIAL_CY - 6} Z`}
              fill="#FFFFFF"
              opacity="0.2"
              pointerEvents="none"
            />
          </g>
        ) : (
          /* DIGITAL DIAL INDICATOR HEAD (0.001 mm — Mitutoyo ID-C style, zero clipping) */
          <g filter="url(#di-shadow)">
            {/* Outer Machined Industrial Housing (containment guaranteed for faceplate & badges) */}
            <rect
              x={DIAL_CX - 114}
              y={DIAL_CY - 96}
              width="228"
              height="192"
              rx="22"
              fill="url(#di-housing)"
              stroke="#64748B"
              strokeWidth="2.4"
            />
            <rect
              x={DIAL_CX - 107}
              y={DIAL_CY - 89}
              width="214"
              height="178"
              rx="17"
              fill="none"
              stroke="#94A3B8"
              strokeWidth="1"
              opacity="0.35"
            />

            {/* Anodized Faceplate Inset */}
            <rect
              x={DIAL_CX - 102}
              y={DIAL_CY - 84}
              width="204"
              height="168"
              rx="12"
              fill="#171E26"
              stroke="#475569"
              strokeWidth="1.4"
            />
            <text
              x={DIAL_CX - 92}
              y={DIAL_CY - 66}
              fontSize="8.2"
              fontWeight="700"
              fill="#CBD5E1"
              fontFamily="sans-serif"
              letterSpacing="0.05em"
            >
              METROLAB ID-C • 0,001
            </text>

            {/* PASSA / NÃO-PASSA Hardware Status Pill (spacious, zero clipping) */}
            <g transform={`translate(${DIAL_CX + 22}, ${DIAL_CY - 78})`}>
              <rect
                x="0"
                y="0"
                width="72"
                height="18"
                rx="3.5"
                fill={
                  !state.isPoweredOn
                    ? '#334155'
                    : passFail === 'pass'
                      ? '#15803D'
                      : '#B91C1C'
                }
                stroke="#0F172A"
                strokeWidth="0.8"
              />
              <text
                x="36"
                y="12"
                textAnchor="middle"
                fontSize="8"
                fontWeight="800"
                fontFamily="monospace"
                fill="#FFFFFF"
              >
                {!state.isPoweredOn
                  ? 'OFF'
                  : passFail === 'pass'
                    ? 'PASSA'
                    : passFail === 'fail-low'
                      ? 'NÃO-P (-)'
                      : 'NÃO-P (+)'}
              </text>
            </g>

            {/* Recessed Olive-Green LCD Window */}
            <rect
              x={DIAL_CX - 92}
              y={DIAL_CY - 55}
              width="184"
              height="86"
              rx="5"
              fill={state.isPoweredOn ? 'url(#di-lcd)' : '#94A18A'}
              stroke="#0F172A"
              strokeWidth="2.2"
            />

            {state.isPoweredOn && (
              <g>
                {/* Top LCD Status Flags */}
                <text
                  x={DIAL_CX - 84}
                  y={DIAL_CY - 42}
                  fontSize="7.8"
                  fontWeight="700"
                  fontFamily="monospace"
                  fill="#182418"
                  opacity={state.zeroOffset !== 0 ? 1 : 0.22}
                >
                  INC/ZERO
                </text>
                <text
                  x={DIAL_CX - 26}
                  y={DIAL_CY - 42}
                  fontSize="7.8"
                  fontWeight="700"
                  fontFamily="monospace"
                  fill="#182418"
                  opacity={state.isHeld ? 1 : 0.22}
                >
                  HOLD
                </text>
                <text
                  x={DIAL_CX + 84}
                  y={DIAL_CY - 42}
                  textAnchor="end"
                  fontSize="8.5"
                  fontWeight="800"
                  fontFamily="monospace"
                  fill="#182418"
                >
                  {passFail === 'pass' ? 'OK' : passFail === 'fail-low' ? '-NG' : '+NG'}
                </text>

                {/* Primary Digital Value */}
                <text
                  x={DIAL_CX + 62}
                  y={DIAL_CY - 9}
                  textAnchor="end"
                  fontSize={state.unit === 'in' ? '22.5' : '27'}
                  fontWeight="700"
                  fontFamily="monospace"
                  fill="#182418"
                >
                  {lcdDigits}
                </text>
                <text
                  x={DIAL_CX + 66}
                  y={DIAL_CY - 9}
                  fontSize="11"
                  fontWeight="700"
                  fontFamily="monospace"
                  fill="#182418"
                >
                  {state.unit === 'in' ? 'in' : 'mm'}
                </text>

                {/* Live Horizontal Analog Trend Bargraph */}
                <g transform={`translate(${DIAL_CX - 82}, ${DIAL_CY + 2})`}>
                  <line x1="0" y1="3" x2="164" y2="3" stroke="#182418" strokeWidth="0.8" opacity="0.5" />
                  <line x1="38" y1="0" x2="38" y2="6" stroke="#182418" strokeWidth="1.4" />
                  <line x1="82" y1="0" x2="82" y2="7" stroke="#182418" strokeWidth="1.6" />
                  <line x1="126" y1="0" x2="126" y2="6" stroke="#182418" strokeWidth="1.4" />
                  {Array.from({ length: barSegments }).map((_, idx) => {
                    const isFilled =
                      idx === barCenterIndex ||
                      (activeBarIndex > barCenterIndex && idx > barCenterIndex && idx <= activeBarIndex) ||
                      (activeBarIndex < barCenterIndex && idx < barCenterIndex && idx >= activeBarIndex);
                    const isCurrent = idx === activeBarIndex;
                    return (
                      <rect
                        key={idx}
                        x={idx * 7.8}
                        y={isCurrent ? 8 : 10}
                        width="5.8"
                        height={isCurrent ? 10 : 8}
                        rx="0.8"
                        fill="#182418"
                        opacity={isFilled ? 0.92 : 0.16}
                      />
                    );
                  })}
                  <text x="0" y="25" fontSize="6.8" fontFamily="monospace" fill="#182418">
                    -TOL
                  </text>
                  <text x="82" y="25" textAnchor="middle" fontSize="6.8" fontFamily="monospace" fill="#182418">
                    0
                  </text>
                  <text x="164" y="25" textAnchor="end" fontSize="6.8" fontFamily="monospace" fill="#182418">
                    +TOL
                  </text>
                </g>
              </g>
            )}

            {/* Physical Tactile Control Buttons: ON/OFF, ZERO, mm/in, HOLD */}
            {[
              {
                label: 'ON/OFF',
                x: DIAL_CX - 92,
                active: state.isPoweredOn,
                accent: '#D95D00',
                onClick: () => onStateChange({ isPoweredOn: !state.isPoweredOn }),
              },
              {
                label: 'ZERO',
                x: DIAL_CX - 45,
                active: Math.abs(state.zeroOffset) > 1e-6,
                accent: '#15803D',
                onClick: () =>
                  onStateChange({
                    zeroOffset:
                      Math.abs(state.zeroOffset - effectivePlungerMm) < 1e-5
                        ? 0
                        : quantizeToResolution(effectivePlungerMm, variant.canonicalStep),
                  }),
              },
              {
                label: 'mm/in',
                x: DIAL_CX + 2,
                active: state.unit === 'in',
                accent: '#D95D00',
                onClick: () => onStateChange({ unit: state.unit === 'mm' ? 'in' : 'mm' }),
              },
              {
                label: 'HOLD',
                x: DIAL_CX + 49,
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
                  y={DIAL_CY + 44}
                  width="43"
                  height="28"
                  rx="4.5"
                  fill={btn.active ? btn.accent : '#334155'}
                  stroke="#64748B"
                  strokeWidth="1.2"
                />
                <text
                  x={btn.x + 21.5}
                  y={DIAL_CY + 61}
                  textAnchor="middle"
                  fontSize="8.5"
                  fontWeight="700"
                  fontFamily="monospace"
                  fill="#F8FAFC"
                >
                  {btn.label}
                </text>
              </g>
            ))}
          </g>
        )}

        {/* RIGHT PANEL: Dual-Compartment Optical Loupe (Analog) OR Telemetry/Interaction Guide */}
        {!isDigital && state.magnifierOpen ? (
          <g>
            {/* Sight leader line from needle tip to loupe */}
            <line
              x1={tipPt.x}
              y1={tipPt.y}
              x2={loupeBoxX}
              y2={leftCompY + 54}
              stroke="#D95D00"
              strokeWidth="1.2"
              strokeDasharray="4 3"
              opacity="0.85"
            />
            <circle cx={tipPt.x} cy={tipPt.y} r="13" fill="none" stroke="#D95D00" strokeWidth="1.4" strokeDasharray="3 2" />

            {/* Dual-Compartment Optical Loupe Chassis */}
            <rect
              x={loupeBoxX}
              y={loupeBoxY}
              width={loupeBoxW}
              height={loupeBoxH}
              rx="8"
              fill="#0F172A"
              stroke="#D95D00"
              strokeWidth="2"
            />
            <text
              x={loupeBoxX + 12}
              y={loupeBoxY + 21}
              fontSize="9.5"
              fontWeight="800"
              fontFamily="monospace"
              fill="#F8FAFC"
            >
              LUPA ÓPTICA DUPLA 3× — CENTÉSIMOS + VOLTAS
            </text>

            {/* LEFT COMPARTMENT: 3x Zoomed Radial Arc centered on pointer tip */}
            <rect
              x={leftCompX}
              y={leftCompY}
              width={leftCompW}
              height={leftCompH}
              rx="5"
              fill="#FCFBF5"
              stroke="#64748B"
              strokeWidth="1.3"
            />
            <g clipPath="url(#di-loupe-main-clip)">
              {/* Outer ivory/chrome bezel edge curve */}
              <circle cx={arcPivotX} cy={arcPivotY} r={arcZoomR + 12} fill="#CBD5E1" stroke="#475569" strokeWidth="1.5" />
              <circle cx={arcPivotX} cy={arcPivotY} r={arcZoomR} fill="#FCFBF5" stroke="#64748B" strokeWidth="1" />

              {/* Zoomed Graduations around radialLoupe.centerAngleDeg */}
              {Array.from({ length: 19 }).map((_, offsetIdx) => {
                const divRaw = centerDivInt + (offsetIdx - 9);
                const divIndex = ((divRaw % 100) + 100) % 100;
                const ccwIndex = divIndex === 0 ? 0 : 100 - divIndex;
                const relAngle = divRaw * 3.6 - radialLoupe.centerAngleDeg;
                const isMajor = divIndex % 10 === 0;
                const isMedium = divIndex % 5 === 0 && !isMajor;
                const pOuter = polarToCartesian(arcPivotX, arcPivotY, arcZoomR - 2, relAngle);
                const pInner = polarToCartesian(
                  arcPivotX,
                  arcPivotY,
                  isMajor ? arcZoomR - 36 : isMedium ? arcZoomR - 26 : arcZoomR - 18,
                  relAngle
                );
                const lp = polarToCartesian(arcPivotX, arcPivotY, arcZoomR - 54, relAngle);
                const redLp = polarToCartesian(arcPivotX, arcPivotY, arcZoomR - 72, relAngle);
                const isTarget = !hideAnswerHints && divIndex === hundredthsDiv;
                return (
                  <g key={divRaw}>
                    <line
                      x1={pOuter.x}
                      y1={pOuter.y}
                      x2={pInner.x}
                      y2={pInner.y}
                      stroke={isTarget ? '#059669' : divIndex === 0 ? '#D95D00' : '#0F172A'}
                      strokeWidth={isTarget ? 2.6 : isMajor ? 2.2 : isMedium ? 1.6 : 1.1}
                    />
                    {isMajor && (
                      <>
                        <text
                          x={lp.x}
                          y={lp.y + 4}
                          textAnchor="middle"
                          fontSize="13.5"
                          fontWeight="800"
                          fontFamily="monospace"
                          fill={divIndex === 0 ? '#D95D00' : '#0F172A'}
                        >
                          {divIndex}
                        </text>
                        {divIndex !== 0 && (
                          <text
                            x={redLp.x}
                            y={redLp.y + 3}
                            textAnchor="middle"
                            fontSize="9"
                            fontWeight="700"
                            fontFamily="monospace"
                            fill="#B91C1C"
                            opacity="0.72"
                          >
                            {ccwIndex}
                          </text>
                        )}
                      </>
                    )}
                  </g>
                );
              })}

              {/* Parallax Shadow Needle inside Loupe */}
              {Math.abs(state.parallaxAngleDeg) > 1 && (
                <g transform={`rotate(${radialLoupe.pointerOffsetDeg + needleShadowOffsetDeg} ${arcPivotX} ${arcPivotY})`} opacity="0.32">
                  <polygon
                    points={`${arcPivotX},${arcPivotY - arcZoomR + 8} ${arcPivotX - 4.2},${arcPivotY - arcZoomR + 148} ${arcPivotX + 4.2},${arcPivotY - arcZoomR + 148}`}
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
                    y2={arcPivotY - arcZoomR + 66}
                    stroke="#10B981"
                    strokeWidth="2.4"
                    strokeDasharray="4 2"
                  />
                  <circle
                    cx={arcPivotX}
                    cy={arcPivotY - arcZoomR + 14}
                    r="8"
                    fill="none"
                    stroke="#10B981"
                    strokeWidth="2"
                  />
                </g>
              )}

              {/* Crisp Main Pointer Needle Tip (strictly centered) */}
              <g transform={`rotate(${radialLoupe.pointerOffsetDeg} ${arcPivotX} ${arcPivotY})`}>
                <polygon
                  points={`${arcPivotX},${arcPivotY - arcZoomR + 7} ${arcPivotX - 3.6},${arcPivotY - arcZoomR + 150} ${arcPivotX + 3.6},${arcPivotY - arcZoomR + 150}`}
                  fill="#0F172A"
                />
                <polygon
                  points={`${arcPivotX},${arcPivotY - arcZoomR + 7} ${arcPivotX - 1.5},${arcPivotY - arcZoomR + 36} ${arcPivotX + 1.5},${arcPivotY - arcZoomR + 36}`}
                  fill="#D95D00"
                />
              </g>

              {/* Left compartment header & hundredths callout */}
              <rect x={leftCompX + 6} y={leftCompY + 6} width="124" height="17" rx="3" fill="#0F172A" opacity="0.86" />
              <text x={leftCompX + 12} y={leftCompY + 17.5} fontSize="8" fontWeight="700" fontFamily="monospace" fill="#F8FAFC">
                PONTEIRO PRINCIPAL (0,01)
              </text>

              {!hideAnswerHints && (
                <g transform={`translate(${leftCompX + 6}, ${leftCompY + leftCompH - 26})`}>
                  <rect x="0" y="0" width={leftCompW - 12} height="20" rx="3" fill="#052E16" stroke="#10B981" strokeWidth="1.2" />
                  <text
                    x={(leftCompW - 12) / 2}
                    y="13.5"
                    textAnchor="middle"
                    fontSize="9.2"
                    fontWeight="800"
                    fontFamily="monospace"
                    fill="#A7F3D0"
                  >
                    Centésimos: {hundredthsDiv} div ({formatBrazilianNumber(hundredthsDiv * 0.01, 2)} mm)
                  </text>
                </g>
              )}
            </g>

            {/* RIGHT COMPARTMENT: Magnified Revolution Counter (0-10 mm) */}
            <rect
              x={rightCompX}
              y={rightCompY}
              width={rightCompW}
              height={rightCompH}
              rx="5"
              fill="#F8FAFC"
              stroke="#64748B"
              strokeWidth="1.3"
            />
            <rect x={rightCompX + 6} y={rightCompY + 6} width={rightCompW - 12} height="17" rx="3" fill="#1E293B" />
            <text
              x={revZoomCx}
              y={rightCompY + 17.5}
              textAnchor="middle"
              fontSize="8"
              fontWeight="700"
              fontFamily="monospace"
              fill="#F8FAFC"
            >
              CONTADOR VOLTAS
            </text>

            {/* Magnified 0-10 mm Sub-Dial */}
            <circle cx={revZoomCx} cy={revZoomCy} r={revZoomR + 3} fill="#CBD5E1" stroke="#475569" strokeWidth="1.3" />
            <circle cx={revZoomCx} cy={revZoomCy} r={revZoomR} fill="#FCFBF5" stroke="#94A3B8" strokeWidth="1" />

            {/* Highlight completed whole turns arc when !hideAnswerHints */}
            {!hideAnswerHints && completedTurns > 0 && completedTurns < 10 && (
              (() => {
                const endAngle = completedTurns * 36;
                const startPt = polarToCartesian(revZoomCx, revZoomCy, revZoomR - 6, 0);
                const endPt = polarToCartesian(revZoomCx, revZoomCy, revZoomR - 6, endAngle);
                const largeArc = endAngle > 180 ? 1 : 0;
                return (
                  <path
                    d={`M ${startPt.x} ${startPt.y} A ${revZoomR - 6} ${revZoomR - 6} 0 ${largeArc} 1 ${endPt.x} ${endPt.y}`}
                    fill="none"
                    stroke="#10B981"
                    strokeWidth="6"
                    opacity="0.35"
                  />
                );
              })()
            )}

            {Array.from({ length: 10 }).map((_, n) => {
              const deg = n * 36;
              const p1 = polarToCartesian(revZoomCx, revZoomCy, revZoomR - 2, deg);
              const p2 = polarToCartesian(revZoomCx, revZoomCy, revZoomR - 10, deg);
              const lp = polarToCartesian(revZoomCx, revZoomCy, revZoomR - 18.5, deg);
              const isCompleted = !hideAnswerHints && n === completedTurns;
              return (
                <g key={n}>
                  <line
                    x1={p1.x}
                    y1={p1.y}
                    x2={p2.x}
                    y2={p2.y}
                    stroke={isCompleted ? '#059669' : '#0F172A'}
                    strokeWidth={isCompleted ? 2.4 : 1.3}
                  />
                  {isCompleted && (
                    <circle cx={lp.x} cy={lp.y} r="7.5" fill="#DCFCE7" stroke="#10B981" strokeWidth="1.2" />
                  )}
                  <text
                    x={lp.x}
                    y={lp.y + 3.2}
                    textAnchor="middle"
                    fontSize="9.5"
                    fontWeight="800"
                    fontFamily="monospace"
                    fill={isCompleted ? '#059669' : '#0F172A'}
                  >
                    {n}
                  </text>
                </g>
              );
            })}

            {/* Magnified Revolution Hand */}
            <g transform={`rotate(${revHandDeg} ${revZoomCx} ${revZoomCy})`}>
              <polygon
                points={`${revZoomCx},${revZoomCy - revZoomR + 6} ${revZoomCx - 3},${revZoomCy + 10} ${revZoomCx + 3},${revZoomCy + 10}`}
                fill="#B91C1C"
                stroke="#7F1D1D"
                strokeWidth="0.6"
              />
            </g>
            <circle cx={revZoomCx} cy={revZoomCy} r="4.5" fill="url(#di-brass)" stroke="#78350F" strokeWidth="0.9" />
            <circle cx={revZoomCx} cy={revZoomCy} r="1.8" fill="#0F172A" />

            {/* Completed Turns Badge inside Right Compartment */}
            {!hideAnswerHints ? (
              <g transform={`translate(${rightCompX + 6}, ${rightCompY + rightCompH - 26})`}>
                <rect x="0" y="0" width={rightCompW - 12} height="20" rx="3" fill="#052E16" stroke="#10B981" strokeWidth="1.2" />
                <text
                  x={(rightCompW - 12) / 2}
                  y="13.5"
                  textAnchor="middle"
                  fontSize="9"
                  fontWeight="800"
                  fontFamily="monospace"
                  fill="#A7F3D0"
                >
                  {completedTurns} {completedTurns === 1 ? 'volta' : 'voltas'} ({completedTurns} mm)
                </text>
              </g>
            ) : (
              <text
                x={revZoomCx}
                y={rightCompY + rightCompH - 12}
                textAnchor="middle"
                fontSize="8"
                fontWeight="700"
                fontFamily="monospace"
                fill="#475569"
              >
                1 volta = 1,00 mm
              </text>
            )}

            {/* Combined Loupe Footer */}
            {!hideAnswerHints ? (
              <g transform={`translate(${loupeBoxX + 10}, ${loupeBoxY + loupeBoxH - 52})`}>
                <rect x="0" y="0" width={loupeBoxW - 20} height="42" rx="4" fill="#1E293B" stroke="#334155" strokeWidth="1" />
                <text x="10" y="16" fontSize="8.5" fontWeight="700" fontFamily="monospace" fill="#94A3B8">
                  LEITURA COMBINADA (VOLTAS + CENTÉSIMOS):
                </text>
                <text x="10" y="33" fontSize="10.5" fontWeight="800" fontFamily="monospace" fill="#34D399">
                  {state.zeroOffset === 0
                    ? `${completedTurns},00 + ${formatBrazilianNumber(hundredthsDiv * 0.01, 2)} = ${formatBrazilianNumber(apparentDeltaMm, 2)} mm`
                    : `Desvio relativo ao aro: ${apparentDeltaMm >= 0 ? '+' : ''}${formatBrazilianNumber(apparentDeltaMm, 2)} mm`}
                </text>
              </g>
            ) : (
              <g transform={`translate(${loupeBoxX + 10}, ${loupeBoxY + loupeBoxH - 46})`}>
                <text x="4" y="14" fontSize="8.8" fontFamily="sans-serif" fill="#CBD5E1">
                  1. Conte as voltas inteiras (mm) no mostrador menor à direita.
                </text>
                <text x="4" y="30" fontSize="8.8" fontFamily="sans-serif" fill="#CBD5E1">
                  2. Some os centésimos (0,01 mm) indicados pelo ponteiro principal.
                </text>
              </g>
            )}
          </g>
        ) : (
          /* Interactive Control & Info Card inside SVG right margin */
          <g transform="translate(492, 54)">
            <rect
              x="0"
              y="0"
              width="244"
              height="230"
              rx="6"
              fill="#F8FAFC"
              stroke="#CBD5E1"
              strokeWidth="1.2"
              className="dark:fill-[#1E293B] dark:stroke-[#334155]"
            />
            <text x="14" y="24" fontSize="10.5" fontWeight="700" fontFamily="sans-serif" fill="#0F172A" className="dark:fill-slate-100">
              CONTROLES DIRETOS NA BANCADA
            </text>
            <line x1="14" y1="32" x2="230" y2="32" stroke="#CBD5E1" strokeWidth="1" className="dark:stroke-slate-700" />

            <text x="14" y="52" fontSize="9.5" fontFamily="sans-serif" fill="#334155" className="dark:fill-slate-300">
              • Arraste a haste apalpadora (↕)
            </text>
            {!isDigital && (
              <text x="14" y="70" fontSize="9.5" fontFamily="sans-serif" fill="#334155" className="dark:fill-slate-300">
                • Gire o aro recartilhado para zerar
              </text>
            )}
            <text x="14" y={isDigital ? 70 : 88} fontSize="9.5" fontFamily="sans-serif" fill="#334155" className="dark:fill-slate-300">
              • Arraste a peça (↔) para {isRunout ? 'girar eixo' : 'varrer'}
            </text>

            {/* Quick Zero Bezel Action for Analog */}
            {!isDigital && (
              <g
                className="cursor-pointer"
                onClick={() =>
                  onStateChange({
                    zeroOffset: quantizeToResolution(effectivePlungerMm % 1, 0.01),
                  })
                }
              >
                <rect x="14" y="102" width="116" height="24" rx="4" fill="#D95D00" />
                <text x="72" y="117" textAnchor="middle" fontSize="9.2" fontWeight="700" fontFamily="monospace" fill="#FFFFFF">
                  ZERAR ARO (0)
                </text>
              </g>
            )}
            {!isDigital && Math.abs(state.zeroOffset) > 1e-5 && (
              <g className="cursor-pointer" onClick={() => onStateChange({ zeroOffset: 0 })}>
                <rect x="138" y="102" width="92" height="24" rx="4" fill="#334155" />
                <text x="184" y="117" textAnchor="middle" fontSize="9" fontWeight="700" fontFamily="monospace" fill="#F8FAFC">
                  RESET ARO
                </text>
              </g>
            )}

            {/* Tolerance window summary */}
            <rect
              x="14"
              y="140"
              width="216"
              height="74"
              rx="4"
              fill="#FFFFFF"
              stroke="#CBD5E1"
              strokeWidth="1"
              className="dark:fill-[#0F172A] dark:stroke-slate-700"
            />
            <text x="24" y="158" fontSize="8.8" fontWeight="700" fontFamily="monospace" fill="#64748B">
              FAIXA DE TOLERÂNCIA (GO / NO-GO)
            </text>
            <text x="24" y="176" fontSize="10.2" fontWeight="700" fontFamily="monospace" fill="#0F172A" className="dark:fill-slate-100">
              {formatBrazilianNumber(state.toleranceLower, 3)} a +{formatBrazilianNumber(state.toleranceUpper, 3)} mm
            </text>
            {(!hideAnswerHints || isDigital) && state.isPoweredOn ? (
              <g transform="translate(24, 186)">
                <rect
                  x="0"
                  y="0"
                  width="196"
                  height="19"
                  rx="3"
                  fill={passFail === 'pass' ? '#DCFCE7' : '#FEE2E2'}
                />
                <text
                  x="8"
                  y="13"
                  fontSize="8.8"
                  fontWeight="700"
                  fontFamily="monospace"
                  fill={passFail === 'pass' ? '#15803D' : '#B91C1C'}
                >
                  {passFail === 'pass'
                    ? '● PASSA (CONFORME)'
                    : passFail === 'fail-low'
                      ? '▲ NÃO-PASSA (ABAIXO)'
                      : '▲ NÃO-PASSA (ACIMA)'}
                </text>
              </g>
            ) : (
              <text x="24" y="198" fontSize="8.5" fontFamily="monospace" fill="#64748B">
                Modo avaliação: leia os ponteiros
              </text>
            )}
          </g>
        )}

        {/* Parallax Warning Badge */}
        {!isDigital && Math.abs(state.parallaxAngleDeg) > 1 && (
          <g transform={`translate(${state.magnifierOpen ? 382 : 492}, ${state.magnifierOpen ? 326 : 296})`}>
            <rect
              x="0"
              y="0"
              width={state.magnifierOpen ? 366 : 244}
              height="38"
              rx="4"
              fill="#FFF7ED"
              stroke="#D95D00"
              strokeWidth="1.2"
            />
            <text x="12" y="15" fontSize="9" fontWeight="700" fontFamily="monospace" fill="#D95D00">
              ALERTA DE PARALAXE: {state.parallaxAngleDeg > 0 ? '+' : ''}
              {Math.round(state.parallaxAngleDeg)}°
            </text>
            <text x="12" y="29" fontSize="8.5" fontFamily="sans-serif" fill="#7C2D12">
              Alinhe o olhar a 0° para sobrepor ponteiro e sombra.
            </text>
          </g>
        )}
      </svg>
    </div>
  );
}
