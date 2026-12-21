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
  resolveActiveUnit,
} from './helpers';

/**
 * Compute reading for the Height Gauge (Traçador de Altura).
 *
 * Supported variants:
 * - `analog-002`: 0–300 mm column with 0.02 mm vernier (50 divisions) and parallax simulation
 * - `digital-001`: 0–300 mm digital column (0.01 mm / 0.0005") with PRESET, ZERO, HOLD, ON/OFF
 */
export function computeHeightGaugeReading(
  state: InstrumentState,
  variant: InstrumentVariantSpec
): InstrumentReading {
  const { clampedRaw, isOutOfRange, rangeWarning } = checkInstrumentRange(
    state.rawValue,
    variant
  );

  // 1. Digital column height gauge (`digital-001`)
  if (variant.technology === 'digital') {
    const unit = resolveActiveUnit(state, variant);
    const displayResolution = unit === 'in' ? 0.0005 : 0.01;

    // Effective displayed height = physical column height - zeroOffset + presetValue
    const presetMm = Number.isFinite(state.presetValue) ? state.presetValue : 0;
    const effectiveCanonicalMm = cleanZero(clampedRaw - state.zeroOffset + presetMm);

    const trueValue =
      unit === 'in'
        ? cleanZero(quantizeToResolution(mmToInches(effectiveCanonicalMm), displayResolution))
        : cleanZero(quantizeToResolution(effectiveCanonicalMm, displayResolution));

    const canonicalTrueValue =
      unit === 'in'
        ? cleanZero(Number(inchesToMm(trueValue).toFixed(4)))
        : trueValue;

    const apparentSourceMm =
      state.isHeld && state.heldValue !== null && Number.isFinite(state.heldValue)
        ? state.heldValue
        : effectiveCanonicalMm;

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

    const hasPreset = Math.abs(presetMm) > 1e-9;
    const hasZero = Math.abs(state.zeroOffset) > 1e-9;
    const modeLabel = hasPreset ? 'PRESET' : hasZero ? 'INC (ZERO)' : 'ABS';

    const alternateUnit =
      unit === 'in'
        ? formatMeasurement(canonicalApparentValue, 'mm', 0.01)
        : formatMeasurement(
            quantizeToResolution(mmToInches(canonicalApparentValue), 0.0005),
            'in',
            0.0005
          );

    const steps: string[] = state.isPoweredOn
      ? [
          `Altura física do riscador sobre o desempeno: ${formatMeasurement(quantizeToResolution(clampedRaw, 0.01), 'mm', 0.01)}.`,
          hasZero
            ? `Referência ZERO aplicada em ${formatMeasurement(state.zeroOffset, 'mm', 0.01)}.`
            : 'Zero coincidente com o plano do desempeno (0,00 mm).',
          hasPreset
            ? `Valor pré-ajustado (PRESET) somado: +${formatMeasurement(presetMm, 'mm', 0.01)}.`
            : 'Sem valor de pré-ajuste (PRESET = 0,00 mm).',
          state.isHeld
            ? `Função HOLD ativa congelando o visor em ${formattedApparent}.`
            : `Leitura digital na coluna: ${formattedApparent}.`,
        ]
      : ['Visor desligado (OFF). Ligue a coluna digital para ler a altura.'];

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
        mode: modeLabel,
        presetMm: Number(presetMm.toFixed(2)),
        zeroOffsetMm: Number(state.zeroOffset.toFixed(2)),
        hold: state.isHeld ? 'HOLD' : 'LIVE',
        power: state.isPoweredOn ? 'ON' : 'OFF',
        alternateUnit,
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

  // 2. Analog vernier height gauge (`analog-002`: 0.02 mm, 50 divisions, 0..300 mm)
  const resolution = variant.resolution;
  const vernierDivisions = variant.vernierDivisions ?? 50;
  const minSteps = Math.round(variant.min / resolution);
  const maxSteps = Math.round(variant.max / resolution);

  const trueSteps = clamp(Math.round(clampedRaw / resolution), minSteps, maxSteps);
  const trueMm = cleanZero(quantizeToResolution(trueSteps * resolution, resolution));

  // 0.02 mm vertical vernier shifts ~2 divisions at 15° vertical viewing angle
  const shiftSteps = computeParallaxSteps(state.parallaxAngleDeg, 7.5);
  const apparentSteps = clamp(trueSteps + shiftSteps, minSteps, maxSteps);
  const apparentMm = cleanZero(
    quantizeToResolution(apparentSteps * resolution, resolution)
  );
  const appliedShiftSteps = apparentSteps - trueSteps;
  const parallaxShift = cleanZero(
    quantizeToResolution(appliedShiftSteps * resolution, resolution)
  );

  const mainScale = Math.floor(apparentSteps / vernierDivisions);
  const vernierIndex = apparentSteps % vernierDivisions;
  const vernierValue = cleanZero(
    quantizeToResolution(vernierIndex * resolution, resolution)
  );

  const formattedTrue = formatMeasurement(trueMm, 'mm', resolution);
  const formattedApparent = formatMeasurement(apparentMm, 'mm', resolution);

  const steps: string[] = [
    `1. Coluna graduada (mm inteiros): zero do nônio acima de ${mainScale} mm.`,
    `2. Nônio vertical (50 divisões × 0,02 mm): traço ${vernierIndex} alinhado → +${formatMeasurement(vernierValue, 'mm', resolution)}.`,
    `3. Altura total medida sobre o desempeno: ${mainScale} mm + ${formatMeasurement(vernierValue, 'mm', resolution)} = ${formattedApparent}.`,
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
