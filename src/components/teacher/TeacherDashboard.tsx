'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BarChart3,
  Check,
  CheckCircle2,
  ClipboardList,
  Copy,
  Download,
  Eye,
  EyeOff,
  Link2,
  Plus,
  Printer,
  RefreshCw,
  Shield,
  Users,
} from 'lucide-react';
import {
  canManageUsers,
  filterDimensioUsers,
  ROLE_LABELS,
  STATUS_LABELS,
  validateAdminUserUpdate,
  type DimensioAccountStatus,
  type DimensioUserProfile,
  type DimensioUserRole,
} from '@/domain/auth';
import { INSTRUMENT_CATALOG } from '@/domain/catalog';
import {
  aggregateDiagnosticErrors,
  computeClassMetrics,
  DIAGNOSTIC_TAG_METADATA,
  exportClassReportCsv,
  type DimensioClass,
  type MetrologyAssignment,
  type MetrologyAttempt,
} from '@/domain/classroom';
import type { DifficultyLevel, InstrumentId } from '@/domain/types';
import {
  createCloudAssignment,
  createCloudClass,
  listAllDimensioUsers,
  listAssignmentsForClass,
  listClassAttempts,
  listTeacherClasses,
  updateDimensioUserAccess,
} from '@/lib/firebase';

interface TeacherDashboardProps {
  user: DimensioUserProfile;
  onPreviewAssignment: (assignment: MetrologyAssignment) => void;
}

type TeacherTab = 'classes' | 'assignments' | 'reports' | 'users';

const DIFFICULTY_OPTIONS: Array<{ id: DifficultyLevel; label: string }> = [
  { id: 'beginner', label: 'Iniciante' },
  { id: 'intermediate', label: 'Intermediário' },
  { id: 'advanced', label: 'Avançado' },
];

export function TeacherDashboard({
  user,
  onPreviewAssignment,
}: TeacherDashboardProps) {
  const isAdmin = canManageUsers(user);
  const [activeSubTab, setActiveSubTab] = useState<TeacherTab>('classes');

  // Cloud data state
  const [classes, setClasses] = useState<DimensioClass[]>([]);
  const [selectedClassId, setSelectedClassId] = useState<string>('');
  const [assignments, setAssignments] = useState<MetrologyAssignment[]>([]);
  const [attempts, setAttempts] = useState<MetrologyAttempt[]>([]);
  const [allUsers, setAllUsers] = useState<DimensioUserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Create class form
  const [newClassName, setNewClassName] = useState('');
  const [newInstitution, setNewInstitution] = useState('SENAI • DIMENSIO');
  const [creatingClass, setCreatingClass] = useState(false);

  // Create assignment form
  const [assignTitle, setAssignTitle] = useState('');
  const [assignDifficulty, setAssignDifficulty] = useState<DifficultyLevel>('intermediate');
  const [assignCount, setAssignCount] = useState(6);
  const [assignAllowLoupe, setAssignAllowLoupe] = useState(true);
  const [assignDueDate, setAssignDueDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 7);
    return d.toISOString().slice(0, 10);
  });
  const [assignSeed, setAssignSeed] = useState<number>(() =>
    Math.floor(100000 + Math.random() * 899999)
  );
  const [selectedInstruments, setSelectedInstruments] = useState<InstrumentId[]>([
    'caliper',
    'micrometer',
    'dial-indicator',
  ]);
  const [creatingAssign, setCreatingAssign] = useState(false);

  // Admin user directory filters
  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState<DimensioUserRole | 'all'>('all');
  const [userStatusFilter, setUserStatusFilter] = useState<DimensioAccountStatus | 'all'>('all');

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [clsList, usersList] = await Promise.all([
        listTeacherClasses(user.uid, isAdmin),
        listAllDimensioUsers(),
      ]);
      setClasses(clsList);
      setAllUsers(usersList);

      const activeId =
        clsList.find((c) => c.id === selectedClassId)?.id ?? clsList[0]?.id ?? '';
      setSelectedClassId(activeId);

      if (activeId) {
        const [assignList, attemptList] = await Promise.all([
          listAssignmentsForClass(activeId),
          listClassAttempts(activeId),
        ]);
        setAssignments(assignList);
        setAttempts(attemptList);
      } else {
        setAssignments([]);
        setAttempts([]);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Erro ao carregar dados do Painel Docente DIMENSIO.'
      );
    } finally {
      setLoading(false);
    }
  }, [isAdmin, selectedClassId, user.uid]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  const handleSelectClass = async (classId: string) => {
    setSelectedClassId(classId);
    setError(null);
    try {
      const [assignList, attemptList] = await Promise.all([
        listAssignmentsForClass(classId),
        listClassAttempts(classId),
      ]);
      setAssignments(assignList);
      setAttempts(attemptList);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao trocar de turma.');
    }
  };

  const selectedClass = useMemo(
    () => classes.find((c) => c.id === selectedClassId) ?? null,
    [classes, selectedClassId]
  );

  const usersById = useMemo(
    () => new Map<string, DimensioUserProfile>(allUsers.map((u) => [u.uid, u])),
    [allUsers]
  );

  const assignmentCountMap = useMemo(() => {
    const map: Record<string, number> = {};
    for (const a of assignments) {
      map[a.id] = a.questionCount;
    }
    return map;
  }, [assignments]);

  const classMetrics = useMemo(
    () => computeClassMetrics(attempts, { assignmentQuestionCountById: assignmentCountMap }),
    [assignmentCountMap, attempts]
  );

  const diagnosticErrors = useMemo(() => aggregateDiagnosticErrors(attempts), [attempts]);

  const filteredUsers = useMemo(
    () =>
      filterDimensioUsers(allUsers, {
        query: userSearch,
        role: userRoleFilter,
        status: userStatusFilter,
      }),
    [allUsers, userRoleFilter, userSearch, userStatusFilter]
  );

  const pendingUserCount = useMemo(
    () => allUsers.filter((u) => u.status === 'pending').length,
    [allUsers]
  );

  const copyToClipboard = async (value: string, key: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(key);
      setTimeout(() => setCopiedId((prev) => (prev === key ? null : prev)), 2000);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const handleCreateClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newClassName.trim()) return;
    setCreatingClass(true);
    setError(null);
    setNotice(null);
    try {
      const created = await createCloudClass({
        name: newClassName,
        institution: newInstitution,
        teacherId: user.uid,
      });
      setClasses((prev) => [created, ...prev]);
      setSelectedClassId(created.id);
      setAssignments([]);
      setAttempts([]);
      setNewClassName('');
      setNotice(
        `Turma "${created.name}" criada com módulo Metrologia ativo. Código de convite: ${created.inviteCode}`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível criar a turma.');
    } finally {
      setCreatingClass(false);
    }
  };

  const toggleInstrument = (id: InstrumentId) => {
    setSelectedInstruments((prev) =>
      prev.includes(id)
        ? prev.length > 1
          ? prev.filter((item) => item !== id)
          : prev
        : [...prev, id]
    );
  };

  const handleCreateAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClass) {
      setError('Crie ou selecione uma turma antes de gerar uma lista.');
      return;
    }
    if (!assignTitle.trim()) {
      setError('Informe um título para a lista de exercícios.');
      return;
    }
    setCreatingAssign(true);
    setError(null);
    setNotice(null);
    try {
      const created = await createCloudAssignment({
        classId: selectedClass.id,
        teacherId: user.uid,
        title: assignTitle.trim(),
        seed: Number.isFinite(assignSeed) ? Math.trunc(assignSeed) : 202601,
        instrumentIds: selectedInstruments,
        difficulty: assignDifficulty,
        allowLoupe: assignAllowLoupe,
        questionCount: Math.max(1, Math.min(20, assignCount)),
        dueDate: assignDueDate,
      });
      setAssignments((prev) => [created, ...prev]);
      setAssignTitle('');
      setAssignSeed(Math.floor(100000 + Math.random() * 899999));
      setNotice(
        `Lista "${created.title}" publicada com seed ${created.seed}. Copie o link direto ?assignmentId=${created.id} para o portal DIMENSIO.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível criar a lista.');
    } finally {
      setCreatingAssign(false);
    }
  };

  const handleAdminUserChange = async (
    target: DimensioUserProfile,
    patch: { role?: DimensioUserRole; status?: DimensioAccountStatus }
  ) => {
    setError(null);
    setNotice(null);
    const check = validateAdminUserUpdate(user.uid, target, allUsers, patch);
    if (!check.allowed) {
      setError(check.error ?? 'Operação bloqueada.');
      return;
    }
    try {
      await updateDimensioUserAccess(target.uid, patch);
      setAllUsers((prev) =>
        prev.map((u) => (u.uid === target.uid ? { ...u, ...patch } : u))
      );
      setNotice(`Perfil de ${target.name} atualizado com sucesso.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao atualizar usuário.');
    }
  };

  const handleExportCsv = () => {
    const className = selectedClass?.name ?? 'Turma MetroLab';
    const csv = exportClassReportCsv(className, classMetrics);
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `dimensio-metrolab-pauta-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
  };

  const handlePrintPdf = () => {
    setActiveSubTab('reports');
    setTimeout(() => {
      window.print();
    }, 120);
  };

  const buildDirectAssignmentUrl = (assignmentId: string): string => {
    if (typeof window === 'undefined') return `?assignmentId=${assignmentId}`;
    return `${window.location.origin}/?assignmentId=${assignmentId}`;
  };

  const mostCritical = classMetrics.criticalInstruments[0] ?? null;

  return (
    <div className="space-y-5">
      {/* Unified Print Header (only visible in @media print PDF export) */}
      <div className="print-only-header hidden border-b-2 border-[#181C22] pb-3">
        <div className="flex items-center justify-between">
          <div>
            <div className="font-mono text-xs font-bold uppercase tracking-widest text-[#B45309]">
              DIMENSIO • MetroLab — Boletim Oficial de Desempenho Metrológico
            </div>
            <h1 className="text-xl font-bold text-[#111827]">
              Turma: {selectedClass?.name ?? 'Geral'} ({selectedClass?.institution ?? 'DIMENSIO'})
            </h1>
          </div>
          <div className="text-right font-mono text-xs text-[#334155]">
            <div>Docente: {user.name}</div>
            <div>Emitido em: {new Date().toLocaleDateString('pt-BR')}</div>
          </div>
        </div>
      </div>

      {/* DIMENSIO Charcoal Header */}
      <section className="no-print overflow-hidden rounded-sm border border-slate-700 bg-[#181C22] text-white shadow-md">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-700/80 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-sm border border-[#D4A017]/50 bg-[#222831] text-[#EAB308]">
              <Award className="h-5 w-5" />
            </div>
            <div>
              <div className="font-mono text-[10px] font-bold uppercase tracking-widest text-[#EAB308]">
                DIMENSIO • PAINEL DOCENTE DE METROLOGIA
              </div>
              <h1 className="text-lg font-bold text-white">
                Gestão de Turmas, Listas Determinísticas e Relatórios
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {classes.length > 0 && (
              <select
                aria-label="Selecionar turma ativa"
                value={selectedClassId}
                onChange={(e) => void handleSelectClass(e.target.value)}
                className="rounded-sm border border-slate-600 bg-[#222831] px-3 py-1.5 text-xs font-semibold text-white focus:border-[#EAB308] focus:outline-none"
              >
                {classes.map((cls) => (
                  <option key={cls.id} value={cls.id}>
                    {cls.name} ({cls.inviteCode})
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={() => void loadWorkspace()}
              className="inline-flex items-center gap-1.5 rounded-sm border border-slate-600 bg-[#222831] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-[#EAB308] hover:text-[#EAB308]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Sincronizar
            </button>
          </div>
        </div>

        {/* Sub-Navigation Bar */}
        <div className="flex flex-wrap items-center gap-1 bg-[#222831] px-4 py-2">
          {(
            [
              { id: 'classes', label: 'Turmas & Convites', icon: Users },
              { id: 'assignments', label: 'Gerador de Listas (Seed)', icon: ClipboardList },
              { id: 'reports', label: 'Relatórios & Erros', icon: BarChart3 },
              ...(isAdmin
                ? [{ id: 'users' as const, label: 'Aprovação & Usuários', icon: Shield }]
                : []),
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeSubTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveSubTab(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-sm px-3 py-1.5 text-xs font-bold transition-colors ${
                  active
                    ? 'bg-[#D4A017] text-[#111827]'
                    : 'text-slate-300 hover:bg-slate-700/60 hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
                {tab.id === 'users' && pendingUserCount > 0 && (
                  <span className="rounded-sm bg-[#DC2626] px-1.5 py-0.2 font-mono text-[10px] font-bold text-white">
                    {pendingUserCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>

      {error && (
        <div className="no-print flex items-start gap-2 rounded-sm border border-[#DC2626]/50 bg-[#DC2626]/10 px-4 py-3 text-xs text-[#DC2626] dark:text-red-400">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="no-print flex items-start gap-2 rounded-sm border border-[#D4A017]/50 bg-[#D4A017]/10 px-4 py-3 text-xs text-[#B45309] dark:text-[#EAB308]">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* ==================== TAB 1: CLASSES ==================== */}
      {activeSubTab === 'classes' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <form
            onSubmit={handleCreateClass}
            className="space-y-3 rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface)] p-5 lg:col-span-5"
          >
            <div className="flex items-center gap-2 border-b border-[var(--lab-border)] pb-2.5">
              <Plus className="h-4 w-4 text-[#D4A017]" />
              <h2 className="text-sm font-bold text-[var(--lab-ink)]">
                Criar Nova Turma DIMENSIO
              </h2>
            </div>

            <div>
              <label
                htmlFor="cls-name"
                className="block text-xs font-semibold text-[var(--lab-ink)]"
              >
                Nome da Turma / Unidade Curricular
              </label>
              <input
                id="cls-name"
                type="text"
                required
                value={newClassName}
                onChange={(e) => setNewClassName(e.target.value)}
                placeholder="Ex.: Técnico em Mecânica — Metrologia 2026"
                className="mt-1 w-full rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface-alt)] px-3 py-2 text-sm text-[var(--lab-ink)] focus:border-[#D4A017] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="cls-inst"
                className="block text-xs font-semibold text-[var(--lab-ink)]"
              >
                Instituição / Escola
              </label>
              <input
                id="cls-inst"
                type="text"
                value={newInstitution}
                onChange={(e) => setNewInstitution(e.target.value)}
                placeholder="Ex.: SENAI Roberto Simonsen"
                className="mt-1 w-full rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface-alt)] px-3 py-2 text-sm text-[var(--lab-ink)] focus:border-[#D4A017] focus:outline-none"
              />
            </div>

            <div className="rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface-alt)] px-3 py-2 text-[11px] text-[var(--lab-ink-muted)]">
              O módulo <code className="font-mono font-bold text-[#D95D00]">metrology</code> será
              habilitado automaticamente junto a um código de convite exclusivo.
            </div>

            <button
              type="submit"
              disabled={creatingClass}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-sm bg-[#181C22] px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-[#EAB308] transition-colors hover:bg-[#222831] disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              {creatingClass ? 'Criando Turma...' : 'Criar Turma e Gerar Código'}
            </button>
          </form>

          <div className="space-y-4 lg:col-span-7">
            <div className="rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface)]">
              <div className="flex items-center justify-between border-b border-[var(--lab-border)] bg-[var(--lab-surface-alt)] px-4 py-3">
                <h2 className="text-sm font-bold text-[var(--lab-ink)]">
                  Turmas Ativas ({classes.length})
                </h2>
              </div>

              {classes.length === 0 ? (
                <div className="p-6 text-center text-xs text-[var(--lab-ink-subtle)]">
                  Nenhuma turma cadastrada ainda. Crie sua primeira turma ao lado.
                </div>
              ) : (
                <div className="divide-y divide-[var(--lab-border)]">
                  {classes.map((cls) => {
                    const isSelected = cls.id === selectedClassId;
                    return (
                      <div
                        key={cls.id}
                        className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3 ${
                          isSelected ? 'bg-[#D4A017]/10' : ''
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => void handleSelectClass(cls.id)}
                          className="text-left"
                        >
                          <div className="text-sm font-bold text-[var(--lab-ink)]">{cls.name}</div>
                          <div className="text-[11px] text-[var(--lab-ink-subtle)]">
                            {cls.institution} • {cls.studentIds.length}{' '}
                            {cls.studentIds.length === 1 ? 'aluno' : 'alunos'}
                          </div>
                        </button>

                        <div className="flex items-center gap-2">
                          <span className="rounded-sm border border-slate-600 bg-[#181C22] px-2.5 py-1 font-mono text-xs font-bold tracking-wider text-[#EAB308]">
                            {cls.inviteCode}
                          </span>
                          <button
                            type="button"
                            onClick={() => void copyToClipboard(cls.inviteCode, `code-${cls.id}`)}
                            className="inline-flex items-center gap-1 rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface-alt)] px-2.5 py-1 text-xs font-semibold text-[var(--lab-ink)] hover:border-[#D4A017]"
                          >
                            {copiedId === `code-${cls.id}` ? (
                              <>
                                <Check className="h-3.5 w-3.5 text-[#15803D]" />
                                Copiado
                              </>
                            ) : (
                              <>
                                <Copy className="h-3.5 w-3.5" />
                                Copiar Código
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {selectedClass && (
              <div className="rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface)]">
                <div className="border-b border-[var(--lab-border)] bg-[var(--lab-surface-alt)] px-4 py-2.5">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--lab-ink)]">
                    Alunos Matriculados em {selectedClass.name} ({selectedClass.studentIds.length})
                  </h3>
                </div>
                {selectedClass.studentIds.length === 0 ? (
                  <div className="p-4 text-xs text-[var(--lab-ink-subtle)]">
                    Compartilhe o código{' '}
                    <strong className="font-mono text-[var(--lab-ink)]">
                      {selectedClass.inviteCode}
                    </strong>{' '}
                    para que alunos aprovados ingressem pela aba &ldquo;Minhas Turmas&rdquo;.
                  </div>
                ) : (
                  <ul className="divide-y divide-[var(--lab-border)]">
                    {selectedClass.studentIds.map((sid) => {
                      const stu = usersById.get(sid);
                      return (
                        <li
                          key={sid}
                          className="flex items-center justify-between px-4 py-2.5 text-xs"
                        >
                          <div>
                            <div className="font-semibold text-[var(--lab-ink)]">
                              {stu?.name ?? sid}
                            </div>
                            <div className="text-[11px] text-[var(--lab-ink-subtle)]">
                              {stu?.email ?? 'Usuário DIMENSIO'}{' '}
                              {stu?.registrationId ? `• Matrícula ${stu.registrationId}` : ''}
                            </div>
                          </div>
                          <span className="rounded-sm bg-emerald-600/15 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                            {stu ? STATUS_LABELS[stu.status] : 'Matriculado'}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== TAB 2: DETERMINISTIC ASSIGNMENTS ==================== */}
      {activeSubTab === 'assignments' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <form
            onSubmit={handleCreateAssignment}
            className="space-y-3.5 rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface)] p-5 lg:col-span-6"
          >
            <div className="flex items-center justify-between border-b border-[var(--lab-border)] pb-2.5">
              <h2 className="text-sm font-bold text-[var(--lab-ink)]">
                Gerador de Lista Determinística (Seed)
              </h2>
              <span className="font-mono text-[10px] text-[var(--lab-ink-subtle)]">
                Turma: {selectedClass?.name ?? 'Nenhuma'}
              </span>
            </div>

            <div>
              <label
                htmlFor="assign-title"
                className="block text-xs font-semibold text-[var(--lab-ink)]"
              >
                Título da Lista Avaliativa
              </label>
              <input
                id="assign-title"
                type="text"
                required
                value={assignTitle}
                onChange={(e) => setAssignTitle(e.target.value)}
                placeholder="Ex.: Avaliação Prática 01 — Paquímetro e Micrômetro"
                className="mt-1 w-full rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface-alt)] px-3 py-2 text-sm text-[var(--lab-ink)] focus:border-[#D4A017] focus:outline-none"
              />
            </div>

            <div>
              <span className="block text-xs font-semibold text-[var(--lab-ink)]">
                Instrumentos da Lista ({selectedInstruments.length} selecionados)
              </span>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {INSTRUMENT_CATALOG.map((inst) => {
                  const active = selectedInstruments.includes(inst.id);
                  return (
                    <button
                      key={inst.id}
                      type="button"
                      onClick={() => toggleInstrument(inst.id)}
                      className={`rounded-sm border px-2.5 py-1 text-xs font-semibold transition-colors ${
                        active
                          ? 'border-[#D95D00] bg-[#D95D00] text-white'
                          : 'border-[var(--lab-border)] bg-[var(--lab-surface-alt)] text-[var(--lab-ink-muted)] hover:text-[var(--lab-ink)]'
                      }`}
                    >
                      {inst.shortName}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-semibold text-[var(--lab-ink)]">
                  Dificuldade
                </label>
                <select
                  value={assignDifficulty}
                  onChange={(e) => setAssignDifficulty(e.target.value as DifficultyLevel)}
                  className="mt-1 w-full rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface-alt)] px-2.5 py-1.5 text-xs text-[var(--lab-ink)]"
                >
                  {DIFFICULTY_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--lab-ink)]">
                  Questões
                </label>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={assignCount}
                  onChange={(e) =>
                    setAssignCount(Math.max(1, Math.min(20, Number(e.target.value) || 1)))
                  }
                  className="mt-1 w-full rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface-alt)] px-2.5 py-1.5 font-mono text-xs text-[var(--lab-ink)]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--lab-ink)]">
                  Prazo
                </label>
                <input
                  type="date"
                  value={assignDueDate}
                  onChange={(e) => setAssignDueDate(e.target.value)}
                  className="mt-1 w-full rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface-alt)] px-2.5 py-1.5 font-mono text-xs text-[var(--lab-ink)]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-[var(--lab-ink)]">
                  Seed Determinística
                </label>
                <div className="mt-1 flex gap-1.5">
                  <input
                    type="number"
                    value={assignSeed}
                    onChange={(e) => setAssignSeed(Number(e.target.value) || 1)}
                    className="w-full rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface-alt)] px-2.5 py-1.5 font-mono text-xs text-[var(--lab-ink)]"
                  />
                  <button
                    type="button"
                    onClick={() => setAssignSeed(Math.floor(100000 + Math.random() * 899999))}
                    className="rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface-alt)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--lab-ink)] hover:border-[#D4A017]"
                  >
                    Nova
                  </button>
                </div>
              </div>

              <div>
                <span className="block text-xs font-semibold text-[var(--lab-ink)]">
                  Recurso de Lupa Óptica
                </span>
                <button
                  type="button"
                  onClick={() => setAssignAllowLoupe((prev) => !prev)}
                  className={`mt-1 inline-flex w-full items-center justify-center gap-1.5 rounded-sm border px-3 py-1.5 text-xs font-bold transition-colors ${
                    assignAllowLoupe
                      ? 'border-[#15803D] bg-[#15803D]/15 text-[#15803D] dark:text-emerald-300'
                      : 'border-[#DC2626] bg-[#DC2626]/15 text-[#DC2626] dark:text-red-400'
                  }`}
                >
                  {assignAllowLoupe ? (
                    <>
                      <Eye className="h-3.5 w-3.5" />
                      Lupa Liberada
                    </>
                  ) : (
                    <>
                      <EyeOff className="h-3.5 w-3.5" />
                      Lupa Bloqueada (Prova)
                    </>
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={creatingAssign || !selectedClass}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-sm bg-[#D95D00] px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-white hover:bg-[#B84E00] disabled:opacity-50"
            >
              <ClipboardList className="h-3.5 w-3.5" />
              {creatingAssign ? 'Publicando Lista...' : 'Publicar Lista na Turma'}
            </button>
          </form>

          {/* Published Assignments */}
          <div className="rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface)] lg:col-span-6">
            <div className="border-b border-[var(--lab-border)] bg-[var(--lab-surface-alt)] px-4 py-3">
              <h2 className="text-sm font-bold text-[var(--lab-ink)]">
                Listas Publicadas ({assignments.length})
              </h2>
            </div>

            {assignments.length === 0 ? (
              <div className="p-6 text-center text-xs text-[var(--lab-ink-subtle)]">
                Nenhuma lista publicada para esta turma.
              </div>
            ) : (
              <div className="divide-y divide-[var(--lab-border)]">
                {assignments.map((assign) => {
                  const link = buildDirectAssignmentUrl(assign.id);
                  return (
                    <div key={assign.id} className="space-y-2 p-4">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="text-sm font-bold text-[var(--lab-ink)]">
                            {assign.title}
                          </div>
                          <div className="mt-0.5 font-mono text-[11px] text-[var(--lab-ink-subtle)]">
                            {assign.questionCount} questões • Seed {assign.seed} •{' '}
                            {assign.allowLoupe ? 'Lupa liberada' : 'Lupa bloqueada'} • Prazo{' '}
                            {assign.dueDate}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void copyToClipboard(link, `link-${assign.id}`)}
                            className="inline-flex items-center gap-1 rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface-alt)] px-2 py-1 text-[11px] font-semibold text-[var(--lab-ink)] hover:border-[#D4A017]"
                          >
                            {copiedId === `link-${assign.id}` ? (
                              <>
                                <Check className="h-3 w-3 text-[#15803D]" />
                                Link Copiado
                              </>
                            ) : (
                              <>
                                <Link2 className="h-3 w-3" />
                                Link DIMENSIO
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => onPreviewAssignment(assign)}
                            className="rounded-sm bg-[#181C22] px-2.5 py-1 text-[11px] font-bold text-[#EAB308] hover:bg-[#222831]"
                          >
                            Testar
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== TAB 3: REPORTS & DIAGNOSTIC ERRORS ==================== */}
      {activeSubTab === 'reports' && (
        <div className="space-y-5">
          {/* DIMENSIO KPI Strip */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-sm border border-slate-700 bg-[#181C22] p-4 text-white">
              <div className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                Taxa de Acerto da Turma
              </div>
              <div
                className={`mt-1 font-kpi text-3xl font-bold tabular-nums ${
                  classMetrics.accuracyPercent >= 70 ? 'text-[#EAB308]' : 'text-[#F87171]'
                }`}
              >
                {classMetrics.accuracyPercent.toFixed(1).replace('.', ',')}%
              </div>
              <div className="mt-1 text-[11px] text-slate-400">
                {classMetrics.correctAttempts} de {classMetrics.totalAttempts} tentativas corretas
              </div>
            </div>

            <div className="rounded-sm border border-slate-700 bg-[#181C22] p-4 text-white">
              <div className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                Nota Média (0–100)
              </div>
              <div className="mt-1 font-kpi text-3xl font-bold tabular-nums text-[#EAB308]">
                {classMetrics.averageScore.toFixed(1).replace('.', ',')}
              </div>
              <div className="mt-1 text-[11px] text-slate-400">
                Tempo médio: {(classMetrics.averageTimeSpentMs / 1000).toFixed(1)}s / questão
              </div>
            </div>

            <div className="rounded-sm border border-slate-700 bg-[#181C22] p-4 text-white">
              <div className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                Entregas Concluídas
              </div>
              <div className="mt-1 font-kpi text-3xl font-bold tabular-nums text-white">
                {classMetrics.completedDeliveries}
              </div>
              <div className="mt-1 text-[11px] text-slate-400">
                {classMetrics.byStudent.length} alunos com envios registrados
              </div>
            </div>

            <div className="rounded-sm border border-[#DC2626]/60 bg-[#181C22] p-4 text-white">
              <div className="text-[10px] font-bold uppercase tracking-widest text-red-400">
                Instrumento Mais Crítico
              </div>
              <div className="mt-1 truncate font-kpi text-xl font-bold text-white">
                {mostCritical ? mostCritical.instrumentName : '—'}
              </div>
              <div className="mt-1 font-mono text-[11px] text-red-400">
                {mostCritical
                  ? `${mostCritical.errorRatePercent.toFixed(1)}% de erro (${mostCritical.errors}/${mostCritical.attempts})`
                  : 'Sem erros registrados'}
              </div>
            </div>
          </div>

          {/* Export Toolbar */}
          <div className="no-print flex flex-wrap items-center justify-between gap-2 rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface)] px-4 py-3">
            <div className="text-xs font-semibold text-[var(--lab-ink)]">
              Relatório Consolidado —{' '}
              <span className="text-[var(--lab-ink-muted)]">
                {selectedClass?.name ?? 'Nenhuma turma selecionada'}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 rounded-sm border border-[var(--lab-border-strong)] bg-[var(--lab-surface-alt)] px-3 py-1.5 text-xs font-bold text-[var(--lab-ink)] hover:border-[#D4A017]"
              >
                <Download className="h-3.5 w-3.5 text-[#D4A017]" />
                Exportar Pauta (CSV)
              </button>
              <button
                type="button"
                onClick={handlePrintPdf}
                className="inline-flex items-center gap-1.5 rounded-sm bg-[#181C22] px-3 py-1.5 text-xs font-bold text-[#EAB308] hover:bg-[#222831]"
              >
                <Printer className="h-3.5 w-3.5" />
                Imprimir Boletim (PDF)
              </button>
            </div>
          </div>

          {/* Conceptual Diagnostic Errors Bar Chart */}
          <section className="rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface)] p-5">
            <div className="mb-4 flex items-center justify-between border-b border-[var(--lab-border)] pb-2.5">
              <div>
                <h2 className="text-sm font-bold text-[var(--lab-ink)]">
                  Mapa de Erros Conceituais Mais Frequentes
                </h2>
                <p className="text-[11px] text-[var(--lab-ink-subtle)]">
                  Agrupamento automático para orientar revisões em aula (paralaxe, bainha 0,50 mm,
                  contador de voltas, erro de cosseno e inversão de sinal).
                </p>
              </div>
            </div>

            {diagnosticErrors.length === 0 ? (
              <div className="py-4 text-xs text-[var(--lab-ink-subtle)]">
                Nenhum erro conceitual registrado para esta turma até o momento.
              </div>
            ) : (
              <div className="space-y-3">
                {diagnosticErrors.map((item) => (
                  <div key={item.tag} className="space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-[var(--lab-ink)]">{item.label}</span>
                      <span className="font-mono font-bold text-[#DC2626] dark:text-red-400">
                        {item.count} ocorrências ({item.percentageOfErrors.toFixed(1)}%)
                      </span>
                    </div>
                    <div className="h-3 w-full overflow-hidden rounded-sm bg-[var(--lab-surface-alt)]">
                      <div
                        className="h-full bg-[#DC2626]"
                        style={{ width: `${Math.max(4, item.percentageOfErrors)}%` }}
                      />
                    </div>
                    <p className="text-[11px] text-[var(--lab-ink-muted)]">
                      Ação recomendada: {item.pedagogicalAction}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Individual Student Roster Table */}
          <section className="overflow-hidden rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface)]">
            <div className="border-b border-[var(--lab-border)] bg-[var(--lab-surface-alt)] px-4 py-3">
              <h2 className="text-sm font-bold text-[var(--lab-ink)]">
                Desempenho Individual por Aluno
              </h2>
            </div>

            {classMetrics.byStudent.length === 0 ? (
              <div className="p-6 text-center text-xs text-[var(--lab-ink-subtle)]">
                Ainda não há envios de atividades avaliativas nesta turma.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[var(--lab-border)] bg-[#181C22] text-[10px] uppercase tracking-wider text-slate-300">
                    <tr>
                      <th className="px-4 py-2.5">Aluno</th>
                      <th className="px-3 py-2.5 text-right">Tentativas</th>
                      <th className="px-3 py-2.5 text-right">Acertos</th>
                      <th className="px-3 py-2.5 text-right">Nota Média</th>
                      <th className="px-3 py-2.5 text-right">Tempo Médio</th>
                      <th className="px-4 py-2.5">Principal Erro</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--lab-border)]">
                    {classMetrics.byStudent.map((stu) => (
                      <tr key={stu.studentId} className="hover:bg-[var(--lab-surface-alt)]/60">
                        <td className="px-4 py-2.5 font-semibold text-[var(--lab-ink)]">
                          {stu.studentName}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                          {stu.attempts}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                          {stu.accuracyPercent.toFixed(1)}%
                        </td>
                        <td
                          className={`px-3 py-2.5 text-right font-kpi text-sm font-bold tabular-nums ${
                            stu.averageScore >= 70
                              ? 'text-[#15803D] dark:text-emerald-400'
                              : 'text-[#DC2626] dark:text-red-400'
                          }`}
                        >
                          {stu.averageScore.toFixed(1)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-[var(--lab-ink-muted)]">
                          {(stu.averageTimeSpentMs / 1000).toFixed(1)}s
                        </td>
                        <td className="px-4 py-2.5 text-[11px] text-[var(--lab-ink-muted)]">
                          {DIAGNOSTIC_TAG_METADATA[stu.topDiagnosticError].label}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* ==================== TAB 4: ADMIN USER APPROVAL & RBAC ==================== */}
      {activeSubTab === 'users' && isAdmin && (
        <section className="overflow-hidden rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface)]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--lab-border)] bg-[var(--lab-surface-alt)] px-4 py-3">
            <div>
              <h2 className="text-sm font-bold text-[var(--lab-ink)]">
                Gestão de Usuários e Aprovação Manual (DIMENSIO)
              </h2>
              <p className="text-[11px] text-[var(--lab-ink-subtle)]">
                Aprove contas pendentes, promova docentes ou suspenda acessos na coleção compartilhada{' '}
                <code className="font-mono">users/&#123;uid&#125;</code>.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="search"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Buscar nome, e-mail ou matrícula..."
                className="rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface)] px-2.5 py-1.5 text-xs text-[var(--lab-ink)]"
              />
              <select
                aria-label="Filtrar por perfil"
                value={userRoleFilter}
                onChange={(e) => setUserRoleFilter(e.target.value as DimensioUserRole | 'all')}
                className="rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface)] px-2 py-1.5 text-xs text-[var(--lab-ink)]"
              >
                <option value="all">Todos os perfis</option>
                <option value="student">Aluno</option>
                <option value="teacher">Professor</option>
                <option value="admin">Administrador</option>
              </select>
              <select
                aria-label="Filtrar por status"
                value={userStatusFilter}
                onChange={(e) =>
                  setUserStatusFilter(e.target.value as DimensioAccountStatus | 'all')
                }
                className="rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface)] px-2 py-1.5 text-xs text-[var(--lab-ink)]"
              >
                <option value="all">Todos os status</option>
                <option value="pending">Pendente</option>
                <option value="approved">Aprovado</option>
                <option value="suspended">Suspenso</option>
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[var(--lab-border)] bg-[#181C22] text-[10px] uppercase tracking-wider text-slate-300">
                <tr>
                  <th className="px-4 py-2.5">Usuário</th>
                  <th className="px-3 py-2.5">Matrícula</th>
                  <th className="px-3 py-2.5">Perfil (RBAC)</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--lab-border)]">
                {filteredUsers.map((u) => (
                  <tr key={u.uid} className="hover:bg-[var(--lab-surface-alt)]/50">
                    <td className="px-4 py-2.5">
                      <div className="font-semibold text-[var(--lab-ink)]">{u.name}</div>
                      <div className="text-[11px] text-[var(--lab-ink-subtle)]">{u.email}</div>
                    </td>
                    <td className="px-3 py-2.5 font-mono text-[11px] text-[var(--lab-ink-muted)]">
                      {u.registrationId || '—'}
                    </td>
                    <td className="px-3 py-2.5">
                      <select
                        aria-label={`Perfil de ${u.name}`}
                        value={u.role}
                        onChange={(e) =>
                          void handleAdminUserChange(u, {
                            role: e.target.value as DimensioUserRole,
                          })
                        }
                        className="rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface-alt)] px-2 py-1 text-xs font-semibold text-[var(--lab-ink)]"
                      >
                        <option value="student">{ROLE_LABELS.student}</option>
                        <option value="teacher">{ROLE_LABELS.teacher}</option>
                        <option value="admin">{ROLE_LABELS.admin}</option>
                      </select>
                    </td>
                    <td className="px-3 py-2.5">
                      <span
                        className={`rounded-sm px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                          u.status === 'approved'
                            ? 'bg-emerald-600/15 text-emerald-700 dark:text-emerald-300'
                            : u.status === 'pending'
                              ? 'bg-[#D4A017]/20 text-[#B45309] dark:text-[#EAB308]'
                              : 'bg-[#DC2626]/15 text-[#DC2626] dark:text-red-400'
                        }`}
                      >
                        {STATUS_LABELS[u.status]}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {u.status !== 'approved' && (
                          <button
                            type="button"
                            onClick={() => void handleAdminUserChange(u, { status: 'approved' })}
                            className="rounded-sm bg-[#15803D] px-2.5 py-1 text-[11px] font-bold text-white hover:opacity-90"
                          >
                            Aprovar
                          </button>
                        )}
                        {u.status !== 'suspended' && u.uid !== user.uid && (
                          <button
                            type="button"
                            onClick={() => void handleAdminUserChange(u, { status: 'suspended' })}
                            className="rounded-sm border border-[#DC2626]/60 bg-[#DC2626]/10 px-2.5 py-1 text-[11px] font-bold text-[#DC2626] hover:bg-[#DC2626] hover:text-white dark:text-red-400"
                          >
                            Suspender
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
