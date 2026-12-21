import type {
  InstrumentReading,
  InstrumentState,
  InstrumentVariantSpec,
} from '../types';
import {
  clamp,
  decimalDegreesToDms,
  formatBrazilianNumber,
  formatDms,
  formatMeasurement,
  quantizeToResolution,
} from '../units';
import {
  checkInstrumentRange,
  cleanZero,
  computeParallaxSteps,
  resolveActiveUnit,
} from './helpers';

/**
 * Compute reading for the Semicircular Protractor (Transferidor de Graus).
 *
 * Variant: `analog-1deg` (0°–180°, 1° direct graduation, parallax simulation).
 */
export function computeProtractorReading(
  state: InstrumentState,
  variant: InstrumentVariantSpec
): InstrumentReading {
  const { clampedRaw, isOutOfRange, rangeWarning } = checkInstrumentRange(
    state.rawValue,
    variant
  );

  const resolution = variant.resolution;
  const trueDeg = cleanZero(
    clamp(quantizeToResolution(clampedRaw, resolution), variant.min, variant.max)
  );

  // Direct angular graduation parallax (~1° at 15° viewing angle)
  const shiftSteps = computeParallaxSteps(state.parallaxAngleDeg, 4.5);
  const apparentDeg = cleanZero(
    clamp(
      quantizeToResolution(trueDeg + shiftSteps * resolution, resolution),
      variant.min,
      variant.max
    )
  );
  const parallaxShift = cleanZero(
    quantizeToResolution(apparentDeg - trueDeg, resolution)
  );

  const formattedTrue = formatMeasurement(trueDeg, 'deg', resolution);
  const formattedApparent = formatMeasurement(apparentDeg, 'deg', resolution);
  const supplementaryDeg = cleanZero(Number((180 - apparentDeg).toFixed(1)));
  const radians = Number(((apparentDeg * Math.PI) / 180).toFixed(4));

  const steps: string[] = [
    `1. Alinhe a base do transferidor à aresta de referência (0°) e o vértice ao centro do semicírculo.`,
    `2. Leitura direta na escala de 1°: a lâmina aponta para ${formattedApparent}.`,
    `3. Ângulo suplementar correspondente (180° − θ): ${formatMeasurement(supplementaryDeg, 'deg', resolution)}.`,
  ];
  if (Math.abs(parallaxShift) > 1e-9) {
    steps.push(
      `Atenção (paralaxe ${formatBrazilianNumber(state.parallaxAngleDeg, 0)}°): deslocamento aparente de ${formatMeasurement(parallaxShift, 'deg', resolution, { showSign: true })} sobre o ângulo real (${formattedTrue}).`
    );
  }

  return {
    instrumentId: state.instrumentId,
    variantId: variant.id,
    trueValue: trueDeg,
    apparentValue: apparentDeg,
    canonicalTrueValue: trueDeg,
    canonicalApparentValue: apparentDeg,
    unit: 'deg',
    resolution,
    formattedTrue,
    formattedApparent,
    isOutOfRange,
    rangeWarning,
    secondaryMetrics: {
      supplementaryDeg,
      ...(apparentDeg <= 90
        ? { complementaryDeg: cleanZero(Number((90 - apparentDeg).toFixed(1))) }
        : {}),
      radians,
    },
    breakdown: {
      mainScale: apparentDeg,
      vernierValue: 0,
      vernierIndex: 0,
      parallaxShift,
      steps,
    },
  };
}

/**
 * Compute reading for the Universal Bevel Protractor (Goniômetro Universal).
 *
 * Supported variants:
 * - `analog-5min`: 0°–90° quadrant scale with 12-division circular vernier (5' resolution),
 *   decomposed into whole degrees (`mainScale`) + vernier index `0..11` (0'..55').
 * - `digital-005` (0.05°) & `digital-001` (0.01°): 0°–360°, supports `deg` and `dms`
 *   display modes, ZERO, HOLD, and ON/OFF.
 */
export function computeBevelProtractorReading(
  state: InstrumentState,
  variant: InstrumentVariantSpec
): InstrumentReading {
  const isAnalogFiveMin =
    variant.technology === 'analog' || variant.id === 'analog-5min';

  const { clampedRaw, isOutOfRange, rangeWarning } = checkInstrumentRange(
    state.rawValue,
    variant,
    isAnalogFiveMin ? { stepMinutes: 5 } : undefined
  );

  // 1. Analog 5-arcminute vernier bevel protractor (`analog-5min`, 0°–90°)
  if (isAnalogFiveMin) {
    const stepMinutes = 5;
    const resolutionDeg = stepMinutes / 60;
    const minSteps = Math.round((variant.min * 60) / stepMinutes);
    const maxSteps = Math.round((variant.max * 60) / stepMinutes);

    // Work in exact integer 5' steps to avoid repeating-decimal drift (5/60 = 0.083333...)
    const trueSteps = clamp(
      Math.round((clampedRaw * 60) / stepMinutes),
      minSteps,
      maxSteps
    );
    const trueDeg = cleanZero(Number(((trueSteps * stepMinutes) / 60).toFixed(6)));

    // Circular 5' vernier parallax (~2 steps = 10' at 15° viewing angle)
    const shiftSteps = computeParallaxSteps(state.parallaxAngleDeg, 6.8);
    const apparentSteps = clamp(trueSteps + shiftSteps, minSteps, maxSteps);
    const apparentDeg = cleanZero(
      Number(((apparentSteps * stepMinutes) / 60).toFixed(6))
    );
    const appliedShiftSteps = apparentSteps - trueSteps;
    const parallaxShiftDeg = cleanZero(
      Number(((appliedShiftSteps * stepMinutes) / 60).toFixed(6))
    );

    const totalMinutes = apparentSteps * stepMinutes;
    const mainScale = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    const vernierIndex = Math.round(minutes / stepMinutes); // 0..11
    const vernierValue = cleanZero(Number((minutes / 60).toFixed(6)));

    const formattedTrue = formatMeasurement(trueDeg, 'dms', resolutionDeg, {
      stepMinutes: 5,
    });
    const formattedApparent = formatMeasurement(apparentDeg, 'dms', resolutionDeg, {
      stepMinutes: 5,
    });

    const steps: string[] = [
      `1. Disco principal (graus inteiros): o zero do nônio ultrapassou ${mainScale}°.`,
      `2. Nônio circular (12 divisões de 5'): no sentido da leitura, o traço ${vernierIndex} (${String(minutes).padStart(2, '0')}') coincide com o disco principal.`,
      `3. Soma angular: ${mainScale}° + ${String(minutes).padStart(2, '0')}' = ${formattedApparent}.`,
    ];
    if (appliedShiftSteps !== 0) {
      const shiftMin = appliedShiftSteps * stepMinutes;
      steps.push(
        `Atenção (paralaxe ${formatBrazilianNumber(state.parallaxAngleDeg, 0)}°): deslocamento aparente de ${shiftMin > 0 ? '+' : ''}${shiftMin}' sobre o ângulo real (${formattedTrue}).`
      );
    }

    return {
      instrumentId: state.instrumentId,
      variantId: variant.id,
      trueValue: trueDeg,
      apparentValue: apparentDeg,
      canonicalTrueValue: trueDeg,
      canonicalApparentValue: apparentDeg,
      unit: 'dms',
      resolution: resolutionDeg,
      formattedTrue,
      formattedApparent,
      isOutOfRange,
      rangeWarning,
      secondaryMetrics: {
        decimalDegrees: Number(apparentDeg.toFixed(4)),
        degrees: mainScale,
        minutes,
        supplementaryDeg: Number((180 - apparentDeg).toFixed(2)),
        complementaryDeg: Number((90 - apparentDeg).toFixed(2)),
      },
      breakdown: {
        mainScale,
        vernierValue,
        vernierIndex,
        parallaxShift: parallaxShiftDeg,
        steps,
      },
    };
  }

  // 2. Digital bevel protractors (`digital-005` 0.05° / `digital-001` 0.01°)
  const unit = resolveActiveUnit(state, variant);
  const resolution = variant.resolution;
  const relativeDeg = cleanZero(clampedRaw - state.zeroOffset);
  const trueDeg = cleanZero(quantizeToResolution(relativeDeg, resolution));

  const apparentSourceDeg =
    state.isHeld && state.heldValue !== null && Number.isFinite(state.heldValue)
      ? state.heldValue
      : relativeDeg;
  const apparentDeg = cleanZero(quantizeToResolution(apparentSourceDeg, resolution));

  const formattedTrue = formatMeasurement(trueDeg, unit, resolution);
  const formattedApparent = state.isPoweredOn
    ? formatMeasurement(apparentDeg, unit, resolution)
    : 'OFF';

  const dms = decimalDegreesToDms(apparentDeg);
  const isZeroActive = Math.abs(state.zeroOffset) > 1e-9;

  const steps: string[] = state.isPoweredOn
    ? [
        `Ângulo mecânico da lâmina: ${formatMeasurement(quantizeToResolution(clampedRaw, resolution), 'deg', resolution)}.`,
        isZeroActive
          ? `Referência ZERO aplicada em ${formatMeasurement(state.zeroOffset, 'deg', resolution)}.`
          : 'Modo absoluto (ABS) sem deslocamento de zero.',
        state.isHeld
          ? `Função HOLD congelada em ${formattedApparent}.`
          : `Leitura digital (${unit === 'dms' ? 'GMS' : 'graus decimais'}): ${formattedApparent}.`,
      ]
    : ['Visor desligado (OFF). Ligue o goniômetro digital para ler o ângulo.'];

  return {
    instrumentId: state.instrumentId,
    variantId: variant.id,
    trueValue: trueDeg,
    apparentValue: apparentDeg,
    canonicalTrueValue: trueDeg,
    canonicalApparentValue: apparentDeg,
    unit,
    resolution,
    formattedTrue,
    formattedApparent,
    isOutOfRange,
    rangeWarning,
    secondaryMetrics: {
      decimalDegrees: Number(apparentDeg.toFixed(2)),
      dmsFormatted: formatDms(apparentDeg),
      degrees: dms.degrees,
      minutes: dms.minutes,
      seconds: dms.seconds,
      supplementaryDeg: Number((180 - apparentDeg).toFixed(2)),
      zeroOffsetDeg: Number(state.zeroOffset.toFixed(2)),
      mode: isZeroActive ? 'INC (ZERO)' : 'ABS',
      hold: state.isHeld ? 'HOLD' : 'LIVE',
      power: state.isPoweredOn ? 'ON' : 'OFF',
    },
    breakdown: {
      mainScale: Math.trunc(apparentDeg),
      vernierValue: cleanZero(
        Number((apparentDeg - Math.trunc(apparentDeg)).toFixed(4))
      ),
      vernierIndex: 0,
      parallaxShift: 0,
      steps,
    },
  };
}
