'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Eye,
  EyeOff,
  GraduationCap,
  KeyRound,
  Play,
  RefreshCw,
} from 'lucide-react';
import type { DimensioUserProfile } from '@/domain/auth';
import { getInstrumentCatalogEntry } from '@/domain/catalog';
import type { DimensioClass, MetrologyAssignment, MetrologyAttempt } from '@/domain/classroom';
import {
  joinClassByInviteCode,
  listAssignmentsForClass,
  listStudentAttempts,
  listStudentClasses,
} from '@/lib/firebase';

interface MyClassesPanelProps {
  user: DimensioUserProfile;
  onStartAssignment: (assignment: MetrologyAssignment) => void;
}

const DIFFICULTY_LABEL: Record<MetrologyAssignment['difficulty'], string> = {
  beginner: 'Iniciante',
  intermediate: 'Intermediário',
  advanced: 'Avançado',
};

export function MyClassesPanel({ user, onStartAssignment }: MyClassesPanelProps) {
  const [classes, setClasses] = useState<DimensioClass[]>([]);
  const [assignmentsByClass, setAssignmentsByClass] = useState<
    Record<string, MetrologyAssignment[]>
  >({});
  const [attempts, setAttempts] = useState<MetrologyAttempt[]>([]);
  const [inviteCode, setInviteCode] = useState('');
  const [loading, setLoading] = useState(true);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [enrolled, studentAttempts] = await Promise.all([
        listStudentClasses(user.uid),
        listStudentAttempts(user.uid),
      ]);
      setClasses(enrolled);
      setAttempts(studentAttempts);

      const map: Record<string, MetrologyAssignment[]> = {};
      await Promise.all(
        enrolled.map(async (cls) => {
          map[cls.id] = await listAssignmentsForClass(cls.id);
        })
      );
      setAssignmentsByClass(map);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível carregar suas turmas no momento.'
      );
    } finally {
      setLoading(false);
    }
  }, [user.uid]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleJoinClass = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    if (!inviteCode.trim()) return;
    setJoining(true);
    try {
      const joined = await joinClassByInviteCode(inviteCode, user.uid);
      setFeedback(`Matrícula confirmada na turma "${joined.name}" (${joined.inviteCode})!`);
      setInviteCode('');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Código de turma inválido.');
    } finally {
      setJoining(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <section className="rounded-sm border border-slate-700 bg-[#181C22] p-5 text-white">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-sm bg-[#D95D00] text-white">
              <GraduationCap className="h-5 w-5" />
            </div>
            <div>
              <div className="font-mono text-[10px] font-bold uppercase tracking-widest text-[#EAB308]">
                DIMENSIO • ÁREA DO ALUNO APROVADO
              </div>
              <h1 className="text-lg font-bold text-white">Minhas Turmas e Listas Avaliativas</h1>
              <p className="text-xs text-slate-300">
                {user.name} {user.registrationId ? `• Matrícula ${user.registrationId}` : ''}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void loadData()}
            className="inline-flex items-center gap-1.5 rounded-sm border border-slate-600 bg-[#222831] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-[#EAB308] hover:text-[#EAB308]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Atualizar
          </button>
        </div>

        {/* Join Class Form */}
        <form
          onSubmit={handleJoinClass}
          className="mt-4 flex flex-col gap-2 border-t border-slate-700 pt-4 sm:flex-row sm:items-center"
        >
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
            <KeyRound className="h-4 w-4 text-[#EAB308]" />
            <span>Ingressar em turma com código:</span>
          </div>
          <input
            type="text"
            value={inviteCode}
            onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
            placeholder="Ex.: DIM-48K9AB"
            className="w-full rounded-sm border border-slate-600 bg-[#11151B] px-3 py-1.5 font-mono text-xs font-bold uppercase tracking-wider text-white placeholder:font-normal placeholder:text-slate-500 focus:border-[#EAB308] focus:outline-none sm:w-52"
          />
          <button
            type="submit"
            disabled={joining}
            className="inline-flex items-center justify-center gap-1.5 rounded-sm bg-[#D95D00] px-4 py-1.5 text-xs font-bold uppercase tracking-wide text-white hover:bg-[#B84E00] disabled:opacity-50"
          >
            {joining ? 'Validando...' : 'Entrar na Turma'}
          </button>
        </form>
      </section>

      {error && (
        <div className="flex items-start gap-2 rounded-sm border border-[#DC2626]/45 bg-[#DC2626]/10 px-4 py-3 text-xs text-[#DC2626] dark:text-red-400">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {feedback && (
        <div className="flex items-start gap-2 rounded-sm border border-[#15803D]/45 bg-[#15803D]/10 px-4 py-3 text-xs text-[#15803D] dark:text-emerald-400">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {loading ? (
        <div className="rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface)] p-8 text-center text-xs text-[var(--lab-ink-muted)]">
          Carregando suas turmas e atividades de metrologia...
        </div>
      ) : classes.length === 0 ? (
        <div className="rounded-sm border border-dashed border-[var(--lab-border-strong)] bg-[var(--lab-surface)] p-8 text-center">
          <GraduationCap className="mx-auto h-8 w-8 text-[var(--lab-ink-subtle)]" />
          <h2 className="mt-2 text-sm font-bold text-[var(--lab-ink)]">
            Você ainda não ingressou em nenhuma turma
          </h2>
          <p className="mt-1 text-xs text-[var(--lab-ink-muted)]">
            Peça o código de convite (ex.: <code className="font-mono">DIM-XXXXXX</code>) ao seu
            professor e informe acima para receber suas listas avaliativas.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {classes.map((cls) => {
            const list = assignmentsByClass[cls.id] ?? [];
            return (
              <section
                key={cls.id}
                className="rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface)] shadow-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--lab-border)] bg-[var(--lab-surface-alt)] px-4 py-3">
                  <div>
                    <h2 className="text-sm font-bold text-[var(--lab-ink)]">{cls.name}</h2>
                    <p className="text-[11px] text-[var(--lab-ink-subtle)]">
                      {cls.institution} • Código:{' '}
                      <span className="font-mono font-bold text-[var(--lab-ink)]">
                        {cls.inviteCode}
                      </span>
                    </p>
                  </div>
                  <span className="rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface)] px-2 py-0.5 font-mono text-[11px] text-[var(--lab-ink-muted)]">
                    {list.length} {list.length === 1 ? 'lista ativa' : 'listas ativas'}
                  </span>
                </div>

                {list.length === 0 ? (
                  <div className="p-4 text-xs text-[var(--lab-ink-subtle)]">
                    Nenhuma lista de metrologia publicada nesta turma até o momento.
                  </div>
                ) : (
                  <div className="divide-y divide-[var(--lab-border)]">
                    {list.map((assignment) => {
                      const doneCount = attempts.filter(
                        (a) => a.assignmentId === assignment.id
                      ).length;
                      const isCompleted = doneCount >= assignment.questionCount;

                      return (
                        <div
                          key={assignment.id}
                          className="flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center"
                        >
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <ClipboardList className="h-4 w-4 text-[#D95D00]" />
                              <span className="text-sm font-bold text-[var(--lab-ink)]">
                                {assignment.title}
                              </span>
                              <span className="rounded-sm bg-[var(--lab-surface-alt)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--lab-ink-muted)]">
                                {DIFFICULTY_LABEL[assignment.difficulty]}
                              </span>
                              {isCompleted && (
                                <span className="rounded-sm bg-emerald-600/15 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                                  CONCLUÍDA ({doneCount}/{assignment.questionCount})
                                </span>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-3 text-[11px] text-[var(--lab-ink-muted)]">
                              <span>
                                {assignment.questionCount} questões • Seed{' '}
                                <code className="font-mono">{assignment.seed}</code>
                              </span>
                              <span className="inline-flex items-center gap-1">
                                {assignment.allowLoupe ? (
                                  <>
                                    <Eye className="h-3 w-3 text-[#15803D]" />
                                    Lupa liberada
                                  </>
                                ) : (
                                  <>
                                    <EyeOff className="h-3 w-3 text-[#DC2626]" />
                                    Lupa bloqueada
                                  </>
                                )}
                              </span>
                              {assignment.dueDate && (
                                <span className="inline-flex items-center gap-1">
                                  <Calendar className="h-3 w-3" />
                                  Prazo: {assignment.dueDate}
                                </span>
                              )}
                            </div>

                            <div className="flex flex-wrap gap-1 pt-0.5">
                              {assignment.instrumentIds.map((instId) => (
                                <span
                                  key={instId}
                                  className="rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface-alt)] px-1.5 py-0.5 text-[10px] text-[var(--lab-ink-muted)]"
                                >
                                  {getInstrumentCatalogEntry(instId).shortName}
                                </span>
                              ))}
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => onStartAssignment(assignment)}
                            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-sm bg-[#D95D00] px-3.5 py-2 text-xs font-bold uppercase tracking-wide text-white transition-colors hover:bg-[#B84E00]"
                          >
                            <Play className="h-3.5 w-3.5" />
                            {doneCount > 0 ? 'Continuar Lista' : 'Iniciar Lista'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
