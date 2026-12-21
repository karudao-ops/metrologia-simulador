'use client';

import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  EyeOff,
  Gauge,
  Search,
  Send,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import type {
  EvaluationResult,
  EvaluationSubmission,
  ExercisePrompt,
  InstrumentReading,
  InstrumentState,
  MeasurementUnit,
  SessionMode,
} from '@/domain/types';
import { formatBrazilianNumber, getUnitLabel } from '@/domain/units';
import type { WorkpieceEvaluation } from '@/domain/workpieces';

interface ResultsPanelProps {
  mode: SessionMode;
  state: InstrumentState;
  reading: InstrumentReading;
  workpieceEvaluation: WorkpieceEvaluation;
  workpieceTir: number;
  exercise: ExercisePrompt | null;
  lastEvaluation: EvaluationResult | null;
  practiceEvaluation: EvaluationResult | null;
  isAnalogInstrument?: boolean;
  onOpenLoupe?: () => void;
  onSubmitExercise: (submission: EvaluationSubmission) => void;
  onSubmitPractice: (submission: EvaluationSubmission) => void;
  onNextExercise: () => void;
}

const METRIC_LABELS: Record<string, string> = {
  ra: 'Rugosidade Ra (µm)',
  rz: 'Rugosidade Rz (µm)',
  rzRaRatio: 'Razão Rz / Ra',
  isoGrade: 'Classe ISO 1302',
  isoMaxRaUm: 'Ra Máx. da Classe (µm)',
  process: 'Processo Típico',
  application: 'Aplicação Típica',
  tir: 'Batimento TIR',
  revolutions: 'Voltas Completas',
  heightDiffMm: 'Desnível na Base (mm)',
  trueHeightDiffMm: 'Desnível Real na Base (mm)',
  apparentHeightDiffMm: 'Desnível Aparente (mm)',
  bubbleDivisions: 'Divisões da Bolha',
  sensitivityMmPerM: 'Sensibilidade (mm/m)',
  baseLengthMm: 'Comprimento da Base (mm)',
  angleDeg: 'Ângulo Equivalente (°)',
  slopePercent: 'Inclinação (%)',
  slopeMmPerM: 'Inclinação (mm/m)',
  direction: 'Sentido da Inclinação',
  cosineFactor: 'Fator Cosseno',
  cosineAngleDeg: 'Ângulo da Haste (°)',
  cosineErrorPercent: 'Erro de Cosseno (%)',
  trueDeviationMm: 'Desvio Real (mm)',
  apparentDeviationMm: 'Desvio Aparente (mm)',
  deviationFromMaster: 'Desvio do Padrão (mm)',
  apparentDeviationFromMaster: 'Desvio Aparente (mm)',
  masterRingMm: 'Anel Padrão (mm)',
  chordErrorMm: 'Erro de Corda (mm)',
  rockAngleDeg: 'Ângulo de Balanço (°)',
  inversionStatus: 'Ponto de Inversão',
  hookCompensation: 'Compensação do Gancho',
  hookCompensationMm: 'Compensação do Gancho (mm)',
  hookMovement: 'Estado do Gancho',
  tapeMode: 'Modo da Trena',
  centimeters: 'Centímetros (cm)',
  meters: 'Metros (m)',
  inchEquivalent: 'Equivalente em Pol (")',
  vernierDivisions: 'Divisões do Nônio',
  fractionNumerator: 'Numerador da Fração',
  fractionDenominator: 'Denominador da Fração',
  raw128ths: 'Contagem em 1/128"',
  sleeveIntegerMm: 'Bainha — mm Inteiros',
  halfMmContribution: 'Bainha — Meio Milímetro',
  thimbleContributionMm: 'Tambor (mm)',
  vernierContributionMm: 'Nônio da Bainha (mm)',
  invertedScale: 'Escala Invertida',
  sleeveExposedRemainingMm: 'Bainha Restante (mm)',
  mode: 'Modo de Referência',
  hold: 'Congelamento (HOLD)',
  alternateUnit: 'Unidade Alternativa',
  zeroOffsetMm: 'Deslocamento ZERO (mm)',
  zeroOffsetDeg: 'Deslocamento ZERO (°)',
  presetMm: 'Pré-ajuste PRESET (mm)',
  originMm: 'Origem Retida (mm)',
  bezelOffsetMm: 'Zero do Aro (mm)',
  dialDivisions: 'Divisões do Ponteiro',
  plungerPositionMm: 'Curso do Apalpador (mm)',
  apparentPlungerMm: 'Leitura Aparente (mm)',
  supplementaryDeg: 'Ângulo Suplementar (°)',
  complementaryDeg: 'Ângulo Complementar (°)',
  radians: 'Radianos (rad)',
  decimalDegrees: 'Graus Decimais (°)',
  dmsFormatted: 'Formato GMS',
  degrees: 'Graus (°)',
  minutes: 'Minutos (\')',
  seconds: 'Segundos (")',
  trendPercent: 'Tendência da Faixa (%)',
  cutoffMm: 'Cutoff λc (mm)',
  recommendedCutoffMm: 'λc Recomendado (mm)',
  evaluationLengthMm: 'Percurso ln (mm)',
};

const HIDDEN_METRIC_ALIASES = new Set(['raUm', 'rzUm', 'power']);

function getInputHint(unit: MeasurementUnit): string {
  switch (unit) {
    case 'mm':
      return 'Ex.: 24,65 ou 12,73';
    case 'in':
      return 'Ex.: 0,742 ou 1,250';
    case 'in-frac':
      return 'Ex.: 1 15/128 ou 7/16';
    case 'deg':
      return 'Ex.: 47 ou 37,25';
    case 'dms':
      return "Ex.: 37° 25' ou 37 25";
    case 'um':
      return 'Ex.: 1,60';
    case 'mm/m':
      return 'Ex.: 0,06 ou -0,04';
    case 'percent':
      return 'Ex.: 4,10';
  }
}

function formatMetricValue(value: number | string): string {
  if (typeof value === 'string') return value;
  if (Number.isInteger(value)) return String(value);
  return formatBrazilianNumber(value, 3);
}

function EvaluationFeedbackCard({
  evaluation,
  showNextButton,
  onNextExercise,
  showLoupeButton,
  onOpenLoupe,
}: {
  evaluation: EvaluationResult;
  showNextButton?: boolean;
  onNextExercise?: () => void;
  showLoupeButton?: boolean;
  onOpenLoupe?: () => void;
}) {
  if (!evaluation.isValidInput) {
    return (
      <div className="rounded-sm border border-[var(--lab-warn)]/45 bg-[var(--lab-warn-soft)] p-3 text-xs text-[var(--lab-warn)]">
        <div className="flex items-center gap-1.5 font-bold">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>Formato de leitura inválido</span>
        </div>
        <p className="mt-1 text-[var(--lab-ink)]">
          {evaluation.validationError ?? 'Verifique o valor digitado e tente novamente.'}
        </p>
      </div>
    );
  }

  const passed = evaluation.isPassed;

  return (
    <div
      className={`rounded-sm border p-3.5 ${
        passed
          ? 'border-[var(--lab-pass)]/45 bg-[var(--lab-pass-soft)]'
          : 'border-[var(--lab-fail)]/45 bg-[var(--lab-fail-soft)]'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          className={`flex items-center gap-1.5 text-sm font-bold ${
            passed ? 'text-[var(--lab-pass)]' : 'text-[var(--lab-fail)]'
          }`}
        >
          {passed ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <XCircle className="h-4 w-4 shrink-0" />
          )}
          <span>{passed ? 'Aprovado na Leitura' : 'Revisar Leitura'}</span>
        </div>

        <span
          className={`rounded-sm px-2 py-0.5 font-mono text-xs font-bold tabular-nums ${
            passed
              ? 'bg-[var(--lab-pass)] text-white'
              : 'bg-[var(--lab-fail)] text-white'
          }`}
        >
          {evaluation.score}/100 pts
        </span>
      </div>

      <p className="mt-1.5 text-xs text-[var(--lab-ink)]">{evaluation.summary}</p>

      <div className="mt-3 grid grid-cols-2 gap-2 rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface)] p-2.5 text-xs">
        <div>
          <div className="text-[10px] uppercase tracking-wider text-[var(--lab-ink-subtle)]">
            Referência
          </div>
          <div className="font-mono font-bold tabular-nums text-[var(--lab-ink)]">
            {evaluation.formattedReference}
          </div>
        </div>
        <div>
          <div className="text-[10px] uppercase tracking-wider text-[var(--lab-ink-subtle)]">
            Informado
          </div>
          <div className="font-mono font-bold tabular-nums text-[var(--lab-ink)]">
            {evaluation.formattedSubmitted}
          </div>
        </div>
        <div>
          <div className="text-[10px] uppercase tracking-wider text-[var(--lab-ink-subtle)]">
            Erro Absoluto
          </div>
          <div className="font-mono font-semibold tabular-nums text-[var(--lab-ink-muted)]">
            {formatBrazilianNumber(evaluation.absoluteError, 4)}
          </div>
        </div>
        <div>
          <div className="text-[10px] uppercase tracking-wider text-[var(--lab-ink-subtle)]">
            Erro Relativo
          </div>
          <div className="font-mono font-semibold tabular-nums text-[var(--lab-ink-muted)]">
            {formatBrazilianNumber(evaluation.relativeErrorPercent, 2)}%
          </div>
        </div>
      </div>

      {evaluation.conformityCorrect !== undefined && (
        <div className="mt-2 flex items-center justify-between rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface)] px-2.5 py-1.5 text-xs">
          <span className="text-[var(--lab-ink-muted)]">Julgamento Passa / Não-Passa:</span>
          <span
            className={`font-mono font-bold ${
              evaluation.conformityCorrect ? 'text-[var(--lab-pass)]' : 'text-[var(--lab-fail)]'
            }`}
          >
            {evaluation.conformityCorrect ? 'CORRETO' : 'INCORRETO'}
          </span>
        </div>
      )}

      {evaluation.diagnostics.length > 0 && (
        <div className="mt-3 space-y-1">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--lab-ink-subtle)]">
            Diagnóstico Pedagógico
          </div>
          <ul className="space-y-1 text-xs text-[var(--lab-ink)]">
            {evaluation.diagnostics.map((diag, idx) => (
              <li key={idx} className="flex items-start gap-1.5">
                <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--lab-accent)]" />
                <span>{diag}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {((showLoupeButton && onOpenLoupe) || (showNextButton && onNextExercise)) && (
        <div className="mt-3 flex flex-col gap-2">
          {showLoupeButton && onOpenLoupe && (
            <button
              type="button"
              onClick={onOpenLoupe}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-sm border border-emerald-600/40 bg-[var(--lab-surface)] px-3 py-2 text-xs font-semibold text-emerald-700 transition-colors hover:bg-emerald-500/10 dark:border-emerald-400/40 dark:text-emerald-300"
            >
              <Search className="h-3.5 w-3.5" />
              <span>Ver leitura correta na Lupa</span>
            </button>
          )}

          {showNextButton && onNextExercise && (
            <button
              type="button"
              onClick={onNextExercise}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-sm bg-[var(--lab-accent)] px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-[var(--lab-accent-hover)]"
            >
              <span>Próximo Exercício</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function ResultsPanel({
  mode,
  state,
  reading,
  workpieceEvaluation,
  workpieceTir,
  exercise,
  lastEvaluation,
  practiceEvaluation,
  isAnalogInstrument,
  onOpenLoupe,
  onSubmitExercise,
  onSubmitPractice,
  onNextExercise,
}: ResultsPanelProps) {
  const [exerciseInput, setExerciseInput] = useState('');
  const [declaredConformity, setDeclaredConformity] = useState<'pass' | 'fail' | undefined>(
    undefined
  );
  const [practiceInput, setPracticeInput] = useState('');

  useEffect(() => {
    setExerciseInput('');
    setDeclaredConformity(undefined);
  }, [exercise?.id]);

  // EXERCISE MODE
  if (mode === 'exercise') {
    const activeUnit = exercise?.unit ?? reading.unit;

    const handleExerciseSubmit = (e: React.FormEvent) => {
      e.preventDefault();
      onSubmitExercise({
        rawInput: exerciseInput,
        declaredConformity,
      });
    };

    return (
      <section
        aria-label="Registro e avaliação da medição"
        className="flex flex-col rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface)] shadow-xs"
      >
        <div className="flex items-center justify-between border-b border-[var(--lab-border)] px-4 py-3">
          <div className="flex items-center gap-2">
            <Gauge className="h-4 w-4 text-[var(--lab-accent)]" />
            <h2 className="text-sm font-bold text-[var(--lab-ink)]">
              Registro de Leitura
            </h2>
          </div>

          {!lastEvaluation && (
            <span className="inline-flex items-center gap-1 rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface-alt)] px-2 py-0.5 text-[10px] font-semibold text-[var(--lab-ink-subtle)]">
              <EyeOff className="h-3 w-3" />
              Gabarito Oculto
            </span>
          )}
        </div>

        <div className="space-y-3.5 p-4">
          <form onSubmit={handleExerciseSubmit} className="space-y-3">
            <div>
              <label
                htmlFor="exercise-reading-input"
                className="block text-xs font-semibold text-[var(--lab-ink)]"
              >
                Valor lido no instrumento ({getUnitLabel(activeUnit)})
              </label>
              <input
                id="exercise-reading-input"
                type="text"
                autoComplete="off"
                placeholder={getInputHint(activeUnit)}
                value={exerciseInput}
                onChange={(e) => setExerciseInput(e.target.value)}
                className="mt-1.5 w-full rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface-alt)] px-3 py-2 font-mono text-sm font-semibold tabular-nums text-[var(--lab-ink)] placeholder:font-normal placeholder:text-[var(--lab-ink-subtle)] focus:border-[var(--lab-accent)] focus:outline-none"
              />
              <p className="mt-1 text-[11px] text-[var(--lab-ink-subtle)]">
                Formato aceito: {getInputHint(activeUnit)}
              </p>
            </div>

            {exercise?.requiresConformityCheck && (
              <div>
                <span className="block text-xs font-semibold text-[var(--lab-ink)]">
                  Julgamento de Conformidade da Peça
                </span>
                <div className="mt-1.5 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setDeclaredConformity('pass')}
                    className={`rounded-sm border px-3 py-2 text-xs font-bold transition-colors ${
                      declaredConformity === 'pass'
                        ? 'border-[var(--lab-pass)] bg-[var(--lab-pass)] text-white'
                        : 'border-[var(--lab-border)] bg-[var(--lab-surface-alt)] text-[var(--lab-ink)] hover:border-[var(--lab-pass)]'
                    }`}
                  >
                    PASSA (Conforme)
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeclaredConformity('fail')}
                    className={`rounded-sm border px-3 py-2 text-xs font-bold transition-colors ${
                      declaredConformity === 'fail'
                        ? 'border-[var(--lab-fail)] bg-[var(--lab-fail)] text-white'
                        : 'border-[var(--lab-border)] bg-[var(--lab-surface-alt)] text-[var(--lab-ink)] hover:border-[var(--lab-fail)]'
                    }`}
                  >
                    NÃO-PASSA (Rejeitar)
                  </button>
                </div>
              </div>
            )}

            <button
              type="submit"
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-sm bg-[var(--lab-accent)] px-4 py-2.5 text-xs font-bold uppercase tracking-wide text-white transition-colors hover:bg-[var(--lab-accent-hover)]"
            >
              <Send className="h-3.5 w-3.5" />
              Registrar e Avaliar
            </button>
          </form>

          {lastEvaluation && (
            <EvaluationFeedbackCard
              evaluation={lastEvaluation}
              showNextButton
              onNextExercise={onNextExercise}
              showLoupeButton={Boolean(isAnalogInstrument && onOpenLoupe)}
              onOpenLoupe={onOpenLoupe}
            />
          )}
        </div>
      </section>
    );
  }

  // FREE PRACTICE & LEARN MODES
  const errorDelta = reading.apparentValue - reading.trueValue;
  const hasApparentError = Math.abs(errorDelta) > 1e-6;
  const secondaryEntries = Object.entries(reading.secondaryMetrics).filter(
    ([key, val]) => !HIDDEN_METRIC_ALIASES.has(key) && val !== undefined && val !== ''
  );

  const handlePracticeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmitPractice({ rawInput: practiceInput });
  };

  return (
    <section
      aria-label="Resultados e leituras em tempo real"
      className="flex flex-col rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface)] shadow-xs"
    >
      <div className="flex items-center justify-between border-b border-[var(--lab-border)] px-4 py-3">
        <div className="flex items-center gap-2">
          <Gauge className="h-4 w-4 text-[var(--lab-accent)]" />
          <h2 className="text-sm font-bold text-[var(--lab-ink)]">
            Leitura Metrológica
          </h2>
        </div>

        {reading.passFailStatus && (
          <span
            className={`rounded-sm px-2 py-0.5 font-mono text-[11px] font-bold uppercase ${
              reading.passFailStatus === 'pass'
                ? 'bg-[var(--lab-pass-soft)] text-[var(--lab-pass)]'
                : 'bg-[var(--lab-fail-soft)] text-[var(--lab-fail)]'
            }`}
          >
            {reading.passFailStatus === 'pass'
              ? 'PASSA'
              : reading.passFailStatus === 'fail-low'
                ? 'ABAIXO DO MÍN.'
                : 'ACIMA DO MÁX.'}
          </span>
        )}
      </div>

      <div className="space-y-3.5 p-4">
        {/* True vs Apparent Readout */}
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <div className="rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface-alt)] p-3">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--lab-ink-subtle)]">
              Leitura Verdadeira
            </div>
            <div className="mt-1 font-mono text-2xl font-bold tracking-tight tabular-nums text-[var(--lab-ink)]">
              {reading.formattedTrue}
            </div>
          </div>

          <div
            className={`rounded-sm border p-3 ${
              hasApparentError
                ? 'border-[var(--lab-warn)]/50 bg-[var(--lab-warn-soft)]'
                : 'border-[var(--lab-border)] bg-[var(--lab-surface-alt)]'
            }`}
          >
            <div className="flex items-center justify-between gap-1 text-[10px] font-bold uppercase tracking-wider text-[var(--lab-ink-subtle)]">
              <span>Leitura Aparente</span>
              {hasApparentError && (
                <span className="font-mono text-[var(--lab-warn)]">
                  Δ {errorDelta > 0 ? '+' : ''}
                  {formatBrazilianNumber(errorDelta, 3)}
                </span>
              )}
            </div>
            <div
              className={`mt-1 font-mono text-2xl font-bold tracking-tight tabular-nums ${
                hasApparentError ? 'text-[var(--lab-warn)]' : 'text-[var(--lab-ink)]'
              }`}
            >
              {reading.formattedApparent}
            </div>
          </div>
        </div>

        {/* Active Error Sources Banner */}
        {hasApparentError && (
          <div className="flex items-start gap-2 rounded-sm border border-[var(--lab-warn)]/40 bg-[var(--lab-warn-soft)] px-3 py-2 text-xs text-[var(--lab-ink)]">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[var(--lab-warn)]" />
            <div>
              <strong className="text-[var(--lab-warn)]">Erro de leitura ativo: </strong>
              {state.parallaxAngleDeg !== 0 && `Paralaxe (${state.parallaxAngleDeg}°). `}
              {state.cosineAngleDeg !== 0 && `Erro de cosseno (${state.cosineAngleDeg}°). `}
              {state.rockAngleDeg !== 0 && `Inclinação do súbito (${state.rockAngleDeg}°). `}
              Alinhe o operador/instrumento para eliminar o desvio.
            </div>
          </div>
        )}

        {/* Out-of-range Warning */}
        {reading.isOutOfRange && (
          <div className="flex items-start gap-2 rounded-sm border border-[var(--lab-fail)]/40 bg-[var(--lab-fail-soft)] px-3 py-2 text-xs text-[var(--lab-fail)]">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              {reading.rangeWarning ?? 'Dimensão fora da faixa nominal do instrumento.'}
            </span>
          </div>
        )}

        {/* Secondary Metrics Grid */}
        {secondaryEntries.length > 0 && (
          <div>
            <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-[var(--lab-ink-subtle)]">
              Parâmetros Complementares
            </div>
            <div className="grid grid-cols-2 gap-2">
              {secondaryEntries.map(([key, val]) => (
                <div
                  key={key}
                  className="rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface-alt)] px-2.5 py-1.5"
                >
                  <div className="truncate text-[10px] text-[var(--lab-ink-subtle)]">
                    {METRIC_LABELS[key] ?? key}
                  </div>
                  <div className="font-mono text-xs font-semibold tabular-nums text-[var(--lab-ink)]">
                    {formatMetricValue(val)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Coupled Workpiece Status */}
        {state.coupledToWorkpiece && (
          <div className="rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface-alt)] px-3 py-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-[var(--lab-ink)]">Peça Virtual Acoplada</span>
              <span
                className={`rounded-sm px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                  workpieceEvaluation.isWithinTolerance
                    ? 'bg-[var(--lab-pass-soft)] text-[var(--lab-pass)]'
                    : 'bg-[var(--lab-fail-soft)] text-[var(--lab-fail)]'
                }`}
              >
                {workpieceEvaluation.isWithinTolerance ? 'DENTRO DA TOLERÂNCIA' : 'FORA DA TOLERÂNCIA'}
              </span>
            </div>
            <div className="mt-1 flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] tabular-nums text-[var(--lab-ink-muted)]">
              <span>{workpieceEvaluation.defectSummary}</span>
              {workpieceTir > 0 && <span>TIR: {formatBrazilianNumber(workpieceTir, 3)}</span>}
            </div>
          </div>
        )}

        {/* Quick Self-Assessment Form */}
        <div className="border-t border-[var(--lab-border)] pt-3">
          <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--lab-ink-subtle)]">
            Praticar Autoavaliação Rápida
          </div>
          <form onSubmit={handlePracticeSubmit} className="flex gap-2">
            <input
              type="text"
              autoComplete="off"
              aria-label="Digite sua leitura para autoavaliação rápida"
              placeholder={getInputHint(reading.unit)}
              value={practiceInput}
              onChange={(e) => setPracticeInput(e.target.value)}
              className="min-w-0 flex-1 rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface-alt)] px-2.5 py-1.5 font-mono text-xs tabular-nums text-[var(--lab-ink)] placeholder:font-sans placeholder:text-[var(--lab-ink-subtle)] focus:border-[var(--lab-accent)] focus:outline-none"
            />
            <button
              type="submit"
              className="shrink-0 rounded-sm border border-[var(--lab-accent)] bg-[var(--lab-accent-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--lab-accent)] transition-colors hover:bg-[var(--lab-accent)] hover:text-white"
            >
              Verificar
            </button>
          </form>

          {practiceEvaluation && (
            <div className="mt-2.5">
              <EvaluationFeedbackCard evaluation={practiceEvaluation} />
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
