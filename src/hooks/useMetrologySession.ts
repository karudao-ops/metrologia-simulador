'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { canAccessStudentClasses, type DimensioUserProfile } from '@/domain/auth';
import {
  buildAssignmentExercises,
  classifyDiagnosticTag,
  type MetrologyAssignment,
} from '@/domain/classroom';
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
import {
  buildTrackStepExercises,
  evaluateTrackStepAttempt,
  getLearningTrack,
  loadLocalTrackSteps,
  saveLocalTrackStep,
  TRACK_PASSING_SCORE,
  type CompletedTrackStep,
  type TrackId,
} from '@/domain/tracks';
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
import { getCloudAssignmentById, submitCloudAttempt } from '@/lib/firebase';

export type WorkspaceTab =
  | 'home'
  | SessionMode
  | 'tracks'
  | 'history'
  | 'classes'
  | 'teacher'
  | 'credits';
export type ThemeMode = 'light' | 'dark';

export interface ActiveTrackRun {
  trackId: TrackId;
  stepIndex: number;
  userId: string;
  exercises: ExercisePrompt[];
  currentIndex: number;
  correctCount: number;
  answeredIds: string[];
}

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
  const [activeTab, setActiveTabState] = useState<WorkspaceTab>('home');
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
  const [activeAssignment, setActiveAssignment] = useState<MetrologyAssignment | null>(null);
  const [assignmentExercises, setAssignmentExercises] = useState<ExercisePrompt[]>([]);
  const [assignmentIndex, setAssignmentIndex] = useState<number>(0);
  const [assignmentNotice, setAssignmentNotice] = useState<string | null>(null);
  const [cloudSubmitStatus, setCloudSubmitStatus] = useState<string | null>(null);
  const [activeTrackRun, setActiveTrackRun] = useState<ActiveTrackRun | null>(null);
  const [trackSteps, setTrackSteps] = useState<CompletedTrackStep[]>([]);
  const [trackNotice, setTrackNotice] = useState<string | null>(null);
  const [lastEvaluation, setLastEvaluation] = useState<EvaluationResult | null>(null);
  const [practiceEvaluation, setPracticeEvaluation] = useState<EvaluationResult | null>(null);
  const [guidedStepIndex, setGuidedStepIndex] = useState<number | null>(null);
  const [historyState, setHistoryState] = useState<HistoryLoadResult>(EMPTY_HISTORY);
  const [theme, setTheme] = useState<ThemeMode>('light');
  const [isHydrated, setIsHydrated] = useState(false);

  const recordedExerciseIdsRef = useRef<Set<string>>(new Set());
  const questionStartedAtRef = useRef<number>(Date.now());

  // Safe client-side hydration for theme and resilient localStorage history
  useEffect(() => {
    const loaded = loadHistory();
    setHistoryState(loaded);
    setTrackSteps(loadLocalTrackSteps(null));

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

  const applyExercisePrompt = useCallback(
    (nextExercise: ExercisePrompt, allowLoupe = true) => {
      const baseState = createDefaultInstrumentState(
        nextExercise.instrumentId,
        nextExercise.variantId
      );
      const mergedState: InstrumentState = {
        ...baseState,
        ...nextExercise.initialState,
        instrumentId: nextExercise.instrumentId,
        variantId: nextExercise.variantId,
        unit: nextExercise.unit,
        magnifierOpen: allowLoupe ? Boolean(nextExercise.initialState.magnifierOpen) : false,
      };
      setInstrumentId(nextExercise.instrumentId);
      setExercise(nextExercise);
      setInstrumentState(mergedState);
      setWorkpiece(nextExercise.workpiece);
      setLastEvaluation(null);
      setPracticeEvaluation(null);
      setGuidedStepIndex(null);
      setCloudSubmitStatus(null);
      questionStartedAtRef.current = Date.now();
    },
    []
  );

  const startAssignment = useCallback(
    (assignment: MetrologyAssignment) => {
      const list = buildAssignmentExercises(assignment);
      if (list.length === 0) return;
      setActiveAssignment(assignment);
      setAssignmentExercises(list);
      setAssignmentIndex(0);
      setAssignmentNotice(null);
      setDifficultyState(assignment.difficulty);
      setMode('exercise');
      setActiveTabState('exercise');
      applyExercisePrompt(list[0], assignment.allowLoupe);
    },
    [applyExercisePrompt]
  );

  const nextAssignmentQuestion = useCallback(() => {
    if (!activeAssignment || assignmentExercises.length === 0) return;
    const nextIdx = assignmentIndex + 1;
    if (nextIdx < assignmentExercises.length) {
      setAssignmentIndex(nextIdx);
      applyExercisePrompt(assignmentExercises[nextIdx], activeAssignment.allowLoupe);
    } else {
      setAssignmentNotice(
        `Lista "${activeAssignment.title}" concluída (${assignmentExercises.length}/${assignmentExercises.length} questões)!`
      );
    }
  }, [activeAssignment, applyExercisePrompt, assignmentExercises, assignmentIndex]);

  const exitAssignment = useCallback(() => {
    setActiveAssignment(null);
    setAssignmentExercises([]);
    setAssignmentIndex(0);
    setAssignmentNotice(null);
    setCloudSubmitStatus(null);
  }, []);

  const syncTrackProgressForUser = useCallback((userId?: string | null) => {
    setTrackSteps(loadLocalTrackSteps(userId));
  }, []);

  const startTrackStep = useCallback(
    (trackId: TrackId, stepIndex: number, userId?: string | null) => {
      const effectiveUserId = userId?.trim() || 'guest-local';
      const list = buildTrackStepExercises(trackId, stepIndex, effectiveUserId);
      if (list.length === 0) return;

      // Clear any active classroom assignment so track session runs cleanly
      setActiveAssignment(null);
      setAssignmentExercises([]);
      setAssignmentIndex(0);
      setAssignmentNotice(null);
      setCloudSubmitStatus(null);
      setTrackNotice(null);

      const track = getLearningTrack(trackId);
      const step = track.steps[stepIndex];
      setActiveTrackRun({
        trackId,
        stepIndex,
        userId: effectiveUserId,
        exercises: list,
        currentIndex: 0,
        correctCount: 0,
        answeredIds: [],
      });
      if (step) {
        setDifficultyState(step.difficulty);
      }
      setMode('exercise');
      setActiveTabState('exercise');
      applyExercisePrompt(list[0], true);
    },
    [applyExercisePrompt]
  );

  const exitTrackRun = useCallback(() => {
    setActiveTrackRun(null);
    setActiveTabState('tracks');
  }, []);

  const nextTrackQuestion = useCallback(() => {
    if (!activeTrackRun) return;
    const nextIdx = activeTrackRun.currentIndex + 1;
    if (nextIdx < activeTrackRun.exercises.length) {
      setActiveTrackRun((prev) => (prev ? { ...prev, currentIndex: nextIdx } : null));
      applyExercisePrompt(activeTrackRun.exercises[nextIdx], true);
      return;
    }

    // Battery completed: evaluate and persist step score
    const result = evaluateTrackStepAttempt(
      activeTrackRun.trackId,
      activeTrackRun.stepIndex,
      activeTrackRun.correctCount,
      activeTrackRun.exercises.length
    );
    const updated = saveLocalTrackStep(
      result,
      activeTrackRun.userId === 'guest-local' ? null : activeTrackRun.userId
    );
    setTrackSteps(updated);
    const track = getLearningTrack(activeTrackRun.trackId);
    const step = track.steps[activeTrackRun.stepIndex];
    setTrackNotice(
      result.passed
        ? `Etapa "${step?.title ?? ''}" aprovada com ${result.bestScore}% (${result.correctCount}/${result.totalQuestions} acertos)! Próxima etapa liberada.`
        : `Etapa "${step?.title ?? ''}" concluída com ${result.bestScore}% (${result.correctCount}/${result.totalQuestions}). Atinge ${TRACK_PASSING_SCORE}% para desbloquear a próxima etapa.`
    );
    setActiveTrackRun(null);
    setActiveTabState('tracks');
  }, [activeTrackRun, applyExercisePrompt]);

  // Support direct deep-link from DIMENSIO portal via `?assignmentId=XYZ`
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const assignmentId = params.get('assignmentId');
    if (!assignmentId) return;

    let cancelled = false;
    void (async () => {
      try {
        const fetched = await getCloudAssignmentById(assignmentId);
        if (cancelled) return;
        if (fetched) {
          startAssignment(fetched);
        } else {
          setAssignmentNotice(
            `Atividade "${assignmentId}" não encontrada ou requer login como aluno aprovado na turma.`
          );
          setActiveTabState('home');
        }
      } catch {
        if (!cancelled) {
          setAssignmentNotice(
            `Faça login com uma conta de aluno aprovada para abrir a atividade "${assignmentId}".`
          );
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [startAssignment]);

  const launchExercise = useCallback(
    (
      targetInstrumentId: InstrumentId,
      targetDifficulty: DifficultyLevel,
      variantOverride?: string
    ) => {
      setActiveAssignment(null);
      setAssignmentExercises([]);
      setAssignmentIndex(0);
      setAssignmentNotice(null);
      const nextExercise = generateExercise(targetInstrumentId, targetDifficulty, {
        variantId: variantOverride,
      });
      applyExercisePrompt(nextExercise, true);
    },
    [applyExercisePrompt]
  );

  const selectInstrument = useCallback(
    (nextId: InstrumentId) => {
      setInstrumentId(nextId);
      setGuidedStepIndex(null);
      setPracticeEvaluation(null);
      setLastEvaluation(null);

      if (
        activeTab === 'history' ||
        activeTab === 'home' ||
        activeTab === 'classes' ||
        activeTab === 'teacher'
      ) {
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
      if (
        nextTab === 'history' ||
        nextTab === 'tracks' ||
        nextTab === 'home' ||
        nextTab === 'classes' ||
        nextTab === 'teacher' ||
        nextTab === 'credits'
      ) {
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

  const updateInstrumentState = useCallback(
    (patch: Partial<InstrumentState>) => {
      setPracticeEvaluation(null);
      setInstrumentState((prev) => {
        const sanitizedPatch: Partial<InstrumentState> = { ...patch };
        // Respect assignment loupe lock while taking a graded evaluation
        if (
          activeAssignment &&
          !activeAssignment.allowLoupe &&
          mode === 'exercise' &&
          !lastEvaluation &&
          sanitizedPatch.magnifierOpen
        ) {
          sanitizedPatch.magnifierOpen = false;
        }
        const next: InstrumentState = { ...prev, ...sanitizedPatch };
        // If the user explicitly drags or steps rawValue while coupled, release workpiece lock so controls stay responsive
        if (
          sanitizedPatch.rawValue !== undefined &&
          sanitizedPatch.coupledToWorkpiece === undefined &&
          prev.coupledToWorkpiece
        ) {
          next.coupledToWorkpiece = false;
        }
        return next;
      });
    },
    [activeAssignment, lastEvaluation, mode]
  );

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
    (
      submission: EvaluationSubmission,
      authUser?: DimensioUserProfile | null
    ): EvaluationResult | null => {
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
        const timestamp = new Date().toISOString();
        const record: PerformanceRecord = {
          id: createRecordId(),
          timestamp,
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

        // Update active track step progress when running a Learning Track battery
        if (activeTrackRun && !activeTrackRun.answeredIds.includes(exercise.id)) {
          const nextCorrect = activeTrackRun.correctCount + (result.isPassed ? 1 : 0);
          const nextAnswered = [...activeTrackRun.answeredIds, exercise.id];
          setActiveTrackRun((prev) =>
            prev
              ? {
                  ...prev,
                  correctCount: nextCorrect,
                  answeredIds: nextAnswered,
                }
              : null
          );
          if (nextAnswered.length >= activeTrackRun.exercises.length) {
            const stepEval = evaluateTrackStepAttempt(
              activeTrackRun.trackId,
              activeTrackRun.stepIndex,
              nextCorrect,
              activeTrackRun.exercises.length
            );
            const savedSteps = saveLocalTrackStep(
              stepEval,
              activeTrackRun.userId === 'guest-local' ? null : activeTrackRun.userId
            );
            setTrackSteps(savedSteps);
          }
        }

        // Sync graded assignment attempt to DIMENSIO Cloud Firestore when approved student
        if (activeAssignment && canAccessStudentClasses(authUser) && authUser) {
          const elapsed = Math.max(500, Date.now() - questionStartedAtRef.current);
          const diagnosticTag = classifyDiagnosticTag(result, {
            instrumentId: exercise.instrumentId,
            parallaxAngleDeg: effectiveInstrumentState.parallaxAngleDeg,
            cosineAngleDeg: effectiveInstrumentState.cosineAngleDeg,
          });
          void submitCloudAttempt({
            classId: activeAssignment.classId,
            assignmentId: activeAssignment.id,
            studentId: authUser.uid,
            studentName: authUser.name,
            instrumentId: exercise.instrumentId,
            variantId: exercise.variantId,
            expectedValue: exercise.expectedValue,
            submittedValue: result.submittedValue,
            isCorrect: result.isPassed,
            diagnosticTag,
            timeSpentMs: elapsed,
            timestamp,
            score: result.score,
          })
            .then(() => {
              setCloudSubmitStatus('Tentativa sincronizada com o Painel Docente DIMENSIO.');
            })
            .catch(() => {
              setCloudSubmitStatus(
                'Salvo localmente; não foi possível sincronizar esta tentativa na nuvem.'
              );
            });
        }
      }

      return result;
    },
    [
      activeAssignment,
      activeTrackRun,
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
    activeAssignment,
    assignmentExercises,
    assignmentIndex,
    assignmentNotice,
    cloudSubmitStatus,
    activeTrackRun,
    trackSteps,
    trackNotice,
    setTrackNotice,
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
    startAssignment,
    nextAssignmentQuestion,
    exitAssignment,
    syncTrackProgressForUser,
    startTrackStep,
    nextTrackQuestion,
    exitTrackRun,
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
