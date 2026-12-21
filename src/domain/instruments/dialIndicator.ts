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
  formatPrecisionInch,
  resolveActiveUnit,
} from './helpers';

/**
 * Compute reading for the Dial Indicator (Relógio Comparador).
 *
 * Supported variants:
 * - `analog-001`: 0–10 mm, 0.01 mm resolution, revolution counter (0..10) + main dial
 *   (0..99 divisions = 1.00 mm/rev), rotatable bezel (`zeroOffset`), parallax, pass/fail limits.
 * - `digital-0001`: ±6.35 mm, 0.001 mm / 0.00005" LCD, ZERO, HOLD, ON/OFF, pass/fail
 *   tolerance check, and `trendPercent` (0..100% bar position inside tolerance band).
 */
export function computeDialIndicatorReading(
  state: InstrumentState,
  variant: InstrumentVariantSpec
): InstrumentReading {
  const { clampedRaw, isOutOfRange, rangeWarning } = checkInstrumentRange(
    state.rawValue,
    variant
  );

  // 1. Digital dial indicator (`digital-0001`)
  if (variant.technology === 'digital') {
    const unit = resolveActiveUnit(state, variant);
    const displayResolution = unit === 'in' ? 0.00005 : 0.001;
    const relativeCanonicalMm = cleanZero(clampedRaw - state.zeroOffset);

    const trueValue =
      unit === 'in'
        ? cleanZero(quantizeToResolution(mmToInches(relativeCanonicalMm), displayResolution))
        : cleanZero(quantizeToResolution(relativeCanonicalMm, displayResolution));

    const canonicalTrueValue =
      unit === 'in'
        ? cleanZero(Number(inchesToMm(trueValue).toFixed(5)))
        : trueValue;

    const apparentSourceMm =
      state.isHeld && state.heldValue !== null && Number.isFinite(state.heldValue)
        ? state.heldValue
        : relativeCanonicalMm;

    const apparentValue =
      unit === 'in'
        ? cleanZero(quantizeToResolution(mmToInches(apparentSourceMm), displayResolution))
        : cleanZero(quantizeToResolution(apparentSourceMm, displayResolution));

    const canonicalApparentValue =
      unit === 'in'
        ? cleanZero(Number(inchesToMm(apparentValue).toFixed(5)))
        : apparentValue;

    const passFailStatus = evaluatePassFail(
      canonicalTrueValue,
      state.toleranceLower,
      state.toleranceUpper
    );

    // Trend bar percentage: maps reading onto [toleranceLower, toleranceUpper] -> [0%, 100%]
    const tolMin = Math.min(state.toleranceLower, state.toleranceUpper);
    const tolMax = Math.max(state.toleranceLower, state.toleranceUpper);
    const tolSpan = Math.max(tolMax - tolMin, 1e-6);
    const trendPercent = Number(
      clamp(((canonicalApparentValue - tolMin) / tolSpan) * 100, 0, 100).toFixed(1)
    );

    const formattedTrue =
      unit === 'in'
        ? formatPrecisionInch(trueValue, displayResolution, true)
        : formatMeasurement(trueValue, 'mm', 0.001, { showSign: true });

    const formattedApparent = state.isPoweredOn
      ? unit === 'in'
        ? formatPrecisionInch(apparentValue, displayResolution, true)
        : formatMeasurement(apparentValue, 'mm', 0.001, { showSign: true })
      : 'OFF';

    const alternateUnit =
      unit === 'in'
        ? formatMeasurement(canonicalApparentValue, 'mm', 0.001, { showSign: true })
        : formatPrecisionInch(
            quantizeToResolution(mmToInches(canonicalApparentValue), 0.00005),
            0.00005,
            true
          );

    const statusLabel =
      passFailStatus === 'pass'
        ? 'APROVADO (dentro da tolerância)'
        : passFailStatus === 'fail-low'
          ? 'REPROVADO (abaixo do limite inferior)'
          : 'REPROVADO (acima do limite superior)';

    const isZeroActive = Math.abs(state.zeroOffset) > 1e-9;
    const steps: string[] = state.isPoweredOn
      ? [
          `Deslocamento do fuso: ${formatMeasurement(quantizeToResolution(clampedRaw, 0.001), 'mm', 0.001, { showSign: true })}.`,
          isZeroActive
            ? `Zero relativo (ZERO) definido em ${formatMeasurement(state.zeroOffset, 'mm', 0.001, { showSign: true })}.`
            : 'Referência ZERO em 0,000 mm.',
          state.isHeld
            ? `Função HOLD ativa congelando o valor em ${formattedApparent}.`
            : `Leitura comparativa digital: ${formattedApparent}.`,
          `Verificação de tolerância [${formatMeasurement(tolMin, 'mm', 0.001, { showSign: true })} a ${formatMeasurement(tolMax, 'mm', 0.001, { showSign: true })}]: ${statusLabel} (barra de tendência: ${formatBrazilianNumber(trendPercent, 1)}%).`,
        ]
      : ['Visor desligado (OFF). Ligue o relógio comparador digital para visualizar os desvios.'];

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
        trendPercent,
        toleranceLowerMm: Number(tolMin.toFixed(3)),
        toleranceUpperMm: Number(tolMax.toFixed(3)),
        zeroOffsetMm: Number(state.zeroOffset.toFixed(3)),
        mode: isZeroActive ? 'INC (ZERO)' : 'ABS',
        hold: state.isHeld ? 'HOLD' : 'LIVE',
        power: state.isPoweredOn ? 'ON' : 'OFF',
        alternateUnit,
      },
      breakdown: {
        mainScale: Math.trunc(apparentValue),
        vernierValue: cleanZero(
          Number((apparentValue - Math.trunc(apparentValue)).toFixed(5))
        ),
        vernierIndex: 0,
        parallaxShift: 0,
        steps,
      },
    };
  }

  // 2. Analog dial indicator (`analog-001`: 0–10 mm, 0.01 mm, 100 div/rev)
  const resolution = variant.resolution;
  const isBezelZeroed = Math.abs(state.zeroOffset) > 1e-9;

  const minRelative = variant.min - state.zeroOffset;
  const maxRelative = variant.max - state.zeroOffset;
  const relativeTrueMm = cleanZero(clampedRaw - state.zeroOffset);
  const trueMm = cleanZero(quantizeToResolution(relativeTrueMm, resolution));

  // Analog needle parallax (~1 division = 0.01 mm at 15°)
  const parallaxSteps = computeParallaxSteps(state.parallaxAngleDeg, 5.0);
  const rawApparentMm = trueMm + parallaxSteps * resolution;
  const apparentMm = cleanZero(
    quantizeToResolution(clamp(rawApparentMm, minRelative, maxRelative), resolution)
  );
  const parallaxShift = cleanZero(
    quantizeToResolution(apparentMm - trueMm, resolution)
  );

  // Decompose into revolution counter (1.00 mm/rev) and main dial divisions (0..99)
  const totalDivs = Math.round(apparentMm / resolution);
  const revolutions = cleanZero(Math.trunc(totalDivs / 100));
  const dialDivisions = cleanZero(((totalDivs % 100) + 100) % 100);
  const dialContributionMm = cleanZero(
    quantizeToResolution((totalDivs - revolutions * 100) * resolution, resolution)
  );

  const passFailStatus = evaluatePassFail(
    trueMm,
    state.toleranceLower,
    state.toleranceUpper
  );

  const formattedTrue = formatMeasurement(trueMm, 'mm', resolution, {
    showSign: isBezelZeroed,
  });
  const formattedApparent = formatMeasurement(apparentMm, 'mm', resolution, {
    showSign: isBezelZeroed,
  });

  const tolMin = Math.min(state.toleranceLower, state.toleranceUpper);
  const tolMax = Math.max(state.toleranceLower, state.toleranceUpper);
  const tolSpan = Math.max(tolMax - tolMin, 1e-6);
  const trendPercent = Number(
    clamp(((apparentMm - tolMin) / tolSpan) * 100, 0, 100).toFixed(1)
  );

  const steps: string[] = [
    `1. Contador de voltas (1,00 mm/volta): ponteiro menor indica ${revolutions} volta(s) = ${formatMeasurement(revolutions, 'mm', 0.01)}.`,
    `2. Mostrador principal (100 divisões × 0,01 mm): ponteiro grande na divisão ${dialDivisions} (${formatMeasurement(dialContributionMm, 'mm', 0.01, { showSign: isBezelZeroed })}).`,
    `3. Leitura total do relógio comparador: ${formattedApparent}.`,
  ];
  if (isBezelZeroed) {
    steps.push(
      `Aro rotativo zerado em ${formatMeasurement(state.zeroOffset, 'mm', 0.01)} (modo comparativo relativo).`
    );
  }
  if (Math.abs(parallaxShift) > 1e-9) {
    steps.push(
      `Atenção (paralaxe ${formatBrazilianNumber(state.parallaxAngleDeg, 0)}°): deslocamento aparente de ${formatMeasurement(parallaxShift, 'mm', resolution, { showSign: true })} sobre o valor real (${formattedTrue}).`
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
      revolutions,
      dialDivisions,
      bezelZeroOffsetMm: Number(state.zeroOffset.toFixed(2)),
      trendPercent,
      toleranceLowerMm: Number(tolMin.toFixed(2)),
      toleranceUpperMm: Number(tolMax.toFixed(2)),
    },
    breakdown: {
      mainScale: revolutions,
      vernierValue: dialContributionMm,
      vernierIndex: dialDivisions,
      revolutions,
      dialDivisions,
      parallaxShift,
      steps,
    },
  };
}
