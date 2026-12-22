'use client';

import React, { useId, useRef, useState } from 'react';
import { MicrometerExternalCadView } from '@/components/instruments/linear/MicrometerExternalCadView';
import { computeLinearScaleLoupeViewport } from '@/domain/loupe';
import type { InstrumentRenderProps } from '@/domain/types';
import { clamp, formatBrazilianNumber, quantizeToResolution } from '@/domain/units';

const VIEW_W = 980;
const VIEW_H = 420;

export function MicrometerInstrument(props: InstrumentRenderProps) {
  const subtype = props.variant.subtype ?? 'external';
  if (subtype === 'external' && props.variant.technology === 'analog') {
    return <MicrometerExternalCadView {...props} />;
  }
  return <MicrometerStandardInstrument {...props} />;
}

function MicrometerStandardInstrument({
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
  const [isDragging, setIsDragging] = useState(false);

  const subtype = variant.subtype ?? 'external';
  const isDigital = variant.technology === 'digital';
  const hasVernier = (variant.vernierDivisions ?? 0) === 10;

  const clampedRaw = clamp(state.rawValue, variant.min, variant.max);
  const travelMm = clampedRaw - variant.min; // 0..25 mm across all subtypes

  // Parallax apparent shift on analog sleeve/thimble
  const parallaxMm = (() => {
    if (isDigital || Math.abs(state.parallaxAngleDeg) < 0.05) return 0;
    const engineDiff = reading.canonicalApparentValue - reading.canonicalTrueValue;
    if (Math.abs(engineDiff) > 1e-6) return engineDiff;
    return Math.tan((state.parallaxAngleDeg * Math.PI) / 180) * 0.02;
  })();

  const apparentTravelMm = clamp(travelMm + parallaxMm, 0, 25);

  // Thimble angular phase: 0.50 mm per revolution = 50 divisions
  const revRemainder = ((apparentTravelMm % 0.5) + 0.5) % 0.5;
  const thimblePos = revRemainder / 0.01; // 0..50 continuous

  const sleeveIntMm = reading.breakdown.mainScale;
  const sleeveIntTravel = clamp(
    sleeveIntMm - (subtype === 'internal' ? 25 : 0),
    0,
    25
  );
  const halfVisible = Boolean(reading.breakdown.halfMmVisible);
  const thimbleDivExact = reading.breakdown.thimbleDivisions ?? Math.floor(thimblePos + 1e-6) % 50;
  const vernierDigitExact = reading.breakdown.vernierIndex ?? 0;

  const showParallaxBanner = Math.abs(state.parallaxAngleDeg) > 0.5 && !isDigital;

  // Pointer drag on thimble / ratchet: vertical drag rotates drum (160px = 0.50mm), horizontal also contributes
  const handlePointerDown = (e: React.PointerEvent<SVGGElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startRaw: clampedRaw,
    };
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGGElement>) => {
    if (!dragRef.current || dragRef.current.pointerId !== e.pointerId) return;
    const dy = e.clientY - dragRef.current.startClientY;
    const dx = e.clientX - dragRef.current.startClientX;
    const horizSign = subtype === 'depth' ? -1 : 1;
    const deltaMm = (dy / 160) * 0.5 + (dx * horizSign) / 48;
    const next = clamp(
      quantizeToResolution(
        dragRef.current.startRaw + deltaMm,
        variant.canonicalStep
      ),
      variant.min,
      variant.max
    );
    if (Math.abs(next - state.rawValue) > 1e-7) {
      onStateChange({ rawValue: next });
    }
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
    const next = clamp(
      quantizeToResolution(
        clampedRaw + dir * variant.canonicalStep * mult,
        variant.canonicalStep
      ),
      variant.min,
      variant.max
    );
    onStateChange({ rawValue: next });
  };

  // Digital button handlers
  const handlePower = (e: React.MouseEvent) => {
    e.stopPropagation();
    onStateChange({ isPoweredOn: !state.isPoweredOn });
  };

  const handleOrigin = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!state.isPoweredOn) return;
    onStateChange({ zeroOffset: 0, originValue: variant.min });
  };

  const handleZero = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!state.isPoweredOn) return;
    const isAlreadyZero =
      state.zeroOffset !== 0 && Math.abs(state.zeroOffset - clampedRaw) < 1e-5;
    onStateChange({ zeroOffset: isAlreadyZero ? 0 : clampedRaw });
  };

  const handleHold = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!state.isPoweredOn) return;
    onStateChange({
      isHeld: !state.isHeld,
      heldValue: !state.isHeld ? reading.canonicalApparentValue : null,
    });
  };

  const handleUnit = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!state.isPoweredOn) return;
    onStateChange({ unit: state.unit === 'mm' ? 'in' : 'mm' });
  };

  const lcdText = (() => {
    if (!state.isPoweredOn) return '';
    return state.unit === 'in'
      ? formatBrazilianNumber(reading.apparentValue, 5)
      : formatBrazilianNumber(reading.apparentValue, 3);
  })();

  const workpieceActualMm = clamp(
    workpiece.nominal + workpiece.baseDeviation,
    variant.min + 1,
    variant.max - 0.5
  );

  /**
   * Renders the satin-chrome horizontal sleeve + conical chamfered bevel + knurled rotating thimble + optional 0.001 mm vernier.
   * When `inverted` is true (Depth Micrometer), numbers increase right-to-left (25..0) and
   * the thimble advances leftward covering lower numbers as depth increases.
   */
  const renderSleeveAndThimble = (opts: {
    originX: number;
    centerY: number;
    pxPerMm: number;
    sleeveHalfH: number;
    thimbleHalfH: number;
    thimbleWidth: number;
    inverted: boolean;
    showVernier: boolean;
    interactive: boolean;
    keyPrefix: string;
    labelBaseOffset: number;
    showPedagogicalReticles?: boolean;
  }) => {
    const {
      originX,
      centerY,
      pxPerMm,
      sleeveHalfH,
      thimbleHalfH,
      thimbleWidth,
      inverted,
      showVernier,
      interactive,
      keyPrefix,
      labelBaseOffset,
      showPedagogicalReticles = false,
    } = opts;

    const sleeveLenPx = 26 * pxPerMm;
    const bevelX = inverted
      ? originX + (25.5 - apparentTravelMm) * pxPerMm
      : originX + apparentTravelMm * pxPerMm;
    const bevelW = pxPerMm > 12 ? 44 : 26;

    const pxPerThimbleDiv = (thimbleHalfH * 1.56) / 14;

    // Visible thimble markings (-12..+12 divisions around thimblePos)
    const centerDiv = Math.round(thimblePos);
    const thimbleMarkings = [];
    for (let offset = -12; offset <= 12; offset++) {
      const rawDiv = centerDiv + offset;
      const divIndex = ((rawDiv % 50) + 50) % 50;
      const deltaDiv = rawDiv - thimblePos;
      const y = centerY - deltaDiv * pxPerThimbleDiv;
      if (Math.abs(y - centerY) <= thimbleHalfH - 5) {
        thimbleMarkings.push({ divIndex, y, key: `${keyPrefix}-th-${rawDiv}` });
      }
    }

    const vernierMatchDigit = vernierDigitExact;
    const activeReticles = showPedagogicalReticles && !hideAnswerHints && !isDigital;

    return (
      <g>
        {/* Satin-Chrome Sleeve Cylinder (Bainha) */}
        <rect
          x={originX - 10}
          y={centerY - sleeveHalfH}
          width={sleeveLenPx + 22}
          height={sleeveHalfH * 2}
          rx="2"
          fill={`url(#${uid}-cylinder-v)`}
          stroke="#475569"
          strokeWidth="1.3"
        />
        {/* Crisp cylindrical highlight line */}
        <line
          x1={originX - 8}
          y1={centerY - sleeveHalfH * 0.52}
          x2={originX + sleeveLenPx + 10}
          y2={centerY - sleeveHalfH * 0.52}
          stroke="#FFFFFF"
          strokeWidth={pxPerMm > 12 ? 2.2 : 1.2}
          opacity="0.45"
        />

        {/* Datum Reference Line (Linha de Referência) */}
        <line
          x1={originX - 6}
          y1={centerY}
          x2={bevelX + 1}
          y2={centerY}
          stroke={activeReticles ? '#15803D' : '#0F172A'}
          strokeWidth={pxPerMm > 12 ? 1.8 : 1.25}
        />

        {/* Sleeve Graduations: 1 mm upper, 0.5 mm lower */}
        {Array.from({ length: 26 }).map((_, mm) => {
          const tx = inverted
            ? originX + (25.5 - mm) * pxPerMm
            : originX + mm * pxPerMm;
          const isMajor = mm % 5 === 0;
          const isCovered = tx > bevelX + 0.6;
          if (isCovered) return null;

          const halfTx = inverted ? tx - 0.5 * pxPerMm : tx + 0.5 * pxPerMm;
          const showHalf = mm < 25 && halfTx <= bevelX + 0.6;

          const isHighlightedInt = activeReticles && mm === sleeveIntTravel;
          const isHighlightedHalf =
            activeReticles && halfVisible && mm === sleeveIntTravel;

          return (
            <g key={`${keyPrefix}-sl-${mm}`}>
              {/* Amber highlight halo on last visible integer mm */}
              {isHighlightedInt && (
                <rect
                  x={tx - 4.5}
                  y={centerY - sleeveHalfH * 0.62}
                  width="9"
                  height={sleeveHalfH * 0.62}
                  rx="2"
                  fill="#F59E0B"
                  opacity="0.28"
                />
              )}
              <line
                x1={tx}
                y1={centerY}
                x2={tx}
                y2={centerY - (isMajor ? sleeveHalfH * 0.48 : sleeveHalfH * 0.34)}
                stroke={isHighlightedInt ? '#B45309' : '#0F172A'}
                strokeWidth={
                  isHighlightedInt
                    ? 2.6
                    : pxPerMm > 12
                      ? isMajor
                        ? 2
                        : 1.35
                      : isMajor
                        ? 1.25
                        : 0.85
                }
              />
              {(isMajor || isHighlightedInt) && (
                <text
                  x={tx}
                  y={centerY - sleeveHalfH * 0.58}
                  textAnchor="middle"
                  fill={isHighlightedInt ? '#B45309' : '#0F172A'}
                  fontSize={pxPerMm > 12 ? (isHighlightedInt ? '12' : '11.5') : '8'}
                  fontWeight="700"
                  fontFamily="ui-monospace, monospace"
                >
                  {mm + labelBaseOffset}
                </text>
              )}
              {showHalf && (
                <g>
                  {isHighlightedHalf && (
                    <rect
                      x={halfTx - 4.5}
                      y={centerY}
                      width="9"
                      height={sleeveHalfH * 0.52}
                      rx="2"
                      fill="#F59E0B"
                      opacity="0.3"
                    />
                  )}
                  <line
                    x1={halfTx}
                    y1={centerY}
                    x2={halfTx}
                    y2={centerY + sleeveHalfH * 0.38}
                    stroke={isHighlightedHalf ? '#B45309' : '#0F172A'}
                    strokeWidth={
                      isHighlightedHalf ? 2.5 : pxPerMm > 12 ? 1.5 : 0.95
                    }
                  />
                  {isHighlightedHalf && pxPerMm > 12 && (
                    <text
                      x={halfTx}
                      y={centerY + sleeveHalfH * 0.66}
                      textAnchor="middle"
                      fill="#B45309"
                      fontSize="9.5"
                      fontWeight="700"
                      fontFamily="ui-monospace, monospace"
                    >
                      +0,50
                    </text>
                  )}
                </g>
              )}
            </g>
          );
        })}

        {/* 0.001 mm Longitudinal Vernier Lines on Upper Sleeve */}
        {showVernier && (
          <g>
            {Array.from({ length: 11 }).map((_, k) => {
              const vy = centerY - k * 0.9 * pxPerThimbleDiv;
              if (vy < centerY - sleeveHalfH + 3) return null;
              const isHighlight = activeReticles && k === vernierMatchDigit;
              const lineLen = pxPerMm > 12 ? 64 : 34;
              const lineStart = bevelX - lineLen;
              return (
                <g key={`${keyPrefix}-ver-${k}`}>
                  {isHighlight && (
                    <rect
                      x={lineStart}
                      y={vy - 3.5}
                      width={lineLen + bevelW * 0.72}
                      height="7"
                      rx="2"
                      fill="#10B981"
                      opacity="0.22"
                    />
                  )}
                  <line
                    x1={lineStart}
                    y1={vy}
                    x2={isHighlight ? bevelX + bevelW * 0.65 : bevelX - 1}
                    y2={vy}
                    stroke={isHighlight ? '#15803D' : '#0F172A'}
                    strokeWidth={isHighlight ? 2 : pxPerMm > 12 ? 1 : 0.75}
                    opacity={isHighlight ? 1 : 0.85}
                  />
                  {(k % 2 === 0 || isHighlight) && (
                    <text
                      x={lineStart - 4}
                      y={vy + 3}
                      textAnchor="end"
                      fill={isHighlight ? '#15803D' : '#0F172A'}
                      fontSize={pxPerMm > 12 ? '9.5' : '6.5'}
                      fontWeight="700"
                      fontFamily="ui-monospace, monospace"
                    >
                      {k === 10 ? '0' : k}
                    </text>
                  )}
                </g>
              );
            })}
          </g>
        )}

        {/* Rotating Thimble Drum (Tambor) + Conical Chamfered Bevel + Friction Ratchet Stop */}
        <g
          onPointerDown={interactive ? handlePointerDown : undefined}
          onPointerMove={interactive ? handlePointerMove : undefined}
          onPointerUp={interactive ? handlePointerUp : undefined}
          onPointerCancel={interactive ? handlePointerUp : undefined}
          className={
            interactive
              ? isDragging
                ? 'cursor-grabbing'
                : 'cursor-ns-resize'
              : undefined
          }
        >
          {/* Conical Chamfered Thimble Bevel (Bisel Cônico) */}
          <polygon
            points={`
              ${bevelX},${centerY - sleeveHalfH - 1.5}
              ${bevelX + bevelW},${centerY - thimbleHalfH}
              ${bevelX + bevelW},${centerY + thimbleHalfH}
              ${bevelX},${centerY + sleeveHalfH + 1.5}
            `}
            fill={`url(#${uid}-bevel-v)`}
            stroke="#334155"
            strokeWidth="1.4"
          />
          {/* Bevel seam shadow */}
          <line
            x1={bevelX + bevelW}
            y1={centerY - thimbleHalfH}
            x2={bevelX + bevelW}
            y2={centerY + thimbleHalfH}
            stroke="#64748B"
            strokeWidth="1"
          />

          {/* Main Satin-Chrome Thimble Body */}
          <rect
            x={bevelX + bevelW}
            y={centerY - thimbleHalfH}
            width={thimbleWidth}
            height={thimbleHalfH * 2}
            rx="2"
            fill={`url(#${uid}-cylinder-v)`}
            stroke="#334155"
            strokeWidth="1.35"
          />

          {/* Diamond-Knurled Rotating Grip Band */}
          <rect
            x={bevelX + bevelW + thimbleWidth * 0.28}
            y={centerY - thimbleHalfH + 2}
            width={thimbleWidth * 0.62}
            height={thimbleHalfH * 2 - 4}
            fill={`url(#${uid}-knurl)`}
            opacity="0.78"
            stroke="#334155"
            strokeWidth="0.9"
          />
          {/* Decorative machined grooves flanking knurl */}
          <line
            x1={bevelX + bevelW + thimbleWidth * 0.24}
            y1={centerY - thimbleHalfH + 1}
            x2={bevelX + bevelW + thimbleWidth * 0.24}
            y2={centerY + thimbleHalfH - 1}
            stroke="#475569"
            strokeWidth="1"
          />

          {/* Stepped Friction Ratchet Stop (Catraca) */}
          <rect
            x={bevelX + bevelW + thimbleWidth}
            y={centerY - thimbleHalfH * 0.56}
            width="10"
            height={thimbleHalfH * 1.12}
            fill={`url(#${uid}-cylinder-v)`}
            stroke="#334155"
            strokeWidth="1.1"
          />
          <rect
            x={bevelX + bevelW + thimbleWidth + 10}
            y={centerY - thimbleHalfH * 0.44}
            width="24"
            height={thimbleHalfH * 0.88}
            rx="3"
            fill={`url(#${uid}-knurl)`}
            stroke="#1E293B"
            strokeWidth="1.2"
          />

          {/* Emerald Datum Alignment Crosshair across Bevel Edge (Loupe only when !hideAnswerHints) */}
          {activeReticles && (
            <g>
              <rect
                x={bevelX - 4}
                y={centerY - 4.5}
                width={bevelW + 26}
                height="9"
                rx="3"
                fill="#10B981"
                opacity="0.22"
              />
              <line
                x1={bevelX - 6}
                y1={centerY}
                x2={bevelX + bevelW + 18}
                y2={centerY}
                stroke="#15803D"
                strokeWidth="1.8"
                strokeDasharray="3 2"
              />
            </g>
          )}

          {/* Thimble Graduation Ticks & Numbers on Bevel */}
          {thimbleMarkings.map((m) => {
            const isMajor = m.divIndex % 5 === 0;
            const isMatchedThimble = activeReticles && m.divIndex === thimbleDivExact;
            const len = pxPerMm > 12 ? (isMajor ? 24 : 15) : isMajor ? 16 : 10;
            return (
              <g key={m.key}>
                <line
                  x1={bevelX + 1}
                  y1={m.y}
                  x2={bevelX + 1 + len}
                  y2={m.y}
                  stroke={isMatchedThimble ? '#15803D' : '#0F172A'}
                  strokeWidth={
                    isMatchedThimble
                      ? 2.4
                      : pxPerMm > 12
                        ? isMajor
                          ? 1.7
                          : 1.15
                        : isMajor
                          ? 1.2
                          : 0.8
                  }
                />
                {(isMajor || isMatchedThimble) && (
                  <text
                    x={bevelX + (pxPerMm > 12 ? 30 : 21)}
                    y={m.y + 3.5}
                    fill={isMatchedThimble ? '#15803D' : '#0F172A'}
                    fontSize={pxPerMm > 12 ? (isMatchedThimble ? '12' : '11.5') : '8'}
                    fontWeight="700"
                    fontFamily="ui-monospace, monospace"
                  >
                    {String(m.divIndex).padStart(2, '0')}
                  </text>
                )}
              </g>
            );
          })}
        </g>
      </g>
    );
  };

  // Digital LCD Panel Widget (placed neatly on frame/housing)
  const renderDigitalPanel = (x: number, y: number) => (
    <g transform={`translate(${x}, ${y})`} filter={`url(#${uid}-shadow)`}>
      <rect
        x="0"
        y="0"
        width="244"
        height="98"
        rx="8"
        fill="#1E293B"
        stroke="#0F172A"
        strokeWidth="1.8"
      />
      {/* Olive LCD */}
      <rect
        x="10"
        y="10"
        width="224"
        height="48"
        rx="4"
        fill={state.isPoweredOn ? '#C5D4B2' : '#94A189'}
        stroke="#0F172A"
        strokeWidth="1.6"
      />
      {state.isPoweredOn ? (
        <>
          <text
            x="18"
            y="21"
            fill="#182418"
            fontSize="7.5"
            fontWeight="700"
            fontFamily="ui-monospace, monospace"
          >
            {state.zeroOffset !== 0 ? 'INC' : 'ABS'}
          </text>
          <text
            x="52"
            y="21"
            fill="#182418"
            fontSize="7.5"
            fontWeight="700"
            fontFamily="ui-monospace, monospace"
            opacity={state.isHeld ? 1 : 0.2}
          >
            HOLD
          </text>
          <text
            x="226"
            y="21"
            textAnchor="end"
            fill="#182418"
            fontSize="8.5"
            fontWeight="700"
            fontFamily="ui-monospace, monospace"
          >
            {state.unit === 'in' ? 'in' : 'mm'}
          </text>
          <text
            x="226"
            y="49"
            textAnchor="end"
            fill="#182418"
            fontSize="27"
            fontWeight="700"
            fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
            style={{ fontVariantNumeric: 'tabular-nums' }}
          >
            {lcdText}
          </text>
        </>
      ) : (
        <text
          x="122"
          y="39"
          textAnchor="middle"
          fill="#475569"
          fontSize="11"
          fontWeight="700"
          letterSpacing="0.14em"
          fontFamily="ui-monospace, monospace"
        >
          DESLIGADO
        </text>
      )}

      {/* 5 Clickable Industrial Buttons */}
      {[
        { label: 'ORIGIN', fill: '#334155', stroke: '#94A3B8', onClick: handleOrigin },
        { label: 'ZERO', fill: '#D95D00', stroke: '#FDBA74', onClick: handleZero },
        {
          label: 'HOLD',
          fill: state.isHeld ? '#B45309' : '#334155',
          stroke: '#FCD34D',
          onClick: handleHold,
        },
        { label: 'mm/in', fill: '#475569', stroke: '#CBD5E1', onClick: handleUnit },
        {
          label: 'ON/OFF',
          fill: state.isPoweredOn ? '#334155' : '#991B1B',
          stroke: '#94A3B8',
          onClick: handlePower,
        },
      ].map((btn, idx) => (
        <g
          key={btn.label}
          transform={`translate(${10 + idx * 45.5}, 66)`}
          onClick={btn.onClick}
          onPointerDown={(e) => e.stopPropagation()}
          className="cursor-pointer"
        >
          <rect
            x="0"
            y="0"
            width="42"
            height="22"
            rx="4"
            fill={btn.fill}
            stroke={btn.stroke}
            strokeWidth="1"
          />
          <text
            x="21"
            y="14"
            textAnchor="middle"
            fill="#F8FAFC"
            fontSize="7.5"
            fontWeight="700"
            fontFamily="ui-monospace, monospace"
          >
            {btn.label}
          </text>
        </g>
      ))}
    </g>
  );

  // ==================== BULLETPROOF OPTICAL LOUPE (computeLinearScaleLoupeViewport) ====================
  const loupe = { x: 454, y: 212, w: 508, h: 196 };
  const loupeInnerX = loupe.x + 8;
  const loupeInnerY = loupe.y + 28;
  const loupeInnerW = loupe.w - 16; // 492 px
  const loupeInnerH = loupe.h - 36; // 160 px

  const bevelCoordUnit =
    subtype === 'depth' ? 25.5 - apparentTravelMm : apparentTravelMm;
  const loupeViewport = computeLinearScaleLoupeViewport({
    targetUnit: bevelCoordUnit,
    halfSpanUnits: 8.2,
    scaleMin: -3.2,
    scaleMax: 29.2,
    viewportPx: loupeInnerW,
  });

  // Concise pedagogical sum pill text
  const sumFormulaText = (() => {
    const halfPart = halfVisible ? ' + 0,50' : '';
    const thimblePart = ` + ${formatBrazilianNumber(thimbleDivExact * 0.01, 2)}`;
    const vernierPart = hasVernier
      ? ` + ${formatBrazilianNumber(vernierDigitExact * 0.001, 3)}`
      : '';
    return `${sleeveIntMm}${halfPart}${thimblePart}${vernierPart} = ${reading.formattedApparent}`;
  })();

  return (
    <div className="relative w-full select-none">
      <svg
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        onWheel={handleWheel}
        className="w-full h-auto rounded-xl bg-slate-100 border border-slate-300 shadow-inner"
        role="img"
        aria-label={`Simulador de Micrômetro - ${variant.label}`}
      >
        <defs>
          <linearGradient id={`${uid}-cylinder-v`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#94A3B8" />
            <stop offset="20%" stopColor="#F8FAFC" />
            <stop offset="46%" stopColor="#E2E8F0" />
            <stop offset="76%" stopColor="#CBD5E1" />
            <stop offset="100%" stopColor="#64748B" />
          </linearGradient>

          <linearGradient id={`${uid}-bevel-v`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#64748B" />
            <stop offset="18%" stopColor="#F1F5F9" />
            <stop offset="52%" stopColor="#E2E8F0" />
            <stop offset="82%" stopColor="#94A3B8" />
            <stop offset="100%" stopColor="#475569" />
          </linearGradient>

          <linearGradient id={`${uid}-enamel`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#334155" />
            <stop offset="42%" stopColor="#1E293B" />
            <stop offset="100%" stopColor="#0F172A" />
          </linearGradient>

          <linearGradient id={`${uid}-grip-plate`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#1E293B" />
            <stop offset="50%" stopColor="#0F172A" />
            <stop offset="100%" stopColor="#1E293B" />
          </linearGradient>

          <linearGradient id={`${uid}-workpiece`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#FDE68A" />
            <stop offset="40%" stopColor="#D97706" />
            <stop offset="100%" stopColor="#78350F" />
          </linearGradient>

          <linearGradient id={`${uid}-cutaway`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#CBD5E1" />
            <stop offset="100%" stopColor="#94A3B8" />
          </linearGradient>

          <pattern
            id={`${uid}-hatch`}
            width="8"
            height="8"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <line
              x1="0"
              y1="0"
              x2="0"
              y2="8"
              stroke="#475569"
              strokeWidth="1.2"
              opacity="0.45"
            />
          </pattern>

          <pattern id={`${uid}-knurl`} width="4" height="4" patternUnits="userSpaceOnUse">
            <rect width="4" height="4" fill="#64748B" />
            <path d="M0 0 L4 4 M4 0 L0 4" stroke="#1E293B" strokeWidth="0.9" />
          </pattern>

          <pattern id={`${uid}-ribs`} width="8" height="8" patternUnits="userSpaceOnUse">
            <rect width="8" height="8" fill="#0F172A" />
            <line x1="0" y1="3" x2="8" y2="3" stroke="#334155" strokeWidth="1.5" />
          </pattern>

          <clipPath id={`${uid}-loupe-clip`}>
            <rect
              x={loupeInnerX}
              y={loupeInnerY}
              width={loupeInnerW}
              height={loupeInnerH}
              rx="6"
            />
          </clipPath>

          <filter id={`${uid}-shadow`} x="-10%" y="-10%" width="125%" height="125%">
            <feDropShadow
              dx="0"
              dy="3"
              stdDeviation="3"
              floodColor="#0F172A"
              floodOpacity="0.2"
            />
          </filter>
        </defs>

        {/* Workbench Background */}
        <rect x="0" y="0" width={VIEW_W} height={VIEW_H} fill="#F8FAFC" />

        {/* Header Strip */}
        <g transform="translate(18, 16)">
          <text
            x="0"
            y="12"
            fill="#334155"
            fontSize="11"
            fontWeight="700"
            letterSpacing="0.06em"
            fontFamily="ui-monospace, monospace"
          >
            MICRÔMETRO DIN 863 •{' '}
            {subtype === 'external'
              ? 'EXTERNO'
              : subtype === 'internal'
                ? 'INTERNO'
                : 'DE PROFUNDIDADE'}{' '}
            • {variant.shortLabel.toUpperCase()}
          </text>
          <text x="0" y="26" fill="#64748B" fontSize="10">
            Arraste verticalmente no tambor (ou use o scroll) para girar o fuso micrométrico
          </text>
          {showParallaxBanner && (
            <g transform="translate(540, 2)">
              <rect
                x="0"
                y="0"
                width="206"
                height="20"
                rx="4"
                fill="#FEF3C7"
                stroke="#B45309"
                strokeWidth="1"
              />
              <text
                x="103"
                y="13.5"
                textAnchor="middle"
                fill="#92400E"
                fontSize="10"
                fontWeight="700"
                fontFamily="ui-monospace, monospace"
              >
                PARALAXE ATIVA: {state.parallaxAngleDeg > 0 ? '+' : ''}
                {state.parallaxAngleDeg.toFixed(0)}°
              </text>
            </g>
          )}
        </g>

        {/* ==================== SUBTYPE 1: EXTERNAL MICROMETER ==================== */}
        {subtype === 'external' && (
          <g>
            {/* Forged Dark-Enameled C-Frame (Arco) */}
            <path
              d="M 108 130
                 C 78 130 60 164 60 220
                 C 60 322 142 380 258 380
                 C 356 380 424 322 442 232
                 L 442 164
                 L 394 164
                 L 394 218
                 C 378 286 326 324 256 324
                 C 170 324 116 282 116 214
                 C 116 184 128 176 148 176
                 L 148 130 Z"
              fill={`url(#${uid}-enamel)`}
              stroke="#0F172A"
              strokeWidth="2"
              filter={`url(#${uid}-shadow)`}
            />
            {/* Cast Forged Inner Web Highlight */}
            <path
              d="M 106 138 C 84 140 70 172 70 220 C 70 314 148 370 258 370 C 348 370 412 318 432 232"
              fill="none"
              stroke="#475569"
              strokeWidth="2"
              opacity="0.55"
            />

            {/* Ribbed Black Thermal Insulating Grip Plates with Metallic Rim */}
            <path
              d="M 88 238 C 106 314 172 362 258 362 C 334 362 388 326 414 268 L 396 258 C 374 306 326 338 258 338 C 182 338 124 298 108 234 Z"
              fill={`url(#${uid}-ribs)`}
              stroke="#94A3B8"
              strokeWidth="1.4"
            />
            {/* Metallic Badge Plate */}
            <rect
              x="178"
              y="338"
              width="156"
              height="20"
              rx="4"
              fill="#1E293B"
              stroke="#94A3B8"
              strokeWidth="1"
            />
            <text
              x="256"
              y="351.5"
              textAnchor="middle"
              fill="#F1F5F9"
              fontSize="9.5"
              fontWeight="700"
              letterSpacing="0.06em"
              fontFamily="ui-monospace, monospace"
            >
              0–25 mm • {variant.resolution === 0.001 ? '0,001 mm' : '0,01 mm'}
            </text>

            {/* Fixed Anvil (Batente Fixo) with Carbide Tip */}
            <rect
              x="148"
              y="141"
              width="38"
              height="26"
              fill={`url(#${uid}-cylinder-v)`}
              stroke="#334155"
              strokeWidth="1.2"
            />
            <rect x="181" y="140.5" width="5" height="27" fill="#0F172A" />

            {/* Virtual Clamped Shaft / Block & Moving Spindle */}
            {(() => {
              const gapPxPerMm = 6.2; // 25 mm -> 155 px between anvil and spindle
              const wpPx = clamp(workpieceActualMm, 1, 24.5) * gapPxPerMm;
              const spindleFaceX = 186 + travelMm * gapPxPerMm;
              const touching = Math.abs(travelMm - workpieceActualMm) <= 0.1;

              return (
                <g>
                  <rect
                    x={186.5}
                    y={114}
                    width={wpPx - 1}
                    height={80}
                    rx="4"
                    fill={`url(#${uid}-workpiece)`}
                    stroke={touching ? '#15803D' : '#92400E'}
                    strokeWidth={touching ? '2' : '1.2'}
                  />
                  <line
                    x1={189}
                    y1={122}
                    x2={186.5 + wpPx - 4}
                    y2={122}
                    stroke="#FEF3C7"
                    strokeWidth="1.5"
                    opacity="0.6"
                  />
                  <text
                    x={186.5 + wpPx / 2}
                    y={158}
                    textAnchor="middle"
                    fill="#FFFBEB"
                    fontSize="10"
                    fontWeight="700"
                    fontFamily="ui-monospace, monospace"
                  >
                    {wpPx > 46
                      ? hideAnswerHints
                        ? 'PEÇA'
                        : `${formatBrazilianNumber(workpieceActualMm, 2)}`
                      : '•'}
                  </text>

                  {/* Moving Spindle (Fuso) */}
                  <rect
                    x={spindleFaceX}
                    y="141"
                    width={Math.max(20, 446 - spindleFaceX)}
                    height="26"
                    fill={`url(#${uid}-cylinder-v)`}
                    stroke="#334155"
                    strokeWidth="1.2"
                  />
                  {/* Carbide Spindle Tip */}
                  <rect x={spindleFaceX} y="140.5" width="5" height="27" fill="#0F172A" />
                </g>
              );
            })()}

            {/* Realistic Knurled Spindle Lock Collar & Ergonomic Lever */}
            <rect
              x="404"
              y="126"
              width="30"
              height="56"
              rx="3"
              fill={`url(#${uid}-knurl)`}
              stroke="#1E293B"
              strokeWidth="1.3"
            />
            <rect
              x="434"
              y="132"
              width="12"
              height="44"
              fill={`url(#${uid}-cylinder-v)`}
              stroke="#334155"
              strokeWidth="1.1"
            />
            <path
              d="M 414 128 L 414 106 Q 419 101 424 106 L 424 128 Z"
              fill="#D95D00"
              stroke="#7C2D12"
              strokeWidth="1.1"
            />
            <circle cx="419" cy="118" r="2.5" fill="#FDBA74" />

            {/* Sleeve + Rotating Thimble */}
            {renderSleeveAndThimble({
              originX: 460,
              centerY: 154,
              pxPerMm: 5.4,
              sleeveHalfH: 25,
              thimbleHalfH: 38,
              thimbleWidth: 124,
              inverted: false,
              showVernier: hasVernier,
              interactive: true,
              keyPrefix: 'ext',
              labelBaseOffset: 0,
            })}

            {/* Digital Display Module mounted on C-Frame */}
            {isDigital && renderDigitalPanel(142, 232)}
          </g>
        )}

        {/* ==================== SUBTYPE 2: INTERNAL MICROMETER (25–50 mm) ==================== */}
        {subtype === 'internal' && (
          <g>
            {(() => {
              const boreLeftX = 128;
              const borePx = 220 + (workpieceActualMm - 25) * 10;
              const boreRightX = boreLeftX + borePx;
              const tipLeftX = 130;
              const tipRightX = 130 + 220 + travelMm * 10;
              const touching = Math.abs(clampedRaw - workpieceActualMm) <= 0.12;

              return (
                <g>
                  {/* Left & Right Cross-Hatched Cylindrical Bore Walls */}
                  <rect
                    x="64"
                    y="66"
                    width={boreLeftX - 64}
                    height="226"
                    fill={`url(#${uid}-cutaway)`}
                    stroke="#475569"
                    strokeWidth="1.5"
                  />
                  <rect
                    x="64"
                    y="66"
                    width={boreLeftX - 64}
                    height="226"
                    fill={`url(#${uid}-hatch)`}
                  />

                  <rect
                    x={boreRightX}
                    y="66"
                    width={Math.max(46, 916 - boreRightX)}
                    height="226"
                    fill={`url(#${uid}-cutaway)`}
                    stroke="#475569"
                    strokeWidth="1.5"
                  />
                  <rect
                    x={boreRightX}
                    y="66"
                    width={Math.max(46, 916 - boreRightX)}
                    height="226"
                    fill={`url(#${uid}-hatch)`}
                  />

                  {/* Bore Interior Cavity & Center Axis */}
                  <rect x={boreLeftX} y="66" width={borePx} height="226" fill="#F1F5F9" />
                  <line
                    x1={boreLeftX}
                    y1="180"
                    x2={boreRightX}
                    y2="180"
                    stroke="#94A3B8"
                    strokeWidth="1"
                    strokeDasharray="6 4"
                  />
                  <line
                    x1={boreLeftX}
                    y1="66"
                    x2={boreLeftX}
                    y2="292"
                    stroke={touching ? '#15803D' : '#0F172A'}
                    strokeWidth="2.5"
                  />
                  <line
                    x1={boreRightX}
                    y1="66"
                    x2={boreRightX}
                    y2="292"
                    stroke={touching ? '#15803D' : '#0F172A'}
                    strokeWidth="2.5"
                  />
                  <text
                    x={boreLeftX + borePx / 2}
                    y="90"
                    textAnchor="middle"
                    fill="#475569"
                    fontSize="11"
                    fontWeight="700"
                    fontFamily="ui-monospace, monospace"
                  >
                    FURO CILÍNDRICO EM CORTE{' '}
                    {hideAnswerHints
                      ? ''
                      : `(Ø ${formatBrazilianNumber(workpieceActualMm, 2)} mm)`}
                  </text>

                  {/* Left Carbide Spherical Contact Tip */}
                  <path
                    d={`M ${tipLeftX} 180 Q ${tipLeftX + 10} 166 ${tipLeftX + 24} 166 L ${tipLeftX + 80} 166 L ${tipLeftX + 80} 194 L ${tipLeftX + 24} 194 Q ${tipLeftX + 10} 194 ${tipLeftX} 180 Z`}
                    fill={`url(#${uid}-cylinder-v)`}
                    stroke="#334155"
                    strokeWidth="1.3"
                  />
                  <circle cx={tipLeftX + 5} cy={180} r="5.5" fill="#1E293B" />
                  <circle cx={tipLeftX + 3.5} cy={178} r="1.8" fill="#94A3B8" />

                  {/* Satin-Chrome & Insulated Tubular Extension Body (25–50 mm) */}
                  <rect
                    x={tipLeftX + 78}
                    y="156"
                    width="118"
                    height="48"
                    rx="3"
                    fill={`url(#${uid}-grip-plate)`}
                    stroke="#0F172A"
                    strokeWidth="1.5"
                  />
                  <rect
                    x={tipLeftX + 84}
                    y="160"
                    width="106"
                    height="40"
                    rx="2"
                    fill={`url(#${uid}-ribs)`}
                    opacity="0.7"
                  />
                  <rect
                    x={tipLeftX + 102}
                    y="170"
                    width="70"
                    height="20"
                    rx="3"
                    fill="#1E293B"
                    stroke="#64748B"
                    strokeWidth="0.9"
                  />
                  <text
                    x={tipLeftX + 137}
                    y="183.5"
                    textAnchor="middle"
                    fill="#F1F5F9"
                    fontSize="9.5"
                    fontWeight="700"
                    fontFamily="ui-monospace, monospace"
                  >
                    25–50 mm
                  </text>

                  {/* Tubular Sleeve & Rotating Thimble */}
                  {renderSleeveAndThimble({
                    originX: tipLeftX + 198,
                    centerY: 180,
                    pxPerMm: 5.2,
                    sleeveHalfH: 23,
                    thimbleHalfH: 34,
                    thimbleWidth: 94,
                    inverted: false,
                    showVernier: false,
                    interactive: true,
                    keyPrefix: 'int',
                    labelBaseOffset: 25,
                  })}

                  {/* Right Carbide Spherical Contact Tip */}
                  <path
                    d={`M ${Math.max(tipRightX - 24, tipLeftX + 430)} 166 L ${tipRightX - 18} 166 Q ${tipRightX - 6} 166 ${tipRightX} 180 Q ${tipRightX - 6} 194 ${tipRightX - 18} 194 L ${Math.max(tipRightX - 24, tipLeftX + 430)} 194 Z`}
                    fill={`url(#${uid}-cylinder-v)`}
                    stroke="#334155"
                    strokeWidth="1.3"
                  />
                  <circle cx={tipRightX - 5} cy={180} r="5.5" fill="#1E293B" />
                  <circle cx={tipRightX - 6.5} cy={178} r="1.8" fill="#94A3B8" />
                </g>
              );
            })()}

            {isDigital && renderDigitalPanel(110, 304)}
          </g>
        )}

        {/* ==================== SUBTYPE 3: DEPTH MICROMETER (INVERTED SCALE) ==================== */}
        {subtype === 'depth' && (
          <g>
            {/* Left Side: Stepped Groove + Precision Hardened Base Bridge + Descending Rod */}
            <g transform="translate(24, 52)">
              {(() => {
                const groovePx = clamp(workpieceActualMm, 2, 24) * 5.2;
                const rodDepthPx = travelMm * 5.2;
                const bridgeY = 176;
                const touching = Math.abs(travelMm - workpieceActualMm) <= 0.12;

                return (
                  <g>
                    {/* Machined Block with Stepped Cavity */}
                    <path
                      d={`M 24 ${bridgeY}
                          L 116 ${bridgeY}
                          L 116 ${bridgeY + groovePx}
                          L 264 ${bridgeY + groovePx}
                          L 264 ${bridgeY}
                          L 356 ${bridgeY}
                          L 356 340
                          L 24 340 Z`}
                      fill={`url(#${uid}-cutaway)`}
                      stroke="#334155"
                      strokeWidth="1.6"
                    />
                    <path
                      d={`M 24 ${bridgeY}
                          L 116 ${bridgeY}
                          L 116 ${bridgeY + groovePx}
                          L 264 ${bridgeY + groovePx}
                          L 264 ${bridgeY}
                          L 356 ${bridgeY}
                          L 356 340
                          L 24 340 Z`}
                      fill={`url(#${uid}-hatch)`}
                    />
                    {/* Groove Floor Highlight */}
                    <line
                      x1="116"
                      y1={bridgeY + groovePx}
                      x2="264"
                      y2={bridgeY + groovePx}
                      stroke={touching ? '#15803D' : '#D95D00'}
                      strokeWidth="2.4"
                    />
                    <text
                      x="190"
                      y={bridgeY + groovePx + 18}
                      textAnchor="middle"
                      fill="#0F172A"
                      fontSize="9.5"
                      fontWeight="700"
                      fontFamily="ui-monospace, monospace"
                    >
                      {hideAnswerHints
                        ? 'FUNDO DO RASGO'
                        : `PROF. REAL: ${formatBrazilianNumber(workpieceActualMm, 2)} mm`}
                    </text>

                    {/* Precision-Ground Hardened Base Bridge */}
                    <path
                      d={`M 54 ${bridgeY - 26}
                          L 326 ${bridgeY - 26}
                          L 330 ${bridgeY - 22}
                          L 330 ${bridgeY}
                          L 50 ${bridgeY}
                          L 50 ${bridgeY - 22} Z`}
                      fill={`url(#${uid}-cylinder-v)`}
                      stroke="#1E293B"
                      strokeWidth="1.6"
                    />
                    <line
                      x1="54"
                      y1={bridgeY - 1.5}
                      x2="326"
                      y2={bridgeY - 1.5}
                      stroke="#0F172A"
                      strokeWidth="1.5"
                    />
                    <text
                      x="64"
                      y={bridgeY - 9}
                      fill="#0F172A"
                      fontSize="8.5"
                      fontWeight="700"
                      fontFamily="ui-monospace, monospace"
                    >
                      BASE RETIFICADA
                    </text>

                    {/* Descending Measuring Rod */}
                    <rect
                      x="185"
                      y={bridgeY - 12}
                      width="10"
                      height={12 + rodDepthPx}
                      fill={`url(#${uid}-cylinder-v)`}
                      stroke="#0F172A"
                      strokeWidth="1.1"
                    />
                    <rect
                      x="185"
                      y={bridgeY + rodDepthPx - 3.5}
                      width="10"
                      height="3.5"
                      fill="#0F172A"
                    />

                    {/* Vertical Depth Micrometer Sleeve & Locking Collar above Bridge */}
                    <rect
                      x="166"
                      y={bridgeY - 40}
                      width="48"
                      height="14"
                      rx="2"
                      fill={`url(#${uid}-knurl)`}
                      stroke="#1E293B"
                      strokeWidth="1.1"
                    />
                    <rect
                      x="170"
                      y={bridgeY - 118}
                      width="40"
                      height="78"
                      fill={`url(#${uid}-cylinder-v)`}
                      stroke="#475569"
                      strokeWidth="1.2"
                    />
                    {/* Vertical Thimble descending over sleeve as depth increases */}
                    <g
                      onPointerDown={handlePointerDown}
                      onPointerMove={handlePointerMove}
                      onPointerUp={handlePointerUp}
                      onPointerCancel={handlePointerUp}
                      className={isDragging ? 'cursor-grabbing' : 'cursor-ns-resize'}
                    >
                      <rect
                        x="162"
                        y={bridgeY - 148 + travelMm * 2.2}
                        width="56"
                        height="58"
                        rx="3"
                        fill={`url(#${uid}-knurl)`}
                        stroke="#1E293B"
                        strokeWidth="1.4"
                      />
                      <rect
                        x="176"
                        y={bridgeY - 166 + travelMm * 2.2}
                        width="28"
                        height="18"
                        rx="2"
                        fill="#475569"
                        stroke="#1E293B"
                        strokeWidth="1.1"
                      />
                    </g>
                  </g>
                );
              })()}
            </g>

            {/* Right Side: Interactive Inverted Reading Drum (25 ← 20 ← 15 ← 10 ← 5 ← 0) */}
            <g transform="translate(0, 8)">
              <rect
                x="412"
                y="50"
                width="548"
                height="152"
                rx="10"
                fill="#FFFFFF"
                stroke="#CBD5E1"
                strokeWidth="1.5"
              />
              <rect
                x="424"
                y="58"
                width="524"
                height="20"
                rx="4"
                fill="#FEF3C7"
                stroke="#D97706"
                strokeWidth="0.9"
              />
              <text
                x="686"
                y="71.5"
                textAnchor="middle"
                fill="#92400E"
                fontSize="9.5"
                fontWeight="700"
                letterSpacing="0.05em"
                fontFamily="ui-monospace, monospace"
              >
                ← ESCALA INVERTIDA DA BAINHA: 25 ← 20 ← 15 ← 10 ← 5 ← 0 (CRESCE PARA A ESQUERDA)
              </text>

              {renderSleeveAndThimble({
                originX: 444,
                centerY: 138,
                pxPerMm: 7.4,
                sleeveHalfH: 25,
                thimbleHalfH: 38,
                thimbleWidth: 118,
                inverted: true,
                showVernier: hasVernier,
                interactive: true,
                keyPrefix: 'dep',
                labelBaseOffset: 0,
              })}
            </g>

            {isDigital && renderDigitalPanel(454, 240)}
          </g>
        )}

        {/* ==================== BULLETPROOF OPTICAL LOUPE (SLEEVE + THIMBLE) ==================== */}
        {state.magnifierOpen && (
          <g filter={`url(#${uid}-shadow)`}>
            <rect
              x={loupe.x}
              y={loupe.y}
              width={loupe.w}
              height={loupe.h}
              rx="10"
              fill="#0F172A"
              stroke="#D95D00"
              strokeWidth="2.2"
            />
            <text
              x={loupe.x + 12}
              y={loupe.y + 18.5}
              fill="#F8FAFC"
              fontSize="9.8"
              fontWeight="700"
              letterSpacing="0.05em"
              fontFamily="ui-monospace, monospace"
            >
              LUPA ÓPTICA • BAINHA + TAMBOR {hasVernier ? '+ NÔNIO 0,001 mm' : ''}
            </text>

            {/* Parallax badge or Inverted Scale indicator in Loupe Header */}
            {showParallaxBanner ? (
              <g transform={`translate(${loupe.x + loupe.w - 134}, ${loupe.y + 5})`}>
                <rect
                  x="0"
                  y="0"
                  width="124"
                  height="17"
                  rx="4"
                  fill="#FEF3C7"
                  stroke="#D97706"
                  strokeWidth="1"
                />
                <text
                  x="62"
                  y="11.5"
                  textAnchor="middle"
                  fill="#92400E"
                  fontSize="8.5"
                  fontWeight="700"
                  fontFamily="ui-monospace, monospace"
                >
                  PARALAXE {state.parallaxAngleDeg > 0 ? '+' : ''}
                  {state.parallaxAngleDeg.toFixed(0)}°
                </text>
              </g>
            ) : subtype === 'depth' ? (
              <text
                x={loupe.x + loupe.w - 12}
                y={loupe.y + 18.5}
                textAnchor="end"
                fill="#FDBA74"
                fontSize="9"
                fontWeight="700"
                fontFamily="ui-monospace, monospace"
              >
                ← LEITURA INVERTIDA
              </text>
            ) : null}

            <g clipPath={`url(#${uid}-loupe-clip)`}>
              <rect
                x={loupeInnerX}
                y={loupeInnerY}
                width={loupeInnerW}
                height={loupeInnerH}
                fill="#E2E8F0"
              />
              {renderSleeveAndThimble({
                originX: loupeInnerX + loupeViewport.unitToPx(0),
                centerY: loupeInnerY + (hasVernier ? 92 : 76),
                pxPerMm: loupeViewport.pxPerUnit,
                sleeveHalfH: hasVernier ? 56 : 48,
                thimbleHalfH: hasVernier ? 68 : 62,
                thimbleWidth: 180,
                inverted: subtype === 'depth',
                showVernier: hasVernier,
                interactive: true,
                keyPrefix: 'loupe-mic',
                labelBaseOffset: subtype === 'internal' ? 25 : 0,
                showPedagogicalReticles: true,
              })}

              {/* Concise Pedagogical Sum Pill inside Loupe Footer (ONLY when !hideAnswerHints && !isDigital) */}
              {!hideAnswerHints && !isDigital && (
                <g transform={`translate(${loupeInnerX + loupeInnerW / 2}, ${loupeInnerY + loupeInnerH - 13})`}>
                  <rect
                    x="-178"
                    y="-10"
                    width="356"
                    height="19"
                    rx="9.5"
                    fill="#0F172A"
                    fillOpacity="0.88"
                    stroke="#10B981"
                    strokeWidth="1.2"
                  />
                  <text
                    x="0"
                    y="3"
                    textAnchor="middle"
                    fill="#4ADE80"
                    fontSize="9.5"
                    fontWeight="700"
                    fontFamily="ui-monospace, monospace"
                  >
                    SOMA: {sumFormulaText}
                  </text>
                </g>
              )}
            </g>
          </g>
        )}
      </svg>
    </div>
  );
}
