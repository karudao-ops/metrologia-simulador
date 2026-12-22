/**
 * Pure domain engine for MetroLab Progressive Learning Tracks (Trilhas de Aprendizagem).
 * Zero React/DOM/Firebase dependencies — 100% unit-testable with Vitest.
 */

import type { DimensioUserRole, SubscriptionPlan } from './auth';
import { generateExercise } from './exercises';
import { isSubscriptionActive } from './plans';
import type { DifficultyLevel, ExercisePrompt, InstrumentId } from './types';

export type TrackId =
  | 'dimensional-basica'
  | 'micrometria-precisao'
  | 'controle-geometrico'
  | 'angular-nivelamento';

export const TRACK_PASSING_SCORE = 70;
export const TRACK_STEP_QUESTION_COUNT = 5;
export const TRACK_PROGRESS_STORAGE_KEY = 'metrolab_track_progress_v1';

export interface TrackStepSpec {
  id: string;
  index: number;
  title: string;
  subtitle: string;
  instrumentId: InstrumentId;
  variantId: string;
  /** Optional secondary variant mixed into the 5-question battery (e.g. ruler + tape). */
  secondaryVariantId?: string;
  difficulty: DifficultyLevel;
  focusTag: string;
  questionCount: number;
}

export interface LearningTrackSpec {
  id: TrackId;
  code: string;
  title: string;
  shortTitle: string;
  description: string;
  workloadHours: number;
  isFree: boolean;
  badgeLabel: string;
  instrumentsSummary: string[];
  steps: TrackStepSpec[];
}

export interface CompletedTrackStep {
  trackId: TrackId;
  stepIndex: number;
  bestScore: number; // 0–100
  correctCount: number;
  totalQuestions: number;
  passed: boolean;
  completedAt: string;
}

export interface TrackProgressSummary {
  trackId: TrackId;
  totalSteps: number;
  completedCount: number;
  passedCount: number;
  percentComplete: number;
  averageScore: number;
  isCompleted: boolean;
  nextStepIndex: number | null;
  steps: Array<{
    step: TrackStepSpec;
    record: CompletedTrackStep | null;
    unlocked: boolean;
    passed: boolean;
  }>;
}

export interface UserSubscriptionContext {
  plan?: SubscriptionPlan | null;
  planExpiresAt?: string | null;
  unlockedTrackIds?: readonly string[] | null;
  role?: DimensioUserRole | null;
}

export const LEARNING_TRACKS: readonly LearningTrackSpec[] = [
  {
    id: 'dimensional-basica',
    code: 'TR-01',
    title: 'Metrologia Dimensional Básica',
    shortTitle: 'Dimensional Básica',
    description:
      'Domine leitura direta em régua e trena, leitura de nônio centesimal (0,05 mm e 0,02 mm), eliminação de paralaxe e medição em peça virtual.',
    workloadHours: 8,
    isFree: true,
    badgeLabel: 'Gratuita',
    instrumentsSummary: [
      'Régua de Aço 0,5 mm',
      'Trena Metálica 1 mm',
      'Paquímetro Analógico 0,05 mm',
      'Paquímetro Analógico 0,02 mm',
      'Paquímetro Digital 0,01 mm',
    ],
    steps: [
      {
        id: 'dim-0',
        index: 0,
        title: 'Leitura Direta (Régua e Trena)',
        subtitle: 'Interpretação de divisões de 0,5 mm e 1 mm em régua de aço e trena metálica.',
        instrumentId: 'ruler-tape',
        variantId: 'steel-ruler-05',
        secondaryVariantId: 'tape-measure-1',
        difficulty: 'beginner',
        focusTag: 'Escala direta',
        questionCount: TRACK_STEP_QUESTION_COUNT,
      },
      {
        id: 'dim-1',
        index: 1,
        title: 'Paquímetro — Nônio 0,05 mm',
        subtitle: 'Leitura de escala fixa e coincidência no nônio de 20 divisões.',
        instrumentId: 'caliper',
        variantId: 'analog-005',
        difficulty: 'beginner',
        focusTag: 'Nônio 0,05 mm',
        questionCount: TRACK_STEP_QUESTION_COUNT,
      },
      {
        id: 'dim-2',
        index: 2,
        title: 'Paquímetro — Nônio 0,02 mm',
        subtitle: 'Precisão estendida em nônio de 50 divisões com apoio da lupa óptica.',
        instrumentId: 'caliper',
        variantId: 'analog-002',
        difficulty: 'intermediate',
        focusTag: 'Nônio 0,02 mm',
        questionCount: TRACK_STEP_QUESTION_COUNT,
      },
      {
        id: 'dim-3',
        index: 3,
        title: 'Correção de Erro de Paralaxe',
        subtitle: 'Alinhamento ortogonal do olhar antes de validar a coincidência do nônio.',
        instrumentId: 'caliper',
        variantId: 'analog-005',
        difficulty: 'intermediate',
        focusTag: 'Paralaxe',
        questionCount: TRACK_STEP_QUESTION_COUNT,
      },
      {
        id: 'dim-4',
        index: 4,
        title: 'Avaliação Final com Peça Virtual',
        subtitle: 'Inspeção dimensional completa com julgamento de tolerância Passa/Não-Passa.',
        instrumentId: 'caliper',
        variantId: 'digital',
        secondaryVariantId: 'analog-002',
        difficulty: 'advanced',
        focusTag: 'Peça Virtual',
        questionCount: TRACK_STEP_QUESTION_COUNT,
      },
    ],
  },
  {
    id: 'micrometria-precisao',
    code: 'TR-02',
    title: 'Micrometria de Precisão',
    shortTitle: 'Micrometria',
    description:
      'Aperfeiçoe a leitura centesimal e milesimal em bainha, tambor e nônio, incluindo escala invertida de profundidade e detecção de conicidade.',
    workloadHours: 10,
    isFree: false,
    badgeLabel: 'Plus',
    instrumentsSummary: [
      'Micrômetro Externo 0,01 mm',
      'Micrômetro Externo c/ Nônio 0,001 mm',
      'Micrômetro Interno 25–50 mm',
      'Micrômetro de Profundidade (Escala Invertida)',
    ],
    steps: [
      {
        id: 'mic-0',
        index: 0,
        title: 'Tambor e Bainha 0,50 mm',
        subtitle: 'Identificação correta do meio-milímetro inferior e soma dos centésimos no tambor.',
        instrumentId: 'micrometer',
        variantId: 'external-analog-001',
        difficulty: 'beginner',
        focusTag: 'Bainha 0,50 mm',
        questionCount: TRACK_STEP_QUESTION_COUNT,
      },
      {
        id: 'mic-1',
        index: 1,
        title: 'Resolução Milesimal 0,001 mm',
        subtitle: 'Leitura do nônio longitudinal na bainha somado ao tambor de 50 divisões.',
        instrumentId: 'micrometer',
        variantId: 'external-vernier-0001',
        difficulty: 'intermediate',
        focusTag: 'Milesimal 0,001 mm',
        questionCount: TRACK_STEP_QUESTION_COUNT,
      },
      {
        id: 'mic-2',
        index: 2,
        title: 'Escala Invertida (Profundidade)',
        subtitle: 'Leitura crescente da direita para a esquerda sob o tambor oculto.',
        instrumentId: 'micrometer',
        variantId: 'depth-analog-001',
        difficulty: 'intermediate',
        focusTag: 'Escala Invertida',
        questionCount: TRACK_STEP_QUESTION_COUNT,
      },
      {
        id: 'mic-3',
        index: 3,
        title: 'Medição Interna (25–50 mm)',
        subtitle: 'Acoplamento em furos com soma correta da faixa base do instrumento.',
        instrumentId: 'micrometer',
        variantId: 'internal-analog-001',
        difficulty: 'intermediate',
        focusTag: 'Medição Interna',
        questionCount: TRACK_STEP_QUESTION_COUNT,
      },
      {
        id: 'mic-4',
        index: 4,
        title: 'Avaliação com Defeito de Conicidade',
        subtitle: 'Inspeção de eixo com variação axial de diâmetro e conformidade dimensional.',
        instrumentId: 'micrometer',
        variantId: 'external-analog-001',
        secondaryVariantId: 'external-vernier-0001',
        difficulty: 'advanced',
        focusTag: 'Conicidade',
        questionCount: TRACK_STEP_QUESTION_COUNT,
      },
    ],
  },
  {
    id: 'controle-geometrico',
    code: 'TR-03',
    title: 'Controle Geométrico e Superficial',
    shortTitle: 'Controle Geométrico',
    description:
      'Execute medições comparativas de batimento radial (TIR), correção de erro de cosseno, ponto de inversão no súbito e avaliação de rugosidade Ra/Rz.',
    workloadHours: 12,
    isFree: false,
    badgeLabel: 'Plus',
    instrumentsSummary: [
      'Relógio Comparador Analógico 0,01 mm',
      'Relógio Comparador Digital 0,001 mm',
      'Relógio Apalpador (Erro de Cosseno)',
      'Súbito Interno de Dois Pontos',
      'Rugosímetro Portátil Ra / Rz (ISO 1302)',
    ],
    steps: [
      {
        id: 'geo-0',
        index: 0,
        title: 'Relógio Comparador e Contador de Voltas',
        subtitle: 'Combinação precisa do ponteiro menor (mm) com o ponteiro principal (0,01 mm).',
        instrumentId: 'dial-indicator',
        variantId: 'analog-001',
        difficulty: 'beginner',
        focusTag: 'Contador de Voltas',
        questionCount: TRACK_STEP_QUESTION_COUNT,
      },
      {
        id: 'geo-1',
        index: 1,
        title: 'Relógio Apalpador e Erro de Cosseno',
        subtitle: 'Alinhamento da ponta apalpadora para eliminar ampliação por ângulo θ.',
        instrumentId: 'dial-test-indicator',
        variantId: 'analog-001',
        difficulty: 'intermediate',
        focusTag: 'Erro de Cosseno',
        questionCount: TRACK_STEP_QUESTION_COUNT,
      },
      {
        id: 'geo-2',
        index: 2,
        title: 'Ponto de Inversão no Súbito Interno',
        subtitle: 'Balanço axial para capturar o diâmetro mínimo real em furos de precisão.',
        instrumentId: 'bore-gauge',
        variantId: 'dial-001',
        difficulty: 'intermediate',
        focusTag: 'Ponto de Inversão',
        questionCount: TRACK_STEP_QUESTION_COUNT,
      },
      {
        id: 'geo-3',
        index: 3,
        title: 'Rugosidade Superficial ISO 1302 (Ra / Rz)',
        subtitle: 'Leitura de parâmetros microgeométricos, cutoff e classes de acabamento N4–N10.',
        instrumentId: 'roughness-tester',
        variantId: 'standard-ra-rz',
        difficulty: 'intermediate',
        focusTag: 'ISO 1302',
        questionCount: TRACK_STEP_QUESTION_COUNT,
      },
      {
        id: 'geo-4',
        index: 4,
        title: 'Avaliação de Batimento Radial (TIR)',
        subtitle: 'Inspeção de giro completo em relógio comparador digital com tolerância Passa/Não-Passa.',
        instrumentId: 'dial-indicator',
        variantId: 'digital-0001',
        secondaryVariantId: 'analog-001',
        difficulty: 'advanced',
        focusTag: 'Batimento TIR',
        questionCount: TRACK_STEP_QUESTION_COUNT,
      },
    ],
  },
  {
    id: 'angular-nivelamento',
    code: 'TR-04',
    title: 'Metrologia Angular e Nivelamento',
    shortTitle: 'Angular e Nível',
    description:
      'Domine o nônio circular de 5 minutos, conversões GMS ↔ decimal e nivelamento de precisão em mm/m e porcentagem de inclinação.',
    workloadHours: 8,
    isFree: false,
    badgeLabel: 'Plus',
    instrumentsSummary: [
      'Transferidor de Graus 1°',
      'Goniômetro Universal (Nônio 5\')',
      'Goniômetro Digital 0,05° / 0,01°',
      'Nível de Bolha Graduada 0,02 mm/m',
      'Inclinômetro Digital (° / mm/m / %)',
    ],
    steps: [
      {
        id: 'ang-0',
        index: 0,
        title: 'Transferidor e Nônio Circular 5\'',
        subtitle: 'Leitura angular em graus e minutos acompanhando o sentido do zero do nônio.',
        instrumentId: 'bevel-protractor',
        variantId: 'analog-5min',
        secondaryVariantId: 'analog-5min',
        difficulty: 'beginner',
        focusTag: 'Nônio 5\'',
        questionCount: TRACK_STEP_QUESTION_COUNT,
      },
      {
        id: 'ang-1',
        index: 1,
        title: 'Conversão GMS e Graus Decimais',
        subtitle: 'Interpretação de ângulos em formato decimal e graus/minutos/segundos no goniômetro digital.',
        instrumentId: 'bevel-protractor',
        variantId: 'digital-005',
        difficulty: 'intermediate',
        focusTag: 'GMS / Decimal',
        questionCount: TRACK_STEP_QUESTION_COUNT,
      },
      {
        id: 'ang-2',
        index: 2,
        title: 'Cálculo de Desnível em mm/m',
        subtitle: 'Leitura de deslocamento da bolha graduada de 0,02 mm/m em desempenos e guias.',
        instrumentId: 'spirit-level',
        variantId: 'precision-002',
        difficulty: 'intermediate',
        focusTag: 'Desnível mm/m',
        questionCount: TRACK_STEP_QUESTION_COUNT,
      },
      {
        id: 'ang-3',
        index: 3,
        title: 'Avaliação Integrada Angular e Inclinação',
        subtitle: 'Verificação combinada de ângulo e inclinação em graus, mm/m e porcentagem.',
        instrumentId: 'digital-inclinometer',
        variantId: 'digital-005',
        difficulty: 'advanced',
        focusTag: 'Avaliação Integrada',
        questionCount: TRACK_STEP_QUESTION_COUNT,
      },
    ],
  },
];

export function getLearningTrack(trackId: TrackId): LearningTrackSpec {
  const found = LEARNING_TRACKS.find((t) => t.id === trackId);
  if (!found) {
    throw new Error(`Trilha desconhecida: ${trackId}`);
  }
  return found;
}

export function isValidTrackId(value: unknown): value is TrackId {
  return (
    value === 'dimensional-basica' ||
    value === 'micrometria-precisao' ||
    value === 'controle-geometrico' ||
    value === 'angular-nivelamento'
  );
}

/**
 * Deterministic 32-bit FNV-1a hash used to bind each student's track step seed to
 * `trackId + stepIndex + userId` (preventing identical answers across students).
 */
export function hashStringToUint32(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * Compute deterministic numeric seed for a given track step and student.
 */
export function computeTrackStepSeed(
  trackId: TrackId,
  stepIndex: number,
  userId: string,
  questionIndex = 0
): number {
  const cleanUser = userId.trim() || 'guest-local';
  const raw = hashStringToUint32(`metrolab:track:${trackId}:step:${stepIndex}:user:${cleanUser}:q:${questionIndex}`);
  return raw === 0 ? 1 : raw;
}

/**
 * Generate the deterministic 5-question exercise battery for a track step.
 */
export function buildTrackStepExercises(
  trackId: TrackId,
  stepIndex: number,
  userId: string
): ExercisePrompt[] {
  const track = getLearningTrack(trackId);
  const step = track.steps[stepIndex];
  if (!step) {
    return [];
  }

  const exercises: ExercisePrompt[] = [];
  for (let q = 0; q < step.questionCount; q += 1) {
    const seed = computeTrackStepSeed(trackId, stepIndex, userId, q);
    // Mix secondary variant cleanly on odd questions when configured (e.g., ruler + tape)
    const variantId =
      step.secondaryVariantId && q % 2 === 1 ? step.secondaryVariantId : step.variantId;
    const prompt = generateExercise(step.instrumentId, step.difficulty, {
      variantId,
      seed,
    });
    exercises.push({
      ...prompt,
      id: `track-${trackId}-s${stepIndex}-q${q}-${seed}`,
      title: `${track.code} • Etapa ${stepIndex + 1}: ${step.title}`,
    });
  }
  return exercises;
}

/**
 * Freemium access check for a learning track.
 * - Track 1 (`dimensional-basica`) is always free.
 * - Tracks 2, 3 and 4 require `plan === 'student_plus' | 'institution'`, individual unlock,
 *   or teacher/admin role.
 */
export function canAccessTrack(
  userSubscription: UserSubscriptionContext | null | undefined,
  trackId: TrackId,
  nowMs: number = Date.now()
): boolean {
  const track = getLearningTrack(trackId);
  if (track.isFree) return true;
  if (!userSubscription) return false;

  if (userSubscription.role === 'admin' || userSubscription.role === 'teacher') {
    return true;
  }
  if (
    isSubscriptionActive(
      {
        plan: userSubscription.plan,
        planExpiresAt: userSubscription.planExpiresAt,
      },
      nowMs
    )
  ) {
    return true;
  }
  if (
    Array.isArray(userSubscription.unlockedTrackIds) &&
    userSubscription.unlockedTrackIds.includes(trackId)
  ) {
    return true;
  }
  return false;
}

/**
 * Compute normalized progress and step unlock states for a track.
 * Step 0 is always unlocked (when the track itself is accessible); step N unlocks
 * once step N-1 is passed (>= 70%).
 */
export function computeTrackProgress(
  trackId: TrackId,
  completedSteps: readonly CompletedTrackStep[]
): TrackProgressSummary {
  const track = getLearningTrack(trackId);
  const byStep = new Map<number, CompletedTrackStep>();

  for (const rec of completedSteps) {
    if (rec.trackId !== trackId) continue;
    const prev = byStep.get(rec.stepIndex);
    if (!prev || rec.bestScore > prev.bestScore) {
      byStep.set(rec.stepIndex, {
        ...rec,
        passed: rec.bestScore >= TRACK_PASSING_SCORE,
      });
    }
  }

  let passedCount = 0;
  let completedCount = 0;
  let scoreSum = 0;
  let nextStepIndex: number | null = null;

  const steps = track.steps.map((step, idx) => {
    const record = byStep.get(idx) ?? null;
    const passed = Boolean(record && record.bestScore >= TRACK_PASSING_SCORE);
    const prevPassed =
      idx === 0 || Boolean(byStep.get(idx - 1) && (byStep.get(idx - 1)?.bestScore ?? 0) >= TRACK_PASSING_SCORE);
    const unlocked = idx === 0 || prevPassed || passed;

    if (record) {
      completedCount += 1;
      scoreSum += record.bestScore;
    }
    if (passed) {
      passedCount += 1;
    } else if (nextStepIndex === null && unlocked) {
      nextStepIndex = idx;
    }

    return {
      step,
      record,
      unlocked,
      passed,
    };
  });

  const totalSteps = track.steps.length;
  const percentComplete = totalSteps > 0 ? Math.round((passedCount / totalSteps) * 100) : 0;
  const isCompleted = totalSteps > 0 && passedCount === totalSteps;
  const averageScore =
    passedCount > 0
      ? Number(
          (
            steps.reduce((acc, s) => acc + (s.passed && s.record ? s.record.bestScore : 0), 0) /
            passedCount
          ).toFixed(1)
        )
      : completedCount > 0
        ? Number((scoreSum / completedCount).toFixed(1))
        : 0;

  return {
    trackId,
    totalSteps,
    completedCount,
    passedCount,
    percentComplete,
    averageScore,
    isCompleted,
    nextStepIndex,
    steps,
  };
}

/**
 * A track is eligible for digital certificate issuance when 100% of its steps are passed
 * and the overall average score is >= 70%.
 */
export function isTrackEligibleForCertificate(progress: TrackProgressSummary): boolean {
  return (
    progress.isCompleted &&
    progress.passedCount === progress.totalSteps &&
    progress.totalSteps > 0 &&
    progress.averageScore >= TRACK_PASSING_SCORE
  );
}

/**
 * Evaluate a finished 5-question battery for a track step.
 */
export function evaluateTrackStepAttempt(
  trackId: TrackId,
  stepIndex: number,
  correctCount: number,
  totalQuestions: number,
  completedAt = new Date().toISOString()
): CompletedTrackStep {
  const safeTotal = Math.max(1, totalQuestions);
  const safeCorrect = Math.max(0, Math.min(safeTotal, correctCount));
  const bestScore = Math.round((safeCorrect / safeTotal) * 100);
  return {
    trackId,
    stepIndex,
    bestScore,
    correctCount: safeCorrect,
    totalQuestions: safeTotal,
    passed: bestScore >= TRACK_PASSING_SCORE,
    completedAt,
  };
}

/**
 * Resilient localStorage loader for completed track steps.
 */
export function loadLocalTrackSteps(userId?: string | null): CompletedTrackStep[] {
  if (typeof window === 'undefined') return [];
  const key = userId ? `${TRACK_PROGRESS_STORAGE_KEY}:${userId}` : TRACK_PROGRESS_STORAGE_KEY;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is CompletedTrackStep => {
      if (!item || typeof item !== 'object') return false;
      const r = item as Record<string, unknown>;
      return (
        isValidTrackId(r.trackId) &&
        typeof r.stepIndex === 'number' &&
        Number.isInteger(r.stepIndex) &&
        r.stepIndex >= 0 &&
        typeof r.bestScore === 'number' &&
        Number.isFinite(r.bestScore)
      );
    });
  } catch {
    return [];
  }
}

/**
 * Merge and persist a completed track step record in localStorage (keeping the highest score).
 */
export function saveLocalTrackStep(
  stepResult: CompletedTrackStep,
  userId?: string | null
): CompletedTrackStep[] {
  const existing = loadLocalTrackSteps(userId);
  const next = [...existing];
  const idx = next.findIndex(
    (s) => s.trackId === stepResult.trackId && s.stepIndex === stepResult.stepIndex
  );
  if (idx >= 0) {
    if (stepResult.bestScore >= next[idx].bestScore) {
      next[idx] = stepResult;
    }
  } else {
    next.push(stepResult);
  }

  if (typeof window !== 'undefined') {
    const key = userId ? `${TRACK_PROGRESS_STORAGE_KEY}:${userId}` : TRACK_PROGRESS_STORAGE_KEY;
    try {
      window.localStorage.setItem(key, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }
  return next;
}
