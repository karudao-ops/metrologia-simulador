import type {
  InstrumentState,
  InstrumentVariantSpec,
  MeasurementUnit,
} from '../types';
import {
  clamp,
  formatBrazilianNumber,
  formatMeasurement,
  mmToInches,
} from '../units';

export interface RangeCheckResult {
  clampedRaw: number;
  isOutOfRange: boolean;
  rangeWarning?: string;
}

const EPSILON = 1e-9;

/**
 * Normalize floating-point negative zero and sub-epsilon noise to exact 0.
 */
export function cleanZero(value: number): number {
  return Math.abs(value) < 1e-10 ? 0 : value;
}

/**
 * Resolve the active display unit safely against the variant's supported units.
 */
export function resolveActiveUnit(
  state: InstrumentState,
  variant: InstrumentVariantSpec
): MeasurementUnit {
  if (variant.supportedUnits.includes(state.unit)) {
    return state.unit;
  }
  return variant.defaultUnit;
}

/**
 * Validate physical rawValue against the variant's mechanical range [min, max].
 * Always returns a safely clamped value so no reading is computed beyond range.
 */
export function checkInstrumentRange(
  rawValue: number,
  variant: InstrumentVariantSpec,
  options?: { stepMinutes?: number }
): RangeCheckResult {
  const isOutOfRange =
    !Number.isFinite(rawValue) ||
    rawValue < variant.min - EPSILON ||
    rawValue > variant.max + EPSILON;

  const clampedRaw = clamp(rawValue, variant.min, variant.max);

  if (!isOutOfRange) {
    return { clampedRaw, isOutOfRange: false };
  }

  const minDisplay =
    variant.defaultUnit === 'in' || variant.defaultUnit === 'in-frac'
      ? mmToInches(variant.min)
      : variant.min;
  const maxDisplay =
    variant.defaultUnit === 'in' || variant.defaultUnit === 'in-frac'
      ? mmToInches(variant.max)
      : variant.max;

  const minLabel = formatMeasurement(
    minDisplay,
    variant.defaultUnit,
    variant.resolution,
    options
  );
  const maxLabel = formatMeasurement(
    maxDisplay,
    variant.defaultUnit,
    variant.resolution,
    options
  );

  return {
    clampedRaw,
    isOutOfRange: true,
    rangeWarning: `Valor fora da faixa de medição (${minLabel} a ${maxLabel}). Leitura limitada ao curso do instrumento.`,
  };
}

/**
 * Compute discrete parallax shift in resolution steps from viewing angle.
 *
 * Physical model:
 * When the observer's eye is displaced by angle theta from the normal to the scale,
 * the separation gap h between the vernier/pointer and the main scale projects an
 * apparent lateral shift proportional to h * tan(theta).
 *
 * The shift is quantized to integer steps of the variant's resolution so the apparent
 * reading always aligns with a real graduation while trueValue remains exact.
 *
 * @param parallaxAngleDeg Viewing angle in degrees (clamped to [-25, +25])
 * @param sensitivityGain Calibration gain (typically ~4.5–5.5 for coarser scales, ~7.5 for finer verniers)
 */
export function computeParallaxSteps(
  parallaxAngleDeg: number,
  sensitivityGain: number
): number {
  const angle = clamp(parallaxAngleDeg, -25, 25);
  if (Math.abs(angle) < 1e-6) {
    return 0;
  }
  const rad = (angle * Math.PI) / 180;
  return cleanZero(Math.round(Math.tan(rad) * sensitivityGain));
}

/**
 * Evaluate a reading against lower/upper tolerance limits with floating-point safety.
 */
export function evaluatePassFail(
  value: number,
  toleranceLower: number,
  toleranceUpper: number
): 'pass' | 'fail-low' | 'fail-high' {
  const lower = Math.min(toleranceLower, toleranceUpper);
  const upper = Math.max(toleranceLower, toleranceUpper);
  if (value < lower - EPSILON) {
    return 'fail-low';
  }
  if (value > upper + EPSILON) {
    return 'fail-high';
  }
  return 'pass';
}

/**
 * Format high-resolution inch readings (e.g., 0.00005") preserving all 5 decimal digits
 * where standard formatMeasurement caps at 4 decimals.
 */
export function formatPrecisionInch(
  value: number,
  resolution: number,
  showSign?: boolean
): string {
  if (resolution < 0.0001) {
    const safe = cleanZero(value);
    const signPrefix = showSign && safe > 1e-10 ? '+' : '';
    return `${signPrefix}${formatBrazilianNumber(safe, 5)}"`;
  }
  return formatMeasurement(value, 'in', resolution, { showSign });
}
