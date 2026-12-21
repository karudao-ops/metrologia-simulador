import type { MeasurementUnit } from './types';

export const MM_PER_INCH = 25.4;

/**
 * Clamp a number into [min, max], returning safe bounds for NaN/Infinity.
 */
export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

/**
 * Quantize a continuous physical value to the exact resolution step of an instrument.
 * Avoids floating-point artifacts (e.g. 12.350000000000001).
 */
export function quantizeToResolution(value: number, resolution: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(resolution) || resolution <= 0) {
    return 0;
  }
  const steps = Math.round(value / resolution);
  const quantized = steps * resolution;
  const decimals = countDecimals(resolution);
  return Number(quantized.toFixed(Math.min(decimals + 2, 6)));
}

export function countDecimals(step: number): number {
  if (!Number.isFinite(step) || step <= 0) return 2;
  const normalized = step.toString().toLowerCase();
  if (normalized.includes('e-')) {
    const [, exp] = normalized.split('e-');
    return Number.parseInt(exp, 10) || 2;
  }
  const parts = normalized.split('.');
  return parts[1]?.length ?? 0;
}

export function mmToInches(mm: number): number {
  return mm / MM_PER_INCH;
}

export function inchesToMm(inches: number): number {
  return inches * MM_PER_INCH;
}

export function degToMmPerM(deg: number): number {
  return Math.tan((deg * Math.PI) / 180) * 1000;
}

export function mmPerMToDeg(mmPerM: number): number {
  return (Math.atan(mmPerM / 1000) * 180) / Math.PI;
}

export function degToPercentSlope(deg: number): number {
  return Math.tan((deg * Math.PI) / 180) * 100;
}

export function percentSlopeToDeg(percent: number): number {
  return (Math.atan(percent / 100) * 180) / Math.PI;
}

export function gcd(a: number, b: number): number {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

export interface FractionalInch {
  whole: number;
  numerator: number;
  denominator: number;
  raw128ths: number;
  sign: 1 | -1;
}

/**
 * Convert decimal inches into simplified fractional inches at 1/128" resolution.
 */
export function decimalInchesToFraction128(inches: number): FractionalInch {
  const sign: 1 | -1 = inches < 0 ? -1 : 1;
  const absInches = Math.abs(inches);
  const total128 = Math.round(absInches * 128);
  const whole = Math.floor(total128 / 128);
  const rem = total128 % 128;
  if (rem === 0) {
    return { whole, numerator: 0, denominator: 1, raw128ths: total128, sign };
  }
  const divisor = gcd(rem, 128);
  return {
    whole,
    numerator: rem / divisor,
    denominator: 128 / divisor,
    raw128ths: total128,
    sign,
  };
}

export function formatFractionalInch(inches: number): string {
  const f = decimalInchesToFraction128(inches);
  const prefix = f.sign < 0 && (f.whole > 0 || f.numerator > 0) ? '-' : '';
  if (f.numerator === 0) {
    return `${prefix}${f.whole}"`;
  }
  if (f.whole === 0) {
    return `${prefix}${f.numerator}/${f.denominator}"`;
  }
  return `${prefix}${f.whole} ${f.numerator}/${f.denominator}"`;
}

export interface DmsAngle {
  sign: 1 | -1;
  degrees: number;
  minutes: number;
  seconds: number;
}

/**
 * Convert decimal degrees into Degrees / Minutes / Seconds, snapping minutes when stepMinutes is given (e.g. 5').
 */
export function decimalDegreesToDms(deg: number, stepMinutes?: number): DmsAngle {
  const sign: 1 | -1 = deg < 0 ? -1 : 1;
  const absDeg = Math.abs(deg);

  if (stepMinutes && stepMinutes > 0) {
    const totalMinutes = Math.round((absDeg * 60) / stepMinutes) * stepMinutes;
    const degrees = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    return { sign, degrees, minutes, seconds: 0 };
  }

  const totalSeconds = Math.round(absDeg * 3600);
  const degrees = Math.floor(totalSeconds / 3600);
  const remAfterDeg = totalSeconds % 3600;
  const minutes = Math.floor(remAfterDeg / 60);
  const seconds = remAfterDeg % 60;
  return { sign, degrees, minutes, seconds };
}

export function formatDms(deg: number, stepMinutes?: number): string {
  const dms = decimalDegreesToDms(deg, stepMinutes);
  const prefix = dms.sign < 0 && (dms.degrees > 0 || dms.minutes > 0 || dms.seconds > 0) ? '-' : '';
  const minStr = String(dms.minutes).padStart(2, '0');
  if (stepMinutes) {
    return `${prefix}${dms.degrees}° ${minStr}'`;
  }
  const secStr = String(dms.seconds).padStart(2, '0');
  return `${prefix}${dms.degrees}° ${minStr}' ${secStr}"`;
}

/**
 * Format numeric reading using Brazilian industrial metrology decimal comma and fixed precision.
 */
export function formatBrazilianNumber(value: number, decimals: number): string {
  const safe = Math.abs(value) < 1e-10 ? 0 : value;
  return safe.toFixed(decimals).replace('.', ',');
}

export function formatMeasurement(
  value: number,
  unit: MeasurementUnit,
  resolution: number,
  options?: { stepMinutes?: number; showSign?: boolean }
): string {
  if (unit === 'in-frac') {
    return formatFractionalInch(value);
  }
  if (unit === 'dms') {
    return formatDms(value, options?.stepMinutes);
  }

  const decimals = Math.min(Math.max(countDecimals(resolution), 0), 4);
  const signPrefix = options?.showSign && value > 1e-10 ? '+' : '';
  const numStr = `${signPrefix}${formatBrazilianNumber(value, decimals)}`;

  switch (unit) {
    case 'mm':
      return `${numStr} mm`;
    case 'in':
      return `${numStr}"`;
    case 'deg':
      return `${numStr}°`;
    case 'um':
      return `${numStr} µm`;
    case 'mm/m':
      return `${numStr} mm/m`;
    case 'percent':
      return `${numStr}%`;
    default:
      return numStr;
  }
}

export function getUnitLabel(unit: MeasurementUnit): string {
  switch (unit) {
    case 'mm':
      return 'mm';
    case 'in':
      return 'pol (decimal)';
    case 'in-frac':
      return 'pol (1/128")';
    case 'deg':
      return 'graus (°)';
    case 'dms':
      return 'graus/min/seg';
    case 'um':
      return 'µm (Ra)';
    case 'mm/m':
      return 'mm/m';
    case 'percent':
      return '%';
  }
}
