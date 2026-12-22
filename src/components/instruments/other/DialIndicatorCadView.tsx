'use client';

import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { InstrumentRenderProps } from '@/domain/types';
import { clamp, formatBrazilianNumber, quantizeToResolution } from '@/domain/units';

/**
 * High-precision Analog Dial Indicator (0–10 mm, 0,01 mm) modeled directly from the user's
 * SolidWorks assembly (Mitutoyo 2929SB / 0.01 mm):
 * - Iconic Mitutoyo anti-glare yellow dial face with crisp 0..100 (0,01 mm) divisions
 *   and balanced ±50 reference numbering + 0–10 mm revolution counter sub-dial
 * - Dark charcoal rotating bezel with twin bright-green Mitutoyo tolerance limit clips
 * - Stepped stainless top cap, Ø8 mm clamping stem, moving chrome plunger & contact point
 * - Tapered matte-black needle with central hub & realistic parallax shadow
 * - Coupled virtual workpiece below the contact point (rotatable for runout / slidable for flatness)
 * - Integrated didactic toolbar (readout breakdown, step buttons, Zero Bezel, Guide Mode,
 *   Hide Readout, Random Measure) and 4,0x Radial Optical Loupe centered on the pointer tip.
 */

const CX = 280;
const CY = 212;
const BEZEL_R = 132;
const DIAL_R = 114;
const SUB_CX = CX - 42;
const SUB_CY = CY - 26;
const SUB_R = 27;

function polar(cx: number, cy: number, r: number, angleDegFromTop: number) {
  const rad = ((angleDegFromTop - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

export function DialIndicatorCadView({
  variant,
  state,
  reading,
  workpiece,
  hideAnswerHints,
  onStateChange,
}: InstrumentRenderProps) {
  const uid = useId().replace(/:/g, '');
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [dragMode, setDragMode] = useState<'none' | 'plunger' | 'bezel' | 'workpiece'>('none');
  const dragOriginRef = useRef<{
    pointerId: number;
    clientX: number;
    clientY: number;
    startRaw: number;
    startZero: number;
    startWpAngle: number;
    startWpPos: number;
    startAngleDeg: number;
  } | null>(null);

  const [xrayMode, setXrayMode] = useState(true);
  const [hideReadout, setHideReadout] = useState(false);

  const stepMm = variant.canonicalStep || 0.01;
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

  // Plunger retracts upward as reading increases (0 mm = fully extended, 10 mm = retracted 32 px)
  const plungerOffsetPx = plungerTravelNorm * 32;
  const plungerTipY = 446 - plungerOffsetPx;

  // Bezel & main needle kinematics (1 full revolution = 1,00 mm = 360°)
  const bezelAngleDeg = (((state.zeroOffset % 1) + 1) % 1) * 360;
  const apparentRelativeDeg = apparentDeltaMm * 360;
  const trueRelativeDeg = trueDeltaMm * 360;
  const needleAbsoluteDeg = bezelAngleDeg + apparentRelativeDeg;
  const needleShadowOffsetDeg =
    Math.abs(apparentRelativeDeg - trueRelativeDeg) > 0.1
      ? -(apparentRelativeDeg - trueRelativeDeg)
      : -state.parallaxAngleDeg * 0.24;

  // Revolution counter (0..10 mm = 0..360° clockwise)
  const revValueMm = clamp(effectivePlungerMm, 0, 10);
  const revHandDeg = revValueMm * 36;
  const completedTurns = Math.floor(revValueMm + 1e-6);
  const hundredthsDiv = ((Math.round((trueRelativeDeg / 3.6) % 100) + 100) % 100);
  const apparentHundredths = ((Math.round((apparentRelativeDeg / 3.6) % 100) + 100) % 100);

  // Green tolerance limit clip angles (mounted on rotating bezel)
  const tolLowAngleDeg = bezelAngleDeg + clamp(state.toleranceLower, -0.45, 0.45) * 360;
  const tolHighAngleDeg = bezelAngleDeg + clamp(state.toleranceUpper, -0.45, 0.45) * 360;

  const passFail =
    reading.passFailStatus ??
    (trueDeltaMm < state.toleranceLower
      ? 'fail-low'
      : trueDeltaMm > state.toleranceUpper
        ? 'fail-high'
        : 'pass');

  const showGuideHighlight = !hideAnswerHints && xrayMode;
  const effectiveHideReadout = hideAnswerHints || hideReadout;

  const updatePlunger = useCallback(
    (nextRaw: number) => {
      const clamped = clamp(nextRaw, variant.min, variant.max);
      const snapped = Number(quantizeToResolution(clamped, stepMm).toFixed(2));
      if (Math.abs(snapped - state.rawValue) > 1e-7) {
        onStateChange({ rawValue: snapped, coupledToWorkpiece: false });
      }
    },
    [variant.min, variant.max, stepMm, state.rawValue, onStateChange]
  );

  const zeroBezel = useCallback(() => {
    onStateChange({ zeroOffset: effectivePlungerMm });
  }, [effectivePlungerMm, onStateChange]);

  const randomMeasure = () => {
    const steps = Math.floor(Math.random() * (9.5 / stepMm));
    onStateChange({
      rawValue: Number((steps * stepMm).toFixed(2)),
      zeroOffset: 0,
      coupledToWorkpiece: false,
    });
  };

  // Keyboard arrows (↑/→ increase, ↓/← decrease; Shift = ±0,10 mm)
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
      const delta = e.shiftKey ? 0.1 : stepMm;
      if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
        e.preventDefault();
        updatePlunger(state.rawValue + delta);
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
        e.preventDefault();
        updatePlunger(state.rawValue - delta);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [state.rawValue, stepMm, updatePlunger]);

  const getSvgPoint = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return { x: CX, y: CY };
    const ctm = svg.getScreenCTM();
    if (!ctm) return { x: CX, y: CY };
    const pt = svg.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    const mapped = pt.matrixTransform(ctm.inverse());
    return { x: mapped.x, y: mapped.y };
  };

  const handlePointerDown = (
    mode: 'plunger' | 'bezel' | 'workpiece',
    e: React.PointerEvent<SVGGElement>
  ) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getSvgPoint(e.clientX, e.clientY);
    const startAngleDeg = (Math.atan2(pt.y - CY, pt.x - CX) * 180) / Math.PI + 90;
    dragOriginRef.current = {
      pointerId: e.pointerId,
      clientX: e.clientX,
      clientY: e.clientY,
      startRaw: state.rawValue,
      startZero: state.zeroOffset,
      startWpAngle: state.workpieceAngleDeg,
      startWpPos: state.workpiecePositionMm,
      startAngleDeg,
    };
    setDragMode(mode);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGGElement>) => {
    const origin = dragOriginRef.current;
    if (!origin || origin.pointerId !== e.pointerId || dragMode === 'none') return;

    if (dragMode === 'plunger') {
      const dy = origin.clientY - e.clientY; // drag upward pushes plunger in (+mm)
      updatePlunger(origin.startRaw + dy * 0.015);
    } else if (dragMode === 'bezel') {
      const pt = getSvgPoint(e.clientX, e.clientY);
      const currAngle = (Math.atan2(pt.y - CY, pt.x - CX) * 180) / Math.PI + 90;
      let deltaDeg = currAngle - origin.startAngleDeg;
      if (deltaDeg > 180) deltaDeg -= 360;
      if (deltaDeg < -180) deltaDeg += 360;
      const nextZero = Number(
        quantizeToResolution(origin.startZero + deltaDeg / 360, stepMm).toFixed(2)
      );
      onStateChange({ zeroOffset: nextZero });
    } else if (dragMode === 'workpiece') {
      const dx = e.clientX - origin.clientX;
      if (isRunout) {
        const nextAngle = ((origin.startWpAngle + dx * 1.4) % 360 + 360) % 360;
        onStateChange({ workpieceAngleDeg: nextAngle, coupledToWorkpiece: true });
      } else {
        const maxPos = Math.max(workpiece.lengthMm || 50, 20);
        const nextPos = clamp(origin.startWpPos + dx * 0.25, 0, maxPos);
        onStateChange({ workpiecePositionMm: nextPos, coupledToWorkpiece: true });
      }
    }
  };

  const handlePointerUp = (e: React.PointerEvent<SVGGElement>) => {
    if (dragOriginRef.current && dragOriginRef.current.pointerId === e.pointerId) {
      e.currentTarget.releasePointerCapture(e.pointerId);
      dragOriginRef.current = null;
      setDragMode('none');
    }
  };

  const handleWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    const dir = e.deltaY < 0 ? 1 : -1;
    const delta = e.shiftKey ? 0.1 : stepMm;
    updatePlunger(state.rawValue + dir * delta);
  };

  // Precomputed 100 main dial graduations
  const dialTicks = useMemo(() => {
    return Array.from({ length: 100 }, (_, i) => {
      const deg = i * 3.6;
      const isMajor = i % 10 === 0;
      const isMid = i % 5 === 0 && !isMajor;
      const rOuter = DIAL_R - 3;
      const rInner = isMajor ? DIAL_R - 18 : isMid ? DIAL_R - 13 : DIAL_R - 9;
      const p1 = polar(CX, CY, rOuter, deg);
      const p2 = polar(CX, CY, rInner, deg);
      const pText = polar(CX, CY, DIAL_R - 29, deg);
      // Mitutoyo 2929SB balanced numbering: 0, 10, 20, 30, 40, 50, 40, 30, 20, 10
      const balancedLabel = i <= 50 ? String(i) : String(100 - i);
      const pRed = polar(CX, CY, DIAL_R - 43, deg);
      return { i, deg, isMajor, isMid, p1, p2, pText, pRed, balancedLabel };
    });
  }, []);

  // Precomputed 10 revolution counter ticks
  const subTicks = useMemo(() => {
    return Array.from({ length: 10 }, (_, i) => {
      const deg = i * 36;
      const p1 = polar(SUB_CX, SUB_CY, SUB_R - 2, deg);
      const p2 = polar(SUB_CX, SUB_CY, SUB_R - 7, deg);
      const pText = polar(SUB_CX, SUB_CY, SUB_R - 13, deg);
      return { i, deg, p1, p2, pText };
    });
  }, []);

  // Signed display text
  const signPrefix = trueDeltaMm > 1e-6 && state.zeroOffset !== 0 ? '+' : '';
  const readoutText = `${signPrefix}${formatBrazilianNumber(trueDeltaMm, 2)} mm`;
  const breakdownText =
    Math.abs(state.zeroOffset) > 1e-6
      ? `Desvio relativo: ${readoutText} • Curso absoluto: ${formatBrazilianNumber(effectivePlungerMm, 2)} mm`
      : `Contador de voltas: ${completedTurns} mm + Ponteiro: ${formatBrazilianNumber(hundredthsDiv * 0.01, 2)} mm (div. ${hundredthsDiv})`;

  return (
    <div className="w-full space-y-3">
      {/* Didactic Readout & Controls Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-slate-700/80 bg-[#181B21] px-4 py-3 text-slate-100">
        <div className="flex flex-wrap items-center gap-3 rounded-sm border border-slate-700 bg-[#0B0D10] px-4 py-2">
          <span
            className="font-mono text-2xl font-bold tracking-wide text-[#38BDF8] tabular-nums"
            data-testid="dial-indicator-analog-readout"
          >
            {effectiveHideReadout ? '?,?? mm' : readoutText}
          </span>
          <span className="text-xs text-slate-400">
            {effectiveHideReadout
              ? 'Modo avaliação ativo — leia o contador de voltas e o ponteiro principal'
              : breakdownText}
          </span>
          {!effectiveHideReadout && (
            <span
              className={`rounded-sm px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                passFail === 'pass'
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                  : 'bg-red-500/20 text-red-300 border border-red-500/40'
              }`}
            >
              {passFail === 'pass'
                ? 'PASSA'
                : passFail === 'fail-low'
                  ? 'ABAIXO TOL.'
                  : 'ACIMA TOL.'}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { label: '-1,00', delta: -1 },
            { label: '-0,10', delta: -0.1 },
            { label: '-0,01', delta: -0.01 },
            { label: '+0,01', delta: 0.01 },
            { label: '+0,10', delta: 0.1 },
            { label: '+1,00', delta: 1 },
          ].map((btn) => (
            <button
              key={btn.label}
              type="button"
              onClick={() => updatePlunger(state.rawValue + btn.delta)}
              className="rounded-sm border border-slate-700 bg-[#232832] px-2 py-1.5 font-mono text-xs font-semibold text-slate-100 transition-colors hover:border-[#38BDF8] hover:bg-[#2E3542]"
            >
              {btn.label}
            </button>
          ))}

          <button
            type="button"
            onClick={zeroBezel}
            className="rounded-sm border border-emerald-600/70 bg-emerald-950/60 px-2.5 py-1.5 text-xs font-semibold text-emerald-300 transition-colors hover:bg-emerald-900/70"
          >
            Zerar Aro (0)
          </button>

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
                Modo Guia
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
                Ocultar Visor
              </button>

              <button
                type="button"
                onClick={randomMeasure}
                className="rounded-sm border border-slate-700 bg-[#232832] px-2.5 py-1.5 text-xs font-semibold text-slate-200 transition-colors hover:border-[#38BDF8] hover:bg-[#2E3542]"
              >
                Sortear
              </button>
            </>
          )}
        </div>
      </div>

      {/* Mitutoyo 2929SB CAD-Faithful Viewport */}
      <div className="w-full overflow-x-auto rounded-sm border border-slate-700/80 bg-gradient-to-b from-[#EDF0F4] via-[#F6F8FB] to-[#E2E6ED] px-3 py-4 select-none">
        <svg
          ref={svgRef}
          viewBox="0 0 760 510"
          onWheel={handleWheel}
          className="mx-auto block h-auto min-w-[620px] w-full max-w-[820px]"
          role="img"
          aria-label="Simulador de Relógio Comparador Mitutoyo 2929SB 0,01 mm"
        >
          <defs>
            {/* Mostrador amarelo antirreflexo icônico da Mitutoyo 2929SB */}
            <radialGradient id={`dial-yellow-${uid}`} cx="42%" cy="38%" r="68%">
              <stop offset="0%" stopColor="#efe066" />
              <stop offset="52%" stopColor="#dfd04b" />
              <stop offset="88%" stopColor="#c9b836" />
              <stop offset="100%" stopColor="#b09f28" />
            </radialGradient>

            {/* Aro giratório grafite escuro recartilhado */}
            <linearGradient id={`dial-bezel-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#525760" />
              <stop offset="35%" stopColor="#32363d" />
              <stop offset="72%" stopColor="#23262b" />
              <stop offset="100%" stopColor="#434850" />
            </linearGradient>

            {/* Carcaça metálica cilíndrica lateral atrás do aro */}
            <linearGradient id={`dial-case-${uid}`} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#9ea5af" />
              <stop offset="35%" stopColor="#e5e9ee" />
              <stop offset="70%" stopColor="#b8bfc8" />
              <stop offset="100%" stopColor="#7c838d" />
            </linearGradient>

            {/* Tampa superior e canhão inferior em aço inox escovado */}
            <linearGradient id={`dial-stem-${uid}`} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#858c96" />
              <stop offset="28%" stopColor="#e3e7ec" />
              <stop offset="56%" stopColor="#c2c8d1" />
              <stop offset="86%" stopColor="#9aa1ab" />
              <stop offset="100%" stopColor="#686f79" />
            </linearGradient>

            {/* Clipes verdes de tolerância Mitutoyo (2929SB) */}
            <linearGradient id={`dial-green-clip-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#4ade80" />
              <stop offset="45%" stopColor="#16a34a" />
              <stop offset="100%" stopColor="#15803d" />
            </linearGradient>

            {/* Vidro protetor sutil */}
            <linearGradient id={`dial-glass-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#ffffff" stopOpacity="0.28" />
              <stop offset="42%" stopColor="#ffffff" stopOpacity="0.04" />
              <stop offset="100%" stopColor="#0f172a" stopOpacity="0.08" />
            </linearGradient>

            {/* Peça virtual de latão / aço na mesa */}
            <linearGradient id={`dial-wp-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#d9be5b" />
              <stop offset="55%" stopColor="#b89835" />
              <stop offset="100%" stopColor="#856b1c" />
            </linearGradient>

            <filter id={`dial-shadow-${uid}`} x="-12%" y="-12%" width="128%" height="128%">
              <feDropShadow dx="4" dy="7" stdDeviation="6" floodColor="#1e293b" floodOpacity="0.24" />
            </filter>
          </defs>

          {/* ================= SUPORTE MAGNÉTICO / COLUNA DE FIXAÇÃO LATERAL ================= */}
          <g opacity={0.9}>
            {/* Mesa de desempeno de granito escuro */}
            <rect x={44} y={474} width={672} height={24} rx={2} fill="#1f242c" stroke="#0f1318" strokeWidth={1.2} />
            <line x1={46} y1={476} x2={714} y2={476} stroke="#475569" strokeWidth={1} />
            <text x={704} y={490} textAnchor="end" fontSize="9" fontFamily="Consolas, monospace" fill="#94a3b8">
              DESEMPENO GRANITO • CLASSE 00
            </text>

            {/* Haste horizontal do suporte fixando o canhão Ø8 mm */}
            <rect x={294} y={358} width={224} height={16} rx={2} fill="#475569" stroke="#1e293b" strokeWidth={1} />
            {/* Coluna vertical da base magnética à direita */}
            <rect x={512} y={120} width={18} height={304} rx={2} fill={`url(#dial-stem-${uid})`} stroke="#475569" strokeWidth={1} />
            {/* Bloco base magnética vermelho técnico */}
            <rect x={476} y={414} width={92} height={60} rx={3} fill="#991b1b" stroke="#450a0a" strokeWidth={1.3} />
            <circle cx={522} cy={444} r={14} fill="#1e293b" stroke="#cbd5e1" strokeWidth={1.5} />
            <text x={522} y={447} textAnchor="middle" fontSize="8" fontFamily="Consolas, monospace" fontWeight="700" fill="#f8fafc">
              ON
            </text>
            {/* Braçadeira no canhão */}
            <rect x={260} y={352} width={40} height={28} rx={3} fill="#334155" stroke="#0f172a" strokeWidth={1.1} />
          </g>

          {/* ================= PEÇA VIRTUAL INTERATIVA SOB A PONTA DE CONTATO ================= */}
          <g
            onPointerDown={(e) => handlePointerDown('workpiece', e)}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            style={{ cursor: dragMode === 'workpiece' ? 'grabbing' : 'ew-resize' }}
          >
            {isRunout ? (
              <g>
                {/* Eixo cilíndrico entre pontas para ensaio de batimento radial (TIR) */}
                <ellipse
                  cx={CX}
                  cy={460}
                  rx={76}
                  ry={14}
                  fill={`url(#dial-wp-${uid})`}
                  stroke="#715a16"
                  strokeWidth={1.3}
                />
                <circle
                  cx={CX + Math.cos((state.workpieceAngleDeg * Math.PI) / 180) * 50}
                  cy={460}
                  r={4}
                  fill="#1e293b"
                />
                <text x={CX} y={463} textAnchor="middle" fontSize="9.5" fontFamily="Consolas, monospace" fontWeight="700" fill="#1e1908">
                  {workpiece.name} • {Math.round(state.workpieceAngleDeg)}°
                </text>
              </g>
            ) : (
              <g>
                {/* Bloco prismático deslizante para ensaio de planicidade/desvio */}
                <rect
                  x={178 + (clamp(state.workpiecePositionMm / Math.max(workpiece.lengthMm || 50, 1), 0, 1) - 0.5) * 44}
                  y={plungerTipY}
                  width={204}
                  height={Math.max(18, 474 - plungerTipY)}
                  rx={2}
                  fill={`url(#dial-wp-${uid})`}
                  stroke="#715a16"
                  strokeWidth={1.3}
                />
                <text
                  x={CX + (clamp(state.workpiecePositionMm / Math.max(workpiece.lengthMm || 50, 1), 0, 1) - 0.5) * 44}
                  y={Math.min(468, plungerTipY + 18)}
                  textAnchor="middle"
                  fontSize="9.5"
                  fontFamily="Consolas, monospace"
                  fontWeight="700"
                  fill="#1e1908"
                >
                  {workpiece.name} (arraste p/ varrer)
                </text>
              </g>
            )}
          </g>

          {/* ================= TAMPA SUPERIOR, CANHÃO E HASTE MÓVEL (2929SB) ================= */}
          <g id="dial-hardware" filter={`url(#dial-shadow-${uid})`}>
            {/* Tampa protetora escalonada superior (exatamente como no JPG da Mitutoyo 2929SB) */}
            <rect x={CX - 14} y={62} width={28} height={24} rx={2} fill={`url(#dial-stem-${uid})`} stroke="#5b626b" strokeWidth={1} />
            <rect x={CX - 18} y={32} width={36} height={36} rx={3} fill={`url(#dial-stem-${uid})`} stroke="#5b626b" strokeWidth={1} />
            <rect x={CX - 15} y={14} width={30} height={20} rx={2} fill={`url(#dial-stem-${uid})`} stroke="#5b626b" strokeWidth={1} />

            {/* Canhão cilíndrico inferior Ø8 mm */}
            <rect x={CX - 15} y={338} width={30} height={58} rx={2} fill={`url(#dial-stem-${uid})`} stroke="#5b626b" strokeWidth={1} />

            {/* Haste apalpadora móvel + ponta esférica (arrastável verticalmente!) */}
            <g
              onPointerDown={(e) => handlePointerDown('plunger', e)}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              style={{ cursor: dragMode === 'plunger' ? 'grabbing' : 'ns-resize' }}
            >
              <rect
                x={CX - 8.5}
                y={386}
                width={17}
                height={Math.max(14, plungerTipY - 386 - 10)}
                fill={`url(#dial-stem-${uid})`}
                stroke="#475569"
                strokeWidth={0.9}
              />
              {/* Ponta de contato cônica/esférica de metal duro */}
              <path
                d={`
                  M ${CX - 8.5},${plungerTipY - 12}
                  L ${CX + 8.5},${plungerTipY - 12}
                  L ${CX + 5},${plungerTipY - 2}
                  Q ${CX},${plungerTipY + 2} ${CX - 5},${plungerTipY - 2}
                  Z
                `}
                fill="#64748b"
                stroke="#334155"
                strokeWidth={1}
              />
            </g>

            {/* Carcaça metálica traseira levemente deslocada dando volume 3D */}
            <circle cx={CX + 9} cy={CY} r={BEZEL_R + 2} fill={`url(#dial-case-${uid})`} stroke="#64748b" strokeWidth={1.2} />
          </g>

          {/* ================= ARO GIRATÓRIO + MOSTRADOR AMARELO MITUTOYO 2929SB ================= */}
          <g id="dial-head" filter={`url(#dial-shadow-${uid})`}>
            {/* Aro giratório grafite escuro (arraste para girar e zerar) */}
            <g
              onPointerDown={(e) => handlePointerDown('bezel', e)}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              style={{ cursor: dragMode === 'bezel' ? 'grabbing' : 'grab' }}
            >
              <circle
                cx={CX}
                cy={CY}
                r={BEZEL_R}
                fill={`url(#dial-bezel-${uid})`}
                stroke="#181a1f"
                strokeWidth={2}
              />
              <circle
                cx={CX}
                cy={CY}
                r={BEZEL_R - 7}
                fill="none"
                stroke="#64748b"
                strokeOpacity={0.35}
                strokeWidth={1.2}
              />

              {/* Fundo amarelo antirreflexo + escala girando solidária ao aro */}
              <circle
                cx={CX}
                cy={CY}
                r={DIAL_R + 4}
                fill={`url(#dial-yellow-${uid})`}
                stroke="#272a30"
                strokeWidth={1.5}
              />

              {/* Graduações principais (0..99) + numeração balanceada Mitutoyo */}
              <g transform={`rotate(${bezelAngleDeg}, ${CX}, ${CY})`}>
                {dialTicks.map((t) => {
                  const isActive = showGuideHighlight && t.i === hundredthsDiv;
                  const stroke = isActive ? '#059669' : '#181b20';
                  const sw = isActive ? 3 : t.isMajor ? 2 : t.isMid ? 1.4 : 0.9;
                  return (
                    <g key={`dt-${t.i}`}>
                      <line x1={t.p1.x} y1={t.p1.y} x2={t.p2.x} y2={t.p2.y} stroke={stroke} strokeWidth={sw} />
                      {t.isMajor && (
                        <>
                          <text
                            x={t.pText.x}
                            y={t.pText.y + 4.5}
                            textAnchor="middle"
                            fontSize="14"
                            fontFamily="'Arial Narrow', 'Segoe UI', sans-serif"
                            fontWeight="700"
                            fill={isActive ? '#059669' : '#181b20'}
                          >
                            {t.balancedLabel}
                          </text>
                          {t.i > 50 && (
                            <text
                              x={t.pRed.x}
                              y={t.pRed.y + 3}
                              textAnchor="middle"
                              fontSize="8.5"
                              fontFamily="Consolas, monospace"
                              fontWeight="700"
                              fill="#b91c1c"
                              opacity={0.85}
                            >
                              {t.i}
                            </text>
                          )}
                        </>
                      )}
                    </g>
                  );
                })}

                {/* Inscrições técnicas fiéis à Mitutoyo 2929SB no mostrador amarelo */}
                <text
                  x={CX + 38}
                  y={CY + 4}
                  textAnchor="middle"
                  fontSize="10"
                  fontFamily="Consolas, monospace"
                  fontWeight="700"
                  fill="#1f2328"
                >
                  →|←
                </text>
                <text
                  x={CX + 38}
                  y={CY + 16}
                  textAnchor="middle"
                  fontSize="10.5"
                  fontFamily="'Segoe UI', sans-serif"
                  fontWeight="700"
                  fill="#1f2328"
                >
                  0.01 mm
                </text>
                <text
                  x={CX}
                  y={CY + 48}
                  textAnchor="middle"
                  fontSize="13.5"
                  fontFamily="'Arial Black', Impact, sans-serif"
                  fill="#1f2328"
                  letterSpacing="0.3"
                >
                  MetroLab
                </text>
                <text
                  x={CX}
                  y={CY + 60}
                  textAnchor="middle"
                  fontSize="8"
                  fontFamily="Consolas, monospace"
                  fontWeight="700"
                  fill="#333840"
                >
                  No. 2929SB • 0–10 mm
                </text>
              </g>

              {/* DOIS CLIPES VERDES DE TOLERÂNCIA MITUTOYO (2929SB) montados no aro */}
              {[
                { angle: tolLowAngleDeg, id: 'low' },
                { angle: tolHighAngleDeg, id: 'high' },
              ].map((clip) => (
                <g key={clip.id} transform={`rotate(${clip.angle}, ${CX}, ${CY})`}>
                  <path
                    d={`
                      M ${CX - 9},${CY - BEZEL_R - 3}
                      L ${CX + 9},${CY - BEZEL_R - 3}
                      L ${CX + 6},${CY - DIAL_R + 10}
                      L ${CX},${CY - DIAL_R + 22}
                      L ${CX - 6},${CY - DIAL_R + 10}
                      Z
                    `}
                    fill={`url(#dial-green-clip-${uid})`}
                    stroke="#14532d"
                    strokeWidth={1.1}
                  />
                </g>
              ))}
            </g>

            {/* ================= SUB-MOSTRADOR CONTADOR DE VOLTAS (0–10 mm) ================= */}
            <g id="revolution-counter">
              <circle
                cx={SUB_CX}
                cy={SUB_CY}
                r={SUB_R}
                fill="#e9dc68"
                stroke="#3b4048"
                strokeWidth={1.2}
              />
              {subTicks.map((st) => {
                const isTurnH = showGuideHighlight && st.i === completedTurns % 10;
                return (
                  <g key={`sub-${st.i}`}>
                    <line
                      x1={st.p1.x}
                      y1={st.p1.y}
                      x2={st.p2.x}
                      y2={st.p2.y}
                      stroke={isTurnH ? '#ea580c' : '#1e293b'}
                      strokeWidth={isTurnH ? 2.4 : 1.1}
                    />
                    <text
                      x={st.pText.x}
                      y={st.pText.y + 3}
                      textAnchor="middle"
                      fontSize="7.5"
                      fontFamily="Consolas, monospace"
                      fontWeight="700"
                      fill={isTurnH ? '#ea580c' : '#1e293b'}
                    >
                      {st.i}
                    </text>
                  </g>
                );
              })}
              {/* Ponteiro vermelho do contador de voltas */}
              <g transform={`rotate(${revHandDeg}, ${SUB_CX}, ${SUB_CY})`}>
                <line
                  x1={SUB_CX}
                  y1={SUB_CY + 5}
                  x2={SUB_CX}
                  y2={SUB_CY - SUB_R + 5}
                  stroke="#b91c1c"
                  strokeWidth={2}
                  strokeLinecap="round"
                />
                <circle cx={SUB_CX} cy={SUB_CY} r={3.2} fill="#1e293b" />
              </g>
            </g>

            {/* ================= PONTEIRO PRINCIPAL PRETO CÔNICO + SOMBRA DE PARALAXE ================= */}
            <g transform={`rotate(${needleAbsoluteDeg + needleShadowOffsetDeg}, ${CX}, ${CY})`} opacity={0.28}>
              <polygon
                points={`${CX - 3.5},${CY + 14} ${CX + 3.5},${CY + 14} ${CX + 0.9},${CY - DIAL_R + 6} ${CX - 0.9},${CY - DIAL_R + 6}`}
                fill="#000000"
              />
            </g>
            <g transform={`rotate(${needleAbsoluteDeg}, ${CX}, ${CY})`}>
              <polygon
                points={`${CX - 4},${CY + 12} ${CX + 4},${CY + 12} ${CX + 1.1},${CY - DIAL_R + 4} ${CX - 1.1},${CY - DIAL_R + 4}`}
                fill="#22262c"
                stroke="#0f1115"
                strokeWidth={0.6}
              />
              {/* Cubo central preto do ponteiro */}
              <circle cx={CX} cy={CY} r={11} fill="#2c3138" stroke="#111317" strokeWidth={1.3} />
              <circle cx={CX} cy={CY} r={4.5} fill="#5a616c" />
            </g>

            {/* Reflexo sutil do vidro cristal */}
            <circle cx={CX} cy={CY} r={DIAL_R + 3} fill={`url(#dial-glass-${uid})`} pointerEvents="none" />
          </g>

          {/* ================= PAINEL DE INSTRUÇÃO LATERAL DIREITO (COMPACTO) ================= */}
          <g transform="translate(566, 98)">
            <rect x={0} y={0} width={174} height={154} rx={4} fill="#181b21" stroke="#334155" strokeWidth={1} />
            <text x={12} y={22} fontSize="10" fontFamily="Consolas, monospace" fontWeight="700" fill="#38bdf8">
              MITUTOYO 2929SB
            </text>
            <text x={12} y={40} fontSize="9.5" fontFamily="'Segoe UI', sans-serif" fill="#cbd5e1">
              • Arraste o aro escuro p/ zerar
            </text>
            <text x={12} y={56} fontSize="9.5" fontFamily="'Segoe UI', sans-serif" fill="#cbd5e1">
              • Arraste a haste p/ variar mm
            </text>
            <text x={12} y={72} fontSize="9.5" fontFamily="'Segoe UI', sans-serif" fill="#cbd5e1">
              • Arraste a peça p/ medir TIR
            </text>
            <line x1={12} y1={86} x2={162} y2={86} stroke="#334155" strokeWidth={0.8} />
            <text x={12} y={104} fontSize="9" fontFamily="Consolas, monospace" fill="#94a3b8">
              Tolerância (Clipes Verdes):
            </text>
            <text x={12} y={120} fontSize="10.5" fontFamily="Consolas, monospace" fontWeight="700" fill="#4ade80">
              {formatBrazilianNumber(state.toleranceLower, 2)} a +{formatBrazilianNumber(state.toleranceUpper, 2)} mm
            </text>
            <text x={12} y={140} fontSize="9" fontFamily="Consolas, monospace" fill="#94a3b8">
              Volta = 1,00 mm (100 div.)
            </text>
          </g>
        </svg>

        {/* Optical Loupe Panel (4,0x view centered on the main needle tip on yellow dial) */}
        {state.magnifierOpen && (
          <div className="mx-auto mt-4 max-w-[740px] px-3">
            <div className="overflow-hidden rounded-sm border-2 border-[#D95D00] bg-[#0B0F14] shadow-xl">
              <div className="flex items-center justify-between border-b border-slate-800 px-3 py-1.5 font-mono text-[11px] font-bold uppercase tracking-wider">
                <span className="text-slate-200">
                  Lupa Óptica • Ampliação 4,0× (Ponta do Ponteiro • 0,01 mm)
                </span>
                <span className="text-[#10B981]">
                  {hideAnswerHints
                    ? Math.abs(state.parallaxAngleDeg) > 0
                      ? `Paralaxe: ${state.parallaxAngleDeg > 0 ? '+' : ''}${state.parallaxAngleDeg}°`
                      : 'Inspeção do Ponteiro'
                    : `Voltas: ${completedTurns} • Divisão: ${apparentHundredths} (${formatBrazilianNumber(apparentHundredths * 0.01, 2)} mm)`}
                </span>
              </div>

              <svg
                viewBox="0 0 700 132"
                className="block h-auto w-full"
                role="img"
                aria-label="Lupa óptica ampliada do mostrador amarelo do relógio comparador"
              >
                <defs>
                  <linearGradient id={`loupe-dial-y-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
                    <stop offset="0%" stopColor="#efe066" />
                    <stop offset="100%" stopColor="#d4c33e" />
                  </linearGradient>
                </defs>
                <rect x={0} y={0} width={700} height={132} fill={`url(#loupe-dial-y-${uid})`} />

                {/* Linearized arc of ±12 divisions around the active needle tip */}
                {(() => {
                  const centerDivFloat = ((apparentRelativeDeg / 3.6) % 100 + 100) % 100;
                  const baseDiv = Math.round(centerDivFloat);
                  const pxPerDiv = 28;
                  return Array.from({ length: 25 }, (_, k) => {
                    const rawIdx = baseDiv + (k - 12);
                    const diff = rawIdx - centerDivFloat;
                    const lx = 350 + diff * pxPerDiv;
                    if (lx < 8 || lx > 692) return null;
                    const div = ((rawIdx % 100) + 100) % 100;
                    const isMajor = div % 10 === 0;
                    const isMid = div % 5 === 0 && !isMajor;
                    const isMatch = showGuideHighlight && div === hundredthsDiv;
                    const label = div <= 50 ? String(div) : String(100 - div);
                    return (
                      <g key={`ld-${rawIdx}`}>
                        <line
                          x1={lx}
                          y1={0}
                          x2={lx}
                          y2={isMajor ? 52 : isMid ? 38 : 26}
                          stroke={isMatch ? '#059669' : '#181b20'}
                          strokeWidth={isMatch ? 3.4 : isMajor ? 2.4 : 1.4}
                        />
                        {isMajor && (
                          <text
                            x={lx}
                            y={72}
                            textAnchor="middle"
                            fontSize="16"
                            fontFamily="'Arial Narrow', 'Segoe UI', sans-serif"
                            fontWeight="700"
                            fill={isMatch ? '#059669' : '#181b20'}
                          >
                            {label}
                          </text>
                        )}
                      </g>
                    );
                  });
                })()}

                {/* Sombra de paralaxe da ponta do ponteiro */}
                {Math.abs(needleShadowOffsetDeg) > 0.1 && (
                  <polygon
                    points={`${350 + (needleShadowOffsetDeg / 3.6) * 28 - 4},132 ${350 + (needleShadowOffsetDeg / 3.6) * 28 + 4},132 ${350 + (needleShadowOffsetDeg / 3.6) * 28 + 1.5},18 ${350 + (needleShadowOffsetDeg / 3.6) * 28 - 1.5},18`}
                    fill="#000000"
                    opacity={0.22}
                  />
                )}
                {/* Ponta ampliada do ponteiro principal fixada no centro (x = 350) */}
                <polygon points="344,132 356,132 352,14 348,14" fill="#22262c" stroke="#0f1115" strokeWidth={0.8} />
              </svg>
            </div>
          </div>
        )}
      </div>

      {/* Subtle Interaction Hint */}
      <p className="text-center text-[11px] text-[var(--lab-ink-subtle)]">
        Arraste a haste apalpadora para cima/baixo, gire o aro escuro para zerar, varra a peça na mesa ou use as
        setas <kbd className="rounded border border-[var(--lab-border)] px-1 font-mono">↑</kbd>{' '}
        <kbd className="rounded border border-[var(--lab-border)] px-1 font-mono">↓</kbd> (segure{' '}
        <kbd className="rounded border border-[var(--lab-border)] px-1 font-mono">Shift</kbd> para ±0,10 mm).
      </p>
    </div>
  );
}
