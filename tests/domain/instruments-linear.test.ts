import { describe, expect, it } from 'vitest';
import { createDefaultInstrumentState, getInstrumentVariant } from '@/domain/catalog';
import { computeInstrumentReading } from '@/domain/instruments';
import { inchesToMm, mmToInches, quantizeToResolution } from '@/domain/units';

describe('linear instruments — Paquímetro Universal (caliper)', () => {
  it('computes exact vernier decomposition for analog 0.05 mm and 0.02 mm', () => {
    const state005 = {
      ...createDefaultInstrumentState('caliper', 'analog-005'),
      rawValue: 24.65,
      parallaxAngleDeg: 0,
    };
    const r005 = computeInstrumentReading(state005);
    expect(r005.trueValue).toBe(24.65);
    expect(r005.apparentValue).toBe(24.65);
    expect(r005.formattedTrue).toBe('24,65 mm');
    expect(r005.breakdown.mainScale).toBe(24);
    expect(r005.breakdown.vernierIndex).toBe(13);
    expect(r005.breakdown.vernierValue).toBe(0.65);
    expect(r005.isOutOfRange).toBe(false);

    const state002 = {
      ...createDefaultInstrumentState('caliper', 'analog-002'),
      rawValue: 38.74,
      parallaxAngleDeg: 0,
    };
    const r002 = computeInstrumentReading(state002);
    expect(r002.trueValue).toBe(38.74);
    expect(r002.breakdown.mainScale).toBe(38);
    expect(r002.breakdown.vernierIndex).toBe(37);
    expect(r002.breakdown.vernierValue).toBe(0.74);
  });

  it('computes exact vernier decomposition for fractional 1/128" and thousandth 0.001" variants', () => {
    // 1 15/128" = 1" + 1/16" (8/128) + 7/128"
    const fracIn = 1 + 15 / 128;
    const stateFrac = {
      ...createDefaultInstrumentState('caliper', 'analog-1-128'),
      rawValue: inchesToMm(fracIn),
      parallaxAngleDeg: 0,
    };
    const rFrac = computeInstrumentReading(stateFrac);
    expect(rFrac.unit).toBe('in-frac');
    expect(rFrac.trueValue).toBeCloseTo(fracIn, 6);
    expect(rFrac.formattedTrue).toBe('1 15/128"');
    expect(rFrac.breakdown.mainScale).toBeCloseTo(1 + 1 / 16, 6);
    expect(rFrac.breakdown.vernierIndex).toBe(7);
    expect(rFrac.breakdown.vernierValue).toBeCloseTo(7 / 128, 6);

    // 1.387" = 1.375" (55 * 0.025") + 12 * 0.001"
    const stateThou = {
      ...createDefaultInstrumentState('caliper', 'analog-0001in'),
      rawValue: inchesToMm(1.387),
      parallaxAngleDeg: 0,
    };
    const rThou = computeInstrumentReading(stateThou);
    expect(rThou.unit).toBe('in');
    expect(rThou.trueValue).toBe(1.387);
    expect(rThou.formattedTrue).toBe('1,387"');
    expect(rThou.breakdown.mainScale).toBe(1.375);
    expect(rThou.breakdown.vernierIndex).toBe(12);
    expect(rThou.breakdown.vernierValue).toBe(0.012);
  });

  it('shifts apparentValue under parallax without changing trueValue', () => {
    const base = {
      ...createDefaultInstrumentState('caliper', 'analog-005'),
      rawValue: 24.65,
      parallaxAngleDeg: 18,
    };
    const reading = computeInstrumentReading(base);
    expect(reading.trueValue).toBe(24.65);
    expect(reading.apparentValue).not.toBe(24.65);
    expect(reading.breakdown.parallaxShift).toBeGreaterThan(0);

    const neg = computeInstrumentReading({ ...base, parallaxAngleDeg: -18 });
    expect(neg.trueValue).toBe(24.65);
    expect(neg.apparentValue).toBeLessThan(24.65);
    expect(neg.breakdown.parallaxShift).toBeLessThan(0);
  });

  it('supports digital mm/in conversion, ZERO offset, HOLD freeze, and ON/OFF', () => {
    const base = createDefaultInstrumentState('caliper', 'digital');

    // mm with ZERO offset
    const zeroed = computeInstrumentReading({
      ...base,
      rawValue: 40.25,
      zeroOffset: 10.0,
      unit: 'mm',
    });
    expect(zeroed.trueValue).toBe(30.25);
    expect(zeroed.formattedApparent).toBe('30,25 mm');
    expect(zeroed.secondaryMetrics.mode).toBe('INC (ZERO)');

    // inch conversion
    const inInches = computeInstrumentReading({
      ...base,
      rawValue: 25.4,
      zeroOffset: 0,
      unit: 'in',
    });
    expect(inInches.unit).toBe('in');
    expect(inInches.trueValue).toBe(1);
    expect(inInches.formattedTrue).toBe('1,0000"');

    // HOLD freezes apparentValue even if rawValue moves
    const held = computeInstrumentReading({
      ...base,
      rawValue: 55.0,
      zeroOffset: 0,
      isHeld: true,
      heldValue: 25.4,
      unit: 'in',
    });
    expect(held.trueValue).toBe(quantizeToResolution(mmToInches(55.0), 0.0005));
    expect(held.apparentValue).toBe(1);
    expect(held.secondaryMetrics.hold).toBe('HOLD');

    // OFF blanks display
    const off = computeInstrumentReading({
      ...base,
      rawValue: 20,
      isPoweredOn: false,
    });
    expect(off.formattedApparent).toBe('OFF');
    expect(off.secondaryMetrics.power).toBe('OFF');
  });

  it('clamps out-of-range inputs (<0, >150, NaN) and raises rangeWarning', () => {
    const base = createDefaultInstrumentState('caliper', 'analog-005');

    const low = computeInstrumentReading({ ...base, rawValue: -5 });
    expect(low.isOutOfRange).toBe(true);
    expect(low.trueValue).toBe(0);
    expect(low.rangeWarning).toBeTruthy();

    const high = computeInstrumentReading({ ...base, rawValue: 180 });
    expect(high.isOutOfRange).toBe(true);
    expect(high.trueValue).toBe(150);
    expect(high.rangeWarning).toBeTruthy();

    const nan = computeInstrumentReading({ ...base, rawValue: Number.NaN });
    expect(nan.isOutOfRange).toBe(true);
    expect(nan.trueValue).toBe(0);
    expect(nan.rangeWarning).toBeTruthy();
  });
});

describe('linear instruments — Micrômetros (micrometer)', () => {
  it('distinguishes half-mm sleeve visibility (12.23 vs 12.73) on external 0.01 mm', () => {
    const base = createDefaultInstrumentState('micrometer', 'external-analog-001');

    const r1 = computeInstrumentReading({ ...base, rawValue: 12.23, parallaxAngleDeg: 0 });
    expect(r1.trueValue).toBe(12.23);
    expect(r1.breakdown.mainScale).toBe(12);
    expect(r1.breakdown.halfMmVisible).toBe(false);
    expect(r1.breakdown.thimbleDivisions).toBe(23);
    expect(r1.breakdown.vernierIndex).toBe(0);

    const r2 = computeInstrumentReading({ ...base, rawValue: 12.73, parallaxAngleDeg: 0 });
    expect(r2.trueValue).toBe(12.73);
    expect(r2.breakdown.mainScale).toBe(12);
    expect(r2.breakdown.halfMmVisible).toBe(true);
    expect(r2.breakdown.thimbleDivisions).toBe(23);
  });

  it('decomposes external vernier 0.001 mm cleanly', () => {
    const state = {
      ...createDefaultInstrumentState('micrometer', 'external-vernier-0001'),
      rawValue: 12.734,
      parallaxAngleDeg: 0,
    };
    const r = computeInstrumentReading(state);
    expect(r.trueValue).toBe(12.734);
    expect(r.formattedTrue).toBe('12,734 mm');
    expect(r.breakdown.mainScale).toBe(12);
    expect(r.breakdown.halfMmVisible).toBe(true);
    expect(r.breakdown.thimbleDivisions).toBe(23);
    expect(r.breakdown.vernierIndex).toBe(4);
  });

  it('supports external digital ORIGIN, ZERO, HOLD, mm/in, and ON/OFF', () => {
    const base = createDefaultInstrumentState('micrometer', 'external-digital');

    const originShifted = computeInstrumentReading({
      ...base,
      rawValue: 10.5,
      originValue: 25.0,
      zeroOffset: 0,
    });
    expect(originShifted.trueValue).toBe(35.5);
    expect(originShifted.secondaryMetrics.originMm).toBe(25);

    const zeroed = computeInstrumentReading({
      ...base,
      rawValue: 15.125,
      originValue: 0,
      zeroOffset: 5.0,
    });
    expect(zeroed.trueValue).toBe(10.125);
    expect(zeroed.secondaryMetrics.mode).toBe('INC');

    const held = computeInstrumentReading({
      ...base,
      rawValue: 20.0,
      isHeld: true,
      heldValue: 12.7,
      unit: 'in',
    });
    expect(held.apparentValue).toBe(0.5);
    expect(held.formattedApparent).toBe('0,50000"');
    expect(held.secondaryMetrics.hold).toBe('HOLD');

    const off = computeInstrumentReading({ ...base, isPoweredOn: false });
    expect(off.formattedApparent).toBe('OFF');
  });

  it('computes internal 25–50 mm analog & digital and clamps below 25 / above 50', () => {
    const analog = computeInstrumentReading({
      ...createDefaultInstrumentState('micrometer', 'internal-analog-001'),
      rawValue: 36.82,
    });
    expect(analog.trueValue).toBe(36.82);
    expect(analog.breakdown.mainScale).toBe(36);
    expect(analog.breakdown.halfMmVisible).toBe(true);
    expect(analog.breakdown.thimbleDivisions).toBe(32);

    const clampedLow = computeInstrumentReading({
      ...createDefaultInstrumentState('micrometer', 'internal-analog-001'),
      rawValue: 10,
    });
    expect(clampedLow.isOutOfRange).toBe(true);
    expect(clampedLow.trueValue).toBe(25);

    const digital = computeInstrumentReading({
      ...createDefaultInstrumentState('micrometer', 'internal-digital'),
      rawValue: 38.1,
      originValue: 25,
      unit: 'mm',
    });
    expect(digital.trueValue).toBe(38.1);
    expect(digital.formattedTrue).toBe('38,100 mm');
  });

  it('verifies inverted scale breakdown on depth analog 0.01 mm, 0.001 mm, and depth digital', () => {
    const depth001 = computeInstrumentReading({
      ...createDefaultInstrumentState('micrometer', 'depth-analog-001'),
      rawValue: 14.62,
    });
    expect(depth001.trueValue).toBe(14.62);
    expect(depth001.breakdown.mainScale).toBe(14);
    expect(depth001.breakdown.halfMmVisible).toBe(true);
    expect(depth001.breakdown.thimbleDivisions).toBe(12);
    expect(depth001.breakdown.steps[0]).toContain('INVERTIDA');
    expect(depth001.secondaryMetrics.sleeveExposedRemainingMm).toBe(10.38);

    const depth0001 = computeInstrumentReading({
      ...createDefaultInstrumentState('micrometer', 'depth-vernier-0001'),
      rawValue: 9.847,
    });
    expect(depth0001.trueValue).toBe(9.847);
    expect(depth0001.breakdown.mainScale).toBe(9);
    expect(depth0001.breakdown.halfMmVisible).toBe(true);
    expect(depth0001.breakdown.thimbleDivisions).toBe(34);
    expect(depth0001.breakdown.vernierIndex).toBe(7);
    expect(depth0001.secondaryMetrics.invertedScale).toBeTruthy();

    const depthDigital = computeInstrumentReading({
      ...createDefaultInstrumentState('micrometer', 'depth-digital'),
      rawValue: 18.255,
    });
    expect(depthDigital.trueValue).toBe(18.255);
    expect(depthDigital.secondaryMetrics.sleeveExposedRemainingMm).toBe(6.745);
    expect(depthDigital.secondaryMetrics.subtype).toBe('depth');
  });

  it('clamps out-of-range external micrometer values', () => {
    const over = computeInstrumentReading({
      ...createDefaultInstrumentState('micrometer', 'external-analog-001'),
      rawValue: 30,
    });
    expect(over.isOutOfRange).toBe(true);
    expect(over.trueValue).toBe(25);
  });
});

describe('linear instruments — Traçador de Altura (height-gauge)', () => {
  it('computes analog 0.02 mm vernier and parallax over 0–300 mm range', () => {
    const base = {
      ...createDefaultInstrumentState('height-gauge', 'analog-002'),
      rawValue: 78.46,
      parallaxAngleDeg: 0,
    };
    const r = computeInstrumentReading(base);
    expect(r.trueValue).toBe(78.46);
    expect(r.breakdown.mainScale).toBe(78);
    expect(r.breakdown.vernierIndex).toBe(23);
    expect(r.breakdown.vernierValue).toBe(0.46);

    const parallax = computeInstrumentReading({ ...base, parallaxAngleDeg: 15 });
    expect(parallax.trueValue).toBe(78.46);
    expect(parallax.apparentValue).toBeGreaterThan(78.46);

    const clamped = computeInstrumentReading({ ...base, rawValue: 340 });
    expect(clamped.isOutOfRange).toBe(true);
    expect(clamped.trueValue).toBe(300);
  });

  it('supports digital 0.01 mm with PRESET, ZERO, HOLD, and mm/in conversion', () => {
    const base = createDefaultInstrumentState('height-gauge', 'digital-001');

    const withPreset = computeInstrumentReading({
      ...base,
      rawValue: 100.0,
      zeroOffset: 20.0,
      presetValue: 50.0,
      unit: 'mm',
    });
    expect(withPreset.trueValue).toBe(130.0);
    expect(withPreset.secondaryMetrics.mode).toBe('PRESET');

    const inInch = computeInstrumentReading({
      ...base,
      rawValue: 50.8,
      zeroOffset: 0,
      presetValue: 0,
      unit: 'in',
    });
    expect(inInch.unit).toBe('in');
    expect(inInch.trueValue).toBe(2);
    expect(inInch.formattedTrue).toBe('2,0000"');
  });
});

describe('linear instruments — Régua de Aço e Trena (ruler-tape)', () => {
  it('computes steel ruler 0.5 mm and 1 mm readings with parallax', () => {
    const r05 = computeInstrumentReading({
      ...createDefaultInstrumentState('ruler-tape', 'steel-ruler-05'),
      rawValue: 64.5,
      parallaxAngleDeg: 0,
    });
    expect(r05.trueValue).toBe(64.5);
    expect(r05.breakdown.mainScale).toBe(64);
    expect(r05.breakdown.vernierIndex).toBe(1);
    expect(r05.formattedTrue).toBe('64,5 mm');

    const r1 = computeInstrumentReading({
      ...createDefaultInstrumentState('ruler-tape', 'steel-ruler-1'),
      rawValue: 142.3,
      parallaxAngleDeg: 18,
    });
    expect(r1.trueValue).toBe(142);
    expect(r1.apparentValue).toBeGreaterThan(142);
  });

  it('supports tape measure 0–3000 mm with external/internal hook compensation and clamping', () => {
    const base = createDefaultInstrumentState('ruler-tape', 'tape-measure-1');
    const variant = getInstrumentVariant('ruler-tape', 'tape-measure-1');
    expect(variant.max).toBe(3000);

    const ext = computeInstrumentReading({ ...base, rawValue: 1250, tapeMode: 'external' });
    expect(ext.trueValue).toBe(1250);
    expect(ext.secondaryMetrics.hookCompensationMm).toBe(1);
    expect(String(ext.secondaryMetrics.tapeMode)).toContain('Externa');
    expect(ext.breakdown.steps[0]).toContain('EXTERNO');

    const int = computeInstrumentReading({ ...base, rawValue: 1250, tapeMode: 'internal' });
    expect(int.trueValue).toBe(1250);
    expect(String(int.secondaryMetrics.tapeMode)).toContain('Interna');
    expect(int.breakdown.steps[0]).toContain('INTERNO');

    const over = computeInstrumentReading({ ...base, rawValue: 3500 });
    expect(over.isOutOfRange).toBe(true);
    expect(over.trueValue).toBe(3000);
  });
});

describe('linear instruments — Súbito (bore-gauge)', () => {
  it('computes deviation from 50 mm master ring on 0.01 mm and 0.001 mm dials', () => {
    const r001 = computeInstrumentReading({
      ...createDefaultInstrumentState('bore-gauge', 'dial-001'),
      rawValue: 50.04,
      presetValue: 50,
      rockAngleDeg: 0,
      parallaxAngleDeg: 0,
    });
    expect(r001.trueValue).toBe(50.04);
    expect(r001.apparentValue).toBe(50.04);
    expect(r001.secondaryMetrics.deviationFromMaster).toBe(0.04);
    expect(r001.secondaryMetrics.chordErrorMm).toBe(0);

    const r0001 = computeInstrumentReading({
      ...createDefaultInstrumentState('bore-gauge', 'dial-0001'),
      rawValue: 49.985,
      presetValue: 50,
      rockAngleDeg: 0,
      parallaxAngleDeg: 0,
    });
    expect(r0001.trueValue).toBe(49.985);
    expect(r0001.secondaryMetrics.deviationFromMaster).toBe(-0.015);
  });

  it('reaches exact minimum at rockAngleDeg = 0 and increases symmetrically at ±8°', () => {
    const base = {
      ...createDefaultInstrumentState('bore-gauge', 'dial-0001'),
      rawValue: 50.02,
      presetValue: 50,
      parallaxAngleDeg: 0,
    };

    const atZero = computeInstrumentReading({ ...base, rockAngleDeg: 0 });
    const plus8 = computeInstrumentReading({ ...base, rockAngleDeg: 8 });
    const minus8 = computeInstrumentReading({ ...base, rockAngleDeg: -8 });

    expect(atZero.apparentValue).toBe(atZero.trueValue);
    expect(plus8.apparentValue).toBeGreaterThan(atZero.apparentValue);
    expect(minus8.apparentValue).toBeGreaterThan(atZero.apparentValue);
    expect(plus8.apparentValue).toBe(minus8.apparentValue);
    expect(plus8.trueValue).toBe(50.02);
    expect(Number(plus8.secondaryMetrics.chordErrorMm)).toBeGreaterThan(0.2);
  });

  it('applies parallax shift without altering true diameter reading', () => {
    const r = computeInstrumentReading({
      ...createDefaultInstrumentState('bore-gauge', 'dial-001'),
      rawValue: 50.04,
      presetValue: 50,
      rockAngleDeg: 0,
      parallaxAngleDeg: 18,
    });
    expect(r.trueValue).toBe(50.04);
    expect(r.apparentValue).not.toBe(50.04);
    expect(r.breakdown.parallaxShift).toBeGreaterThan(0);
  });
});
