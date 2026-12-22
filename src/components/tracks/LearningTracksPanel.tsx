'use client';

import { useState } from 'react';
import {
  Award,
  CheckCircle2,
  Clock,
  Compass,
  Gauge,
  Loader2,
  Lock,
  Play,
  Ruler,
  ShieldCheck,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import type { DimensioUserProfile } from '@/domain/auth';
import {
  buildCertificateRecord,
  type MetroLabCertificate,
} from '@/domain/certificates';
import type { PlanProductId } from '@/domain/plans';
import {
  canAccessTrack,
  computeTrackProgress,
  isTrackEligibleForCertificate,
  LEARNING_TRACKS,
  TRACK_PASSING_SCORE,
  type CompletedTrackStep,
  type LearningTrackSpec,
  type TrackId,
} from '@/domain/tracks';
import { issueCloudCertificate } from '@/lib/firebase';

interface LearningTracksPanelProps {
  user: DimensioUserProfile | null;
  completedSteps: readonly CompletedTrackStep[];
  issuedCertificates: Record<string, MetroLabCertificate>;
  onStartTrackStep: (trackId: TrackId, stepIndex: number) => void;
  onCertificateIssued: (cert: MetroLabCertificate) => void;
  onOpenCertificate: (cert: MetroLabCertificate) => void;
  onOpenVerifyModal: () => void;
  onOpenCheckout: (planId?: PlanProductId) => void;
  onOpenAuth: (view?: 'login' | 'register') => void;
}

function getTrackIcon(trackId: TrackId) {
  switch (trackId) {
    case 'dimensional-basica':
      return Ruler;
    case 'micrometria-precisao':
      return Wrench;
    case 'controle-geometrico':
      return Gauge;
    case 'angular-nivelamento':
      return Compass;
  }
}

export function LearningTracksPanel({
  user,
  completedSteps,
  issuedCertificates,
  onStartTrackStep,
  onCertificateIssued,
  onOpenCertificate,
  onOpenVerifyModal,
  onOpenCheckout,
  onOpenAuth,
}: LearningTracksPanelProps) {
  const [plusModalTrack, setPlusModalTrack] = useState<LearningTrackSpec | null>(null);
  const [issuingTrackId, setIssuingTrackId] = useState<TrackId | null>(null);
  const [certNotice, setCertNotice] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

  const subscription = user
    ? {
        plan: user.plan ?? 'free',
        planExpiresAt: user.planExpiresAt ?? null,
        unlockedTrackIds: user.unlockedTrackIds ?? [],
        role: user.role,
      }
    : { plan: 'free' as const };

  const handleIssueCertificate = async (track: LearningTrackSpec, averageScore: number) => {
    setCertNotice(null);

    const existing = issuedCertificates[track.id];
    if (existing) {
      onOpenCertificate(existing);
      return;
    }

    if (!user) {
      setCertNotice({
        type: 'error',
        text: 'Faça login com sua conta DIMENSIO aprovada para registrar e autenticar o certificado digital na nuvem.',
      });
      onOpenAuth('login');
      return;
    }

    if (user.status !== 'approved') {
      setCertNotice({
        type: 'error',
        text: 'Seu cadastro ainda aguarda aprovação no portal DIMENSIO. Assim que aprovado, você poderá emitir o certificado oficial com QR Code.',
      });
      return;
    }

    setIssuingTrackId(track.id);
    try {
      const draft = buildCertificateRecord({
        uid: user.uid,
        studentName: user.name,
        registrationId: user.registrationId,
        trackId: track.id,
        averageScore,
      });
      const saved = await issueCloudCertificate(draft);
      onCertificateIssued(saved);
      onOpenCertificate(saved);
      setCertNotice({
        type: 'ok',
        text: `Certificado ${saved.certCode} registrado e pronto para impressão em PDF.`,
      });
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Não foi possível registrar o certificado no Firestore.';
      setCertNotice({ type: 'error', text: message });
    } finally {
      setIssuingTrackId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Hero Header */}
      <section className="rounded-sm border border-slate-700 bg-[#1E2025] p-5 text-white shadow-sm sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-sm bg-[#D4AF37]/20 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[#D4AF37]">
                DIMENSIO • MetroLab
              </span>
              <span className="rounded-sm bg-white/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-200">
                Meta por Etapa: ≥ {TRACK_PASSING_SCORE}% (5 leituras)
              </span>
            </div>
            <h1
              className="text-xl font-bold tracking-tight sm:text-2xl"
              style={{ fontFamily: "'Chakra Petch', sans-serif" }}
            >
              Trilhas de Aprendizagem Progressivas & Certificação Digital
            </h1>
            <p className="text-xs leading-relaxed text-slate-300 sm:text-sm">
              Avance etapa por etapa com baterias determinísticas individuais. Ao concluir 100% de
              uma trilha com aproveitamento médio igual ou superior a 70%, emita seu certificado
              verificável com QR Code.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onOpenVerifyModal}
              className="inline-flex items-center gap-1.5 rounded-sm border border-[#D4AF37]/60 bg-[#D4AF37]/10 px-3.5 py-2 text-xs font-bold text-[#D4AF37] transition-colors hover:bg-[#D4AF37]/20"
            >
              <ShieldCheck className="h-4 w-4" />
              Validar Certificado (QR / Código)
            </button>
          </div>
        </div>
      </section>

      {certNotice && (
        <div
          className={`flex items-center justify-between gap-3 rounded-sm border px-4 py-3 text-xs font-medium ${
            certNotice.type === 'ok'
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
              : 'border-[#B70011]/40 bg-[#B70011]/10 text-[#991B1B] dark:text-rose-200'
          }`}
        >
          <span>{certNotice.text}</span>
          <button
            type="button"
            onClick={() => setCertNotice(null)}
            className="opacity-70 hover:opacity-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* 4 Track Cards */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        {LEARNING_TRACKS.map((track) => {
          const Icon = getTrackIcon(track.id);
          const hasAccess = canAccessTrack(subscription, track.id);
          const progress = computeTrackProgress(track.id, completedSteps);
          const eligibleForCert = hasAccess && isTrackEligibleForCertificate(progress);
          const existingCert = issuedCertificates[track.id];

          return (
            <article
              key={track.id}
              className={`flex flex-col justify-between rounded-sm border bg-[var(--lab-surface)] shadow-xs transition-colors ${
                eligibleForCert
                  ? 'border-[#D4AF37]'
                  : hasAccess
                    ? 'border-[var(--lab-border)]'
                    : 'border-[var(--lab-border)] opacity-95'
              }`}
            >
              {/* Card Top */}
              <div className="border-b border-[var(--lab-border)] p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div
                      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-sm ${
                        hasAccess
                          ? 'bg-[#1E2025] text-[#D4AF37]'
                          : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                      }`}
                    >
                      <Icon className="h-5 w-5" />
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--lab-ink-subtle)]">
                          {track.code}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-sm bg-[var(--lab-surface-alt)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--lab-ink-muted)]">
                          <Clock className="h-3 w-3" />
                          {track.workloadHours}h
                        </span>
                        {track.isFree ? (
                          <span className="rounded-sm bg-emerald-600 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-white">
                            Gratuita
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-sm bg-[#1E2025] px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-[#D4AF37]">
                            {!hasAccess && <Lock className="h-2.5 w-2.5" />}
                            Plus
                          </span>
                        )}
                      </div>
                      <h2
                        className="mt-1 text-base font-bold text-[var(--lab-ink)]"
                        style={{ fontFamily: "'Chakra Petch', sans-serif" }}
                      >
                        {track.title}
                      </h2>
                    </div>
                  </div>

                  {/* Progress KPI */}
                  <div className="text-right">
                    <div
                      className="text-lg font-bold tabular-nums text-[var(--lab-ink)]"
                      style={{ fontFamily: "'Chakra Petch', sans-serif" }}
                    >
                      {progress.percentComplete}%
                    </div>
                    <div className="font-mono text-[10px] text-[var(--lab-ink-subtle)]">
                      {progress.passedCount}/{progress.totalSteps} etapas
                    </div>
                  </div>
                </div>

                <p className="mt-2.5 text-xs leading-relaxed text-[var(--lab-ink-muted)]">
                  {track.description}
                </p>

                {/* Progress Bar */}
                <div className="mt-3.5 h-2 w-full overflow-hidden rounded-full bg-[var(--lab-surface-alt)]">
                  <div
                    className={`h-full rounded-full transition-all ${
                      eligibleForCert ? 'bg-[#D4AF37]' : 'bg-[var(--lab-accent)]'
                    }`}
                    style={{ width: `${progress.percentComplete}%` }}
                  />
                </div>
              </div>

              {/* Steps List */}
              <div className="flex-1 space-y-2 p-4">
                {progress.steps.map(({ step, record, unlocked, passed }) => {
                  const canStart = hasAccess && unlocked;
                  return (
                    <div
                      key={step.id}
                      className={`flex items-center justify-between gap-3 rounded-sm border px-3 py-2.5 text-xs transition-colors ${
                        passed
                          ? 'border-emerald-500/35 bg-emerald-500/5'
                          : canStart
                            ? 'border-[var(--lab-border)] bg-[var(--lab-surface-alt)]/50 hover:border-[var(--lab-accent)]'
                            : 'border-[var(--lab-border)]/60 bg-[var(--lab-surface-alt)]/25 opacity-70'
                      }`}
                    >
                      <div className="flex min-w-0 items-start gap-2.5">
                        <span
                          className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full font-mono text-[10px] font-bold ${
                            passed
                              ? 'bg-emerald-600 text-white'
                              : canStart
                                ? 'bg-[#1E2025] text-[#D4AF37]'
                                : 'bg-slate-300 text-slate-600 dark:bg-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {passed ? <CheckCircle2 className="h-3.5 w-3.5" /> : step.index + 1}
                        </span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold text-[var(--lab-ink)]">
                              {step.title}
                            </span>
                            <span className="rounded-sm bg-[var(--lab-surface)] px-1.5 py-0.2 font-mono text-[9px] font-semibold text-[var(--lab-ink-subtle)]">
                              {step.focusTag}
                            </span>
                          </div>
                          <p className="mt-0.5 truncate text-[11px] text-[var(--lab-ink-muted)]">
                            {step.subtitle}
                          </p>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        {record && (
                          <span
                            className={`font-mono text-[11px] font-bold tabular-nums ${
                              passed
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-[#B70011] dark:text-rose-400'
                            }`}
                          >
                            {record.bestScore}%
                          </span>
                        )}
                        {canStart ? (
                          <button
                            type="button"
                            onClick={() => onStartTrackStep(track.id, step.index)}
                            className="inline-flex items-center gap-1 rounded-sm bg-[var(--lab-accent)] px-2.5 py-1 text-[11px] font-bold text-white hover:opacity-90"
                          >
                            <Play className="h-3 w-3" />
                            {passed ? 'Refazer' : 'Iniciar'}
                          </button>
                        ) : (
                          <span
                            className="inline-flex items-center gap-1 rounded-sm border border-[var(--lab-border)] px-2 py-1 text-[10px] font-semibold text-[var(--lab-ink-subtle)]"
                            title={
                              hasAccess
                                ? 'Conclua a etapa anterior com mínimo de 70% para desbloquear'
                                : 'Disponível no Plano Student Plus'
                            }
                          >
                            <Lock className="h-3 w-3" />
                            Bloqueada
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Card Footer: Certificate CTA or Plus Upgrade */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--lab-border)] bg-[var(--lab-surface-alt)]/50 px-5 py-3">
                <div className="text-[11px] text-[var(--lab-ink-muted)]">
                  {progress.averageScore > 0 ? (
                    <span>
                      Média atual:{' '}
                      <strong className="font-mono text-[var(--lab-ink)]">
                        {progress.averageScore.toFixed(1)}%
                      </strong>
                    </span>
                  ) : (
                    <span>{track.instrumentsSummary.length} instrumentos na ementa</span>
                  )}
                </div>

                {!hasAccess ? (
                  <button
                    type="button"
                    onClick={() => onOpenCheckout('student_plus_semester')}
                    className="inline-flex items-center gap-1.5 rounded-sm bg-[#1E2025] px-3.5 py-1.5 text-xs font-bold text-[#D4AF37] transition-colors hover:bg-slate-800"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Assinar Plano Plus
                  </button>
                ) : eligibleForCert ? (
                  <button
                    type="button"
                    disabled={issuingTrackId === track.id}
                    onClick={() => void handleIssueCertificate(track, progress.averageScore)}
                    className="inline-flex items-center gap-1.5 rounded-sm bg-[#D4AF37] px-4 py-1.5 text-xs font-bold text-[#1E2025] shadow-xs transition-colors hover:bg-[#E5C158] disabled:opacity-60"
                  >
                    {issuingTrackId === track.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Award className="h-3.5 w-3.5" />
                    )}
                    {existingCert ? 'Ver Certificado Digital' : 'Emitir Certificado Digital'}
                  </button>
                ) : (
                  <span className="font-mono text-[10px] font-semibold text-[var(--lab-ink-subtle)]">
                    Conclua 100% com média ≥ 70% para certificar
                  </span>
                )}
              </div>
            </article>
          );
        })}
      </div>

      {/* Plano Plus Info Modal */}
      {plusModalTrack && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Conhecer Plano Plus DIMENSIO MetroLab"
        >
          <div className="w-full max-w-md overflow-hidden rounded-sm border border-[#D4AF37]/60 bg-[var(--lab-surface)] text-[var(--lab-ink)] shadow-2xl">
            <div className="flex items-center justify-between bg-[#1E2025] px-5 py-4 text-white">
              <div className="flex items-center gap-2">
                <Sparkles className="h-5 w-5 text-[#D4AF37]" />
                <h3
                  className="text-sm font-bold"
                  style={{ fontFamily: "'Chakra Petch', sans-serif" }}
                >
                  Plano Student Plus • DIMENSIO MetroLab
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPlusModalTrack(null)}
                className="text-slate-300 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 p-5 text-xs">
              <p className="leading-relaxed text-[var(--lab-ink-muted)]">
                A trilha <strong>{plusModalTrack.title}</strong> ({plusModalTrack.workloadHours}h)
                faz parte do pacote avançado de certificação industrial.
              </p>

              <ul className="space-y-2 rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface-alt)] p-3.5">
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                  <span>Acesso integral às 4 Trilhas Progressivas (38h de prática certificada)</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                  <span>Certificados digitais em PDF (A4 paisagem) com QR Code verificável</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                  <span>Baterias anti-cola por aluno e integração com turmas DIMENSIO</span>
                </li>
              </ul>

              <p className="text-[11px] text-[var(--lab-ink-subtle)]">
                Instituições parceiras (SENAI, ETEC, IFs) e alunos de turmas conveniadas podem
                solicitar o desbloqueio diretamente com a coordenação DIMENSIO.
              </p>

              <div className="flex justify-end gap-2 pt-1">
                {!user && (
                  <button
                    type="button"
                    onClick={() => {
                      setPlusModalTrack(null);
                      onOpenAuth('login');
                    }}
                    className="rounded-sm bg-[#D4AF37] px-3.5 py-2 text-xs font-bold text-[#1E2025] hover:bg-[#E5C158]"
                  >
                    Já tenho conta Plus
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPlusModalTrack(null)}
                  className="rounded-sm border border-[var(--lab-border)] px-3.5 py-2 text-xs font-semibold text-[var(--lab-ink)] hover:bg-[var(--lab-surface-alt)]"
                >
                  Fechar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
