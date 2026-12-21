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
  formatPrecisionInch,
  resolveActiveUnit,
} from './helpers';

interface MicrometerScaleDecomposition {
  mainScale: number;
  halfMmVisible: boolean;
  thimbleDivisions: number;
  vernierIndex: number;
  vernierValue: number;
}

/**
 * Decompose a millimeter reading into sleeve integer mm, 0.5 mm half-mark,
 * thimble divisions (0..49, each 0.01 mm), and optional 0.001 mm vernier index (0..9).
 *
 * Uses integer micrometers (1 µm = 0.001 mm) to eliminate floating-point rounding drift.
 */
function decomposeMicrometerMm(
  valueMm: number,
  hasVernier: boolean
): MicrometerScaleDecomposition {
  const safeMm = Math.max(0, valueMm);
  const totalMicrons = hasVernier
    ? Math.round(safeMm * 1000)
    : Math.round(safeMm * 100) * 10;

  const mainScale = Math.floor(totalMicrons / 1000);
  const remMicrons = totalMicrons - mainScale * 1000;
  const halfMmVisible = remMicrons >= 500;
  const subHalfMicrons = halfMmVisible ? remMicrons - 500 : remMicrons;
  const thimbleDivisions = Math.floor(subHalfMicrons / 10);
  const vernierIndex = hasVernier ? subHalfMicrons % 10 : 0;
  const vernierValue = cleanZero(
    Number(
      ((halfMmVisible ? 0.5 : 0) + thimbleDivisions * 0.01 + vernierIndex * 0.001).toFixed(
        hasVernier ? 3 : 2
      )
    )
  );

  return {
    mainScale,
    halfMmVisible,
    thimbleDivisions,
    vernierIndex,
    vernierValue,
  };
}

/**
 * Compute reading for External, Internal (25–50 mm), and Depth Micrometers.
 *
 * Supported variants:
 * - `external-analog-001` (0–25 mm, 0.01 mm)
 * - `external-vernier-0001` (0–25 mm, 0.001 mm with 10-div sleeve vernier)
 * - `external-digital` (0–25 mm, 0.001 mm / 0.00005", ORIGIN + ZERO + HOLD + ON/OFF)
 * - `internal-analog-001` (25–50 mm, 0.01 mm)
 * - `internal-digital` (25–50 mm, 0.001 mm / 0.00005", ORIGIN + ZERO + HOLD + ON/OFF)
 * - `depth-analog-001` (0–25 mm, 0.01 mm, inverted sleeve scale)
 * - `depth-vernier-0001` (0–25 mm, 0.001 mm, inverted sleeve scale)
 * - `depth-digital` (0–25 mm, 0.001 mm / 0.00005", ORIGIN + ZERO + HOLD + ON/OFF)
 */
export function computeMicrometerReading(
  state: InstrumentState,
  variant: InstrumentVariantSpec
): InstrumentReading {
  const { clampedRaw, isOutOfRange, rangeWarning } = checkInstrumentRange(
    state.rawValue,
    variant
  );

  const isDepth = variant.subtype === 'depth';
  const isInternal = variant.subtype === 'internal';
  const hasVernier = Boolean(variant.vernierDivisions && variant.vernierDivisions > 0);

  // 1. Digital micrometers (external, internal, depth)
  if (variant.technology === 'digital') {
    const unit = resolveActiveUnit(state, variant);
    const displayResolution = unit === 'in' ? 0.00005 : 0.001;

    // ORIGIN retains the absolute closed-spindle value (e.g., 0.000 mm for 0-25, 25.000 mm for 25-50)
    const originReference = Number.isFinite(state.originValue)
      ? state.originValue
      : variant.min;
    const absoluteWithOriginMm = cleanZero(
      originReference + (clampedRaw - variant.min)
    );
    const relativeCanonicalMm = cleanZero(absoluteWithOriginMm - state.zeroOffset);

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

    const formattedTrue =
      unit === 'in'
        ? formatPrecisionInch(trueValue, displayResolution)
        : formatMeasurement(trueValue, 'mm', 0.001);

    const formattedApparent = state.isPoweredOn
      ? unit === 'in'
        ? formatPrecisionInch(apparentValue, displayResolution)
        : formatMeasurement(apparentValue, 'mm', 0.001)
      : 'OFF';

    // Physical sleeve/thimble breakdown still reflects spindle mechanics
    const physicalDecomp = decomposeMicrometerMm(
      quantizeToResolution(clampedRaw, 0.001),
      true
    );

    const isZeroActive = Math.abs(state.zeroOffset) > 1e-9;
    const alternateUnit =
      unit === 'in'
        ? formatMeasurement(canonicalApparentValue, 'mm', 0.001)
        : formatPrecisionInch(
            quantizeToResolution(mmToInches(canonicalApparentValue), 0.00005),
            0.00005
          );

    const steps: string[] = state.isPoweredOn
      ? [
          `Origem absoluta (ORIGIN) retida em ${formatMeasurement(originReference, 'mm', 0.001)}.`,
          isDepth
            ? `Avanço da haste de profundidade: ${formatMeasurement(quantizeToResolution(clampedRaw, 0.001), 'mm', 0.001)}.`
            : `Posição mecânica do fuso (${isInternal ? 'interno 25–50 mm' : 'externo 0–25 mm'}): ${formatMeasurement(quantizeToResolution(clampedRaw, 0.001), 'mm', 0.001)}.`,
          isZeroActive
            ? `Zero relativo (ZERO/INC) ativo com deslocamento de ${formatMeasurement(state.zeroOffset, 'mm', 0.001)}.`
            : 'Modo absoluto (ABS) exibindo leitura direta referenciada à origem.',
          state.isHeld
            ? `Função HOLD congelada em ${formattedApparent}.`
            : `Leitura digital (${unit === 'in' ? '0,00005"' : '0,001 mm'}): ${formattedApparent}.`,
        ]
      : ['Visor desligado (OFF). A origem (ORIGIN) permanece retida na memória interna.'];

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
        subtype: variant.subtype ?? 'external',
        originMm: Number(originReference.toFixed(3)),
        zeroOffsetMm: Number(state.zeroOffset.toFixed(3)),
        mode: isZeroActive ? 'INC' : 'ABS',
        hold: state.isHeld ? 'HOLD' : 'LIVE',
        power: state.isPoweredOn ? 'ON' : 'OFF',
        alternateUnit,
        ...(isDepth
          ? {
              invertedScale: 'Sim (escala da bainha invertida)',
              sleeveExposedRemainingMm: Number((variant.max - clampedRaw).toFixed(3)),
            }
          : {}),
      },
      breakdown: {
        mainScale: physicalDecomp.mainScale,
        vernierValue: physicalDecomp.vernierValue,
        vernierIndex: physicalDecomp.vernierIndex,
        thimbleDivisions: physicalDecomp.thimbleDivisions,
        halfMmVisible: physicalDecomp.halfMmVisible,
        parallaxShift: 0,
        steps,
      },
    };
  }

  // 2. Analog micrometers (0.01 mm thimble or 0.001 mm sleeve vernier)
  const resolution = variant.resolution;
  const minSteps = Math.round(variant.min / resolution);
  const maxSteps = Math.round(variant.max / resolution);
  const trueSteps = clamp(Math.round(clampedRaw / resolution), minSteps, maxSteps);
  const trueMm = cleanZero(quantizeToResolution(trueSteps * resolution, resolution));

  // Thimble parallax (~1 step at 15° for 0.01 mm; ~2 steps at 15° for 0.001 mm vernier)
  const sensitivityGain = hasVernier ? 7.5 : 5.0;
  const shiftSteps = computeParallaxSteps(state.parallaxAngleDeg, sensitivityGain);
  const apparentSteps = clamp(trueSteps + shiftSteps, minSteps, maxSteps);
  const apparentMm = cleanZero(
    quantizeToResolution(apparentSteps * resolution, resolution)
  );
  const appliedShiftSteps = apparentSteps - trueSteps;
  const parallaxShift = cleanZero(
    quantizeToResolution(appliedShiftSteps * resolution, resolution)
  );

  const decomp = decomposeMicrometerMm(apparentMm, hasVernier);
  const formattedTrue = formatMeasurement(trueMm, 'mm', resolution);
  const formattedApparent = formatMeasurement(apparentMm, 'mm', resolution);

  const thimbleMm = Number((decomp.thimbleDivisions * 0.01).toFixed(2));
  const halfMm = decomp.halfMmVisible ? 0.5 : 0;
  const vernierMm = Number((decomp.vernierIndex * 0.001).toFixed(3));

  const steps: string[] = [];
  if (isDepth) {
    steps.push(
      `1. Bainha com escala INVERTIDA (0 à direita → 25 à esquerda): o tambor cobre os traços menores; inteiro coberto = ${decomp.mainScale} mm.`
    );
  } else if (isInternal) {
    steps.push(
      `1. Bainha (faixa 25–50 mm): último traço inteiro visível = ${decomp.mainScale} mm.`
    );
  } else {
    steps.push(`1. Bainha (mm inteiros): último traço superior visível = ${decomp.mainScale} mm.`);
  }

  steps.push(
    decomp.halfMmVisible
      ? '2. Meio milímetro (bainha inferior): traço de 0,50 mm VISÍVEL (+0,50 mm).'
      : '2. Meio milímetro (bainha inferior): traço de 0,50 mm NÃO visível (+0,00 mm).'
  );

  steps.push(
    `3. Tambor (50 divisões × 0,01 mm): divisão ${decomp.thimbleDivisions} alinhada à linha de referência (+${formatMeasurement(thimbleMm, 'mm', 0.01)}).`
  );

  if (hasVernier) {
    steps.push(
      `4. Nônio da bainha (10 divisões × 0,001 mm): traço ${decomp.vernierIndex} coincidente (+${formatMeasurement(vernierMm, 'mm', 0.001)}).`
    );
    steps.push(
      `5. Soma total: ${decomp.mainScale} + ${formatBrazilianNumber(halfMm, 2)} + ${formatBrazilianNumber(thimbleMm, 2)} + ${formatBrazilianNumber(vernierMm, 3)} = ${formattedApparent}.`
    );
  } else {
    steps.push(
      `4. Soma total: ${decomp.mainScale} + ${formatBrazilianNumber(halfMm, 2)} + ${formatBrazilianNumber(thimbleMm, 2)} = ${formattedApparent}.`
    );
  }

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
      subtype: variant.subtype ?? 'external',
      inchEquivalent: Number(mmToInches(apparentMm).toFixed(4)),
      sleeveIntegerMm: decomp.mainScale,
      halfMmContribution: halfMm,
      thimbleContributionMm: thimbleMm,
      ...(hasVernier ? { vernierContributionMm: vernierMm } : {}),
      ...(isDepth
        ? {
            invertedScale: 'Sim (leitura da direita para a esquerda)',
            sleeveExposedRemainingMm: Number((variant.max - apparentMm).toFixed(3)),
          }
        : {}),
    },
    breakdown: {
      mainScale: decomp.mainScale,
      vernierValue: decomp.vernierValue,
      vernierIndex: decomp.vernierIndex,
      thimbleDivisions: decomp.thimbleDivisions,
      halfMmVisible: decomp.halfMmVisible,
      parallaxShift,
      steps,
    },
  };
}
