'use client';

import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Lightbulb,
  Play,
  RefreshCw,
  Ruler,
  Square,
} from 'lucide-react';
import type {
  DifficultyLevel,
  ExercisePrompt,
  InstrumentCatalogEntry,
  InstrumentLesson,
  InstrumentReading,
  InstrumentVariantSpec,
  SessionMode,
  VirtualWorkpiece,
} from '@/domain/types';
import { formatBrazilianNumber, getUnitLabel } from '@/domain/units';

interface InstructionsPanelProps {
  mode: SessionMode;
  catalogEntry: InstrumentCatalogEntry;
  variant: InstrumentVariantSpec;
  lesson: InstrumentLesson;
  reading: InstrumentReading;
  workpiece: VirtualWorkpiece;
  difficulty: DifficultyLevel;
  exercise: ExercisePrompt | null;
  guidedStepIndex: number | null;
  onDifficultyChange: (difficulty: DifficultyLevel) => void;
  onStartNewExercise: () => void;
  onStartGuidedDemo: () => void;
  onNextGuidedStep: () => void;
  onPrevGuidedStep: () => void;
  onExitGuidedDemo: () => void;
}

type LearnSubTab = 'principle' | 'steps' | 'errors' | 'demo';

const DIFFICULTY_OPTIONS: Array<{ id: DifficultyLevel; label: string }> = [
  { id: 'beginner', label: 'Iniciante' },
  { id: 'intermediate', label: 'Intermediário' },
  { id: 'advanced', label: 'Avançado' },
];

export function InstructionsPanel({
  mode,
  catalogEntry,
  variant,
  lesson,
  reading,
  workpiece,
  difficulty,
  exercise,
  guidedStepIndex,
  onDifficultyChange,
  onStartNewExercise,
  onStartGuidedDemo,
  onNextGuidedStep,
  onPrevGuidedStep,
  onExitGuidedDemo,
}: InstructionsPanelProps) {
  const [learnTab, setLearnTab] = useState<LearnSubTab>('principle');
  const [showHint, setShowHint] = useState(false);

  // Reset hint visibility when switching exercises
  useEffect(() => {
    setShowHint(false);
  }, [exercise?.id]);

  // Automatically jump to the Guided Demo sub-tab when demo is started
  useEffect(() => {
    if (guidedStepIndex !== null) {
      setLearnTab('demo');
    }
  }, [guidedStepIndex]);

  if (mode === 'learn') {
    const demoSteps = lesson.guidedDemo.steps;
    const activeDemoStep =
      guidedStepIndex !== null ? demoSteps[guidedStepIndex] ?? null : null;

    return (
      <section
        aria-label="Módulo de autoaprendizagem"
        className="flex flex-col rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface)] shadow-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--lab-border)] px-4 py-3">
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-[var(--lab-accent)]" />
            <h2 className="text-sm font-bold text-[var(--lab-ink)]">
              Autoaprendizagem — {catalogEntry.shortName}
            </h2>
          </div>

          <div
            className="flex flex-wrap items-center gap-1"
            role="tablist"
            aria-label="Seções de estudo"
          >
            {(
              [
                { id: 'principle', label: 'Princípio' },
                { id: 'steps', label: 'Passo a Passo' },
                { id: 'errors', label: 'Fontes de Erro' },
                { id: 'demo', label: 'Demo Guiada' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={learnTab === tab.id}
                onClick={() => setLearnTab(tab.id)}
                className={`rounded-sm px-2.5 py-1 text-xs font-semibold transition-colors ${
                  learnTab === tab.id
                    ? 'bg-[var(--lab-accent)] text-white'
                    : 'bg-[var(--lab-surface-alt)] text-[var(--lab-ink-muted)] hover:text-[var(--lab-ink)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="p-4">
          {learnTab === 'principle' && (
            <div className="space-y-3">
              <p className="text-sm leading-relaxed text-[var(--lab-ink-muted)]">
                {lesson.principle}
              </p>
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface-alt)] px-3 py-2.5">
                <span className="text-xs text-[var(--lab-ink-muted)]">
                  Quer ver este instrumento sendo operado na prática?
                </span>
                <button
                  type="button"
                  onClick={onStartGuidedDemo}
                  className="inline-flex items-center gap-1.5 rounded-sm bg-[var(--lab-accent)] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[var(--lab-accent-hover)]"
                >
                  <Play className="h-3.5 w-3.5" />
                  Iniciar Demonstração Guiada
                </button>
              </div>
            </div>
          )}

          {learnTab === 'steps' && (
            <ol className="space-y-2.5">
              {lesson.readingSteps.map((stepText, idx) => (
                <li
                  key={idx}
                  className="flex items-start gap-2.5 rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface-alt)] px-3 py-2"
                >
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-sm bg-[var(--lab-accent)] font-mono text-[11px] font-bold text-white tabular-nums">
                    {idx + 1}
                  </span>
                  <span className="text-xs leading-relaxed text-[var(--lab-ink)]">
                    {stepText}
                  </span>
                </li>
              ))}
            </ol>
          )}

          {learnTab === 'errors' && (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {lesson.errorSources.map((err, idx) => (
                <div
                  key={idx}
                  className="rounded-sm border border-[var(--lab-warn)]/35 bg-[var(--lab-warn-soft)] p-3"
                >
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--lab-warn)]">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    <span>{err.title}</span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--lab-ink-muted)]">
                    {err.detail}
                  </p>
                </div>
              ))}
            </div>
          )}

          {learnTab === 'demo' && (
            <div className="space-y-3">
              <p className="text-xs leading-relaxed text-[var(--lab-ink-muted)]">
                {lesson.guidedDemo.intro}
              </p>

              {activeDemoStep && guidedStepIndex !== null ? (
                <div className="space-y-3 rounded-sm border border-[var(--lab-accent)]/40 bg-[var(--lab-surface-alt)] p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-[var(--lab-accent)] tabular-nums">
                      PASSO {guidedStepIndex + 1} DE {demoSteps.length}
                    </span>
                    <span className="rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface)] px-2 py-0.5 font-mono text-[11px] text-[var(--lab-ink-muted)]">
                      {activeDemoStep.highlightPart}
                    </span>
                  </div>

                  {/* Step progress bar */}
                  <div className="h-1.5 w-full overflow-hidden rounded-sm bg-[var(--lab-border)]">
                    <div
                      className="h-full bg-[var(--lab-accent)] transition-all duration-200"
                      style={{
                        width: `${((guidedStepIndex + 1) / demoSteps.length) * 100}%`,
                      }}
                    />
                  </div>

                  <div>
                    <h3 className="text-sm font-bold text-[var(--lab-ink)]">
                      {activeDemoStep.title}
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-[var(--lab-ink-muted)]">
                      {activeDemoStep.description}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      onClick={onExitGuidedDemo}
                      className="inline-flex items-center gap-1 rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface)] px-2.5 py-1.5 text-xs font-semibold text-[var(--lab-ink-muted)] hover:text-[var(--lab-ink)]"
                    >
                      <Square className="h-3 w-3" />
                      Encerrar
                    </button>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={guidedStepIndex === 0}
                        onClick={onPrevGuidedStep}
                        className="inline-flex items-center gap-1 rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface)] px-2.5 py-1.5 text-xs font-semibold text-[var(--lab-ink)] disabled:opacity-40"
                      >
                        <ArrowLeft className="h-3.5 w-3.5" />
                        Anterior
                      </button>

                      {guidedStepIndex < demoSteps.length - 1 ? (
                        <button
                          type="button"
                          onClick={onNextGuidedStep}
                          className="inline-flex items-center gap-1 rounded-sm bg-[var(--lab-accent)] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[var(--lab-accent-hover)]"
                        >
                          Próximo
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={onStartNewExercise}
                          className="inline-flex items-center gap-1.5 rounded-sm bg-[var(--lab-pass)] px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Praticar em Exercício
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-start gap-3 rounded-sm border border-dashed border-[var(--lab-border-strong)] bg-[var(--lab-surface-alt)] p-4">
                  <div className="text-xs text-[var(--lab-ink-muted)]">
                    A demonstração interativa ajusta automaticamente o{' '}
                    <strong className="text-[var(--lab-ink)]">{catalogEntry.shortName}</strong>{' '}
                    em {demoSteps.length} etapas para mostrar cada componente da leitura.
                  </div>
                  <button
                    type="button"
                    onClick={onStartGuidedDemo}
                    className="inline-flex items-center gap-1.5 rounded-sm bg-[var(--lab-accent)] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[var(--lab-accent-hover)]"
                  >
                    <Play className="h-3.5 w-3.5" />
                    Iniciar Demonstração Guiada
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </section>
    );
  }

  if (mode === 'exercise') {
    const unitShort = catalogEntry.canonicalUnit === 'um' ? 'µm' : catalogEntry.canonicalUnit;

    return (
      <section
        aria-label="Enunciado do exercício"
        className="flex flex-col rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface)] shadow-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--lab-border)] px-4 py-3">
          <div className="flex items-center gap-2">
            <ClipboardList className="h-4 w-4 text-[var(--lab-accent)]" />
            <h2 className="text-sm font-bold text-[var(--lab-ink)]">
              Ordem de Inspeção — Exercício
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              className="inline-flex rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface-alt)] p-0.5"
              role="group"
              aria-label="Nível de dificuldade"
            >
              {DIFFICULTY_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onDifficultyChange(opt.id)}
                  className={`rounded-sm px-2 py-1 text-[11px] font-semibold transition-colors ${
                    difficulty === opt.id
                      ? 'bg-[var(--lab-surface)] text-[var(--lab-accent)] shadow-xs'
                      : 'text-[var(--lab-ink-muted)] hover:text-[var(--lab-ink)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={onStartNewExercise}
              className="inline-flex items-center gap-1.5 rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface-alt)] px-2.5 py-1.5 text-xs font-semibold text-[var(--lab-ink)] transition-colors hover:border-[var(--lab-accent)] hover:text-[var(--lab-accent)]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Novo Exercício
            </button>
          </div>
        </div>

        <div className="space-y-3.5 p-4">
          {exercise ? (
            <>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-bold text-[var(--lab-ink)]">{exercise.title}</h3>
                  <span className="rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface-alt)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--lab-ink-muted)]">
                    Unidade: {getUnitLabel(exercise.unit)}
                  </span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-[var(--lab-ink-muted)]">
                  {exercise.instructions}
                </p>
              </div>

              {/* Technical Drawing / Blueprint Spec Box */}
              <div className="rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface-alt)] p-3">
                <div className="flex items-center justify-between gap-2 border-b border-[var(--lab-border)] pb-1.5">
                  <span className="flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--lab-ink)]">
                    <Ruler className="h-3.5 w-3.5 text-[var(--lab-accent)]" />
                    Especificação do Desenho Técnico
                  </span>
                  <span className="font-mono text-[10px] text-[var(--lab-ink-subtle)]">
                    {workpiece.name}
                  </span>
                </div>

                <div className="mt-2.5 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-[var(--lab-ink-subtle)]">
                      Cota Nominal
                    </div>
                    <div className="font-mono text-sm font-bold tabular-nums text-[var(--lab-ink)]">
                      {formatBrazilianNumber(workpiece.nominal, 2)} {unitShort}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-[var(--lab-ink-subtle)]">
                      Tolerância
                    </div>
                    <div className="font-mono text-xs font-semibold tabular-nums text-[var(--lab-ink)]">
                      +{formatBrazilianNumber(Math.abs(workpiece.toleranceUpper), 3)} /{' '}
                      {workpiece.toleranceLower < 0 ? '-' : '+'}
                      {formatBrazilianNumber(Math.abs(workpiece.toleranceLower), 3)} {unitShort}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-[var(--lab-ink-subtle)]">
                      Modelo Ativo
                    </div>
                    <div className="font-mono text-xs font-semibold text-[var(--lab-ink)]">
                      {variant.shortLabel}
                    </div>
                  </div>
                </div>
              </div>

              {/* Optional Hint Toggle */}
              <div>
                <button
                  type="button"
                  onClick={() => setShowHint((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--lab-warn)] hover:underline"
                >
                  <Lightbulb className="h-3.5 w-3.5" />
                  {showHint ? 'Ocultar Dica' : 'Ver Dica de Leitura'}
                </button>
                {showHint && (
                  <p className="mt-2 rounded-sm border border-[var(--lab-warn)]/35 bg-[var(--lab-warn-soft)] px-3 py-2 text-xs leading-relaxed text-[var(--lab-ink)]">
                    {exercise.hint}
                  </p>
                )}
              </div>
            </>
          ) : (
            <div className="text-xs text-[var(--lab-ink-muted)]">
              Clique em &ldquo;Novo Exercício&rdquo; para gerar uma tarefa de medição.
            </div>
          )}
        </div>
      </section>
    );
  }

  // FREE PRACTICE MODE
  return (
    <section
      aria-label="Decomposição da leitura e dicas rápidas"
      className="flex flex-col rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface)] shadow-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--lab-border)] px-4 py-3">
        <div className="flex items-center gap-2">
          <Ruler className="h-4 w-4 text-[var(--lab-accent)]" />
          <h2 className="text-sm font-bold text-[var(--lab-ink)]">
            Decomposição da Leitura em Tempo Real
          </h2>
        </div>

        <button
          type="button"
          onClick={onStartNewExercise}
          className="inline-flex items-center gap-1.5 rounded-sm bg-[var(--lab-accent)] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[var(--lab-accent-hover)]"
        >
          <ClipboardList className="h-3.5 w-3.5" />
          Testar meu conhecimento (Gerar Exercício)
        </button>
      </div>

      <div className="space-y-4 p-4">
        {/* Live Breakdown Steps */}
        <div>
          <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[var(--lab-ink-subtle)]">
            Cálculo da Escala ({variant.shortLabel})
          </div>
          {reading.breakdown.steps.length > 0 ? (
            <ol className="space-y-1.5">
              {reading.breakdown.steps.map((stepLine, idx) => (
                <li
                  key={idx}
                  className="flex items-start gap-2 rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface-alt)] px-3 py-1.5 font-mono text-xs tabular-nums text-[var(--lab-ink)]"
                >
                  <span className="font-bold text-[var(--lab-accent)]">{idx + 1}.</span>
                  <span>{stepLine.replace(/^\d+\.\s*/, '')}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-xs text-[var(--lab-ink-subtle)]">
              Ajuste o instrumento para visualizar os passos de leitura.
            </p>
          )}
        </div>

        {/* Quick Tips */}
        <div className="border-t border-[var(--lab-border)] pt-3">
          <div className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--lab-ink-subtle)]">
            <Lightbulb className="h-3.5 w-3.5 text-[var(--lab-warn)]" />
            <span>Dicas Rápidas de Bancada</span>
          </div>
          <ul className="space-y-1.5 text-xs text-[var(--lab-ink-muted)]">
            {lesson.readingSteps.slice(0, 3).map((tip, idx) => (
              <li key={idx} className="flex items-start gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--lab-accent)]" />
                <span>{tip}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
