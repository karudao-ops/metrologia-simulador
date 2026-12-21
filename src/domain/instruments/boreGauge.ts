import type {
  InstrumentReading,
  InstrumentState,
  InstrumentVariantSpec,
} from '../types';
import {
  clamp,
  formatBrazilianNumber,
  formatMeasurement,
  quantizeToResolution,
} from '../units';
import {
  checkInstrumentRange,
  cleanZero,
  computeParallaxSteps,
} from './helpers';

/**
 * Compute reading for the Two-Point Dial Bore Gauge (Súbito).
 *
 * Supported variants:
 * - `dial-001`: 0.01 mm resolution around 50 mm master ring (49.0–51.0 mm)
 * - `dial-0001`: 0.001 mm resolution around 50 mm master ring (49.5–50.5 mm)
 *
 * Rocking oscillation (ponto de inversão) physics:
 * A two-point bore gauge measures the true cylinder diameter ONLY when its axis
 * is strictly perpendicular to the bore axis (`rockAngleDeg === 0`).
 * Tilting the handle by angle theta (`rockAngleDeg !== 0`) forces the contacts
 * along an oblique chord/ellipse across the bore, adding a strictly non-negative
 * geometric cosine chord error:
 *
 *   chordError = (presetValue / 2) * (1 / cos(rad) - 1)
 *
 * Consequently, the student observes the apparent reading INCREASE for any non-zero
 * rocking angle (both positive and negative) and reach its exact MINIMUM (ponto de
 * inversão) at 0°.
 */
export function computeBoreGaugeReading(
  state: InstrumentState,
  variant: InstrumentVariantSpec
): InstrumentReading {
  const { clampedRaw, isOutOfRange, rangeWarning } = checkInstrumentRange(
    state.rawValue,
    variant
  );

  const resolution = variant.resolution;
  const masterNominal =
    Number.isFinite(state.presetValue) && state.presetValue > 0
      ? state.presetValue
      : 50;

  const trueMm = cleanZero(quantizeToResolution(clampedRaw, resolution));
  const deviationFromMaster = cleanZero(
    quantizeToResolution(trueMm - masterNominal, resolution)
  );

  // Geometric cosine chord error from rocking the gauge handle (-12° to +12°)
  const rockAngleDeg = clamp(state.rockAngleDeg, -12, 12);
  const rockRad = (rockAngleDeg * Math.PI) / 180;
  const chordErrorRaw = (masterNominal / 2) * (1 / Math.cos(rockRad) - 1);
  const chordErrorMm = cleanZero(quantizeToResolution(chordErrorRaw, resolution));

  // Analog dial parallax (~1 step at 15° for 0.01 mm; ~2 steps at 15° for 0.001 mm)
  const sensitivityGain = resolution <= 0.001 ? 7.5 : 5.0;
  const parallaxSteps = computeParallaxSteps(state.parallaxAngleDeg, sensitivityGain);
  const parallaxShift = cleanZero(
    quantizeToResolution(parallaxSteps * resolution, resolution)
  );

  // Apparent diameter increases when tilted (chordError >= 0) and hits minimum at 0°
  const apparentMm = cleanZero(
    quantizeToResolution(trueMm + chordErrorRaw + parallaxShift, resolution)
  );
  const apparentDeviationFromMaster = cleanZero(
    quantizeToResolution(apparentMm - masterNominal, resolution)
  );

  // Dial pointer reading relative to master ring nominal and bezel zeroOffset
  const dialReadingMm = cleanZero(
    quantizeToResolution(apparentDeviationFromMaster - state.zeroOffset, resolution)
  );
  const totalDialDivs = Math.round(dialReadingMm / resolution);
  const revolutions = Math.trunc(totalDialDivs / 100);
  const dialDivisions = cleanZero(totalDialDivs % 100);

  const formattedTrue = formatMeasurement(trueMm, 'mm', resolution);
  const formattedApparent = formatMeasurement(apparentMm, 'mm', resolution);
  const isAtInversionPoint = Math.abs(rockAngleDeg) < 0.25;

  const steps: string[] = [
    `1. Referência do anel padrão (PRESET): Ø ${formatMeasurement(masterNominal, 'mm', resolution)}.`,
    `2. Desvio indicado no relógio em relação ao anel: ${formatMeasurement(apparentDeviationFromMaster, 'mm', resolution, { showSign: true })}.`,
    `3. Diâmetro aparente do furo: ${formatMeasurement(masterNominal, 'mm', resolution)} ${apparentDeviationFromMaster >= 0 ? '+' : ''} ${formatMeasurement(apparentDeviationFromMaster, 'mm', resolution)} = ${formattedApparent}.`,
  ];

  if (!isAtInversionPoint) {
    steps.push(
      `Atenção (balanço ${formatBrazilianNumber(rockAngleDeg, 1)}°): haste inclinada gera erro geométrico de corda de +${formatMeasurement(chordErrorMm, 'mm', resolution)}. Oscile até o ponto mínimo de inversão (0°) para ler o diâmetro real (${formattedTrue}).`
    );
  } else {
    steps.push(
      'Ponto de inversão atingido (0°): a leitura atingiu o mínimo real perpendicular ao eixo do furo.'
    );
  }

  if (parallaxSteps !== 0) {
    steps.push(
      `Atenção (paralaxe ${formatBrazilianNumber(state.parallaxAngleDeg, 0)}°): deslocamento aparente de ${formatMeasurement(parallaxShift, 'mm', resolution, { showSign: true })} no mostrador.`
    );
  }

  return {
    instrumentId: state.instrumentId,
    variantId: variant.id,
    trueValue: trueMm,
    apparentValue: apparentMm,
    canonicalTrueValue: trueMm,
    canonicalApparentValue: apparentMm,
    unit: 'mm',
    resolution,
    formattedTrue,
    formattedApparent,
    isOutOfRange,
    rangeWarning,
    secondaryMetrics: {
      masterRingMm: Number(masterNominal.toFixed(3)),
      deviationFromMaster,
      apparentDeviationFromMaster,
      chordErrorMm,
      rockAngleDeg: Number(rockAngleDeg.toFixed(1)),
      inversionStatus: isAtInversionPoint
        ? 'No ponto de inversão (mínimo)'
        : 'Fora do ponto de inversão',
    },
    breakdown: {
      mainScale: masterNominal,
      vernierValue: apparentDeviationFromMaster,
      vernierIndex: Math.abs(dialDivisions),
      revolutions,
      dialDivisions,
      parallaxShift,
      steps,
    },
  };
}
