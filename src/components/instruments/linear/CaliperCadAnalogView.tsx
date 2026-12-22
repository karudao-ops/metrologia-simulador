'use client';

import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { InstrumentRenderProps } from '@/domain/types';
import {
  MM_PER_INCH,
  clamp,
  formatBrazilianNumber,
  formatFractionalInch,
  quantizeToResolution,
} from '@/domain/units';

/**
 * Unified SolidWorks CAD-faithful analog Universal Caliper view for all 4 analog resolutions:
 * - analog-005    (0,05 mm — 20 div / 39 mm lower vernier)
 * - analog-002    (0,02 mm — 50 div / 49 mm lower vernier)
 * - analog-1-128  (1/128"  — 8 div / 7/16" upper vernier on 1/16" main scale)
 * - analog-0001in (0,001"  — 25 div / 1.225" upper vernier on 0.025" main scale)
 *
 * Modeled from the orthographic front elevation of Paquimetro.SLDASM (1 mm = 7 px):
 * open-front slider (zero vertical front bars covering the main scale), dual imperial/metric
 * beam, brass gib strip, Phillips end-stop screws, moving notched depth rod, diamond-knurled
 * locking screw, circular knurled thumb wheel, ground-tip jaws, and 3,5x Optical Loupe.
 */

const CONFIG = {
  JAW_ZERO_X: 148,
  SCALE_ZERO_X: 162,
  PX_PER_MM: 7,
  BEAM_SCALE_MAX_MM: 200, // Supports 150 mm + 49 mm (0,02 mm vernier) and 6" + 1.225" (0,001" vernier)
  BEAM_TOP_Y: 128,
  BEAM_BOTTOM_Y: 240,
  BEAM_RIGHT_X: 1606,
  VIEW_W: 1740,
  VIEW_H: 505,
} as const;

type AnalogVariantId = 'analog-005' | 'analog-002' | 'analog-1-128' | 'analog-0001in';

interface VariantSpec {
  id: AnalogVariantId;
  isInchPrimary: boolean;
  stepMm: number;
  coarseStepMm: number;
  maxMm: number;
  sliderRightX: number;
  vernierSpanMm: number;
  loupeHalfMm: number;
  loupeTitle: string;
  stepButtons: Array<{ label: string; deltaMm: number }>;
}

function getVariantSpec(variantId: string, variantMax: number): VariantSpec {
  switch (variantId) {
    case 'analog-002':
      return {
        id: 'analog-002',
        isInchPrimary: false,
        stepMm: 0.02,
        coarseStepMm: 1,
        maxMm: Math.min(variantMax, 150),
        sliderRightX: 562, // 162 + 49*7 = 505 -> leaves room for "0,02mm" engraving
        vernierSpanMm: 49,
        loupeHalfMm: 11,
        loupeTitle: 'Lupa Óptica • Ampliação 4,0× (Nônio 49 mm / 0,02 mm)',
        stepButtons: [
          { label: '-1,00 mm', deltaMm: -1 },
          { label: '-0,02 mm', deltaMm: -0.02 },
          { label: '+0,02 mm', deltaMm: 0.02 },
          { label: '+1,00 mm', deltaMm: 1 },
        ],
      };
    case 'analog-1-128':
      return {
        id: 'analog-1-128',
        isInchPrimary: true,
        stepMm: MM_PER_INCH / 128,
        coarseStepMm: MM_PER_INCH / 16,
        maxMm: Math.min(variantMax, 6 * MM_PER_INCH),
        sliderRightX: 492,
        vernierSpanMm: (7 / 16) * MM_PER_INCH,
        loupeHalfMm: 9,
        loupeTitle: 'Lupa Óptica Superior • Ampliação 4,5× (Polegada Fracionária 1/128")',
        stepButtons: [
          { label: '-1/16"', deltaMm: -(MM_PER_INCH / 16) },
          { label: '-1/128"', deltaMm: -(MM_PER_INCH / 128) },
          { label: '+1/128"', deltaMm: MM_PER_INCH / 128 },
          { label: '+1/16"', deltaMm: MM_PER_INCH / 16 },
        ],
      };
    case 'analog-0001in':
      return {
        id: 'analog-0001in',
        isInchPrimary: true,
        stepMm: 0.001 * MM_PER_INCH,
        coarseStepMm: 0.025 * MM_PER_INCH,
        maxMm: Math.min(variantMax, 6 * MM_PER_INCH),
        sliderRightX: 492,
        vernierSpanMm: 25 * 0.049 * MM_PER_INCH, // 1.225" = 31.115 mm
        loupeHalfMm: 11,
        loupeTitle: 'Lupa Óptica Superior • Ampliação 4,0× (Polegada Milesimal 0,001")',
        stepButtons: [
          { label: '-0,025"', deltaMm: -(0.025 * MM_PER_INCH) },
          { label: '-0,001"', deltaMm: -(0.001 * MM_PER_INCH) },
          { label: '+0,001"', deltaMm: 0.001 * MM_PER_INCH },
          { label: '+0,025"', deltaMm: 0.025 * MM_PER_INCH },
        ],
      };
    case 'analog-005':
    default:
      return {
        id: 'analog-005',
        isInchPrimary: false,
        stepMm: 0.05,
        coarseStepMm: 1,
        maxMm: Math.min(variantMax, 150),
        sliderRightX: 492,
        vernierSpanMm: 39,
        loupeHalfMm: 14,
        loupeTitle: 'Lupa Óptica • Ampliação 3,5× (Nônio Longo 39 mm / 0,05 mm)',
        stepButtons: [
          { label: '-1,00 mm', deltaMm: -1 },
          { label: '-0,05 mm', deltaMm: -0.05 },
          { label: '+0,05 mm', deltaMm: 0.05 },
          { label: '+1,00 mm', deltaMm: 1 },
        ],
      };
  }
}

export function CaliperCadAnalogView({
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
  const [loupeZoom, setLoupeZoom] = useState<3 | 5 | 7>(5);
  const [loupePanOffsetMm, setLoupePanOffsetMm] = useState(0);

  const spec = useMemo(() => getVariantSpec(variant.id, variant.max), [variant.id, variant.max]);

  // Quantize canonical value in mm to the active variant's exact physical step
  const valueMM = clamp(
    quantizeToResolution(state.rawValue, spec.stepMm),
    variant.min,
    spec.maxMm
  );

  // Parallax visual displacement (mm) when observer angle != 0°
  const parallaxMm = (() => {
    if (Math.abs(state.parallaxAngleDeg) < 0.05) return 0;
    const engineDiff = reading.canonicalApparentValue - reading.canonicalTrueValue;
    if (Math.abs(engineDiff) > 1e-6) return engineDiff;
    return Math.tan((state.parallaxAngleDeg * Math.PI) / 180) * 0.45;
  })();

  const apparentMM = clamp(valueMM + parallaxMm, 0, spec.maxMm);

  const showGuideHighlight = !hideAnswerHints && xrayMode;
  const effectiveHideReadout = hideAnswerHints || hideReadout;

  // Didactic decomposition for all 4 analog variants
  const decomp = useMemo(() => {
    if (spec.id === 'analog-005') {
      const rounded = Number(valueMM.toFixed(2));
      const integerPart = Math.floor(rounded + 1e-9);
      const frac = Number((rounded - integerPart).toFixed(2));
      const vernierIdx = Math.min(19, Math.max(0, Math.round(frac / 0.05)));
      return {
        readoutText: `${formatBrazilianNumber(rounded, 2)} mm`,
        breakdownText: `Escala fixa: ${integerPart} mm + Nônio: ${formatBrazilianNumber(frac, 2)} mm (traço ${vernierIdx})`,
        loupeCoincidenceLabel: `Coincidência: traço ${vernierIdx} (+${formatBrazilianNumber(frac, 2)} mm)`,
        baseMainIndex: integerPart,
        coincidentMainIndex: integerPart + vernierIdx * 2,
        vernierIndex: vernierIdx,
        coincidenceMmFromZero: apparentMM + vernierIdx * (39 / 20),
      };
    }

    if (spec.id === 'analog-002') {
      const rounded = Number(valueMM.toFixed(2));
      const integerPart = Math.floor(rounded + 1e-9);
      const frac = Number((rounded - integerPart).toFixed(2));
      const vernierIdx = Math.min(49, Math.max(0, Math.round(frac / 0.02)));
      return {
        readoutText: `${formatBrazilianNumber(rounded, 2)} mm`,
        breakdownText: `Escala fixa: ${integerPart} mm + Nônio: ${formatBrazilianNumber(frac, 2)} mm (traço ${vernierIdx})`,
        loupeCoincidenceLabel: `Coincidência: traço ${vernierIdx} (+${formatBrazilianNumber(frac, 2)} mm)`,
        baseMainIndex: integerPart,
        coincidentMainIndex: integerPart + vernierIdx,
        vernierIndex: vernierIdx,
        coincidenceMmFromZero: apparentMM + vernierIdx * (49 / 50),
      };
    }

    if (spec.id === 'analog-1-128') {
      const valueIn = valueMM / MM_PER_INCH;
      const total128 = Math.max(0, Math.round(valueIn * 128));
      const sixteenths = Math.floor(total128 / 8);
      const vernierIdx = total128 % 8;
      const baseFormatted = formatFractionalInch(sixteenths / 16);
      return {
        readoutText: formatFractionalInch(total128 / 128),
        breakdownText: `Escala fixa: ${baseFormatted} + Nônio: ${vernierIdx}/128" (traço ${vernierIdx})`,
        loupeCoincidenceLabel: `Coincidência: traço ${vernierIdx} (+${vernierIdx}/128")`,
        baseMainIndex: sixteenths,
        coincidentMainIndex: sixteenths + vernierIdx,
        vernierIndex: vernierIdx,
        coincidenceMmFromZero: apparentMM + vernierIdx * ((7 / 128) * MM_PER_INCH),
      };
    }

    // analog-0001in
    const valueIn = valueMM / MM_PER_INCH;
    const thousandths = Math.max(0, Math.round(valueIn * 1000));
    const baseSteps25 = Math.floor(thousandths / 25);
    const vernierIdx = thousandths % 25;
    const baseIn = baseSteps25 * 0.025;
    const fracIn = vernierIdx * 0.001;
    return {
      readoutText: `${formatBrazilianNumber(thousandths / 1000, 3)}"`,
      breakdownText: `Escala fixa: ${formatBrazilianNumber(baseIn, 3)}" + Nônio: ${formatBrazilianNumber(fracIn, 3)}" (traço ${vernierIdx})`,
      loupeCoincidenceLabel: `Coincidência: traço ${vernierIdx} (+${formatBrazilianNumber(fracIn, 3)}")`,
      baseMainIndex: baseSteps25,
      coincidentMainIndex: baseSteps25 + vernierIdx * 2,
      vernierIndex: vernierIdx,
      coincidenceMmFromZero: apparentMM + vernierIdx * (0.049 * MM_PER_INCH),
    };
  }, [spec.id, valueMM, apparentMM]);

  const translateX = valueMM * CONFIG.PX_PER_MM;
  const vernierParallaxOffsetPx = (apparentMM - valueMM) * CONFIG.PX_PER_MM;

  const updateCaliper = useCallback(
    (nextMM: number) => {
      const clamped = clamp(nextMM, variant.min, spec.maxMm);
      const snapped = quantizeToResolution(clamped, spec.stepMm);
      if (Math.abs(snapped - state.rawValue) > 1e-7) {
        onStateChange({ rawValue: snapped, coupledToWorkpiece: false });
      }
    },
    [variant.min, spec.maxMm, spec.stepMm, state.rawValue, onStateChange]
  );

  // Keyboard arrows ← / → (fine step; Shift = coarse step)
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
        updateCaliper(valueMM + (e.shiftKey ? spec.coarseStepMm : spec.stepMm));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        updateCaliper(valueMM - (e.shiftKey ? spec.coarseStepMm : spec.stepMm));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [valueMM, spec.coarseStepMm, spec.stepMm, updateCaliper]);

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
    const delta = e.shiftKey ? spec.coarseStepMm : spec.stepMm;
    updateCaliper(valueMM + dir * delta);
  };

  const randomMeasure = () => {
    const maxRandomMm = Math.min(120, spec.maxMm * 0.8);
    const steps = Math.floor(Math.random() * (maxRandomMm / spec.stepMm));
    updateCaliper(steps * spec.stepMm);
  };

  // Lower metric main scale ticks (0..200 mm)
  const metricMainTicks = useMemo(() => {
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

  // Upper imperial main scale ticks: 0.025" divisions for analog-0001in, or 1/16" divisions otherwise
  const upperMainTicks = useMemo(() => {
    if (spec.id === 'analog-0001in') {
      const list: Array<{
        idx: number;
        mmPos: number;
        x: number;
        isInch: boolean;
        isTenth: boolean;
        y2: number;
        label: string;
        subLabel: string;
      }> = [];
      const totalSteps = 7 * 40 + 16; // up to 7.4" so 1.225" vernier is supported at 6.000"
      for (let i = 0; i <= totalSteps; i += 1) {
        const mmPos = i * 0.025 * MM_PER_INCH;
        const x = CONFIG.SCALE_ZERO_X + mmPos * CONFIG.PX_PER_MM;
        if (x > CONFIG.BEAM_RIGHT_X - 42) break;
        const isInch = i % 40 === 0;
        const isTenth = i % 4 === 0 && !isInch;
        const h = isInch ? 26 : isTenth ? 18 : 11;
        const tenthDigit = Math.floor((i % 40) / 4);
        list.push({
          idx: i,
          mmPos,
          x,
          isInch,
          isTenth,
          y2: CONFIG.BEAM_TOP_Y + h,
          label: isInch ? String(i / 40) : '',
          subLabel: isTenth && i <= 6 * 40 ? String(tenthDigit) : '',
        });
      }
      return { mode: 'decimal' as const, ticks: list };
    }

    const list: Array<{
      idx: number;
      mmPos: number;
      x: number;
      isInch: boolean;
      isHalf: boolean;
      isQuarter: boolean;
      y2: number;
      label: string;
    }> = [];
    const totalSixteenths = 7 * 16;
    for (let i = 0; i <= totalSixteenths; i += 1) {
      const mmPos = (i / 16) * MM_PER_INCH;
      const x = CONFIG.SCALE_ZERO_X + mmPos * CONFIG.PX_PER_MM;
      if (x > CONFIG.BEAM_RIGHT_X - 42) break;
      const isInch = i % 16 === 0;
      const isHalf = i % 8 === 0 && !isInch;
      const isQuarter = i % 4 === 0 && !isInch && !isHalf;
      const h = isInch ? 24 : isHalf ? 18 : isQuarter ? 14 : 10;
      list.push({
        idx: i,
        mmPos,
        x,
        isInch,
        isHalf,
        isQuarter,
        y2: CONFIG.BEAM_TOP_Y + h,
        label: isInch ? String(i / 16) : '',
      });
    }
    return { mode: 'fractional' as const, ticks: list };
  }, [spec.id]);

  // Lower metric vernier ticks (50 div / 49 mm for analog-002; 20 div / 39 mm for others)
  const lowerVernierTicks = useMemo(() => {
    const is002 = spec.id === 'analog-002';
    const divs = is002 ? 50 : 20;
    const spanMm = is002 ? 49 : 39;
    const stepMm = spanMm / divs;
    const majorEvery = is002 ? 5 : 2;
    const list: Array<{ i: number; mmOffset: number; x: number; isMajor: boolean; label: string }> = [];
    for (let i = 0; i <= divs; i += 1) {
      const mmOffset = i * stepMm;
      const isMajor = i % majorEvery === 0;
      const labelNum = i / majorEvery;
      list.push({
        i,
        mmOffset,
        x: CONFIG.SCALE_ZERO_X + mmOffset * CONFIG.PX_PER_MM,
        isMajor,
        label: isMajor ? String(labelNum) : '',
      });
    }
    return list;
  }, [spec.id]);

  // Upper imperial vernier ticks (25 div / 1.225" for analog-0001in; 8 div / 7/16" otherwise)
  const upperVernierTicks = useMemo(() => {
    if (spec.id === 'analog-0001in') {
      const stepMm = 0.049 * MM_PER_INCH;
      const list: Array<{ i: number; mmOffset: number; x: number; isMajor: boolean; label: string }> = [];
      for (let i = 0; i <= 25; i += 1) {
        const mmOffset = i * stepMm;
        const isMajor = i % 5 === 0;
        list.push({
          i,
          mmOffset,
          x: CONFIG.SCALE_ZERO_X + mmOffset * CONFIG.PX_PER_MM,
          isMajor,
          label: isMajor ? String(i) : '',
        });
      }
      return { engraving: '.001"', ticks: list };
    }

    const stepMm = (7 / 128) * MM_PER_INCH;
    const list: Array<{ i: number; mmOffset: number; x: number; isMajor: boolean; label: string }> = [];
    for (let i = 0; i <= 8; i += 1) {
      const mmOffset = i * stepMm;
      const isMajor = i % 2 === 0;
      list.push({
        i,
        mmOffset,
        x: CONFIG.SCALE_ZERO_X + mmOffset * CONFIG.PX_PER_MM,
        isMajor,
        label: isMajor ? String(i) : '',
      });
    }
    return { engraving: '1/128 in', ticks: list };
  }, [spec.id]);

  // Virtual brass workpiece clamped between external jaws
  const workpieceActualMm = clamp(workpiece.nominal + workpiece.baseDeviation, 4, spec.maxMm - 2);
  const workpieceWidthPx = workpieceActualMm * CONFIG.PX_PER_MM;

  // Dynamic notched depth rod emerging from the right end of the beam
  const depthRodLengthPx = Math.min(118, 22 + translateX * 0.09);
  const depthRodTipX = CONFIG.BEAM_RIGHT_X + depthRodLengthPx;

  // Optical Loupe window (in mm from SCALE_ZERO_X), scaled by interactive zoom (3x / 5x / 7x) + pan
  const baseLoupeCenterMm = hideAnswerHints
    ? apparentMM + spec.vernierSpanMm * 0.45
    : decomp.coincidenceMmFromZero;
  const loupeCenterMm = clamp(
    baseLoupeCenterMm + loupePanOffsetMm,
    apparentMM - 2,
    apparentMM + spec.vernierSpanMm + 2
  );
  const zoomFactor = loupeZoom === 3 ? 1.35 : loupeZoom === 7 ? 0.62 : 0.92;
  const loupeHalfMm = spec.loupeHalfMm * zoomFactor;
  const loupeStartMm = Math.max(-2, loupeCenterMm - loupeHalfMm);
  const loupeEndMm = loupeStartMm + loupeHalfMm * 2;
  const loupePxPerMm = 720 / (loupeEndMm - loupeStartMm);
  const loupeReticleX = CONFIG.SCALE_ZERO_X + loupeCenterMm * CONFIG.PX_PER_MM;
  const loupeReticleY = spec.isInchPrimary ? CONFIG.BEAM_TOP_Y : CONFIG.BEAM_BOTTOM_Y;

  const sliderLeftX = CONFIG.JAW_ZERO_X;
  const sliderRightX = spec.sliderRightX;
  const thumbWheelCx = sliderRightX - 42;

  return (
    <div className="w-full space-y-3">
      {/* Precision Readout & Pedagogical Controls Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-slate-700/80 bg-[#181B21] px-4 py-3 text-slate-100">
        <div className="flex flex-wrap items-baseline gap-3.5 rounded-sm border border-slate-700 bg-[#0B0D10] px-4 py-2">
          <span
            className="font-mono text-2xl font-bold tracking-wide text-[#38BDF8] tabular-nums"
            data-testid={`caliper-${spec.id}-readout`}
          >
            {effectiveHideReadout
              ? spec.isInchPrimary
                ? '?,???"'
                : '??,?? mm'
              : decomp.readoutText}
          </span>
          <span className="text-xs text-slate-400">
            {effectiveHideReadout
              ? 'Modo avaliação ativo — faça a leitura na escala'
              : decomp.breakdownText}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {spec.stepButtons.map((btn) => (
            <button
              key={btn.label}
              type="button"
              onClick={() => updateCaliper(valueMM + btn.deltaMm)}
              className="rounded-sm border border-slate-700 bg-[#232832] px-2.5 py-1.5 font-mono text-xs font-semibold text-slate-100 transition-colors hover:border-[#38BDF8] hover:bg-[#2E3542]"
            >
              {btn.label}
            </button>
          ))}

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
          className="mx-auto block h-auto min-w-[960px] w-full max-w-[1580px]"
          role="img"
          aria-label={`Simulador de Paquímetro Universal analógico ${variant.label}`}
        >
          <defs>
            <linearGradient id={`cad-beam-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#d5dae0" />
              <stop offset="22%" stopColor="#e7ebef" />
              <stop offset="55%" stopColor="#dce1e7" />
              <stop offset="88%" stopColor="#cfd5dc" />
              <stop offset="100%" stopColor="#bfc6cf" />
            </linearGradient>

            <linearGradient id={`cad-jaw-${uid}`} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#c5cbd3" />
              <stop offset="45%" stopColor="#dee3e8" />
              <stop offset="85%" stopColor="#d4dae0" />
              <stop offset="100%" stopColor="#bcc3cc" />
            </linearGradient>

            <linearGradient id={`cad-tip-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#8d939b" />
              <stop offset="30%" stopColor="#a7adb5" />
              <stop offset="100%" stopColor="#9aa0a8" />
            </linearGradient>

            {/* Active bevel uses high-contrast satin-silver; secondary bevel is slightly darker */}
            <linearGradient id={`cad-bevel-active-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#b9bfc7" />
              <stop offset="25%" stopColor="#c6ccd4" />
              <stop offset="100%" stopColor="#aeb5be" />
            </linearGradient>

            <linearGradient id={`cad-bevel-muted-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#9399a1" />
              <stop offset="100%" stopColor="#828890" />
            </linearGradient>

            <linearGradient id={`cad-slider-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#e6eaee" />
              <stop offset="50%" stopColor="#d8dde3" />
              <stop offset="100%" stopColor="#c2c8d0" />
            </linearGradient>

            <linearGradient id={`cad-brass-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#d9be5b" />
              <stop offset="50%" stopColor="#c9aa42" />
              <stop offset="100%" stopColor="#a58627" />
            </linearGradient>

            <pattern id={`cad-diamond-knurl-${uid}`} width="6" height="6" patternUnits="userSpaceOnUse">
              <rect width="6" height="6" fill="#bfc5cd" />
              <path d="M 0,0 L 6,6 M 6,0 L 0,6" stroke="#5b626b" strokeWidth="0.9" />
              <path d="M 3,0 L 6,3 M 0,3 L 3,6" stroke="#eceff3" strokeWidth="0.5" opacity="0.7" />
            </pattern>

            <pattern id={`cad-wheel-knurl-${uid}`} width="3" height="8" patternUnits="userSpaceOnUse">
              <rect width="3" height="8" fill="#cfd4db" />
              <line x1="1.5" y1="0" x2="1.5" y2="8" stroke="#7d848e" strokeWidth="0.9" />
            </pattern>

            <filter id={`cad-drop-shadow-${uid}`} x="-6%" y="-6%" width="116%" height="122%">
              <feDropShadow dx="1" dy="4" stdDeviation="3.5" floodColor="#1e293b" floodOpacity="0.22" />
            </filter>
          </defs>

          {/* ================= CAMADA 1: HASTE DE PROFUNDIDADE MÓVEL ================= */}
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

          {/* ================= CAMADA 2: PEÇA VIRTUAL DE LATÃO ================= */}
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
            {/* Orelha fixa superior */}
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
            <polygon
              points="103,18 124,42 132,74 110,74 103,68"
              fill="#b0b7c0"
              opacity={0.55}
            />

            {/* Bico fixo inferior */}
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
            <path
              d="M 118,426 L 148,426 L 148,490 Q 128,488 120,462 Z"
              fill={`url(#cad-tip-${uid})`}
              stroke="#7b828b"
              strokeWidth={0.7}
            />

            {/* Régua guia de latão (Guia.SLDPRT) */}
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

            {/* Corpo da régua fixa cromo-acetinada */}
            <rect
              x={68}
              y={CONFIG.BEAM_TOP_Y}
              width={CONFIG.BEAM_RIGHT_X - 68}
              height={CONFIG.BEAM_BOTTOM_Y - CONFIG.BEAM_TOP_Y}
              fill={`url(#cad-beam-${uid})`}
              stroke="#8b949e"
              strokeWidth={1}
            />
            <line
              x1={68}
              y1={CONFIG.BEAM_TOP_Y + 1}
              x2={CONFIG.BEAM_RIGHT_X}
              y2={CONFIG.BEAM_TOP_Y + 1}
              stroke="#ffffff"
              strokeOpacity={0.7}
              strokeWidth={1}
            />

            {/* Gravação institucional dourada à esquerda do zero */}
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

            {/* Unidades gravadas no lado direito */}
            <text
              x={CONFIG.BEAM_RIGHT_X - 48}
              y={156}
              textAnchor="end"
              fontSize="9.5"
              fontFamily="'Segoe UI', sans-serif"
              fontWeight="700"
              fill={spec.isInchPrimary ? '#0f172a' : '#475569'}
            >
              in
            </text>
            <text
              x={CONFIG.BEAM_RIGHT_X - 48}
              y={214}
              textAnchor="end"
              fontSize="9.5"
              fontFamily="'Segoe UI', sans-serif"
              fontWeight="700"
              fill={!spec.isInchPrimary ? '#0f172a' : '#475569'}
            >
              mm
            </text>

            {/* Dois parafusos Phillips do fim de curso */}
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

            {/* Escala superior (Polegadas: 1/16" ou 0,025") */}
            <g id="upper-main-scale-ticks" opacity={spec.isInchPrimary ? 1 : 0.72}>
              {upperMainTicks.mode === 'decimal'
                ? upperMainTicks.ticks.map((it) => {
                    const isBaseH =
                      spec.isInchPrimary && showGuideHighlight && it.idx === decomp.baseMainIndex;
                    const isMatchH =
                      spec.isInchPrimary &&
                      showGuideHighlight &&
                      it.idx === decomp.coincidentMainIndex;
                    const stroke = isMatchH ? '#059669' : isBaseH ? '#ea580c' : '#1e293b';
                    const sw = isMatchH || isBaseH ? 2.4 : it.isInch ? 1.35 : it.isTenth ? 1.05 : 0.7;
                    return (
                      <g key={`in-dec-${it.idx}`}>
                        <line
                          x1={it.x}
                          y1={CONFIG.BEAM_TOP_Y}
                          x2={it.x}
                          y2={it.y2}
                          stroke={stroke}
                          strokeWidth={sw}
                        />
                        {it.label && (
                          <text
                            x={it.x + (it.idx === 0 ? 0 : 4)}
                            y={CONFIG.BEAM_TOP_Y + 38}
                            textAnchor={it.idx === 0 ? 'middle' : 'start'}
                            fontSize="12"
                            fontFamily="'Arial Narrow', 'Segoe UI', sans-serif"
                            fontWeight="700"
                            fill={isBaseH ? '#ea580c' : '#0f172a'}
                          >
                            {it.label}
                          </text>
                        )}
                        {it.subLabel && (
                          <text
                            x={it.x}
                            y={CONFIG.BEAM_TOP_Y + 28}
                            textAnchor="middle"
                            fontSize="8.5"
                            fontFamily="'Arial Narrow', 'Segoe UI', sans-serif"
                            fontWeight="700"
                            fill={isBaseH ? '#ea580c' : '#334155'}
                          >
                            {it.subLabel}
                          </text>
                        )}
                      </g>
                    );
                  })
                : upperMainTicks.ticks.map((it) => {
                    const isBaseH =
                      spec.isInchPrimary && showGuideHighlight && it.idx === decomp.baseMainIndex;
                    const isMatchH =
                      spec.isInchPrimary &&
                      showGuideHighlight &&
                      it.idx === decomp.coincidentMainIndex;
                    const stroke = isMatchH ? '#059669' : isBaseH ? '#ea580c' : '#1e293b';
                    const sw = isMatchH || isBaseH ? 2.4 : it.isInch ? 1.3 : 0.8;
                    return (
                      <g key={`in-frac-${it.idx}`}>
                        <line
                          x1={it.x}
                          y1={CONFIG.BEAM_TOP_Y}
                          x2={it.x}
                          y2={it.y2}
                          stroke={stroke}
                          strokeWidth={sw}
                        />
                        {it.isHalf && <circle cx={it.x} cy={it.y2 + 4} r={1.1} fill="#475569" />}
                        {it.label && (
                          <text
                            x={it.x + (it.idx === 0 ? 0 : 5)}
                            y={CONFIG.BEAM_TOP_Y + 35}
                            textAnchor={it.idx === 0 ? 'middle' : 'start'}
                            fontSize="11.5"
                            fontFamily="'Arial Narrow', 'Segoe UI', sans-serif"
                            fontWeight="700"
                            fill={isBaseH ? '#ea580c' : '#1e293b'}
                          >
                            {it.label}
                          </text>
                        )}
                      </g>
                    );
                  })}
            </g>

            {/* Escala inferior métrica (0 a 200 mm) */}
            <g id="main-scale-ticks" opacity={!spec.isInchPrimary ? 1 : 0.62}>
              {metricMainTicks.map((t) => {
                const isIntHighlight =
                  !spec.isInchPrimary && showGuideHighlight && t.mm === decomp.baseMainIndex;
                const isMatchHighlight =
                  !spec.isInchPrimary && showGuideHighlight && t.mm === decomp.coincidentMainIndex;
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
                    {t.isMajor && t.mm <= 150 && (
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

          {/* ================= CAMADA 4: CURSOR MÓVEL COM FRENTE ABERTA ================= */}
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
            {/* Orelha móvel superior */}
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

            {/* Parafuso de trava recartilhado superior */}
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

            {/* Dois parafusos de regulagem da guia */}
            {[210, sliderRightX - 46].map((sx, idx) => (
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

            {/* Barra SUPERIOR do cursor (estritamente acima de y = 128) */}
            <rect
              x={sliderLeftX}
              y={92}
              width={sliderRightX - sliderLeftX}
              height={11}
              fill={`url(#cad-slider-${uid})`}
              stroke="#8b949e"
              strokeWidth={0.9}
            />
            {/* Chanfro superior do nônio em polegadas */}
            <rect
              x={sliderLeftX}
              y={102}
              width={sliderRightX - sliderLeftX}
              height={CONFIG.BEAM_TOP_Y - 102}
              fill={
                spec.isInchPrimary
                  ? `url(#cad-bevel-active-${uid})`
                  : `url(#cad-bevel-muted-${uid})`
              }
              stroke="#64748b"
              strokeWidth={0.8}
            />

            {/* Traços do nônio SUPERIOR (1/128" ou 0,001") */}
            <g
              id="upper-vernier-ticks"
              transform={`translate(${spec.isInchPrimary ? vernierParallaxOffsetPx.toFixed(2) : '0'}, 0)`}
              opacity={spec.isInchPrimary ? 1 : 0.82}
            >
              {upperVernierTicks.ticks.map((vt) => {
                const isMatch =
                  spec.isInchPrimary && showGuideHighlight && vt.i === decomp.vernierIndex;
                const isZero = spec.isInchPrimary && showGuideHighlight && vt.i === 0;
                const stroke = isMatch ? '#059669' : isZero ? '#ea580c' : '#1e293b';
                const sw = isMatch || isZero ? 2.4 : vt.isMajor ? 1.25 : 0.8;
                return (
                  <g key={`uv-${vt.i}`}>
                    <line
                      x1={vt.x}
                      y1={CONFIG.BEAM_TOP_Y}
                      x2={vt.x}
                      y2={vt.isMajor ? CONFIG.BEAM_TOP_Y - 16 : CONFIG.BEAM_TOP_Y - 10}
                      stroke={stroke}
                      strokeWidth={sw}
                    />
                    {vt.label && (
                      <text
                        x={vt.x}
                        y={110}
                        textAnchor="middle"
                        fontSize="8.5"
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
              <text
                x={sliderRightX - 12}
                y={121}
                textAnchor="end"
                fontSize="8.5"
                fontFamily="'Segoe UI', sans-serif"
                fontWeight="700"
                fill="#1e293b"
              >
                {upperVernierTicks.engraving}
              </text>
            </g>

            {/* Impulsor circular recartilhado inferior */}
            <path
              d={`M ${thumbWheelCx - 28},296 A 28,28 0 0,0 ${thumbWheelCx + 28},296 Z`}
              fill={`url(#cad-wheel-knurl-${uid})`}
              stroke="#7d848e"
              strokeWidth={1}
            />

            {/* Bico móvel inferior */}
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
            <path
              d="M 148,426 L 178,426 L 176,462 Q 168,488 148,490 Z"
              fill={`url(#cad-tip-${uid})`}
              stroke="#7b828b"
              strokeWidth={0.7}
            />

            {/* Barra INFERIOR do cursor (chanfro do nônio métrico + corpo) */}
            <rect
              x={sliderLeftX}
              y={CONFIG.BEAM_BOTTOM_Y}
              width={sliderRightX - sliderLeftX}
              height={34}
              fill={
                !spec.isInchPrimary
                  ? `url(#cad-bevel-active-${uid})`
                  : `url(#cad-bevel-muted-${uid})`
              }
              stroke="#7c848e"
              strokeWidth={0.9}
            />
            <rect
              x={sliderLeftX}
              y={CONFIG.BEAM_BOTTOM_Y + 34}
              width={sliderRightX - sliderLeftX}
              height={22}
              fill={`url(#cad-slider-${uid})`}
              stroke="#8b949e"
              strokeWidth={0.9}
            />
            <line
              x1={sliderLeftX + 1}
              y1={CONFIG.BEAM_BOTTOM_Y + 35}
              x2={sliderRightX - 1}
              y2={CONFIG.BEAM_BOTTOM_Y + 35}
              stroke="#ffffff"
              strokeOpacity={0.7}
              strokeWidth={1}
            />

            {/* Gravação métrica no chanfro inferior direito */}
            <text
              x={sliderRightX - 12}
              y={CONFIG.BEAM_BOTTOM_Y + 21}
              textAnchor="end"
              fontSize="8.5"
              fontFamily="'Segoe UI', sans-serif"
              fontWeight="700"
              fill="#334155"
            >
              {spec.id === 'analog-002' ? '0,02mm' : '0,05mm'}
            </text>

            {/* Área transparente sobre o vão aberto para facilitar o arraste */}
            <rect
              x={sliderLeftX}
              y={CONFIG.BEAM_TOP_Y}
              width={sliderRightX - sliderLeftX}
              height={CONFIG.BEAM_BOTTOM_Y - CONFIG.BEAM_TOP_Y}
              fill="transparent"
            />

            {/* Traços do nônio INFERIOR métrico */}
            <g
              id="vernier-scale-ticks"
              transform={`translate(${!spec.isInchPrimary ? vernierParallaxOffsetPx.toFixed(2) : '0'}, 0)`}
              opacity={!spec.isInchPrimary ? 1 : 0.65}
            >
              {lowerVernierTicks.map((vt) => {
                const isMatch =
                  !spec.isInchPrimary && showGuideHighlight && vt.i === decomp.vernierIndex;
                const isZero = !spec.isInchPrimary && showGuideHighlight && vt.i === 0;
                const stroke = isMatch ? '#059669' : isZero ? '#ea580c' : '#1e293b';
                const strokeWidth =
                  isMatch || isZero ? 2.4 : vt.isMajor ? 1.25 : spec.id === 'analog-002' ? 0.65 : 0.85;
                return (
                  <g key={`lv-${vt.i}`}>
                    <line
                      x1={vt.x}
                      y1={CONFIG.BEAM_BOTTOM_Y}
                      x2={vt.x}
                      y2={vt.isMajor ? CONFIG.BEAM_BOTTOM_Y + 18 : CONFIG.BEAM_BOTTOM_Y + 11}
                      stroke={stroke}
                      strokeWidth={strokeWidth}
                    />
                    {vt.isMajor && (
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
          {/* Optical Target Reticle over the magnified vernier region when Loupe is active */}
          {state.magnifierOpen && (
            <g pointerEvents="none" aria-hidden="true">
              <circle
                cx={loupeReticleX}
                cy={loupeReticleY}
                r={34}
                fill="#D95D00"
                fillOpacity={0.08}
                stroke="#D95D00"
                strokeWidth={2.5}
              />
              <circle
                cx={loupeReticleX}
                cy={loupeReticleY}
                r={40}
                fill="none"
                stroke="#D95D00"
                strokeWidth={1.3}
                strokeDasharray="5 4"
                opacity={0.75}
              />
              <line
                x1={loupeReticleX}
                y1={loupeReticleY + (spec.isInchPrimary ? -40 : 40)}
                x2={loupeReticleX}
                y2={spec.isInchPrimary ? 10 : CONFIG.VIEW_H - 8}
                stroke="#D95D00"
                strokeWidth={1.6}
                strokeDasharray="4 4"
                opacity={0.7}
              />
            </g>
          )}
        </svg>
      </div>

      {/* Dedicated Full-Width Optical Loupe Panel (always visible outside horizontal scroll) */}
      {state.magnifierOpen && (
        <div className="mx-auto w-full max-w-[880px]">
          <div className="overflow-hidden rounded-sm border-2 border-[#D95D00] bg-[#0B0F14] shadow-xl">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-3 py-1.5 font-mono text-[11px] font-bold uppercase tracking-wider">
              <span className="text-slate-100">
                🔍 {spec.loupeTitle.replace(/Ampliação [\d,]+×/, `Ampliação ${loupeZoom},0×`)}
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
                      : 'Inspeção de Coincidência'
                    : decomp.loupeCoincidenceLabel}
                </span>
              </div>
            </div>

            <svg
              viewBox="0 0 740 132"
              className="block h-auto w-full bg-[#F8FAFC]"
              role="img"
              aria-label={`Lupa óptica ampliada ${variant.label}`}
            >
              <defs>
                <linearGradient id={`loupe-beam-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
                  <stop offset="0%" stopColor="#e7ebef" />
                  <stop offset="100%" stopColor="#cfd5dc" />
                </linearGradient>
                <linearGradient id={`loupe-bevel-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
                  <stop offset="0%" stopColor="#c6ccd4" />
                  <stop offset="100%" stopColor="#aeb5be" />
                </linearGradient>
              </defs>

              {!spec.isInchPrimary ? (
                <>
                  {/* LOWER SEAM LOUPE (mm): Beam on top (0..66), Vernier on bottom (66..132) */}
                  <rect x={0} y={0} width={740} height={66} fill={`url(#loupe-beam-${uid})`} />
                  <rect x={0} y={66} width={740} height={66} fill={`url(#loupe-bevel-${uid})`} />
                  <line x1={0} y1={66} x2={740} y2={66} stroke="#475569" strokeWidth={1.4} />
                  <line x1={370} y1={0} x2={370} y2={132} stroke="#D95D00" strokeWidth={1} strokeDasharray="3 3" opacity={0.4} />

                  {metricMainTicks
                    .filter((t) => t.mm >= Math.floor(loupeStartMm) && t.mm <= Math.ceil(loupeEndMm))
                    .map((t) => {
                      const lx = 10 + (t.mm - loupeStartMm) * loupePxPerMm;
                      const isIntH = showGuideHighlight && t.mm === decomp.baseMainIndex;
                      const isMatchH = showGuideHighlight && t.mm === decomp.coincidentMainIndex;
                      return (
                        <g key={`l-m-${t.mm}`}>
                          <line
                            x1={lx}
                            y1={t.isMajor ? 24 : t.isMedium ? 36 : 45}
                            x2={lx}
                            y2={66}
                            stroke={isMatchH ? '#059669' : isIntH ? '#ea580c' : '#1e293b'}
                            strokeWidth={isMatchH || isIntH ? 3.2 : t.isMajor ? 2 : 1.2}
                          />
                          {t.isMajor && (
                            <text
                              x={lx}
                              y={17}
                              textAnchor="middle"
                              fontSize="13.5"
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

                  {lowerVernierTicks.map((vt) => {
                    const posMm = apparentMM + vt.mmOffset;
                    if (posMm < loupeStartMm - 1 || posMm > loupeEndMm + 1) return null;
                    const lx = 10 + (posMm - loupeStartMm) * loupePxPerMm;
                    const isMatchH = showGuideHighlight && vt.i === decomp.vernierIndex;
                    const isZeroH = showGuideHighlight && vt.i === 0;
                    return (
                      <g key={`l-v-${vt.i}`}>
                        <line
                          x1={lx}
                          y1={66}
                          x2={lx}
                          y2={vt.isMajor ? 102 : 90}
                          stroke={isMatchH ? '#059669' : isZeroH ? '#ea580c' : '#1e293b'}
                          strokeWidth={isMatchH || isZeroH ? 3.2 : vt.isMajor ? 2 : 1.15}
                        />
                        {vt.isMajor && (
                          <text
                            x={lx}
                            y={121}
                            textAnchor="middle"
                            fontSize="13.5"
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
                </>
              ) : (
                <>
                  {/* UPPER SEAM LOUPE (in): Upper Vernier on top (0..66), Upper Beam on bottom (66..132) */}
                  <rect x={0} y={0} width={740} height={66} fill={`url(#loupe-bevel-${uid})`} />
                  <rect x={0} y={66} width={740} height={66} fill={`url(#loupe-beam-${uid})`} />
                  <line x1={0} y1={66} x2={740} y2={66} stroke="#475569" strokeWidth={1.4} />
                  <line x1={370} y1={0} x2={370} y2={132} stroke="#D95D00" strokeWidth={1} strokeDasharray="3 3" opacity={0.4} />

                  {upperVernierTicks.ticks.map((vt) => {
                    const posMm = apparentMM + vt.mmOffset;
                    if (posMm < loupeStartMm - 1 || posMm > loupeEndMm + 1) return null;
                    const lx = 10 + (posMm - loupeStartMm) * loupePxPerMm;
                    const isMatchH = showGuideHighlight && vt.i === decomp.vernierIndex;
                    const isZeroH = showGuideHighlight && vt.i === 0;
                    return (
                      <g key={`lu-v-${vt.i}`}>
                        <line
                          x1={lx}
                          y1={vt.isMajor ? 28 : 41}
                          x2={lx}
                          y2={66}
                          stroke={isMatchH ? '#059669' : isZeroH ? '#ea580c' : '#1e293b'}
                          strokeWidth={isMatchH || isZeroH ? 3.2 : vt.isMajor ? 2 : 1.2}
                        />
                        {vt.label && (
                          <text
                            x={lx}
                            y={20}
                            textAnchor="middle"
                            fontSize="13.5"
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

                  {upperMainTicks.mode === 'decimal'
                    ? upperMainTicks.ticks
                        .filter((t) => t.mmPos >= loupeStartMm - 1 && t.mmPos <= loupeEndMm + 1)
                        .map((t) => {
                          const lx = 10 + (t.mmPos - loupeStartMm) * loupePxPerMm;
                          const isBaseH = showGuideHighlight && t.idx === decomp.baseMainIndex;
                          const isMatchH =
                            showGuideHighlight && t.idx === decomp.coincidentMainIndex;
                          return (
                            <g key={`lu-md-${t.idx}`}>
                              <line
                                x1={lx}
                                y1={66}
                                x2={lx}
                                y2={t.isInch ? 104 : t.isTenth ? 94 : 84}
                                stroke={isMatchH ? '#059669' : isBaseH ? '#ea580c' : '#1e293b'}
                                strokeWidth={isMatchH || isBaseH ? 3.2 : t.isInch ? 2.2 : 1.2}
                              />
                              {(t.label || t.subLabel) && (
                                <text
                                  x={lx}
                                  y={121}
                                  textAnchor="middle"
                                  fontSize={t.label ? '13.5' : '11'}
                                  fontFamily="'Arial Narrow', 'Segoe UI', sans-serif"
                                  fontWeight="700"
                                  fill={isBaseH ? '#ea580c' : '#1e293b'}
                                >
                                  {t.label ? `${t.label}"` : t.subLabel}
                                </text>
                              )}
                            </g>
                          );
                        })
                    : upperMainTicks.ticks
                        .filter((t) => t.mmPos >= loupeStartMm - 1 && t.mmPos <= loupeEndMm + 1)
                        .map((t) => {
                          const lx = 10 + (t.mmPos - loupeStartMm) * loupePxPerMm;
                          const isBaseH = showGuideHighlight && t.idx === decomp.baseMainIndex;
                          const isMatchH =
                            showGuideHighlight && t.idx === decomp.coincidentMainIndex;
                          return (
                            <g key={`lu-mf-${t.idx}`}>
                              <line
                                x1={lx}
                                y1={66}
                                x2={lx}
                                y2={t.isInch ? 104 : t.isHalf ? 96 : t.isQuarter ? 90 : 82}
                                stroke={isMatchH ? '#059669' : isBaseH ? '#ea580c' : '#1e293b'}
                                strokeWidth={isMatchH || isBaseH ? 3.2 : t.isInch ? 2.2 : 1.25}
                              />
                              {t.label && (
                                <text
                                  x={lx}
                                  y={121}
                                  textAnchor="middle"
                                  fontSize="13.5"
                                  fontFamily="'Arial Narrow', 'Segoe UI', sans-serif"
                                  fontWeight="700"
                                  fill={isBaseH ? '#ea580c' : '#1e293b'}
                                >
                                  {`${t.label}"`}
                                </text>
                              )}
                            </g>
                          );
                        })}
                </>
              )}
            </svg>

            {/* Loupe Pan Controls so students can scan across the whole vernier */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 bg-[#10141B] px-3 py-1.5 text-[11px] text-slate-300">
              <label className="flex flex-1 items-center gap-2 font-mono">
                <span className="shrink-0 text-slate-400">VARRER NÔNIO:</span>
                <input
                  type="range"
                  min={-Math.round(spec.vernierSpanMm)}
                  max={Math.round(spec.vernierSpanMm)}
                  step={0.5}
                  value={loupePanOffsetMm}
                  onChange={(e) => setLoupePanOffsetMm(Number(e.target.value))}
                  className="h-1.5 w-full max-w-[260px] cursor-pointer accent-[#D95D00]"
                  aria-label="Deslizar campo de visão da lupa ao longo do nônio"
                />
              </label>
              <button
                type="button"
                onClick={() => setLoupePanOffsetMm(0)}
                className="rounded-sm border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-200 hover:border-[#D95D00]"
              >
                {hideAnswerHints ? 'Centralizar Nônio' : 'Focar Coincidência'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Subtle Interaction Hint */}
      <p className="text-center text-[11px] text-[var(--lab-ink-subtle)]">
        Arraste o cursor metálico com o mouse/toque, role o scroll, use os botões de passo ou as
        setas <kbd className="rounded border border-[var(--lab-border)] px-1 font-mono">←</kbd>{' '}
        <kbd className="rounded border border-[var(--lab-border)] px-1 font-mono">→</kbd> do
        teclado (segure <kbd className="rounded border border-[var(--lab-border)] px-1 font-mono">Shift</kbd> para passo grosso).
      </p>
    </div>
  );
}
