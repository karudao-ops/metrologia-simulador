import { INSTRUMENT_CATALOG } from './catalog';
import type {
  CategoryStats,
  DifficultyLevel,
  HistoryLoadResult,
  HistoryStorageState,
  InstrumentCategory,
  InstrumentId,
  InstrumentStats,
  MeasurementUnit,
  PerformanceRecord,
} from './types';

export const HISTORY_STORAGE_KEY = 'metrologia_simulador_history_v1';
export const HISTORY_SCHEMA_VERSION = 1;
const MAX_HISTORY_RECORDS = 500;

export interface PerformanceSummary {
  totalAttempts: number;
  totalPassed: number;
  overallAccuracyPercent: number;
  averageScore: number;
  byInstrument: InstrumentStats[];
  byCategory: CategoryStats[];
}

const VALID_INSTRUMENT_IDS = new Set<InstrumentId>(
  INSTRUMENT_CATALOG.map((item) => item.id)
);

const VALID_CATEGORIES = new Set<InstrumentCategory>([
  'linear',
  'comparison',
  'angular',
  'level',
]);

const VALID_DIFFICULTIES = new Set<DifficultyLevel>([
  'beginner',
  'intermediate',
  'advanced',
]);

const VALID_UNITS = new Set<MeasurementUnit>([
  'mm',
  'in',
  'in-frac',
  'deg',
  'dms',
  'um',
  'mm/m',
  'percent',
]);

const ORDERED_CATEGORIES: InstrumentCategory[] = [
  'linear',
  'comparison',
  'angular',
  'level',
];

function roundOneDecimal(value: number): number {
  return Number(value.toFixed(1));
}

function getDefaultStorage(): Storage | undefined {
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis) {
      return globalThis.localStorage;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

/**
 * Runtime type-guard validating every field of a persisted PerformanceRecord.
 */
export function isValidPerformanceRecord(value: unknown): value is PerformanceRecord {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const rec = value as Record<string, unknown>;

  if (typeof rec.id !== 'string' || rec.id.trim().length === 0) return false;
  if (typeof rec.timestamp !== 'string' || Number.isNaN(Date.parse(rec.timestamp))) return false;
  if (typeof rec.instrumentId !== 'string' || !VALID_INSTRUMENT_IDS.has(rec.instrumentId as InstrumentId)) {
    return false;
  }
  if (typeof rec.variantId !== 'string' || rec.variantId.trim().length === 0) return false;
  if (typeof rec.category !== 'string' || !VALID_CATEGORIES.has(rec.category as InstrumentCategory)) {
    return false;
  }
  if (typeof rec.difficulty !== 'string' || !VALID_DIFFICULTIES.has(rec.difficulty as DifficultyLevel)) {
    return false;
  }
  if (typeof rec.unit !== 'string' || !VALID_UNITS.has(rec.unit as MeasurementUnit)) {
    return false;
  }
  if (typeof rec.expectedValue !== 'number' || !Number.isFinite(rec.expectedValue)) return false;
  if (typeof rec.submittedValue !== 'number' || !Number.isFinite(rec.submittedValue)) return false;
  if (
    typeof rec.absoluteError !== 'number' ||
    !Number.isFinite(rec.absoluteError) ||
    rec.absoluteError < 0
  ) {
    return false;
  }
  if (typeof rec.isPassed !== 'boolean') return false;
  if (
    typeof rec.score !== 'number' ||
    !Number.isFinite(rec.score) ||
    rec.score < 0 ||
    rec.score > 100
  ) {
    return false;
  }

  return true;
}

/**
 * Resilient parser for serialized history payloads.
 * Handles empty inputs, malformed JSON, wrong root types, incompatible schema versions,
 * and partially corrupted record arrays without throwing.
 */
export function parseHistoryPayload(raw: string | null | undefined): HistoryLoadResult {
  if (raw === null || raw === undefined || raw.trim() === '') {
    return {
      records: [],
      corruptedCount: 0,
      wasRecovered: false,
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {
      records: [],
      corruptedCount: 1,
      wasRecovered: true,
      warningMessage:
        'O histórico salvo estava corrompido (JSON inválido) e foi reinicializado com segurança.',
    };
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return {
      records: [],
      corruptedCount: 1,
      wasRecovered: true,
      warningMessage:
        'Estrutura raiz inválida detectada no histórico salvo; os dados foram reinicializados com segurança.',
    };
  }

  const payload = parsed as Record<string, unknown>;
  const hasWrongVersion = payload.version !== HISTORY_SCHEMA_VERSION;

  if (!Array.isArray(payload.records)) {
    return {
      records: [],
      corruptedCount: 1,
      wasRecovered: true,
      warningMessage: hasWrongVersion
        ? `Versão de histórico incompatível (${String(payload.version ?? 'desconhecida')}) e lista de registros inválida; histórico reinicializado.`
        : 'Lista de registros ausente ou corrompida no histórico salvo; os dados foram reinicializados.',
    };
  }

  const validRecords: PerformanceRecord[] = [];
  let corruptedCount = 0;

  for (const item of payload.records) {
    if (isValidPerformanceRecord(item)) {
      validRecords.push(item);
    } else {
      corruptedCount += 1;
    }
  }

  const boundedRecords = validRecords.slice(0, MAX_HISTORY_RECORDS);

  if (hasWrongVersion) {
    return {
      records: boundedRecords,
      corruptedCount: Math.max(corruptedCount, 1),
      wasRecovered: true,
      warningMessage:
        boundedRecords.length > 0
          ? `Versão de esquema incompatível (${String(payload.version ?? 'desconhecida')}). Foram recuperados ${boundedRecords.length} registro(s) válido(s) para o formato atual.`
          : `Versão de esquema incompatível (${String(payload.version ?? 'desconhecida')}). O histórico foi reinicializado com segurança.`,
    };
  }

  if (corruptedCount > 0) {
    return {
      records: boundedRecords,
      corruptedCount,
      wasRecovered: true,
      warningMessage: `Foram descartados ${corruptedCount} registro(s) corrompido(s) do histórico. ${boundedRecords.length} registro(s) válido(s) preservado(s).`,
    };
  }

  return {
    records: boundedRecords,
    corruptedCount: 0,
    wasRecovered: false,
  };
}

/**
 * Loads history safely from localStorage (or an injected Storage mock).
 */
export function loadHistory(storage?: Pick<Storage, 'getItem'>): HistoryLoadResult {
  const target = storage ?? getDefaultStorage();
  if (!target) {
    return {
      records: [],
      corruptedCount: 0,
      wasRecovered: false,
    };
  }

  try {
    const raw = target.getItem(HISTORY_STORAGE_KEY);
    return parseHistoryPayload(raw);
  } catch {
    return {
      records: [],
      corruptedCount: 0,
      wasRecovered: true,
      warningMessage:
        'Armazenamento local indisponível neste navegador; o histórico funcionará apenas durante a sessão atual.',
    };
  }
}

/**
 * Prepends a new validated performance record, caps history at 500 entries,
 * and persists safely while handling quota or security exceptions.
 */
export function saveHistoryRecord(
  record: PerformanceRecord,
  storage?: Pick<Storage, 'getItem' | 'setItem'>
): HistoryLoadResult {
  const loaded = loadHistory(storage);

  if (!isValidPerformanceRecord(record)) {
    return {
      ...loaded,
      corruptedCount: loaded.corruptedCount + 1,
      wasRecovered: true,
      warningMessage: 'Tentativa de salvar registro inválido ignorada para proteger o histórico.',
    };
  }

  const nextRecords = [record, ...loaded.records].slice(0, MAX_HISTORY_RECORDS);
  const target = storage ?? getDefaultStorage();

  if (!target) {
    return {
      records: nextRecords,
      corruptedCount: loaded.corruptedCount,
      wasRecovered: loaded.wasRecovered,
      warningMessage: loaded.warningMessage,
    };
  }

  const persist = (recordsToSave: PerformanceRecord[]): void => {
    const state: HistoryStorageState = {
      version: HISTORY_SCHEMA_VERSION,
      records: recordsToSave,
    };
    target.setItem(HISTORY_STORAGE_KEY, JSON.stringify(state));
  };

  try {
    persist(nextRecords);
    return {
      records: nextRecords,
      corruptedCount: loaded.corruptedCount,
      wasRecovered: loaded.wasRecovered,
      warningMessage: loaded.warningMessage,
    };
  } catch {
    // Retry once with a smaller cap in case of QuotaExceededError.
    const trimmed = nextRecords.slice(0, 100);
    try {
      persist(trimmed);
      return {
        records: trimmed,
        corruptedCount: loaded.corruptedCount,
        wasRecovered: true,
        warningMessage:
          'Limite de armazenamento atingido: o histórico foi compactado para os 100 registros mais recentes.',
      };
    } catch {
      return {
        records: nextRecords,
        corruptedCount: loaded.corruptedCount,
        wasRecovered: true,
        warningMessage:
          'Não foi possível gravar o histórico no armazenamento local (espaço cheio ou bloqueado). Os dados permanecem ativos nesta sessão.',
      };
    }
  }
}

/**
 * Removes all saved history records safely.
 */
export function clearHistory(storage?: Pick<Storage, 'removeItem'>): void {
  const target = storage ?? getDefaultStorage();
  if (!target) return;
  try {
    target.removeItem(HISTORY_STORAGE_KEY);
  } catch {
    // Ignore storage access errors gracefully.
  }
}

/**
 * Serializes valid performance records to formatted JSON for export/download.
 */
export function exportHistoryJson(records: PerformanceRecord[]): string {
  const validRecords = records.filter(isValidPerformanceRecord);
  const payload = {
    version: HISTORY_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    totalRecords: validRecords.length,
    records: validRecords,
  };
  return JSON.stringify(payload, null, 2);
}

/**
 * Aggregates attempt counts, accuracy rates, average scores, and mean absolute errors
 * globally, by instrument, and by category.
 */
export function computePerformanceSummary(records: PerformanceRecord[]): PerformanceSummary {
  const valid = records.filter(isValidPerformanceRecord);
  const totalAttempts = valid.length;
  const totalPassed = valid.filter((r) => r.isPassed).length;
  const totalScore = valid.reduce((acc, r) => acc + r.score, 0);

  const overallAccuracyPercent =
    totalAttempts > 0 ? roundOneDecimal((totalPassed / totalAttempts) * 100) : 0;
  const averageScore = totalAttempts > 0 ? roundOneDecimal(totalScore / totalAttempts) : 0;

  // Group by instrument in catalog order (only instruments with attempts).
  const byInstrument: InstrumentStats[] = [];
  for (const entry of INSTRUMENT_CATALOG) {
    const group = valid.filter((r) => r.instrumentId === entry.id);
    if (group.length === 0) continue;
    const passed = group.filter((r) => r.isPassed).length;
    const scoreSum = group.reduce((acc, r) => acc + r.score, 0);
    const errorSum = group.reduce((acc, r) => acc + r.absoluteError, 0);
    byInstrument.push({
      instrumentId: entry.id,
      attempts: group.length,
      passed,
      accuracyPercent: roundOneDecimal((passed / group.length) * 100),
      averageScore: roundOneDecimal(scoreSum / group.length),
      averageAbsoluteError: Number((errorSum / group.length).toFixed(4)),
    });
  }

  // Group by all 4 categories in canonical order.
  const byCategory: CategoryStats[] = ORDERED_CATEGORIES.map((category) => {
    const group = valid.filter((r) => r.category === category);
    const passed = group.filter((r) => r.isPassed).length;
    const scoreSum = group.reduce((acc, r) => acc + r.score, 0);
    return {
      category,
      attempts: group.length,
      passed,
      accuracyPercent: group.length > 0 ? roundOneDecimal((passed / group.length) * 100) : 0,
      averageScore: group.length > 0 ? roundOneDecimal(scoreSum / group.length) : 0,
    };
  });

  return {
    totalAttempts,
    totalPassed,
    overallAccuracyPercent,
    averageScore,
    byInstrument,
    byCategory,
  };
}
