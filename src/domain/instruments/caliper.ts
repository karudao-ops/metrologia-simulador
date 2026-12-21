import type {
  InstrumentReading,
  InstrumentState,
  InstrumentVariantSpec,
} from '../types';
import {
  clamp,
  decimalInchesToFraction128,
  formatBrazilianNumber,
  formatFractionalInch,
  formatMeasurement,
  inchesToMm,
  mmToInches,
  quantizeToResolution,
} from '../units';
import {
  checkInstrumentRange,
  cleanZero,
  computeParallaxSteps,
  resolveActiveUnit,
} from './helpers';

/**
 * Compute reading for the Universal Caliper (Paquímetro Universal).
 *
 * Supported variants:
 * - `analog-005`: 0.05 mm resolution, 20-division metric vernier (0..150 mm)
 * - `analog-002`: 0.02 mm resolution, 50-division metric vernier (0..150 mm)
 * - `analog-1-128`: 1/128" resolution, 8-division vernier over 1/16" fixed scale (0..6")
 * - `analog-0001in`: 0.001" resolution, 25-division vernier over 0.025" fixed scale (0..6")
 * - `digital`: 0.01 mm / 0.0005" LCD with mm/in switching, ZERO, HOLD, and ON/OFF
 *
 * Digital HOLD convention:
 * When `state.isHeld` is true and `state.heldValue` is non-null, `state.heldValue`
 * holds the frozen displayed value in canonical mm so unit toggling (mm <-> in)
 * still converts the held reading cleanly.
 */
export function computeCaliperReading(
  state: InstrumentState,
  variant: InstrumentVariantSpec
): InstrumentReading {
  const { clampedRaw, isOutOfRange, rangeWarning } = checkInstrumentRange(
    state.rawValue,
    variant
  );

  // 1. Digital caliper (0.01 mm / 0.0005")
  if (variant.technology === 'digital') {
    const unit = resolveActiveUnit(state, variant);
    const displayResolution = unit === 'in' ? 0.0005 : 0.01;
    const relativeCanonicalMm = cleanZero(clampedRaw - state.zeroOffset);

    const trueValue =
      unit === 'in'
        ? cleanZero(quantizeToResolution(mmToInches(relativeCanonicalMm), displayResolution))
        : cleanZero(quantizeToResolution(relativeCanonicalMm, displayResolution));

    const canonicalTrueValue =
      unit === 'in'
        ? cleanZero(Number(inchesToMm(trueValue).toFixed(4)))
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
        ? cleanZero(Number(inchesToMm(apparentValue).toFixed(4)))
        : apparentValue;

    const formattedTrue = formatMeasurement(trueValue, unit, displayResolution);
    const formattedApparent = state.isPoweredOn
      ? formatMeasurement(apparentValue, unit, displayResolution)
      : 'OFF';

    const alternateValue =
      unit === 'in'
        ? formatMeasurement(canonicalApparentValue, 'mm', 0.01)
        : formatMeasurement(
            quantizeToResolution(mmToInches(canonicalApparentValue), 0.0005),
            'in',
            0.0005
          );

    const isZeroActive = Math.abs(state.zeroOffset) > 1e-9;
    const steps: string[] = state.isPoweredOn
      ? [
          `Posição física do cursor: ${formatMeasurement(quantizeToResolution(clampedRaw, 0.01), 'mm', 0.01)}.`,
          isZeroActive
            ? `Zero relativo (ZERO) ativo com deslocamento de ${formatMeasurement(state.zeroOffset, 'mm', 0.01)}.`
            : 'Modo absoluto (ABS) ativo sem deslocamento de zero.',
          state.isHeld
            ? `Função HOLD congelada exibindo ${formattedApparent}.`
            : `Leitura direta no visor digital (${unit === 'in' ? '0,0005"' : '0,01 mm'}): ${formattedApparent}.`,
        ]
      : ['Visor desligado (OFF). Ligue o instrumento para visualizar a leitura digital.'];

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
      secondaryMetrics: {
        mode: isZeroActive ? 'INC (ZERO)' : 'ABS',
        hold: state.isHeld ? 'HOLD' : 'LIVE',
        power: state.isPoweredOn ? 'ON' : 'OFF',
        alternateUnit: alternateValue,
        zeroOffsetMm: Number(state.zeroOffset.toFixed(2)),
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

  // 2. Fractional inch analog caliper (1/128", 8-division vernier over 1/16" fixed scale)
  if (variant.id === 'analog-1-128' || variant.defaultUnit === 'in-frac') {
    const max128 = Math.round(mmToInches(variant.max) * 128);
    const true128 = clamp(Math.round(mmToInches(clampedRaw) * 128), 0, max128);
    const trueIn = true128 / 128;
    const canonicalTrueValue = cleanZero(Number(inchesToMm(trueIn).toFixed(4)));

    // 8-division vernier: ~1 step (1/128") at 15° viewing angle
    const shiftSteps = computeParallaxSteps(state.parallaxAngleDeg, 5.2);
    const apparent128 = clamp(true128 + shiftSteps, 0, max128);
    const apparentIn = apparent128 / 128;
    const canonicalApparentValue = cleanZero(Number(inchesToMm(apparentIn).toFixed(4)));
    const appliedShiftSteps = apparent128 - true128;
    const parallaxShift = appliedShiftSteps / 128;

    // Decompose into 1/16" main scale marks (each = 8/128") + 0..7 vernier divisions (1/128")
    const main16ths = Math.floor(apparent128 / 8);
    const mainScale = main16ths / 16;
    const vernierIndex = apparent128 % 8;
    const vernierValue = vernierIndex / 128;

    const frac = decimalInchesToFraction128(apparentIn);
    const formattedTrue = formatFractionalInch(trueIn);
    const formattedApparent = formatFractionalInch(apparentIn);
    const mainFormatted = formatFractionalInch(mainScale);

    const steps: string[] = [
      `1. Escala fixa (divisões de 1/16"): antes do zero do nônio lê-se ${mainFormatted} (${main16ths}/16").`,
      `2. Nônio (8 divisões de 1/128"): traço ${vernierIndex} coincide com a escala fixa → +${vernierIndex}/128".`,
      `3. Leitura simplificada: ${mainFormatted} + ${vernierIndex}/128" = ${formattedApparent}.`,
    ];
    if (appliedShiftSteps !== 0) {
      steps.push(
        `Atenção (paralaxe ${formatBrazilianNumber(state.parallaxAngleDeg, 0)}°): deslocamento aparente de ${appliedShiftSteps > 0 ? '+' : ''}${appliedShiftSteps}/128" sobre o valor real (${formattedTrue}).`
      );
    }

    return {
      instrumentId: state.instrumentId,
      variantId: variant.id,
      trueValue: trueIn,
      apparentValue: apparentIn,
      canonicalTrueValue,
      canonicalApparentValue,
      unit: 'in-frac',
      resolution: 1 / 128,
      formattedTrue,
      formattedApparent,
      isOutOfRange,
      rangeWarning,
      secondaryMetrics: {
        metricEquivalentMm: Number(canonicalApparentValue.toFixed(2)),
        raw128ths: apparent128,
        wholeInches: frac.whole,
        numerator: frac.numerator,
        denominator: frac.denominator,
      },
      breakdown: {
        mainScale,
        vernierValue,
        vernierIndex,
        parallaxShift,
        steps,
      },
    };
  }

  // 3. Thousandth-inch analog caliper (0.001", 25-division vernier over 0.025" fixed scale)
  if (variant.id === 'analog-0001in' || variant.defaultUnit === 'in') {
    const maxThousandths = Math.round(mmToInches(variant.max) * 1000);
    const trueThousandths = clamp(
      Math.round(mmToInches(clampedRaw) * 1000),
      0,
      maxThousandths
    );
    const trueIn = Number((trueThousandths / 1000).toFixed(3));
    const canonicalTrueValue = cleanZero(Number(inchesToMm(trueIn).toFixed(4)));

    // Fine 25-division vernier: ~2 steps (0.002") at 15° viewing angle
    const shiftSteps = computeParallaxSteps(state.parallaxAngleDeg, 7.5);
    const apparentThousandths = clamp(
      trueThousandths + shiftSteps,
      0,
      maxThousandths
    );
    const apparentIn = Number((apparentThousandths / 1000).toFixed(3));
    const canonicalApparentValue = cleanZero(Number(inchesToMm(apparentIn).toFixed(4)));
    const appliedShiftSteps = apparentThousandths - trueThousandths;
    const parallaxShift = Number((appliedShiftSteps * 0.001).toFixed(3));

    // Decompose into 0.025" fixed subdivisions + 0..24 vernier divisions (0.001")
    const mainSteps025 = Math.floor(apparentThousandths / 25);
    const mainScale = Number((mainSteps025 * 0.025).toFixed(3));
    const vernierIndex = apparentThousandths % 25;
    const vernierValue = Number((vernierIndex * 0.001).toFixed(3));

    const formattedTrue = formatMeasurement(trueIn, 'in', 0.001);
    const formattedApparent = formatMeasurement(apparentIn, 'in', 0.001);

    const steps: string[] = [
      `1. Escala fixa (subdivisões de 0,025"): antes do zero do nônio lê-se ${formatMeasurement(mainScale, 'in', 0.001)}.`,
      `2. Nônio (25 divisões de 0,001"): traço ${vernierIndex} alinhado → +${formatMeasurement(vernierValue, 'in', 0.001)}.`,
      `3. Soma total: ${formatMeasurement(mainScale, 'in', 0.001)} + ${formatMeasurement(vernierValue, 'in', 0.001)} = ${formattedApparent}.`,
    ];
    if (appliedShiftSteps !== 0) {
      steps.push(
        `Atenção (paralaxe ${formatBrazilianNumber(state.parallaxAngleDeg, 0)}°): deslocamento aparente de ${formatMeasurement(parallaxShift, 'in', 0.001, { showSign: true })} em relação ao valor real (${formattedTrue}).`
      );
    }

    return {
      instrumentId: state.instrumentId,
      variantId: variant.id,
      trueValue: trueIn,
      apparentValue: apparentIn,
      canonicalTrueValue,
      canonicalApparentValue,
      unit: 'in',
      resolution: 0.001,
      formattedTrue,
      formattedApparent,
      isOutOfRange,
      rangeWarning,
      secondaryMetrics: {
        metricEquivalentMm: Number(canonicalApparentValue.toFixed(3)),
        mainSubdivisions025: mainSteps025,
      },
      breakdown: {
        mainScale,
        vernierValue,
        vernierIndex,
        parallaxShift,
        steps,
      },
    };
  }

  // 4. Metric analog calipers (`analog-005` -> 20 div, `analog-002` -> 50 div)
  const resolution = variant.resolution;
  const vernierDivisions = variant.vernierDivisions ?? Math.round(1 / resolution);
  const maxSteps = Math.round(variant.max / resolution);
  const minSteps = Math.round(variant.min / resolution);

  const trueSteps = clamp(Math.round(clampedRaw / resolution), minSteps, maxSteps);
  const trueMm = cleanZero(quantizeToResolution(trueSteps * resolution, resolution));

  // Finer 0.02 mm vernier is more sensitive to viewing angle (~2 steps at 15° vs ~1 step for 0.05 mm)
  const sensitivityGain = resolution <= 0.02 ? 7.5 : 5.0;
  const shiftSteps = computeParallaxSteps(state.parallaxAngleDeg, sensitivityGain);
  const apparentSteps = clamp(trueSteps + shiftSteps, minSteps, maxSteps);
  const apparentMm = cleanZero(
    quantizeToResolution(apparentSteps * resolution, resolution)
  );
  const appliedShiftSteps = apparentSteps - trueSteps;
  const parallaxShift = cleanZero(
    quantizeToResolution(appliedShiftSteps * resolution, resolution)
  );

  // Exact integer decomposition prevents floating-point remainder errors (e.g. 24.65 -> 24 + 13*0.05)
  const mainScale = Math.floor(apparentSteps / vernierDivisions);
  const vernierIndex = apparentSteps % vernierDivisions;
  const vernierValue = cleanZero(
    quantizeToResolution(vernierIndex * resolution, resolution)
  );

  const formattedTrue = formatMeasurement(trueMm, 'mm', resolution);
  const formattedApparent = formatMeasurement(apparentMm, 'mm', resolution);

  const steps: string[] = [
    `1. Escala fixa (mm inteiros): o zero do nônio ultrapassou ${mainScale} mm.`,
    `2. Nônio (${vernierDivisions} divisões × ${formatBrazilianNumber(resolution, 2)} mm): o traço ${vernierIndex} coincide → +${formatMeasurement(vernierValue, 'mm', resolution)}.`,
    `3. Leitura total: ${mainScale} mm + ${formatMeasurement(vernierValue, 'mm', resolution)} = ${formattedApparent}.`,
  ];
  if (appliedShiftSteps !== 0) {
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
    secondaryMetrics: {
      inchEquivalent: Number(mmToInches(apparentMm).toFixed(4)),
      vernierDivisions,
    },
    breakdown: {
      mainScale,
      vernierValue,
      vernierIndex,
      parallaxShift,
      steps,
    },
  };
}
