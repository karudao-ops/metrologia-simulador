'use client';

import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { InstrumentRenderProps } from '@/domain/types';
import {
  MM_PER_INCH,
  clamp,
  formatBrazilianNumber,
  quantizeToResolution,
} from '@/domain/units';

/**
 * Unified SolidWorks CAD-faithful Micrometer view supporting all 8 MetroLab variants:
 * - External (0–25 mm): Analog 0,01 mm, Vernier 0,001 mm, Digital 0,001 mm (Mitutoyo green C-frame)
 * - Internal (25–50 mm): Analog 0,01 mm, Digital 0,001 mm (tubular spherical-tip internal barrel)
 * - Depth (0–25 mm): Analog 0,01 mm, Vernier 0,001 mm, Digital 0,001 mm (hardened T-bridge + inverted 25 <- 0 scale)
 *
 * Includes didactic toolbar, interactive 3x/5x/7x Optical Loupe with target reticle (analog),
 * working LCD ORIGIN/ZERO/HOLD/mm-in controls (digital), drag/wheel/keyboard interaction, and parallax.
 */

const CONFIG = {
  VIEW_W: 1120,
  VIEW_H: 460,
  AXIS_Y: 162,
  ANVIL_FACE_X: 196,
  GAP_PX_PER_MM: 6.4,
  SLEEVE_ZERO_X: 468,
  SLEEVE_PX_PER_MM: 7.4,
  SLEEVE_RADIUS: 44,
  THIMBLE_RADIUS: 54,
  KNURL_RADIUS: 60,
  RATCHET_RADIUS: 28,
} as const;

export function MicrometerCadView({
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
    startClientY: number;
    startRaw: number;
  } | null>(null);

  const [xrayMode, setXrayMode] = useState(true);
  const [hideReadout, setHideReadout] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [loupeZoom, setLoupeZoom] = useState<3 | 5 | 7>(5);

  const subtype = variant.subtype ?? 'external';
  const isDigital = variant.technology === 'digital';
  const isDepth = subtype === 'depth';
  const isInternal = subtype === 'internal';
  const hasVernier = !isDigital && (variant.vernierDivisions ?? 0) === 10;

  const stepMm = isDigital || hasVernier ? 0.001 : 0.01;
  const decimals = isDigital || hasVernier ? 3 : 2;

  const valueMM = Number(
    clamp(quantizeToResolution(state.rawValue, stepMm), variant.min, variant.max).toFixed(decimals)
  );
  const travelMm = clamp(valueMM - variant.min, 0, 25);

  // Parallax apparent shift on analog sleeve/thimble
  const parallaxMm = (() => {
    if (isDigital || Math.abs(state.parallaxAngleDeg) < 0.05) return 0;
    const engineDiff = reading.canonicalApparentValue - reading.canonicalTrueValue;
    if (Math.abs(engineDiff) > 1e-6) return engineDiff;
    return Math.tan((state.parallaxAngleDeg * Math.PI) / 180) * 0.02;
  })();

  const apparentTravelMm = clamp(travelMm + parallaxMm, 0, 25);

  // Exact reading decomposition (relative to 0..25 travel, then offset by variant.min for internal)
  const totalMicrons = Math.round(travelMm * 1000);
  const travelIntMm = Math.floor(totalMicrons / 1000);
  const displayIntMm = variant.min + travelIntMm; // 0..25 for external/depth, 25..50 for internal
  const remMicrons = totalMicrons - travelIntMm * 1000;
  const halfVisible = remMicrons >= 500;
  const afterHalfMicrons = halfVisible ? remMicrons - 500 : remMicrons;
  const thimbleDivExact = Math.floor(afterHalfMicrons / 10); // 0..49
  const vernierDigitExact = hasVernier ? afterHalfMicrons % 10 : 0; // 0..9

  // Continuous thimble phase (0..50) including parallax
  const revRemainder = ((apparentTravelMm % 0.5) + 0.5) % 0.5;
  const thimblePhase = revRemainder / 0.01;

  const showGuideHighlight = !hideAnswerHints && xrayMode && !isDigital;
  const effectiveHideReadout = hideAnswerHints || hideReadout;

  // Digital LCD formatted display value (respects power, hold, zeroOffset, and mm/in unit)
  const digitalActiveMm = state.isHeld && state.heldValue !== null ? state.heldValue : valueMM;
  const digitalDisplayMm = digitalActiveMm - state.zeroOffset;
  const isInchUnit = isDigital && state.unit === 'in';
  const digitalLcdText = !state.isPoweredOn
    ? 'OFF'
    : isInchUnit
      ? `${(digitalDisplayMm / MM_PER_INCH).toFixed(4)}"`
      : `${formatBrazilianNumber(digitalDisplayMm, 3)}`;

  const updateMicrometer = useCallback(
    (nextMM: number) => {
      const clamped = clamp(nextMM, variant.min, variant.max);
      const snapped = Number(quantizeToResolution(clamped, stepMm).toFixed(decimals));
      if (Math.abs(snapped - state.rawValue) > 1e-7) {
        onStateChange({ rawValue: snapped, coupledToWorkpiece: false });
      }
    },
    [variant.min, variant.max, stepMm, decimals, state.rawValue, onStateChange]
  );

  // Keyboard arrows (↑/→ increase, ↓/← decrease; Shift = ×10)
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
      const mult = e.shiftKey ? 10 : 1;
      if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
        e.preventDefault();
        updateMicrometer(valueMM + stepMm * mult);
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
        e.preventDefault();
        updateMicrometer(valueMM - stepMm * mult);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [valueMM, stepMm, updateMicrometer]);

  // Pointer drag on thimble/ratchet
  const handlePointerDown = (e: React.PointerEvent<SVGGElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startRaw: valueMM,
    };
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGGElement>) => {
    if (!dragRef.current || dragRef.current.pointerId !== e.pointerId) return;
    const dy = e.clientY - dragRef.current.startClientY;
    const dx = e.clientX - dragRef.current.startClientX;
    const horizSign = isDepth ? -1 : 1;
    const deltaMm = (-dy / 150) * 0.5 + (dx * horizSign) / 52;
    updateMicrometer(dragRef.current.startRaw + deltaMm);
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
    updateMicrometer(valueMM + dir * stepMm * mult);
  };

  const randomMeasure = () => {
    const steps = Math.floor(Math.random() * (24 / stepMm));
    updateMicrometer(variant.min + steps * stepMm);
  };

  // Digital button handlers
  const handleTogglePower = () => onStateChange({ isPoweredOn: !state.isPoweredOn });
  const handleToggleUnit = () => onStateChange({ unit: state.unit === 'mm' ? 'in' : 'mm' });
  const handleZeroAbs = () =>
    onStateChange({ zeroOffset: Math.abs(state.zeroOffset) > 1e-6 ? 0 : valueMM });
  const handleOrigin = () => onStateChange({ zeroOffset: 0 });
  const handleToggleHold = () =>
    onStateChange({
      isHeld: !state.isHeld,
      heldValue: !state.isHeld ? valueMM : null,
    });

  // Dynamic positions:
  // - External & Internal: thimble retracts RIGHT as travelMm increases (0 -> 25 mm)
  // - Depth (inverted scale): sleeve reads 25 (left) <- 0 (right); thimble advances LEFT as depth increases!
  const thimbleEdgeX = isDepth
    ? CONFIG.SLEEVE_ZERO_X + (25 - travelMm) * CONFIG.SLEEVE_PX_PER_MM
    : CONFIG.SLEEVE_ZERO_X + travelMm * CONFIG.SLEEVE_PX_PER_MM;

  const spindleFaceX = CONFIG.ANVIL_FACE_X + travelMm * CONFIG.GAP_PX_PER_MM;
  const depthRodTipX = 336 - travelMm * 6.8; // Rod extends leftward into blind pocket as depth increases

  const workpieceActualMm = clamp(workpiece.nominal + workpiece.baseDeviation, 1.5, 24.5);
  const workpieceWidthPx = workpieceActualMm * CONFIG.GAP_PX_PER_MM;

  // Precomputed sleeve ticks (handles normal 0..25, internal 25..50, and depth inverted 25..0!)
  const sleeveTicks = useMemo(() => {
    const list: Array<{
      travelVal: number;
      labelVal: number;
      x: number;
      isHalf: boolean;
      isMajor: boolean;
    }> = [];
    for (let i = 0; i <= 50; i += 1) {
      const tVal = i * 0.5;
      const x = isDepth
        ? CONFIG.SLEEVE_ZERO_X + (25 - tVal) * CONFIG.SLEEVE_PX_PER_MM
        : CONFIG.SLEEVE_ZERO_X + tVal * CONFIG.SLEEVE_PX_PER_MM;
      list.push({
        travelVal: tVal,
        labelVal: variant.min + tVal,
        x,
        isHalf: i % 2 === 1,
        isMajor: i % 10 === 0,
      });
    }
    return list;
  }, [isDepth, variant.min]);

  // Visible cylindrical thimble graduations (-11..+11 around datum line)
  const thimbleGraduations = useMemo(() => {
    const items: Array<{
      div: number;
      y: number;
      cosA: number;
      isMajor: boolean;
      isExactMatch: boolean;
    }> = [];
    const base = Math.round(thimblePhase);
    for (let offset = -11; offset <= 11; offset += 1) {
      const divFloat = base + offset;
      const diff = divFloat - thimblePhase;
      const angle = (diff / 50) * Math.PI * 2;
      if (Math.abs(angle) > Math.PI * 0.44) continue;
      const div = ((divFloat % 50) + 50) % 50;
      const y = CONFIG.AXIS_Y - Math.sin(angle) * (CONFIG.THIMBLE_RADIUS - 3);
      const cosA = Math.cos(angle);
      items.push({
        div,
        y,
        cosA,
        isMajor: div % 5 === 0,
        isExactMatch: div === thimbleDivExact,
      });
    }
    return items;
  }, [thimblePhase, thimbleDivExact]);

  const stepButtons =
    isDigital || hasVernier
      ? [
          { label: '-0,50 mm', delta: -0.5 },
          { label: '-0,01 mm', delta: -0.01 },
          { label: '-0,001 mm', delta: -0.001 },
          { label: '+0,001 mm', delta: 0.001 },
          { label: '+0,01 mm', delta: 0.01 },
          { label: '+0,50 mm', delta: 0.5 },
        ]
      : [
          { label: '-0,50 mm', delta: -0.5 },
          { label: '-0,01 mm', delta: -0.01 },
          { label: '+0,01 mm', delta: 0.01 },
          { label: '+0,50 mm', delta: 0.5 },
        ];

  const breakdownText = isDigital
    ? `${Math.abs(state.zeroOffset) > 1e-6 ? 'Modo INC (Relativo)' : 'Modo ABS (Origem)'}${state.isHeld ? ' • HOLD' : ''} • Resolução ${isInchUnit ? '0,00005"' : '0,001 mm'}`
    : hasVernier
      ? `Bainha${isDepth ? ' (Invertida)' : ''}: ${displayIntMm} mm${halfVisible ? ' + 0,50 mm' : ''} + Tambor: ${formatBrazilianNumber(thimbleDivExact * 0.01, 2)} mm + Nônio: ${formatBrazilianNumber(vernierDigitExact * 0.001, 3)} mm`
      : `Bainha${isDepth ? ' (Invertida)' : ''}: ${displayIntMm} mm + Meio-mm: ${halfVisible ? '0,50 mm' : '0,00 mm'} + Tambor: ${formatBrazilianNumber(thimbleDivExact * 0.01, 2)} mm`;

  // Optical Loupe geometry (3x / 5x / 7x)
  const loupePxPerMm = loupeZoom === 3 ? 26 : loupeZoom === 7 ? 48 : 36;
  const loupeEdgeX = 438;

  return (
    <div className="w-full space-y-3">
      {/* Didactic Readout & Controls Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-slate-700/80 bg-[#181B21] px-4 py-3 text-slate-100">
        <div className="flex flex-wrap items-baseline gap-3.5 rounded-sm border border-slate-700 bg-[#0B0D10] px-4 py-2">
          <span
            className="font-mono text-2xl font-bold tracking-wide text-[#38BDF8] tabular-nums"
            data-testid={`micrometer-${variant.id}-readout`}
          >
            {effectiveHideReadout
              ? isDigital || hasVernier
                ? '??,??? mm'
                : '??,?? mm'
              : isDigital && isInchUnit
                ? `${(digitalDisplayMm / MM_PER_INCH).toFixed(4)}"`
                : `${formatBrazilianNumber(isDigital ? digitalDisplayMm : valueMM, decimals)} mm`}
          </span>
          <span className="text-xs text-slate-400">
            {effectiveHideReadout
              ? 'Modo avaliação ativo — faça a leitura na bainha e no tambor'
              : breakdownText}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {stepButtons.map((btn) => (
            <button
              key={btn.label}
              type="button"
              onClick={() => updateMicrometer(valueMM + btn.delta)}
              className="rounded-sm border border-slate-700 bg-[#232832] px-2.5 py-1.5 font-mono text-xs font-semibold text-slate-100 transition-colors hover:border-[#38BDF8] hover:bg-[#2E3542]"
            >
              {btn.label}
            </button>
          ))}

          {!isDigital && (
            <button
              type="button"
              onClick={() => onStateChange({ magnifierOpen: !state.magnifierOpen })}
              aria-pressed={state.magnifierOpen}
              className={`rounded-sm border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                state.magnifierOpen
                  ? 'border-[#D95D00] bg-[#D95D00] text-white'
                  : 'border-slate-700 bg-[#232832] text-slate-200 hover:border-[#D95D00]'
              }`}
            >
              {state.magnifierOpen ? '🔍 Lupa Óptica: ON' : '🔍 Lupa Óptica'}
            </button>
          )}

          {isDigital && (
            <>
              <button
                type="button"
                onClick={handleToggleUnit}
                className="rounded-sm border border-slate-700 bg-[#232832] px-2.5 py-1.5 font-mono text-xs font-semibold text-slate-100 hover:border-[#38BDF8]"
              >
                mm / in
              </button>
              <button
                type="button"
                onClick={handleZeroAbs}
                className="rounded-sm border border-emerald-600/70 bg-emerald-950/60 px-2.5 py-1.5 font-mono text-xs font-semibold text-emerald-300 hover:bg-emerald-900/70"
              >
                ZERO/ABS
              </button>
              <button
                type="button"
                onClick={handleOrigin}
                className="rounded-sm border border-slate-700 bg-[#232832] px-2.5 py-1.5 font-mono text-xs font-semibold text-slate-200 hover:border-[#38BDF8]"
              >
                ORIGIN
              </button>
              <button
                type="button"
                onClick={handleToggleHold}
                aria-pressed={state.isHeld}
                className={`rounded-sm border px-2.5 py-1.5 font-mono text-xs font-semibold ${
                  state.isHeld
                    ? 'border-[#F59E0B] bg-[#F59E0B] text-[#111827]'
                    : 'border-slate-700 bg-[#232832] text-slate-200 hover:border-[#F59E0B]'
                }`}
              >
                HOLD
              </button>
            </>
          )}

          {!hideAnswerHints && !isDigital && (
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

      {/* SolidWorks-Faithful Micrometer Viewport */}
      <div className="w-full overflow-x-auto rounded-sm border border-slate-700/80 bg-gradient-to-b from-[#EDF0F4] via-[#F6F8FB] to-[#E3E7EE] px-3 py-5 select-none">
        <svg
          viewBox={`0 0 ${CONFIG.VIEW_W} ${CONFIG.VIEW_H}`}
          onWheel={handleWheel}
          className="mx-auto block h-auto min-w-[820px] w-full max-w-[1160px]"
          role="img"
          aria-label={`Simulador de Micrômetro ${variant.label} modelado com geometria CAD`}
        >
          <defs>
            <linearGradient id={`mic-frame-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#89b098" />
              <stop offset="30%" stopColor="#658c75" />
              <stop offset="68%" stopColor="#4c705b" />
              <stop offset="100%" stopColor="#355241" />
            </linearGradient>

            <linearGradient id={`mic-recess-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#436351" />
              <stop offset="50%" stopColor="#5c826b" />
              <stop offset="100%" stopColor="#385444" />
            </linearGradient>

            <linearGradient id={`mic-boss-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#94baa3" />
              <stop offset="22%" stopColor="#6f977f" />
              <stop offset="58%" stopColor="#527762" />
              <stop offset="100%" stopColor="#324c3d" />
            </linearGradient>

            <linearGradient id={`mic-chrome-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#b8c0ca" />
              <stop offset="16%" stopColor="#f3f6f9" />
              <stop offset="38%" stopColor="#e5e9ef" />
              <stop offset="68%" stopColor="#cfd6df" />
              <stop offset="88%" stopColor="#9aa3ae" />
              <stop offset="100%" stopColor="#727c88" />
            </linearGradient>

            <linearGradient id={`mic-bevel-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#adb5bf" />
              <stop offset="20%" stopColor="#eef2f6" />
              <stop offset="55%" stopColor="#d4dbe3" />
              <stop offset="85%" stopColor="#959fa9" />
              <stop offset="100%" stopColor="#6c7682" />
            </linearGradient>

            <linearGradient id={`mic-spindle-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#9ca4ae" />
              <stop offset="25%" stopColor="#eef2f6" />
              <stop offset="60%" stopColor="#c4ccd6" />
              <stop offset="100%" stopColor="#697380" />
            </linearGradient>

            <pattern id={`mic-heavy-knurl-${uid}`} width="7" height="7" patternUnits="userSpaceOnUse">
              <rect width="7" height="7" fill="#3b4149" />
              <path d="M 0,0 L 7,7 M 7,0 L 0,7" stroke="#181b20" strokeWidth="1.4" />
              <path d="M 3.5,0 L 7,3.5 M 0,3.5 L 3.5,7" stroke="#858e99" strokeWidth="0.7" opacity="0.65" />
            </pattern>

            <linearGradient id={`mic-knurl-shade-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#000000" stopOpacity="0.42" />
              <stop offset="22%" stopColor="#ffffff" stopOpacity="0.22" />
              <stop offset="55%" stopColor="#000000" stopOpacity="0.06" />
              <stop offset="86%" stopColor="#000000" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#000000" stopOpacity="0.65" />
            </linearGradient>

            <pattern id={`mic-ratchet-ribs-${uid}`} width="12" height="5" patternUnits="userSpaceOnUse">
              <rect width="12" height="5" fill="#464d56" />
              <line x1="0" y1="1.5" x2="12" y2="1.5" stroke="#d1d7df" strokeWidth="1.2" />
              <line x1="0" y1="4" x2="12" y2="4" stroke="#16191d" strokeWidth="1.2" />
            </pattern>

            <linearGradient id={`mic-brass-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#e2c868" />
              <stop offset="48%" stopColor="#c9aa42" />
              <stop offset="100%" stopColor="#947820" />
            </linearGradient>

            <linearGradient id={`mic-lcd-bg-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#c6d3be" />
              <stop offset="100%" stopColor="#b0c0a7" />
            </linearGradient>

            <filter id={`mic-shadow-${uid}`} x="-8%" y="-8%" width="118%" height="124%">
              <feDropShadow dx="2" dy="7" stdDeviation="5" floodColor="#1e293b" floodOpacity="0.24" />
            </filter>

            <clipPath id={`mic-sleeve-clip-${uid}`}>
              <rect
                x={424}
                y={CONFIG.AXIS_Y - CONFIG.SLEEVE_RADIUS}
                width={Math.max(0, thimbleEdgeX - 424)}
                height={CONFIG.SLEEVE_RADIUS * 2}
              />
            </clipPath>
          </defs>

          <ellipse cx={520} cy={438} rx={450} ry={11} fill="#1e293b" opacity={0.12} />

          {/* ================= SUBTIPO 1: MICRÔMETRO EXTERNO (ARCO VERDE MITUTOYO) ================= */}
          {subtype === 'external' && (
            <>
              {state.coupledToWorkpiece && (
                <g aria-label="Peça virtual acoplada entre o batente e o fuso">
                  <rect
                    x={CONFIG.ANVIL_FACE_X}
                    y={CONFIG.AXIS_Y - 46}
                    width={Math.max(10, workpieceWidthPx)}
                    height={92}
                    rx={2}
                    fill={`url(#mic-brass-${uid})`}
                    stroke="#7c6318"
                    strokeWidth={1.3}
                  />
                  <text
                    x={CONFIG.ANVIL_FACE_X + Math.max(10, workpieceWidthPx) / 2}
                    y={CONFIG.AXIS_Y + 4}
                    textAnchor="middle"
                    fontSize="10"
                    fontFamily="Consolas, monospace"
                    fontWeight="700"
                    fill="#292107"
                  >
                    {workpiece.name}
                  </text>
                </g>
              )}

              <g id="anvil-and-spindle">
                <rect
                  x={168}
                  y={CONFIG.AXIS_Y - 17}
                  width={CONFIG.ANVIL_FACE_X - 168}
                  height={34}
                  rx={1.5}
                  fill={`url(#mic-spindle-${uid})`}
                  stroke="#475569"
                  strokeWidth={1}
                />
                <rect x={CONFIG.ANVIL_FACE_X - 4} y={CONFIG.AXIS_Y - 17} width={4} height={34} fill="#64748b" />

                <rect
                  x={spindleFaceX}
                  y={CONFIG.AXIS_Y - 17}
                  width={Math.max(6, 392 - spindleFaceX)}
                  height={34}
                  rx={1.5}
                  fill={`url(#mic-spindle-${uid})`}
                  stroke="#475569"
                  strokeWidth={1}
                />
                <rect x={spindleFaceX} y={CONFIG.AXIS_Y - 17} width={4} height={34} fill="#64748b" />
              </g>

              <g id="micrometer-frame" filter={`url(#mic-shadow-${uid})`}>
                <path
                  d="
                    M 86,182
                    C 66,248 76,348 142,402
                    C 202,448 308,448 368,396
                    C 424,346 436,268 432,202
                    L 354,202
                    C 356,262 346,316 306,344
                    C 264,372 204,372 168,338
                    C 132,304 128,248 138,182
                    Z
                  "
                  fill={`url(#mic-frame-${uid})`}
                  stroke="#243a2e"
                  strokeWidth={1.6}
                />
                <path
                  d="
                    M 102,216
                    C 90,268 104,342 154,382
                    C 204,420 294,420 344,378
                    C 388,340 404,282 404,224
                    L 378,224
                    C 378,274 364,322 326,352
                    C 282,386 206,386 164,352
                    C 126,320 116,266 122,216
                    Z
                  "
                  fill={`url(#mic-recess-${uid})`}
                  stroke="#2d4738"
                  strokeWidth={1.2}
                />
                <rect x={198} y={366} width={108} height={34} rx={17} fill="#1b1f24" stroke="#3b434d" strokeWidth={1.3} />
                <text x={252} y={381} textAnchor="middle" fontSize="11" fontFamily="'Arial Black', Impact, sans-serif" fill="#e2e8f0" letterSpacing="0.8">
                  MetroLab
                </text>
                <text x={252} y={394} textAnchor="middle" fontSize="8.5" fontFamily="Consolas, monospace" fontWeight="700" fill="#94a3b8">
                  {isDigital || hasVernier ? '0–25 mm • 0,001' : '0–25 mm • 0,01'}
                </text>

                <rect x={84} y={CONFIG.AXIS_Y - 32} width={88} height={64} rx={10} fill={`url(#mic-boss-${uid})`} stroke="#243a2e" strokeWidth={1.4} />
                <ellipse cx={94} cy={CONFIG.AXIS_Y} rx={10} ry={30} fill="#5d846d" stroke="#243a2e" strokeWidth={1.1} />

                <rect x={348} y={CONFIG.AXIS_Y - 50} width={80} height={100} rx={12} fill={`url(#mic-boss-${uid})`} stroke="#243a2e" strokeWidth={1.5} />
                <ellipse cx={364} cy={CONFIG.AXIS_Y} rx={15} ry={48} fill="#5b826b" stroke="#243a2e" strokeWidth={1.2} />
                <circle cx={364} cy={CONFIG.AXIS_Y} r={15} fill="#64748b" stroke="#243a2e" strokeWidth={1} />
              </g>
            </>
          )}

          {/* ================= SUBTIPO 2: MICRÔMETRO INTERNO TUBULAR (25–50 mm) ================= */}
          {isInternal && (
            <g id="internal-micrometer-body" filter={`url(#mic-shadow-${uid})`}>
              {/* Parede esquerda do furo em corte (anel padrão de referência) */}
              <rect x={46} y={76} width={44} height={220} rx={2} fill="#334155" stroke="#1e293b" strokeWidth={1.3} />
              <rect x={90} y={76} width={14} height={220} fill="#64748b" />
              <text x={68} y={316} textAnchor="middle" fontSize="9.5" fontFamily="Consolas, monospace" fontWeight="700" fill="#334155">
                FURO Ø {formatBrazilianNumber(valueMM, decimals)} mm
              </text>

              {/* Ponta esférica esquerda de metal duro encostada na parede do furo */}
              <path
                d={`M 104,${CONFIG.AXIS_Y} Q 104,${CONFIG.AXIS_Y - 14} 122,${CONFIG.AXIS_Y - 14} L 154,${CONFIG.AXIS_Y - 14} L 154,${CONFIG.AXIS_Y + 14} L 122,${CONFIG.AXIS_Y + 14} Q 104,${CONFIG.AXIS_Y + 14} 104,${CONFIG.AXIS_Y} Z`}
                fill={`url(#mic-spindle-${uid})`}
                stroke="#475569"
                strokeWidth={1.1}
              />

              {/* Haste tubular de extensão fixa (25 mm) com luva térmica verde Mitutoyo */}
              <rect x={154} y={CONFIG.AXIS_Y - 24} width={92} height={48} rx={4} fill={`url(#mic-chrome-${uid})`} stroke="#475569" strokeWidth={1.1} />
              <rect x={246} y={CONFIG.AXIS_Y - 38} width={180} height={76} rx={6} fill={`url(#mic-boss-${uid})`} stroke="#243a2e" strokeWidth={1.4} />
              <rect x={274} y={CONFIG.AXIS_Y - 15} width={124} height={30} rx={15} fill="#1b1f24" stroke="#3b434d" strokeWidth={1.1} />
              <text x={336} y={CONFIG.AXIS_Y - 1} textAnchor="middle" fontSize="10" fontFamily="'Arial Black', Impact, sans-serif" fill="#e2e8f0">
                MetroLab INT
              </text>
              <text x={336} y={CONFIG.AXIS_Y + 10} textAnchor="middle" fontSize="8" fontFamily="Consolas, monospace" fontWeight="700" fill="#94a3b8">
                25–50 mm • {isDigital ? '0,001' : '0,01'}
              </text>
            </g>
          )}

          {/* ================= SUBTIPO 3: MICRÔMETRO DE PROFUNDIDADE (PONTE EM T + ESCALA INVERTIDA) ================= */}
          {isDepth && (
            <g id="depth-micrometer-body" filter={`url(#mic-shadow-${uid})`}>
              {/* Bloco escalonado em corte sendo medido */}
              <path
                d="M 74,44 L 336,44 L 336,120 L 146,120 L 146,204 L 336,204 L 336,332 L 74,332 Z"
                fill={`url(#mic-brass-${uid})`}
                stroke="#7c6318"
                strokeWidth={1.4}
              />
              <text x={110} y={294} textAnchor="middle" fontSize="9.5" fontFamily="Consolas, monospace" fontWeight="700" fill="#292107">
                COTA DE FUNDO
              </text>

              {/* Haste de profundidade cilíndrica avançando para a esquerda no rebaixo */}
              <rect
                x={depthRodTipX}
                y={CONFIG.AXIS_Y - 8}
                width={Math.max(12, 370 - depthRodTipX)}
                height={16}
                rx={1}
                fill={`url(#mic-spindle-${uid})`}
                stroke="#475569"
                strokeWidth={1}
              />
              <rect x={depthRodTipX} y={CONFIG.AXIS_Y - 8} width={4} height={16} fill="#334155" />

              {/* Ponte temperada e retificada em T apoiada na face de referência (x = 336..384) */}
              <rect x={336} y={34} width={48} height={298} rx={4} fill={`url(#mic-chrome-${uid})`} stroke="#334155" strokeWidth={1.5} />
              <line x1={338} y1={36} x2={338} y2={330} stroke="#ffffff" strokeWidth={2} opacity={0.8} />
              {/* Colar verde de transição ponte → bainha */}
              <rect x={384} y={CONFIG.AXIS_Y - 48} width={42} height={96} rx={6} fill={`url(#mic-boss-${uid})`} stroke="#243a2e" strokeWidth={1.4} />

              {/* Selo didático de escala invertida */}
              <rect x={442} y={54} width={224} height={24} rx={3} fill="#181b21" stroke="#f59e0b" strokeWidth={1} />
              <text x={554} y={70} textAnchor="middle" fontSize="10" fontFamily="Consolas, monospace" fontWeight="700" fill="#fbbf24">
                ⚠ ESCALA INVERTIDA (25 ← 0 mm)
              </text>
            </g>
          )}

          {/* ================= CAMADA 4: BAINHA CROMO-ACETINADA (ESCALA FIXA) ================= */}
          <g id="micrometer-sleeve">
            <rect
              x={424}
              y={CONFIG.AXIS_Y - CONFIG.SLEEVE_RADIUS}
              width={254}
              height={CONFIG.SLEEVE_RADIUS * 2}
              fill={`url(#mic-chrome-${uid})`}
              stroke="#64748b"
              strokeWidth={1}
            />

            {!isDigital && (
              <g clipPath={`url(#mic-sleeve-clip-${uid})`}>
                <line x1={448} y1={CONFIG.AXIS_Y} x2={676} y2={CONFIG.AXIS_Y} stroke="#0f172a" strokeWidth={1.5} />

                {/* 10 linhas horizontais do nônio 0,001 mm */}
                {hasVernier &&
                  Array.from({ length: 10 }, (_, idx) => {
                    const vy = CONFIG.AXIS_Y - 12 - idx * 3.1;
                    const isVernierMatch = showGuideHighlight && idx === vernierDigitExact;
                    return (
                      <g key={`sv-${idx}`}>
                        <line
                          x1={448}
                          y1={vy}
                          x2={676}
                          y2={vy}
                          stroke={isVernierMatch ? '#059669' : '#334155'}
                          strokeWidth={isVernierMatch ? 1.6 : 0.65}
                          opacity={isVernierMatch ? 1 : 0.75}
                        />
                        {idx % 2 === 0 && (
                          <text
                            x={443}
                            y={vy + 2.5}
                            textAnchor="end"
                            fontSize="7"
                            fontFamily="Consolas, monospace"
                            fontWeight="700"
                            fill={isVernierMatch ? '#059669' : '#334155'}
                          >
                            {idx}
                          </text>
                        )}
                      </g>
                    );
                  })}

                {/* Graduações da bainha: mm inteiros ACIMA, 0,50 mm ABAIXO */}
                {sleeveTicks.map((t) => {
                  const isIntH = showGuideHighlight && !t.isHalf && t.travelVal === travelIntMm;
                  const isHalfH =
                    showGuideHighlight &&
                    halfVisible &&
                    t.isHalf &&
                    Math.abs(t.travelVal - (travelIntMm + 0.5)) < 1e-6;
                  const stroke = isIntH ? '#ea580c' : isHalfH ? '#d97706' : '#0f172a';
                  const sw = isIntH || isHalfH ? 2.4 : t.isMajor ? 1.5 : 1.05;

                  if (!t.isHalf) {
                    return (
                      <g key={`s-int-${t.travelVal}`}>
                        <line
                          x1={t.x}
                          y1={CONFIG.AXIS_Y}
                          x2={t.x}
                          y2={CONFIG.AXIS_Y - (t.isMajor ? 19 : 12)}
                          stroke={stroke}
                          strokeWidth={sw}
                        />
                        {t.isMajor && (
                          <text
                            x={t.x}
                            y={CONFIG.AXIS_Y - 23}
                            textAnchor="middle"
                            fontSize="11"
                            fontFamily="'Arial Narrow', 'Segoe UI', sans-serif"
                            fontWeight="700"
                            fill={isIntH ? '#ea580c' : '#0f172a'}
                          >
                            {t.labelVal}
                          </text>
                        )}
                      </g>
                    );
                  }

                  return (
                    <line
                      key={`s-half-${t.travelVal}`}
                      x1={t.x}
                      y1={CONFIG.AXIS_Y}
                      x2={t.x}
                      y2={CONFIG.AXIS_Y + 12}
                      stroke={stroke}
                      strokeWidth={sw}
                    />
                  );
                })}
              </g>
            )}
          </g>

          {/* ================= CAMADA 5: TAMBOR GIRATÓRIO + RECARTILHADO + CATRACA ================= */}
          <g
            id="micrometer-thimble"
            transform={`translate(${isDigital ? 635 : thimbleEdgeX}, 0)`}
            filter={`url(#mic-shadow-${uid})`}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            style={{ cursor: isDragging ? 'grabbing' : 'ns-resize' }}
          >
            {/* Cone chanfrado frontal */}
            <polygon
              points={`
                0,${CONFIG.AXIS_Y - CONFIG.SLEEVE_RADIUS}
                46,${CONFIG.AXIS_Y - CONFIG.THIMBLE_RADIUS}
                46,${CONFIG.AXIS_Y + CONFIG.THIMBLE_RADIUS}
                0,${CONFIG.AXIS_Y + CONFIG.SLEEVE_RADIUS}
              `}
              fill={`url(#mic-bevel-${uid})`}
              stroke="#475569"
              strokeWidth={1.1}
            />

            {/* Corpo cilíndrico liso do tambor */}
            <rect
              x={46}
              y={CONFIG.AXIS_Y - CONFIG.THIMBLE_RADIUS}
              width={112}
              height={CONFIG.THIMBLE_RADIUS * 2}
              fill={`url(#mic-chrome-${uid})`}
              stroke="#475569"
              strokeWidth={1.1}
            />

            {/* Graduações cilíndricas giratórias (0..49) */}
            <g id="thimble-scale-ticks">
              {thimbleGraduations.map((g) => {
                const isMatch = showGuideHighlight && g.isExactMatch;
                const tickLen = g.isMajor ? 28 : 17;
                const opacity = clamp(0.2 + g.cosA * 0.85, 0.2, 1);
                return (
                  <g key={`th-${g.div}`} opacity={opacity}>
                    <line
                      x1={0}
                      y1={g.y}
                      x2={tickLen}
                      y2={g.y}
                      stroke={isMatch ? '#059669' : '#0f172a'}
                      strokeWidth={isMatch ? 2.6 : g.isMajor ? 1.5 : 0.95}
                    />
                    {g.isMajor && g.cosA > 0.32 && (
                      <text
                        x={60}
                        y={g.y + 4}
                        textAnchor="middle"
                        fontSize={12.5 * (0.75 + 0.25 * g.cosA)}
                        fontFamily="'Arial Narrow', 'Segoe UI', sans-serif"
                        fontWeight="700"
                        fill={isMatch ? '#059669' : '#0f172a'}
                      >
                        {g.div}
                      </text>
                    )}
                  </g>
                );
              })}
            </g>

            {/* Corpo recartilhado escuro pesado */}
            <rect
              x={158}
              y={CONFIG.AXIS_Y - CONFIG.KNURL_RADIUS}
              width={160}
              height={CONFIG.KNURL_RADIUS * 2}
              rx={5}
              fill={`url(#mic-heavy-knurl-${uid})`}
              stroke="#1e242b"
              strokeWidth={1.3}
            />
            <rect
              x={158}
              y={CONFIG.AXIS_Y - CONFIG.KNURL_RADIUS}
              width={160}
              height={CONFIG.KNURL_RADIUS * 2}
              rx={5}
              fill={`url(#mic-knurl-shade-${uid})`}
              pointerEvents="none"
            />

            {/* Catraca de fricção estriada (ou ponta esférica direita no micrômetro interno) */}
            {isInternal ? (
              <path
                d={`M 318,${CONFIG.AXIS_Y - 14} L 352,${CONFIG.AXIS_Y - 14} Q 370,${CONFIG.AXIS_Y - 14} 370,${CONFIG.AXIS_Y} Q 370,${CONFIG.AXIS_Y + 14} 352,${CONFIG.AXIS_Y + 14} L 318,${CONFIG.AXIS_Y + 14} Z`}
                fill={`url(#mic-spindle-${uid})`}
                stroke="#475569"
                strokeWidth={1.1}
              />
            ) : (
              <>
                <rect
                  x={318}
                  y={CONFIG.AXIS_Y - CONFIG.RATCHET_RADIUS}
                  width={54}
                  height={CONFIG.RATCHET_RADIUS * 2}
                  rx={4}
                  fill={`url(#mic-ratchet-ribs-${uid})`}
                  stroke="#1e242b"
                  strokeWidth={1.2}
                />
                <rect
                  x={318}
                  y={CONFIG.AXIS_Y - CONFIG.RATCHET_RADIUS}
                  width={54}
                  height={CONFIG.RATCHET_RADIUS * 2}
                  rx={4}
                  fill={`url(#mic-knurl-shade-${uid})`}
                  pointerEvents="none"
                />
              </>
            )}
          </g>

          {/* ================= MÓDULO LCD DIGITAL (PARA VARIANTES DIGITAIS 0,001 mm) ================= */}
          {isDigital && (
            <g id="micrometer-digital-module" filter={`url(#mic-shadow-${uid})`}>
              {/* Carcaça industrial do visor LCD montada sobre a bainha */}
              <rect x={422} y={96} width={226} height={134} rx={10} fill="#1f242c" stroke="#0f1318" strokeWidth={1.6} />
              <rect x={428} y={102} width={214} height={122} rx={7} fill="#2a313b" stroke="#475569" strokeWidth={0.9} />

              {/* Tela LCD reflexiva de alto contraste */}
              <rect x={440} y={114} width={190} height={58} rx={4} fill={`url(#mic-lcd-bg-${uid})`} stroke="#3b434d" strokeWidth={1.2} />
              {state.isPoweredOn && (
                <>
                  <text x={448} y={127} fontSize="8.5" fontFamily="Consolas, monospace" fontWeight="700" fill="#1e293b">
                    {Math.abs(state.zeroOffset) > 1e-6 ? 'INC' : 'ABS'}
                    {state.isHeld ? '  HOLD' : ''}
                  </text>
                  <text x={622} y={127} textAnchor="end" fontSize="8.5" fontFamily="Consolas, monospace" fontWeight="700" fill="#1e293b">
                    {isInchUnit ? 'in' : 'mm'}
                  </text>
                </>
              )}
              <text
                x={620}
                y={162}
                textAnchor="end"
                fontSize="31"
                fontFamily="Consolas, monospace"
                fontWeight="700"
                fill={state.isPoweredOn ? '#0f172a' : '#64748b'}
              >
                {effectiveHideReadout && state.isPoweredOn ? '---.---' : digitalLcdText}
              </text>

              {/* Botões físicos interativos no módulo LCD */}
              {[
                { label: 'ORIGIN', x: 440, w: 42, fill: '#334155', onClick: handleOrigin },
                { label: 'ZERO', x: 488, w: 42, fill: '#15803d', onClick: handleZeroAbs },
                { label: 'HOLD', x: 536, w: 42, fill: '#b45309', onClick: handleToggleHold },
                { label: 'ON/OFF', x: 584, w: 46, fill: '#991b1b', onClick: handleTogglePower },
              ].map((btn) => (
                <g
                  key={btn.label}
                  onClick={(e) => {
                    e.stopPropagation();
                    btn.onClick();
                  }}
                  style={{ cursor: 'pointer' }}
                >
                  <rect x={btn.x} y={184} width={btn.w} height={26} rx={4} fill={btn.fill} stroke="#0f172a" strokeWidth={1} />
                  <text x={btn.x + btn.w / 2} y={200} textAnchor="middle" fontSize="8" fontFamily="Consolas, monospace" fontWeight="700" fill="#f8fafc">
                    {btn.label}
                  </text>
                </g>
              ))}
            </g>
          )}

          {/* Optical Target Reticle over Sleeve-Thimble junction when Loupe is active (Analog) */}
          {!isDigital && state.magnifierOpen && (
            <g pointerEvents="none" aria-hidden="true">
              <circle
                cx={thimbleEdgeX}
                cy={CONFIG.AXIS_Y}
                r={52}
                fill="#D95D00"
                fillOpacity={0.07}
                stroke="#D95D00"
                strokeWidth={2.4}
              />
              <circle
                cx={thimbleEdgeX}
                cy={CONFIG.AXIS_Y}
                r={59}
                fill="none"
                stroke="#D95D00"
                strokeWidth={1.3}
                strokeDasharray="5 4"
                opacity={0.75}
              />
              <line
                x1={thimbleEdgeX}
                y1={CONFIG.AXIS_Y + 59}
                x2={thimbleEdgeX}
                y2={CONFIG.VIEW_H - 8}
                stroke="#D95D00"
                strokeWidth={1.6}
                strokeDasharray="4 4"
                opacity={0.7}
              />
            </g>
          )}
        </svg>
      </div>

      {/* Dedicated Full-Width Optical Loupe Panel (Analog variants, outside horizontal scroll) */}
      {!isDigital && state.magnifierOpen && (
        <div className="mx-auto w-full max-w-[880px]">
          <div className="overflow-hidden rounded-sm border-2 border-[#D95D00] bg-[#0B0F14] shadow-xl">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-3 py-1.5 font-mono text-[11px] font-bold uppercase tracking-wider">
              <span className="text-slate-100">
                🔍 Lupa Óptica • Ampliação {loupeZoom},0× ({isDepth ? 'Escala Invertida 25 ← 0' : isInternal ? 'Interno 25–50 mm' : 'Bainha + Tambor'} {hasVernier ? '+ Nônio 0,001 mm' : '0,01 mm'})
              </span>
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1 rounded-sm border border-slate-700 bg-slate-900 p-0.5">
                  {([3, 5, 7] as const).map((z) => (
                    <button
                      key={z}
                      type="button"
                      onClick={() => setLoupeZoom(z)}
                      className={`rounded-sm px-1.5 py-0.5 text-[10px] font-bold transition-colors ${
                        loupeZoom === z
                          ? 'bg-[#D95D00] text-white'
                          : 'text-slate-400 hover:text-slate-100'
                      }`}
                    >
                      {z}×
                    </button>
                  ))}
                </div>
                <span className="text-[#10B981]">
                  {hideAnswerHints
                    ? Math.abs(state.parallaxAngleDeg) > 0
                      ? `Paralaxe: ${state.parallaxAngleDeg > 0 ? '+' : ''}${state.parallaxAngleDeg}°`
                      : 'Inspeção de Leitura'
                    : hasVernier
                      ? `Bainha: ${displayIntMm}${halfVisible ? ',5' : ',0'} • Tambor: ${thimbleDivExact} • Nônio: ${vernierDigitExact}`
                      : `Bainha: ${displayIntMm}${halfVisible ? ',5' : ',0'} • Tambor: ${thimbleDivExact}`}
                </span>
              </div>
            </div>

            <svg
              viewBox="0 0 740 184"
              className="block h-auto w-full bg-[#F8FAFC]"
              role="img"
              aria-label="Lupa óptica ampliada da bainha e do tambor do micrômetro"
            >
              <defs>
                <linearGradient id={`loupe-mic-chrome-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
                  <stop offset="0%" stopColor="#cfd6df" />
                  <stop offset="20%" stopColor="#f3f6f9" />
                  <stop offset="55%" stopColor="#e5e9ef" />
                  <stop offset="100%" stopColor="#b0b8c3" />
                </linearGradient>
                <linearGradient id={`loupe-mic-bevel-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
                  <stop offset="0%" stopColor="#b9c1cb" />
                  <stop offset="25%" stopColor="#eef2f6" />
                  <stop offset="70%" stopColor="#d4dbe3" />
                  <stop offset="100%" stopColor="#9aa3ae" />
                </linearGradient>
              </defs>

              <rect x={0} y={0} width={loupeEdgeX} height={184} fill={`url(#loupe-mic-chrome-${uid})`} />
              <rect x={loupeEdgeX} y={0} width={740 - loupeEdgeX} height={184} fill={`url(#loupe-mic-bevel-${uid})`} />
              <line x1={loupeEdgeX} y1={0} x2={loupeEdgeX} y2={184} stroke="#334155" strokeWidth={2.2} />
              <line x1={0} y1={96} x2={loupeEdgeX} y2={96} stroke="#0f172a" strokeWidth={2.4} />

              {hasVernier &&
                Array.from({ length: 10 }, (_, idx) => {
                  const vy = 84 - idx * 8;
                  const isMatch = showGuideHighlight && idx === vernierDigitExact;
                  return (
                    <g key={`lv-line-${idx}`}>
                      <line
                        x1={34}
                        y1={vy}
                        x2={loupeEdgeX}
                        y2={vy}
                        stroke={isMatch ? '#059669' : '#475569'}
                        strokeWidth={isMatch ? 2.4 : 0.95}
                      />
                      <text
                        x={26}
                        y={vy + 3}
                        textAnchor="end"
                        fontSize="9.5"
                        fontFamily="Consolas, monospace"
                        fontWeight="700"
                        fill={isMatch ? '#059669' : '#334155'}
                      >
                        {idx}
                      </text>
                    </g>
                  );
                })}

              {/* Traços da bainha ampliados (suporta normal 0..25, interno 25..50 e profundidade invertida 25 <- 0) */}
              {sleeveTicks.map((t) => {
                const lx = isDepth
                  ? loupeEdgeX - (t.travelVal - apparentTravelMm) * loupePxPerMm
                  : loupeEdgeX - (apparentTravelMm - t.travelVal) * loupePxPerMm;
                if (lx < 40 || lx > loupeEdgeX - 1) return null;
                const isIntH = showGuideHighlight && !t.isHalf && t.travelVal === travelIntMm;
                const isHalfH =
                  showGuideHighlight &&
                  halfVisible &&
                  t.isHalf &&
                  Math.abs(t.travelVal - (travelIntMm + 0.5)) < 1e-6;
                const stroke = isIntH ? '#ea580c' : isHalfH ? '#d97706' : '#0f172a';
                const sw = isIntH || isHalfH ? 3.4 : t.isMajor ? 2.3 : 1.5;

                if (!t.isHalf) {
                  return (
                    <g key={`lm-i-${t.travelVal}`}>
                      <line
                        x1={lx}
                        y1={96}
                        x2={lx}
                        y2={t.isMajor ? 54 : 67}
                        stroke={stroke}
                        strokeWidth={sw}
                      />
                      {t.isMajor && (
                        <text
                          x={lx}
                          y={44}
                          textAnchor="middle"
                          fontSize="14.5"
                          fontFamily="'Arial Narrow', 'Segoe UI', sans-serif"
                          fontWeight="700"
                          fill={isIntH ? '#ea580c' : '#0f172a'}
                        >
                          {t.labelVal}
                        </text>
                      )}
                    </g>
                  );
                }

                return (
                  <line
                    key={`lm-h-${t.travelVal}`}
                    x1={lx}
                    y1={96}
                    x2={lx}
                    y2={128}
                    stroke={stroke}
                    strokeWidth={sw}
                  />
                );
              })}

              {/* Traços do tambor ampliados */}
              {(() => {
                const base = Math.round(thimblePhase);
                const pxPerDiv = loupeZoom === 3 ? 11.5 : loupeZoom === 7 ? 19.5 : 15;
                return Array.from({ length: 17 }, (_, k) => {
                  const divFloat = base + (k - 8);
                  const diff = divFloat - thimblePhase;
                  const ly = 96 - diff * pxPerDiv;
                  if (ly < 8 || ly > 176) return null;
                  const div = ((divFloat % 50) + 50) % 50;
                  const isMajor = div % 5 === 0;
                  const isMatch = showGuideHighlight && div === thimbleDivExact;
                  return (
                    <g key={`lt-${divFloat}`}>
                      <line
                        x1={loupeEdgeX}
                        y1={ly}
                        x2={loupeEdgeX + (isMajor ? 62 : 38)}
                        y2={ly}
                        stroke={isMatch ? '#059669' : '#0f172a'}
                        strokeWidth={isMatch ? 3.4 : isMajor ? 2.2 : 1.35}
                      />
                      {isMajor && (
                        <text
                          x={loupeEdgeX + 80}
                          y={ly + 5}
                          fontSize="15.5"
                          fontFamily="'Arial Narrow', 'Segoe UI', sans-serif"
                          fontWeight="700"
                          fill={isMatch ? '#059669' : '#0f172a'}
                        >
                          {div}
                        </text>
                      )}
                    </g>
                  );
                });
              })()}
            </svg>
          </div>
        </div>
      )}

      {/* Subtle Interaction Hint */}
      <p className="text-center text-[11px] text-[var(--lab-ink-subtle)]">
        Arraste o tambor recartilhado para cima/baixo para girar, role o scroll, use os botões de passo ou as
        setas <kbd className="rounded border border-[var(--lab-border)] px-1 font-mono">↑</kbd>{' '}
        <kbd className="rounded border border-[var(--lab-border)] px-1 font-mono">↓</kbd> do
        teclado (segure <kbd className="rounded border border-[var(--lab-border)] px-1 font-mono">Shift</kbd> para passo ×10).
      </p>
    </div>
  );
}
