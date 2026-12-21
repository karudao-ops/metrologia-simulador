import { describe, expect, it } from 'vitest';
import {
  INSTRUMENT_CATALOG,
  createDefaultInstrumentState,
  getInstrumentCatalogEntry,
  getInstrumentVariant,
} from '@/domain/catalog';
import { evaluateMeasurement } from '@/domain/evaluation';
import { generateExercise } from '@/domain/exercises';
import {
  HISTORY_SCHEMA_VERSION,
  HISTORY_STORAGE_KEY,
  clearHistory,
  computePerformanceSummary,
  exportHistoryJson,
  loadHistory,
  parseHistoryPayload,
  saveHistoryRecord,
} from '@/domain/history';
import { computeInstrumentReading } from '@/domain/instruments';
import { INSTRUMENT_LESSONS, getInstrumentLesson } from '@/domain/lessons';
import type { DifficultyLevel, InstrumentId, PerformanceRecord } from '@/domain/types';

function createMemoryStorage(initial: Record<string, string> = {}) {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    getItem(key: string): string | null {
      return store.has(key) ? (store.get(key) ?? null) : null;
    },
    setItem(key: string, value: string): void {
      store.set(key, value);
    },
    removeItem(key: string): void {
      store.delete(key);
    },
  };
}

function makeRecord(overrides: Partial<PerformanceRecord> = {}): PerformanceRecord {
  return {
    id: 'rec-1',
    timestamp: '2026-05-01T12:00:00.000Z',
    instrumentId: 'caliper',
    variantId: 'analog-005',
    category: 'linear',
    difficulty: 'beginner',
    unit: 'mm',
    expectedValue: 24.65,
    submittedValue: 24.65,
    absoluteError: 0,
    isPassed: true,
    score: 100,
    ...overrides,
  };
}

describe('exercises — generateExercise determinism & full 12×3 coverage', () => {
  it('is strictly deterministic when given the same seed', () => {
    const a = generateExercise('caliper', 'intermediate', { seed: 424242 });
    const b = generateExercise('caliper', 'intermediate', { seed: 424242 });
    expect(a).toEqual(b);
  });

  it('generates valid, in-range, evaluable exercises for all 12 instruments × 3 difficulties (36 combos)', () => {
    const difficulties: DifficultyLevel[] = ['beginner', 'intermediate', 'advanced'];
    const allIds: InstrumentId[] = INSTRUMENT_CATALOG.map((e) => e.id);
    expect(allIds).toHaveLength(12);

    let count = 0;
    for (const instrumentId of allIds) {
      for (const difficulty of difficulties) {
        count += 1;
        const seed = 1000 + count * 97;
        const ex = generateExercise(instrumentId, difficulty, { seed });
        const variant = getInstrumentVariant(instrumentId, ex.variantId);

        expect(ex.instrumentId).toBe(instrumentId);
        expect(ex.difficulty).toBe(difficulty);
        expect(variant.supportedUnits).toContain(ex.unit);

        // Raw canonical value inside mechanical bounds
        const raw = ex.initialState.rawValue;
        expect(typeof raw).toBe('number');
        expect(raw).toBeGreaterThanOrEqual(variant.min - 1e-6);
        expect(raw).toBeLessThanOrEqual(variant.max + 1e-6);

        // Compute production engine reading at zeroed error angles to verify consistency
        const state = {
          ...createDefaultInstrumentState(instrumentId, ex.variantId),
          ...ex.initialState,
          parallaxAngleDeg: 0,
          cosineAngleDeg: 0,
          rockAngleDeg: 0,
        };
        const reading = computeInstrumentReading(state, ex.workpiece);
        expect(reading.isOutOfRange).toBe(false);
        expect(Math.abs(reading.trueValue - ex.expectedValue)).toBeLessThanOrEqual(
          Math.max(ex.gradingTolerance, reading.resolution) + 1e-6
        );

        // Submitting formattedExpected + expectedConformity must parse cleanly and pass with 100
        const evalRes = evaluateMeasurement(
          {
            instrumentId: ex.instrumentId,
            variantId: ex.variantId,
            unit: ex.unit,
            expectedValue: ex.expectedValue,
            resolution: reading.resolution,
            min: variant.min,
            max: variant.max,
            gradingTolerance: ex.gradingTolerance,
            requiresConformityCheck: ex.requiresConformityCheck,
            expectedConformity: ex.expectedConformity,
          },
          {
            rawInput: ex.formattedExpected,
            declaredConformity: ex.expectedConformity,
          }
        );

        expect(evalRes.isValidInput, `${instrumentId}/${difficulty} formattedExpected=${ex.formattedExpected}`).toBe(true);
        expect(evalRes.isPassed, `${instrumentId}/${difficulty}`).toBe(true);
        expect(evalRes.score).toBe(100);
      }
    }
    expect(count).toBe(36);
  });
});

describe('history — resilient parsing, storage, recovery & performance summary', () => {
  it('returns clean empty history when storage is missing, null, or empty', () => {
    expect(parseHistoryPayload(null)).toEqual({
      records: [],
      corruptedCount: 0,
      wasRecovered: false,
    });
    expect(parseHistoryPayload('')).toEqual({
      records: [],
      corruptedCount: 0,
      wasRecovered: false,
    });

    const emptyStore = createMemoryStorage();
    expect(loadHistory(emptyStore)).toEqual({
      records: [],
      corruptedCount: 0,
      wasRecovered: false,
    });
  });

  it('recovers gracefully from corrupted non-JSON strings, wrong root types, and wrong schema versions', () => {
    const badJson = parseHistoryPayload('{not valid json!!!');
    expect(badJson.wasRecovered).toBe(true);
    expect(badJson.records).toEqual([]);
    expect(badJson.warningMessage).toBeTruthy();

    const nonObject = parseHistoryPayload('["array-instead-of-object"]');
    expect(nonObject.wasRecovered).toBe(true);
    expect(nonObject.records).toEqual([]);

    const wrongVersionNoRecords = parseHistoryPayload(
      JSON.stringify({ version: 99, records: 'not-an-array' })
    );
    expect(wrongVersionNoRecords.wasRecovered).toBe(true);
    expect(wrongVersionNoRecords.records).toEqual([]);
    expect(wrongVersionNoRecords.warningMessage).toContain('99');

    const wrongVersionWithValid = parseHistoryPayload(
      JSON.stringify({ version: 2, records: [makeRecord()] })
    );
    expect(wrongVersionWithValid.wasRecovered).toBe(true);
    expect(wrongVersionWithValid.records).toHaveLength(1);
  });

  it('salvages 2 valid entries and discards 3 invalid entries from a partially corrupted array', () => {
    const valid1 = makeRecord({ id: 'v1', instrumentId: 'caliper', score: 100 });
    const valid2 = makeRecord({
      id: 'v2',
      instrumentId: 'micrometer',
      variantId: 'external-analog-001',
      score: 85,
    });

    const invalidBadInstrument = { ...makeRecord({ id: 'bad1' }), instrumentId: 'laser-cannon' };
    const invalidNaNScore = { ...makeRecord({ id: 'bad2' }), score: null }; // NaN serializes as null in JSON
    const invalidMissingTimestamp = { ...makeRecord({ id: 'bad3' }), timestamp: 'not-a-date' };

    const raw = JSON.stringify({
      version: HISTORY_SCHEMA_VERSION,
      records: [valid1, invalidBadInstrument, valid2, invalidNaNScore, invalidMissingTimestamp],
    });

    const loaded = parseHistoryPayload(raw);
    expect(loaded.wasRecovered).toBe(true);
    expect(loaded.corruptedCount).toBe(3);
    expect(loaded.records).toHaveLength(2);
    expect(loaded.records.map((r) => r.id)).toEqual(['v1', 'v2']);
    expect(loaded.warningMessage).toBeTruthy();
  });

  it('persists, reloads, exports, and clears records cleanly via Storage interface', () => {
    const storage = createMemoryStorage();
    const r1 = makeRecord({ id: 'r1', score: 100 });
    const r2 = makeRecord({ id: 'r2', instrumentId: 'protractor', category: 'angular', score: 80 });

    saveHistoryRecord(r1, storage);
    const afterSecond = saveHistoryRecord(r2, storage);
    expect(afterSecond.records.map((r) => r.id)).toEqual(['r2', 'r1']);

    const reloaded = loadHistory(storage);
    expect(reloaded.wasRecovered).toBe(false);
    expect(reloaded.records).toHaveLength(2);

    const exported = JSON.parse(exportHistoryJson(reloaded.records)) as {
      version: number;
      totalRecords: number;
      records: PerformanceRecord[];
    };
    expect(exported.version).toBe(HISTORY_SCHEMA_VERSION);
    expect(exported.totalRecords).toBe(2);

    clearHistory(storage);
    expect(storage.getItem(HISTORY_STORAGE_KEY)).toBeNull();
  });

  it('handles Storage QuotaExceededError safely without throwing', () => {
    const alwaysThrowingStorage = {
      getItem: () => null,
      setItem: () => {
        throw new DOMException('Quota exceeded', 'QuotaExceededError');
      },
    };

    const result = saveHistoryRecord(makeRecord({ id: 'q1' }), alwaysThrowingStorage);
    expect(result.wasRecovered).toBe(true);
    expect(result.records).toHaveLength(1);
    expect(result.warningMessage).toBeTruthy();

    // Also test retry-succeeds path (first setItem throws, compacted second succeeds)
    let calls = 0;
    const retryStorage = {
      getItem: () => null,
      setItem: () => {
        calls += 1;
        if (calls === 1) {
          throw new Error('QuotaExceededError');
        }
      },
    };
    const retried = saveHistoryRecord(makeRecord({ id: 'q2' }), retryStorage);
    expect(calls).toBe(2);
    expect(retried.wasRecovered).toBe(true);
    expect(retried.warningMessage).toContain('compactado');
  });

  it('computes accurate performance summary globally, by instrument, and by category', () => {
    const records: PerformanceRecord[] = [
      makeRecord({ id: '1', instrumentId: 'caliper', category: 'linear', score: 100, absoluteError: 0, isPassed: true }),
      makeRecord({ id: '2', instrumentId: 'caliper', category: 'linear', score: 60, absoluteError: 0.2, isPassed: false }),
      makeRecord({ id: '3', instrumentId: 'dial-indicator', category: 'comparison', score: 90, absoluteError: 0.01, isPassed: true }),
      makeRecord({ id: '4', instrumentId: 'spirit-level', category: 'level', score: 100, absoluteError: 0, isPassed: true }),
    ];

    const summary = computePerformanceSummary(records);
    expect(summary.totalAttempts).toBe(4);
    expect(summary.totalPassed).toBe(3);
    expect(summary.overallAccuracyPercent).toBe(75);
    expect(summary.averageScore).toBe(87.5);

    const caliperStats = summary.byInstrument.find((s) => s.instrumentId === 'caliper');
    expect(caliperStats).toEqual({
      instrumentId: 'caliper',
      attempts: 2,
      passed: 1,
      accuracyPercent: 50,
      averageScore: 80,
      averageAbsoluteError: 0.1,
    });

    expect(summary.byCategory).toHaveLength(4);
    expect(summary.byCategory.find((c) => c.category === 'linear')).toEqual({
      category: 'linear',
      attempts: 2,
      passed: 1,
      accuracyPercent: 50,
      averageScore: 80,
    });
    expect(summary.byCategory.find((c) => c.category === 'angular')).toEqual({
      category: 'angular',
      attempts: 0,
      passed: 0,
      accuracyPercent: 0,
      averageScore: 0,
    });
  });
});

describe('lessons — INSTRUMENT_LESSONS & getInstrumentLesson', () => {
  it('provides complete, in-bounds pedagogical lessons and guided demos for all 12 instruments', () => {
    expect(Object.keys(INSTRUMENT_LESSONS)).toHaveLength(12);

    for (const entry of INSTRUMENT_CATALOG) {
      const lesson = getInstrumentLesson(entry.id);
      expect(lesson).toBeDefined();
      expect(lesson.instrumentId).toBe(entry.id);
      expect(lesson.principle.trim().length).toBeGreaterThan(30);
      expect(lesson.readingSteps.length).toBeGreaterThanOrEqual(3);
      expect(lesson.errorSources.length).toBeGreaterThanOrEqual(2);
      expect(lesson.guidedDemo.steps.length).toBeGreaterThanOrEqual(2);

      // Verify demoVariantId actually exists in catalog (not a silent fallback)
      const catalogEntry = getInstrumentCatalogEntry(entry.id);
      const demoVariant = catalogEntry.variants.find(
        (v) => v.id === lesson.guidedDemo.demoVariantId
      );
      expect(demoVariant, `Missing demoVariantId for ${entry.id}`).toBeDefined();
      expect(lesson.guidedDemo.demoRawValue).toBeGreaterThanOrEqual(demoVariant!.min);
      expect(lesson.guidedDemo.demoRawValue).toBeLessThanOrEqual(demoVariant!.max);
    }
  });
});
