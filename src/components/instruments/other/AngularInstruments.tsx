'use client';

import React, { useRef, useState } from 'react';
import { computeRadialLoupeViewport, computeVernierLoupeViewport } from '@/domain/loupe';
import type { InstrumentRenderProps } from '@/domain/types';
import {
  clamp,
  decimalDegreesToDms,
  formatBrazilianNumber,
  formatDms,
  quantizeToResolution,
} from '@/domain/units';

function polarMath(cx: number, cy: number, r: number, angleDegFromRightCCW: number) {
  const rad = (angleDegFromRightCCW * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy - r * Math.sin(rad),
  };
}

function polarFromTopCW(cx: number, cy: number, r: number, angleDegFromTopCW: number) {
  const rad = ((angleDegFromTopCW - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

export function ProtractorInstrument({
  variant,
  state,
  reading,
  hideAnswerHints,
  onStateChange,
}: InstrumentRenderProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [dragging, setDragging] = useState(false);

  const cx = 252;
  const cy = 296;
  const outerR = 164;
  const innerR = 100;

  const trueDeg = clamp(reading.canonicalTrueValue, 0, 180);
  const apparentDeg = clamp(reading.canonicalApparentValue, 0, 180);
  const parallaxDeltaDeg = apparentDeg - trueDeg;

  // Bulletproof radial loupe viewport — guaranteed non-clipping even at 0° and 180°
  const radialLoupe = computeRadialLoupeViewport({
    pointerAngleDeg: apparentDeg,
    visibleArcDeg: 32,
    minAngleDeg: 0,
    maxAngleDeg: 180,
  });

  function updateAngleFromPointer(clientX: number, clientY: number) {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * 760;
    const y = ((clientY - rect.top) / rect.height) * 410;
    const rawDeg = (Math.atan2(cy - y, x - cx) * 180) / Math.PI;
    const clampedDeg = clamp(rawDeg < -45 ? 180 : rawDeg < 0 ? 0 : rawDeg, 0, 180);
    const quantized = quantizeToResolution(clampedDeg, variant.canonicalStep);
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

  // Beveled virtual workpiece polygon matching trueDeg
  const bevelTip = polarMath(cx, cy, 136, trueDeg);
  const readingEdgePt = polarMath(cx, cy, outerR - 14, apparentDeg);

  // Loupe geometry (right panel: x=456..748)
  const loupeX = 456;
  const loupeY = 22;
  const loupeW = 292;
  const loupeH = 270;
  const paneX = loupeX + 10;
  const paneY = loupeY + 34;
  const paneW = loupeW - 20;
  const paneH = 182;
  const arcPivotX = paneX + paneW / 2;
  const arcZoomR = 266;
  const arcPivotY = paneY + arcZoomR + 30;
  const minTickDeg = Math.max(0, Math.floor(radialLoupe.startAngleDeg) - 2);
  const maxTickDeg = Math.min(180, Math.ceil(radialLoupe.endAngleDeg) + 2);
  const apparentDegRounded = Math.round(apparentDeg);

  return (
    <div className="w-full select-none">
      <svg
        ref={svgRef}
        viewBox="0 0 760 410"
        className="w-full h-auto max-h-[430px] touch-none"
        role="img"
        aria-label="Transferidor de graus analógico industrial 0° a 180° com escala dupla e lâmina articulada"
      >
        <defs>
          <linearGradient id="prot-steel" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#F8FAFC" />
            <stop offset="32%" stopColor="#E2E8F0" />
            <stop offset="68%" stopColor="#CBD5E1" />
            <stop offset="100%" stopColor="#94A3B8" />
          </linearGradient>
          <linearGradient id="prot-blade" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#CBD5E1" />
            <stop offset="45%" stopColor="#F8FAFC" />
            <stop offset="100%" stopColor="#94A3B8" />
          </linearGradient>
          <linearGradient id="prot-brass" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#78350F" />
            <stop offset="38%" stopColor="#F59E0B" />
            <stop offset="72%" stopColor="#FDE68A" />
            <stop offset="100%" stopColor="#78350F" />
          </linearGradient>
          <linearGradient id="prot-workpiece" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#64748B" />
            <stop offset="50%" stopColor="#475569" />
            <stop offset="100%" stopColor="#334155" />
          </linearGradient>
          <clipPath id="prot-loupe-rect-clip">
            <rect x={paneX} y={paneY} width={paneW} height={paneH} rx="5" />
          </clipPath>
          <filter id="prot-shadow" x="-12%" y="-12%" width="124%" height="124%">
            <feDropShadow dx="0" dy="3" stdDeviation="3.5" floodColor="#0F172A" floodOpacity="0.22" />
          </filter>
        </defs>

        {/* Reference Workbench Line */}
        <rect x="24" y="346" width="446" height="24" rx="2" fill="#334155" stroke="#0F172A" strokeWidth="1.4" />
        <line x1="24" y1="349" x2="470" y2="349" stroke="#94A3B8" strokeWidth="0.9" opacity="0.45" />
        <text x="38" y="362" fontSize="8.8" fontFamily="monospace" fill="#CBD5E1">
          MESA DE TRAÇAGEM / REFERÊNCIA 0°
        </text>

        {/* Beveled Machined Workpiece sitting on workbench */}
        <g opacity="0.9">
          <polygon
            points={`${cx + 146},${cy} ${cx},${cy} ${bevelTip.x},${bevelTip.y} ${cx + 146},${Math.min(cy - 10, bevelTip.y)}`}
            fill="url(#prot-workpiece)"
            stroke="#1E293B"
            strokeWidth="1.5"
          />
          <text x={cx + 90} y={cy - 12} textAnchor="middle" fontSize="8.2" fontWeight="700" fontFamily="monospace" fill="#E2E8F0">
            PEÇA CHANFRADA
          </text>
        </g>

        {/* Satin Stainless Semicircular Protractor Head */}
        <g filter="url(#prot-shadow)">
          <path
            d={`
              M ${cx - outerR} ${cy}
              A ${outerR} ${outerR} 0 0 1 ${cx + outerR} ${cy}
              L ${cx + outerR} ${cy + 50}
              L ${cx - outerR} ${cy + 50}
              Z
              M ${cx - innerR} ${cy - 4}
              L ${cx + innerR} ${cy - 4}
              A ${innerR} ${innerR} 0 0 0 ${cx - innerR} ${cy - 4}
              Z
            `}
            fillRule="evenodd"
            fill="url(#prot-steel)"
            stroke="#475569"
            strokeWidth="1.8"
          />
          {/* Inner beveled chamfer ring */}
          <path
            d={`M ${cx - outerR + 3} ${cy} A ${outerR - 3} ${outerR - 3} 0 0 1 ${cx + outerR - 3} ${cy}`}
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="1"
            opacity="0.7"
          />

          {/* Milled Base Stock */}
          <rect x={cx - outerR} y={cy + 30} width={outerR * 2} height="20" fill="#CBD5E1" stroke="#475569" strokeWidth="1.2" />
          <text x={cx - 146} y={cy + 43} fontSize="8.2" fontWeight="800" fontFamily="monospace" fill="#1E293B">
            METROLAB DIN 875 • 0°–180° • 1°
          </text>
          <text x={cx + 146} y={cy + 43} textAnchor="end" fontSize="8.2" fontWeight="600" fontFamily="monospace" fill="#475569">
            INOX CROMO-FOSCO
          </text>

          {/* Dual-Direction Laser-Etched 0°..180° & 180°..0° Graduations */}
          {Array.from({ length: 181 }).map((_, deg) => {
            const isMajor = deg % 10 === 0;
            const isMedium = deg % 5 === 0 && !isMajor;
            const p1 = polarMath(cx, cy, outerR - 2, deg);
            const p2 = polarMath(
              cx,
              cy,
              isMajor ? outerR - 22 : isMedium ? outerR - 15 : outerR - 9.5,
              deg
            );
            const outerLabelPt = polarMath(cx, cy, outerR - 33, deg);
            const innerLabelPt = polarMath(cx, cy, outerR - 49, deg);
            return (
              <g key={deg}>
                <line
                  x1={p1.x}
                  y1={p1.y}
                  x2={p2.x}
                  y2={p2.y}
                  stroke={deg === 90 ? '#D95D00' : '#0F172A'}
                  strokeWidth={isMajor ? 1.5 : isMedium ? 1.05 : 0.62}
                />
                {isMajor && (
                  <>
                    <text
                      x={outerLabelPt.x}
                      y={outerLabelPt.y + 3}
                      textAnchor="middle"
                      fontSize="9.2"
                      fontWeight="800"
                      fontFamily="monospace"
                      fill={deg === 90 ? '#D95D00' : '#0F172A'}
                      transform={`rotate(${90 - deg} ${outerLabelPt.x} ${outerLabelPt.y})`}
                    >
                      {deg}
                    </text>
                    {deg > 0 && deg < 180 && (
                      <text
                        x={innerLabelPt.x}
                        y={innerLabelPt.y + 2.5}
                        textAnchor="middle"
                        fontSize="7"
                        fontWeight="700"
                        fontFamily="monospace"
                        fill="#475569"
                        transform={`rotate(${90 - deg} ${innerLabelPt.x} ${innerLabelPt.y})`}
                      >
                        {180 - deg}
                      </text>
                    )}
                  </>
                )}
              </g>
            );
          })}
        </g>

        {/* Draggable Rotating Slotted Stainless Steel Blade */}
        <g
          className="cursor-grab active:cursor-grabbing"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
        >
          <g transform={`rotate(${-trueDeg} ${cx} ${cy})`}>
            {/* Main blade arm */}
            <path
              d={`M ${cx - 54} ${cy - 11} L ${cx + 204} ${cy - 11} L ${cx + 218} ${cy} L ${cx + 204} ${cy + 11} L ${cx - 54} ${cy + 11} Z`}
              fill="url(#prot-blade)"
              stroke="#334155"
              strokeWidth="1.5"
            />
            {/* Longitudinal clamping slot */}
            <rect x={cx + 30} y={cy - 3} width="138" height="6" rx="3" fill="#475569" opacity="0.6" />
            {/* Beveled Reading Window Cutout & Fiducial Pointer */}
            <rect x={cx + outerR - 28} y={cy - 8} width="22" height="16" rx="2" fill="#0F172A" opacity="0.16" />
            <line
              x1={cx + 22}
              y1={cy}
              x2={cx + outerR - 3}
              y2={cy}
              stroke="#D95D00"
              strokeWidth="1.8"
            />
            <polygon
              points={`${cx + outerR - 2},${cy} ${cx + outerR - 14},${cy - 4.5} ${cx + outerR - 14},${cy + 4.5}`}
              fill="#D95D00"
            />
            {/* Drag grip knob on blade tip */}
            <circle cx={cx + 194} cy={cy} r="6.5" fill="#D95D00" stroke="#FFFFFF" strokeWidth="1.4" />
            {/* Wide invisible hit region */}
            <rect x={cx - 40} y={cy - 24} width="268" height="48" fill="transparent" />
          </g>

          {/* Parallax Sight Line Overlay */}
          {Math.abs(state.parallaxAngleDeg) > 1 && (
            <g transform={`rotate(${-apparentDeg} ${cx} ${cy})`} pointerEvents="none">
              <line
                x1={cx + 98}
                y1={cy}
                x2={cx + outerR + 6}
                y2={cy}
                stroke="#B91C1C"
                strokeWidth="1.4"
                strokeDasharray="4 3"
              />
            </g>
          )}

          {/* Central Knurled Brass/Steel Locking Nut */}
          <circle cx={cx} cy={cy} r="21" fill="url(#prot-brass)" stroke="#78350F" strokeWidth="1.8" />
          {Array.from({ length: 24 }).map((_, idx) => {
            const p1 = polarMath(cx, cy, 16.5, idx * 15);
            const p2 = polarMath(cx, cy, 20.5, idx * 15);
            return <line key={idx} x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} stroke="#78350F" strokeWidth="1" opacity="0.65" />;
          })}
          <circle cx={cx} cy={cy} r="13" fill="url(#prot-steel)" stroke="#475569" strokeWidth="1.2" />
          <circle cx={cx} cy={cy} r="5.5" fill="#1E293B" stroke="#CBD5E1" strokeWidth="1" />
          <line x1={cx - 4} y1={cy} x2={cx + 4} y2={cy} stroke="#94A3B8" strokeWidth="1.2" />
        </g>

        {/* RIGHT PANEL: Bulletproof Radial Optical Loupe OR Interaction Guide */}
        {state.magnifierOpen ? (
          <g>
            <line
              x1={readingEdgePt.x}
              y1={readingEdgePt.y}
              x2={loupeX}
              y2={paneY + 56}
              stroke="#D95D00"
              strokeWidth="1.2"
              strokeDasharray="4 3"
            />
            <circle cx={readingEdgePt.x} cy={readingEdgePt.y} r="14" fill="none" stroke="#D95D00" strokeWidth="1.4" strokeDasharray="3 2" />

            <rect x={loupeX} y={loupeY} width={loupeW} height={loupeH} rx="8" fill="#0F172A" stroke="#D95D00" strokeWidth="2" />
            <text x={loupeX + 12} y={loupeY + 21} fontSize="9.2" fontWeight="800" fontFamily="monospace" fill="#F8FAFC">
              LUPA ÓPTICA 3× — ESCALA DUPLA (1°)
            </text>

            <rect x={paneX} y={paneY} width={paneW} height={paneH} rx="5" fill="#F8FAFC" stroke="#64748B" strokeWidth="1.3" />
            <g clipPath="url(#prot-loupe-rect-clip)">
              {/* Magnified Satin-Steel Semicircular Band */}
              <circle cx={arcPivotX} cy={arcPivotY} r={arcZoomR + 8} fill="#94A3B8" />
              <circle cx={arcPivotX} cy={arcPivotY} r={arcZoomR} fill="url(#prot-steel)" stroke="#475569" strokeWidth="1.4" />
              <circle cx={arcPivotX} cy={arcPivotY} r={arcZoomR - 86} fill="#F1F5F9" stroke="#94A3B8" strokeWidth="1" />

              {/* Crisp 1° / 5° / 10° Graduations inside [0°..180°] */}
              {Array.from({ length: maxTickDeg - minTickDeg + 1 }).map((_, idx) => {
                const deg = minTickDeg + idx;
                // Preserve real CCW protractor direction: higher degrees to left, lower degrees to right
                const screenAngle = -(deg - radialLoupe.centerAngleDeg);
                const isMajor = deg % 10 === 0;
                const isMedium = deg % 5 === 0 && !isMajor;
                const p1 = polarFromTopCW(arcPivotX, arcPivotY, arcZoomR - 2, screenAngle);
                const p2 = polarFromTopCW(
                  arcPivotX,
                  arcPivotY,
                  isMajor ? arcZoomR - 36 : isMedium ? arcZoomR - 25 : arcZoomR - 17,
                  screenAngle
                );
                const outerLp = polarFromTopCW(arcPivotX, arcPivotY, arcZoomR - 50, screenAngle);
                const innerLp = polarFromTopCW(arcPivotX, arcPivotY, arcZoomR - 68, screenAngle);
                const isMatched = !hideAnswerHints && deg === apparentDegRounded;
                return (
                  <g key={deg}>
                    <line
                      x1={p1.x}
                      y1={p1.y}
                      x2={p2.x}
                      y2={p2.y}
                      stroke={isMatched ? '#059669' : deg === 90 ? '#D95D00' : '#0F172A'}
                      strokeWidth={isMatched ? 2.6 : isMajor ? 2.1 : isMedium ? 1.4 : 0.95}
                    />
                    {isMajor && (
                      <>
                        <text
                          x={outerLp.x}
                          y={outerLp.y + 4}
                          textAnchor="middle"
                          fontSize="12.5"
                          fontWeight="800"
                          fontFamily="monospace"
                          fill={deg === 90 ? '#D95D00' : '#0F172A'}
                        >
                          {deg}°
                        </text>
                        <text
                          x={innerLp.x}
                          y={innerLp.y + 3}
                          textAnchor="middle"
                          fontSize="8.8"
                          fontWeight="700"
                          fontFamily="monospace"
                          fill="#475569"
                        >
                          {180 - deg}°
                        </text>
                      </>
                    )}
                  </g>
                );
              })}

              {/* Emerald Alignment Reticle when !hideAnswerHints */}
              {!hideAnswerHints && (
                <g transform={`rotate(${-radialLoupe.pointerOffsetDeg} ${arcPivotX} ${arcPivotY})`}>
                  <line
                    x1={arcPivotX}
                    y1={arcPivotY - arcZoomR - 4}
                    x2={arcPivotX}
                    y2={arcPivotY - arcZoomR + 76}
                    stroke="#10B981"
                    strokeWidth="2.4"
                    strokeDasharray="4 2"
                  />
                  <circle cx={arcPivotX} cy={arcPivotY - arcZoomR + 12} r="8" fill="none" stroke="#10B981" strokeWidth="2" />
                </g>
              )}

              {/* True Reading Index Pointer */}
              <g transform={`rotate(${-(trueDeg - radialLoupe.centerAngleDeg)} ${arcPivotX} ${arcPivotY})`}>
                <polygon
                  points={`${arcPivotX},${arcPivotY - arcZoomR + 6} ${arcPivotX - 6},${arcPivotY - arcZoomR + 24} ${arcPivotX + 6},${arcPivotY - arcZoomR + 24}`}
                  fill="#D95D00"
                  stroke="#7C2D12"
                  strokeWidth="0.8"
                />
                <line
                  x1={arcPivotX}
                  y1={arcPivotY - arcZoomR + 22}
                  x2={arcPivotX}
                  y2={arcPivotY - arcZoomR + 140}
                  stroke="#D95D00"
                  strokeWidth="2.4"
                />
              </g>

              {/* Parallax Sight Line inside Loupe */}
              {Math.abs(parallaxDeltaDeg) > 0.15 && (
                <g transform={`rotate(${-radialLoupe.pointerOffsetDeg} ${arcPivotX} ${arcPivotY})`}>
                  <line
                    x1={arcPivotX}
                    y1={arcPivotY - arcZoomR + 4}
                    x2={arcPivotX}
                    y2={arcPivotY - arcZoomR + 128}
                    stroke="#B91C1C"
                    strokeWidth="1.6"
                    strokeDasharray="4 3"
                  />
                </g>
              )}

              {/* Direction hint inside loupe */}
              <rect x={paneX + 8} y={paneY + 7} width="78" height="16" rx="3" fill="#0F172A" opacity="0.82" />
              <text x={paneX + 47} y={paneY + 18} textAnchor="middle" fontSize="7.6" fontWeight="700" fontFamily="monospace" fill="#F8FAFC">
                ← 180° (ESQ)
              </text>
              <rect x={paneX + paneW - 76} y={paneY + 7} width="68" height="16" rx="3" fill="#0F172A" opacity="0.82" />
              <text x={paneX + paneW - 42} y={paneY + 18} textAnchor="middle" fontSize="7.6" fontWeight="700" fontFamily="monospace" fill="#F8FAFC">
                0° (DIR) →
              </text>
            </g>

            {/* Footer Callout */}
            {!hideAnswerHints ? (
              <g transform={`translate(${loupeX + 10}, ${loupeY + loupeH - 44})`}>
                <rect x="0" y="0" width={loupeW - 20} height="34" rx="4" fill="#052E16" stroke="#10B981" strokeWidth="1.2" />
                <text
                  x={(loupeW - 20) / 2}
                  y="21"
                  textAnchor="middle"
                  fontSize="10.5"
                  fontWeight="800"
                  fontFamily="monospace"
                  fill="#A7F3D0"
                >
                  Leitura: {apparentDegRounded}° (supl. {180 - apparentDegRounded}°)
                </text>
              </g>
            ) : (
              <text x={loupeX + loupeW / 2} y={loupeY + loupeH - 22} textAnchor="middle" fontSize="8.8" fontFamily="sans-serif" fill="#CBD5E1">
                Leia o traço alinhado à seta laranja (externa: 0°→180°).
              </text>
            )}
          </g>
        ) : (
          <g transform="translate(504, 62)">
            <rect
              x="0"
              y="0"
              width="230"
              height="184"
              rx="6"
              fill="#F8FAFC"
              stroke="#CBD5E1"
              strokeWidth="1.2"
              className="dark:fill-[#1E293B] dark:stroke-[#334155]"
            />
            <text x="14" y="24" fontSize="10.5" fontWeight="700" fontFamily="sans-serif" fill="#0F172A" className="dark:fill-slate-100">
              TRANSFERIDOR DE GRAUS
            </text>
            <line x1="14" y1="32" x2="216" y2="32" stroke="#CBD5E1" strokeWidth="1" className="dark:stroke-slate-700" />
            <text x="14" y="52" fontSize="9.5" fontFamily="sans-serif" fill="#334155" className="dark:fill-slate-300">
              • Arraste a lâmina móvel (↻)
            </text>
            <text x="14" y="70" fontSize="9.5" fontFamily="sans-serif" fill="#334155" className="dark:fill-slate-300">
              • Escala dupla: 0°→180° e 180°→0°
            </text>
            <text x="14" y="88" fontSize="9.5" fontFamily="sans-serif" fill="#334155" className="dark:fill-slate-300">
              • Ative a Lupa para ver divisões de 1°
            </text>

            <rect x="14" y="106" width="202" height="62" rx="4" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="1" className="dark:fill-[#0F172A] dark:stroke-slate-700" />
            <text x="24" y="124" fontSize="8.5" fontWeight="700" fontFamily="monospace" fill="#64748B">
              ÂNGULO / SUPLEMENTAR
            </text>
            {!hideAnswerHints ? (
              <text x="24" y="150" fontSize="13.5" fontWeight="700" fontFamily="monospace" fill="#0F172A" className="dark:fill-slate-100">
                {Math.round(trueDeg)}° / {Math.round(180 - trueDeg)}°
              </text>
            ) : (
              <text x="24" y="148" fontSize="9" fontFamily="monospace" fill="#64748B">
                Leia diretamente no semicírculo
              </text>
            )}
          </g>
        )}

        {/* Parallax Alert */}
        {Math.abs(state.parallaxAngleDeg) > 1 && (
          <g transform={`translate(${state.magnifierOpen ? 456 : 504}, ${state.magnifierOpen ? 302 : 262})`}>
            <rect x="0" y="0" width={state.magnifierOpen ? 292 : 230} height="40" rx="4" fill="#FFF7ED" stroke="#D95D00" strokeWidth="1.2" />
            <text x="12" y="16" fontSize="9" fontWeight="700" fontFamily="monospace" fill="#D95D00">
              LINHA DE VISADA: {state.parallaxAngleDeg > 0 ? '+' : ''}
              {Math.round(state.parallaxAngleDeg)}°
            </text>
            <text x="12" y="31" fontSize="8.5" fontFamily="sans-serif" fill="#7C2D12">
              Tracejado vermelho indica erro de paralaxe.
            </text>
          </g>
        )}
      </svg>
    </div>
  );
}

export function BevelProtractorInstrument({
  variant,
  state,
  reading,
  hideAnswerHints,
  onStateChange,
}: InstrumentRenderProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [dragging, setDragging] = useState(false);

  const isDigital = variant.technology === 'digital';
  const cx = 212;
  const cy = 222;
  const dialR = 94;

  const trueDeg = clamp(reading.canonicalTrueValue, variant.min, variant.max);
  const apparentDeg = clamp(reading.canonicalApparentValue, variant.min, variant.max);

  // Exact 5-minute vernier decomposition for analog bevel protractor (12 divisions = 23° -> 5' resolution)
  const apparentDms = decimalDegreesToDms(apparentDeg, 5);
  const wholeDegrees = apparentDms.degrees;
  const vernierMinutes = apparentDms.minutes;
  const alignedVernierIndex = Math.round(vernierMinutes / 5) % 12;

  function updateFromPointer(clientX: number, clientY: number) {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * 760;
    const y = ((clientY - rect.top) / rect.height) * 430;
    let deg = (Math.atan2(cy - y, x - cx) * 180) / Math.PI;
    if (isDigital) {
      if (deg < 0) deg += 360;
      const quantized = quantizeToResolution(clamp(deg, variant.min, variant.max), variant.canonicalStep);
      onStateChange({ rawValue: quantized, coupledToWorkpiece: false });
    } else {
      const clamped = clamp(deg, 0, 90);
      const quantized = quantizeToResolution(clamped, 5 / 60);
      onStateChange({ rawValue: quantized, coupledToWorkpiece: false });
    }
  }

  function handlePointerDown(e: React.PointerEvent<SVGGElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    updateFromPointer(e.clientX, e.clientY);
  }

  function handlePointerMove(e: React.PointerEvent<SVGGElement>) {
    if (!dragging) return;
    updateFromPointer(e.clientX, e.clientY);
  }

  function handlePointerUp(e: React.PointerEvent<SVGGElement>) {
    if (dragging) {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      setDragging(false);
    }
  }

  // Digital LCD value string
  const digitalActiveDeg = reading.apparentValue;
  const digitalDisplayText =
    state.unit === 'dms'
      ? formatDms(digitalActiveDeg)
      : `${formatBrazilianNumber(digitalActiveDeg, 2)}°`;

  // Bulletproof 5' Vernier Optical Loupe computed via computeVernierLoupeViewport
  const loupeX = state.magnifierOpen ? 386 : 408;
  const loupeY = state.magnifierOpen ? 18 : 48;
  const loupeW = state.magnifierOpen ? 362 : 338;
  const loupeH = state.magnifierOpen ? 386 : 306;
  const innerX = loupeX + 10;
  const innerY = loupeY + 42;
  const innerW = loupeW - 20;
  const innerH = loupeH - 122;
  const dividerY = innerY + Math.round(innerH * 0.5);

  const vernierViewport = computeVernierLoupeViewport({
    zeroPos: apparentDeg,
    vernierSpan: 23,
    vernierDivisions: 12,
    alignedIndex: alignedVernierIndex,
    viewportPx: innerW,
    minPxPerVernierTick: 8,
    marginUnits: 3.8,
    edgePaddingPx: 14,
  });

  // Always guaranteed single panoramic window for 12-div bevel protractor vernier
  const activeWin = vernierViewport.single ?? vernierViewport.dual?.zeroPane;
  const minMainDeg = activeWin ? Math.floor(activeWin.minUnit) - 1 : 0;
  const maxMainDeg = activeWin ? Math.ceil(activeWin.maxUnit) + 1 : 30;
  const zeroPx = activeWin ? innerX + activeWin.unitToPx(apparentDeg) : innerX + 60;
  const wholeDegPx = activeWin ? innerX + activeWin.unitToPx(wholeDegrees) : innerX + 52;
  const coincidentPx = activeWin
    ? innerX + activeWin.unitToPx(vernierViewport.coincidentUnit)
    : innerX + 140;

  return (
    <div className="w-full select-none">
      <svg
        ref={svgRef}
        viewBox="0 0 760 430"
        className="w-full h-auto max-h-[440px] touch-none"
        role="img"
        aria-label={
          isDigital
            ? 'Goniômetro Digital com leitura em graus decimais e GMS'
            : 'Goniômetro Universal Analógico DIN 875 com nônio circular de 5 minutos'
        }
      >
        <defs>
          <linearGradient id="bv-steel" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#F8FAFC" />
            <stop offset="36%" stopColor="#E2E8F0" />
            <stop offset="76%" stopColor="#CBD5E1" />
            <stop offset="100%" stopColor="#64748B" />
          </linearGradient>
          <linearGradient id="bv-blade" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#CBD5E1" />
            <stop offset="48%" stopColor="#F8FAFC" />
            <stop offset="100%" stopColor="#94A3B8" />
          </linearGradient>
          <linearGradient id="bv-body" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#334155" />
            <stop offset="50%" stopColor="#1E293B" />
            <stop offset="100%" stopColor="#0F172A" />
          </linearGradient>
          <linearGradient id="bv-brass" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#78350F" />
            <stop offset="38%" stopColor="#F59E0B" />
            <stop offset="72%" stopColor="#FDE68A" />
            <stop offset="100%" stopColor="#78350F" />
          </linearGradient>
          <linearGradient id="bv-lcd" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#D3E2BE" />
            <stop offset="100%" stopColor="#B8CA9F" />
          </linearGradient>
          <clipPath id="bv-vernier-clip">
            <rect x={innerX} y={innerY} width={innerW} height={innerH} rx="4" />
          </clipPath>
          <filter id="bv-shadow" x="-15%" y="-15%" width="130%" height="130%">
            <feDropShadow dx="0" dy="3" stdDeviation="3.5" floodColor="#0F172A" floodOpacity="0.22" />
          </filter>
        </defs>

        {/* Reference Surface Plate */}
        <rect x="18" y="370" width="356" height="24" rx="2" fill="#334155" stroke="#0F172A" strokeWidth="1.4" />
        <line x1="18" y1="373" x2="374" y2="373" stroke="#94A3B8" strokeWidth="0.9" opacity="0.45" />
        <text x="30" y="386" fontSize="8.8" fontFamily="monospace" fill="#CBD5E1">
          BASE DE REFERÊNCIA (ESQUADRO)
        </text>

        {/* Heavy Stainless Reference Stock of Universal Bevel Protractor */}
        <g filter="url(#bv-shadow)">
          <path
            d="M 32 316 L 318 316 L 326 324 L 326 370 L 32 370 Z"
            fill="url(#bv-steel)"
            stroke="#475569"
            strokeWidth="1.8"
          />
          {/* Precision ground sole rail */}
          <rect x="32" y="354" width="294" height="16" fill="#94A3B8" opacity="0.42" />
          <line x1="36" y1="354" x2="322" y2="354" stroke="#475569" strokeWidth="1" />
          <text x="46" y="343" fontSize="8.8" fontWeight="800" fontFamily="monospace" fill="#1E293B">
            BASE FIXA (STOCK) — REFERÊNCIA 0°
          </text>
          {/* Vertical support column up to turret */}
          <rect x={cx - 26} y={cy} width="52" height="116" fill="url(#bv-steel)" stroke="#475569" strokeWidth="1.5" />
          {/* Micro fine-adjustment knurled wheel on turret side */}
          <g transform={`translate(${cx + 32}, ${cy + 94})`}>
            <rect x="0" y="-12" width="16" height="24" rx="2" fill="url(#bv-brass)" stroke="#78350F" strokeWidth="1.1" />
            {[-7, -2, 3, 8].map((dy) => (
              <line key={dy} x1="2" y1={dy} x2="14" y2={dy} stroke="#78350F" strokeWidth="0.9" />
            ))}
          </g>
        </g>

        {/* Draggable Rotating Steel Blade with 45° (right) and 60° (left) Mitered Ends */}
        <g
          className="cursor-grab active:cursor-grabbing"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
        >
          <g transform={`rotate(${-trueDeg} ${cx} ${cy})`}>
            {/* 60° beveled left tip & 45° beveled right tip */}
            <path
              d={`M ${cx - 142} ${cy - 13} L ${cx + 146} ${cy - 13} L ${cx + 172} ${cy + 13} L ${cx - 157} ${cy + 13} Z`}
              fill="url(#bv-blade)"
              stroke="#334155"
              strokeWidth="1.6"
            />
            {/* Chamfer labels on blade ends */}
            <text x={cx - 134} y={cy + 3} fontSize="7" fontWeight="700" fontFamily="monospace" fill="#475569">
              60°
            </text>
            <text x={cx + 124} y={cy + 3} fontSize="7" fontWeight="700" fontFamily="monospace" fill="#475569">
              45°
            </text>
            {/* Sliding clamp slot */}
            <rect x={cx - 108} y={cy - 3} width="224" height="6" rx="3" fill="#475569" opacity="0.65" />
            {/* Drag handle grip */}
            <circle cx={cx + 148} cy={cy} r="6.8" fill="#D95D00" stroke="#FFFFFF" strokeWidth="1.4" />
            {/* Wide hit target */}
            <rect x={cx - 160} y={cy - 26} width="336" height="52" fill="transparent" />
          </g>
        </g>

        {/* CENTRAL TURRET: ANALOG 5' DIAL OR DIGITAL LCD MODULE */}
        {!isDigital ? (
          <g filter="url(#bv-shadow)">
            {/* Outer Main Degree Ring (0-90-0-90) */}
            <circle cx={cx} cy={cy} r={dialR + 10} fill="url(#bv-steel)" stroke="#334155" strokeWidth="2" />
            <circle cx={cx} cy={cy} r={dialR} fill="#FCFBF5" stroke="#475569" strokeWidth="1.2" />

            {/* Circular Main Scale Ticks (0-90-0-90) */}
            {Array.from({ length: 180 }).map((_, idx) => {
              const deg = idx * 2;
              const quadDeg =
                deg % 90 === 0
                  ? deg % 180 === 0
                    ? 0
                    : 90
                  : deg % 180 > 90
                    ? 180 - (deg % 180)
                    : deg % 180;
              const isMajor = deg % 10 === 0;
              const p1 = polarMath(cx, cy, dialR - 2, deg);
              const p2 = polarMath(cx, cy, isMajor ? dialR - 14 : dialR - 8, deg);
              const lp = polarMath(cx, cy, dialR - 23, deg);
              return (
                <g key={idx}>
                  <line
                    x1={p1.x}
                    y1={p1.y}
                    x2={p2.x}
                    y2={p2.y}
                    stroke={quadDeg === 0 || quadDeg === 90 ? '#D95D00' : '#0F172A'}
                    strokeWidth={isMajor ? 1.3 : 0.6}
                  />
                  {isMajor && deg % 30 === 0 && (
                    <text
                      x={lp.x}
                      y={lp.y + 3}
                      textAnchor="middle"
                      fontSize="8.5"
                      fontWeight="700"
                      fontFamily="monospace"
                      fill={quadDeg === 0 || quadDeg === 90 ? '#D95D00' : '#1E293B'}
                    >
                      {quadDeg}
                    </text>
                  )}
                </g>
              );
            })}

            {/* Inner Rotating Vernier Disc */}
            <g transform={`rotate(${-apparentDeg} ${cx} ${cy})`}>
              <circle cx={cx} cy={cy} r={dialR - 32} fill="url(#bv-steel)" stroke="#334155" strokeWidth="1.4" />
              <polygon
                points={`${cx + dialR - 32},${cy} ${cx + dialR - 42},${cy - 4.5} ${cx + dialR - 42},${cy + 4.5}`}
                fill="#D95D00"
              />
              {Array.from({ length: 13 }).map((_, idx) => {
                const k = idx - 6;
                const vDeg = k * (23 / 6);
                const p1 = polarMath(cx, cy, dialR - 32, vDeg);
                const p2 = polarMath(cx, cy, dialR - 40, vDeg);
                return (
                  <line
                    key={idx}
                    x1={p1.x}
                    y1={p1.y}
                    x2={p2.x}
                    y2={p2.y}
                    stroke={k === 0 ? '#D95D00' : '#0F172A'}
                    strokeWidth={k === 0 ? 1.6 : 0.9}
                  />
                );
              })}
            </g>

            {/* Central Knurled Brass Lock Knob */}
            <circle cx={cx} cy={cy} r="22" fill="url(#bv-brass)" stroke="#78350F" strokeWidth="1.8" />
            {Array.from({ length: 24 }).map((_, idx) => {
              const p1 = polarMath(cx, cy, 17, idx * 15);
              const p2 = polarMath(cx, cy, 21.5, idx * 15);
              return <line key={idx} x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} stroke="#78350F" strokeWidth="0.9" opacity="0.65" />;
            })}
            <circle cx={cx} cy={cy} r="12" fill="url(#bv-steel)" stroke="#475569" strokeWidth="1.1" />
            <circle cx={cx} cy={cy} r="4.5" fill="#1E293B" />

            {/* Sight Indicator Circle + Leader to Optical Vernier Loupe */}
            <circle
              cx={polarMath(cx, cy, dialR - 18, apparentDeg).x}
              cy={polarMath(cx, cy, dialR - 18, apparentDeg).y}
              r="14"
              fill="none"
              stroke="#D95D00"
              strokeWidth="1.4"
              strokeDasharray="3 2"
            />
            <line
              x1={polarMath(cx, cy, dialR - 4, apparentDeg).x}
              y1={polarMath(cx, cy, dialR - 4, apparentDeg).y}
              x2={loupeX}
              y2={dividerY}
              stroke="#D95D00"
              strokeWidth="1.1"
              strokeDasharray="4 3"
              opacity="0.75"
            />
          </g>
        ) : (
          /* DIGITAL BEVEL PROTRACTOR HEAD */
          <g filter="url(#bv-shadow)">
            <rect x={cx - 102} y={cy - 76} width="204" height="152" rx="12" fill="url(#bv-body)" stroke="#64748B" strokeWidth="2" />
            <text x={cx - 90} y={cy - 58} fontSize="8.5" fontWeight="700" fontFamily="monospace" fill="#CBD5E1">
              GONIÔMETRO DIGITAL • {variant.resolution === 0.01 ? '0,01°' : '0,05°'}
            </text>

            {/* Olive-Green LCD */}
            <rect
              x={cx - 90}
              y={cy - 48}
              width="180"
              height="68"
              rx="4"
              fill={state.isPoweredOn ? 'url(#bv-lcd)' : '#94A18A'}
              stroke="#0F172A"
              strokeWidth="2"
            />
            {state.isPoweredOn && (
              <g>
                <text x={cx - 82} y={cy - 34} fontSize="7.5" fontWeight="700" fontFamily="monospace" fill="#182418" opacity={state.zeroOffset !== 0 ? 1 : 0.2}>
                  ZERO/REL
                </text>
                <text x={cx - 24} y={cy - 34} fontSize="7.5" fontWeight="700" fontFamily="monospace" fill="#182418" opacity={state.isHeld ? 1 : 0.2}>
                  HOLD
                </text>
                <text x={cx + 82} y={cy - 34} textAnchor="end" fontSize="8" fontWeight="700" fontFamily="monospace" fill="#182418">
                  {state.unit === 'dms' ? 'GMS' : 'DEC °'}
                </text>
                <text
                  x={cx + 80}
                  y={cy + 4}
                  textAnchor="end"
                  fontSize={state.unit === 'dms' ? '21' : '28'}
                  fontWeight="700"
                  fontFamily="monospace"
                  fill="#182418"
                >
                  {digitalDisplayText}
                </text>
              </g>
            )}

            {/* Physical Buttons: ON/OFF, ZERO, HOLD, °/GMS */}
            {[
              {
                label: 'ON/OFF',
                x: cx - 90,
                active: state.isPoweredOn,
                accent: '#D95D00',
                onClick: () => onStateChange({ isPoweredOn: !state.isPoweredOn }),
              },
              {
                label: 'ZERO',
                x: cx - 44,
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
                x: cx + 2,
                active: state.isHeld,
                accent: '#B45309',
                onClick: () =>
                  onStateChange({
                    isHeld: !state.isHeld,
                    heldValue: !state.isHeld ? reading.canonicalApparentValue : null,
                  }),
              },
              {
                label: '° / GMS',
                x: cx + 48,
                active: state.unit === 'dms',
                accent: '#D95D00',
                onClick: () => onStateChange({ unit: state.unit === 'deg' ? 'dms' : 'deg' }),
              },
            ].map((btn) => (
              <g key={btn.label} className="cursor-pointer" onClick={btn.onClick}>
                <rect
                  x={btn.x}
                  y={cy + 32}
                  width="42"
                  height="28"
                  rx="4"
                  fill={btn.active ? btn.accent : '#334155'}
                  stroke="#64748B"
                  strokeWidth="1.2"
                />
                <text
                  x={btn.x + 21}
                  y={cy + 49}
                  textAnchor="middle"
                  fontSize="8"
                  fontWeight="700"
                  fontFamily="monospace"
                  fill="#FFFFFF"
                >
                  {btn.label}
                </text>
              </g>
            ))}
          </g>
        )}

        {/* RIGHT SIDE: BULLETPROOF 5' CIRCULAR VERNIER LOUPE (via computeVernierLoupeViewport) OR Digital Guide */}
        {!isDigital && activeWin ? (
          <g>
            <rect
              x={loupeX}
              y={loupeY}
              width={loupeW}
              height={loupeH}
              rx="8"
              fill="#0F172A"
              stroke={state.magnifierOpen ? '#D95D00' : '#475569'}
              strokeWidth={state.magnifierOpen ? 2.4 : 1.6}
            />
            <text x={loupeX + 12} y={loupeY + 21} fontSize="9.5" fontWeight="800" fontFamily="monospace" fill="#F8FAFC">
              LUPA NÔNIO CIRCULAR 5&apos; {state.magnifierOpen ? '• ZOOM AMPLIADO' : ''}
            </text>
            {/* Active Reading Direction Arrow Banner */}
            <rect x={loupeX + loupeW - 122} y={loupeY + 8} width="112" height="17" rx="3" fill="#1E293B" stroke="#D95D00" strokeWidth="1" />
            <text x={loupeX + loupeW - 66} y={loupeY + 19.5} textAnchor="middle" fontSize="8" fontWeight="800" fontFamily="monospace" fill="#FDBA74">
              LEITURA → CRESCENTE
            </text>

            {/* Clipped Magnified Vernier Window */}
            <rect
              x={innerX}
              y={innerY}
              width={innerW}
              height={innerH}
              rx="4"
              fill="#FCFBF5"
              stroke="#64748B"
              strokeWidth="1.3"
            />

            <g clipPath="url(#bv-vernier-clip)">
              {/* Upper Fixed Main Degree Scale Metallic Sheen */}
              <rect x={innerX} y={innerY} width={innerW} height={dividerY - innerY} fill="#F1F5F9" opacity="0.65" />

              {/* Direction Header inside Main Scale */}
              <text x={innerX + 8} y={innerY + 14} fontSize="7.8" fontWeight="800" fontFamily="monospace" fill="#475569">
                DISCO FIXO (GRAUS INTEIROS) →
              </text>

              {/* Main Scale 1° Ticks across guaranteed non-clipping viewport */}
              {Array.from({ length: maxMainDeg - minMainDeg + 1 }).map((_, idx) => {
                const deg = minMainDeg + idx;
                const displayDeg = deg < 0 ? Math.abs(deg) : deg > 90 ? 180 - deg : deg;
                const xPos = innerX + activeWin.unitToPx(deg);
                const isMajor10 = displayDeg % 10 === 0;
                const isMed5 = displayDeg % 5 === 0 && !isMajor10;
                const isPassedWhole = !hideAnswerHints && deg === wholeDegrees;
                const tickH = isMajor10 ? 32 : isMed5 ? 23 : 16;
                return (
                  <g key={deg}>
                    <line
                      x1={xPos}
                      y1={dividerY}
                      x2={xPos}
                      y2={dividerY - tickH}
                      stroke={isPassedWhole ? '#D95D00' : deg === 0 || deg === 90 ? '#B45309' : '#0F172A'}
                      strokeWidth={isPassedWhole ? 2.6 : isMajor10 ? 1.8 : isMed5 ? 1.25 : 0.9}
                    />
                    {isMajor10 && (
                      <text
                        x={xPos}
                        y={dividerY - tickH - 6}
                        textAnchor="middle"
                        fontSize={state.magnifierOpen ? '11.5' : '10'}
                        fontWeight="800"
                        fontFamily="monospace"
                        fill={isPassedWhole ? '#D95D00' : '#0F172A'}
                      >
                        {displayDeg}°
                      </text>
                    )}
                  </g>
                );
              })}

              {/* Horizontal Dividing Seam between Main Scale and Vernier */}
              <line x1={innerX} y1={dividerY} x2={innerX + innerW} y2={dividerY} stroke="#1E293B" strokeWidth="1.8" />

              {/* Bi-Directional 12-Division Vernier (-12..0..+12) */}
              {Array.from({ length: 25 }).map((_, idx) => {
                const k = idx - 12;
                const absK = Math.abs(k);
                const mins = absK * 5;
                const vUnit = apparentDeg + k * (23 / 12);
                const xPos = innerX + activeWin.unitToPx(vUnit);
                if (xPos < innerX - 18 || xPos > innerX + innerW + 18) return null;
                const isZero = k === 0;
                const isActiveSide = k >= 0;
                const isLabeled = absK % 3 === 0; // 0, 15', 30', 45', 60'
                const isCoincident = !hideAnswerHints && k === alignedVernierIndex;
                const tickH = isZero ? 32 : isLabeled ? 24 : 15;
                return (
                  <g key={k}>
                    <line
                      x1={xPos}
                      y1={dividerY}
                      x2={xPos}
                      y2={dividerY + tickH}
                      stroke={
                        isCoincident
                          ? '#059669'
                          : isZero
                            ? '#D95D00'
                            : isActiveSide
                              ? '#0F172A'
                              : '#94A3B8'
                      }
                      strokeWidth={isCoincident || isZero ? 2.5 : isLabeled ? 1.4 : 0.95}
                    />
                    {isLabeled && (
                      <text
                        x={xPos}
                        y={dividerY + tickH + 12}
                        textAnchor="middle"
                        fontSize={state.magnifierOpen ? '10' : '9'}
                        fontWeight={isZero || isCoincident ? '800' : '700'}
                        fontFamily="monospace"
                        fill={
                          isCoincident
                            ? '#059669'
                            : isZero
                              ? '#D95D00'
                              : isActiveSide
                                ? '#0F172A'
                                : '#94A3B8'
                        }
                      >
                        {isZero ? '0' : `${mins}'`}
                      </text>
                    )}
                  </g>
                );
              })}

              {/* Reading Direction Arrow Indicator under Vernier */}
              <g transform={`translate(${Math.max(innerX + 8, zeroPx + 6)}, ${innerY + innerH - 18})`}>
                <line x1="0" y1="6" x2="72" y2="6" stroke="#D95D00" strokeWidth="1.6" />
                <polygon points="78,6 70,2.5 70,9.5" fill="#D95D00" />
                <text x="84" y="9" fontSize="8" fontWeight="800" fontFamily="monospace" fill="#D95D00">
                  SENTIDO LEITURA (0&apos;→60&apos;)
                </text>
              </g>

              {/* Guided Highlights when !hideAnswerHints */}
              {!hideAnswerHints && (
                <g>
                  {/* (a) Amber/Orange Whole Degree Highlight immediately before/at 0 */}
                  <line
                    x1={wholeDegPx}
                    y1={innerY + 20}
                    x2={wholeDegPx}
                    y2={dividerY}
                    stroke="#D95D00"
                    strokeWidth="2.2"
                    strokeDasharray="3 2"
                  />
                  <rect
                    x={clamp(wholeDegPx - 20, innerX + 4, innerX + innerW - 44)}
                    y={innerY + 19}
                    width="40"
                    height="17"
                    rx="3"
                    fill="#FFF7ED"
                    stroke="#D95D00"
                    strokeWidth="1.2"
                  />
                  <text
                    x={clamp(wholeDegPx, innerX + 24, innerX + innerW - 24)}
                    y={innerY + 30.5}
                    textAnchor="middle"
                    fontSize="9.5"
                    fontWeight="800"
                    fontFamily="monospace"
                    fill="#D95D00"
                  >
                    {wholeDegrees}°
                  </text>

                  {/* (b) Emerald Vertical Coincidence Reticle crossing BOTH main & vernier scales */}
                  <line
                    x1={coincidentPx}
                    y1={innerY + 18}
                    x2={coincidentPx}
                    y2={innerY + innerH - 24}
                    stroke="#10B981"
                    strokeWidth="2.2"
                    strokeDasharray="4 2"
                  />
                  <circle cx={coincidentPx} cy={dividerY} r="5.5" fill="none" stroke="#10B981" strokeWidth="2" />
                  <rect
                    x={clamp(coincidentPx - 48, innerX + 4, innerX + innerW - 100)}
                    y={dividerY + 42}
                    width="96"
                    height="18"
                    rx="3"
                    fill="#052E16"
                    stroke="#10B981"
                    strokeWidth="1.2"
                  />
                  <text
                    x={clamp(coincidentPx, innerX + 52, innerX + innerW - 52)}
                    y={dividerY + 54}
                    textAnchor="middle"
                    fontSize="9.2"
                    fontWeight="800"
                    fontFamily="monospace"
                    fill="#A7F3D0"
                  >
                    {String(vernierMinutes).padStart(2, '0')}&apos; → {wholeDegrees}° {String(vernierMinutes).padStart(2, '0')}&apos;
                  </text>
                </g>
              )}
            </g>

            {/* Footer Breakdown / Instructions inside Loupe Card */}
            {!hideAnswerHints ? (
              <g transform={`translate(${loupeX + 10}, ${loupeY + loupeH - 70})`}>
                <rect x="0" y="0" width={loupeW - 20} height="58" rx="4" fill="#1E293B" stroke="#334155" strokeWidth="1" />
                <text x="10" y="17" fontSize="8.5" fontWeight="700" fontFamily="monospace" fill="#FDBA74">
                  1) Inteiro antes do 0: {wholeDegrees}°
                </text>
                <text x="10" y="34" fontSize="8.5" fontWeight="700" fontFamily="monospace" fill="#34D399">
                  2) Coincidência (→): traço {alignedVernierIndex} × 5&apos; = {String(vernierMinutes).padStart(2, '0')}&apos;
                </text>
                <text x="10" y="51" fontSize="9.5" fontWeight="800" fontFamily="monospace" fill="#F8FAFC">
                  Total = {wholeDegrees}° {String(vernierMinutes).padStart(2, '0')}&apos; ({formatBrazilianNumber(apparentDeg, 2)}°)
                </text>
              </g>
            ) : (
              <g transform={`translate(${loupeX + 12}, ${loupeY + loupeH - 64})`}>
                <text x="0" y="14" fontSize="8.8" fontFamily="sans-serif" fill="#CBD5E1">
                  1. Leia os graus inteiros imediatamente antes do 0 do nônio.
                </text>
                <text x="0" y="32" fontSize="8.8" fontFamily="sans-serif" fill="#CBD5E1">
                  2. Siga o sentido crescente (→) e ache o traço coincidente (5&apos;).
                </text>
                <text x="0" y="50" fontSize="8.4" fontFamily="monospace" fill="#94A3B8">
                  Cada divisão do nônio equivale a 5 minutos (12 div = 23°).
                </text>
              </g>
            )}
          </g>
        ) : (
          <g transform="translate(454, 92)">
            <rect
              x="0"
              y="0"
              width="280"
              height="218"
              rx="6"
              fill="#F8FAFC"
              stroke="#CBD5E1"
              strokeWidth="1.2"
              className="dark:fill-[#1E293B] dark:stroke-[#334155]"
            />
            <text x="16" y="26" fontSize="10.5" fontWeight="700" fontFamily="sans-serif" fill="#0F172A" className="dark:fill-slate-100">
              GONIÔMETRO DIGITAL ({variant.shortLabel})
            </text>
            <line x1="16" y1="36" x2="264" y2="36" stroke="#CBD5E1" strokeWidth="1" className="dark:stroke-slate-700" />
            <text x="16" y="58" fontSize="9.5" fontFamily="sans-serif" fill="#334155" className="dark:fill-slate-300">
              • Arraste a lâmina graduada (0°–360°)
            </text>
            <text x="16" y="78" fontSize="9.5" fontFamily="sans-serif" fill="#334155" className="dark:fill-slate-300">
              • Use ZERO para medir ângulos relativos
            </text>
            <text x="16" y="98" fontSize="9.5" fontFamily="sans-serif" fill="#334155" className="dark:fill-slate-300">
              • Alterne Decimal (°) e GMS (00° 00&apos; 00&quot;)
            </text>
            <rect x="16" y="118" width="248" height="80" rx="4" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="1" className="dark:fill-[#0F172A] dark:stroke-slate-700" />
            <text x="26" y="138" fontSize="8.5" fontWeight="700" fontFamily="monospace" fill="#64748B">
              CONVERSÃO INSTANTÂNEA
            </text>
            {state.isPoweredOn && !hideAnswerHints ? (
              <>
                <text x="26" y="160" fontSize="12" fontWeight="700" fontFamily="monospace" fill="#0F172A" className="dark:fill-slate-100">
                  Decimal: {formatBrazilianNumber(digitalActiveDeg, 2)}°
                </text>
                <text x="26" y="182" fontSize="11.5" fontWeight="700" fontFamily="monospace" fill="#D95D00">
                  GMS: {formatDms(digitalActiveDeg)}
                </text>
              </>
            ) : (
              <text x="26" y="164" fontSize="9.5" fontFamily="monospace" fill="#64748B">
                {state.isPoweredOn
                  ? 'Use o botão ° / GMS no visor LCD'
                  : 'Instrumento desligado (clique ON/OFF)'}
              </text>
            )}
          </g>
        )}
      </svg>
    </div>
  );
}
