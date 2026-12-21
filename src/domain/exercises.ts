import { getInstrumentCatalogEntry, getInstrumentVariant } from './catalog';
import type {
  DefectType,
  DifficultyLevel,
  ExercisePrompt,
  InstrumentId,
  InstrumentState,
  InstrumentVariantSpec,
  MeasurementUnit,
  VirtualWorkpiece,
} from './types';
import {
  clamp,
  degToMmPerM,
  degToPercentSlope,
  formatBrazilianNumber,
  formatMeasurement,
  inchesToMm,
  mmToInches,
  quantizeToResolution,
} from './units';
import { evaluateWorkpieceDimension, isWorkpieceConforming } from './workpieces';

/**
 * Deterministic mulberry32 pseudo-random number generator returning values in [0, 1).
 */
export function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomInt(rng: () => number, min: number, max: number): number {
  if (max <= min) return min;
  return min + Math.floor(rng() * (max - min + 1));
}

function pickOne<T>(rng: () => number, items: readonly T[]): T {
  return items[Math.floor(rng() * items.length) % items.length];
}

/**
 * Select an appropriate variant for the requested difficulty when no explicit variantId is provided.
 */
function pickVariantForDifficulty(
  instrumentId: InstrumentId,
  difficulty: DifficultyLevel,
  rng: () => number
): InstrumentVariantSpec {
  const entry = getInstrumentCatalogEntry(instrumentId);
  const byId = (id: string) => getInstrumentVariant(instrumentId, id);

  if (difficulty === 'beginner') {
    switch (instrumentId) {
      case 'caliper':
        return byId('analog-005');
      case 'micrometer':
        return byId('external-analog-001');
      case 'height-gauge':
        return byId('analog-002');
      case 'ruler-tape':
        return byId(pickOne(rng, ['steel-ruler-1', 'steel-ruler-05']));
      case 'bore-gauge':
        return byId('dial-001');
      case 'dial-indicator':
        return byId('analog-001');
      case 'dial-test-indicator':
        return byId('analog-001');
      case 'roughness-tester':
        return byId('standard-ra-rz');
      case 'protractor':
        return byId('analog-1deg');
      case 'bevel-protractor':
        return byId('analog-5min');
      case 'spirit-level':
        return byId('precision-005');
      case 'digital-inclinometer':
        return byId('digital-005');
    }
  }

  if (difficulty === 'intermediate') {
    switch (instrumentId) {
      case 'caliper':
        return byId(pickOne(rng, ['analog-002', 'digital', 'analog-0001in']));
      case 'micrometer':
        return byId(pickOne(rng, ['external-analog-001', 'internal-analog-001', 'depth-analog-001']));
      case 'height-gauge':
        return byId(pickOne(rng, ['analog-002', 'digital-001']));
      case 'ruler-tape':
        return byId(pickOne(rng, ['steel-ruler-05', 'tape-measure-1']));
      case 'bore-gauge':
        return byId('dial-001');
      case 'dial-indicator':
        return byId(pickOne(rng, ['analog-001', 'digital-0001']));
      case 'dial-test-indicator':
        return byId(pickOne(rng, ['analog-001', 'digital-0002']));
      case 'roughness-tester':
        return byId('standard-ra-rz');
      case 'protractor':
        return byId('analog-1deg');
      case 'bevel-protractor':
        return byId(pickOne(rng, ['analog-5min', 'digital-005']));
      case 'spirit-level':
        return byId('precision-002');
      case 'digital-inclinometer':
        return byId('digital-005');
    }
  }

  // Advanced: prioritize finest resolutions and demanding scales.
  switch (instrumentId) {
    case 'caliper':
      return byId(pickOne(rng, ['analog-002', 'analog-1-128']));
    case 'micrometer':
      return byId(pickOne(rng, ['external-vernier-0001', 'depth-vernier-0001', 'internal-digital']));
    case 'height-gauge':
      return byId('analog-002');
    case 'ruler-tape':
      return byId(pickOne(rng, ['steel-ruler-05', 'tape-measure-1']));
    case 'bore-gauge':
      return byId('dial-0001');
    case 'dial-indicator':
      return byId(pickOne(rng, ['digital-0001', 'analog-001']));
    case 'dial-test-indicator':
      return byId(pickOne(rng, ['digital-0002', 'analog-001']));
    case 'roughness-tester':
      return byId('standard-ra-rz');
    case 'protractor':
      return byId('analog-1deg');
    case 'bevel-protractor':
      return byId(pickOne(rng, ['analog-5min', 'digital-001']));
    case 'spirit-level':
      return byId('precision-002');
    case 'digital-inclinometer':
      return byId('digital-001');
  }

  return entry.variants[0];
}

/**
 * Determine active measurement unit for the generated exercise.
 */
function pickUnitForExercise(
  variant: InstrumentVariantSpec,
  difficulty: DifficultyLevel,
  rng: () => number
): MeasurementUnit {
  if (difficulty === 'beginner' || variant.supportedUnits.length <= 1) {
    return variant.defaultUnit;
  }
  if (difficulty === 'intermediate' && rng() < 0.45) {
    const secondary = variant.supportedUnits.filter((u) => u !== variant.defaultUnit);
    return pickOne(rng, secondary);
  }
  if (difficulty === 'advanced' && rng() < 0.35) {
    const secondary = variant.supportedUnits.filter((u) => u !== variant.defaultUnit);
    return pickOne(rng, secondary);
  }
  return variant.defaultUnit;
}

/**
 * Determine effective display resolution when active unit differs from variant.defaultUnit.
 */
function getDisplayResolution(
  instrumentId: InstrumentId,
  variant: InstrumentVariantSpec,
  unit: MeasurementUnit
): number {
  if (unit === variant.defaultUnit) {
    return variant.resolution;
  }
  if (unit === 'in') {
    if (instrumentId === 'micrometer' || instrumentId === 'dial-indicator') return 0.0001;
    if (instrumentId === 'dial-test-indicator') return 0.0001;
    return 0.0005;
  }
  if (unit === 'dms') {
    return variant.resolution;
  }
  if (unit === 'mm/m') {
    return variant.id === 'digital-001' ? 0.1 : 0.5;
  }
  if (unit === 'percent') {
    return variant.id === 'digital-001' ? 0.01 : 0.05;
  }
  return variant.resolution;
}

/**
 * Convert a canonical raw value into the active display unit, quantized cleanly.
 */
function canonicalToDisplay(
  rawCanonical: number,
  canonicalUnit: MeasurementUnit,
  targetUnit: MeasurementUnit,
  displayResolution: number
): number {
  if (targetUnit === canonicalUnit) {
    return quantizeToResolution(rawCanonical, displayResolution);
  }
  if (canonicalUnit === 'mm' && targetUnit === 'in') {
    return quantizeToResolution(mmToInches(rawCanonical), displayResolution);
  }
  if (canonicalUnit === 'mm' && targetUnit === 'in-frac') {
    const steps128 = Math.round(mmToInches(rawCanonical) * 128);
    return steps128 / 128;
  }
  if (canonicalUnit === 'deg' && targetUnit === 'dms') {
    return quantizeToResolution(rawCanonical, displayResolution);
  }
  if (canonicalUnit === 'deg' && targetUnit === 'mm/m') {
    return quantizeToResolution(degToMmPerM(rawCanonical), displayResolution);
  }
  if (canonicalUnit === 'deg' && targetUnit === 'percent') {
    return quantizeToResolution(degToPercentSlope(rawCanonical), displayResolution);
  }
  return quantizeToResolution(rawCanonical, displayResolution);
}

/**
 * Generate a realistic canonical raw value strictly inside [variant.min, variant.max]
 * tailored to the instrument, variant, and difficulty level.
 */
function sampleCanonicalRawValue(
  instrumentId: InstrumentId,
  variant: InstrumentVariantSpec,
  difficulty: DifficultyLevel,
  rng: () => number
): number {
  const span = variant.max - variant.min;
  const margin = span * 0.1;
  const safeMin = variant.min + margin;
  const safeMax = variant.max - margin;

  // Fractional inch caliper (1/128" exact steps between 3/16" and 4 1/2")
  if (instrumentId === 'caliper' && variant.id === 'analog-1-128') {
    const minSteps = difficulty === 'beginner' ? 32 : 20;
    const maxSteps = difficulty === 'beginner' ? 384 : 560;
    const stepStride = difficulty === 'beginner' ? 4 : difficulty === 'intermediate' ? 2 : 1;
    const rawCount = randomInt(rng, Math.ceil(minSteps / stepStride), Math.floor(maxSteps / stepStride)) * stepStride;
    return clamp(inchesToMm(rawCount / 128), variant.min, variant.max);
  }

  // Thousandth-inch caliper (0.001" exact steps)
  if (instrumentId === 'caliper' && variant.id === 'analog-0001in') {
    const stride = difficulty === 'beginner' ? 5 : 1;
    const thousandths = randomInt(rng, Math.ceil(300 / stride), Math.floor(4500 / stride)) * stride;
    return clamp(inchesToMm(thousandths / 1000), variant.min, variant.max);
  }

  // Bevel protractor 5' vernier (exact 5-minute multiples in [8°, 82°])
  if (instrumentId === 'bevel-protractor' && variant.id === 'analog-5min') {
    const wholeDeg = randomInt(rng, 8, 82);
    const minIndex =
      difficulty === 'beginner'
        ? pickOne(rng, [0, 3, 6, 9]) // 0', 15', 30', 45'
        : randomInt(rng, 1, 11);
    return clamp(wholeDeg + (minIndex * 5) / 60, variant.min, variant.max);
  }

  // Bore gauge stays close to 50.00 mm master ring nominal
  if (instrumentId === 'bore-gauge') {
    const maxDev = variant.id === 'dial-0001' ? 0.18 : 0.45;
    const dev = (rng() * 2 - 1) * maxDev;
    const step = difficulty === 'beginner' ? Math.max(variant.canonicalStep * 5, 0.05) : variant.canonicalStep;
    return clamp(quantizeToResolution(50 + dev, step), variant.min, variant.max);
  }

  // Dial indicator: keep analog pre-loaded between 1.2 mm and 6.8 mm; digital near ±2.5 mm
  if (instrumentId === 'dial-indicator') {
    if (variant.technology === 'analog') {
      const val = 1.2 + rng() * 5.6;
      const step = difficulty === 'beginner' ? 0.05 : variant.canonicalStep;
      return clamp(quantizeToResolution(val, step), variant.min, variant.max);
    }
    const val = (rng() * 2 - 1) * 2.8;
    const step = difficulty === 'beginner' ? 0.01 : variant.canonicalStep;
    return clamp(quantizeToResolution(val, step), variant.min, variant.max);
  }

  // Dial test indicator: avoid trivial 0.00 while staying well inside ±0.35 mm
  if (instrumentId === 'dial-test-indicator') {
    const sign = rng() < 0.5 ? -1 : 1;
    const mag = 0.04 + rng() * 0.28;
    const step = difficulty === 'beginner' ? 0.02 : variant.canonicalStep;
    return clamp(quantizeToResolution(sign * mag, step), variant.min, variant.max);
  }

  // Roughness tester: realistic ISO machined Ra values (0.15 to 6.3 µm)
  if (instrumentId === 'roughness-tester') {
    const targets =
      difficulty === 'beginner'
        ? [0.4, 0.8, 1.6, 3.2, 6.3]
        : [0.22, 0.38, 0.74, 1.15, 1.58, 2.35, 3.12, 4.45, 5.8];
    const base = pickOne(rng, targets);
    const jitter = difficulty === 'beginner' ? 0 : (rng() * 2 - 1) * 0.12;
    return clamp(quantizeToResolution(base + jitter, variant.canonicalStep), variant.min, variant.max);
  }

  // Spirit level: avoid 0.00 so student reads displaced bubble
  if (instrumentId === 'spirit-level') {
    const maxDivs = Math.floor((variant.max / variant.canonicalStep) * 0.85);
    const divCount = randomInt(rng, 1, Math.max(1, maxDivs));
    const sign = rng() < 0.5 ? -1 : 1;
    return clamp(quantizeToResolution(sign * divCount * variant.canonicalStep, variant.canonicalStep), variant.min, variant.max);
  }

  // Digital inclinometer: realistic industrial slopes (-28° to +28°, non-zero)
  if (instrumentId === 'digital-inclinometer') {
    const sign = rng() < 0.5 ? -1 : 1;
    const mag = difficulty === 'beginner' ? 1 + rng() * 14 : 0.8 + rng() * 26;
    const step = difficulty === 'beginner' ? 0.25 : variant.canonicalStep;
    return clamp(quantizeToResolution(sign * mag, step), variant.min, variant.max);
  }

  // Tape measure: realistic lengths 180 mm to 1850 mm
  if (instrumentId === 'ruler-tape' && variant.id === 'tape-measure-1') {
    const val = randomInt(rng, 180, 1850);
    return clamp(val, variant.min, variant.max);
  }

  // General linear & angular instruments
  const step =
    difficulty === 'beginner'
      ? Math.max(variant.canonicalStep * 2, variant.canonicalStep)
      : variant.canonicalStep;
  const raw = safeMin + rng() * (safeMax - safeMin);
  return clamp(quantizeToResolution(raw, step), variant.min, variant.max);
}

/**
 * Choose a realistic tolerance half-width in canonical unit for workpiece conformity exercises.
 */
function getToleranceBand(instrumentId: InstrumentId, variant: InstrumentVariantSpec): number {
  switch (instrumentId) {
    case 'caliper':
      return 0.06;
    case 'micrometer':
      return variant.resolution <= 0.001 ? 0.012 : 0.02;
    case 'height-gauge':
      return 0.05;
    case 'ruler-tape':
      return 1.0;
    case 'bore-gauge':
      return 0.02;
    case 'dial-indicator':
      return 0.04;
    case 'dial-test-indicator':
      return 0.03;
    case 'roughness-tester':
      return 0.5;
    case 'protractor':
      return 1.0;
    case 'bevel-protractor':
      return 10 / 60;
    case 'spirit-level':
      return variant.canonicalStep * 2;
    case 'digital-inclinometer':
      return 0.25;
  }
}

/**
 * Choose a realistic defect amplitude for advanced workpiece challenges.
 */
function getDefectAmplitude(
  instrumentId: InstrumentId,
  defectType: DefectType,
  tolBand: number,
  wantFail: boolean,
  rng: () => number
): number {
  if (defectType === 'none') return 0;
  if (instrumentId === 'roughness-tester') {
    return Number((0.12 + rng() * 0.24).toFixed(2));
  }
  const factor = wantFail ? 2.2 + rng() * 0.9 : 0.6 + rng() * 0.5;
  return Number((tolBand * factor).toFixed(4));
}

function getDifficultyTitlePrefix(difficulty: DifficultyLevel): string {
  switch (difficulty) {
    case 'beginner':
      return 'Prática Guiada';
    case 'intermediate':
      return 'Desafio Técnico';
    case 'advanced':
      return 'Inspeção Avançada';
  }
}

function getDefectNamePt(defect: DefectType): string {
  switch (defect) {
    case 'none':
      return 'sem defeito de forma';
    case 'ovality':
      return 'ovalização';
    case 'taper':
      return 'conicidade';
    case 'flatness':
      return 'erro de planicidade';
    case 'runout':
      return 'batimento radial (TIR)';
    case 'roughness':
      return 'variação de rugosidade Ra';
  }
}

/**
 * Generates a varied, deterministic (when seeded), physically valid exercise
 * for any of the 12 instruments across beginner, intermediate, and advanced levels.
 */
export function generateExercise(
  instrumentId: InstrumentId,
  difficulty: DifficultyLevel,
  options?: { variantId?: string; seed?: number }
): ExercisePrompt {
  const seed = options?.seed ?? Date.now() ^ Math.floor(Math.random() * 0xffffffff);
  const rng = createSeededRng(seed);
  const entry = getInstrumentCatalogEntry(instrumentId);
  const variant = options?.variantId
    ? getInstrumentVariant(instrumentId, options.variantId)
    : pickVariantForDifficulty(instrumentId, difficulty, rng);

  const unit = pickUnitForExercise(variant, difficulty, rng);
  const displayResolution = getDisplayResolution(instrumentId, variant, unit);
  const stepMinutes =
    instrumentId === 'bevel-protractor' && variant.id === 'analog-5min' ? 5 : undefined;

  // 1. Sample target canonical physical value strictly inside variant bounds.
  let rawCanonical = sampleCanonicalRawValue(instrumentId, variant, difficulty, rng);

  // 2. Determine workpiece geometry, tolerances, and active defects.
  const activeDefects = entry.supportedDefects.filter((d) => d !== 'none');
  let defectType: DefectType = 'none';
  if (instrumentId === 'roughness-tester') {
    defectType = 'roughness';
  } else if (difficulty === 'advanced' && activeDefects.length > 0) {
    defectType = pickOne(rng, activeDefects);
  } else if (difficulty === 'intermediate' && activeDefects.length > 0 && rng() < 0.3) {
    defectType = pickOne(rng, activeDefects);
  }

  const tolBand = getToleranceBand(instrumentId, variant);
  const requiresConformityCheck = difficulty === 'advanced';
  const wantConforming = requiresConformityCheck ? rng() < 0.45 : true;
  const defectAmplitude = getDefectAmplitude(
    instrumentId,
    defectType,
    tolBand,
    !wantConforming,
    rng
  );

  // Choose initial workpiece inspection coordinates.
  const lengthMm = instrumentId === 'spirit-level' ? 1000 : 60;
  const initialAngleDeg =
    defectType === 'ovality' || defectType === 'runout'
      ? pickOne(rng, [0, 30, 60, 90])
      : 0;
  const initialPositionMm =
    defectType === 'taper' || defectType === 'flatness' || defectType === 'roughness'
      ? Number((lengthMm * pickOne(rng, [0.25, 0.5, 0.75])).toFixed(1))
      : lengthMm / 2;

  // Build nominal and baseDeviation so conformity matches `wantConforming`
  // and the instantaneous value at (initialAngleDeg, initialPositionMm) equals rawCanonical.
  let nominal = rawCanonical;
  if (instrumentId === 'bore-gauge') {
    nominal = 50.0;
  } else if (instrumentId === 'dial-indicator' && variant.technology === 'analog') {
    nominal = quantizeToResolution(rawCanonical, 0.5);
  } else if (instrumentId === 'dial-test-indicator' || instrumentId === 'spirit-level') {
    nominal = 0;
  } else {
    nominal = quantizeToResolution(rawCanonical, Math.max(variant.canonicalStep * 5, 0.1));
  }

  let baseDeviation = rawCanonical - nominal;
  if (requiresConformityCheck) {
    if (wantConforming) {
      // Ensure baseDeviation + worst-case defect fits strictly inside [-tolBand, +tolBand]
      const maxBase = Math.max(0, tolBand - defectAmplitude / 2 - variant.canonicalStep);
      baseDeviation = clamp(baseDeviation, -maxBase, maxBase);
    } else if (defectAmplitude / 2 <= tolBand) {
      // Push baseDeviation outside tolerance so the piece genuinely fails inspection
      const sign = rng() < 0.5 ? 1 : -1;
      baseDeviation = sign * (tolBand * 1.45);
    }
  }

  const workpiece: VirtualWorkpiece = {
    id: `ex-wp-${instrumentId}-${seed >>> 0}`,
    name: `Peça de Inspeção — ${entry.shortName}`,
    description:
      defectType === 'none'
        ? 'Peça usinada de controle dimensional para leitura direta.'
        : `Peça industrial sob investigação de ${getDefectNamePt(defectType)}.`,
    nominal: Number(nominal.toFixed(4)),
    toleranceLower: Number((-tolBand).toFixed(4)),
    toleranceUpper: Number(tolBand.toFixed(4)),
    baseDeviation: Number(baseDeviation.toFixed(5)),
    lengthMm,
    defect: {
      type: defectType,
      amplitude: defectAmplitude,
    },
    ...(instrumentId === 'roughness-tester'
      ? {
          roughnessRaUm: Number(Math.max(0.05, nominal + baseDeviation).toFixed(2)),
          roughnessRzRatio: Number((4.6 + rng() * 1.3).toFixed(1)),
        }
      : {}),
  };

  // Couple workpiece when a geometric defect is active or in advanced inspection.
  const coupledToWorkpiece = defectType !== 'none' || difficulty === 'advanced';
  if (coupledToWorkpiece) {
    // Re-sync rawCanonical with the evaluated workpiece dimension so the SVG & reading match exactly.
    const evaluated = evaluateWorkpieceDimension(workpiece, initialAngleDeg, initialPositionMm);
    const clampedEffective = clamp(evaluated.effectiveValue, variant.min, variant.max);
    const quantizedEffective =
      variant.id === 'analog-1-128'
        ? inchesToMm(Math.round(mmToInches(clampedEffective) * 128) / 128)
        : quantizeToResolution(clampedEffective, variant.canonicalStep);

    // Nudge workpiece baseDeviation by the tiny quantization delta so evaluateWorkpieceDimension returns exact step.
    const delta = quantizedEffective - evaluated.effectiveValue;
    workpiece.baseDeviation = Number((workpiece.baseDeviation + delta).toFixed(6));
    if (instrumentId === 'roughness-tester') {
      workpiece.roughnessRaUm = Number(
        Math.max(0.05, workpiece.nominal + workpiece.baseDeviation).toFixed(2)
      );
    }
    rawCanonical = quantizedEffective;
  }

  const expectedConformity: 'pass' | 'fail' = isWorkpieceConforming(workpiece) ? 'pass' : 'fail';

  // 3. Configure realistic error sources (parallax, cosine, rocking) by difficulty.
  let parallaxAngleDeg = 0;
  let cosineAngleDeg = 0;
  let rockAngleDeg = 0;

  if (difficulty === 'intermediate') {
    if (variant.supportsParallax && rng() < 0.4) {
      parallaxAngleDeg = pickOne(rng, [-12, -8, 8, 12]);
    }
    if (variant.supportsCosineError && rng() < 0.45) {
      cosineAngleDeg = pickOne(rng, [10, 15]);
    }
    if (variant.supportsRocking && rng() < 0.5) {
      rockAngleDeg = pickOne(rng, [-4, 4]);
    }
  } else if (difficulty === 'advanced') {
    if (variant.supportsParallax) {
      parallaxAngleDeg = pickOne(rng, [-18, -15, 15, 18]);
    }
    if (variant.supportsCosineError) {
      cosineAngleDeg = pickOne(rng, [15, 20, 25]);
    }
    if (variant.supportsRocking) {
      rockAngleDeg = pickOne(rng, [-7, -5, 5, 7]);
    }
  }

  // 4. Compute expected answer in the active display unit and grading tolerance.
  const expectedValue = canonicalToDisplay(
    rawCanonical,
    entry.canonicalUnit,
    unit,
    displayResolution
  );
  const formattedExpected = formatMeasurement(expectedValue, unit, displayResolution, {
    stepMinutes,
  });

  // Grading tolerance: generous for beginner, tighter for intermediate/advanced.
  let gradingTolerance: number;
  if (unit === 'in-frac') {
    gradingTolerance = difficulty === 'beginner' ? 2 / 128 : 1 / 128;
  } else if (unit === 'dms') {
    gradingTolerance = difficulty === 'beginner' ? 10 / 60 : Math.max(displayResolution, 5 / 60);
  } else if (difficulty === 'beginner') {
    gradingTolerance = Number((displayResolution * 1.5).toFixed(6));
  } else if (difficulty === 'intermediate') {
    gradingTolerance = Number((displayResolution * 1.0).toFixed(6));
  } else {
    gradingTolerance = Number((displayResolution * 0.75).toFixed(6));
  }

  // Ensure unit-converted digital targets keep a small rounding buffer.
  if (unit !== entry.canonicalUnit && unit !== 'in-frac' && unit !== 'dms') {
    gradingTolerance = Math.max(gradingTolerance, displayResolution);
  }

  const initialState: Partial<InstrumentState> = {
    instrumentId,
    variantId: variant.id,
    rawValue: rawCanonical,
    unit,
    zeroOffset: 0,
    presetValue: instrumentId === 'bore-gauge' ? 50 : 0,
    originValue: variant.min,
    isPoweredOn: true,
    isHeld: false,
    heldValue: null,
    parallaxAngleDeg,
    cosineAngleDeg,
    rockAngleDeg,
    workpieceAngleDeg: initialAngleDeg,
    workpiecePositionMm: initialPositionMm,
    cutoffMm: rawCanonical <= 0.4 ? 0.25 : rawCanonical >= 3.2 ? 2.5 : 0.8,
    toleranceLower: workpiece.toleranceLower,
    toleranceUpper: workpiece.toleranceUpper,
    tapeMode:
      instrumentId === 'ruler-tape' && variant.id === 'tape-measure-1'
        ? pickOne(rng, ['external', 'internal'])
        : 'external',
    levelBaseLengthMm: 1000,
    magnifierOpen: difficulty === 'beginner' && variant.technology === 'analog',
    coupledToWorkpiece,
  };

  // 5. Compose clear Portuguese instructions and tailored hint.
  const challengeNotes: string[] = [];
  if (parallaxAngleDeg !== 0) {
    challengeNotes.push(
      `Atenção: há erro de paralaxe ativo (${parallaxAngleDeg}°); alinhe o ângulo de visão para 0° antes de efetuar a leitura.`
    );
  }
  if (cosineAngleDeg !== 0) {
    challengeNotes.push(
      `Atenção: a haste do apalpador está inclinada em ${cosineAngleDeg}° (erro de cosseno); ajuste para 0° para obter a leitura real.`
    );
  }
  if (rockAngleDeg !== 0) {
    challengeNotes.push(
      'Atenção: o súbito está inclinado fora do eixo do furo; balance o instrumento até encontrar o ponto de inversão (0°) para ler o diâmetro verdadeiro.'
    );
  }
  if (defectType !== 'none' && difficulty === 'advanced') {
    challengeNotes.push(
      `A peça apresenta possível ${getDefectNamePt(defectType)}. Inspecione a leitura atual e gire/varra a peça para julgar se ela está Passa ou Não-Passa dentro de ±${formatBrazilianNumber(tolBand, 3)}.`
    );
  } else if (requiresConformityCheck) {
    challengeNotes.push(
      `Além da leitura exata, avalie se a peça atende à tolerância de ±${formatBrazilianNumber(tolBand, 3)} (Passa ou Não-Passa).`
    );
  }

  const instructions = [
    `Realize a leitura no instrumento ${entry.name} (${variant.label}) na unidade solicitada.`,
    ...challengeNotes,
  ].join(' ');

  const hintParts: string[] = [];
  if (parallaxAngleDeg !== 0) {
    hintParts.push('Clique em "Alinhar 0°" no controle de paralaxe antes de conferir a coincidência dos traços.');
  }
  if (cosineAngleDeg !== 0) {
    hintParts.push('Zere o ângulo de inclinação da haste (0°) para eliminar a ampliação de 1/cos(θ).');
  }
  if (rockAngleDeg !== 0) {
    hintParts.push('Mova o controle de balanço até 0°: o ponto mínimo da leitura corresponde ao diâmetro real do furo.');
  }
  if (instrumentId === 'micrometer') {
    hintParts.push('Leia os milímetros inteiros na parte superior da bainha, verifique se o traço inferior de 0,50 mm está visível e some as divisões do tambor.');
  } else if (instrumentId === 'caliper' || instrumentId === 'height-gauge') {
    hintParts.push('Leia o último traço da escala fixa antes do zero do nônio e some o traço do nônio que coincide perfeitamente usando a lupa.');
  } else if (instrumentId === 'bevel-protractor' && variant.id === 'analog-5min') {
    hintParts.push('Leia os graus inteiros antes do 0 do nônio e siga na mesma direção de leitura para encontrar o traço múltiplo de 5\' coincidente.');
  } else if (instrumentId === 'dial-indicator') {
    hintParts.push('Confira primeiro o ponteiro menor (voltas de 1 mm) e depois some os centésimos indicados pelo ponteiro principal.');
  } else if (instrumentId === 'spirit-level') {
    hintParts.push('Conte quantas divisões a bolha se deslocou do centro e multiplique pela sensibilidade do nível (mm/m por divisão).');
  } else {
    hintParts.push('Observe a escala principal, a unidade selecionada e o sinal (+/−) antes de registrar sua resposta.');
  }

  const title = `${getDifficultyTitlePrefix(difficulty)} — ${entry.shortName} (${variant.shortLabel})`;

  return {
    id: `ex-${instrumentId}-${difficulty}-${seed >>> 0}`,
    instrumentId,
    variantId: variant.id,
    category: entry.category,
    difficulty,
    title,
    instructions,
    unit,
    expectedValue,
    formattedExpected,
    gradingTolerance,
    initialState,
    workpiece,
    requiresConformityCheck,
    expectedConformity,
    hint: hintParts.join(' '),
  };
}
