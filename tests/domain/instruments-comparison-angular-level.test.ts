import { describe, expect, it } from 'vitest';
import { createDefaultInstrumentState } from '@/domain/catalog';
import {
  ISO_ROUGHNESS_STANDARDS,
  computeInstrumentReading,
  generateRoughnessProfile,
} from '@/domain/instruments';
import { degToMmPerM, degToPercentSlope } from '@/domain/units';

describe('comparison instruments — Relógio Comparador (dial-indicator)', () => {
  it('decomposes analog revolution counter and main dial divisions and applies bezel zeroOffset', () => {
    const base = createDefaultInstrumentState('dial-indicator', 'analog-001');
    const r = computeInstrumentReading({ ...base, rawValue: 2.34, zeroOffset: 0, parallaxAngleDeg: 0 });
    expect(r.trueValue).toBe(2.34);
    expect(r.breakdown.revolutions).toBe(2);
    expect(r.breakdown.dialDivisions).toBe(34);
    expect(r.formattedTrue).toBe('2,34 mm');

    const zeroed = computeInstrumentReading({
      ...base,
      rawValue: 2.34,
      zeroOffset: 2.0,
      parallaxAngleDeg: 0,
    });
    expect(zeroed.trueValue).toBe(0.34);
    expect(zeroed.formattedTrue).toBe('+0,34 mm');
    expect(zeroed.breakdown.revolutions).toBe(0);
    expect(zeroed.breakdown.dialDivisions).toBe(34);
  });

  it('evaluates digital 0.001 mm passFailStatus, trendPercent, and mm/in conversion', () => {
    const base = {
      ...createDefaultInstrumentState('dial-indicator', 'digital-0001'),
      toleranceLower: -0.05,
      toleranceUpper: 0.05,
      zeroOffset: 0,
    };

    const pass = computeInstrumentReading({ ...base, rawValue: 0.0 });
    expect(pass.passFailStatus).toBe('pass');
    expect(pass.secondaryMetrics.trendPercent).toBe(50);

    const failLow = computeInstrumentReading({ ...base, rawValue: -0.08 });
    expect(failLow.passFailStatus).toBe('fail-low');
    expect(failLow.secondaryMetrics.trendPercent).toBe(0);

    const failHigh = computeInstrumentReading({ ...base, rawValue: 0.09 });
    expect(failHigh.passFailStatus).toBe('fail-high');
    expect(failHigh.secondaryMetrics.trendPercent).toBe(100);

    const inches = computeInstrumentReading({ ...base, rawValue: 2.54, unit: 'in' });
    expect(inches.unit).toBe('in');
    expect(inches.trueValue).toBe(0.1);
    expect(inches.formattedTrue).toBe('+0,10000"');
  });
});

describe('comparison instruments — Relógio Apalpador (dial-test-indicator)', () => {
  it('applies exact cosine error magnification (1 / cos(20°)) on analog 0.01 mm and digital 0.002 mm', () => {
    const expectedFactor = 1 / Math.cos((20 * Math.PI) / 180);

    const analog = computeInstrumentReading({
      ...createDefaultInstrumentState('dial-test-indicator', 'analog-001'),
      rawValue: 0.2,
      cosineAngleDeg: 20,
      parallaxAngleDeg: 0,
    });
    expect(analog.trueValue).toBe(0.2);
    expect(analog.breakdown.cosineFactor).toBeCloseTo(expectedFactor, 5);
    expect(analog.apparentValue).toBeCloseTo(0.21, 2);
    expect(analog.apparentValue).toBeGreaterThan(analog.trueValue);

    const digital = computeInstrumentReading({
      ...createDefaultInstrumentState('dial-test-indicator', 'digital-0002'),
      rawValue: -0.2,
      cosineAngleDeg: 20,
    });
    expect(digital.trueValue).toBe(-0.2);
    expect(digital.breakdown.cosineFactor).toBeCloseTo(expectedFactor, 5);
    // -0.2 * 1.064178 ≈ -0.2128 -> quantized to 0.002 mm = -0.212
    expect(digital.apparentValue).toBe(-0.212);
    expect(Math.abs(digital.apparentValue)).toBeGreaterThan(Math.abs(digital.trueValue));
  });

  it('evaluates pass/fail tolerance limits cleanly', () => {
    const base = {
      ...createDefaultInstrumentState('dial-test-indicator', 'digital-0002'),
      toleranceLower: -0.03,
      toleranceUpper: 0.03,
      cosineAngleDeg: 0,
    };

    expect(computeInstrumentReading({ ...base, rawValue: 0.02 }).passFailStatus).toBe('pass');
    expect(computeInstrumentReading({ ...base, rawValue: -0.05 }).passFailStatus).toBe('fail-low');
    expect(computeInstrumentReading({ ...base, rawValue: 0.05 }).passFailStatus).toBe('fail-high');
  });
});

describe('comparison instruments — Rugosímetro (roughness-tester)', () => {
  it('quantizes Ra/Rz and classifies all ISO roughness grades N4..N10', () => {
    const base = createDefaultInstrumentState('roughness-tester', 'standard-ra-rz');

    const gradeSamples: Array<[number, string]> = [
      [0.18, 'N4'],
      [0.4, 'N5'],
      [0.8, 'N6'],
      [1.6, 'N7'],
      [3.2, 'N8'],
      [6.3, 'N9'],
      [12.5, 'N10'],
    ];

    expect(ISO_ROUGHNESS_STANDARDS.map((s) => s.grade)).toEqual([
      'N4',
      'N5',
      'N6',
      'N7',
      'N8',
      'N9',
      'N10',
    ]);

    for (const [ra, expectedGrade] of gradeSamples) {
      const r = computeInstrumentReading({ ...base, rawValue: ra });
      expect(r.trueValue).toBe(ra);
      expect(r.secondaryMetrics.isoGrade).toBe(expectedGrade);
      expect(r.secondaryMetrics.rzUm).toBe(Number((ra * 4.8).toFixed(2)));
    }
  });

  it('generates deterministic roughness profile with requested length, finite values, and matching Ra', () => {
    const p1 = generateRoughnessProfile(1.6, 5.0, 0.8, 160);
    const p2 = generateRoughnessProfile(1.6, 5.0, 0.8, 160);

    expect(p1).toEqual(p2);
    expect(p1).toHaveLength(160);
    expect(p1[0].x).toBe(0);
    expect(p1[p1.length - 1].x).toBeCloseTo(4.0, 4); // 5 * 0.8 mm cutoff

    for (const pt of p1) {
      expect(Number.isFinite(pt.x)).toBe(true);
      expect(Number.isFinite(pt.y)).toBe(true);
    }

    const measuredRa = p1.reduce((acc, pt) => acc + Math.abs(pt.y), 0) / p1.length;
    expect(measuredRa).toBeCloseTo(1.6, 2);
  });

  it('checks pass/fail tolerance and clamps out-of-range Ra values', () => {
    const base = {
      ...createDefaultInstrumentState('roughness-tester', 'standard-ra-rz'),
      toleranceLower: 0.4,
      toleranceUpper: 3.2,
    };

    expect(computeInstrumentReading({ ...base, rawValue: 1.6 }).passFailStatus).toBe('pass');
    expect(computeInstrumentReading({ ...base, rawValue: 0.2 }).passFailStatus).toBe('fail-low');
    expect(computeInstrumentReading({ ...base, rawValue: 4.5 }).passFailStatus).toBe('fail-high');

    const below = computeInstrumentReading({ ...base, rawValue: 0.01 });
    expect(below.isOutOfRange).toBe(true);
    expect(below.trueValue).toBe(0.05);

    const above = computeInstrumentReading({ ...base, rawValue: 20 });
    expect(above.isOutOfRange).toBe(true);
    expect(above.trueValue).toBe(12.5);
  });
});

describe('angular instruments — Transferidor (protractor) & Goniômetro (bevel-protractor)', () => {
  it('computes protractor 1° resolution, 0°–180° clamping, and parallax', () => {
    const base = createDefaultInstrumentState('protractor', 'analog-1deg');

    const r = computeInstrumentReading({ ...base, rawValue: 47.4, parallaxAngleDeg: 0 });
    expect(r.trueValue).toBe(47);
    expect(r.formattedTrue).toBe('47°');
    expect(r.secondaryMetrics.supplementaryDeg).toBe(133);
    expect(r.secondaryMetrics.complementaryDeg).toBe(43);

    const parallax = computeInstrumentReading({ ...base, rawValue: 47, parallaxAngleDeg: 18 });
    expect(parallax.trueValue).toBe(47);
    expect(parallax.apparentValue).toBeGreaterThan(47);

    const low = computeInstrumentReading({ ...base, rawValue: -10 });
    expect(low.isOutOfRange).toBe(true);
    expect(low.trueValue).toBe(0);

    const high = computeInstrumentReading({ ...base, rawValue: 210 });
    expect(high.isOutOfRange).toBe(true);
    expect(high.trueValue).toBe(180);
  });

  it('decomposes bevel protractor analog 5\' vernier (37° 25\' -> mainScale 37, vernierIndex 5)', () => {
    const base = createDefaultInstrumentState('bevel-protractor', 'analog-5min');
    const r = computeInstrumentReading({
      ...base,
      rawValue: 37 + 25 / 60,
      parallaxAngleDeg: 0,
    });
    expect(r.unit).toBe('dms');
    expect(r.formattedTrue).toBe("37° 25'");
    expect(r.breakdown.mainScale).toBe(37);
    expect(r.breakdown.vernierIndex).toBe(5);
    expect(r.secondaryMetrics.minutes).toBe(25);

    const parallax = computeInstrumentReading({
      ...base,
      rawValue: 37 + 25 / 60,
      parallaxAngleDeg: 15,
    });
    expect(parallax.trueValue).toBeCloseTo(37 + 25 / 60, 5);
    expect(parallax.apparentValue).toBeGreaterThan(parallax.trueValue);
  });

  it('supports bevel protractor digital 0.05° and 0.01° in deg and dms modes with ZERO and HOLD', () => {
    const d005 = computeInstrumentReading({
      ...createDefaultInstrumentState('bevel-protractor', 'digital-005'),
      rawValue: 62.55,
      zeroOffset: 12.0,
      unit: 'deg',
    });
    expect(d005.trueValue).toBe(50.55);
    expect(d005.formattedTrue).toBe('50,55°');

    const d001Dms = computeInstrumentReading({
      ...createDefaultInstrumentState('bevel-protractor', 'digital-001'),
      rawValue: 45.5,
      unit: 'dms',
    });
    expect(d001Dms.unit).toBe('dms');
    expect(d001Dms.formattedTrue).toBe(`45° 30' 00"`);

    const held = computeInstrumentReading({
      ...createDefaultInstrumentState('bevel-protractor', 'digital-001'),
      rawValue: 90,
      isHeld: true,
      heldValue: 30.25,
      unit: 'deg',
    });
    expect(held.trueValue).toBe(90);
    expect(held.apparentValue).toBe(30.25);
    expect(held.secondaryMetrics.hold).toBe('HOLD');
  });
});

describe('level instruments — Nível de Bolha (spirit-level) & Inclinômetro Digital', () => {
  it('computes bubbleDivisions, heightDiffMm over levelBaseLengthMm, and parallax for 0.02 & 0.05 mm/m', () => {
    const r002 = computeInstrumentReading({
      ...createDefaultInstrumentState('spirit-level', 'precision-002'),
      rawValue: 0.06,
      levelBaseLengthMm: 500,
      parallaxAngleDeg: 0,
    });
    expect(r002.trueValue).toBe(0.06);
    expect(r002.breakdown.bubbleDivisions).toBe(3);
    expect(r002.secondaryMetrics.heightDiffMm).toBe(0.03);

    const r005 = computeInstrumentReading({
      ...createDefaultInstrumentState('spirit-level', 'precision-005'),
      rawValue: -0.25,
      levelBaseLengthMm: 2000,
      parallaxAngleDeg: 0,
    });
    expect(r005.trueValue).toBe(-0.25);
    expect(r005.breakdown.bubbleDivisions).toBe(-5);
    expect(r005.secondaryMetrics.heightDiffMm).toBe(-0.5);

    const parallax = computeInstrumentReading({
      ...createDefaultInstrumentState('spirit-level', 'precision-002'),
      rawValue: 0.06,
      parallaxAngleDeg: 18,
    });
    expect(parallax.trueValue).toBe(0.06);
    expect(parallax.apparentValue).toBeGreaterThan(0.06);
  });

  it('converts digital inclinometer (0.05° & 0.01°) across deg, mm/m, and percent with ZERO, HOLD, ON/OFF', () => {
    const base005 = createDefaultInstrumentState('digital-inclinometer', 'digital-005');
    const degVal = 5.0;

    const rDeg = computeInstrumentReading({ ...base005, rawValue: degVal, unit: 'deg' });
    expect(rDeg.trueValue).toBe(5);
    expect(rDeg.formattedTrue).toBe('+5,00°');

    const rMmPerM = computeInstrumentReading({ ...base005, rawValue: degVal, unit: 'mm/m' });
    expect(rMmPerM.trueValue).toBeCloseTo(degToMmPerM(degVal), 0);
    expect(rMmPerM.unit).toBe('mm/m');

    const rPercent = computeInstrumentReading({ ...base005, rawValue: degVal, unit: 'percent' });
    expect(rPercent.trueValue).toBeCloseTo(degToPercentSlope(degVal), 1);
    expect(rPercent.unit).toBe('percent');

    const base001 = createDefaultInstrumentState('digital-inclinometer', 'digital-001');
    const zeroed = computeInstrumentReading({
      ...base001,
      rawValue: 12.34,
      zeroOffset: 2.34,
      unit: 'deg',
    });
    expect(zeroed.trueValue).toBe(10);
    expect(zeroed.secondaryMetrics.mode).toBe('INC (ZERO)');

    const held = computeInstrumentReading({
      ...base001,
      rawValue: 20,
      isHeld: true,
      heldValue: -3.45,
      unit: 'deg',
    });
    expect(held.trueValue).toBe(20);
    expect(held.apparentValue).toBe(-3.45);

    const off = computeInstrumentReading({ ...base001, isPoweredOn: false });
    expect(off.formattedApparent).toBe('OFF');
  });
});
