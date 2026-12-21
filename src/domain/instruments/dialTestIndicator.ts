import type {
  InstrumentReading,
  InstrumentState,
  InstrumentVariantSpec,
} from '../types';
import {
  clamp,
  formatBrazilianNumber,
  formatMeasurement,
  inchesToMm,
  mmToInches,
  quantizeToResolution,
} from '../units';
import {
  checkInstrumentRange,
  cleanZero,
  computeParallaxSteps,
  evaluatePassFail,
  resolveActiveUnit,
} from './helpers';

/**
 * Compute reading for the Lever Dial Test Indicator (Relógio Apalpador).
 *
 * Supported variants:
 * - `analog-001`: ±0.40 mm, 0.01 mm resolution, parallax + cosine error + tolerance status
 * - `digital-0002`: ±0.40 mm, 0.002 mm / 0.0001", ZERO + HOLD + ON/OFF + cosine error + tolerance status
 *
 * Cosine Error Physics (Erro de Cosseno):
 * A lever-type dial test indicator is calibrated for a stylus tangent to the measured
 * surface (`cosineAngleDeg === 0°`). When the stylus is inclined by angle alpha relative
 * to the surface, a true perpendicular deflection `d` forces the stylus arc to travel
 * `d / cos(alpha)`:
 *
 *   cosineFactor = 1 / Math.cos(rad)
 *   apparentDeviation = trueDeviation * cosineFactor
 *
 * At 30°, `cosineFactor ≈ 1.1547`, causing a +15.47% over-reading error!
 */
export function computeDialTestIndicatorReading(
  state: InstrumentState,
  variant: InstrumentVariantSpec
): InstrumentReading {
  const { clampedRaw, isOutOfRange, rangeWarning } = checkInstrumentRange(
    state.rawValue,
    variant
  );

  const relativeTrueCanonical = cleanZero(clampedRaw - state.zeroOffset);
  const cosineAngleDeg = clamp(Math.abs(state.cosineAngleDeg), 0, 30);
  const cosineRad = (cosineAngleDeg * Math.PI) / 180;
  const cosineFactor = Number((1 / Math.cos(cosineRad)).toFixed(6));
  const cosineErrorPercent = Number(((cosineFactor - 1) * 100).toFixed(2));
  const cosineMagnifiedCanonical = cleanZero(relativeTrueCanonical * cosineFactor);

  // 1. Digital dial test indicator (`digital-0002`: 0.002 mm / 0.0001")
  if (variant.technology === 'digital') {
    const unit = resolveActiveUnit(state, variant);
    const displayResolution = unit === 'in' ? 0.0001 : 0.002;

    const trueValue =
      unit === 'in'
        ? cleanZero(quantizeToResolution(mmToInches(relativeTrueCanonical), displayResolution))
        : cleanZero(quantizeToResolution(relativeTrueCanonical, displayResolution));

    const canonicalTrueValue =
      unit === 'in'
        ? cleanZero(Number(inchesToMm(trueValue).toFixed(5)))
        : trueValue;

    const apparentSourceMm =
      state.isHeld && state.heldValue !== null && Number.isFinite(state.heldValue)
        ? state.heldValue
        : cosineMagnifiedCanonical;

    const apparentValue =
      unit === 'in'
        ? cleanZero(quantizeToResolution(mmToInches(apparentSourceMm), displayResolution))
        : cleanZero(quantizeToResolution(apparentSourceMm, displayResolution));

    const canonicalApparentValue =
      unit === 'in'
        ? cleanZero(Number(inchesToMm(apparentValue).toFixed(5)))
        : apparentValue;

    const cosineErrorMm = cleanZero(
      quantizeToResolution(cosineMagnifiedCanonical - relativeTrueCanonical, 0.002)
    );

    const passFailStatus = evaluatePassFail(
      canonicalTrueValue,
      state.toleranceLower,
      state.toleranceUpper
    );

    const formattedTrue = formatMeasurement(trueValue, unit, displayResolution, {
      showSign: true,
    });
    const formattedApparent = state.isPoweredOn
      ? formatMeasurement(apparentValue, unit, displayResolution, { showSign: true })
      : 'OFF';

    const alternateUnit =
      unit === 'in'
        ? formatMeasurement(canonicalApparentValue, 'mm', 0.002, { showSign: true })
        : formatMeasurement(
            quantizeToResolution(mmToInches(canonicalApparentValue), 0.0001),
            'in',
            0.0001,
            { showSign: true }
          );

    const isZeroActive = Math.abs(state.zeroOffset) > 1e-9;
    const steps: string[] = state.isPoweredOn
      ? [
          `Desvio real perpendicular à superfície: ${formattedTrue}.`,
          cosineAngleDeg > 0.1
            ? `Inclinação da ponta apalpadora em ${formatBrazilianNumber(cosineAngleDeg, 1)}° → fator de cosseno 1/cos(α) = ${formatBrazilianNumber(cosineFactor, 4)} (+${formatBrazilianNumber(cosineErrorPercent, 2)}% de ampliação aparente).`
            : 'Ponta apalpadora paralela à superfície (0°): erro de cosseno nulo (fator 1,0000).',
          state.isHeld
            ? `Função HOLD congelada em ${formattedApparent}.`
            : `Leitura digital no apalpador: ${formattedApparent}.`,
        ]
      : ['Visor desligado (OFF). Ligue o relógio apalpador digital para ler o batimento.'];

    return {
      instrumentId: state.instrumentId,
      variantId: variant.id,
      trueValue,
      apparentValue,
      canonicalTrueValue,
      canonicalApparentValue,
      unit,
      resolution: displayResolution,
      formattedTrue,
      formattedApparent,
      isOutOfRange,
      rangeWarning,
      passFailStatus,
      secondaryMetrics: {
        cosineFactor,
        cosineAngleDeg: Number(cosineAngleDeg.toFixed(1)),
        cosineErrorPercent,
        cosineErrorMm,
        zeroOffsetMm: Number(state.zeroOffset.toFixed(3)),
        mode: isZeroActive ? 'INC (ZERO)' : 'ABS',
        hold: state.isHeld ? 'HOLD' : 'LIVE',
        power: state.isPoweredOn ? 'ON' : 'OFF',
        alternateUnit,
      },
      breakdown: {
        mainScale: 0,
        vernierValue: apparentValue,
        vernierIndex: Math.abs(Math.round(apparentValue / displayResolution)),
        dialDivisions: Math.round(canonicalApparentValue / 0.002),
        parallaxShift: 0,
        cosineFactor,
        steps,
      },
    };
  }

  // 2. Analog dial test indicator (`analog-001`: ±0.40 mm, 0.01 mm)
  const resolution = variant.resolution;
  const trueMm = cleanZero(quantizeToResolution(relativeTrueCanonical, resolution));
  const cosineErrorMm = cleanZero(
    quantizeToResolution(cosineMagnifiedCanonical - relativeTrueCanonical, resolution)
  );

  // Parallax on analog balanced dial (~1 division = 0.01 mm at 15°)
  const parallaxSteps = computeParallaxSteps(state.parallaxAngleDeg, 5.0);
  const parallaxShift = cleanZero(
    quantizeToResolution(parallaxSteps * resolution, resolution)
  );

  const apparentMm = cleanZero(
    quantizeToResolution(cosineMagnifiedCanonical + parallaxShift, resolution)
  );
  const dialDivisions = cleanZero(Math.round(apparentMm / resolution));

  const passFailStatus = evaluatePassFail(
    trueMm,
    state.toleranceLower,
    state.toleranceUpper
  );

  const formattedTrue = formatMeasurement(trueMm, 'mm', resolution, { showSign: true });
  const formattedApparent = formatMeasurement(apparentMm, 'mm', resolution, {
    showSign: true,
  });

  const steps: string[] = [
    `1. Mostrador balanceado (±0,40 mm, 0,01 mm/div): ponteiro deslocado ${dialDivisions >= 0 ? '+' : ''}${dialDivisions} divisões = ${formattedApparent}.`,
    cosineAngleDeg > 0.1
      ? `2. Erro de cosseno (haste a ${formatBrazilianNumber(cosineAngleDeg, 1)}°): fator 1/cos(α) = ${formatBrazilianNumber(cosineFactor, 4)} (+${formatBrazilianNumber(cosineErrorPercent, 2)}%), ampliando o desvio real (${formattedTrue}) em ${formatMeasurement(cosineErrorMm, 'mm', resolution, { showSign: true })}.`
      : '2. Alinhamento da haste (0°): sem erro de cosseno (fator 1,0000).',
  ];
  if (Math.abs(parallaxShift) > 1e-9) {
    steps.push(
      `3. Paralaxe (${formatBrazilianNumber(state.parallaxAngleDeg, 0)}°): deslocamento adicional de ${formatMeasurement(parallaxShift, 'mm', resolution, { showSign: true })} na leitura visual.`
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
    passFailStatus,
    secondaryMetrics: {
      cosineFactor,
      cosineAngleDeg: Number(cosineAngleDeg.toFixed(1)),
      cosineErrorPercent,
      cosineErrorMm,
      dialDivisions,
      bezelZeroOffsetMm: Number(state.zeroOffset.toFixed(2)),
    },
    breakdown: {
      mainScale: 0,
      vernierValue: apparentMm,
      vernierIndex: Math.abs(dialDivisions),
      dialDivisions,
      parallaxShift,
      cosineFactor,
      steps,
    },
  };
}
