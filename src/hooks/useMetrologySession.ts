'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  createDefaultInstrumentState,
  getInstrumentCatalogEntry,
  getInstrumentVariant,
} from '@/domain/catalog';
import { evaluateMeasurement } from '@/domain/evaluation';
import { generateExercise } from '@/domain/exercises';
import {
  clearHistory,
  computePerformanceSummary,
  exportHistoryJson,
  HISTORY_STORAGE_KEY,
  loadHistory,
  saveHistoryRecord,
} from '@/domain/history';
import { computeInstrumentReading } from '@/domain/instruments';
import { getInstrumentLesson } from '@/domain/lessons';
import type {
  DifficultyLevel,
  EvaluationResult,
  EvaluationSubmission,
  ExercisePrompt,
  HistoryLoadResult,
  InstrumentId,
  InstrumentState,
  PerformanceRecord,
  SessionMode,
  VirtualWorkpiece,
} from '@/domain/types';
import { clamp } from '@/domain/units';
import {
  computeWorkpieceTir,
  createDefaultWorkpiece,
  evaluateWorkpieceDimension,
  isWorkpieceConforming,
  WORKPIECE_PRESETS,
} from '@/domain/workpieces';

export type WorkspaceTab = SessionMode | 'history';
export type ThemeMode = 'light' | 'dark';

const THEME_STORAGE_KEY = 'metrolab_theme_v1';

const EMPTY_HISTORY: HistoryLoadResult = {
  records: [],
  corruptedCount: 0,
  wasRecovered: false,
};

function createRecordId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `rec-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function useMetrologySession() {
  const [activeTab, setActiveTabState] = useState<WorkspaceTab>('free');
  const [mode, setMode] = useState<SessionMode>('free');
  const [instrumentId, setInstrumentId] = useState<InstrumentId>('caliper');
  const [difficulty, setDifficultyState] = useState<DifficultyLevel>('beginner');
  const [instrumentState, setInstrumentState] = useState<InstrumentState>(() =>
    createDefaultInstrumentState('caliper')
  );
  const [workpiece, setWorkpiece] = useState<VirtualWorkpiece>(() =>
    createDefaultWorkpiece('caliper')
  );
  const [exercise, setExercise] = useState<ExercisePrompt | null>(null);
  const [lastEvaluation, setLastEvaluation] = useState<EvaluationResult | null>(null);
  const [practiceEvaluation, setPracticeEvaluation] = useState<EvaluationResult | null>(null);
  const [guidedStepIndex, setGuidedStepIndex] = useState<number | null>(null);
  const [historyState, setHistoryState] = useState<HistoryLoadResult>(EMPTY_HISTORY);
  const [theme, setTheme] = useState<ThemeMode>('light');
  const [isHydrated, setIsHydrated] = useState(false);

  const recordedExerciseIdsRef = useRef<Set<string>>(new Set());

  // Safe client-side hydration for theme and resilient localStorage history
  useEffect(() => {
    const loaded = loadHistory();
    setHistoryState(loaded);

    try {
      const savedTheme = window.localStorage.getItem(THEME_STORAGE_KEY);
      const nextTheme: ThemeMode = savedTheme === 'dark' ? 'dark' : 'light';
      setTheme(nextTheme);
      document.documentElement.classList.toggle('dark', nextTheme === 'dark');
    } catch {
      document.documentElement.classList.remove('dark');
    }

    setIsHydrated(true);
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next: ThemeMode = prev === 'light' ? 'dark' : 'light';
      if (typeof document !== 'undefined') {
        document.documentElement.classList.toggle('dark', next === 'dark');
      }
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, next);
      } catch {
        // Ignore storage quota / private-mode restrictions
      }
      return next;
    });
  }, []);

  const catalogEntry = useMemo(
    () => getInstrumentCatalogEntry(instrumentId),
    [instrumentId]
  );

  const variant = useMemo(
    () => getInstrumentVariant(instrumentId, instrumentState.variantId),
    [instrumentId, instrumentState.variantId]
  );

  const lesson = useMemo(() => getInstrumentLesson(instrumentId), [instrumentId]);

  const workpiecePresets = useMemo<VirtualWorkpiece[]>(
    () => WORKPIECE_PRESETS[instrumentId] ?? [],
    [instrumentId]
  );

  const workpieceEvaluation = useMemo(
    () =>
      evaluateWorkpieceDimension(
        workpiece,
        instrumentState.workpieceAngleDeg,
        instrumentState.workpiecePositionMm
      ),
    [workpiece, instrumentState.workpieceAngleDeg, instrumentState.workpiecePositionMm]
  );

  const workpieceTir = useMemo(() => computeWorkpieceTir(workpiece), [workpiece]);
  const workpieceConforming = useMemo(() => isWorkpieceConforming(workpiece), [workpiece]);

  // When coupled to the virtual workpiece, feed the evaluated geometry dimension directly into the instrument
  const effectiveInstrumentState = useMemo<InstrumentState>(() => {
    if (!instrumentState.coupledToWorkpiece) {
      return instrumentState;
    }
    return {
      ...instrumentState,
      rawValue: workpieceEvaluation.effectiveValue,
    };
  }, [instrumentState, workpieceEvaluation.effectiveValue]);

  const reading = useMemo(
    () => computeInstrumentReading(effectiveInstrumentState, workpiece),
    [effectiveInstrumentState, workpiece]
  );

  const performanceSummary = useMemo(
    () => computePerformanceSummary(historyState.records),
    [historyState.records]
  );

  const launchExercise = useCallback(
    (
      targetInstrumentId: InstrumentId,
      targetDifficulty: DifficultyLevel,
      variantOverride?: string
    ) => {
      const nextExercise = generateExercise(targetInstrumentId, targetDifficulty, {
        variantId: variantOverride,
      });
      const baseState = createDefaultInstrumentState(
        targetInstrumentId,
        nextExercise.variantId
      );
      const mergedState: InstrumentState = {
        ...baseState,
        ...nextExercise.initialState,
        instrumentId: targetInstrumentId,
        variantId: nextExercise.variantId,
        unit: nextExercise.unit,
      };
      setExercise(nextExercise);
      setInstrumentState(mergedState);
      setWorkpiece(nextExercise.workpiece);
      setLastEvaluation(null);
      setPracticeEvaluation(null);
      setGuidedStepIndex(null);
    },
    []
  );

  const selectInstrument = useCallback(
    (nextId: InstrumentId) => {
      setInstrumentId(nextId);
      setGuidedStepIndex(null);
      setPracticeEvaluation(null);
      setLastEvaluation(null);

      if (activeTab === 'history') {
        setActiveTabState(mode);
      }

      if (mode === 'exercise') {
        launchExercise(nextId, difficulty);
      } else {
        const nextState = createDefaultInstrumentState(nextId);
        const nextWorkpiece = createDefaultWorkpiece(nextId, nextState.variantId);
        setInstrumentState(nextState);
        setWorkpiece(nextWorkpiece);
        setExercise(null);
      }
    },
    [activeTab, difficulty, launchExercise, mode]
  );

  const selectVariant = useCallback(
    (nextVariantId: string) => {
      const nextVariant = getInstrumentVariant(instrumentId, nextVariantId);
      setGuidedStepIndex(null);
      setPracticeEvaluation(null);

      if (mode === 'exercise') {
        launchExercise(instrumentId, difficulty, nextVariant.id);
        return;
      }

      setInstrumentState((prev) => {
        const clampedRaw = clamp(prev.rawValue, nextVariant.min, nextVariant.max);
        return {
          ...prev,
          variantId: nextVariant.id,
          unit: nextVariant.defaultUnit,
          rawValue: clampedRaw,
          zeroOffset: 0,
          originValue: nextVariant.min,
          presetValue: instrumentId === 'bore-gauge' ? 50 : 0,
          isHeld: false,
          heldValue: null,
          parallaxAngleDeg: nextVariant.supportsParallax ? prev.parallaxAngleDeg : 0,
          cosineAngleDeg: nextVariant.supportsCosineError ? prev.cosineAngleDeg : 0,
          rockAngleDeg: nextVariant.supportsRocking ? prev.rockAngleDeg : 0,
          magnifierOpen: nextVariant.technology === 'analog' ? prev.magnifierOpen : false,
        };
      });
      setWorkpiece(createDefaultWorkpiece(instrumentId, nextVariant.id));
    },
    [difficulty, instrumentId, launchExercise, mode]
  );

  const setActiveTab = useCallback(
    (nextTab: WorkspaceTab) => {
      setActiveTabState(nextTab);
      if (nextTab === 'history') {
        return;
      }

      setMode(nextTab);
      setPracticeEvaluation(null);

      if (nextTab !== 'learn') {
        setGuidedStepIndex(null);
      }

      if (nextTab === 'exercise') {
        if (!exercise || exercise.instrumentId !== instrumentId) {
          launchExercise(instrumentId, difficulty, instrumentState.variantId);
        }
      }
    },
    [difficulty, exercise, instrumentId, instrumentState.variantId, launchExercise]
  );

  const setDifficulty = useCallback(
    (nextDifficulty: DifficultyLevel) => {
      setDifficultyState(nextDifficulty);
      if (mode === 'exercise') {
        launchExercise(instrumentId, nextDifficulty);
      }
    },
    [instrumentId, launchExercise, mode]
  );

  const updateInstrumentState = useCallback((patch: Partial<InstrumentState>) => {
    setPracticeEvaluation(null);
    setInstrumentState((prev) => {
      const next: InstrumentState = { ...prev, ...patch };
      // If the user explicitly drags or steps rawValue while coupled, release workpiece lock so controls stay responsive
      if (
        patch.rawValue !== undefined &&
        patch.coupledToWorkpiece === undefined &&
        prev.coupledToWorkpiece
      ) {
        next.coupledToWorkpiece = false;
      }
      return next;
    });
  }, []);

  const selectWorkpiecePreset = useCallback(
    (presetId: string) => {
      const found = workpiecePresets.find((p) => p.id === presetId);
      if (!found) return;
      setWorkpiece({
        ...found,
        defect: { ...found.defect },
      });
      setInstrumentState((prev) => ({
        ...prev,
        coupledToWorkpiece: true,
        toleranceLower: found.toleranceLower,
        toleranceUpper: found.toleranceUpper,
      }));
    },
    [workpiecePresets]
  );

  const updateWorkpiece = useCallback((patch: Partial<VirtualWorkpiece>) => {
    setWorkpiece((prev) => ({
      ...prev,
      ...patch,
      defect: patch.defect ? { ...prev.defect, ...patch.defect } : prev.defect,
    }));
  }, []);

  const startNewExercise = useCallback(
    (variantOverride?: string) => {
      setActiveTabState('exercise');
      setMode('exercise');
      launchExercise(instrumentId, difficulty, variantOverride);
    },
    [difficulty, instrumentId, launchExercise]
  );

  const jumpToInstrumentExercise = useCallback(
    (targetId: InstrumentId) => {
      setInstrumentId(targetId);
      setActiveTabState('exercise');
      setMode('exercise');
      launchExercise(targetId, difficulty);
    },
    [difficulty, launchExercise]
  );

  const submitExerciseAnswer = useCallback(
    (submission: EvaluationSubmission): EvaluationResult | null => {
      if (!exercise) return null;

      const result = evaluateMeasurement(
        {
          instrumentId: exercise.instrumentId,
          variantId: exercise.variantId,
          unit: exercise.unit,
          expectedValue: exercise.expectedValue,
          resolution: reading.resolution,
          min: variant.min,
          max: variant.max,
          gradingTolerance: exercise.gradingTolerance,
          requiresConformityCheck: exercise.requiresConformityCheck,
          expectedConformity: exercise.expectedConformity,
          apparentValue: reading.apparentValue,
          parallaxAngleDeg: effectiveInstrumentState.parallaxAngleDeg,
          cosineAngleDeg: effectiveInstrumentState.cosineAngleDeg,
          rockAngleDeg: effectiveInstrumentState.rockAngleDeg,
        },
        submission
      );

      setLastEvaluation(result);

      if (
        result.isValidInput &&
        result.submittedValue !== null &&
        !recordedExerciseIdsRef.current.has(exercise.id)
      ) {
        recordedExerciseIdsRef.current.add(exercise.id);
        const record: PerformanceRecord = {
          id: createRecordId(),
          timestamp: new Date().toISOString(),
          instrumentId: exercise.instrumentId,
          variantId: exercise.variantId,
          category: exercise.category,
          difficulty: exercise.difficulty,
          unit: exercise.unit,
          expectedValue: exercise.expectedValue,
          submittedValue: result.submittedValue,
          absoluteError: result.absoluteError,
          isPassed: result.isPassed,
          score: result.score,
        };
        const updated = saveHistoryRecord(record);
        setHistoryState(updated);
      }

      return result;
    },
    [
      effectiveInstrumentState.cosineAngleDeg,
      effectiveInstrumentState.parallaxAngleDeg,
      effectiveInstrumentState.rockAngleDeg,
      exercise,
      reading.apparentValue,
      reading.resolution,
      variant.max,
      variant.min,
    ]
  );

  const submitPracticeCheck = useCallback(
    (submission: EvaluationSubmission): EvaluationResult => {
      const result = evaluateMeasurement(
        {
          instrumentId,
          variantId: variant.id,
          unit: reading.unit,
          expectedValue: reading.trueValue,
          resolution: reading.resolution,
          min: variant.min,
          max: variant.max,
          gradingTolerance: reading.resolution * 0.55,
          requiresConformityCheck: false,
          expectedConformity: workpieceConforming ? 'pass' : 'fail',
          apparentValue: reading.apparentValue,
          parallaxAngleDeg: effectiveInstrumentState.parallaxAngleDeg,
          cosineAngleDeg: effectiveInstrumentState.cosineAngleDeg,
          rockAngleDeg: effectiveInstrumentState.rockAngleDeg,
        },
        submission
      );
      setPracticeEvaluation(result);
      return result;
    },
    [
      effectiveInstrumentState.cosineAngleDeg,
      effectiveInstrumentState.parallaxAngleDeg,
      effectiveInstrumentState.rockAngleDeg,
      instrumentId,
      reading.apparentValue,
      reading.resolution,
      reading.trueValue,
      reading.unit,
      variant.id,
      variant.max,
      variant.min,
      workpieceConforming,
    ]
  );

  const applyGuidedStep = useCallback(
    (stepIdx: number) => {
      const demo = lesson.guidedDemo;
      const step = demo.steps[stepIdx];
      if (!step) return;

      const demoVariant = getInstrumentVariant(instrumentId, demo.demoVariantId);
      setInstrumentState((prev) => {
        const base =
          prev.variantId === demoVariant.id
            ? prev
            : createDefaultInstrumentState(instrumentId, demoVariant.id);
        return {
          ...base,
          variantId: demoVariant.id,
          unit: demoVariant.defaultUnit,
          rawValue:
            step.targetStatePatch?.rawValue ??
            (stepIdx === 0 ? demo.demoRawValue : base.rawValue),
          coupledToWorkpiece: false,
          ...(step.targetStatePatch ?? {}),
        };
      });
      setGuidedStepIndex(stepIdx);
    },
    [instrumentId, lesson]
  );

  const startGuidedDemo = useCallback(() => {
    setActiveTabState('learn');
    setMode('learn');
    applyGuidedStep(0);
  }, [applyGuidedStep]);

  const nextGuidedStep = useCallback(() => {
    if (guidedStepIndex === null) return;
    const nextIdx = guidedStepIndex + 1;
    if (nextIdx < lesson.guidedDemo.steps.length) {
      applyGuidedStep(nextIdx);
    }
  }, [applyGuidedStep, guidedStepIndex, lesson.guidedDemo.steps.length]);

  const prevGuidedStep = useCallback(() => {
    if (guidedStepIndex === null || guidedStepIndex <= 0) return;
    applyGuidedStep(guidedStepIndex - 1);
  }, [applyGuidedStep, guidedStepIndex]);

  const exitGuidedDemo = useCallback(() => {
    setGuidedStepIndex(null);
  }, []);

  const handleClearHistory = useCallback(() => {
    clearHistory();
    setHistoryState(EMPTY_HISTORY);
  }, []);

  const handleExportHistory = useCallback(() => {
    const json = exportHistoryJson(historyState.records);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `metrolab-historico-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
  }, [historyState.records]);

  // Safe diagnostic helper allowing the user/evaluator to verify corrupted storage recovery without losing valid records
  const handleSimulateCorruptedHistory = useCallback(() => {
    try {
      const payload = {
        version: 1,
        records: [
          ...historyState.records,
          { id: 'corrompido-1', instrumentId: 'invalido', score: 'NaN' },
          null,
        ],
      };
      window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(payload));
      const recovered = loadHistory();
      setHistoryState(recovered);
    } catch {
      // Ignore storage failures
    }
  }, [historyState.records]);

  const handleNormalizeHistory = useCallback(() => {
    try {
      const cleanPayload = {
        version: 1,
        records: historyState.records,
      };
      window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(cleanPayload));
      const reloaded = loadHistory();
      setHistoryState(reloaded);
    } catch {
      // Ignore storage failures
    }
  }, [historyState.records]);

  return {
    // State
    activeTab,
    mode,
    instrumentId,
    difficulty,
    instrumentState: effectiveInstrumentState,
    rawInstrumentState: instrumentState,
    workpiece,
    workpiecePresets,
    workpieceEvaluation,
    workpieceTir,
    workpieceConforming,
    exercise,
    lastEvaluation,
    practiceEvaluation,
    guidedStepIndex,
    historyState,
    performanceSummary,
    theme,
    isHydrated,

    // Derived catalog/domain data
    catalogEntry,
    variant,
    lesson,
    reading,

    // Actions
    setActiveTab,
    selectInstrument,
    selectVariant,
    setDifficulty,
    updateInstrumentState,
    selectWorkpiecePreset,
    updateWorkpiece,
    startNewExercise,
    jumpToInstrumentExercise,
    submitExerciseAnswer,
    submitPracticeCheck,
    startGuidedDemo,
    nextGuidedStep,
    prevGuidedStep,
    exitGuidedDemo,
    handleClearHistory,
    handleExportHistory,
    handleSimulateCorruptedHistory,
    handleNormalizeHistory,
    toggleTheme,
  };
}
