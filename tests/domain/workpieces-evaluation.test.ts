import { describe, expect, it } from 'vitest';
import {
  type EvaluationTarget,
  evaluateMeasurement,
  parseStudentMeasurement,
} from '@/domain/evaluation';
import type { VirtualWorkpiece } from '@/domain/types';
import {
  computeWorkpieceTir,
  evaluateWorkpieceDimension,
  isWorkpieceConforming,
} from '@/domain/workpieces';

function makeWorkpiece(overrides: Partial<VirtualWorkpiece> = {}): VirtualWorkpiece {
  return {
    id: 'test-wp',
    name: 'Peça de Teste',
    description: 'Peça sintética para testes',
    nominal: 25,
    toleranceLower: -0.05,
    toleranceUpper: 0.05,
    baseDeviation: 0,
    lengthMm: 100,
    defect: { type: 'none', amplitude: 0 },
    ...overrides,
  };
}

describe('workpieces — evaluateWorkpieceDimension, computeWorkpieceTir & isWorkpieceConforming', () => {
  it('returns constant dimension for defect type "none"', () => {
    const wp = makeWorkpiece({ baseDeviation: 0.02, defect: { type: 'none', amplitude: 0 } });
    const a = evaluateWorkpieceDimension(wp, 0, 0);
    const b = evaluateWorkpieceDimension(wp, 135, 80);
    expect(a.effectiveValue).toBeCloseTo(25.02, 6);
    expect(b.effectiveValue).toBeCloseTo(25.02, 6);
    expect(a.defectContribution).toBe(0);
    expect(computeWorkpieceTir(wp)).toBe(0);
    expect(isWorkpieceConforming(wp)).toBe(true);
  });

  it('models ovality with exact peak-to-valley == amplitude between 0° and 90°', () => {
    const wp = makeWorkpiece({ defect: { type: 'ovality', amplitude: 0.14 } });
    const at0 = evaluateWorkpieceDimension(wp, 0, 50);
    const at90 = evaluateWorkpieceDimension(wp, 90, 50);
    const at180 = evaluateWorkpieceDimension(wp, 180, 50);
    expect(at0.effectiveValue - at90.effectiveValue).toBeCloseTo(0.14, 6);
    expect(at180.effectiveValue).toBeCloseTo(at0.effectiveValue, 6);
    expect(computeWorkpieceTir(wp)).toBeCloseTo(0.14, 5);
    expect(isWorkpieceConforming(wp)).toBe(false);
  });

  it('models taper linearly from z=0 to z=lengthMm with exact span == amplitude', () => {
    const wp = makeWorkpiece({ lengthMm: 80, defect: { type: 'taper', amplitude: 0.2 } });
    const start = evaluateWorkpieceDimension(wp, 0, 0);
    const mid = evaluateWorkpieceDimension(wp, 0, 40);
    const end = evaluateWorkpieceDimension(wp, 0, 80);
    expect(start.defectContribution).toBeCloseTo(-0.1, 6);
    expect(mid.defectContribution).toBeCloseTo(0, 6);
    expect(end.defectContribution).toBeCloseTo(0.1, 6);
    expect(end.effectiveValue - start.effectiveValue).toBeCloseTo(0.2, 6);
    expect(computeWorkpieceTir(wp)).toBeCloseTo(0.2, 5);
  });

  it('models flatness waviness with peak-to-valley ≈ amplitude', () => {
    const wp = makeWorkpiece({ lengthMm: 100, defect: { type: 'flatness', amplitude: 0.12 } });
    let min = Infinity;
    let max = -Infinity;
    for (let i = 0; i <= 400; i++) {
      const val = evaluateWorkpieceDimension(wp, 0, (i / 400) * 100).effectiveValue;
      if (val < min) min = val;
      if (val > max) max = val;
    }
    expect(max - min).toBeCloseTo(0.12, 3);
    expect(computeWorkpieceTir(wp)).toBeCloseTo(0.12, 3);
  });

  it('models runout with exact TIR == amplitude between 90° and 270°', () => {
    const wp = makeWorkpiece({ nominal: 2, defect: { type: 'runout', amplitude: 0.12 } });
    const at90 = evaluateWorkpieceDimension(wp, 90, 50);
    const at270 = evaluateWorkpieceDimension(wp, 270, 50);
    expect(at90.effectiveValue - at270.effectiveValue).toBeCloseTo(0.12, 6);
    expect(computeWorkpieceTir(wp)).toBeCloseTo(0.12, 5);
  });

  it('models roughness variation along position and keeps Ra strictly >= 0.01', () => {
    const wp = makeWorkpiece({
      nominal: 1.6,
      toleranceLower: -0.8,
      toleranceUpper: 1.6,
      lengthMm: 40,
      defect: { type: 'roughness', amplitude: 0.24 },
      roughnessRaUm: 1.6,
    });
    expect(computeWorkpieceTir(wp)).toBeCloseTo(0.24, 3);
    expect(isWorkpieceConforming(wp)).toBe(true);

    // Clamps extreme negative roughness variation to >= 0.01
    const tiny = makeWorkpiece({
      nominal: 0.05,
      defect: { type: 'roughness', amplitude: 0.5 },
    });
    for (let pos = 0; pos <= 100; pos += 5) {
      expect(evaluateWorkpieceDimension(tiny, 0, pos).effectiveValue).toBeGreaterThanOrEqual(0.01);
    }
  });
});

describe('evaluation — parseStudentMeasurement', () => {
  it('parses valid decimal, signed, and unit-suffixed inputs', () => {
    expect(parseStudentMeasurement('24,65', 'mm')).toEqual({ ok: true, value: 24.65 });
    expect(parseStudentMeasurement('24.65', 'mm')).toEqual({ ok: true, value: 24.65 });
    expect(parseStudentMeasurement('24,65 mm', 'mm')).toEqual({ ok: true, value: 24.65 });
    expect(parseStudentMeasurement('1.250,5 mm', 'mm')).toEqual({ ok: true, value: 1250.5 });
    expect(parseStudentMeasurement('-0,04 mm', 'mm')).toEqual({ ok: true, value: -0.04 });
    expect(parseStudentMeasurement('−0,04', 'mm')).toEqual({ ok: true, value: -0.04 });
    expect(parseStudentMeasurement('+0.14', 'mm')).toEqual({ ok: true, value: 0.14 });
    expect(parseStudentMeasurement('1,60 µm', 'um')).toEqual({ ok: true, value: 1.6 });
    expect(parseStudentMeasurement('+0,06 mm/m', 'mm/m')).toEqual({ ok: true, value: 0.06 });
    expect(parseStudentMeasurement('4,15%', 'percent')).toEqual({ ok: true, value: 4.15 });
    expect(parseStudentMeasurement('47°', 'deg')).toEqual({ ok: true, value: 47 });
  });

  it('parses valid fractional inch inputs', () => {
    const r1 = parseStudentMeasurement('1 15/128', 'in-frac');
    expect(r1.ok && r1.value).toBeCloseTo(1 + 15 / 128, 6);

    const r2 = parseStudentMeasurement('3/16', 'in-frac');
    expect(r2.ok && r2.value).toBeCloseTo(3 / 16, 6);

    const r3 = parseStudentMeasurement('1-1/8"', 'in-frac');
    expect(r3.ok && r3.value).toBeCloseTo(1.125, 6);

    const r4 = parseStudentMeasurement('-1 5/32', 'in-frac');
    expect(r4.ok && r4.value).toBeCloseTo(-(1 + 5 / 32), 6);

    expect(parseStudentMeasurement('2"', 'in-frac')).toEqual({ ok: true, value: 2 });
  });

  it('parses valid DMS inputs', () => {
    const d1 = parseStudentMeasurement("37° 25'", 'dms');
    expect(d1.ok && d1.value).toBeCloseTo(37 + 25 / 60, 6);

    const d2 = parseStudentMeasurement(`37° 25' 30"`, 'dms');
    expect(d2.ok && d2.value).toBeCloseTo(37 + 25 / 60 + 30 / 3600, 6);

    const d3 = parseStudentMeasurement('37 25', 'dms');
    expect(d3.ok && d3.value).toBeCloseTo(37 + 25 / 60, 6);

    const d4 = parseStudentMeasurement('-12d 15m', 'dms');
    expect(d4.ok && d4.value).toBeCloseTo(-(12 + 15 / 60), 6);
  });

  it('rejects empty, malformed, zero-denominator, out-of-range DMS, and NaN inputs', () => {
    const invalidCases: Array<[string, Parameters<typeof parseStudentMeasurement>[1]]> = [
      ['', 'mm'],
      ['   ', 'mm'],
      ['abc', 'mm'],
      ['NaN', 'mm'],
      ['Infinity', 'mm'],
      ['24.6.5', 'mm'],
      ['24,6,5', 'mm'],
      ['24.65,1', 'mm'],
      ['1/0', 'in-frac'],
      ['1 3/0', 'in-frac'],
      ['1/2/3', 'in-frac'],
      ['1 -3/16', 'in-frac'],
      ["37° 65'", 'dms'],
      [`37° 25' 60"`, 'dms'],
      ["37° -5'", 'dms'],
      ['37 -5', 'dms'],
      ['37.5° 10\'', 'dms'],
    ];

    for (const [input, unit] of invalidCases) {
      const res = parseStudentMeasurement(input, unit);
      expect(res.ok, `Expected "${input}" (${unit}) to fail`).toBe(false);
    }
  });
});

describe('evaluation — evaluateMeasurement', () => {
  const baseTarget: EvaluationTarget = {
    instrumentId: 'caliper',
    variantId: 'analog-005',
    unit: 'mm',
    expectedValue: 24.65,
    resolution: 0.05,
    min: 0,
    max: 150,
    gradingTolerance: 0.05,
    requiresConformityCheck: false,
    expectedConformity: 'pass',
  };

  it('awards score 100 and passed on exact match', () => {
    const res = evaluateMeasurement(baseTarget, { rawInput: '24,65' });
    expect(res.isValidInput).toBe(true);
    expect(res.isPassed).toBe(true);
    expect(res.isWithinReadingTolerance).toBe(true);
    expect(res.score).toBe(100);
    expect(res.absoluteError).toBe(0);
  });

  it('passes within reading tolerance and fails outside tolerance', () => {
    const within = evaluateMeasurement(baseTarget, { rawInput: '24,70' });
    expect(within.isPassed).toBe(true);
    expect(within.isWithinReadingTolerance).toBe(true);
    expect(within.score).toBeGreaterThanOrEqual(90);

    const outside = evaluateMeasurement(baseTarget, { rawInput: '25,20' });
    expect(outside.isPassed).toBe(false);
    expect(outside.isWithinReadingTolerance).toBe(false);
    expect(outside.score).toBeLessThan(80);
  });

  it('detects parallax mistake when student submits apparentValue under viewing angle', () => {
    const res = evaluateMeasurement(
      {
        ...baseTarget,
        apparentValue: 24.8,
        parallaxAngleDeg: 18,
      },
      { rawInput: '24,80' }
    );
    expect(res.isPassed).toBe(false);
    expect(res.diagnostics.some((d) => d.toLowerCase().includes('paralaxe'))).toBe(true);
  });

  it('detects classic 0.50 mm micrometer sleeve slip in both directions', () => {
    const microTarget: EvaluationTarget = {
      instrumentId: 'micrometer',
      variantId: 'external-analog-001',
      unit: 'mm',
      expectedValue: 12.73,
      resolution: 0.01,
      min: 0,
      max: 25,
      gradingTolerance: 0.01,
      requiresConformityCheck: false,
      expectedConformity: 'pass',
    };

    const missedHalf = evaluateMeasurement(microTarget, { rawInput: '12,23' });
    expect(missedHalf.isPassed).toBe(false);
    expect(missedHalf.diagnostics.some((d) => d.includes('0,50 mm'))).toBe(true);

    const addedHalf = evaluateMeasurement(microTarget, { rawInput: '13,23' });
    expect(addedHalf.isPassed).toBe(false);
    expect(addedHalf.diagnostics.some((d) => d.includes('0,50 mm'))).toBe(true);
  });

  it('validates conformity pass/fail check when required', () => {
    const target: EvaluationTarget = {
      ...baseTarget,
      requiresConformityCheck: true,
      expectedConformity: 'fail',
    };

    const bothRight = evaluateMeasurement(target, {
      rawInput: '24,65',
      declaredConformity: 'fail',
    });
    expect(bothRight.isPassed).toBe(true);
    expect(bothRight.conformityCorrect).toBe(true);
    expect(bothRight.score).toBe(100);

    const wrongConformity = evaluateMeasurement(target, {
      rawInput: '24,65',
      declaredConformity: 'pass',
    });
    expect(wrongConformity.isWithinReadingTolerance).toBe(true);
    expect(wrongConformity.conformityCorrect).toBe(false);
    expect(wrongConformity.isPassed).toBe(false);
    expect(wrongConformity.score).toBeLessThanOrEqual(75);
    expect(wrongConformity.diagnostics.some((d) => d.includes('Conformidade incorreta'))).toBe(true);
  });

  it('flags out-of-range submissions and invalid inputs safely', () => {
    const outOfRange = evaluateMeasurement(baseTarget, { rawInput: '250' });
    expect(outOfRange.isValidInput).toBe(true);
    expect(outOfRange.isPassed).toBe(false);
    expect(outOfRange.diagnostics.some((d) => d.includes('fora da faixa'))).toBe(true);

    const invalid = evaluateMeasurement(baseTarget, { rawInput: 'abc' });
    expect(invalid.isValidInput).toBe(false);
    expect(invalid.isPassed).toBe(false);
    expect(invalid.score).toBe(0);
    expect(invalid.validationError).toBeTruthy();
  });
});
