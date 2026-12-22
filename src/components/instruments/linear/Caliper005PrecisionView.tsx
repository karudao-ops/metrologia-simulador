'use client';

import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { InstrumentRenderProps } from '@/domain/types';
import { clamp, formatBrazilianNumber, quantizeToResolution } from '@/domain/units';

/**
 * High-precision 0,05 mm Universal Caliper modeled directly from the user's SolidWorks
 * assembly (Paquimetro.SLDASM — orthographic elevation proportions, 1 mm = 7 px):
 * - Open-front slider (wraps behind the beam — zero vertical bars blocking the main scale)
 * - Dual main scale: upper imperial (0..6 in, 1/16") + lower metric (0..150 mm, DIN 862)
 * - Upper 1/128" vernier bar with twin gib screws & diamond-knurled locking thumbscrew
 * - Lower 39 mm long vernier bevel (20 divisions = 0,05 mm) + semi-circular knurled thumb wheel
 * - Brass gib strip, Phillips end-stop screws, moving notched depth rod, and ground relieved jaws
 * - Full MetroLab integration: CTM drag, wheel, keyboard arrows, Guide Mode, Hide Readout,
 *   parallax displacement, brass virtual workpiece, and 3,5× Optical Loupe.
 */

const CONFIG = {
  JAW_ZERO_X: 148,          // Measuring datum plane where fixed & movable jaws touch at 0,00 mm
  SCALE_ZERO_X: 162,        // X coordinate of main scale 0 mm tick & vernier 0 tick
  PX_PER_MM: 7,             // 1 mm real = 7 px (fits 150 mm beam + jaws cleanly at ~3.2:1 ratio)
  MAX_MM: 150,              // Nominal capacity (0 to 150 mm)
  BEAM_SCALE_MAX_MM: 190,   // Extended ticks so the 39 mm vernier stays supported at 150,00 mm
  RESOLUTION: 0.05,         // 0,05 mm (1/20 mm)
  VERNIER_DIVS: 20,         // 20 divisions (0..10 with half-tenths)
  VERNIER_SPAN_MM: 39,      // Long vernier: 39 mm / 20 = 1,95 mm/div
  BEAM_TOP_Y: 128,          // Upper edge of satin-steel beam (inch scale seam)
  BEAM_BOTTOM_Y: 240,       // Lower edge of satin-steel beam (metric scale / vernier seam)
  BEAM_RIGHT_X: 1536,       // Right end of fixed beam (end-stop with 2 Phillips screws)
  VIEW_W: 1670,
  VIEW_H: 505,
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

  // Keyboard arrows ← / → (±0,05 mm; Shift = ±1,00 mm)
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

  // Main metric scale ticks (0..190 mm), rising upward from BEAM_BOTTOM_Y = 240
  const mainTicks = useMemo(() => {
    const list: Array<{ mm: number; x: number; isMajor: boolean; isMedium: boolean; y1: number }> = [];
    for (let mm = 0; mm <= CONFIG.BEAM_SCALE_MAX_MM; mm += 1) {
      const x = CONFIG.SCALE_ZERO_X + mm * CONFIG.PX_PER_MM;
      const isMajor = mm % 10 === 0;
      const isMedium = mm % 5 === 0 && !isMajor;
      const tickHeight = isMajor ? 26 : isMedium ? 19 : 13;
      list.push({ mm, x, isMajor, isMedium, y1: CONFIG.BEAM_BOTTOM_Y - tickHeight });
    }
    return list;
  }, []);

  // Upper imperial reference scale ticks (0..6 in, 1/16" subdivisions), descending from BEAM_TOP_Y = 128
  const inchTicks = useMemo(() => {
    const list: Array<{ idx: number; x: number; isInch: boolean; isHalf: boolean; isQuarter: boolean; y2: number; label: string }> = [];
    const totalSixteenths = 6 * 16 + 8; // 6.5 inches
    const pxPerSixteenth = (25.4 / 16) * CONFIG.PX_PER_MM;
    for (let i = 0; i <= totalSixteenths; i += 1) {
      const x = CONFIG.SCALE_ZERO_X + i * pxPerSixteenth;
      if (x > CONFIG.BEAM_RIGHT_X - 42) break;
      const isInch = i % 16 === 0;
      const isHalf = i % 8 === 0 && !isInch;
      const isQuarter = i % 4 === 0 && !isInch && !isHalf;
      const h = isInch ? 24 : isHalf ? 18 : isQuarter ? 14 : 10;
      list.push({
        idx: i,
        x,
        isInch,
        isHalf,
        isQuarter,
        y2: CONFIG.BEAM_TOP_Y + h,
        label: isInch && i > 0 ? String(i / 16) : '',
      });
    }
    return list;
  }, []);

  // Lower 39 mm long vernier ticks (20 divisions = 1,95 mm/div)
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
        label: isEven ? String(labelVal) : '',
      });
    }
    return list;
  }, []);

  // Upper 1/128" vernier ticks (8 divisions spanning 7/16" = 11.1125 mm)
  const inchVernierTicks = useMemo(() => {
    const stepMm = (7 * 25.4) / (16 * 8); // 1.3890625 mm
    const list: Array<{ i: number; x: number; label: string }> = [];
    for (let i = 0; i <= 8; i += 1) {
      list.push({
        i,
        x: CONFIG.SCALE_ZERO_X + i * stepMm * CONFIG.PX_PER_MM,
        label: i === 0 || i === 4 || i === 8 ? String(i) : '',
      });
    }
    return list;
  }, []);

  // Virtual brass workpiece clamped between external jaws (matching SolidWorks Render 5)
  const workpieceActualMm = clamp(workpiece.nominal + workpiece.baseDeviation, 4, CONFIG.MAX_MM - 2);
  const workpieceWidthPx = workpieceActualMm * CONFIG.PX_PER_MM;

  // Dynamic notched depth rod emerging from the right end of the beam
  const depthRodLengthPx = Math.min(118, 22 + translateX * 0.09);
  const depthRodTipX = CONFIG.BEAM_RIGHT_X + depthRodLengthPx;

  // Optical Loupe centered on active coincidence (or vernier midpoint during blind exercise)
  const loupeCenterMm = hideAnswerHints
    ? apparentMM + CONFIG.VERNIER_SPAN_MM * 0.45
    : apparentMM + vernierIndex * (CONFIG.VERNIER_SPAN_MM / CONFIG.VERNIER_DIVS);
  const loupeWindowHalfMm = 14;
  const loupeStartMm = Math.max(-2, loupeCenterMm - loupeWindowHalfMm);
  const loupeEndMm = loupeStartMm + loupeWindowHalfMm * 2;
  const loupePxPerMm = 680 / (loupeEndMm - loupeStartMm);

  // Slider horizontal span (matching SolidWorks orthographic proportions)
  const sliderLeftX = CONFIG.JAW_ZERO_X; // 148
  const sliderRightX = 492;              // Right end of upper & lower slider bars (past 39 mm vernier at x=435)
  const thumbWheelCx = sliderRightX - 42;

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

      {/* Orthographic SolidWorks-Faithful Caliper Viewport */}
      <div className="w-full overflow-x-auto rounded-sm border border-slate-700/80 bg-gradient-to-b from-[#ECEFF3] via-[#F5F7FA] to-[#E4E8EE] px-3 py-5 select-none">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${CONFIG.VIEW_W} ${CONFIG.VIEW_H}`}
          onWheel={handleWheel}
          className="mx-auto block h-auto min-w-[960px] w-full max-w-[1560px]"
          role="img"
          aria-label="Simulador de Paquímetro Universal 0,05 mm modelado com geometria CAD real"
        >
          <defs>
            {/* Aço inox cromo-acetinado da régua fixa */}
            <linearGradient id={`cad-beam-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#d5dae0" />
              <stop offset="22%" stopColor="#e7ebef" />
              <stop offset="55%" stopColor="#dce1e7" />
              <stop offset="88%" stopColor="#cfd5dc" />
              <stop offset="100%" stopColor="#bfc6cf" />
            </linearGradient>

            {/* Aço fosco/retificado dos bicos e orelhas */}
            <linearGradient id={`cad-jaw-${uid}`} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#c5cbd3" />
              <stop offset="45%" stopColor="#dee3e8" />
              <stop offset="85%" stopColor="#d4dae0" />
              <stop offset="100%" stopColor="#bcc3cc" />
            </linearGradient>

            {/* Face retificada rebaixada na ponta dos bicos */}
            <linearGradient id={`cad-tip-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#8d939b" />
              <stop offset="30%" stopColor="#a7adb5" />
              <stop offset="100%" stopColor="#9aa0a8" />
            </linearGradient>

            {/* Chanfro superior escuro (1/128 in) */}
            <linearGradient id={`cad-upper-bevel-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#8f959d" />
              <stop offset="100%" stopColor="#7c828a" />
            </linearGradient>

            {/* Chanfro inferior antirreflexo do nônio métrico (0,05 mm) */}
            <linearGradient id={`cad-lower-bevel-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#a9afb7" />
              <stop offset="18%" stopColor="#b5bbc2" />
              <stop offset="100%" stopColor="#9fa6ae" />
            </linearGradient>

            {/* Corpo claro do cursor (barras superior e inferior) */}
            <linearGradient id={`cad-slider-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#e6eaee" />
              <stop offset="50%" stopColor="#d8dde3" />
              <stop offset="100%" stopColor="#c2c8d0" />
            </linearGradient>

            {/* Latão da régua guia (Guia.SLDPRT) e peça virtual */}
            <linearGradient id={`cad-brass-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#d9be5b" />
              <stop offset="50%" stopColor="#c9aa42" />
              <stop offset="100%" stopColor="#a58627" />
            </linearGradient>

            {/* Recartilhado cruzado (diamond knurl) do parafuso de trava */}
            <pattern id={`cad-diamond-knurl-${uid}`} width="6" height="6" patternUnits="userSpaceOnUse">
              <rect width="6" height="6" fill="#bfc5cd" />
              <path d="M 0,0 L 6,6 M 6,0 L 0,6" stroke="#5b626b" strokeWidth="0.9" />
              <path d="M 3,0 L 6,3 M 0,3 L 3,6" stroke="#eceff3" strokeWidth="0.5" opacity="0.7" />
            </pattern>

            {/* Recartilhado radial fino do impulsor circular */}
            <pattern id={`cad-wheel-knurl-${uid}`} width="3" height="8" patternUnits="userSpaceOnUse">
              <rect width="3" height="8" fill="#cfd4db" />
              <line x1="1.5" y1="0" x2="1.5" y2="8" stroke="#7d848e" strokeWidth="0.9" />
            </pattern>

            {/* Sombra suave realista projetada pelo paquímetro e pelo cursor */}
            <filter id={`cad-drop-shadow-${uid}`} x="-6%" y="-6%" width="116%" height="122%">
              <feDropShadow dx="1" dy="4" stdDeviation="3.5" floodColor="#1e293b" floodOpacity="0.22" />
            </filter>
          </defs>

          {/* ================= CAMADA 1: HASTE DE PROFUNDIDADE MÓVEL (CHANFRADA) ================= */}
          <g id="depth-rod-group">
            <path
              d={`
                M ${CONFIG.BEAM_RIGHT_X - 8},176
                L ${depthRodTipX - 16},176
                L ${depthRodTipX - 10},181
                L ${depthRodTipX},181
                L ${depthRodTipX},190
                L ${CONFIG.BEAM_RIGHT_X - 8},190
                Z
              `}
              fill="#b8bfc8"
              stroke="#64748b"
              strokeWidth={0.9}
            />
          </g>

          {/* ================= CAMADA 2: PEÇA VIRTUAL DE LATÃO (QUANDO ACOPLADA) ================= */}
          {state.coupledToWorkpiece && (
            <g aria-label="Peça virtual acoplada entre os bicos externos">
              <rect
                x={CONFIG.JAW_ZERO_X}
                y={308}
                width={Math.max(12, workpieceWidthPx)}
                height={128}
                rx={1.5}
                fill={`url(#cad-brass-${uid})`}
                stroke="#7c6318"
                strokeWidth={1.2}
              />
              <rect
                x={CONFIG.JAW_ZERO_X}
                y={416}
                width={Math.max(12, workpieceWidthPx)}
                height={20}
                fill="#8c711c"
                opacity={0.45}
              />
              <text
                x={CONFIG.JAW_ZERO_X + Math.max(12, workpieceWidthPx) / 2}
                y={374}
                textAnchor="middle"
                fontSize="11"
                fontFamily="Consolas, monospace"
                fontWeight="700"
                fill="#292107"
              >
                {workpiece.name}
              </text>
            </g>
          )}

          {/* ================= CAMADA 3: ESCALA FIXA + BICO FIXO + ORELHA FIXA ================= */}
          <g id="fixed-beam" filter={`url(#cad-drop-shadow-${uid})`}>
            {/* Orelha fixa superior (exata silhueta CAD de Render 4) */}
            <path
              d={`
                M 110,${CONFIG.BEAM_TOP_Y}
                L 110,82
                L 103,76
                L 103,18
                L 126,42
                L 140,72
                L 145,104
                L 148,112
                L 148,${CONFIG.BEAM_TOP_Y}
                Z
              `}
              fill={`url(#cad-jaw-${uid})`}
              stroke="#8b949e"
              strokeWidth={0.9}
            />
            {/* Face interna chanfrada da orelha fixa */}
            <polygon
              points="103,18 124,42 132,74 110,74 103,68"
              fill="#b0b7c0"
              opacity={0.55}
            />

            {/* Bico fixo inferior (silhueta CAD Render 4 com rebaixo retificado na ponta) */}
            <path
              d={`
                M 68,${CONFIG.BEAM_TOP_Y}
                L 68,282
                L 116,456
                Q 126,488 148,490
                L 148,${CONFIG.BEAM_BOTTOM_Y}
                Z
              `}
              fill={`url(#cad-jaw-${uid})`}
              stroke="#8b949e"
              strokeWidth={0.9}
            />
            {/* Rebaixo cinza escuro na ponta retificada do bico fixo */}
            <path
              d="M 118,426 L 148,426 L 148,490 Q 128,488 120,462 Z"
              fill={`url(#cad-tip-${uid})`}
              stroke="#7b828b"
              strokeWidth={0.7}
            />

            {/* Régua guia de latão (Guia.SLDPRT) visível nas bordas superior e inferior */}
            <rect
              x={148}
              y={CONFIG.BEAM_TOP_Y - 3}
              width={CONFIG.BEAM_RIGHT_X - 148}
              height={4}
              fill={`url(#cad-brass-${uid})`}
            />
            <rect
              x={148}
              y={CONFIG.BEAM_BOTTOM_Y - 1}
              width={CONFIG.BEAM_RIGHT_X - 148}
              height={4}
              fill={`url(#cad-brass-${uid})`}
            />

            {/* Corpo da régua fixa cromo-acetinada (altura real DIN 862: 16 mm = 112 px) */}
            <rect
              x={68}
              y={CONFIG.BEAM_TOP_Y}
              width={CONFIG.BEAM_RIGHT_X - 68}
              height={CONFIG.BEAM_BOTTOM_Y - CONFIG.BEAM_TOP_Y}
              fill={`url(#cad-beam-${uid})`}
              stroke="#8b949e"
              strokeWidth={1}
            />

            {/* Linha sutil de divisão/relevo horizontal na face frontal da régua */}
            <line
              x1={68}
              y1={CONFIG.BEAM_TOP_Y + 1}
              x2={CONFIG.BEAM_RIGHT_X}
              y2={CONFIG.BEAM_TOP_Y + 1}
              stroke="#ffffff"
              strokeOpacity={0.7}
              strokeWidth={1}
            />

            {/* Gravação institucional dourada à esquerda do zero (como no CAD Solid Ideas) */}
            <text
              x={150}
              y={188}
              textAnchor="end"
              fontSize="14.5"
              fontFamily="Georgia, 'Times New Roman', serif"
              fontWeight="700"
              fill="#b5942d"
              letterSpacing="0.3"
            >
              MetroLab
            </text>

            {/* Unidades gravadas no lado direito da escala */}
            <text
              x={CONFIG.BEAM_RIGHT_X - 64}
              y={156}
              textAnchor="end"
              fontSize="9"
              fontFamily="'Segoe UI', sans-serif"
              fontWeight="700"
              fill="#475569"
            >
              in
            </text>
            <text
              x={CONFIG.BEAM_RIGHT_X - 64}
              y={214}
              textAnchor="end"
              fontSize="9.5"
              fontFamily="'Segoe UI', sans-serif"
              fontWeight="700"
              fill="#334155"
            >
              mm
            </text>

            {/* Dois parafusos Phillips do fim de curso na extremidade direita (Parafuso Fim de Cusro.SLDPRT) */}
            {[CONFIG.BEAM_TOP_Y + 20, CONFIG.BEAM_BOTTOM_Y - 20].map((cy, idx) => (
              <g key={`end-screw-${idx}`}>
                <circle
                  cx={CONFIG.BEAM_RIGHT_X - 18}
                  cy={cy}
                  r={7}
                  fill="#cfd5dd"
                  stroke="#64748b"
                  strokeWidth={0.9}
                />
                <line
                  x1={CONFIG.BEAM_RIGHT_X - 22}
                  y1={cy}
                  x2={CONFIG.BEAM_RIGHT_X - 14}
                  y2={cy}
                  stroke="#475569"
                  strokeWidth={1.3}
                />
                <line
                  x1={CONFIG.BEAM_RIGHT_X - 18}
                  y1={cy - 4}
                  x2={CONFIG.BEAM_RIGHT_X - 18}
                  y2={cy + 4}
                  stroke="#475569"
                  strokeWidth={1.3}
                />
              </g>
            ))}

            {/* Escala superior em polegadas fracionárias (referência visual real 0..6 in) */}
            <g id="inch-scale-ticks" opacity={0.85}>
              {inchTicks.map((it) => (
                <g key={`in-${it.idx}`}>
                  <line
                    x1={it.x}
                    y1={CONFIG.BEAM_TOP_Y}
                    x2={it.x}
                    y2={it.y2}
                    stroke="#334155"
                    strokeWidth={it.isInch ? 1.2 : 0.75}
                  />
                  {it.isHalf && (
                    <circle cx={it.x} cy={it.y2 + 4} r={1.1} fill="#475569" />
                  )}
                  {it.label && (
                    <text
                      x={it.x + 5}
                      y={CONFIG.BEAM_TOP_Y + 34}
                      fontSize="10"
                      fontFamily="'Arial Narrow', 'Segoe UI', sans-serif"
                      fontWeight="700"
                      fill="#334155"
                    >
                      {it.label}
                    </text>
                  )}
                </g>
              ))}
            </g>

            {/* Escala principal métrica (0 a 190 mm) — 100% VISÍVEL E DESOBSTRUÍDA */}
            <g id="main-scale-ticks">
              {mainTicks.map((t) => {
                const isIntHighlight = showGuideHighlight && t.mm === integerPart;
                const isMatchHighlight = showGuideHighlight && t.mm === coincidentMainMM;
                const stroke = isMatchHighlight
                  ? '#059669'
                  : isIntHighlight
                    ? '#ea580c'
                    : '#1e293b';
                const strokeWidth =
                  isMatchHighlight || isIntHighlight ? 2.4 : t.isMajor ? 1.3 : 0.85;

                return (
                  <g key={t.mm}>
                    <line
                      x1={t.x}
                      y1={t.y1}
                      x2={t.x}
                      y2={CONFIG.BEAM_BOTTOM_Y}
                      stroke={stroke}
                      strokeWidth={strokeWidth}
                    />
                    {t.isMajor && t.mm <= CONFIG.MAX_MM && (
                      <text
                        x={t.mm === 0 ? t.x : t.x + 1}
                        y={204}
                        textAnchor="middle"
                        fontSize="13"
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

          {/* ================= CAMADA 4: CURSOR MÓVEL COM FRENTE ABERTA (ESCALA LIVRE!) ================= */}
          <g
            id="vernier-group"
            transform={`translate(${translateX}, 0)`}
            filter={`url(#cad-drop-shadow-${uid})`}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            style={{ cursor: isDragging ? 'grabbing' : 'ew-resize' }}
          >
            {/* Orelha móvel superior (espelho exato de Render 4, tocando em X = 148 no zero) */}
            <path
              d={`
                M 148,${CONFIG.BEAM_TOP_Y}
                L 148,112
                L 151,104
                L 156,72
                L 170,42
                L 193,18
                L 193,76
                L 186,82
                L 186,98
                L 148,98
                Z
              `}
              fill={`url(#cad-jaw-${uid})`}
              stroke="#8b949e"
              strokeWidth={0.9}
            />

            {/* Parafuso de trava recartilhado superior (Parafuso Trava.SLDPRT) */}
            <rect x={312} y={76} width={12} height={20} fill="#b8c0ca" stroke="#64748b" strokeWidth={0.8} />
            <rect
              x={297}
              y={44}
              width={42}
              height={34}
              rx={2}
              fill={`url(#cad-diamond-knurl-${uid})`}
              stroke="#5b626b"
              strokeWidth={1}
            />
            <line x1={299} y1={46} x2={337} y2={46} stroke="#ffffff" strokeOpacity={0.75} strokeWidth={1.2} />

            {/* Dois parafusos de regulagem da guia (Parafuso de Regulagem.SLDPRT) */}
            {[210, 446].map((sx, idx) => (
              <rect
                key={`gib-screw-${idx}`}
                x={sx - 7}
                y={89}
                width={14}
                height={6}
                rx={1}
                fill="#adb5bf"
                stroke="#64748b"
                strokeWidth={0.8}
              />
            ))}

            {/* Barra SUPERIOR do cursor (estritamente ACIMA de y = 128 — nunca cobre a escala fixa!) */}
            <rect
              x={sliderLeftX}
              y={94}
              width={sliderRightX - sliderLeftX}
              height={12}
              fill={`url(#cad-slider-${uid})`}
              stroke="#8b949e"
              strokeWidth={0.9}
            />
            {/* Chanfro superior escuro (nônio de 1/128 in) */}
            <rect
              x={sliderLeftX}
              y={104}
              width={sliderRightX - sliderLeftX}
              height={CONFIG.BEAM_TOP_Y - 104}
              fill={`url(#cad-upper-bevel-${uid})`}
              stroke="#64748b"
              strokeWidth={0.8}
            />
            {/* Traços do nônio superior 1/128" */}
            <g opacity={0.9}>
              {inchVernierTicks.map((vt) => (
                <g key={`inv-${vt.i}`}>
                  <line
                    x1={vt.x}
                    y1={CONFIG.BEAM_TOP_Y}
                    x2={vt.x}
                    y2={vt.i % 4 === 0 ? CONFIG.BEAM_TOP_Y - 16 : CONFIG.BEAM_TOP_Y - 11}
                    stroke="#1e293b"
                    strokeWidth={vt.i % 4 === 0 ? 1.1 : 0.75}
                  />
                  {vt.label && (
                    <text
                      x={vt.x + 3}
                      y={113}
                      fontSize="8.5"
                      fontFamily="'Arial Narrow', 'Segoe UI', sans-serif"
                      fontWeight="700"
                      fill="#1e293b"
                    >
                      {vt.label}
                    </text>
                  )}
                </g>
              ))}
              <text
                x={276}
                y={122}
                fontSize="8"
                fontFamily="'Segoe UI', sans-serif"
                fontWeight="700"
                fill="#1e293b"
              >
                1/128 in
              </text>
            </g>

            {/* Impulsor circular recartilhado (protrusão inferior direita — Render 4) */}
            <g>
              <path
                d={`
                  M ${thumbWheelCx - 28},296
                  A 28,28 0 0,0 ${thumbWheelCx + 28},296
                  Z
                `}
                fill={`url(#cad-wheel-knurl-${uid})`}
                stroke="#7d848e"
                strokeWidth={1}
              />
            </g>

            {/* Bico móvel inferior (espelho exato de Render 4, tocando X = 148 no zero) */}
            <path
              d={`
                M 148,${CONFIG.BEAM_BOTTOM_Y}
                L 148,490
                Q 170,488 180,456
                L 228,282
                L 228,${CONFIG.BEAM_BOTTOM_Y}
                Z
              `}
              fill={`url(#cad-jaw-${uid})`}
              stroke="#8b949e"
              strokeWidth={0.9}
            />
            {/* Rebaixo cinza escuro na ponta retificada do bico móvel */}
            <path
              d="M 148,426 L 178,426 L 176,462 Q 168,488 148,490 Z"
              fill={`url(#cad-tip-${uid})`}
              stroke="#7b828b"
              strokeWidth={0.7}
            />

            {/* Barra INFERIOR do cursor (estritamente ABAIXO de y = 240 — nunca cobre a escala fixa!) */}
            {/* Chanfro antirreflexo do Nônio 0,05 mm */}
            <rect
              x={sliderLeftX}
              y={CONFIG.BEAM_BOTTOM_Y}
              width={sliderRightX - sliderLeftX}
              height={34}
              fill={`url(#cad-lower-bevel-${uid})`}
              stroke="#7c848e"
              strokeWidth={0.9}
            />
            {/* Corpo inferior claro do cursor */}
            <rect
              x={sliderLeftX}
              y={CONFIG.BEAM_BOTTOM_Y + 34}
              width={sliderRightX - sliderLeftX}
              height={22}
              fill={`url(#cad-slider-${uid})`}
              stroke="#8b949e"
              strokeWidth={0.9}
            />
            {/* Linha sutil de brilho na borda superior da saia */}
            <line
              x1={sliderLeftX + 1}
              y1={CONFIG.BEAM_BOTTOM_Y + 35}
              x2={sliderRightX - 1}
              y2={CONFIG.BEAM_BOTTOM_Y + 35}
              stroke="#ffffff"
              strokeOpacity={0.7}
              strokeWidth={1}
            />

            {/* Gravação 0,05 mm no chanfro direito (exatamente como no Render 4) */}
            <text
              x={sliderRightX - 12}
              y={CONFIG.BEAM_BOTTOM_Y + 21}
              textAnchor="end"
              fontSize="8.5"
              fontFamily="'Segoe UI', sans-serif"
              fontWeight="700"
              fill="#334155"
            >
              0,05mm
            </text>

            {/* Área transparente clicável sobre o vão aberto para facilitar o arraste do cursor */}
            <rect
              x={sliderLeftX}
              y={CONFIG.BEAM_TOP_Y}
              width={sliderRightX - sliderLeftX}
              height={CONFIG.BEAM_BOTTOM_Y - CONFIG.BEAM_TOP_Y}
              fill="transparent"
            />

            {/* Traços do Nônio Métrico 0,05 mm (deslocados visualmente se houver paralaxe != 0°) */}
            <g
              id="vernier-scale-ticks"
              transform={`translate(${vernierParallaxOffsetPx.toFixed(2)}, 0)`}
            >
              {vernierTicks.map((vt) => {
                const isMatch = showGuideHighlight && vt.i === vernierIndex;
                const isZero = showGuideHighlight && vt.i === 0;
                const stroke = isMatch ? '#059669' : isZero ? '#ea580c' : '#1e293b';
                const strokeWidth = isMatch || isZero ? 2.5 : vt.isEven ? 1.3 : 0.85;
                return (
                  <g key={vt.i}>
                    <line
                      x1={vt.x}
                      y1={CONFIG.BEAM_BOTTOM_Y}
                      x2={vt.x}
                      y2={vt.isEven ? CONFIG.BEAM_BOTTOM_Y + 18 : CONFIG.BEAM_BOTTOM_Y + 12}
                      stroke={stroke}
                      strokeWidth={strokeWidth}
                    />
                    {vt.isEven && (
                      <text
                        x={vt.x}
                        y={CONFIG.BEAM_BOTTOM_Y + 30}
                        textAnchor="middle"
                        fontSize="10"
                        fontFamily="'Arial Narrow', 'Segoe UI', sans-serif"
                        fontWeight="700"
                        fill={isMatch ? '#059669' : isZero ? '#ea580c' : '#1e293b'}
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
          <div className="mx-auto mt-4 max-w-[780px] px-3">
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
                <defs>
                  <linearGradient id={`loupe-beam-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
                    <stop offset="0%" stopColor="#e7ebef" />
                    <stop offset="100%" stopColor="#cfd5dc" />
                  </linearGradient>
                  <linearGradient id={`loupe-bevel-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
                    <stop offset="0%" stopColor="#b5bbc2" />
                    <stop offset="100%" stopColor="#9fa6ae" />
                  </linearGradient>
                </defs>
                {/* Satin-steel upper beam background */}
                <rect x={0} y={0} width={700} height={58} fill={`url(#loupe-beam-${uid})`} />
                {/* Anti-glare vernier bevel lower background */}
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
                          stroke={isMatchH ? '#059669' : isIntH ? '#ea580c' : '#1e293b'}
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
                            fill={isIntH ? '#ea580c' : '#1e293b'}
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
                        stroke={isMatchH ? '#059669' : isZeroH ? '#ea580c' : '#1e293b'}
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
                          fill={isMatchH ? '#059669' : isZeroH ? '#ea580c' : '#1e293b'}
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
