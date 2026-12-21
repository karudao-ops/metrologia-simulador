import type {
  InstrumentReading,
  InstrumentState,
  InstrumentVariantSpec,
} from '../types';
import {
  clamp,
  degToMmPerM,
  degToPercentSlope,
  formatBrazilianNumber,
  formatMeasurement,
  mmPerMToDeg,
  quantizeToResolution,
} from '../units';
import {
  checkInstrumentRange,
  cleanZero,
  computeParallaxSteps,
  resolveActiveUnit,
} from './helpers';

/**
 * Compute reading for the Precision Graduated Spirit Level (Nível de Bolha Graduada).
 *
 * Supported variants:
 * - `precision-002`: sensitivity 0.02 mm/m per division, range ±0.20 mm/m (±10 div)
 * - `precision-005`: sensitivity 0.05 mm/m per division, range ±0.50 mm/m (±10 div)
 *
 * Computes:
 * - `bubbleDivisions`: discrete bubble displacement in vial graduations (-10..+10)
 * - `heightDiffMm`: linear height error over `state.levelBaseLengthMm`
 *   (`heightDiffMm = slopeMmPerM * (baseLengthMm / 1000)`)
 * - `angleDeg`: equivalent tilt angle in degrees (`atan(mmPerM / 1000)`)
 * - Parallax error from off-vertical viewing over the glass vial
 */
export function computeSpiritLevelReading(
  state: InstrumentState,
  variant: InstrumentVariantSpec
): InstrumentReading {
  const { clampedRaw, isOutOfRange, rangeWarning } = checkInstrumentRange(
    state.rawValue,
    variant
  );

  const sensitivity = variant.sensitivityMmPerM ?? variant.resolution;
  const trueMmPerM = cleanZero(quantizeToResolution(clampedRaw, sensitivity));

  // Glass vial parallax (~1 division at 15° viewing angle)
  const shiftDivs = computeParallaxSteps(state.parallaxAngleDeg, 5.0);
  const apparentMmPerM = cleanZero(
    clamp(
      quantizeToResolution(trueMmPerM + shiftDivs * sensitivity, sensitivity),
      variant.min,
      variant.max
    )
  );
  const parallaxShift = cleanZero(
    quantizeToResolution(apparentMmPerM - trueMmPerM, sensitivity)
  );

  const bubbleDivisions = cleanZero(Math.round(apparentMmPerM / sensitivity));
  const baseLengthMm =
    Number.isFinite(state.levelBaseLengthMm) && state.levelBaseLengthMm > 0
      ? state.levelBaseLengthMm
      : 1000;

  const heightDiffMm = cleanZero(
    Number(((apparentMmPerM * baseLengthMm) / 1000).toFixed(4))
  );
  const trueHeightDiffMm = cleanZero(
    Number(((trueMmPerM * baseLengthMm) / 1000).toFixed(4))
  );
  const angleDeg = cleanZero(Number(mmPerMToDeg(apparentMmPerM).toFixed(5)));
  const arcSeconds = cleanZero(Number((angleDeg * 3600).toFixed(1)));
  const slopePercent = cleanZero(Number((apparentMmPerM / 10).toFixed(4)));

  const formattedTrue = formatMeasurement(trueMmPerM, 'mm/m', sensitivity, {
    showSign: true,
  });
  const formattedApparent = formatMeasurement(apparentMmPerM, 'mm/m', sensitivity, {
    showSign: true,
  });

  const directionLabel =
    bubbleDivisions === 0
      ? 'centrada no zero (superfície nivelada)'
      : bubbleDivisions > 0
        ? `deslocada ${bubbleDivisions} divisão(ões) à direita (+)`
        : `deslocada ${Math.abs(bubbleDivisions)} divisão(ões) à esquerda (−)`;

  const steps: string[] = [
    `1. Sensibilidade da bolha: ${formatBrazilianNumber(sensitivity, 2)} mm/m por divisão.`,
    `2. Posição da bolha na ampola: ${directionLabel}.`,
    `3. Desnível unitário: ${bubbleDivisions} × ${formatBrazilianNumber(sensitivity, 2)} mm/m = ${formattedApparent}.`,
    `4. Desnível linear em base de ${formatBrazilianNumber(baseLengthMm, 0)} mm: ${formatBrazilianNumber(heightDiffMm, 3)} mm (ângulo ≈ ${formatBrazilianNumber(angleDeg, 4)}° / ${formatBrazilianNumber(arcSeconds, 1)}").`,
  ];
  if (Math.abs(parallaxShift) > 1e-9) {
    steps.push(
      `Atenção (paralaxe ${formatBrazilianNumber(state.parallaxAngleDeg, 0)}°): leitura oblíqua na ampola deslocou a bolha em ${formatMeasurement(parallaxShift, 'mm/m', sensitivity, { showSign: true })} sobre o desnível real (${formattedTrue}).`
    );
  }

  return {
    instrumentId: state.instrumentId,
    variantId: variant.id,
    trueValue: trueMmPerM,
    apparentValue: apparentMmPerM,
    canonicalTrueValue: trueMmPerM,
    canonicalApparentValue: apparentMmPerM,
    unit: 'mm/m',
    resolution: sensitivity,
    formattedTrue,
    formattedApparent,
    isOutOfRange,
    rangeWarning,
    secondaryMetrics: {
      bubbleDivisions,
      sensitivityMmPerM: sensitivity,
      heightDiffMm,
      trueHeightDiffMm,
      baseLengthMm,
      angleDeg,
      arcSeconds,
      slopePercent,
    },
    breakdown: {
      mainScale: 0,
      vernierValue: apparentMmPerM,
      vernierIndex: Math.abs(bubbleDivisions),
      bubbleDivisions,
      parallaxShift,
      steps,
    },
  };
}

/**
 * Compute reading for the Digital Inclinometer (Inclinômetro Digital).
 *
 * Supported variants:
 * - `digital-005`: ±45°, 0.05° base resolution
 * - `digital-001`: ±45°, 0.01° base resolution
 *
 * Converts cleanly between `deg`, `mm/m` (`tan(deg) * 1000`), and `percent` (`tan(deg) * 100`),
 * respecting ZERO, HOLD, and ON/OFF.
 */
export function computeDigitalInclinometerReading(
  state: InstrumentState,
  variant: InstrumentVariantSpec
): InstrumentReading {
  const { clampedRaw, isOutOfRange, rangeWarning } = checkInstrumentRange(
    state.rawValue,
    variant
  );

  const unit = resolveActiveUnit(state, variant);
  const baseDegResolution = variant.resolution;

  // Resolution matched to sensor angular precision for each display unit
  const displayResolution =
    unit === 'deg'
      ? baseDegResolution
      : unit === 'mm/m'
        ? baseDegResolution <= 0.01
          ? 0.1
          : 0.5
        : baseDegResolution <= 0.01
          ? 0.01
          : 0.05;

  const relativeDeg = cleanZero(clampedRaw - state.zeroOffset);
  const canonicalTrueDeg = cleanZero(
    quantizeToResolution(relativeDeg, baseDegResolution)
  );

  const apparentSourceDeg =
    state.isHeld && state.heldValue !== null && Number.isFinite(state.heldValue)
      ? state.heldValue
      : relativeDeg;
  const canonicalApparentDeg = cleanZero(
    quantizeToResolution(apparentSourceDeg, baseDegResolution)
  );

  const convertFromDeg = (deg: number): number => {
    if (unit === 'mm/m') {
      return cleanZero(quantizeToResolution(degToMmPerM(deg), displayResolution));
    }
    if (unit === 'percent') {
      return cleanZero(quantizeToResolution(degToPercentSlope(deg), displayResolution));
    }
    return deg;
  };

  const trueValue = convertFromDeg(canonicalTrueDeg);
  const apparentValue = convertFromDeg(canonicalApparentDeg);

  const formattedTrue = formatMeasurement(trueValue, unit, displayResolution, {
    showSign: true,
  });
  const formattedApparent = state.isPoweredOn
    ? formatMeasurement(apparentValue, unit, displayResolution, { showSign: true })
    : 'OFF';

  const equivMmPerM = cleanZero(Number(degToMmPerM(canonicalApparentDeg).toFixed(2)));
  const equivPercent = cleanZero(
    Number(degToPercentSlope(canonicalApparentDeg).toFixed(2))
  );
  const isZeroActive = Math.abs(state.zeroOffset) > 1e-9;

  const unitName =
    unit === 'deg'
      ? 'graus (°)'
      : unit === 'mm/m'
        ? 'inclinação (mm/m)'
        : 'porcentagem (%)';

  const steps: string[] = state.isPoweredOn
    ? [
        `Inclinação física absoluta: ${formatMeasurement(quantizeToResolution(clampedRaw, baseDegResolution), 'deg', baseDegResolution, { showSign: true })}.`,
        isZeroActive
          ? `Zero relativo (ZERO) aplicado em ${formatMeasurement(state.zeroOffset, 'deg', baseDegResolution, { showSign: true })}.`
          : 'Referência horizontal absoluta (0,00°).',
        state.isHeld
          ? `Função HOLD congelada exibindo ${formattedApparent}.`
          : `Leitura convertida para ${unitName}: ${formattedApparent}.`,
        `Equivalências: ${formatMeasurement(canonicalApparentDeg, 'deg', baseDegResolution, { showSign: true })} = ${formatBrazilianNumber(equivMmPerM, 2)} mm/m = ${formatBrazilianNumber(equivPercent, 2)}%.`,
      ]
    : ['Visor desligado (OFF). Ligue o inclinômetro digital para ler a inclinação.'];

  return {
    instrumentId: state.instrumentId,
    variantId: variant.id,
    trueValue,
    apparentValue,
    canonicalTrueValue: canonicalTrueDeg,
    canonicalApparentValue: canonicalApparentDeg,
    unit,
    resolution: displayResolution,
    formattedTrue,
    formattedApparent,
    isOutOfRange,
    rangeWarning,
    secondaryMetrics: {
      angleDeg: canonicalApparentDeg,
      mmPerM: equivMmPerM,
      percentSlope: equivPercent,
      zeroOffsetDeg: Number(state.zeroOffset.toFixed(2)),
      mode: isZeroActive ? 'INC (ZERO)' : 'ABS',
      hold: state.isHeld ? 'HOLD' : 'LIVE',
      power: state.isPoweredOn ? 'ON' : 'OFF',
    },
    breakdown: {
      mainScale: Math.trunc(apparentValue),
      vernierValue: cleanZero(
        Number((apparentValue - Math.trunc(apparentValue)).toFixed(4))
      ),
      vernierIndex: 0,
      parallaxShift: 0,
      steps,
    },
  };
}
