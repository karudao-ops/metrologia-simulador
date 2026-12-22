'use client';

import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { InstrumentRenderProps } from '@/domain/types';
import { clamp, formatBrazilianNumber, quantizeToResolution } from '@/domain/units';

/**
 * High-precision Mitutoyo-style 0,05 mm Universal Caliper view (1 mm = 8 px, 39 mm long vernier).
 * Integrates pointer drag via SVG CTM, keyboard arrows, didactic Guide Mode (X-Ray highlight),
 * readout hide toggle, parallax simulation, virtual workpiece visualization, and Optical Loupe.
 */

const CONFIG = {
  ORIGIN_X: 100,
  PX_PER_MM: 8,
  MAX_MM: 150,
  BEAM_SCALE_MAX_MM: 190, // Extended ticks so even at 150,00 mm all 39 mm of the vernier align cleanly
  RESOLUTION: 0.05,
  VERNIER_DIVS: 20,
  VERNIER_SPAN_MM: 39, // Standard Mitutoyo long vernier: 39 mm / 20 = 1.95 mm/div
  VIEW_W: 1640,
  VIEW_H: 360,
} as const;

export function Caliper005PrecisionView({
  variant,
  state,
  reading,
  workpiece,
  hideAnswerHints,
  onStateChange,
}: InstrumentRenderProps) {
  const uid = useId().replace(/:/g, '');
  const svgRef = useRef<SVGSVGElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startSvgX: number;
    startValueMm: number;
  } | null>(null);

  const [xrayMode, setXrayMode] = useState(true);
  const [hideReadout, setHideReadout] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const valueMM = Number(
    clamp(
      quantizeToResolution(state.rawValue, CONFIG.RESOLUTION),
      variant.min,
      Math.min(variant.max, CONFIG.MAX_MM)
    ).toFixed(2)
  );

  // Parallax visual displacement (mm) when observer angle != 0°
  const parallaxMm = (() => {
    if (Math.abs(state.parallaxAngleDeg) < 0.05) return 0;
    const engineDiff = reading.canonicalApparentValue - reading.canonicalTrueValue;
    if (Math.abs(engineDiff) > 1e-6) return engineDiff;
    return Math.tan((state.parallaxAngleDeg * Math.PI) / 180) * 0.45;
  })();

  const apparentMM = Number(
    clamp(valueMM + parallaxMm, 0, CONFIG.MAX_MM).toFixed(3)
  );

  // Didactic decomposition (always based on true value, but hidden when hideAnswerHints is active)
  const integerPart = Math.floor(valueMM + 1e-9);
  const fractionalPart = Number((valueMM - integerPart).toFixed(2));
  const vernierIndex = Math.min(
    CONFIG.VERNIER_DIVS - 1,
    Math.max(0, Math.round(fractionalPart / CONFIG.RESOLUTION))
  );
  const coincidentMainMM = integerPart + vernierIndex * 2;

  const showGuideHighlight = !hideAnswerHints && xrayMode;
  const effectiveHideReadout = hideAnswerHints || hideReadout;

  const translateX = valueMM * CONFIG.PX_PER_MM;
  const vernierVisualTranslateX = apparentMM * CONFIG.PX_PER_MM;

  const updateCaliper = (nextMM: number) => {
    const clamped = clamp(nextMM, variant.min, Math.min(variant.max, CONFIG.MAX_MM));
    const snapped = Number((Math.round(clamped / CONFIG.RESOLUTION) * CONFIG.RESOLUTION).toFixed(2));
    if (Math.abs(snapped - state.rawValue) > 1e-7) {
      onStateChange({ rawValue: snapped, coupledToWorkpiece: false });
    }
  };

  // Keyboard arrows ← / → (±0,05 mm; Shift = ±1,00 mm) when not typing inside an input
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        const delta = e.shiftKey ? 1 : CONFIG.RESOLUTION;
        updateCaliper(valueMM + delta);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        const delta = e.shiftKey ? 1 : CONFIG.RESOLUTION;
        updateCaliper(valueMM - delta);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  // Exact SVG CTM coordinate transform for smooth 1:1 mouse/touch dragging
  const getSvgPointX = (clientX: number): number => {
    const svg = svgRef.current;
    if (!svg) return clientX;
    const ctm = svg.getScreenCTM();
    if (!ctm) return clientX;
    const pt = svg.createSVGPoint();
    pt.x = clientX;
    pt.y = 0;
    return pt.matrixTransform(ctm.inverse()).x;
  };

  const handlePointerDown = (e: React.PointerEvent<SVGGElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      pointerId: e.pointerId,
      startSvgX: getSvgPointX(e.clientX),
      startValueMm: valueMM,
    };
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGGElement>) => {
    if (!dragRef.current || dragRef.current.pointerId !== e.pointerId) return;
    const currentSvgX = getSvgPointX(e.clientX);
    const deltaMM = (currentSvgX - dragRef.current.startSvgX) / CONFIG.PX_PER_MM;
    updateCaliper(dragRef.current.startValueMm + deltaMM);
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
    const delta = e.shiftKey ? 1 : CONFIG.RESOLUTION;
    updateCaliper(valueMM + dir * delta);
  };

  const randomMeasure = () => {
    const steps = Math.floor(Math.random() * (120 / CONFIG.RESOLUTION));
    updateCaliper(steps * CONFIG.RESOLUTION);
  };

  // Precomputed main scale ticks (0..190 mm)
  const mainTicks = useMemo(() => {
    const list: Array<{ mm: number; x: number; isMajor: boolean; isMedium: boolean; y1: number }> = [];
    for (let mm = 0; mm <= CONFIG.BEAM_SCALE_MAX_MM; mm += 1) {
      const x = CONFIG.ORIGIN_X + mm * CONFIG.PX_PER_MM;
      const isMajor = mm % 10 === 0;
      const isMedium = mm % 5 === 0 && !isMajor;
      const tickHeight = isMajor ? 18 : isMedium ? 13 : 9;
      list.push({ mm, x, isMajor, isMedium, y1: 148 - tickHeight });
    }
    return list;
  }, []);

  // Precomputed Mitutoyo 39 mm long vernier ticks (20 divisions = 1,95 mm/div)
  const vernierTicks = useMemo(() => {
    const stepMM = CONFIG.VERNIER_SPAN_MM / CONFIG.VERNIER_DIVS; // 1.95 mm
    const list: Array<{ i: number; x: number; isEven: boolean; label: string }> = [];
    for (let i = 0; i <= CONFIG.VERNIER_DIVS; i += 1) {
      const x = CONFIG.ORIGIN_X + i * stepMM * CONFIG.PX_PER_MM;
      const isEven = i % 2 === 0;
      const labelVal = i / 2;
      list.push({
        i,
        x,
        isEven,
        label: isEven ? (labelVal === 10 ? '0' : String(labelVal)) : '',
      });
    }
    return list;
  }, []);

  // Virtual workpiece dimension between external jaws
  const workpieceActualMm = clamp(workpiece.nominal + workpiece.baseDeviation, 4, CONFIG.MAX_MM - 2);
  const workpieceWidthPx = workpieceActualMm * CONFIG.PX_PER_MM;

  // Optical Loupe centered on the active coincidence (or vernier midpoint during blind exercise)
  const loupeCenterMm = hideAnswerHints
    ? apparentMM + CONFIG.VERNIER_SPAN_MM * 0.45
    : apparentMM + vernierIndex * (CONFIG.VERNIER_SPAN_MM / CONFIG.VERNIER_DIVS);
  const loupeWindowHalfMm = 14;
  const loupeStartMm = Math.max(-2, loupeCenterMm - loupeWindowHalfMm);
  const loupeEndMm = loupeStartMm + loupeWindowHalfMm * 2;
  const loupePxPerMm = 680 / (loupeEndMm - loupeStartMm);

  return (
    <div className="w-full space-y-3">
      {/* Precision Readout & Pedagogical Controls Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-slate-700/80 bg-[#181B21] px-4 py-3 text-slate-100">
        <div className="flex flex-wrap items-baseline gap-3 rounded-sm border border-slate-700 bg-[#0B0D10] px-4 py-2">
          <span
            className="font-mono text-2xl font-bold tracking-wide text-[#38BDF8] tabular-nums"
            data-testid="caliper-005-readout"
          >
            {effectiveHideReadout
              ? '??,?? mm'
              : `${formatBrazilianNumber(valueMM, 2)} mm`}
          </span>
          <span className="text-xs text-slate-400">
            {effectiveHideReadout
              ? 'Modo avaliação ativo — faça a leitura na escala'
              : `Escala fixa: ${integerPart} mm + Nônio: ${formatBrazilianNumber(fractionalPart, 2)} mm (traço ${vernierIndex})`}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { label: '-1,00 mm', delta: -1 },
            { label: '-0,05 mm', delta: -0.05 },
            { label: '+0,05 mm', delta: 0.05 },
            { label: '+1,00 mm', delta: 1 },
          ].map((btn) => (
            <button
              key={btn.label}
              type="button"
              onClick={() => updateCaliper(valueMM + btn.delta)}
              className="rounded-sm border border-slate-700 bg-[#232832] px-2.5 py-1.5 font-mono text-xs font-semibold text-slate-100 transition-colors hover:border-[#38BDF8] hover:bg-[#2E3542]"
            >
              {btn.label}
            </button>
          ))}

          {!hideAnswerHints && (
            <>
              <button
                type="button"
                onClick={() => setXrayMode((prev) => !prev)}
                aria-pressed={xrayMode}
                className={`rounded-sm border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                  xrayMode
                    ? 'border-[#10B981] bg-[#10B981] text-[#07130E]'
                    : 'border-slate-700 bg-[#232832] text-slate-200 hover:border-[#10B981]'
                }`}
              >
                Modo Guia (Destaque)
              </button>

              <button
                type="button"
                onClick={() => setHideReadout((prev) => !prev)}
                aria-pressed={hideReadout}
                className={`rounded-sm border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                  hideReadout
                    ? 'border-[#F59E0B] bg-[#F59E0B] text-[#111827]'
                    : 'border-slate-700 bg-[#232832] text-slate-200 hover:border-[#F59E0B]'
                }`}
              >
                Ocultar Visor (Teste)
              </button>

              <button
                type="button"
                onClick={randomMeasure}
                className="rounded-sm border border-slate-700 bg-[#232832] px-2.5 py-1.5 text-xs font-semibold text-slate-200 transition-colors hover:border-[#38BDF8] hover:bg-[#2E3542]"
              >
                Sortear Medida
              </button>
            </>
          )}
        </div>
      </div>

      {/* Caliper Viewport (1 mm = 8 px real steel proportions) */}
      <div
        ref={viewportRef}
        className="w-full overflow-x-auto rounded-sm border border-slate-700/80 bg-[#13161C] py-4 select-none"
      >
        <svg
          ref={svgRef}
          viewBox={`0 0 ${CONFIG.VIEW_W} ${CONFIG.VIEW_H}`}
          onWheel={handleWheel}
          className="mx-auto block h-auto min-w-[960px] w-full max-w-[1440px]"
          role="img"
          aria-label="Simulador de Paquímetro Universal analógico resolução 0,05 mm"
        >
          <defs>
            <linearGradient id={`steel-main-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#cbd5e1" />
              <stop offset="25%" stopColor="#f1f5f9" />
              <stop offset="50%" stopColor="#cbd5e1" />
              <stop offset="85%" stopColor="#94a3b8" />
              <stop offset="100%" stopColor="#64748b" />
            </linearGradient>

            <linearGradient id={`steel-cursor-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#e2e8f0" />
              <stop offset="40%" stopColor="#f8fafc" />
              <stop offset="80%" stopColor="#cbd5e1" />
              <stop offset="100%" stopColor="#94a3b8" />
            </linearGradient>

            <linearGradient id={`workpiece-grad-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#d97706" />
              <stop offset="50%" stopColor="#f59e0b" />
              <stop offset="100%" stopColor="#b45309" />
            </linearGradient>

            <filter id={`cursor-shadow-${uid}`} x="-10%" y="-10%" width="130%" height="130%">
              <feDropShadow dx="2" dy="3" stdDeviation="3" floodColor="#000000" floodOpacity="0.45" />
            </filter>
          </defs>

          {/* Optional Virtual Workpiece clamped between external jaws */}
          {state.coupledToWorkpiece && (
            <g aria-label="Peça virtual acoplada entre os bicos externos">
              <rect
                x={CONFIG.ORIGIN_X}
                y={202}
                width={Math.max(12, workpieceWidthPx)}
                height={72}
                rx={3}
                fill={`url(#workpiece-grad-${uid})`}
                stroke="#78350F"
                strokeWidth={1.4}
              />
              <text
                x={CONFIG.ORIGIN_X + Math.max(12, workpieceWidthPx) / 2}
                y={242}
                textAnchor="middle"
                fontSize="11"
                fontFamily="monospace"
                fontWeight="700"
                fill="#1E1B18"
              >
                {workpiece.name}
              </text>
            </g>
          )}

          {/* ================= PART 1: FIXED BEAM & JAWS ================= */}
          <g id="fixed-beam">
            {/* Depth rod extending to the right proportional to opening */}
            <rect
              x={1520}
              y={136}
              width={Math.min(115, 24 + translateX * 0.075)}
              height={8}
              fill="#64748b"
            />

            {/* Main graduated beam (0 to 150 mm + 40 mm vernier support margin) */}
            <rect
              x={CONFIG.ORIGIN_X}
              y={110}
              width={1450}
              height={60}
              rx={2}
              fill={`url(#steel-main-${uid})`}
              stroke="#475569"
              strokeWidth={1}
            />

            {/* Upper fixed internal ear */}
            <polygon
              points="100,110 100,45 104,45 122,85 122,110"
              fill={`url(#steel-main-${uid})`}
              stroke="#475569"
              strokeWidth={1}
            />

            {/* Lower fixed external jaw */}
            <polygon
              points="100,170 100,320 105,320 132,250 132,170"
              fill={`url(#steel-main-${uid})`}
              stroke="#475569"
              strokeWidth={1}
            />

            {/* Unit engraving on right end of beam */}
            <text
              x={1526}
              y={128}
              textAnchor="end"
              fontSize="11"
              fontFamily="Consolas, monospace"
              fontWeight="700"
              fill="#334155"
            >
              mm • DIN 862
            </text>

            {/* Procedural Main Scale Ticks */}
            <g id="main-scale-ticks">
              {mainTicks.map((t) => {
                const isIntHighlight = showGuideHighlight && t.mm === integerPart;
                const isMatchHighlight = showGuideHighlight && t.mm === coincidentMainMM;
                const stroke = isMatchHighlight
                  ? '#059669'
                  : isIntHighlight
                    ? '#ea580c'
                    : '#0f172a';
                const strokeWidth =
                  isMatchHighlight || isIntHighlight ? 2.6 : t.isMajor ? 1.4 : 0.9;

                return (
                  <g key={t.mm}>
                    <line
                      x1={t.x}
                      y1={t.y1}
                      x2={t.x}
                      y2={148}
                      stroke={stroke}
                      strokeWidth={strokeWidth}
                    />
                    {t.isMajor && t.mm <= CONFIG.MAX_MM && (
                      <text
                        x={t.x}
                        y={126}
                        textAnchor="middle"
                        fontSize="11"
                        fontFamily="Consolas, monospace"
                        fontWeight="700"
                        fill={isIntHighlight ? '#ea580c' : '#1e293b'}
                      >
                        {t.mm}
                      </text>
                    )}
                  </g>
                );
              })}
            </g>
          </g>

          {/* ================= PART 2: MOVABLE SLIDER & 39 MM LONG VERNIER ================= */}
          <g
            id="vernier-group"
            transform={`translate(${translateX}, 0)`}
            filter={`url(#cursor-shadow-${uid})`}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            style={{ cursor: isDragging ? 'grabbing' : 'ew-resize' }}
          >
            {/* Upper movable internal ear */}
            <polygon
              points="100,104 100,45 96,45 78,85 78,104"
              fill={`url(#steel-cursor-${uid})`}
              stroke="#475569"
              strokeWidth={1}
            />

            {/* Slider main body */}
            <rect
              x={78}
              y={104}
              width={355}
              height={72}
              rx={3}
              fill={`url(#steel-cursor-${uid})`}
              stroke="#334155"
              strokeWidth={1.2}
            />

            {/* Resolution engraving */}
            <text
              x={418}
              y={121}
              textAnchor="end"
              fontSize="10"
              fontFamily="Consolas, monospace"
              fontWeight="700"
              fill="#334155"
            >
              0,05 mm (1/20)
            </text>

            {/* Top locking thumbscrew */}
            <rect x={235} y={92} width={16} height={12} rx={2} fill="#94a3b8" stroke="#334155" />
            <rect x={231} y={86} width={24} height={6} rx={1} fill="#cbd5e1" stroke="#334155" />

            {/* Lower movable external jaw */}
            <polygon
              points="100,176 100,320 95,320 68,250 68,176"
              fill={`url(#steel-cursor-${uid})`}
              stroke="#475569"
              strokeWidth={1}
            />

            {/* Recessed Vernier bevel window */}
            <polygon
              points="92,148 424,148 424,175 92,175"
              fill="#e2e8f0"
              stroke="#64748b"
              strokeWidth={0.8}
            />

            {/* Lower thumb roller */}
            <rect x={195} y={176} width={36} height={14} rx={2} fill="#94a3b8" stroke="#334155" />

            {/* Vernier ticks (shifted slightly if parallax angle != 0°) */}
            <g
              id="vernier-scale-ticks"
              transform={`translate(${(vernierVisualTranslateX - translateX).toFixed(2)}, 0)`}
            >
              {vernierTicks.map((vt) => {
                const isMatch = showGuideHighlight && vt.i === vernierIndex;
                const isZero = showGuideHighlight && vt.i === 0;
                const stroke = isMatch ? '#059669' : isZero ? '#ea580c' : '#0f172a';
                const strokeWidth = isMatch || isZero ? 2.5 : vt.isEven ? 1.4 : 0.9;
                return (
                  <g key={vt.i}>
                    <line
                      x1={vt.x}
                      y1={148}
                      x2={vt.x}
                      y2={vt.isEven ? 162 : 157}
                      stroke={stroke}
                      strokeWidth={strokeWidth}
                    />
                    {vt.isEven && (
                      <text
                        x={vt.x}
                        y={172}
                        textAnchor="middle"
                        fontSize="9.5"
                        fontFamily="Consolas, monospace"
                        fontWeight="700"
                        fill={isMatch ? '#059669' : isZero ? '#ea580c' : '#0f172a'}
                      >
                        {vt.label}
                      </text>
                    )}
                  </g>
                );
              })}
            </g>
          </g>
        </svg>

        {/* Optical Loupe Panel (3× magnified seam view, aligned to active coincidence) */}
        {state.magnifierOpen && (
          <div className="mx-auto mt-3 max-w-[760px] px-3">
            <div className="overflow-hidden rounded-sm border-2 border-[#D95D00] bg-[#0B0F14] shadow-xl">
              <div className="flex items-center justify-between border-b border-slate-800 px-3 py-1.5 font-mono text-[11px] font-bold uppercase tracking-wider">
                <span className="text-slate-200">
                  Lupa Óptica • Ampliação 3,5× (Nônio Longo 39 mm / 0,05 mm)
                </span>
                <span className="text-[#10B981]">
                  {hideAnswerHints
                    ? Math.abs(state.parallaxAngleDeg) > 0
                      ? `Paralaxe: ${state.parallaxAngleDeg > 0 ? '+' : ''}${state.parallaxAngleDeg}°`
                      : 'Inspeção de Coincidência'
                    : `Coincidência: traço ${vernierIndex} (+${formatBrazilianNumber(fractionalPart, 2)} mm)`}
                </span>
              </div>

              <svg
                viewBox="0 0 700 116"
                className="block h-auto w-full bg-[#F8FAFC]"
                role="img"
                aria-label="Lupa óptica ampliada do nônio 0,05 mm"
              >
                {/* Upper beam background */}
                <rect x={0} y={0} width={700} height={58} fill="#E2E8F0" />
                {/* Lower vernier background */}
                <rect x={0} y={58} width={700} height={58} fill="#F8FAFC" />
                <line x1={0} y1={58} x2={700} y2={58} stroke="#475569" strokeWidth={1.2} />

                {/* Main scale ticks inside loupe */}
                {mainTicks
                  .filter((t) => t.mm >= Math.floor(loupeStartMm) && t.mm <= Math.ceil(loupeEndMm))
                  .map((t) => {
                    const lx = 10 + (t.mm - loupeStartMm) * loupePxPerMm;
                    const isIntH = showGuideHighlight && t.mm === integerPart;
                    const isMatchH = showGuideHighlight && t.mm === coincidentMainMM;
                    return (
                      <g key={`l-m-${t.mm}`}>
                        <line
                          x1={lx}
                          y1={t.isMajor ? 22 : t.isMedium ? 32 : 40}
                          x2={lx}
                          y2={58}
                          stroke={isMatchH ? '#059669' : isIntH ? '#ea580c' : '#0f172a'}
                          strokeWidth={isMatchH || isIntH ? 3 : t.isMajor ? 1.8 : 1.1}
                        />
                        {t.isMajor && (
                          <text
                            x={lx}
                            y={16}
                            textAnchor="middle"
                            fontSize="12"
                            fontFamily="Consolas, monospace"
                            fontWeight="700"
                            fill={isIntH ? '#ea580c' : '#0f172a'}
                          >
                            {t.mm}
                          </text>
                        )}
                      </g>
                    );
                  })}

                {/* Vernier ticks inside loupe */}
                {vernierTicks.map((vt) => {
                  const posMm = apparentMM + vt.i * (CONFIG.VERNIER_SPAN_MM / CONFIG.VERNIER_DIVS);
                  if (posMm < loupeStartMm - 1 || posMm > loupeEndMm + 1) return null;
                  const lx = 10 + (posMm - loupeStartMm) * loupePxPerMm;
                  const isMatchH = showGuideHighlight && vt.i === vernierIndex;
                  const isZeroH = showGuideHighlight && vt.i === 0;
                  return (
                    <g key={`l-v-${vt.i}`}>
                      <line
                        x1={lx}
                        y1={58}
                        x2={lx}
                        y2={vt.isEven ? 90 : 80}
                        stroke={isMatchH ? '#059669' : isZeroH ? '#ea580c' : '#0f172a'}
                        strokeWidth={isMatchH || isZeroH ? 3 : vt.isEven ? 1.8 : 1.1}
                      />
                      {vt.isEven && (
                        <text
                          x={lx}
                          y={106}
                          textAnchor="middle"
                          fontSize="12"
                          fontFamily="Consolas, monospace"
                          fontWeight="700"
                          fill={isMatchH ? '#059669' : isZeroH ? '#ea580c' : '#0f172a'}
                        >
                          {vt.label}
                        </text>
                      )}
                    </g>
                  );
                })}
              </svg>
            </div>
          </div>
        )}
      </div>

      {/* Subtle Interaction Hint */}
      <p className="text-center text-[11px] text-[var(--lab-ink-subtle)]">
        Arraste o cursor metálico com o mouse/toque, role o scroll, use os botões de passo ou as
        setas <kbd className="rounded border border-[var(--lab-border)] px-1 font-mono">←</kbd>{' '}
        <kbd className="rounded border border-[var(--lab-border)] px-1 font-mono">→</kbd> do
        teclado (segure <kbd className="rounded border border-[var(--lab-border)] px-1 font-mono">Shift</kbd> para ±1,00 mm).
      </p>
    </div>
  );
}
