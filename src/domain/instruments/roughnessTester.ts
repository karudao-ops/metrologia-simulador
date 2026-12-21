import type {
  InstrumentReading,
  InstrumentState,
  InstrumentVariantSpec,
  VirtualWorkpiece,
} from '../types';
import {
  clamp,
  formatBrazilianNumber,
  formatMeasurement,
  quantizeToResolution,
} from '../units';
import {
  checkInstrumentRange,
  cleanZero,
  evaluatePassFail,
} from './helpers';

export interface RoughnessStandard {
  grade: string;
  maxRaUm: number;
  typicalRzUm: number;
  process: string;
  application: string;
}

/**
 * ISO 1302 / ABNT NBR 8404 surface roughness classes (N4 to N10).
 */
export const ISO_ROUGHNESS_STANDARDS: RoughnessStandard[] = [
  {
    grade: 'N4',
    maxRaUm: 0.2,
    typicalRzUm: 1.0,
    process: 'Lapidação / Brunimento fino',
    application: 'Vedações hidráulicas, cilindros de alta precisão e calibres',
  },
  {
    grade: 'N5',
    maxRaUm: 0.4,
    typicalRzUm: 2.0,
    process: 'Retificação fina / Brunimento',
    application: 'Munhões de eixos, guias de precisão e mancais de rolamento',
  },
  {
    grade: 'N6',
    maxRaUm: 0.8,
    typicalRzUm: 4.0,
    process: 'Retificação cilíndrica ou plana',
    application: 'Assentos de rolamentos, eixos retificados e faces de vedação',
  },
  {
    grade: 'N7',
    maxRaUm: 1.6,
    typicalRzUm: 8.0,
    process: 'Torneamento ou fresamento fino',
    application: 'Superfícies acopladas com ajuste deslizante e engrenagens usinadas',
  },
  {
    grade: 'N8',
    maxRaUm: 3.2,
    typicalRzUm: 16.0,
    process: 'Torneamento / Fresamento médio',
    application: 'Peças mecânicas gerais, faces de apoio e rasgos de chaveta',
  },
  {
    grade: 'N9',
    maxRaUm: 6.3,
    typicalRzUm: 30.0,
    process: 'Usinagem de desbaste médio',
    application: 'Superfícies sem contato crítico, furos broqueados e flanges',
  },
  {
    grade: 'N10',
    maxRaUm: 12.5,
    typicalRzUm: 55.0,
    process: 'Desbaste / Fundição em areia fina',
    application: 'Superfícies brutas de desbaste sem exigência de acabamento',
  },
];

/**
 * Resolve the matching ISO roughness grade (N4..N10) for a given Ra value in µm.
 */
function findIsoRoughnessStandard(raUm: number): RoughnessStandard {
  for (const standard of ISO_ROUGHNESS_STANDARDS) {
    if (raUm <= standard.maxRaUm + 1e-9) {
      return standard;
    }
  }
  return ISO_ROUGHNESS_STANDARDS[ISO_ROUGHNESS_STANDARDS.length - 1];
}

/**
 * ISO 4287 recommended cutoff wavelength (lambda-c) based on expected Ra.
 */
function getRecommendedCutoffMm(raUm: number): 0.25 | 0.8 | 2.5 {
  if (raUm <= 0.1) return 0.25;
  if (raUm <= 2.0) return 0.8;
  return 2.5;
}

/**
 * Compute ISO 4287 Rz (average peak-to-valley across 5 equal sampling lengths)
 * and Ra (arithmetic mean deviation) for a centered profile array.
 */
function measureProfileRaRz(values: number[]): { ra: number; rz: number } {
  const n = values.length;
  if (n === 0) return { ra: 0, rz: 0 };

  let absSum = 0;
  for (let i = 0; i < n; i++) {
    absSum += Math.abs(values[i]);
  }
  const ra = absSum / n;

  const segments = 5;
  const segSize = Math.max(1, Math.floor(n / segments));
  let rzSum = 0;
  for (let s = 0; s < segments; s++) {
    const start = s * segSize;
    const end = s === segments - 1 ? n : (s + 1) * segSize;
    let localMax = -Infinity;
    let localMin = Infinity;
    for (let i = start; i < end; i++) {
      if (values[i] > localMax) localMax = values[i];
      if (values[i] < localMin) localMin = values[i];
    }
    rzSum += localMax - localMin;
  }

  return { ra, rz: rzSum / segments };
}

/**
 * Generate a deterministic, realistic machined surface micro-profile matching
 * both target arithmetic roughness `Ra` and 5-segment peak-to-valley roughness `Rz`.
 *
 * Math:
 * 1. Constructs a deterministic multi-harmonic machining signature (tool feed marks +
 *    secondary tool chatter + sharp micro-asperities) over the ISO evaluation length
 *    `ln = 5 * cutoffMm`.
 * 2. Shapes the crest factor (`Rz / Ra`) via monotonic signed power shaping
 *    `sign(y) * |y|^p` using binary search so the actual ISO 5-segment `Rz / Ra`
 *    converges tightly to `rzRatio`.
 * 3. Re-centers to exact zero mean line and scales so the actual profile `Ra` matches
 *    `raUm` exactly.
 *
 * @param raUm Target Ra in micrometers (µm)
 * @param rzRatio Target Rz/Ra ratio (default 4.8, clamped to [3.2, 8.0])
 * @param cutoffMm Cutoff wavelength lambda-c in mm (default 0.8 mm; evaluation length = 5 * cutoff)
 * @param sampleCount Number of profile sample points (default 160, minimum 20)
 */
export function generateRoughnessProfile(
  raUm: number,
  rzRatio = 4.8,
  cutoffMm = 0.8,
  sampleCount = 160
): Array<{ x: number; y: number }> {
  const safeRa = Math.max(0.01, Number.isFinite(raUm) ? raUm : 1.6);
  const targetRatio = clamp(Number.isFinite(rzRatio) ? rzRatio : 4.8, 3.2, 8.0);
  const safeCutoff = cutoffMm > 0 ? cutoffMm : 0.8;
  const count = Math.max(20, Math.round(sampleCount));
  const evaluationLengthMm = 5 * safeCutoff;

  // Deterministic base machining waveform combining periodic tool feed + micro-asperities
  const rawBase: number[] = new Array(count);
  const seedPhase = (Math.round(safeRa * 100) % 17) * 0.37;

  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const feedPrimary = 0.55 * Math.sin(2 * Math.PI * 14 * t + seedPhase);
    const feedHarmonic = 0.28 * Math.sin(2 * Math.PI * 29 * t + seedPhase * 1.7 + 0.9);
    const chatter = 0.22 * Math.cos(2 * Math.PI * 7.5 * t + 0.4);
    const microTexture =
      0.32 * Math.sin(2 * Math.PI * 53 * t + 1.3) * Math.cos(2 * Math.PI * 19 * t + 0.6);
    // Localized deterministic micro-scratches across the 5 sampling lengths
    const spike =
      0.42 *
      Math.pow(Math.sin(2 * Math.PI * 10 * t + 0.25 + seedPhase * 0.5), 5) *
      Math.cos(2 * Math.PI * 3.5 * t + 0.8);

    rawBase[i] = feedPrimary + feedHarmonic + chatter + microTexture + spike;
  }

  // Center raw base to zero mean
  let mean = 0;
  for (let i = 0; i < count; i++) mean += rawBase[i];
  mean /= count;
  for (let i = 0; i < count; i++) rawBase[i] -= mean;

  // Shape crest factor via bisection on power exponent p in [0.45, 3.2]
  const shapeWithExponent = (p: number): number[] => {
    const shaped = new Array<number>(count);
    let m = 0;
    for (let i = 0; i < count; i++) {
      const v = rawBase[i];
      const s = v >= 0 ? Math.pow(v, p) : -Math.pow(-v, p);
      shaped[i] = s;
      m += s;
    }
    m /= count;
    for (let i = 0; i < count; i++) {
      shaped[i] -= m;
    }
    return shaped;
  };

  let low = 0.45;
  let high = 3.2;
  let bestProfile = shapeWithExponent(1.0);
  let bestDiff = Infinity;

  for (let iter = 0; iter < 14; iter++) {
    const mid = (low + high) / 2;
    const candidate = shapeWithExponent(mid);
    const { ra, rz } = measureProfileRaRz(candidate);
    const ratio = ra > 1e-12 ? rz / ra : targetRatio;
    const diff = Math.abs(ratio - targetRatio);

    if (diff < bestDiff) {
      bestDiff = diff;
      bestProfile = candidate;
    }

    if (ratio < targetRatio) {
      low = mid;
    } else {
      high = mid;
    }
  }

  // Final exact Ra normalization so arithmetic mean roughness equals safeRa
  const { ra: finalRa } = measureProfileRaRz(bestProfile);
  const scale = finalRa > 1e-12 ? safeRa / finalRa : 1;

  const points: Array<{ x: number; y: number }> = new Array(count);
  for (let i = 0; i < count; i++) {
    const x = Number(((i / (count - 1)) * evaluationLengthMm).toFixed(4));
    const y = Number((bestProfile[i] * scale).toFixed(4));
    points[i] = { x, y };
  }

  return points;
}

/**
 * Compute reading for the Digital Surface Roughness Tester (Rugosímetro Ra / Rz).
 *
 * Evaluates quantized Ra (µm), Rz (µm), ISO 1302 class (N4–N10), typical machining
 * process, ISO 4287 cutoff recommendation, and pass/fail tolerance conformity.
 */
export function computeRoughnessReading(
  state: InstrumentState,
  variant: InstrumentVariantSpec,
  workpiece?: VirtualWorkpiece
): InstrumentReading {
  const { clampedRaw, isOutOfRange, rangeWarning } = checkInstrumentRange(
    state.rawValue,
    variant
  );

  const resolution = variant.resolution;
  const trueRa = cleanZero(quantizeToResolution(clampedRaw, resolution));

  // Derive Rz/Ra ratio from workpiece if available, else typical industrial machined ratio
  const rzRatio = clamp(
    workpiece?.roughnessRzRatio && Number.isFinite(workpiece.roughnessRzRatio)
      ? workpiece.roughnessRzRatio
      : 4.8,
    3.5,
    7.0
  );
  const rzUm = cleanZero(quantizeToResolution(trueRa * rzRatio, resolution));

  const standard = findIsoRoughnessStandard(trueRa);
  const recommendedCutoffMm = getRecommendedCutoffMm(trueRa);
  const evaluationLengthMm = Number((state.cutoffMm * 5).toFixed(2));
  const isCutoffRecommended = Math.abs(state.cutoffMm - recommendedCutoffMm) < 1e-6;

  const passFailStatus = evaluatePassFail(
    trueRa,
    state.toleranceLower,
    state.toleranceUpper
  );

  const formattedTrue = formatMeasurement(trueRa, 'um', resolution);
  const formattedApparent = state.isPoweredOn ? formattedTrue : 'OFF';

  const tolMin = Math.min(state.toleranceLower, state.toleranceUpper);
  const tolMax = Math.max(state.toleranceLower, state.toleranceUpper);
  const conformityLabel =
    passFailStatus === 'pass'
      ? 'APROVADO (acabamento conforme)'
      : passFailStatus === 'fail-low'
        ? 'FORA DO LIMITE INFERIOR (superfície mais lisa que o mínimo especificado)'
        : 'REPROVADO (rugosidade Ra acima do máximo permitido)';

  const steps: string[] = state.isPoweredOn
    ? [
        `1. Rugosidade média aritmética (Ra): ${formattedTrue} (faixa ${formatBrazilianNumber(variant.min, 2)}–${formatBrazilianNumber(variant.max, 1)} µm).`,
        `2. Altura máxima média pico-vale (Rz): ${formatMeasurement(rzUm, 'um', resolution)} (razão Rz/Ra = ${formatBrazilianNumber(rzRatio, 2)}).`,
        `3. Classe ISO 1302 equivalente: ${standard.grade} (Ra máx. ${formatBrazilianNumber(standard.maxRaUm, 2)} µm) — processo típico: ${standard.process}.`,
        `4. Filtro de cut-off (λc): ${formatBrazilianNumber(state.cutoffMm, 2)} mm (percurso de avaliação ln = 5·λc = ${formatBrazilianNumber(evaluationLengthMm, 2)} mm${isCutoffRecommended ? ', adequado pela ISO 4287' : `; recomendado pela ISO 4287: ${formatBrazilianNumber(recommendedCutoffMm, 2)} mm`}).`,
        `5. Tolerância [${formatMeasurement(tolMin, 'um', resolution)} a ${formatMeasurement(tolMax, 'um', resolution)}]: ${conformityLabel}.`,
      ]
    : ['Rugosímetro desligado (OFF). Ligue o equipamento para iniciar a varredura do apalpador.'];

  return {
    instrumentId: state.instrumentId,
    variantId: variant.id,
    trueValue: trueRa,
    apparentValue: trueRa,
    canonicalTrueValue: trueRa,
    canonicalApparentValue: trueRa,
    unit: 'um',
    resolution,
    formattedTrue,
    formattedApparent,
    isOutOfRange,
    rangeWarning,
    passFailStatus,
    secondaryMetrics: {
      ra: trueRa,
      rz: rzUm,
      raUm: trueRa,
      rzUm,
      rzRaRatio: Number(rzRatio.toFixed(2)),
      isoGrade: standard.grade,
      isoMaxRaUm: standard.maxRaUm,
      process: standard.process,
      application: standard.application,
      cutoffMm: state.cutoffMm,
      recommendedCutoffMm,
      evaluationLengthMm,
      power: state.isPoweredOn ? 'ON' : 'OFF',
    },
    breakdown: {
      mainScale: Math.floor(trueRa),
      vernierValue: cleanZero(Number((trueRa - Math.floor(trueRa)).toFixed(2))),
      vernierIndex: 0,
      parallaxShift: 0,
      steps,
    },
  };
}
