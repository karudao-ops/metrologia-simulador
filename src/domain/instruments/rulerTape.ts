import type {
  InstrumentReading,
  InstrumentState,
  InstrumentVariantSpec,
} from '../types';
import {
  clamp,
  formatBrazilianNumber,
  formatMeasurement,
  mmToInches,
  quantizeToResolution,
} from '../units';
import {
  checkInstrumentRange,
  cleanZero,
  computeParallaxSteps,
} from './helpers';

/** Typical thickness of a metallic tape measure sliding end hook in mm */
const TAPE_HOOK_THICKNESS_MM = 1;

/**
 * Compute reading for Steel Rulers (0.5 mm and 1 mm) and Metallic Tape Measure (1 mm).
 *
 * Supported variants:
 * - `steel-ruler-05`: 0–300 mm, 0.5 mm graduations, parallax error
 * - `steel-ruler-1`: 0–300 mm, 1 mm graduations, parallax error
 * - `tape-measure-1`: 0–3000 mm, 1 mm graduations, parallax error + sliding end hook
 *   compensation documented for `state.tapeMode` (`'external'` vs `'internal'`)
 */
export function computeRulerTapeReading(
  state: InstrumentState,
  variant: InstrumentVariantSpec
): InstrumentReading {
  const { clampedRaw, isOutOfRange, rangeWarning } = checkInstrumentRange(
    state.rawValue,
    variant
  );

  const resolution = variant.resolution;
  const isTape = variant.subtype === 'tape' || variant.id === 'tape-measure-1';

  const minSteps = Math.round(variant.min / resolution);
  const maxSteps = Math.round(variant.max / resolution);
  const trueSteps = clamp(Math.round(clampedRaw / resolution), minSteps, maxSteps);
  const trueMm = cleanZero(quantizeToResolution(trueSteps * resolution, resolution));

  // Direct-line scale parallax (~1 graduation at 15° viewing angle)
  const shiftSteps = computeParallaxSteps(state.parallaxAngleDeg, 4.5);
  const apparentSteps = clamp(trueSteps + shiftSteps, minSteps, maxSteps);
  const apparentMm = cleanZero(
    quantizeToResolution(apparentSteps * resolution, resolution)
  );
  const appliedShiftSteps = apparentSteps - trueSteps;
  const parallaxShift = cleanZero(
    quantizeToResolution(appliedShiftSteps * resolution, resolution)
  );

  const mainScale = Math.floor(apparentMm + 1e-9);
  const halfStepValue = cleanZero(Number((apparentMm - mainScale).toFixed(1)));
  const vernierIndex = resolution < 1 && halfStepValue >= 0.25 ? 1 : 0;

  const formattedTrue = formatMeasurement(trueMm, 'mm', resolution);
  const formattedApparent = formatMeasurement(apparentMm, 'mm', resolution);

  const steps: string[] = [];
  if (isTape) {
    const isExternal = state.tapeMode === 'external';
    steps.push(
      isExternal
        ? `1. Gancho móvel em modo EXTERNO (tração): o rebite permite avanço de +${TAPE_HOOK_THICKNESS_MM} mm para compensar a espessura do gancho, mantendo o zero na face interna.`
        : `1. Gancho móvel em modo INTERNO (encosto): o gancho recua ${TAPE_HOOK_THICKNESS_MM} mm contra a fita para compensar sua espessura, mantendo o zero na face externa.`
    );
    steps.push(
      `2. Escala da fita (resolução de 1 mm): leitura direta na borda da peça = ${formattedApparent} (${formatBrazilianNumber(apparentMm / 10, 1)} cm).`
    );
  } else if (resolution === 0.5) {
    steps.push(
      `1. Escala principal (mm inteiros): último traço inteiro alcançado = ${mainScale} mm.`
    );
    steps.push(
      vernierIndex === 1
        ? '2. Subdivisão de meio milímetro: borda alinhada ao traço intermediário de 0,5 mm (+0,5 mm).'
        : '2. Subdivisão de meio milímetro: borda alinhada exatamente sobre o traço inteiro (+0,0 mm).'
    );
    steps.push(`3. Leitura total na régua de aço: ${formattedApparent}.`);
  } else {
    steps.push(
      `1. Escala graduada em milímetros (1 mm): traço mais próximo da aresta de referência = ${formattedApparent}.`
    );
  }

  if (appliedShiftSteps !== 0) {
    steps.push(
      `Atenção (paralaxe ${formatBrazilianNumber(state.parallaxAngleDeg, 0)}°): olhar inclinado deslocou a leitura em ${formatMeasurement(parallaxShift, 'mm', resolution, { showSign: true })} sobre o valor real (${formattedTrue}).`
    );
  }

  const secondaryMetrics: Record<string, number | string> = {
    centimeters: Number((apparentMm / 10).toFixed(2)),
    inchEquivalent: Number(mmToInches(apparentMm).toFixed(3)),
  };

  if (isTape) {
    secondaryMetrics.meters = Number((apparentMm / 1000).toFixed(3));
    secondaryMetrics.tapeMode =
      state.tapeMode === 'external' ? 'Externa (tração)' : 'Interna (encosto)';
    secondaryMetrics.hookCompensationMm = TAPE_HOOK_THICKNESS_MM;
    secondaryMetrics.hookMovement =
      state.tapeMode === 'external'
        ? 'Gancho estendido (+1 mm compensado)'
        : 'Gancho recuado (-1 mm compensado)';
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
    secondaryMetrics,
    breakdown: {
      mainScale,
      vernierValue: halfStepValue,
      vernierIndex,
      parallaxShift,
      steps,
    },
  };
}
