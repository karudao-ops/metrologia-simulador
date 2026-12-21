'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { InstrumentRenderProps } from '@/domain/types';
import { clamp, formatBrazilianNumber } from '@/domain/units';

interface IsoRoughnessSample {
  grade: string;
  raUm: number;
  typicalRzUm: number;
  process: string;
  texturePitchPx: number;
  grooveOpacity: number;
  application: string;
}

const ISO_ROUGHNESS_SAMPLES: IsoRoughnessSample[] = [
  {
    grade: 'N4',
    raUm: 0.2,
    typicalRzUm: 1.0,
    process: 'Lapidado / Brunido',
    texturePitchPx: 2.5,
    grooveOpacity: 0.16,
    application: 'Sedes de válvulas e blocos padrão',
  },
  {
    grade: 'N5',
    raUm: 0.4,
    typicalRzUm: 1.9,
    process: 'Retificado Fino',
    texturePitchPx: 3.5,
    grooveOpacity: 0.24,
    application: 'Colos de rolamento e hastes hidráulicas',
  },
  {
    grade: 'N6',
    raUm: 0.8,
    typicalRzUm: 3.8,
    process: 'Retificado Comum',
    texturePitchPx: 4.8,
    grooveOpacity: 0.34,
    application: 'Eixos de precisão e guias deslizantes',
  },
  {
    grade: 'N7',
    raUm: 1.6,
    typicalRzUm: 7.6,
    process: 'Torneado Fino',
    texturePitchPx: 6.4,
    grooveOpacity: 0.44,
    application: 'Superfícies usinadas de acoplamento',
  },
  {
    grade: 'N8',
    raUm: 3.2,
    typicalRzUm: 15.2,
    process: 'Fresado / Torneado',
    texturePitchPx: 8.5,
    grooveOpacity: 0.56,
    application: 'Flanges, tampas e faces de apoio',
  },
  {
    grade: 'N9',
    raUm: 6.3,
    typicalRzUm: 29.0,
    process: 'Desbaste Fino',
    texturePitchPx: 11,
    grooveOpacity: 0.68,
    application: 'Peças estruturais sem ajuste crítico',
  },
  {
    grade: 'N10',
    raUm: 12.5,
    typicalRzUm: 56.0,
    process: 'Desbaste Grosso',
    texturePitchPx: 14,
    grooveOpacity: 0.82,
    application: 'Pré-usinagem e faces livres',
  },
];

function inferIsoGrade(raUm: number): IsoRoughnessSample {
  for (const sample of ISO_ROUGHNESS_SAMPLES) {
    if (raUm <= sample.raUm * 1.18) {
      return sample;
    }
  }
  return ISO_ROUGHNESS_SAMPLES[ISO_ROUGHNESS_SAMPLES.length - 1];
}

interface ProfilePoint {
  x: number;
  y: number;
}

/**
 * Deterministic micro-roughness waveform generator scaled precisely to Ra and Rz
 * across 5 cutoff sampling lengths (ln = 5 * lambda_c).
 */
function buildMicroProfile(
  raUm: number,
  rzUm: number,
  cutoffMm: 0.25 | 0.8 | 2.5,
  scanPositionMm: number,
  sampleCount = 220
): {
  points: ProfilePoint[];
  maxPeak: ProfilePoint;
  minValley: ProfilePoint;
  maxAbsUm: number;
} {
  const safeRa = Math.max(raUm, 0.05);
  const safeRz = Math.max(rzUm, safeRa * 3.8);
  const phaseShift = scanPositionMm * 0.13;
  const freqFactor = cutoffMm === 0.25 ? 1.35 : cutoffMm === 0.8 ? 1.0 : 0.72;

  const raw: number[] = [];
  for (let i = 0; i < sampleCount; i++) {
    const t = i / (sampleCount - 1);
    const wave =
      0.52 * Math.sin(2 * Math.PI * (7 * freqFactor * t) + phaseShift) +
      0.34 * Math.sin(2 * Math.PI * (17 * freqFactor * t) + 1.1 + phaseShift * 1.7) +
      0.24 * Math.cos(2 * Math.PI * (31 * freqFactor * t) + 2.3 - phaseShift * 0.9) +
      0.16 * Math.sin(2 * Math.PI * (53 * freqFactor * t) + 0.5) +
      0.12 * Math.cos(2 * Math.PI * (89 * freqFactor * t) + 1.9);
    raw.push(wave);
  }

  const mean = raw.reduce((acc, v) => acc + v, 0) / raw.length;
  const centered = raw.map((v) => v - mean);

  const meanAbs = centered.reduce((acc, v) => acc + Math.abs(v), 0) / centered.length || 1;
  const scaled = centered.map((v) => (v / meanAbs) * safeRa);

  const currMax = Math.max(...scaled);
  const currMin = Math.min(...scaled);
  const currSpan = Math.max(currMax - currMin, 0.01);
  const spanBoost = clamp(safeRz / currSpan, 0.82, 1.32);

  const points: ProfilePoint[] = scaled.map((v, i) => ({
    x: i / (sampleCount - 1),
    y: v * (0.65 + 0.35 * spanBoost),
  }));

  let maxPeak = points[0];
  let minValley = points[0];
  for (const pt of points) {
    if (pt.y > maxPeak.y) maxPeak = pt;
    if (pt.y < minValley.y) minValley = pt;
  }

  const maxAbsUm = Math.max(Math.abs(maxPeak.y), Math.abs(minValley.y), safeRa * 2.5);
  return { points, maxPeak, minValley, maxAbsUm };
}

export function RoughnessTesterInstrument({
  variant,
  state,
  reading,
  workpiece,
  hideAnswerHints,
  onStateChange,
}: InstrumentRenderProps) {
  const [isScanning, setIsScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState(1);
  const [selectedSampleGrade, setSelectedSampleGrade] = useState<string | null>(null);
  const dragRef = useRef({ active: false, startX: 0, startPos: 0 });

  const raUm = clamp(reading.trueValue, variant.min, variant.max);
  const rzFromMetrics = Number(reading.secondaryMetrics.rz);
  const rzUm =
    Number.isFinite(rzFromMetrics) && rzFromMetrics > 0
      ? rzFromMetrics
      : Number((raUm * (workpiece.roughnessRzRatio ?? 4.8)).toFixed(2));

  const matchedSample = inferIsoGrade(raUm);
  const isoGrade =
    typeof reading.secondaryMetrics.isoGrade === 'string' && reading.secondaryMetrics.isoGrade
      ? reading.secondaryMetrics.isoGrade
      : matchedSample.grade;

  const passFail =
    reading.passFailStatus ??
    (raUm < state.toleranceLower
      ? 'fail-low'
      : raUm > state.toleranceUpper
        ? 'fail-high'
        : 'pass');

  const profile = useMemo(
    () => buildMicroProfile(raUm, rzUm, state.cutoffMm, state.workpiecePositionMm),
    [raUm, rzUm, state.cutoffMm, state.workpiecePositionMm]
  );

  // Motorized stylus traverse animation
  useEffect(() => {
    if (!isScanning) return;
    let rafId = 0;
    const startTime = performance.now();
    const durationMs = 1350;

    const tick = (now: number) => {
      const progress = clamp((now - startTime) / durationMs, 0, 1);
      setScanProgress(progress);
      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        setIsScanning(false);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isScanning]);

  function startTraverseScan() {
    setScanProgress(0);
    setIsScanning(true);
  }

  function handleWorkpiecePointerDown(e: React.PointerEvent<SVGGElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startPos: state.workpiecePositionMm,
    };
  }

  function handleWorkpiecePointerMove(e: React.PointerEvent<SVGGElement>) {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    const nextPos = Math.round(clamp(dragRef.current.startPos + dx * 0.45, 0, 100));
    onStateChange({ workpiecePositionMm: nextPos });
  }

  function handleWorkpiecePointerUp(e: React.PointerEvent<SVGGElement>) {
    if (dragRef.current.active) {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      dragRef.current.active = false;
    }
  }

  // Profile chart SVG geometry (bottom left)
  const chartX = 32;
  const chartY = 204;
  const chartW = 422;
  const chartH = 148;
  const midY = chartY + chartH / 2 + 4;

  const visibleCount = Math.max(2, Math.floor(profile.points.length * scanProgress));
  const polylinePath = profile.points
    .slice(0, visibleCount)
    .map((pt, idx) => {
      const px = chartX + pt.x * chartW;
      const py = midY - (pt.y / profile.maxAbsUm) * (chartH * 0.38);
      return `${idx === 0 ? 'M' : 'L'} ${px.toFixed(1)} ${py.toFixed(1)}`;
    })
    .join(' ');

  const peakPx = chartX + profile.maxPeak.x * chartW;
  const peakPy = midY - (profile.maxPeak.y / profile.maxAbsUm) * (chartH * 0.38);
  const valleyPx = chartX + profile.minValley.x * chartW;
  const valleyPy = midY - (profile.minValley.y / profile.maxAbsUm) * (chartH * 0.38);

  // Cross-sectioned machined surface top contour on workpiece (exaggerated subtly with Ra)
  const surfaceTopPath = useMemo(() => {
    const startX = 34;
    const width = 420;
    const baseY = 138;
    const ampPx = clamp(1.2 + Math.log10(1 + raUm * 2.5) * 3.4, 1.4, 5.2);
    const pts = profile.points.filter((_, idx) => idx % 2 === 0);
    const topStr = pts
      .map((pt, idx) => {
        const x = startX + pt.x * width;
        const y = baseY - (pt.y / profile.maxAbsUm) * ampPx;
        return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(' ');
    return `${topStr} L ${startX + width} 182 L ${startX} 182 Z`;
  }, [profile, raUm]);

  // Stylus head traverse position along cross-section evaluation length
  const stylusTraverseX = 278 + scanProgress * 124;

  // Dedicated Micro-profile Loupe geometry (frames peak + valley cleanly with Ra band & Rz caliper arrows)
  const loupeBoxX = 486;
  const loupeBoxY = 238;
  const loupeBoxW = 248;
  const loupeBoxH = 122;
  const loupeMidY = loupeBoxY + 66;
  const loupeAmpScale = 36;
  const zoomStart = clamp(Math.min(profile.maxPeak.x, profile.minValley.x) - 0.08, 0, 0.56);
  const zoomEnd = clamp(Math.max(profile.maxPeak.x, profile.minValley.x) + 0.08, zoomStart + 0.34, 1.0);
  const zoomSpan = Math.max(zoomEnd - zoomStart, 0.25);

  const zoomedPoints = profile.points.filter((pt) => pt.x >= zoomStart && pt.x <= zoomEnd);
  const zoomedPath = zoomedPoints
    .map((pt, idx) => {
      const lx = loupeBoxX + 10 + ((pt.x - zoomStart) / zoomSpan) * (loupeBoxW - 64);
      const ly = loupeMidY - (pt.y / profile.maxAbsUm) * loupeAmpScale;
      return `${idx === 0 ? 'M' : 'L'} ${lx.toFixed(1)} ${ly.toFixed(1)}`;
    })
    .join(' ');
  const zoomPeakX = loupeBoxX + 10 + ((profile.maxPeak.x - zoomStart) / zoomSpan) * (loupeBoxW - 64);
  const zoomPeakY = loupeMidY - (profile.maxPeak.y / profile.maxAbsUm) * loupeAmpScale;
  const zoomValleyX = loupeBoxX + 10 + ((profile.minValley.x - zoomStart) / zoomSpan) * (loupeBoxW - 64);
  const zoomValleyY = loupeMidY - (profile.minValley.y / profile.maxAbsUm) * loupeAmpScale;
  const zoomRaBandHalfH = clamp((raUm / profile.maxAbsUm) * loupeAmpScale, 6, 22);

  const selectedSample =
    ISO_ROUGHNESS_SAMPLES.find((s) => s.grade === selectedSampleGrade) ?? null;

  return (
    <div className="w-full space-y-3 select-none">
      <svg
        viewBox="0 0 760 388"
        className="w-full h-auto max-h-[404px] touch-none"
        role="img"
        aria-label="Rugosímetro digital portátil estilo SJ-210 com unidade de acionamento, apalpador de diamante e perfil filtrado"
      >
        <defs>
          <linearGradient id="rg-body" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#334155" />
            <stop offset="48%" stopColor="#1E293B" />
            <stop offset="100%" stopColor="#0F172A" />
          </linearGradient>
          <linearGradient id="rg-bevel-trim" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#94A3B8" />
            <stop offset="45%" stopColor="#475569" />
            <stop offset="100%" stopColor="#1E293B" />
          </linearGradient>
          <linearGradient id="rg-steel" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#94A3B8" />
            <stop offset="38%" stopColor="#F1F5F9" />
            <stop offset="74%" stopColor="#CBD5E1" />
            <stop offset="100%" stopColor="#64748B" />
          </linearGradient>
          <linearGradient id="rg-barrel" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#E2E8F0" />
            <stop offset="30%" stopColor="#FFFFFF" />
            <stop offset="68%" stopColor="#94A3B8" />
            <stop offset="100%" stopColor="#475569" />
          </linearGradient>
          <linearGradient id="rg-lcd" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#D4E3BE" />
            <stop offset="100%" stopColor="#B8CA9F" />
          </linearGradient>
          <linearGradient id="rg-workpiece-cut" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#E2E8F0" />
            <stop offset="40%" stopColor="#CBD5E1" />
            <stop offset="100%" stopColor="#64748B" />
          </linearGradient>
          <clipPath id="rg-zoom-clip">
            <rect x={loupeBoxX + 2} y={loupeBoxY + 18} width={loupeBoxW - 4} height={loupeBoxH - 20} rx="3" />
          </clipPath>
          <filter id="rg-shadow" x="-10%" y="-10%" width="120%" height="125%">
            <feDropShadow dx="0" dy="3" stdDeviation="3" floodColor="#0F172A" floodOpacity="0.22" />
          </filter>
        </defs>

        {/* TOP LEFT: Cylindrical Motorized Drive Unit + Skid Diamond Pick-Up Traversing Cross-Sectioned Surface */}
        <g>
          {/* Cross-Sectioned Machined Workpiece Surface Block (draggable to shift measurement zone) */}
          <g
            className="cursor-ew-resize"
            onPointerDown={handleWorkpiecePointerDown}
            onPointerMove={handleWorkpiecePointerMove}
            onPointerUp={handleWorkpiecePointerUp}
            onPointerCancel={handleWorkpiecePointerUp}
          >
            {/* Cross-sectioned profile silhouette */}
            <path d={surfaceTopPath} fill="url(#rg-workpiece-cut)" stroke="#334155" strokeWidth="1.5" />
            {/* Machined cross-section hatching */}
            {Array.from({ length: Math.round(clamp(76 - raUm * 3.8, 22, 72)) }).map((_, idx, arr) => {
              const x = 44 + (idx / Math.max(arr.length - 1, 1)) * 400;
              return (
                <line
                  key={idx}
                  x1={x}
                  y1="142"
                  x2={x - 6}
                  y2="181"
                  stroke="#475569"
                  strokeWidth={clamp(0.55 + raUm * 0.1, 0.55, 1.6)}
                  opacity={clamp(0.2 + raUm * 0.045, 0.2, 0.6)}
                />
              );
            })}
            {/* Highlighted evaluation zone ln = 5 * lambda_c */}
            <rect x="274" y="135" width="130" height="3.5" fill="#D95D00" rx="1" />
            <rect x="42" y="160" width="290" height="17" rx="3" fill="#0F172A" opacity="0.8" />
            <text x="50" y="171.5" fontSize="8.4" fontWeight="700" fontFamily="monospace" fill="#F8FAFC">
              CORTE SUPERFICIAL • ZONA X = {Math.round(state.workpiecePositionMm)} mm ↔
            </text>
            <rect x="356" y="160" width="90" height="17" rx="3" fill="#1E293B" stroke="#475569" strokeWidth="0.8" />
            <text x="401" y="171.5" textAnchor="middle" fontSize="8.2" fontWeight="700" fontFamily="monospace" fill="#FDBA74">
              ln = {formatBrazilianNumber(state.cutoffMm * 5, 2)} mm
            </text>
          </g>

          {/* Cylindrical SJ-210 Motorized Drive Unit */}
          <g filter="url(#rg-shadow)">
            {/* Main beveled drive unit body */}
            <path
              d="M 48 34 L 246 34 L 258 46 L 258 118 L 246 126 L 48 126 L 38 116 L 38 44 Z"
              fill="url(#rg-body)"
              stroke="#64748B"
              strokeWidth="1.8"
            />
            {/* Metallic top chamfer rail */}
            <rect x="48" y="39" width="198" height="18" rx="3" fill="#0F172A" stroke="#334155" strokeWidth="1" />
            <text x="58" y="51" fontSize="8.2" fontWeight="800" fontFamily="monospace" fill="#F8FAFC">
              UNIDADE DE AVANÇO • SJ-210 DRIVE
            </text>
            {/* Support leveling feet resting cleanly on workpiece */}
            <rect x="56" y="126" width="26" height="11" rx="1.5" fill="#475569" stroke="#1E293B" strokeWidth="1" />
            <rect x="214" y="126" width="26" height="11" rx="1.5" fill="#475569" stroke="#1E293B" strokeWidth="1" />
            {/* Knurled height-adjust wheel */}
            <rect x="220" y="114" width="14" height="12" rx="1" fill="url(#rg-steel)" stroke="#334155" strokeWidth="0.9" />

            {/* Tactile Molded Start Traverse Button on Drive Unit */}
            <g className="cursor-pointer" onClick={startTraverseScan}>
              <rect
                x="56"
                y="70"
                width="130"
                height="36"
                rx="6"
                fill={isScanning ? '#B45309' : '#D95D00'}
                stroke="#FDBA74"
                strokeWidth="1.2"
              />
              <rect x="60" y="73" width="122" height="11" rx="3" fill="#FFFFFF" opacity="0.14" />
              <text x="121" y="92" textAnchor="middle" fontSize="9.8" fontWeight="800" fontFamily="monospace" fill="#FFFFFF">
                {isScanning ? 'VARRENDO...' : '▶ START VARREDURA'}
              </text>
            </g>

            {/* Status LED */}
            <circle cx="212" cy="88" r="6.5" fill={isScanning ? '#F59E0B' : '#22C55E'} stroke="#0F172A" strokeWidth="1.3" />
            <circle cx="210" cy="86" r="2" fill="#FFFFFF" opacity="0.7" />
            <text x="234" y="91" textAnchor="middle" fontSize="8" fontWeight="700" fontFamily="monospace" fill="#CBD5E1">
              {isScanning ? 'RUN' : 'OK'}
            </text>

            {/* Cylindrical Protruding Detector Barrel & Nose Cone */}
            <rect x="258" y="88" width="16" height="28" rx="2" fill="#475569" stroke="#1E293B" strokeWidth="1.2" />
            <rect x="274" y="93" width="144" height="18" rx="4" fill="url(#rg-barrel)" stroke="#475569" strokeWidth="1.3" />
            {/* Guide rail slot along cylindrical barrel */}
            <rect x="280" y="100" width="128" height="4" rx="2" fill="#1E293B" opacity="0.75" />
            {/* Front protective nose cap */}
            <path d="M 418 93 L 430 96 L 430 108 L 418 111 Z" fill="#334155" stroke="#1E293B" strokeWidth="1" />

            {/* Skid-Supported Diamond Pick-Up Traversing Carriage */}
            <g transform={`translate(${stylusTraverseX}, 111)`}>
              {/* Pick-up holder collar */}
              <rect x="-13" y="-7" width="26" height="14" rx="2" fill="#1E293B" stroke="#94A3B8" strokeWidth="1" />
              {/* Curved carbide skid shoe riding on surface peaks */}
              <path d="M -11 7 Q -4 17 4 15 Q 10 13 13 7" fill="none" stroke="#334155" strokeWidth="2.8" strokeLinecap="round" />
              <path d="M -10 7 Q -4 16 4 14" fill="none" stroke="#CBD5E1" strokeWidth="0.9" />
              {/* Faceted conical diamond stylus tip (r = 2 µm) */}
              <polygon points="0,25 -4.2,11 4.2,11" fill="#D95D00" stroke="#7C2D12" strokeWidth="0.8" />
              <polygon points="0,25 -1.6,12 1.2,12" fill="#FDE68A" opacity="0.8" />
            </g>
            <text x="346" y="84" textAnchor="middle" fontSize="8.2" fontWeight="700" fontFamily="monospace" fill="#475569" className="dark:fill-slate-300">
              DETECTOR COM PATIM + DIAMANTE (r = 2 µm)
            </text>
          </g>
        </g>

        {/* BOTTOM LEFT: Live Filtered Micro-Roughness Profile Trace */}
        <g>
          <rect x={chartX - 4} y={chartY - 12} width={chartW + 8} height={chartH + 38} rx="6" fill="#0F172A" stroke="#334155" strokeWidth="1.5" />
          <text x={chartX + 4} y={chartY + 2} fontSize="8.3" fontWeight="700" fontFamily="monospace" fill="#94A3B8">
            PERFIL DE RUGOSIDADE FILTRADO (ISO 4287) — 5×λc
          </text>
          <text x={chartX + chartW - 4} y={chartY + 2} textAnchor="end" fontSize="8.5" fontWeight="700" fontFamily="monospace" fill="#D95D00">
            λc = {formatBrazilianNumber(state.cutoffMm, 2)} mm
          </text>

          {/* Grid & 5 Cut-off Segments */}
          <rect x={chartX} y={chartY + 10} width={chartW} height={chartH - 10} fill="#131B24" stroke="#2B3642" strokeWidth="1" />
          {[1, 2, 3, 4].map((seg) => {
            const sx = chartX + (seg / 5) * chartW;
            return (
              <line
                key={seg}
                x1={sx}
                y1={chartY + 10}
                x2={sx}
                y2={chartY + chartH}
                stroke="#334155"
                strokeWidth="1"
                strokeDasharray="3 3"
              />
            );
          })}
          {[0, 1, 2, 3, 4].map((seg) => (
            <text
              key={seg}
              x={chartX + ((seg + 0.5) / 5) * chartW}
              y={chartY + chartH + 14}
              textAnchor="middle"
              fontSize="7.8"
              fontFamily="monospace"
              fill="#94A3B8"
            >
              lr{seg + 1} ({formatBrazilianNumber(state.cutoffMm, 2)})
            </text>
          ))}

          {/* Mean Line (Linha Média m) */}
          <line
            x1={chartX}
            y1={midY}
            x2={chartX + chartW}
            y2={midY}
            stroke="#D95D00"
            strokeWidth="1.1"
            strokeDasharray="5 4"
            opacity="0.88"
          />
          <text x={chartX + 6} y={midY - 4} fontSize="7.5" fontFamily="monospace" fill="#D95D00">
            linha média (m)
          </text>

          {/* Roughness Waveform Trace */}
          <path d={polylinePath} fill="none" stroke="#22C55E" strokeWidth="1.7" strokeLinejoin="round" />

          {/* Highest Peak (Rp) & Deepest Valley (Rv) Markers */}
          {scanProgress > 0.95 && (
            <g>
              <circle cx={peakPx} cy={peakPy} r="3.5" fill="#F59E0B" />
              <circle cx={valleyPx} cy={valleyPy} r="3.5" fill="#EF4444" />
              <line x1={peakPx} y1={peakPy} x2={chartX + chartW - 14} y2={peakPy} stroke="#F59E0B" strokeWidth="0.8" strokeDasharray="2 2" opacity="0.7" />
              <line x1={valleyPx} y1={valleyPy} x2={chartX + chartW - 14} y2={valleyPy} stroke="#EF4444" strokeWidth="0.8" strokeDasharray="2 2" opacity="0.7" />
              <line x1={chartX + chartW - 14} y1={peakPy} x2={chartX + chartW - 14} y2={valleyPy} stroke="#F8FAFC" strokeWidth="1.2" />
              <text x={chartX + chartW - 18} y={(peakPy + valleyPy) / 2 + 3} textAnchor="end" fontSize="8" fontWeight="700" fontFamily="monospace" fill="#F8FAFC">
                Rz
              </text>
            </g>
          )}
        </g>

        {/* RIGHT COLUMN: Beveled Anodized SJ-210 Portable Console + Olive-Green LCD */}
        <g filter="url(#rg-shadow)">
          {/* Outer chamfered industrial shell */}
          <path
            d="M 484 18 L 736 18 L 748 30 L 748 362 L 736 374 L 484 374 L 472 362 L 472 30 Z"
            fill="url(#rg-bevel-trim)"
            stroke="#475569"
            strokeWidth="1.8"
          />
          <rect x="478" y="24" width="264" height="344" rx="10" fill="url(#rg-body)" stroke="#334155" strokeWidth="1.5" />
          {/* Top anodized nameplate strip */}
          <rect x="486" y="30" width="182" height="18" rx="3" fill="#0F172A" />
          <text x="494" y="42" fontSize="8.8" fontWeight="800" fontFamily="sans-serif" fill="#E2E8F0" letterSpacing="0.06em">
            METROLAB SJ-210 • Ra / Rz
          </text>

          {/* Molded Power Membrane Button */}
          <g
            className="cursor-pointer"
            onClick={() => onStateChange({ isPoweredOn: !state.isPoweredOn })}
          >
            <rect
              x="676"
              y="30"
              width="58"
              height="19"
              rx="4"
              fill={state.isPoweredOn ? '#D95D00' : '#475569'}
              stroke={state.isPoweredOn ? '#FDBA74' : '#64748B'}
              strokeWidth="1"
            />
            <text x="705" y="42.5" textAnchor="middle" fontSize="8" fontWeight="800" fontFamily="monospace" fill="#FFFFFF">
              {state.isPoweredOn ? '● ON' : '○ OFF'}
            </text>
          </g>

          {/* Deep Recessed Olive-Green LCD Display */}
          <rect x="484" y="54" width="252" height="126" rx="7" fill="#0F172A" stroke="#475569" strokeWidth="1.2" />
          <rect
            x="490"
            y="60"
            width="240"
            height="114"
            rx="4"
            fill={state.isPoweredOn ? 'url(#rg-lcd)' : '#94A18A'}
            stroke="#1E293B"
            strokeWidth="1.5"
          />

          {state.isPoweredOn && (
            <g>
              {/* Top LCD status bar */}
              <text x="498" y="74" fontSize="8.4" fontWeight="800" fontFamily="monospace" fill="#182418">
                λc {formatBrazilianNumber(state.cutoffMm, 2)} mm • N=5
              </text>
              <rect
                x="650"
                y="64"
                width="72"
                height="15"
                rx="2.5"
                fill={passFail === 'pass' ? '#15803D' : '#B91C1C'}
              />
              <text x="686" y="74.5" textAnchor="middle" fontSize="8" fontWeight="800" fontFamily="monospace" fill="#FFFFFF">
                {passFail === 'pass' ? 'PASSA' : 'NÃO-PASSA'}
              </text>

              {/* Ra Readout */}
              <text x="498" y="106" fontSize="13.5" fontWeight="800" fontFamily="monospace" fill="#182418">
                Ra
              </text>
              <text x="678" y="110" textAnchor="end" fontSize="30" fontWeight="700" fontFamily="monospace" fill="#182418">
                {formatBrazilianNumber(raUm, 2)}
              </text>
              <text x="684" y="110" fontSize="12" fontWeight="700" fontFamily="monospace" fill="#182418">
                µm
              </text>

              <line x1="498" y1="120" x2="722" y2="120" stroke="#182418" strokeWidth="0.9" opacity="0.4" />

              {/* Rz Readout + ISO Grade */}
              <text x="498" y="144" fontSize="11" fontWeight="800" fontFamily="monospace" fill="#182418">
                Rz
              </text>
              <text x="614" y="146" textAnchor="end" fontSize="18" fontWeight="700" fontFamily="monospace" fill="#182418">
                {formatBrazilianNumber(rzUm, 2)}
              </text>
              <text x="618" y="146" fontSize="10" fontWeight="700" fontFamily="monospace" fill="#182418">
                µm
              </text>

              <rect x="654" y="128" width="68" height="22" rx="3" fill="#182418" />
              <text x="688" y="143" textAnchor="middle" fontSize="11" fontWeight="800" fontFamily="monospace" fill="#D4E3BE">
                ISO {isoGrade}
              </text>

              <text x="498" y="166" fontSize="8" fontWeight="700" fontFamily="monospace" fill="#182418">
                TOL: {formatBrazilianNumber(state.toleranceLower, 2)}–{formatBrazilianNumber(state.toleranceUpper, 2)} µm
              </text>
            </g>
          )}

          {/* Molded Membrane Cut-off Selector Buttons (0.25 / 0.8 / 2.5 mm) */}
          <text x="488" y="196" fontSize="8.2" fontWeight="800" fontFamily="monospace" fill="#94A3B8">
            TECLAS DE MEMBRANA — CUT-OFF (λc):
          </text>
          {([0.25, 0.8, 2.5] as const).map((cutoff, idx) => {
            const active = state.cutoffMm === cutoff;
            return (
              <g
                key={cutoff}
                className="cursor-pointer"
                onClick={() => onStateChange({ cutoffMm: cutoff })}
              >
                <rect
                  x={486 + idx * 84}
                  y="202"
                  width="78"
                  height="28"
                  rx="6"
                  fill={active ? '#D95D00' : '#334155'}
                  stroke={active ? '#FDBA74' : '#64748B'}
                  strokeWidth="1.3"
                />
                <rect x={490 + idx * 84} y="205" width="70" height="8" rx="3" fill="#FFFFFF" opacity="0.12" />
                <text
                  x={525 + idx * 84}
                  y="219.5"
                  textAnchor="middle"
                  fontSize="9.5"
                  fontWeight="800"
                  fontFamily="monospace"
                  fill="#FFFFFF"
                >
                  {formatBrazilianNumber(cutoff, cutoff === 0.25 ? 2 : 1)} mm
                </text>
              </g>
            );
          })}

          {/* Micro-Profile Loupe OR Process Classification Summary Box */}
          {state.magnifierOpen ? (
            <g>
              <rect
                x={loupeBoxX}
                y={loupeBoxY}
                width={loupeBoxW}
                height={loupeBoxH}
                rx="5"
                fill="#0B1219"
                stroke="#D95D00"
                strokeWidth="1.6"
              />
              <rect x={loupeBoxX} y={loupeBoxY} width={loupeBoxW} height="17" rx="4" fill="#1E293B" />
              <text x={loupeBoxX + 8} y={loupeBoxY + 11.5} fontSize="7.8" fontWeight="800" fontFamily="monospace" fill="#FDBA74">
                LUPA MICROPERFIL — PICO-VALE (Ra / Rz)
              </text>

              <g clipPath="url(#rg-zoom-clip)">
                {/* Subtle Oscilloscope Grid */}
                {[0.25, 0.5, 0.75].map((f) => (
                  <line
                    key={f}
                    x1={loupeBoxX + 10 + f * (loupeBoxW - 64)}
                    y1={loupeBoxY + 18}
                    x2={loupeBoxX + 10 + f * (loupeBoxW - 64)}
                    y2={loupeBoxY + loupeBoxH - 2}
                    stroke="#1E293B"
                    strokeWidth="0.9"
                  />
                ))}

                {/* Shaded Ra Average Band when !hideAnswerHints */}
                {!hideAnswerHints && (
                  <g>
                    <rect
                      x={loupeBoxX + 8}
                      y={loupeMidY - zoomRaBandHalfH}
                      width={loupeBoxW - 60}
                      height={zoomRaBandHalfH * 2}
                      fill="#10B981"
                      opacity="0.16"
                    />
                    <line
                      x1={loupeBoxX + 8}
                      y1={loupeMidY - zoomRaBandHalfH}
                      x2={loupeBoxX + loupeBoxW - 52}
                      y2={loupeMidY - zoomRaBandHalfH}
                      stroke="#10B981"
                      strokeWidth="0.9"
                      strokeDasharray="3 2"
                    />
                    <line
                      x1={loupeBoxX + 8}
                      y1={loupeMidY + zoomRaBandHalfH}
                      x2={loupeBoxX + loupeBoxW - 52}
                      y2={loupeMidY + zoomRaBandHalfH}
                      stroke="#10B981"
                      strokeWidth="0.9"
                      strokeDasharray="3 2"
                    />
                    <text x={loupeBoxX + 10} y={loupeMidY - zoomRaBandHalfH - 2.5} fontSize="7.5" fontWeight="800" fontFamily="monospace" fill="#34D399">
                      +Ra ({formatBrazilianNumber(raUm, 2)})
                    </text>
                    <text x={loupeBoxX + 10} y={loupeMidY + zoomRaBandHalfH + 9} fontSize="7.5" fontWeight="800" fontFamily="monospace" fill="#34D399">
                      −Ra
                    </text>
                  </g>
                )}

                {/* Mean Line (m) */}
                <line
                  x1={loupeBoxX + 8}
                  y1={loupeMidY}
                  x2={loupeBoxX + loupeBoxW - 52}
                  y2={loupeMidY}
                  stroke="#D95D00"
                  strokeWidth="1.1"
                  strokeDasharray="4 3"
                />

                {/* Magnified Peak-to-Valley Profile Curve */}
                <path d={zoomedPath} fill="none" stroke="#22C55E" strokeWidth="1.9" strokeLinejoin="round" />

                {/* Rz Max Peak & Max Valley Caliper Arrows when !hideAnswerHints */}
                {!hideAnswerHints && (
                  <g>
                    <circle cx={zoomPeakX} cy={zoomPeakY} r="3.2" fill="#F59E0B" stroke="#0F172A" strokeWidth="0.8" />
                    <circle cx={zoomValleyX} cy={zoomValleyY} r="3.2" fill="#EF4444" stroke="#0F172A" strokeWidth="0.8" />
                    {/* Horizontal guide projections to right caliper bar */}
                    <line
                      x1={zoomPeakX}
                      y1={zoomPeakY}
                      x2={loupeBoxX + loupeBoxW - 44}
                      y2={zoomPeakY}
                      stroke="#F59E0B"
                      strokeWidth="0.9"
                      strokeDasharray="2 2"
                    />
                    <line
                      x1={zoomValleyX}
                      y1={zoomValleyY}
                      x2={loupeBoxX + loupeBoxW - 44}
                      y2={zoomValleyY}
                      stroke="#EF4444"
                      strokeWidth="0.9"
                      strokeDasharray="2 2"
                    />
                    {/* Double-headed Rz Caliper Dimension Arrow */}
                    <line
                      x1={loupeBoxX + loupeBoxW - 48}
                      y1={zoomPeakY + 2}
                      x2={loupeBoxX + loupeBoxW - 48}
                      y2={zoomValleyY - 2}
                      stroke="#F8FAFC"
                      strokeWidth="1.4"
                    />
                    <polygon
                      points={`${loupeBoxX + loupeBoxW - 48},${zoomPeakY} ${loupeBoxX + loupeBoxW - 51},${zoomPeakY + 5} ${loupeBoxX + loupeBoxW - 45},${zoomPeakY + 5}`}
                      fill="#F59E0B"
                    />
                    <polygon
                      points={`${loupeBoxX + loupeBoxW - 48},${zoomValleyY} ${loupeBoxX + loupeBoxW - 51},${zoomValleyY - 5} ${loupeBoxX + loupeBoxW - 45},${zoomValleyY - 5}`}
                      fill="#EF4444"
                    />
                    <text
                      x={loupeBoxX + loupeBoxW - 41}
                      y={(zoomPeakY + zoomValleyY) / 2 - 2}
                      fontSize="8.2"
                      fontWeight="800"
                      fontFamily="monospace"
                      fill="#F8FAFC"
                    >
                      Rz
                    </text>
                    <text
                      x={loupeBoxX + loupeBoxW - 41}
                      y={(zoomPeakY + zoomValleyY) / 2 + 9}
                      fontSize="7.6"
                      fontWeight="700"
                      fontFamily="monospace"
                      fill="#FDBA74"
                    >
                      {formatBrazilianNumber(rzUm, 1)}µm
                    </text>
                  </g>
                )}
              </g>
            </g>
          ) : (
            <g transform={`translate(${loupeBoxX}, ${loupeBoxY})`}>
              <rect x="0" y="0" width={loupeBoxW} height={loupeBoxH} rx="5" fill="#171E26" stroke="#334155" strokeWidth="1" />
              <text x="12" y="18" fontSize="8.2" fontWeight="700" fontFamily="monospace" fill="#94A3B8">
                CLASSIFICAÇÃO DA SUPERFÍCIE
              </text>
              <text x="12" y="38" fontSize="11" fontWeight="700" fontFamily="sans-serif" fill="#F8FAFC">
                {matchedSample.grade} — {matchedSample.process}
              </text>
              <text x="12" y="56" fontSize="8.8" fontFamily="sans-serif" fill="#CBD5E1">
                {matchedSample.application}
              </text>
              <line x1="12" y1="68" x2="236" y2="68" stroke="#334155" strokeWidth="1" />
              <text x="12" y="86" fontSize="8.4" fontFamily="monospace" fill="#94A3B8">
                Relação Rz/Ra ≈ {formatBrazilianNumber(rzUm / Math.max(raUm, 0.01), 1)}×
              </text>
              <text x="12" y="104" fontSize="8.4" fontFamily="monospace" fill="#94A3B8">
                Comprimento avaliado: ln = {formatBrazilianNumber(state.cutoffMm * 5, 2)} mm
              </text>
            </g>
          )}
        </g>
      </svg>

      {/* Interactive Padrões Rugosimétricos (N4–N10) Comparison Strip */}
      <div className="rounded-sm border border-slate-300 dark:border-[#2B3642] bg-slate-50 dark:bg-[#171E26] p-3">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-100">
              Padrões Rugosimétricos Comparativos (ISO N4–N10)
            </h4>
            <p className="text-[11px] text-slate-600 dark:text-slate-400">
              Clique em uma placa padrão para comparar visualmente o acabamento com a peça medida.
            </p>
          </div>
          {!hideAnswerHints && (
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-sm bg-orange-50 dark:bg-orange-950/40 border border-[#D95D00]/40 text-[11px] font-mono font-semibold text-[#D95D00]">
              Classe Atual: {isoGrade} ({matchedSample.process})
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
          {ISO_ROUGHNESS_SAMPLES.map((sample) => {
            const isMatched = !hideAnswerHints && sample.grade === isoGrade;
            const isSelected = selectedSampleGrade === sample.grade;
            return (
              <button
                key={sample.grade}
                type="button"
                onClick={() =>
                  setSelectedSampleGrade((prev) => (prev === sample.grade ? null : sample.grade))
                }
                className={`group text-left rounded-sm border p-2 transition-colors cursor-pointer ${
                  isSelected
                    ? 'border-[#D95D00] bg-orange-50/70 dark:bg-orange-950/30'
                    : isMatched
                      ? 'border-[#15803D] bg-emerald-50/60 dark:bg-emerald-950/25'
                      : 'border-slate-300 dark:border-[#2B3642] bg-white dark:bg-[#0F1419] hover:border-slate-400 dark:hover:border-slate-500'
                }`}
              >
                {/* Brushed/Grooved Metallic Specimen Swatch */}
                <svg viewBox="0 0 96 28" className="w-full h-7 rounded-[2px] border border-slate-400/70 mb-1.5">
                  <defs>
                    <linearGradient id={`swatch-${sample.grade}`} x1="0%" y1="0%" x2="100%" y2="0%">
                      <stop offset="0%" stopColor="#CBD5E1" />
                      <stop offset="50%" stopColor="#F1F5F9" />
                      <stop offset="100%" stopColor="#94A3B8" />
                    </linearGradient>
                  </defs>
                  <rect x="0" y="0" width="96" height="28" fill={`url(#swatch-${sample.grade})`} />
                  {Array.from({ length: Math.ceil(96 / sample.texturePitchPx) }).map((_, i) => (
                    <line
                      key={i}
                      x1={i * sample.texturePitchPx}
                      y1="0"
                      x2={i * sample.texturePitchPx - 3}
                      y2="28"
                      stroke="#334155"
                      strokeWidth={sample.raUm >= 3.2 ? 1.3 : 0.7}
                      opacity={sample.grooveOpacity}
                    />
                  ))}
                </svg>

                <div className="flex items-center justify-between">
                  <span className="text-xs font-mono font-bold text-slate-900 dark:text-slate-100">
                    {sample.grade}
                  </span>
                  <span className="text-[10px] font-mono tabular-nums text-slate-600 dark:text-slate-300">
                    {formatBrazilianNumber(sample.raUm, 1)} µm
                  </span>
                </div>
                <div className="text-[10px] text-slate-600 dark:text-slate-400 truncate mt-0.5">
                  {sample.process}
                </div>
              </button>
            );
          })}
        </div>

        {/* Selected Standard Inspection Strip */}
        {selectedSample && (
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-sm border border-slate-300 dark:border-[#2B3642] bg-white dark:bg-[#0F1419] px-3 py-2 text-xs">
            <div className="space-y-0.5">
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                Padrão {selectedSample.grade} — {selectedSample.process} (Ra {formatBrazilianNumber(selectedSample.raUm, 1)} µm / Rz típico {formatBrazilianNumber(selectedSample.typicalRzUm, 1)} µm)
              </div>
              <div className="text-[11px] text-slate-600 dark:text-slate-400">
                Aplicação típica: {selectedSample.application}
              </div>
            </div>
            {!hideAnswerHints && (
              <button
                type="button"
                onClick={() => {
                  onStateChange({ rawValue: selectedSample.raUm, coupledToWorkpiece: false });
                  startTraverseScan();
                }}
                className="px-2.5 py-1 rounded-sm bg-[#D95D00] hover:bg-[#B84D00] text-white font-mono text-[11px] font-semibold transition-colors cursor-pointer"
              >
                Medir padrão {selectedSample.grade}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
