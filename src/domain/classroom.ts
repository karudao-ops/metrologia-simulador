import { getInstrumentCatalogEntry } from './catalog';
import { createSeededRng, generateExercise } from './exercises';
import type {
  DifficultyLevel,
  EvaluationResult,
  ExercisePrompt,
  InstrumentId,
} from './types';

export type DimensioModule = 'technical_drawing' | 'metrology';

export type DiagnosticTag =
  | 'none'
  | 'parallax'
  | 'sleeve_050'
  | 'turn_counter'
  | 'cosine_error'
  | 'sign_inversion'
  | 'vernier_alignment'
  | 'out_of_range'
  | 'other';

export interface DimensioClass {
  id: string;
  name: string;
  institution: string;
  inviteCode: string;
  teacherId: string;
  studentIds: string[];
  modules: DimensioModule[];
  active: boolean;
  createdAt: string;
}

export interface MetrologyAssignment {
  id: string;
  module: 'metrology';
  classId: string;
  teacherId: string;
  title: string;
  seed: number;
  instrumentIds: InstrumentId[];
  difficulty: DifficultyLevel;
  allowLoupe: boolean;
  questionCount: number;
  dueDate: string;
  createdAt?: string;
}

export interface MetrologyAttempt {
  id: string;
  module: 'metrology';
  classId: string;
  assignmentId: string;
  studentId: string;
  studentName: string;
  instrumentId: InstrumentId;
  variantId: string;
  expectedValue: number;
  submittedValue: number;
  isCorrect: boolean;
  diagnosticTag: DiagnosticTag;
  timeSpentMs: number;
  timestamp: string;
  score?: number;
}

export interface CriticalInstrumentRanking {
  instrumentId: InstrumentId;
  instrumentName: string;
  attempts: number;
  errors: number;
  errorRatePercent: number;
  accuracyPercent: number;
  averageScore: number;
}

export interface StudentClassSummary {
  studentId: string;
  studentName: string;
  attempts: number;
  correctAttempts: number;
  accuracyPercent: number;
  averageScore: number;
  averageTimeSpentMs: number;
  completedAssignmentIds: string[];
  topDiagnosticError: DiagnosticTag;
  lastTimestamp: string;
}

export interface ClassMetrics {
  totalAttempts: number;
  correctAttempts: number;
  accuracyPercent: number;
  averageScore: number;
  completedDeliveries: number;
  averageTimeSpentMs: number;
  criticalInstruments: CriticalInstrumentRanking[];
  byStudent: StudentClassSummary[];
}

export interface DiagnosticErrorAggregate {
  tag: Exclude<DiagnosticTag, 'none'>;
  label: string;
  count: number;
  percentageOfErrors: number;
  pedagogicalAction: string;
}

export const DIAGNOSTIC_TAG_METADATA: Record<
  DiagnosticTag,
  { label: string; action: string }
> = {
  none: {
    label: 'Sem erro conceitual',
    action: 'Manter evolução para níveis de maior resolução ou defeitos geométricos.',
  },
  parallax: {
    label: 'Erro de Paralaxe',
    action: 'Reforçar alinhamento perpendicular de visada (0°) antes da leitura em escalas analógicas.',
  },
  sleeve_050: {
    label: 'Meio Milímetro na Bainha (0,50 mm)',
    action: 'Praticar identificação da graduação inferior de 0,50 mm na bainha do micrômetro antes de somar o tambor.',
  },
  turn_counter: {
    label: 'Contador de Voltas (Relógio)',
    action: 'Treinar leitura sequencial: primeiro o ponteiro menor de voltas inteiras (mm), depois os centésimos.',
  },
  cosine_error: {
    label: 'Erro de Cosseno (Apalpador)',
    action: 'Demonstrar o efeito de 1/cos(θ) e exigir paralelismo da ponta apalpadora à superfície medida.',
  },
  sign_inversion: {
    label: 'Inversão de Sinal (+/−)',
    action: 'Revisar sentido positivo/negativo em instrumentos balanceados, relógio apalpador e nível de bolha.',
  },
  vernier_alignment: {
    label: 'Coincidência do Nônio',
    action: 'Utilizar a Lupa Óptica no modo Autoaprendizagem para comparar traços adjacentes ao traço coincidente.',
  },
  out_of_range: {
    label: 'Leitura Fora da Faixa Nominal',
    action: 'Revisar capacidade nominal [mín, máx] e unidades do instrumento selecionado.',
  },
  other: {
    label: 'Desvio Geral de Leitura',
    action: 'Revisar decomposição passo a passo da escala fixa e resolução do instrumento.',
  },
};

const INVITE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/**
 * Generate a human-readable uppercase invite code compatible with DIMENSIO classes.
 */
export function generateInviteCode(seed?: number): string {
  const rng = createSeededRng(
    seed ?? ((Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0)
  );
  let body = '';
  for (let i = 0; i < 6; i += 1) {
    const idx = Math.floor(rng() * INVITE_ALPHABET.length);
    body += INVITE_ALPHABET[idx];
  }
  return `DIM-${body}`;
}

export function normalizeInviteCode(code: string): string {
  return code.trim().toUpperCase().replace(/\s+/g, '');
}

/**
 * Create a new DimensioClass object with the `metrology` module enabled by default.
 */
export function createDimensioClassDraft(input: {
  id: string;
  name: string;
  institution: string;
  teacherId: string;
  inviteCode?: string;
  modules?: DimensioModule[];
  createdAt?: string;
}): DimensioClass {
  const modulesSet = new Set<DimensioModule>(input.modules ?? ['metrology']);
  modulesSet.add('metrology');

  return {
    id: input.id.trim(),
    name: input.name.trim(),
    institution: input.institution.trim() || 'SENAI / DIMENSIO',
    inviteCode: normalizeInviteCode(input.inviteCode || generateInviteCode()),
    teacherId: input.teacherId.trim(),
    studentIds: [],
    modules: Array.from(modulesSet),
    active: true,
    createdAt: input.createdAt ?? new Date().toISOString(),
  };
}

/**
 * Deterministic 32-bit FNV-1a hash combining assignmentId, base seed, and question index.
 * Ensures every student opening `?assignmentId=XYZ` receives the exact same reproducible list.
 */
export function deriveAssignmentQuestionSeed(
  assignmentId: string,
  baseSeed: number,
  questionIndex: number
): number {
  const key = `${assignmentId.trim()}|${Math.trunc(baseSeed)}|${questionIndex}`;
  let hash = 0x811c9dc5;
  for (let i = 0; i < key.length; i += 1) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * Build the complete deterministic exercise list for a MetrologyAssignment using exercises.ts.
 * Enforces `allowLoupe` on every question's initialState.
 */
export function buildAssignmentExercises(
  assignment: MetrologyAssignment
): ExercisePrompt[] {
  const safeCount = Math.max(1, Math.min(30, Math.round(assignment.questionCount || 1)));
  const pool: InstrumentId[] =
    assignment.instrumentIds.length > 0 ? assignment.instrumentIds : ['caliper'];

  const exercises: ExercisePrompt[] = [];
  for (let idx = 0; idx < safeCount; idx += 1) {
    const instrumentId = pool[idx % pool.length];
    const questionSeed = deriveAssignmentQuestionSeed(assignment.id, assignment.seed, idx);
    const prompt = generateExercise(instrumentId, assignment.difficulty, {
      seed: questionSeed,
    });

    exercises.push({
      ...prompt,
      id: `${assignment.id}-q${idx + 1}`,
      title: `${assignment.title} • Questão ${idx + 1}/${safeCount}`,
      initialState: {
        ...prompt.initialState,
        magnifierOpen: assignment.allowLoupe
          ? Boolean(prompt.initialState.magnifierOpen)
          : false,
      },
    });
  }

  return exercises;
}

/**
 * Map an EvaluationResult + instrument context into a canonical DIMENSIO diagnosticTag
 * for teacher analytics and conceptual error charts.
 */
export function classifyDiagnosticTag(
  evaluation: Pick<
    EvaluationResult,
    'isPassed' | 'diagnostics' | 'submittedValue' | 'referenceValue'
  >,
  context?: {
    instrumentId?: InstrumentId;
    parallaxAngleDeg?: number;
    cosineAngleDeg?: number;
  }
): DiagnosticTag {
  if (evaluation.isPassed) {
    return 'none';
  }

  const joined = evaluation.diagnostics.join(' ').toLowerCase();

  if (joined.includes('paralaxe') || (context?.parallaxAngleDeg && Math.abs(context.parallaxAngleDeg) >= 5)) {
    if (joined.includes('paralaxe')) return 'parallax';
  }
  if (joined.includes('0,50 mm') || joined.includes('0.50 mm') || joined.includes('meio milímetro') || joined.includes('bainha')) {
    return 'sleeve_050';
  }
  if (joined.includes('contador de voltas') || joined.includes('volta completa') || joined.includes('1,00 mm')) {
    return 'turn_counter';
  }
  if (joined.includes('cosseno') || (context?.cosineAngleDeg && context.cosineAngleDeg > 0 && joined.includes('haste'))) {
    return 'cosine_error';
  }
  if (
    joined.includes('sinal') ||
    (evaluation.submittedValue !== null &&
      Math.abs(evaluation.referenceValue) > 1e-6 &&
      Math.sign(evaluation.submittedValue) === -Math.sign(evaluation.referenceValue) &&
      Math.abs(Math.abs(evaluation.submittedValue) - Math.abs(evaluation.referenceValue)) <=
        Math.max(Math.abs(evaluation.referenceValue) * 0.15, 0.05))
  ) {
    return 'sign_inversion';
  }
  if (joined.includes('fora da faixa')) {
    return 'out_of_range';
  }
  if (joined.includes('nônio') || joined.includes('coincid')) {
    return 'vernier_alignment';
  }

  if (
    context?.instrumentId === 'micrometer' &&
    evaluation.submittedValue !== null &&
    Math.abs(Math.abs(evaluation.submittedValue - evaluation.referenceValue) - 0.5) <= 0.03
  ) {
    return 'sleeve_050';
  }

  if (
    context?.instrumentId === 'dial-indicator' &&
    evaluation.submittedValue !== null &&
    Math.abs(Math.abs(evaluation.submittedValue - evaluation.referenceValue) - 1.0) <= 0.05
  ) {
    return 'turn_counter';
  }

  return 'other';
}

/**
 * Compute comprehensive class-level metrics:
 * - overall accuracy %, average score (0-100), completed deliveries, average time
 * - critical instruments ranking (sorted by highest error rate)
 * - per-student breakdown table
 */
export function computeClassMetrics(
  attempts: readonly MetrologyAttempt[],
  options?: { assignmentQuestionCountById?: Record<string, number> }
): ClassMetrics {
  const totalAttempts = attempts.length;
  if (totalAttempts === 0) {
    return {
      totalAttempts: 0,
      correctAttempts: 0,
      accuracyPercent: 0,
      averageScore: 0,
      completedDeliveries: 0,
      averageTimeSpentMs: 0,
      criticalInstruments: [],
      byStudent: [],
    };
  }

  let correctAttempts = 0;
  let totalScore = 0;
  let totalTime = 0;

  const instMap = new Map<
    InstrumentId,
    { attempts: number; errors: number; totalScore: number }
  >();

  const studentMap = new Map<
    string,
    {
      studentName: string;
      attempts: number;
      correct: number;
      totalScore: number;
      totalTime: number;
      byAssignmentCount: Map<string, number>;
      errorTags: Map<DiagnosticTag, number>;
      lastTimestamp: string;
    }
  >();

  const deliveryMap = new Map<string, number>();

  for (const att of attempts) {
    const score =
      typeof att.score === 'number' && Number.isFinite(att.score)
        ? Math.max(0, Math.min(100, att.score))
        : att.isCorrect
          ? 100
          : 0;

    if (att.isCorrect) correctAttempts += 1;
    totalScore += score;
    totalTime += Math.max(0, Number.isFinite(att.timeSpentMs) ? att.timeSpentMs : 0);

    // Instrument aggregation
    const instBucket = instMap.get(att.instrumentId) ?? {
      attempts: 0,
      errors: 0,
      totalScore: 0,
    };
    instBucket.attempts += 1;
    if (!att.isCorrect) instBucket.errors += 1;
    instBucket.totalScore += score;
    instMap.set(att.instrumentId, instBucket);

    // Student aggregation
    const stuBucket = studentMap.get(att.studentId) ?? {
      studentName: att.studentName || 'Aluno',
      attempts: 0,
      correct: 0,
      totalScore: 0,
      totalTime: 0,
      byAssignmentCount: new Map<string, number>(),
      errorTags: new Map<DiagnosticTag, number>(),
      lastTimestamp: att.timestamp,
    };
    stuBucket.attempts += 1;
    if (att.isCorrect) stuBucket.correct += 1;
    stuBucket.totalScore += score;
    stuBucket.totalTime += Math.max(0, Number.isFinite(att.timeSpentMs) ? att.timeSpentMs : 0);
    if (att.timestamp > stuBucket.lastTimestamp) {
      stuBucket.lastTimestamp = att.timestamp;
    }
    if (!att.isCorrect && att.diagnosticTag !== 'none') {
      stuBucket.errorTags.set(
        att.diagnosticTag,
        (stuBucket.errorTags.get(att.diagnosticTag) ?? 0) + 1
      );
    }
    if (att.assignmentId) {
      stuBucket.byAssignmentCount.set(
        att.assignmentId,
        (stuBucket.byAssignmentCount.get(att.assignmentId) ?? 0) + 1
      );
      const deliveryKey = `${att.studentId}::${att.assignmentId}`;
      deliveryMap.set(deliveryKey, (deliveryMap.get(deliveryKey) ?? 0) + 1);
    }
    studentMap.set(att.studentId, stuBucket);
  }

  // Count completed deliveries: (studentId, assignmentId) pairs meeting expected questionCount (default >= 1)
  let completedDeliveries = 0;
  const countsByAssignment = options?.assignmentQuestionCountById ?? {};
  for (const [key, count] of deliveryMap.entries()) {
    const [, assignmentId] = key.split('::');
    const required = Math.max(1, countsByAssignment[assignmentId] ?? 1);
    if (count >= required) {
      completedDeliveries += 1;
    }
  }

  const criticalInstruments: CriticalInstrumentRanking[] = Array.from(instMap.entries())
    .map(([instrumentId, bucket]) => {
      let instrumentName: string = instrumentId;
      try {
        instrumentName = getInstrumentCatalogEntry(instrumentId).shortName;
      } catch {
        // Fallback to raw ID
      }
      const errorRate = (bucket.errors / bucket.attempts) * 100;
      const accuracy = ((bucket.attempts - bucket.errors) / bucket.attempts) * 100;
      return {
        instrumentId,
        instrumentName,
        attempts: bucket.attempts,
        errors: bucket.errors,
        errorRatePercent: Number(errorRate.toFixed(1)),
        accuracyPercent: Number(accuracy.toFixed(1)),
        averageScore: Number((bucket.totalScore / bucket.attempts).toFixed(1)),
      };
    })
    .sort((a, b) => {
      if (b.errorRatePercent !== a.errorRatePercent) {
        return b.errorRatePercent - a.errorRatePercent;
      }
      return b.errors - a.errors;
    });

  const byStudent: StudentClassSummary[] = Array.from(studentMap.entries())
    .map(([studentId, bucket]) => {
      const completedAssignmentIds: string[] = [];
      for (const [assignmentId, count] of bucket.byAssignmentCount.entries()) {
        const required = Math.max(1, countsByAssignment[assignmentId] ?? 1);
        if (count >= required) {
          completedAssignmentIds.push(assignmentId);
        }
      }

      let topError: DiagnosticTag = 'none';
      let topCount = 0;
      for (const [tag, count] of bucket.errorTags.entries()) {
        if (count > topCount) {
          topCount = count;
          topError = tag;
        }
      }

      return {
        studentId,
        studentName: bucket.studentName,
        attempts: bucket.attempts,
        correctAttempts: bucket.correct,
        accuracyPercent: Number(((bucket.correct / bucket.attempts) * 100).toFixed(1)),
        averageScore: Number((bucket.totalScore / bucket.attempts).toFixed(1)),
        averageTimeSpentMs: Math.round(bucket.totalTime / bucket.attempts),
        completedAssignmentIds,
        topDiagnosticError: topError,
        lastTimestamp: bucket.lastTimestamp,
      };
    })
    .sort((a, b) => b.averageScore - a.averageScore);

  return {
    totalAttempts,
    correctAttempts,
    accuracyPercent: Number(((correctAttempts / totalAttempts) * 100).toFixed(1)),
    averageScore: Number((totalScore / totalAttempts).toFixed(1)),
    completedDeliveries,
    averageTimeSpentMs: Math.round(totalTime / totalAttempts),
    criticalInstruments,
    byStudent,
  };
}

/**
 * Aggregate recurring conceptual errors across attempts (ignoring correct attempts / 'none')
 * so teachers can prioritize targeted remediation in class.
 */
export function aggregateDiagnosticErrors(
  attempts: readonly MetrologyAttempt[]
): DiagnosticErrorAggregate[] {
  const counts = new Map<Exclude<DiagnosticTag, 'none'>, number>();
  let totalErrors = 0;

  for (const att of attempts) {
    if (att.isCorrect) continue;
    const tag: Exclude<DiagnosticTag, 'none'> =
      att.diagnosticTag && att.diagnosticTag !== 'none' ? att.diagnosticTag : 'other';
    counts.set(tag, (counts.get(tag) ?? 0) + 1);
    totalErrors += 1;
  }

  if (totalErrors === 0) return [];

  return Array.from(counts.entries())
    .map(([tag, count]) => ({
      tag,
      label: DIAGNOSTIC_TAG_METADATA[tag].label,
      count,
      percentageOfErrors: Number(((count / totalErrors) * 100).toFixed(1)),
      pedagogicalAction: DIAGNOSTIC_TAG_METADATA[tag].action,
    }))
    .sort((a, b) => b.count - a.count);
}

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  const safe = /^[=+\-@]/.test(str) ? `'${str}` : str;
  if (/[",\r\n;]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

/**
 * Export class student performance roster to PT-BR Excel-ready CSV (`;` separator).
 */
export function exportClassReportCsv(
  className: string,
  metrics: ClassMetrics
): string {
  const header = [
    'Turma',
    'Aluno',
    'Tentativas',
    'Acertos',
    'Taxa de Acerto (%)',
    'Nota Media (0-100)',
    'Tempo Medio (s)',
    'Listas Concluidas',
    'Principal Erro Conceitual',
    'Ultimo Envio',
  ];

  const rows = metrics.byStudent.map((student) => [
    className,
    student.studentName,
    student.attempts,
    student.correctAttempts,
    student.accuracyPercent.toFixed(1).replace('.', ','),
    student.averageScore.toFixed(1).replace('.', ','),
    (student.averageTimeSpentMs / 1000).toFixed(1).replace('.', ','),
    student.completedAssignmentIds.length,
    DIAGNOSTIC_TAG_METADATA[student.topDiagnosticError].label,
    student.lastTimestamp,
  ]);

  return [header, ...rows].map((row) => row.map(escapeCsvCell).join(';')).join('\n');
}
