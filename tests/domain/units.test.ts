import { describe, expect, it } from 'vitest';
import {
  MM_PER_INCH,
  clamp,
  countDecimals,
  decimalDegreesToDms,
  decimalInchesToFraction128,
  degToMmPerM,
  degToPercentSlope,
  formatBrazilianNumber,
  formatDms,
  formatFractionalInch,
  formatMeasurement,
  gcd,
  getUnitLabel,
  inchesToMm,
  mmPerMToDeg,
  mmToInches,
  percentSlopeToDeg,
  quantizeToResolution,
} from '@/domain/units';

describe('units — clamp & quantization', () => {
  it('clamps values inside, below, and above [min, max]', () => {
    expect(clamp(50, 0, 150)).toBe(50);
    expect(clamp(0, 0, 150)).toBe(0);
    expect(clamp(150, 0, 150)).toBe(150);
    expect(clamp(-10, 0, 150)).toBe(0);
    expect(clamp(200, 0, 150)).toBe(150);
    expect(clamp(-0.6, -0.4, 0.4)).toBe(-0.4);
  });

  it('returns min safely for NaN and Infinity', () => {
    expect(clamp(Number.NaN, 25, 50)).toBe(25);
    expect(clamp(Number.POSITIVE_INFINITY, 0, 150)).toBe(0);
    expect(clamp(Number.NEGATIVE_INFINITY, -45, 45)).toBe(-45);
  });

  it('quantizes values cleanly across common metrology resolutions without floating-point drift', () => {
    expect(quantizeToResolution(12.350000000000001, 0.05)).toBe(12.35);
    expect(quantizeToResolution(24.674, 0.05)).toBe(24.65);
    expect(quantizeToResolution(24.676, 0.05)).toBe(24.7);
    expect(quantizeToResolution(0.1 + 0.2, 0.02)).toBe(0.3);
    expect(quantizeToResolution(38.739, 0.02)).toBe(38.74);
    expect(quantizeToResolution(12.734, 0.01)).toBe(12.73);
    expect(quantizeToResolution(12.7344, 0.001)).toBe(12.734);
    expect(quantizeToResolution(12.7346, 0.001)).toBe(12.735);
    expect(quantizeToResolution(-0.144, 0.01)).toBe(-0.14);
  });

  it('returns 0 when quantizeToResolution receives non-finite or non-positive inputs', () => {
    expect(quantizeToResolution(Number.NaN, 0.01)).toBe(0);
    expect(quantizeToResolution(Number.POSITIVE_INFINITY, 0.01)).toBe(0);
    expect(quantizeToResolution(10, 0)).toBe(0);
    expect(quantizeToResolution(10, -0.05)).toBe(0);
  });

  it('counts decimals for normal, integer, and scientific-notation steps', () => {
    expect(countDecimals(1)).toBe(0);
    expect(countDecimals(0.5)).toBe(1);
    expect(countDecimals(0.05)).toBe(2);
    expect(countDecimals(0.001)).toBe(3);
    expect(countDecimals(0.00005)).toBe(5);
    expect(countDecimals(1e-5)).toBe(5);
    expect(countDecimals(0)).toBe(2);
  });
});

describe('units — unit conversions round-trips', () => {
  it('converts mm <-> inches accurately', () => {
    expect(mmToInches(25.4)).toBeCloseTo(1, 10);
    expect(inchesToMm(1)).toBeCloseTo(MM_PER_INCH, 10);
    expect(inchesToMm(mmToInches(78.46))).toBeCloseTo(78.46, 10);
    expect(mmToInches(inchesToMm(2.375))).toBeCloseTo(2.375, 10);
  });

  it('converts degrees <-> mm/m accurately', () => {
    expect(degToMmPerM(0)).toBeCloseTo(0, 10);
    expect(degToMmPerM(45)).toBeCloseTo(1000, 8);
    expect(mmPerMToDeg(1000)).toBeCloseTo(45, 8);
    expect(mmPerMToDeg(degToMmPerM(2.35))).toBeCloseTo(2.35, 10);
    expect(degToMmPerM(mmPerMToDeg(-0.14))).toBeCloseTo(-0.14, 10);
  });

  it('converts degrees <-> percent slope accurately', () => {
    expect(degToPercentSlope(0)).toBeCloseTo(0, 10);
    expect(degToPercentSlope(45)).toBeCloseTo(100, 8);
    expect(percentSlopeToDeg(100)).toBeCloseTo(45, 8);
    expect(percentSlopeToDeg(degToPercentSlope(12.5))).toBeCloseTo(12.5, 10);
    expect(degToPercentSlope(percentSlopeToDeg(-8.75))).toBeCloseTo(-8.75, 10);
  });
});

describe('units — fractional inches (1/128")', () => {
  it('computes gcd correctly', () => {
    expect(gcd(64, 128)).toBe(64);
    expect(gcd(24, 128)).toBe(8);
    expect(gcd(15, 128)).toBe(1);
    expect(gcd(0, 0)).toBe(1);
  });

  it('converts exact 1/128" steps and simplifies fractions', () => {
    expect(decimalInchesToFraction128(1 / 128)).toEqual({
      whole: 0,
      numerator: 1,
      denominator: 128,
      raw128ths: 1,
      sign: 1,
    });
    expect(formatFractionalInch(1 / 128)).toBe('1/128"');

    expect(decimalInchesToFraction128(0.5)).toEqual({
      whole: 0,
      numerator: 1,
      denominator: 2,
      raw128ths: 64,
      sign: 1,
    });
    expect(formatFractionalInch(0.5)).toBe('1/2"');

    expect(decimalInchesToFraction128(3 / 16)).toEqual({
      whole: 0,
      numerator: 3,
      denominator: 16,
      raw128ths: 24,
      sign: 1,
    });
    expect(formatFractionalInch(3 / 16)).toBe('3/16"');

    expect(formatFractionalInch(1 + 15 / 128)).toBe('1 15/128"');
    expect(formatFractionalInch(2)).toBe('2"');
    expect(formatFractionalInch(0)).toBe('0"');
  });

  it('handles negative fractional inches and -0 cleanly', () => {
    expect(decimalInchesToFraction128(-(1 + 3 / 16))).toEqual({
      whole: 1,
      numerator: 3,
      denominator: 16,
      raw128ths: 152,
      sign: -1,
    });
    expect(formatFractionalInch(-(1 + 3 / 16))).toBe('-1 3/16"');
    expect(formatFractionalInch(-5 / 128)).toBe('-5/128"');
    expect(formatFractionalInch(-0.0001)).toBe('0"');
  });
});

describe('units — DMS (Degrees / Minutes / Seconds)', () => {
  it('snaps to exact 5-minute steps and handles 59\' -> 1° 00\' rollover', () => {
    expect(decimalDegreesToDms(37 + 25 / 60, 5)).toEqual({
      sign: 1,
      degrees: 37,
      minutes: 25,
      seconds: 0,
    });
    expect(formatDms(37 + 25 / 60, 5)).toBe("37° 25'");

    // 59 minutes snaps to 60 minutes -> rolls over to 1° 00'
    expect(decimalDegreesToDms(59 / 60, 5)).toEqual({
      sign: 1,
      degrees: 1,
      minutes: 0,
      seconds: 0,
    });
    expect(formatDms(59 / 60, 5)).toBe("1° 00'");
  });

  it('converts full DMS including seconds, negative angles, and rollover', () => {
    expect(decimalDegreesToDms(12 + 34 / 60 + 56 / 3600)).toEqual({
      sign: 1,
      degrees: 12,
      minutes: 34,
      seconds: 56,
    });
    expect(formatDms(12 + 34 / 60 + 56 / 3600)).toBe(`12° 34' 56"`);

    expect(formatDms(-(5 + 9 / 60 + 3 / 3600))).toBe(`-5° 09' 03"`);
    expect(formatDms(59 / 60 + 59.8 / 3600)).toBe(`1° 00' 00"`);
    expect(formatDms(-0.00001)).toBe(`0° 00' 00"`);
  });
});

describe('units — formatMeasurement & getUnitLabel for all 8 units', () => {
  it('formats all 8 MeasurementUnit types with Brazilian decimal comma and options', () => {
    expect(formatBrazilianNumber(-1e-12, 2)).toBe('0,00');
    expect(formatMeasurement(24.65, 'mm', 0.05)).toBe('24,65 mm');
    expect(formatMeasurement(1.255, 'in', 0.001)).toBe('1,255"');
    expect(formatMeasurement(1 + 15 / 128, 'in-frac', 1 / 128)).toBe('1 15/128"');
    expect(formatMeasurement(47, 'deg', 1)).toBe('47°');
    expect(formatMeasurement(37 + 25 / 60, 'dms', 5 / 60, { stepMinutes: 5 })).toBe("37° 25'");
    expect(formatMeasurement(1.6, 'um', 0.01)).toBe('1,60 µm');
    expect(formatMeasurement(0.06, 'mm/m', 0.02, { showSign: true })).toBe('+0,06 mm/m');
    expect(formatMeasurement(-4.15, 'percent', 0.05, { showSign: true })).toBe('-4,15%');
  });

  it('returns non-empty Portuguese labels for all 8 units', () => {
    const units = ['mm', 'in', 'in-frac', 'deg', 'dms', 'um', 'mm/m', 'percent'] as const;
    for (const unit of units) {
      expect(getUnitLabel(unit).length).toBeGreaterThan(0);
    }
  });
});
