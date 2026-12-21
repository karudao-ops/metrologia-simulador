import { getInstrumentVariant } from './catalog';
import type { DefectType, InstrumentId, VirtualWorkpiece } from './types';
import { clamp, formatBrazilianNumber } from './units';

export interface WorkpieceEvaluation {
  effectiveValue: number;
  deviationFromNominal: number;
  isWithinTolerance: boolean;
  defectContribution: number;
  defectSummary: string;
}

/**
 * Deterministic multi-harmonic waviness kernel used for flatness evaluation.
 * Pre-normalized on [0, 1] so that the peak-to-valley span equals exactly 1.0
 * and the signal stays centered in [-0.5, +0.5].
 */
function rawFlatnessWave(t: number): number {
  const twoPi = 2 * Math.PI;
  return (
    0.62 * Math.sin(twoPi * t) +
    0.26 * Math.cos(2 * twoPi * t - 0.4) +
    0.12 * Math.sin(3 * twoPi * t + 0.7)
  );
}

/**
 * Deterministic multi-harmonic micro-variation kernel used for roughness Ra scanning.
 * Pre-normalized on [0, 1] so that the peak-to-valley span equals exactly 1.0.
 */
function rawRoughnessWave(t: number): number {
  const twoPi = 2 * Math.PI;
  return 0.65 * Math.sin(twoPi * t + 0.3) + 0.35 * Math.cos(3 * twoPi * t - 0.5);
}

function computeWaveBounds(fn: (t: number) => number, samples = 4000): { min: number; max: number } {
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  for (let i = 0; i <= samples; i += 1) {
    const val = fn(i / samples);
    if (val < min) min = val;
    if (val > max) max = val;
  }
  return { min, max };
}

const FLATNESS_BOUNDS = computeWaveBounds(rawFlatnessWave);
const ROUGHNESS_BOUNDS = computeWaveBounds(rawRoughnessWave);

function normalizedFlatness(t: number): number {
  const span = FLATNESS_BOUNDS.max - FLATNESS_BOUNDS.min || 1;
  return (rawFlatnessWave(t) - FLATNESS_BOUNDS.min) / span - 0.5;
}

function normalizedRoughness(t: number): number {
  const span = ROUGHNESS_BOUNDS.max - ROUGHNESS_BOUNDS.min || 1;
  return (rawRoughnessWave(t) - ROUGHNESS_BOUNDS.min) / span - 0.5;
}

/**
 * Realistic industrial workpiece presets for all 12 instruments.
 * Every instrument includes at least 2 presets covering nominal parts and
 * geometric/surface defects supported by that instrument.
 */
export const WORKPIECE_PRESETS: Record<InstrumentId, VirtualWorkpiece[]> = {
  caliper: [
    {
      id: 'caliper-shaft-nominal',
      name: 'Eixo Usinado Ø 25,00 mm (±0,05)',
      description: 'Eixo cilíndrico torneado em aço SAE 1045 dentro da faixa de tolerância.',
      nominal: 25.0,
      toleranceLower: -0.05,
      toleranceUpper: 0.05,
      baseDeviation: -0.02,
      lengthMm: 60,
      defect: { type: 'none', amplitude: 0 },
    },
    {
      id: 'caliper-pin-ovality',
      name: 'Pino Guia c/ Ovalização Ø 32,00 mm (±0,05)',
      description: 'Pino com fixação excessiva em placa de três castanhas apresentando ovalização de 0,14 mm.',
      nominal: 32.0,
      toleranceLower: -0.05,
      toleranceUpper: 0.05,
      baseDeviation: 0.01,
      lengthMm: 50,
      defect: { type: 'ovality', amplitude: 0.14 },
    },
    {
      id: 'caliper-shaft-taper',
      name: 'Eixo Escalonado c/ Conicidade Ø 48,00 mm (±0,08)',
      description: 'Eixo longo torneado com contraponto desalinhado, gerando conicidade axial de 0,20 mm.',
      nominal: 48.0,
      toleranceLower: -0.08,
      toleranceUpper: 0.08,
      baseDeviation: 0.0,
      lengthMm: 80,
      defect: { type: 'taper', amplitude: 0.2 },
    },
  ],

  micrometer: [
    {
      id: 'micro-shaft-h6',
      name: 'Eixo Retificado Ø 12,000 mm h6 (0 / -0,011)',
      description: 'Eixo de precisão para rolamento com acabamento retificado cilíndrico e geometria ideal.',
      nominal: 12.0,
      toleranceLower: -0.011,
      toleranceUpper: 0.0,
      baseDeviation: -0.005,
      lengthMm: 40,
      defect: { type: 'none', amplitude: 0 },
    },
    {
      id: 'micro-pin-ovality',
      name: 'Pino Retificado c/ Ovalização Ø 18,500 mm (±0,010)',
      description: 'Pino temperado com ovalização de 0,026 mm excedendo a tolerância diametral.',
      nominal: 18.5,
      toleranceLower: -0.01,
      toleranceUpper: 0.01,
      baseDeviation: 0.002,
      lengthMm: 35,
      defect: { type: 'ovality', amplitude: 0.026 },
    },
    {
      id: 'micro-bushing-taper',
      name: 'Bucha c/ Conicidade Ø 15,000 mm (±0,015)',
      description: 'Bucha de bronze usinada com desgaste de ferramenta gerando conicidade de 0,036 mm.',
      nominal: 15.0,
      toleranceLower: -0.015,
      toleranceUpper: 0.015,
      baseDeviation: -0.002,
      lengthMm: 45,
      defect: { type: 'taper', amplitude: 0.036 },
    },
    {
      id: 'micro-internal-bore',
      name: 'Alojamento Interno Ø 36,000 mm H7 (+0,025 / 0)',
      description: 'Furo mandrilado para micrômetro interno (25–50 mm) com leve ovalização controlada.',
      nominal: 36.0,
      toleranceLower: 0.0,
      toleranceUpper: 0.025,
      baseDeviation: 0.012,
      lengthMm: 50,
      defect: { type: 'ovality', amplitude: 0.012 },
    },
  ],

  'height-gauge': [
    {
      id: 'height-step-block',
      name: 'Bloco Escalonado 75,00 mm (±0,04)',
      description: 'Bloco de referência retificado apoiado sobre desempeno de granito grau 0.',
      nominal: 75.0,
      toleranceLower: -0.04,
      toleranceUpper: 0.04,
      baseDeviation: 0.02,
      lengthMm: 100,
      defect: { type: 'none', amplitude: 0 },
    },
    {
      id: 'height-milled-flatness',
      name: 'Base Fresada c/ Erro de Planicidade 110,00 mm (±0,05)',
      description: 'Face superior fresada com empenamento residual de 0,14 mm ao longo de 100 mm.',
      nominal: 110.0,
      toleranceLower: -0.05,
      toleranceUpper: 0.05,
      baseDeviation: 0.0,
      lengthMm: 100,
      defect: { type: 'flatness', amplitude: 0.14 },
    },
  ],

  'ruler-tape': [
    {
      id: 'ruler-sheet-cut',
      name: 'Chapa Cortada 65,0 mm (±1,0)',
      description: 'Chapa de aço carbono cortada em guilhotina para verificação rápida de comprimento.',
      nominal: 65.0,
      toleranceLower: -1.0,
      toleranceUpper: 1.0,
      baseDeviation: -0.5,
      lengthMm: 65,
      defect: { type: 'none', amplitude: 0 },
    },
    {
      id: 'ruler-profile-cut',
      name: 'Perfil Estrutural 142,0 mm (±1,5)',
      description: 'Perfil metálico cortado em serra fita para conferência dimensional de caldeiraria.',
      nominal: 142.0,
      toleranceLower: -1.5,
      toleranceUpper: 1.5,
      baseDeviation: 2.0,
      lengthMm: 142,
      defect: { type: 'none', amplitude: 0 },
    },
  ],

  'bore-gauge': [
    {
      id: 'bore-bearing-h7',
      name: 'Mancal H7 Ø 50,000 mm (+0,025 / 0)',
      description: 'Alojamento de rolamento retificado internamente dentro do ajuste ISO H7.',
      nominal: 50.0,
      toleranceLower: 0.0,
      toleranceUpper: 0.025,
      baseDeviation: 0.012,
      lengthMm: 60,
      defect: { type: 'none', amplitude: 0 },
    },
    {
      id: 'bore-cylinder-ovality',
      name: 'Camisa de Cilindro c/ Ovalização Ø 50,000 mm H7',
      description: 'Cilindro com desgaste assimétrico apresentando ovalização de 0,032 mm entre 0° e 90°.',
      nominal: 50.0,
      toleranceLower: 0.0,
      toleranceUpper: 0.025,
      baseDeviation: 0.014,
      lengthMm: 80,
      defect: { type: 'ovality', amplitude: 0.032 },
    },
    {
      id: 'bore-housing-taper',
      name: 'Furo Mandrilado c/ Conicidade Ø 50,000 mm H7',
      description: 'Furo profundo com deflexão de barra de mandrilar produzindo conicidade de 0,038 mm.',
      nominal: 50.0,
      toleranceLower: 0.0,
      toleranceUpper: 0.025,
      baseDeviation: 0.012,
      lengthMm: 70,
      defect: { type: 'taper', amplitude: 0.038 },
    },
  ],

  'dial-indicator': [
    {
      id: 'dial-shaft-runout',
      name: 'Eixo entre Pontas c/ Batimento Radial (TIR 0,12 mm)',
      description: 'Inspeção de batimento circular com pré-carga de 2,00 mm e tolerância ±0,04 mm.',
      nominal: 2.0,
      toleranceLower: -0.04,
      toleranceUpper: 0.04,
      baseDeviation: 0.0,
      lengthMm: 80,
      defect: { type: 'runout', amplitude: 0.12 },
    },
    {
      id: 'dial-plate-flatness',
      name: 'Flange Retificado c/ Ondulação de Planicidade (0,08 mm)',
      description: 'Varredura linear de planicidade sobre desempeno com tolerância de ±0,03 mm.',
      nominal: 2.0,
      toleranceLower: -0.03,
      toleranceUpper: 0.03,
      baseDeviation: 0.0,
      lengthMm: 100,
      defect: { type: 'flatness', amplitude: 0.08 },
    },
    {
      id: 'dial-reference-block',
      name: 'Bloco-Padrão de Referência (Conforme)',
      description: 'Superfície lapidada de referência com desvio mínimo de +0,01 mm sobre a pré-carga.',
      nominal: 2.0,
      toleranceLower: -0.02,
      toleranceUpper: 0.02,
      baseDeviation: 0.01,
      lengthMm: 50,
      defect: { type: 'none', amplitude: 0 },
    },
  ],

  'dial-test-indicator': [
    {
      id: 'dti-spindle-runout',
      name: 'Eixo-Árvore c/ Batimento Radial (TIR 0,08 mm)',
      description: 'Alinhamento de cone de eixo-árvore com tolerância de ±0,03 mm.',
      nominal: 0.0,
      toleranceLower: -0.03,
      toleranceUpper: 0.03,
      baseDeviation: 0.0,
      lengthMm: 60,
      defect: { type: 'runout', amplitude: 0.08 },
    },
    {
      id: 'dti-table-flatness',
      name: 'Mesa de Máquina c/ Desvio de Planicidade (0,036 mm)',
      description: 'Varredura fina de paralelismo e planicidade em mesa retificada (tolerância ±0,025 mm).',
      nominal: 0.0,
      toleranceLower: -0.025,
      toleranceUpper: 0.025,
      baseDeviation: 0.004,
      lengthMm: 90,
      defect: { type: 'flatness', amplitude: 0.036 },
    },
  ],

  'roughness-tester': [
    {
      id: 'rough-turned-n7',
      name: 'Eixo Torneado de Acabamento — ISO N7 (Ra 1,60 µm)',
      description: 'Superfície torneada de precisão especificada para Ra entre 0,80 µm e 3,20 µm.',
      nominal: 1.6,
      toleranceLower: -0.8,
      toleranceUpper: 1.6,
      baseDeviation: 0.0,
      lengthMm: 40,
      defect: { type: 'roughness', amplitude: 0.22 },
      roughnessRaUm: 1.6,
      roughnessRzRatio: 5.1,
    },
    {
      id: 'rough-ground-n5',
      name: 'Assento Retificado Fino — ISO N5 (Ra 0,40 µm)',
      description: 'Assento de retentor retificado com especificação máxima de Ra 0,80 µm.',
      nominal: 0.4,
      toleranceLower: -0.2,
      toleranceUpper: 0.4,
      baseDeviation: 0.02,
      lengthMm: 30,
      defect: { type: 'roughness', amplitude: 0.08 },
      roughnessRaUm: 0.42,
      roughnessRzRatio: 4.7,
    },
    {
      id: 'rough-milled-fail',
      name: 'Face Fresada Fora de Especificação (Ra 4,20 µm)',
      description: 'Face de vedação com marcas de vibração excedendo o limite superior de Ra 3,20 µm.',
      nominal: 3.2,
      toleranceLower: -1.6,
      toleranceUpper: 0.0,
      baseDeviation: 1.0,
      lengthMm: 50,
      defect: { type: 'roughness', amplitude: 0.48 },
      roughnessRaUm: 4.2,
      roughnessRzRatio: 5.7,
    },
  ],

  protractor: [
    {
      id: 'protractor-chamfer-45',
      name: 'Chanfro Estrutural 45° (±1°)',
      description: 'Chanfro de preparação de solda usinado em chapa de aço.',
      nominal: 45,
      toleranceLower: -1,
      toleranceUpper: 1,
      baseDeviation: 0,
      lengthMm: 50,
      defect: { type: 'none', amplitude: 0 },
    },
    {
      id: 'protractor-bend-122',
      name: 'Chapa Dobrada 122° (±1°)',
      description: 'Suporte dobrado em prensa com retorno elástico (springback) de +2°.',
      nominal: 122,
      toleranceLower: -1,
      toleranceUpper: 1,
      baseDeviation: 2,
      lengthMm: 80,
      defect: { type: 'none', amplitude: 0 },
    },
  ],

  'bevel-protractor': [
    {
      id: 'bevel-dovetail-60',
      name: 'Guia Rabo-de-Andorinha 60° 00\' (±10\')',
      description: 'Guia prismática fresada com tolerância angular estreita para carro transversal.',
      nominal: 60,
      toleranceLower: -10 / 60,
      toleranceUpper: 10 / 60,
      baseDeviation: 5 / 60,
      lengthMm: 60,
      defect: { type: 'none', amplitude: 0 },
    },
    {
      id: 'bevel-prism-37-30',
      name: 'Prisma de Precisão 37° 30\' (±5\')',
      description: 'Bloco prismático retificado apresentando erro angular fora da tolerância.',
      nominal: 37.5,
      toleranceLower: -5 / 60,
      toleranceUpper: 5 / 60,
      baseDeviation: -15 / 60,
      lengthMm: 50,
      defect: { type: 'none', amplitude: 0 },
    },
  ],

  'spirit-level': [
    {
      id: 'level-lathe-bed',
      name: 'Barramento de Torno CNC (0,00 ±0,04 mm/m)',
      description: 'Verificação longitudinal de nivelamento de barramento após instalação.',
      nominal: 0.0,
      toleranceLower: -0.04,
      toleranceUpper: 0.04,
      baseDeviation: 0.02,
      lengthMm: 1000,
      defect: { type: 'none', amplitude: 0 },
    },
    {
      id: 'level-granite-table',
      name: 'Desempeno Desnivelado (0,00 ±0,04 mm/m)',
      description: 'Mesa de inspeção com pé nivelador desalinhado em +0,12 mm/m.',
      nominal: 0.0,
      toleranceLower: -0.04,
      toleranceUpper: 0.04,
      baseDeviation: 0.12,
      lengthMm: 1000,
      defect: { type: 'none', amplitude: 0 },
    },
  ],

  'digital-inclinometer': [
    {
      id: 'inclin-ramp-5deg',
      name: 'Rampa de Alimentação 5,00° (±0,20°)',
      description: 'Calha gravitacional de peças usinadas ajustada dentro da inclinação nominal.',
      nominal: 5.0,
      toleranceLower: -0.2,
      toleranceUpper: 0.2,
      baseDeviation: 0.05,
      lengthMm: 500,
      defect: { type: 'none', amplitude: 0 },
    },
    {
      id: 'inclin-chute-12deg',
      name: 'Mesa Inclinada 12,50° (±0,15°)',
      description: 'Dispositivo angular de fresamento com erro de regulagem de +0,35°.',
      nominal: 12.5,
      toleranceLower: -0.15,
      toleranceUpper: 0.15,
      baseDeviation: 0.35,
      lengthMm: 400,
      defect: { type: 'none', amplitude: 0 },
    },
  ],
};

function cloneWorkpiece(wp: VirtualWorkpiece): VirtualWorkpiece {
  return {
    ...wp,
    defect: { ...wp.defect },
  };
}

/**
 * Returns a fresh copy of the default virtual workpiece for an instrument and optional variant.
 * Automatically adapts to variant range (e.g. internal micrometer 25-50 mm).
 */
export function createDefaultWorkpiece(
  instrumentId: InstrumentId,
  variantId?: string
): VirtualWorkpiece {
  const presets = WORKPIECE_PRESETS[instrumentId];
  const variant = getInstrumentVariant(instrumentId, variantId);

  // Pick the first preset whose nominal falls cleanly within the chosen variant's measuring range.
  const matching = presets.find(
    (wp) => wp.nominal >= variant.min && wp.nominal <= variant.max
  );
  if (matching) {
    return cloneWorkpiece(matching);
  }

  // Fallback: clone first preset and re-center its nominal inside the variant range.
  const fallback = cloneWorkpiece(presets[0]);
  const midpoint = (variant.min + variant.max) / 2;
  fallback.nominal = Number(midpoint.toFixed(3));
  return fallback;
}

function getDefectLabel(type: DefectType): string {
  switch (type) {
    case 'none':
      return 'Geometria ideal (sem defeito ativo)';
    case 'ovality':
      return 'Ovalização';
    case 'taper':
      return 'Conicidade';
    case 'flatness':
      return 'Erro de planicidade';
    case 'runout':
      return 'Batimento radial (TIR)';
    case 'roughness':
      return 'Variação de rugosidade (Ra)';
  }
}

/**
 * Evaluates the instantaneous physical dimension of a virtual workpiece
 * at a given rotation angle (deg) and axial/linear position (mm).
 */
export function evaluateWorkpieceDimension(
  workpiece: VirtualWorkpiece,
  angleDeg: number,
  positionMm: number
): WorkpieceEvaluation {
  const safeAngle = Number.isFinite(angleDeg) ? angleDeg : 0;
  const safeLength = workpiece.lengthMm > 0 && Number.isFinite(workpiece.lengthMm)
    ? workpiece.lengthMm
    : 50;
  const safePos = Number.isFinite(positionMm) ? positionMm : safeLength / 2;
  const normalizedPos = clamp(safePos / safeLength, 0, 1);
  const rad = (safeAngle * Math.PI) / 180;
  const amplitude =
    Number.isFinite(workpiece.defect.amplitude) && workpiece.defect.amplitude > 0
      ? workpiece.defect.amplitude
      : 0;

  let defectContribution = 0;

  switch (workpiece.defect.type) {
    case 'none':
      defectContribution = 0;
      break;
    case 'ovality':
      // Peaks at 0°/180°, troughs at 90°/270°; peak-to-valley equals amplitude.
      defectContribution = (amplitude / 2) * Math.cos(2 * rad);
      break;
    case 'taper':
      // Linear axial variation from -amplitude/2 at z=0 to +amplitude/2 at z=lengthMm.
      defectContribution = amplitude * (normalizedPos - 0.5);
      break;
    case 'flatness':
      // Multi-harmonic waviness pre-normalized so peak-to-valley equals amplitude.
      defectContribution = amplitude * normalizedFlatness(normalizedPos);
      break;
    case 'runout':
      // Eccentric sinusoidal runout across full 360° rotation; TIR equals amplitude.
      defectContribution = (amplitude / 2) * Math.sin(rad);
      break;
    case 'roughness':
      // Subtle position-dependent surface roughness variation around base Ra.
      defectContribution = amplitude * normalizedRoughness(normalizedPos);
      break;
  }

  const baseValue = workpiece.nominal + workpiece.baseDeviation;
  const rawEffective = baseValue + defectContribution;
  const effectiveValue =
    workpiece.defect.type === 'roughness' ? Math.max(0.01, rawEffective) : rawEffective;
  const deviationFromNominal = effectiveValue - workpiece.nominal;

  const lowerLimit = workpiece.nominal + workpiece.toleranceLower;
  const upperLimit = workpiece.nominal + workpiece.toleranceUpper;
  const epsilon = 1e-9;
  const isWithinTolerance =
    effectiveValue >= lowerLimit - epsilon && effectiveValue <= upperLimit + epsilon;

  const signedContrib =
    defectContribution >= 0
      ? `+${formatBrazilianNumber(defectContribution, 4)}`
      : formatBrazilianNumber(defectContribution, 4);

  const defectSummary =
    workpiece.defect.type === 'none' || amplitude === 0
      ? getDefectLabel('none')
      : `${getDefectLabel(workpiece.defect.type)}: amplitude ${formatBrazilianNumber(amplitude, 3)} (efeito local ${signedContrib})`;

  return {
    effectiveValue,
    deviationFromNominal,
    isWithinTolerance,
    defectContribution,
    defectSummary,
  };
}

/**
 * Computes the true peak-to-valley variation (TIR / amplitude) across
 * angle and axial position for a virtual workpiece.
 */
export function computeWorkpieceTir(workpiece: VirtualWorkpiece): number {
  const { type, amplitude } = workpiece.defect;
  if (type === 'none' || !Number.isFinite(amplitude) || amplitude <= 0) {
    return 0;
  }

  const length = workpiece.lengthMm > 0 ? workpiece.lengthMm : 50;
  let minVal = Number.POSITIVE_INFINITY;
  let maxVal = Number.NEGATIVE_INFINITY;

  if (type === 'ovality' || type === 'runout') {
    // Sample every 1 degree to capture exact extrema (0°, 90°, 180°, 270°).
    for (let deg = 0; deg < 360; deg += 1) {
      const val = evaluateWorkpieceDimension(workpiece, deg, length / 2).effectiveValue;
      if (val < minVal) minVal = val;
      if (val > maxVal) maxVal = val;
    }
  } else {
    // Taper, flatness, and roughness depend on linear/axial position.
    const steps = 400;
    for (let i = 0; i <= steps; i += 1) {
      const pos = (i / steps) * length;
      const val = evaluateWorkpieceDimension(workpiece, 0, pos).effectiveValue;
      if (val < minVal) minVal = val;
      if (val > maxVal) maxVal = val;
    }
  }

  const tir = maxVal - minVal;
  return Number(Math.max(0, tir).toFixed(6));
}

/**
 * Determines whether the entire workpiece geometry (nominal + baseDeviation + worst-case defect)
 * stays inside [nominal + toleranceLower, nominal + toleranceUpper].
 */
export function isWorkpieceConforming(workpiece: VirtualWorkpiece): boolean {
  const amplitude =
    workpiece.defect.type === 'none' || !Number.isFinite(workpiece.defect.amplitude)
      ? 0
      : Math.max(0, workpiece.defect.amplitude);

  const baseValue = workpiece.nominal + workpiece.baseDeviation;
  const rawMin = baseValue - amplitude / 2;
  const rawMax = baseValue + amplitude / 2;

  const minEffective = workpiece.defect.type === 'roughness' ? Math.max(0.01, rawMin) : rawMin;
  const maxEffective = workpiece.defect.type === 'roughness' ? Math.max(0.01, rawMax) : rawMax;

  const lowerLimit = workpiece.nominal + workpiece.toleranceLower;
  const upperLimit = workpiece.nominal + workpiece.toleranceUpper;
  const epsilon = 1e-9;

  return minEffective >= lowerLimit - epsilon && maxEffective <= upperLimit + epsilon;
}
