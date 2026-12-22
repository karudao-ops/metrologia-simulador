'use client';

import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { InstrumentRenderProps } from '@/domain/types';
import { clamp, formatBrazilianNumber, quantizeToResolution } from '@/domain/units';

/**
 * High-precision Mitutoyo 530-101 style 0,05 mm Universal Caliper view (1 mm = 8 px, 39 mm long vernier).
 * Uses an open-window slider frame so the main satin-chrome scale is 100% visible above the recessed
 * vernier bevel, with non-overlapping zero-datum jaws, knurled locking screw & thumb roller,
 * moving chamfered depth rod, Guide Mode (X-Ray) coincidence highlight, parallax, and Optical Loupe.
 */

const CONFIG = {
  JAW_ZERO_X: 120,          // Measuring datum plane where fixed & movable jaws meet at 0,00 mm
  SCALE_ZERO_X: 162,        // X coordinate of the 0 mm tick on main scale & 0 tick on vernier
  PX_PER_MM: 8,             // 1 mm real = 8 px in SVG
  MAX_MM: 150,              // Nominal measuring capacity (0 to 150 mm)
  BEAM_SCALE_MAX_MM: 190,   // Extended main scale so all 39 mm of the vernier align at 150,00 mm
  RESOLUTION: 0.05,         // 0,05 mm (1/20 mm)
  VERNIER_DIVS: 20,         // 20 divisions (0..10 with half-tenths)
  VERNIER_SPAN_MM: 39,      // Standard Mitutoyo 530-101 long vernier (39 mm = 20 divisions)
  SEAM_Y: 158,              // Exact meeting line between main scale ticks and vernier bevel ticks
  VIEW_W: 1840,
  VIEW_H: 390,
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
  const dragRef = useRef<{
    pointerId: number;
    startSvgX: number;
    startValueMm: number;
  } | null>(null);

  const [xrayMode, setXrayMode] = useState(true);
  const [hideReadout, setHideReadout] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const maxAllowedMm = Math.min(variant.max, CONFIG.MAX_MM);

  const valueMM = Number(
    clamp(
      quantizeToResolution(state.rawValue, CONFIG.RESOLUTION),
      variant.min,
      maxAllowedMm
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

  // Didactic decomposition (hidden automatically when hideAnswerHints is active)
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
  const vernierParallaxOffsetPx = (apparentMM - valueMM) * CONFIG.PX_PER_MM;

  const updateCaliper = useCallback(
    (nextMM: number) => {
      const clamped = clamp(nextMM, variant.min, maxAllowedMm);
      const snapped = Number((Math.round(clamped / CONFIG.RESOLUTION) * CONFIG.RESOLUTION).toFixed(2));
      if (Math.abs(snapped - state.rawValue) > 1e-7) {
        onStateChange({ rawValue: snapped, coupledToWorkpiece: false });
      }
    },
    [variant.min, maxAllowedMm, state.rawValue, onStateChange]
  );

  // Keyboard arrows ← / → (±0,05 mm; Shift = ±1,00 mm) when not typing in an input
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
        updateCaliper(valueMM + (e.shiftKey ? 1 : CONFIG.RESOLUTION));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        updateCaliper(valueMM - (e.shiftKey ? 1 : CONFIG.RESOLUTION));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [valueMM, updateCaliper]);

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

  // Precomputed main scale ticks (0..190 mm), rising upward from SEAM_Y = 158
  const mainTicks = useMemo(() => {
    const list: Array<{ mm: number; x: number; isMajor: boolean; isMedium: boolean; y1: number }> = [];
    for (let mm = 0; mm <= CONFIG.BEAM_SCALE_MAX_MM; mm += 1) {
      const x = CONFIG.SCALE_ZERO_X + mm * CONFIG.PX_PER_MM;
      const isMajor = mm % 10 === 0;
      const isMedium = mm % 5 === 0 && !isMajor;
      const tickHeight = isMajor ? 18 : isMedium ? 13 : 9;
      list.push({ mm, x, isMajor, isMedium, y1: CONFIG.SEAM_Y - tickHeight });
    }
    return list;
  }, []);

  // Precomputed Mitutoyo 530-101 39 mm long vernier ticks (20 divisions = 1,95 mm/div)
  const vernierTicks = useMemo(() => {
    const stepMM = CONFIG.VERNIER_SPAN_MM / CONFIG.VERNIER_DIVS; // 1.95 mm
    const list: Array<{ i: number; x: number; isEven: boolean; label: string }> = [];
    for (let i = 0; i <= CONFIG.VERNIER_DIVS; i += 1) {
      const x = CONFIG.SCALE_ZERO_X + i * stepMM * CONFIG.PX_PER_MM;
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

  // Virtual workpiece dimension between external jaws (x = JAW_ZERO_X .. JAW_ZERO_X + width)
  const workpieceActualMm = clamp(workpiece.nominal + workpiece.baseDeviation, 4, CONFIG.MAX_MM - 2);
  const workpieceWidthPx = workpieceActualMm * CONFIG.PX_PER_MM;

  // Dynamic depth rod protrusion to the right of the beam end (x = 1716)
  const depthRodProtrusionPx = Math.min(108, 12 + translateX * 0.08);
  const depthRodEndX = 1716 + depthRodProtrusionPx;

  // Optical Loupe centered on active coincidence (or vernier midpoint during blind test)
  const loupeCenterMm = hideAnswerHints
    ? apparentMM + CONFIG.VERNIER_SPAN_MM * 0.45
    : apparentMM + vernierIndex * (CONFIG.VERNIER_SPAN_MM / CONFIG.VERNIER_DIVS);
  const loupeWindowHalfMm = 14;
  const loupeStartMm = Math.max(-2, loupeCenterMm - loupeWindowHalfMm);
  const loupeEndMm = loupeStartMm + loupeWindowHalfMm * 2;
  const loupePxPerMm = 680 / (loupeEndMm - loupeStartMm);

  // Slider geometry bounds around the 39 mm vernier (SCALE_ZERO_X = 162 .. 162 + 312 = 474)
  const sliderLeftX = CONFIG.JAW_ZERO_X; // 120
  const windowLeftX = 150;
  const windowRightX = 486;
  const sliderRightX = 508;

  return (
    <div className="w-full space-y-3">
      {/* Precision Readout & Pedagogical Controls Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-slate-700/80 bg-[#181B21] px-4 py-3 text-slate-100">
        <div className="flex flex-wrap items-baseline gap-3.5 rounded-sm border border-slate-700 bg-[#0B0D10] px-4 py-2">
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
                    ? 'border-[#38BDF8] bg-[#38BDF8] text-[#090D16]'
                    : 'border-slate-700 bg-[#232832] text-slate-200 hover:border-[#38BDF8]'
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

      {/* Mitutoyo 530-101 Viewport (1 mm = 8 px real satin-chrome geometry) */}
      <div className="w-full overflow-x-auto rounded-sm border border-slate-700/80 bg-[#13161C] px-3 py-5 select-none">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${CONFIG.VIEW_W} ${CONFIG.VIEW_H}`}
          onWheel={handleWheel}
          className="mx-auto block h-auto min-w-[980px] w-full max-w-[1540px]"
          role="img"
          aria-label="Simulador de Paquímetro Universal Mitutoyo 530-101 resolução 0,05 mm"
        >
          <defs>
            {/* Acabamento cromo-acetinado da régua fixa */}
            <linearGradient id={`satin-beam-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#d8dee6" />
              <stop offset="18%" stopColor="#eef2f6" />
              <stop offset="52%" stopColor="#dde3eb" />
              <stop offset="88%" stopColor="#c4cdd8" />
              <stop offset="100%" stopColor="#9aa5b4" />
            </linearGradient>

            {/* Aço polido dos bicos e orelhas */}
            <linearGradient id={`polished-jaw-${uid}`} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#94a3b8" />
              <stop offset="30%" stopColor="#e2e8f0" />
              <stop offset="68%" stopColor="#f8fafc" />
              <stop offset="100%" stopColor="#cbd5e1" />
            </linearGradient>

            {/* Corpo principal do cursor móvel (cinza-azulado metálico Mitutoyo) */}
            <linearGradient id={`cursor-body-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#cfd8e3" />
              <stop offset="12%" stopColor="#eef2f7" />
              <stop offset="45%" stopColor="#d5dde7" />
              <stop offset="85%" stopColor="#b8c4d2" />
              <stop offset="100%" stopColor="#8d99a8" />
            </linearGradient>

            {/* Chanfro rebaixado do nônio (superfície antirreflexo inclinada) */}
            <linearGradient id={`vernier-bevel-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#e2e8f0" />
              <stop offset="100%" stopColor="#cbd5e1" />
            </linearGradient>

            {/* Peça virtual acoplada */}
            <linearGradient id={`workpiece-grad-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#d97706" />
              <stop offset="50%" stopColor="#f59e0b" />
              <stop offset="100%" stopColor="#b45309" />
            </linearGradient>

            {/* Padrão de recartilhado do parafuso de trava e impulsor */}
            <pattern id={`knurl-pattern-${uid}`} width="3" height="6" patternUnits="userSpaceOnUse">
              <rect width="3" height="6" fill="#94a3b8" />
              <line x1="1.5" y1="0" x2="1.5" y2="6" stroke="#334155" strokeWidth="1" />
            </pattern>

            {/* Sombra realista do cursor sobre a régua fixa */}
            <filter id={`cursor-shadow-${uid}`} x="-8%" y="-8%" width="120%" height="125%">
              <feDropShadow dx="2" dy="3" stdDeviation="2.5" floodColor="#000000" floodOpacity="0.45" />
            </filter>
          </defs>

          {/* ================= PARTE 1: HASTE DE PROFUNDIDADE (MÓVEL) ================= */}
          <g id="depth-rod-group">
            <rect
              x={1680}
              y={144}
              width={Math.max(36, depthRodEndX - 1680)}
              height={7}
              fill="#94a3b8"
              stroke="#475569"
              strokeWidth={0.7}
            />
            {/* Chanfro característico na ponta da haste de profundidade */}
            <polygon
              points={`${depthRodEndX},144 ${depthRodEndX + 12},144 ${depthRodEndX + 12},148 ${depthRodEndX + 5},151 ${depthRodEndX},151`}
              fill="#cbd5e1"
              stroke="#475569"
              strokeWidth={0.7}
            />
          </g>

          {/* Peça virtual opcional posicionada exatamente entre os bicos externos */}
          {state.coupledToWorkpiece && (
            <g aria-label="Peça virtual acoplada entre os bicos externos">
              <rect
                x={CONFIG.JAW_ZERO_X}
                y={224}
                width={Math.max(12, workpieceWidthPx)}
                height={76}
                rx={2}
                fill={`url(#workpiece-grad-${uid})`}
                stroke="#78350F"
                strokeWidth={1.4}
              />
              <text
                x={CONFIG.JAW_ZERO_X + Math.max(12, workpieceWidthPx) / 2}
                y={266}
                textAnchor="middle"
                fontSize="11"
                fontFamily="Consolas, monospace"
                fontWeight="700"
                fill="#1E1B18"
              >
                {workpiece.name}
              </text>
            </g>
          )}

          {/* ================= PARTE 2: RÉGUA FIXA E BICOS FIXOS (MITUTOYO 530-101) ================= */}
          <g id="fixed-beam">
            {/* Orelha fixa superior (lado esquerdo do plano zero X = 120) */}
            <path
              d="M 120,120 L 120,38 L 117,38 L 101,72 L 101,105 L 94,112 L 94,120 Z"
              fill={`url(#polished-jaw-${uid})`}
              stroke="#475569"
              strokeWidth={1}
            />
            {/* Face retificada da orelha fixa */}
            <rect x={116} y={38} width={4} height={50} fill="#f8fafc" opacity={0.75} />

            {/* Bico fixo inferior com rebaixo característico na ponta (lado esquerdo de X = 120) */}
            <path
              d="M 120,174 L 120,352 L 116,352 L 112,346 L 112,318 L 106,312 L 106,265 L 92,200 L 92,174 Z"
              fill={`url(#polished-jaw-${uid})`}
              stroke="#475569"
              strokeWidth={1}
            />
            {/* Face polida do bico fixo */}
            <rect x={116} y={204} width={4} height={146} fill="#f8fafc" opacity={0.75} />

            {/* Corpo da régua fixa cromo-acetinada (estendida até 190 mm para apoiar o nônio em 150 mm) */}
            <rect
              x={92}
              y={120}
              width={1624}
              height={54}
              rx={2}
              fill={`url(#satin-beam-${uid})`}
              stroke="#475569"
              strokeWidth={1}
            />

            {/* Friso sutil de acabamento da régua */}
            <line x1={94} y1={122} x2={1714} y2={122} stroke="#ffffff" strokeOpacity={0.55} strokeWidth={1} />
            <line x1={94} y1={CONFIG.SEAM_Y} x2={1714} y2={CONFIG.SEAM_Y} stroke="#94a3b8" strokeOpacity={0.5} strokeWidth={0.8} />

            {/* Gravação técnica na extremidade direita da régua */}
            <text
              x={1704}
              y={135}
              textAnchor="end"
              fontSize="9"
              fontFamily="'Segoe UI', sans-serif"
              fontWeight="700"
              fill="#334155"
            >
              mm • HARDENED STAINLESS
            </text>
            <text
              x={1704}
              y={169}
              textAnchor="end"
              fontSize="7.5"
              fontFamily="'Segoe UI', sans-serif"
              fontWeight="600"
              fill="#475569"
            >
              DIN 862 • 150 mm
            </text>

            {/* Traços e numeração da escala fixa (0 a 190 mm) */}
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
                  isMatchHighlight || isIntHighlight ? 2.5 : t.isMajor ? 1.4 : 0.9;

                return (
                  <g key={t.mm}>
                    <line
                      x1={t.x}
                      y1={t.y1}
                      x2={t.x}
                      y2={CONFIG.SEAM_Y}
                      stroke={stroke}
                      strokeWidth={strokeWidth}
                    />
                    {t.isMajor && t.mm <= CONFIG.MAX_MM && (
                      <text
                        x={t.x}
                        y={135}
                        textAnchor="middle"
                        fontSize="10.5"
                        fontFamily="'Arial Narrow', 'Segoe UI', sans-serif"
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

          {/* ================= PARTE 3: CURSOR MÓVEL COM JANELA ABERTA E NÔNIO 39 MM ================= */}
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
            {/* Orelha móvel superior (lado direito do plano zero X = 120) */}
            <path
              d="M 120,120 L 120,38 L 123,38 L 139,72 L 139,105 L 146,112 L 146,120 Z"
              fill={`url(#polished-jaw-${uid})`}
              stroke="#475569"
              strokeWidth={1}
            />
            <rect x={120} y={38} width={4} height={50} fill="#f8fafc" opacity={0.75} />

            {/* Bico móvel inferior com rebaixo na ponta (lado direito do plano zero X = 120) */}
            <path
              d="M 120,174 L 120,352 L 124,352 L 128,346 L 128,318 L 134,312 L 134,265 L 148,200 L 148,174 Z"
              fill={`url(#polished-jaw-${uid})`}
              stroke="#475569"
              strokeWidth={1}
            />
            <rect x={120} y={204} width={4} height={146} fill="#f8fafc" opacity={0.75} />

            {/* Parafuso de trava superior recartilhado */}
            <rect x={306} y={96} width={14} height={12} rx={1.5} fill="#94a3b8" stroke="#334155" strokeWidth={0.9} />
            <rect
              x={297}
              y={84}
              width={32}
              height={13}
              rx={2}
              fill={`url(#knurl-pattern-${uid})`}
              stroke="#334155"
              strokeWidth={1}
            />

            {/* Moldura do cursor com JANELA ABERTA (evenodd) sobre a escala fixa (y = 122..158) */}
            <path
              d={`
                M ${sliderLeftX},108
                L ${sliderRightX},108
                L ${sliderRightX},202
                L ${sliderLeftX},202
                Z
                M ${windowLeftX},122
                L ${windowRightX},122
                L ${windowRightX},${CONFIG.SEAM_Y}
                L ${windowLeftX},${CONFIG.SEAM_Y}
                Z
              `}
              fill={`url(#cursor-body-${uid})`}
              fillRule="evenodd"
              stroke="#334155"
              strokeWidth={1.1}
            />

            {/* Chanfro rebaixado antirreflexo do Nônio (logo abaixo de y = 158) */}
            <polygon
              points={`${windowLeftX},${CONFIG.SEAM_Y} ${windowRightX},${CONFIG.SEAM_Y} ${windowRightX},185 ${windowLeftX},185`}
              fill={`url(#vernier-bevel-${uid})`}
              stroke="#64748b"
              strokeWidth={0.8}
            />

            {/* Gravações institucionais Mitutoyo 530-101 no corpo do cursor */}
            <text
              x={160}
              y={118}
              fontSize="9.5"
              fontFamily="'Arial Black', Impact, sans-serif"
              fill="#1e293b"
              letterSpacing="-0.2"
            >
              MetroLab
            </text>
            <text
              x={224}
              y={118}
              fontSize="7.5"
              fontFamily="'Segoe UI', sans-serif"
              fontWeight="700"
              fill="#334155"
            >
              530-101 • 0,05 mm
            </text>
            <text
              x={496}
              y={196}
              textAnchor="end"
              fontSize="7.5"
              fontFamily="'Segoe UI', sans-serif"
              fontWeight="700"
              fill="#334155"
            >
              1/20 mm • NÔNIO LONGO 39 mm
            </text>

            {/* Impulsor de polegar recartilhado inferior */}
            <rect
              x={198}
              y={202}
              width={44}
              height={14}
              rx={2}
              fill={`url(#knurl-pattern-${uid})`}
              stroke="#334155"
              strokeWidth={1}
            />

            {/* Traços do Nônio (deslocados visualmente se houver ângulo de paralaxe != 0°) */}
            <g
              id="vernier-scale-ticks"
              transform={`translate(${vernierParallaxOffsetPx.toFixed(2)}, 0)`}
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
                      y1={CONFIG.SEAM_Y}
                      x2={vt.x}
                      y2={vt.isEven ? CONFIG.SEAM_Y + 14 : CONFIG.SEAM_Y + 9}
                      stroke={stroke}
                      strokeWidth={strokeWidth}
                    />
                    {vt.isEven && (
                      <text
                        x={vt.x}
                        y={CONFIG.SEAM_Y + 24}
                        textAnchor="middle"
                        fontSize="9.5"
                        fontFamily="'Arial Narrow', 'Segoe UI', sans-serif"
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

        {/* Optical Loupe Panel (3,5× magnified seam view, aligned to active coincidence) */}
        {state.magnifierOpen && (
          <div className="mx-auto mt-3 max-w-[780px] px-3">
            <div className="overflow-hidden rounded-sm border-2 border-[#D95D00] bg-[#0B0F14] shadow-xl">
              <div className="flex items-center justify-between border-b border-slate-800 px-3 py-1.5 font-mono text-[11px] font-bold uppercase tracking-wider">
                <span className="text-slate-200">
                  Lupa Óptica • Ampliação 3,5× (Mitutoyo 530-101 • 0,05 mm)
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
                <defs>
                  <linearGradient id={`loupe-beam-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
                    <stop offset="0%" stopColor="#d8dee6" />
                    <stop offset="30%" stopColor="#eef2f6" />
                    <stop offset="100%" stopColor="#c4cdd8" />
                  </linearGradient>
                  <linearGradient id={`loupe-bevel-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
                    <stop offset="0%" stopColor="#e2e8f0" />
                    <stop offset="100%" stopColor="#cbd5e1" />
                  </linearGradient>
                </defs>
                {/* Satin-chrome upper beam background */}
                <rect x={0} y={0} width={700} height={58} fill={`url(#loupe-beam-${uid})`} />
                {/* Vernier bevel lower background */}
                <rect x={0} y={58} width={700} height={58} fill={`url(#loupe-bevel-${uid})`} />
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
                            fontFamily="'Arial Narrow', 'Segoe UI', sans-serif"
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
                          fontFamily="'Arial Narrow', 'Segoe UI', sans-serif"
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
