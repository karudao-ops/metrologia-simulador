'use client';

import { useState } from 'react';
import {
  AlertTriangle,
  Award,
  BarChart3,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Play,
  ShieldCheck,
  Trash2,
  Wrench,
} from 'lucide-react';
import { CATEGORY_METADATA, INSTRUMENT_CATALOG } from '@/domain/catalog';
import type { PerformanceSummary } from '@/domain/history';
import type {
  CategoryStats,
  DifficultyLevel,
  HistoryLoadResult,
  InstrumentCategory,
  InstrumentId,
  InstrumentStats,
} from '@/domain/types';
import { formatBrazilianNumber, formatMeasurement } from '@/domain/units';

interface HistoryDashboardProps {
  historyState: HistoryLoadResult;
  summary: PerformanceSummary;
  onExportJson: () => void;
  onClearHistory: () => void;
  onSimulateRecovery: () => void;
  onNormalizeHistory: () => void;
  onPracticeInstrument: (instrumentId: InstrumentId) => void;
}

const CATEGORIES: InstrumentCategory[] = ['linear', 'comparison', 'angular', 'level'];

const DIFFICULTY_LABELS: Record<DifficultyLevel, string> = {
  beginner: 'Iniciante',
  intermediate: 'Intermediário',
  advanced: 'Avançado',
};

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function HistoryDashboard({
  historyState,
  summary,
  onExportJson,
  onClearHistory,
  onSimulateRecovery,
  onNormalizeHistory,
  onPracticeInstrument,
}: HistoryDashboardProps) {
  const [confirmClear, setConfirmClear] = useState(false);

  const instrumentNameMap = new Map<InstrumentId, string>(
    INSTRUMENT_CATALOG.map((item) => [item.id, item.shortName])
  );

  const categoryStatsMap = new Map<InstrumentCategory, CategoryStats>(
    summary.byCategory.map((c: CategoryStats) => [c.category, c])
  );
  const instrumentStatsMap = new Map<InstrumentId, InstrumentStats>(
    summary.byInstrument.map((i: InstrumentStats) => [i.instrumentId, i])
  );

  return (
    <div className="space-y-4">
      {/* Corruption Recovery Banner */}
      {historyState.wasRecovered && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-[var(--lab-warn)]/50 bg-[var(--lab-warn-soft)] px-4 py-3 text-xs"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--lab-warn)]" />
            <div>
              <div className="font-bold text-[var(--lab-warn)]">
                Recuperação Automática de Histórico Ativada
              </div>
              <p className="mt-0.5 text-[var(--lab-ink)]">
                {historyState.warningMessage ??
                  `Foram ignorados ${historyState.corruptedCount} registro(s) corrompido(s) no armazenamento local. Os registros íntegros foram preservados com segurança.`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onNormalizeHistory}
            className="inline-flex items-center gap-1.5 rounded-sm border border-[var(--lab-warn)] bg-[var(--lab-surface)] px-2.5 py-1.5 font-semibold text-[var(--lab-warn)] hover:bg-[var(--lab-warn)] hover:text-white"
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            Limpar Alerta e Salvar Íntegro
          </button>
        </div>
      )}

      {/* Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface)] px-4 py-3">
        <div className="flex items-center gap-2.5">
          <BarChart3 className="h-5 w-5 text-[var(--lab-accent)]" />
          <div>
            <h1 className="text-base font-bold text-[var(--lab-ink)]">
              Histórico e Desempenho Metrológico
            </h1>
            <p className="text-xs text-[var(--lab-ink-subtle)]">
              Acompanhamento de precisão por categoria, instrumento e evolução das medições avaliadas.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onSimulateRecovery}
            title="Simula registros corrompidos no localStorage preservando seus dados válidos para validar a recuperação"
            className="inline-flex items-center gap-1.5 rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface-alt)] px-2.5 py-1.5 text-xs font-medium text-[var(--lab-ink-muted)] transition-colors hover:border-[var(--lab-warn)] hover:text-[var(--lab-warn)]"
          >
            <Wrench className="h-3.5 w-3.5" />
            Testar Recuperação
          </button>

          <button
            type="button"
            onClick={onExportJson}
            disabled={historyState.records.length === 0}
            className="inline-flex items-center gap-1.5 rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface-alt)] px-3 py-1.5 text-xs font-semibold text-[var(--lab-ink)] transition-colors hover:border-[var(--lab-accent)] hover:text-[var(--lab-accent)] disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" />
            Exportar JSON
          </button>

          {!confirmClear ? (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              disabled={historyState.records.length === 0}
              className="inline-flex items-center gap-1.5 rounded-sm border border-[var(--lab-fail)]/40 bg-[var(--lab-fail-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--lab-fail)] transition-colors hover:bg-[var(--lab-fail)] hover:text-white disabled:opacity-40"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Limpar Histórico
            </button>
          ) : (
            <div className="inline-flex items-center gap-1.5 rounded-sm border border-[var(--lab-fail)] bg-[var(--lab-fail-soft)] px-2 py-1 text-xs">
              <span className="font-semibold text-[var(--lab-fail)]">Confirmar?</span>
              <button
                type="button"
                onClick={() => {
                  onClearHistory();
                  setConfirmClear(false);
                }}
                className="rounded-sm bg-[var(--lab-fail)] px-2 py-0.5 font-semibold text-white"
              >
                Apagar Tudo
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface)] px-2 py-0.5 font-semibold text-[var(--lab-ink)]"
              >
                Cancelar
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Overall KPIs */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface)] p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-[var(--lab-ink-subtle)]">
            <span>Total de Medições</span>
            <ClipboardCheck className="h-4 w-4 text-[var(--lab-accent)]" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-[var(--lab-ink)]">
            {summary.totalAttempts}
          </div>
        </div>

        <div className="rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface)] p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-[var(--lab-ink-subtle)]">
            <span>Taxa de Acerto</span>
            <CheckCircle2 className="h-4 w-4 text-[var(--lab-pass)]" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-[var(--lab-pass)]">
            {formatBrazilianNumber(summary.overallAccuracyPercent, 1)}%
          </div>
        </div>

        <div className="rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface)] p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-[var(--lab-ink-subtle)]">
            <span>Nota Média</span>
            <Award className="h-4 w-4 text-[var(--lab-warn)]" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-[var(--lab-ink)]">
            {formatBrazilianNumber(summary.averageScore, 1)}
            <span className="ml-1 text-xs font-normal text-[var(--lab-ink-subtle)]">/ 100</span>
          </div>
        </div>

        <div className="rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface)] p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-[var(--lab-ink-subtle)]">
            <span>Aprovações</span>
            <ShieldCheck className="h-4 w-4 text-[var(--lab-pass)]" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-[var(--lab-ink)]">
            {summary.totalPassed}
            <span className="ml-1 text-xs font-normal text-[var(--lab-ink-subtle)]">
              / {summary.totalAttempts}
            </span>
          </div>
        </div>
      </div>

      {/* Performance by Category */}
      <section className="rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface)] p-4">
        <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--lab-ink-subtle)]">
          Desempenho por Categoria
        </h2>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {CATEGORIES.map((category) => {
            const meta = CATEGORY_METADATA[category];
            const stat = categoryStatsMap.get(category);
            const attempts = stat?.attempts ?? 0;
            const accuracy = stat?.accuracyPercent ?? 0;
            const avgScore = stat?.averageScore ?? 0;

            return (
              <div
                key={category}
                className="rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface-alt)] p-3"
              >
                <div className="text-xs font-bold text-[var(--lab-ink)]">{meta.label}</div>
                <div className="mt-2 flex items-baseline justify-between font-mono text-xs tabular-nums">
                  <span className="text-[var(--lab-ink-subtle)]">{attempts} tent.</span>
                  <span className="font-bold text-[var(--lab-ink)]">
                    {attempts > 0 ? `${formatBrazilianNumber(accuracy, 0)}% acerto` : 'Sem dados'}
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-sm bg-[var(--lab-border)]">
                  <div
                    className={`h-full transition-all ${
                      accuracy >= 70
                        ? 'bg-[var(--lab-pass)]'
                        : accuracy >= 45
                          ? 'bg-[var(--lab-warn)]'
                          : 'bg-[var(--lab-accent)]'
                    }`}
                    style={{ width: `${attempts > 0 ? accuracy : 0}%` }}
                  />
                </div>
                {attempts > 0 && (
                  <div className="mt-1.5 font-mono text-[11px] tabular-nums text-[var(--lab-ink-subtle)]">
                    Nota média: {formatBrazilianNumber(avgScore, 1)}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Performance by Instrument Table */}
      <section className="overflow-hidden rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface)]">
        <div className="border-b border-[var(--lab-border)] px-4 py-3">
          <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--lab-ink-subtle)]">
            Desempenho por Instrumento
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--lab-border)] bg-[var(--lab-surface-alt)] text-[10px] uppercase tracking-wider text-[var(--lab-ink-subtle)]">
                <th className="px-4 py-2.5 font-bold">Instrumento</th>
                <th className="px-3 py-2.5 font-bold">Tentativas</th>
                <th className="px-3 py-2.5 font-bold">Acertos</th>
                <th className="px-3 py-2.5 font-bold">Taxa</th>
                <th className="px-3 py-2.5 font-bold">Nota Média</th>
                <th className="px-3 py-2.5 font-bold">Erro Médio Abs.</th>
                <th className="px-4 py-2.5 text-right font-bold">Ação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--lab-border)]">
              {INSTRUMENT_CATALOG.map((item) => {
                const stat = instrumentStatsMap.get(item.id);
                const hasData = stat && stat.attempts > 0;
                return (
                  <tr
                    key={item.id}
                    className="transition-colors hover:bg-[var(--lab-surface-alt)]/60"
                  >
                    <td className="px-4 py-2.5 font-semibold text-[var(--lab-ink)]">
                      {item.shortName}
                    </td>
                    <td className="px-3 py-2.5 font-mono tabular-nums text-[var(--lab-ink-muted)]">
                      {hasData ? stat.attempts : '—'}
                    </td>
                    <td className="px-3 py-2.5 font-mono tabular-nums text-[var(--lab-ink-muted)]">
                      {hasData ? stat.passed : '—'}
                    </td>
                    <td className="px-3 py-2.5 font-mono font-semibold tabular-nums">
                      {hasData ? (
                        <span
                          className={
                            stat.accuracyPercent >= 70
                              ? 'text-[var(--lab-pass)]'
                              : stat.accuracyPercent >= 45
                                ? 'text-[var(--lab-warn)]'
                                : 'text-[var(--lab-fail)]'
                          }
                        >
                          {formatBrazilianNumber(stat.accuracyPercent, 1)}%
                        </span>
                      ) : (
                        <span className="text-[var(--lab-ink-subtle)]">—</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 font-mono tabular-nums text-[var(--lab-ink-muted)]">
                      {hasData ? formatBrazilianNumber(stat.averageScore, 1) : '—'}
                    </td>
                    <td className="px-3 py-2.5 font-mono tabular-nums text-[var(--lab-ink-muted)]">
                      {hasData ? formatBrazilianNumber(stat.averageAbsoluteError, 4) : '—'}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => onPracticeInstrument(item.id)}
                        className="inline-flex items-center gap-1 rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface-alt)] px-2 py-1 text-[11px] font-semibold text-[var(--lab-ink)] transition-colors hover:border-[var(--lab-accent)] hover:text-[var(--lab-accent)]"
                      >
                        <Play className="h-3 w-3" />
                        Praticar
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Recent Attempts Log */}
      <section className="overflow-hidden rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface)]">
        <div className="border-b border-[var(--lab-border)] px-4 py-3">
          <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--lab-ink-subtle)]">
            Registro de Tentativas Recentes ({historyState.records.length})
          </h2>
        </div>

        {historyState.records.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 px-4 py-10 text-center">
            <p className="text-sm font-medium text-[var(--lab-ink-muted)]">
              Nenhuma medição avaliada registrada ainda.
            </p>
            <p className="max-w-md text-xs text-[var(--lab-ink-subtle)]">
              Complete exercícios no modo Exercícios para acompanhar sua precisão, identificar erros recorrentes e exportar relatórios.
            </p>
            <button
              type="button"
              onClick={() => onPracticeInstrument('caliper')}
              className="inline-flex items-center gap-1.5 rounded-sm bg-[var(--lab-accent)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--lab-accent-hover)]"
            >
              <Play className="h-3.5 w-3.5" />
              Iniciar Primeiro Exercício
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--lab-border)] bg-[var(--lab-surface-alt)] text-[10px] uppercase tracking-wider text-[var(--lab-ink-subtle)]">
                  <th className="px-4 py-2.5 font-bold">Data/Hora</th>
                  <th className="px-3 py-2.5 font-bold">Instrumento</th>
                  <th className="px-3 py-2.5 font-bold">Nível</th>
                  <th className="px-3 py-2.5 font-bold">Referência</th>
                  <th className="px-3 py-2.5 font-bold">Informado</th>
                  <th className="px-3 py-2.5 font-bold">Erro Abs.</th>
                  <th className="px-3 py-2.5 font-bold">Nota</th>
                  <th className="px-4 py-2.5 text-right font-bold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--lab-border)]">
                {historyState.records.slice(0, 30).map((rec) => (
                  <tr
                    key={rec.id}
                    className="transition-colors hover:bg-[var(--lab-surface-alt)]/60"
                  >
                    <td className="whitespace-nowrap px-4 py-2 font-mono text-[11px] tabular-nums text-[var(--lab-ink-subtle)]">
                      {formatDateTime(rec.timestamp)}
                    </td>
                    <td className="px-3 py-2 font-semibold text-[var(--lab-ink)]">
                      {instrumentNameMap.get(rec.instrumentId) ?? rec.instrumentId}
                    </td>
                    <td className="px-3 py-2 text-[var(--lab-ink-muted)]">
                      {DIFFICULTY_LABELS[rec.difficulty]}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 font-mono tabular-nums text-[var(--lab-ink)]">
                      {formatMeasurement(rec.expectedValue, rec.unit, 0.01)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 font-mono tabular-nums text-[var(--lab-ink)]">
                      {formatMeasurement(rec.submittedValue, rec.unit, 0.01)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 font-mono tabular-nums text-[var(--lab-ink-muted)]">
                      {formatBrazilianNumber(rec.absoluteError, 4)}
                    </td>
                    <td className="px-3 py-2 font-mono font-bold tabular-nums text-[var(--lab-ink)]">
                      {rec.score}
                    </td>
                    <td className="px-4 py-2 text-right">
                      <span
                        className={`inline-block rounded-sm px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                          rec.isPassed
                            ? 'bg-[var(--lab-pass-soft)] text-[var(--lab-pass)]'
                            : 'bg-[var(--lab-fail-soft)] text-[var(--lab-fail)]'
                        }`}
                      >
                        {rec.isPassed ? 'Aprovado' : 'Revisar'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
