'use client';

import { useEffect, useState } from 'react';
import { ArrowRight, CheckCircle2, ClipboardList, Compass, X } from 'lucide-react';
import { AuthModal } from '@/components/auth/AuthModal';
import { CheckoutModal } from '@/components/billing/CheckoutModal';
import { CertificatePrintView } from '@/components/certificates/CertificatePrintView';
import { CertificateVerifyModal } from '@/components/certificates/CertificateVerifyModal';
import { CreditsPage } from '@/components/credits/CreditsPage';
import { InstrumentStage } from '@/components/instruments/InstrumentStage';
import { MetroLabLanding } from '@/components/landing/MetroLabLanding';
import { CategorySidebar } from '@/components/layout/CategorySidebar';
import { TopHeader } from '@/components/layout/TopHeader';
import { HistoryDashboard } from '@/components/panels/HistoryDashboard';
import { InstructionsPanel } from '@/components/panels/InstructionsPanel';
import { ResultsPanel } from '@/components/panels/ResultsPanel';
import { MyClassesPanel } from '@/components/student/MyClassesPanel';
import { TeacherDashboard } from '@/components/teacher/TeacherDashboard';
import { LearningTracksPanel } from '@/components/tracks/LearningTracksPanel';
import type { MetroLabCertificate } from '@/domain/certificates';
import type { PlanProductId } from '@/domain/plans';
import { getLearningTrack, TRACK_PASSING_SCORE } from '@/domain/tracks';
import { useDimensioAuth } from '@/hooks/useDimensioAuth';
import { useMetrologySession } from '@/hooks/useMetrologySession';
import { listUserCertificates } from '@/lib/firebase';

export default function HomePage() {
  const auth = useDimensioAuth();
  const session = useMetrologySession();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [projectionMode, setProjectionMode] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalView, setAuthModalView] = useState<'login' | 'register'>('login');
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [checkoutPlanId, setCheckoutPlanId] = useState<PlanProductId>('student_plus_semester');
  const [paymentBanner, setPaymentBanner] = useState<{
    kind: 'success' | 'pending' | 'failure';
    text: string;
  } | null>(null);
  const [verifyModalOpen, setVerifyModalOpen] = useState(false);
  const [verifyInitialCode, setVerifyInitialCode] = useState<string | null>(null);
  const [activeCertificate, setActiveCertificate] = useState<MetroLabCertificate | null>(null);
  const [issuedCertificates, setIssuedCertificates] = useState<Record<string, MetroLabCertificate>>(
    {}
  );

  // Allow exiting Classroom Projection Mode immediately with ESC
  useEffect(() => {
    if (!projectionMode) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setProjectionMode(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [projectionMode]);

  const toggleProjectionMode = () => {
    setProjectionMode((prev) => {
      const next = !prev;
      if (
        next &&
        (session.activeTab === 'home' ||
          session.activeTab === 'tracks' ||
          session.activeTab === 'history' ||
          session.activeTab === 'classes' ||
          session.activeTab === 'teacher')
      ) {
        session.setActiveTab('free');
      }
      return next;
    });
  };

  // Public verification deep-link (`?verifyCert=...`) & payment return banner (`?payment=success|pending|failure`)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const certCode = params.get('verifyCert');
    if (certCode && certCode.trim()) {
      setVerifyInitialCode(certCode.trim().toUpperCase());
      setVerifyModalOpen(true);
    }
    const paymentStatus = params.get('payment');
    if (paymentStatus === 'success') {
      setPaymentBanner({
        kind: 'success',
        text: 'Pagamento aprovado! Sua assinatura MetroLab está sendo sincronizada em tempo real pelo webhook do Mercado Pago.',
      });
    } else if (paymentStatus === 'pending') {
      setPaymentBanner({
        kind: 'pending',
        text: 'Pagamento em processamento. Assim que o Pix ou cartão for confirmado, seu acesso será liberado automaticamente.',
      });
    } else if (paymentStatus === 'failure') {
      setPaymentBanner({
        kind: 'failure',
        text: 'O pagamento não foi concluído. Você pode tentar novamente a qualquer momento via Pix ou cartão.',
      });
    }
  }, []);

  const openCheckout = (planId: PlanProductId = 'student_plus_semester') => {
    setCheckoutPlanId(planId);
    setCheckoutOpen(true);
  };

  const { syncTrackProgressForUser } = session;

  // Sync local track steps & cloud certificates when authenticated user changes
  useEffect(() => {
    syncTrackProgressForUser(auth.user?.uid ?? null);
    if (!auth.user?.uid) {
      setIssuedCertificates({});
      return;
    }
    let cancelled = false;
    void listUserCertificates(auth.user.uid)
      .then((certs) => {
        if (cancelled) return;
        const map: Record<string, MetroLabCertificate> = {};
        for (const c of certs) {
          map[c.trackId] = c;
        }
        setIssuedCertificates(map);
      })
      .catch(() => {
        // Ignore offline/network errors silently
      });
    return () => {
      cancelled = true;
    };
  }, [auth.user?.uid, syncTrackProgressForUser]);

  const openAuthModal = (initialView: 'login' | 'register' = 'login') => {
    setAuthModalView(initialView);
    setAuthModalOpen(true);
  };

  const activeGuidedStep =
    session.guidedStepIndex !== null &&
    session.lesson.guidedDemo.steps[session.guidedStepIndex]
      ? {
          step: session.lesson.guidedDemo.steps[session.guidedStepIndex],
          index: session.guidedStepIndex,
          total: session.lesson.guidedDemo.steps.length,
        }
      : null;

  const isFullWidthView =
    session.activeTab === 'home' ||
    session.activeTab === 'tracks' ||
    session.activeTab === 'teacher' ||
    session.activeTab === 'classes' ||
    session.activeTab === 'credits';

  const isLoupeLocked =
    Boolean(session.activeAssignment && !session.activeAssignment.allowLoupe) &&
    session.mode === 'exercise' &&
    !session.lastEvaluation;

  return (
    <div className="flex min-h-screen flex-col bg-[var(--lab-canvas)] text-[var(--lab-ink)]">
      {!projectionMode && (
        <TopHeader
          activeTab={session.activeTab}
          onTabChange={session.setActiveTab}
          catalogEntry={session.catalogEntry}
          variant={session.variant}
          theme={session.theme}
          onToggleTheme={session.toggleTheme}
          projectionMode={projectionMode}
          onToggleProjectionMode={toggleProjectionMode}
          totalAttempts={session.performanceSummary.totalAttempts}
          hasHistoryWarning={session.historyState.wasRecovered}
          onOpenMobileSidebar={() => setMobileSidebarOpen(true)}
          user={auth.user}
          access={auth.access}
          onOpenAuth={openAuthModal}
          onLogout={() => {
            void auth.logout();
            if (session.activeTab === 'teacher' || session.activeTab === 'classes') {
              session.setActiveTab('home');
            }
          }}
        />
      )}

      <div className="flex min-h-0 flex-1">
        {!isFullWidthView && !projectionMode && (
          <CategorySidebar
            selectedInstrumentId={session.instrumentId}
            onSelectInstrument={session.selectInstrument}
            instrumentStats={session.performanceSummary.byInstrument}
            isCollapsed={sidebarCollapsed}
            onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
            mobileOpen={mobileSidebarOpen}
            onCloseMobile={() => setMobileSidebarOpen(false)}
          />
        )}

        <main className={`min-w-0 flex-1 ${projectionMode ? 'p-2 sm:p-3' : 'p-3 sm:p-4 lg:p-5'}`}>
          <div className={`mx-auto ${projectionMode ? 'max-w-none' : 'max-w-[1440px]'}`}>
            {paymentBanner && (
              <div
                role="status"
                className={`mb-4 flex items-center justify-between gap-2 rounded-sm border px-4 py-2.5 text-xs font-medium ${
                  paymentBanner.kind === 'success'
                    ? 'border-emerald-500/50 bg-emerald-500/12 text-emerald-900 dark:text-emerald-200'
                    : paymentBanner.kind === 'pending'
                      ? 'border-[#D4AF37]/60 bg-[#D4AF37]/12 text-[#92400E] dark:text-[#FDE047]'
                      : 'border-[#B70011]/50 bg-[#B70011]/10 text-[#991B1B] dark:text-rose-200'
                }`}
              >
                <span>{paymentBanner.text}</span>
                <button
                  type="button"
                  onClick={() => setPaymentBanner(null)}
                  className="opacity-70 hover:opacity-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}

            {session.assignmentNotice && (
              <div className="mb-4 flex items-center justify-between gap-2 rounded-sm border border-[#D4A017]/50 bg-[#D4A017]/10 px-4 py-2.5 text-xs font-medium text-[#92400E] dark:text-[#FDE047]">
                <span>{session.assignmentNotice}</span>
                <button
                  type="button"
                  onClick={session.exitAssignment}
                  className="text-[var(--lab-ink-muted)] hover:text-[var(--lab-ink)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}

            {session.trackNotice && (
              <div className="mb-4 flex items-center justify-between gap-2 rounded-sm border border-emerald-500/45 bg-emerald-500/10 px-4 py-2.5 text-xs font-medium text-emerald-900 dark:text-emerald-200">
                <span>{session.trackNotice}</span>
                <button
                  type="button"
                  onClick={() => session.setTrackNotice(null)}
                  className="text-[var(--lab-ink-muted)] hover:text-[var(--lab-ink)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}

            {session.activeTab === 'home' ? (
              <MetroLabLanding
                user={auth.user}
                access={auth.access}
                onEnterSimulator={(targetId) => {
                  if (targetId) {
                    session.selectInstrument(targetId);
                  }
                  session.setActiveTab('free');
                }}
                onEnterProjectionMode={() => {
                  session.setActiveTab('free');
                  setProjectionMode(true);
                }}
                onOpenTracks={() => session.setActiveTab('tracks')}
                onOpenCheckout={openCheckout}
                onOpenVerifyCertificate={() => {
                  setVerifyInitialCode(null);
                  setVerifyModalOpen(true);
                }}
                onOpenAuth={openAuthModal}
                onOpenTeacherDashboard={() => session.setActiveTab('teacher')}
                onOpenStudentClasses={() => session.setActiveTab('classes')}
                onOpenCredits={() => session.setActiveTab('credits')}
              />
            ) : session.activeTab === 'credits' ? (
              <CreditsPage
                onBackToBench={() => session.setActiveTab('free')}
                onOpenVerifyCertificate={() => {
                  setVerifyInitialCode(null);
                  setVerifyModalOpen(true);
                }}
              />
            ) : session.activeTab === 'teacher' && auth.access.canAccessTeacherDashboard && auth.user ? (
              <TeacherDashboard
                user={auth.user}
                onPreviewAssignment={(assignment) => session.startAssignment(assignment)}
              />
            ) : session.activeTab === 'classes' && auth.access.canAccessStudentClasses && auth.user ? (
              <MyClassesPanel
                user={auth.user}
                onStartAssignment={(assignment) => session.startAssignment(assignment)}
              />
            ) : session.activeTab === 'tracks' ? (
              <LearningTracksPanel
                user={auth.user}
                completedSteps={session.trackSteps}
                issuedCertificates={issuedCertificates}
                onStartTrackStep={(trackId, stepIndex) =>
                  session.startTrackStep(trackId, stepIndex, auth.user?.uid ?? null)
                }
                onCertificateIssued={(cert) =>
                  setIssuedCertificates((prev) => ({ ...prev, [cert.trackId]: cert }))
                }
                onOpenCertificate={(cert) => setActiveCertificate(cert)}
                onOpenVerifyModal={() => {
                  setVerifyInitialCode(null);
                  setVerifyModalOpen(true);
                }}
                onOpenCheckout={openCheckout}
                onOpenAuth={openAuthModal}
              />
            ) : session.activeTab === 'history' ? (
              <HistoryDashboard
                historyState={session.historyState}
                summary={session.performanceSummary}
                onExportJson={session.handleExportHistory}
                onClearHistory={session.handleClearHistory}
                onSimulateRecovery={session.handleSimulateCorruptedHistory}
                onNormalizeHistory={session.handleNormalizeHistory}
                onPracticeInstrument={session.jumpToInstrumentExercise}
              />
            ) : (
              <div className="space-y-4">
                {/* Active Learning Track Step Banner */}
                {session.activeTrackRun && session.mode === 'exercise' && (() => {
                  const track = getLearningTrack(session.activeTrackRun.trackId);
                  const step = track.steps[session.activeTrackRun.stepIndex];
                  const isLastQuestion =
                    session.activeTrackRun.currentIndex >=
                    session.activeTrackRun.exercises.length - 1;
                  return (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-[#D4AF37]/60 bg-[#1E2025] px-4 py-2.5 text-xs text-white">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <Compass className="h-4 w-4 text-[#D4AF37]" />
                        <span className="font-bold text-[#D4AF37]">
                          {track.code} • {step?.title}
                        </span>
                        <span className="rounded-sm bg-slate-800 px-2 py-0.5 font-mono text-[11px] font-bold">
                          Questão {session.activeTrackRun.currentIndex + 1} de{' '}
                          {session.activeTrackRun.exercises.length} • Meta: {TRACK_PASSING_SCORE}%
                        </span>
                        <span className="font-mono text-[11px] text-emerald-300">
                          Acertos: {session.activeTrackRun.correctCount}/
                          {session.activeTrackRun.answeredIds.length}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        {session.lastEvaluation && (
                          <button
                            type="button"
                            onClick={session.nextTrackQuestion}
                            className="inline-flex items-center gap-1 rounded-sm bg-[#D4AF37] px-3 py-1 font-bold text-[#1E2025] hover:bg-[#E5C158]"
                          >
                            {isLastQuestion ? 'Concluir Etapa' : 'Próxima Questão'}
                            <ArrowRight className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={session.exitTrackRun}
                          className="rounded-sm border border-slate-600 px-2.5 py-1 text-slate-300 hover:border-slate-400 hover:text-white"
                        >
                          Voltar às Trilhas
                        </button>
                      </div>
                    </div>
                  );
                })()}

                {/* Active DIMENSIO Assignment Banner */}
                {session.activeAssignment && session.mode === 'exercise' && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-slate-700 bg-[#181C22] px-4 py-2.5 text-xs text-white">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <ClipboardList className="h-4 w-4 text-[#EAB308]" />
                      <span className="font-bold text-[#EAB308]">
                        {session.activeAssignment.title}
                      </span>
                      <span className="rounded-sm bg-slate-800 px-2 py-0.5 font-mono text-[11px] font-bold">
                        Questão {session.assignmentIndex + 1} de{' '}
                        {session.assignmentExercises.length}
                      </span>
                      {session.cloudSubmitStatus && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-emerald-300">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          {session.cloudSubmitStatus}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      {session.assignmentIndex < session.assignmentExercises.length - 1 && (
                        <button
                          type="button"
                          onClick={session.nextAssignmentQuestion}
                          className="inline-flex items-center gap-1 rounded-sm bg-[#D95D00] px-3 py-1 font-bold text-white hover:bg-[#B84E00]"
                        >
                          Próxima Questão
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={session.exitAssignment}
                        className="rounded-sm border border-slate-600 px-2.5 py-1 text-slate-300 hover:border-slate-400 hover:text-white"
                      >
                        Sair da Lista
                      </button>
                    </div>
                  </div>
                )}

                <InstrumentStage
                  catalogEntry={session.catalogEntry}
                  variant={session.variant}
                  state={session.instrumentState}
                  reading={session.reading}
                  workpiece={session.workpiece}
                  workpiecePresets={session.workpiecePresets}
                  workpieceEvaluation={session.workpieceEvaluation}
                  workpieceTir={session.workpieceTir}
                  mode={session.mode}
                  hideAnswerHints={session.mode === 'exercise' && !session.lastEvaluation}
                  loupeLocked={isLoupeLocked}
                  projectionMode={projectionMode}
                  onToggleProjectionMode={toggleProjectionMode}
                  activeGuidedStep={activeGuidedStep}
                  onSelectVariant={session.selectVariant}
                  onStateChange={session.updateInstrumentState}
                  onSelectWorkpiecePreset={session.selectWorkpiecePreset}
                  onUpdateWorkpiece={session.updateWorkpiece}
                />

                {!projectionMode && (
                  <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
                  <div className="xl:col-span-7">
                    <InstructionsPanel
                      mode={session.mode}
                      catalogEntry={session.catalogEntry}
                      variant={session.variant}
                      lesson={session.lesson}
                      reading={session.reading}
                      workpiece={session.workpiece}
                      difficulty={session.difficulty}
                      exercise={session.exercise}
                      guidedStepIndex={session.guidedStepIndex}
                      onDifficultyChange={session.setDifficulty}
                      onStartNewExercise={() => session.startNewExercise()}
                      onStartGuidedDemo={session.startGuidedDemo}
                      onNextGuidedStep={session.nextGuidedStep}
                      onPrevGuidedStep={session.prevGuidedStep}
                      onExitGuidedDemo={session.exitGuidedDemo}
                    />
                  </div>

                  <div className="xl:col-span-5">
                    <ResultsPanel
                      mode={session.mode}
                      state={session.instrumentState}
                      reading={session.reading}
                      workpieceEvaluation={session.workpieceEvaluation}
                      workpieceTir={session.workpieceTir}
                      exercise={session.exercise}
                      lastEvaluation={session.lastEvaluation}
                      practiceEvaluation={session.practiceEvaluation}
                      isAnalogInstrument={session.variant.technology === 'analog'}
                      onOpenLoupe={() => session.updateInstrumentState({ magnifierOpen: true })}
                      onSubmitExercise={(sub) => session.submitExerciseAnswer(sub, auth.user)}
                      onSubmitPractice={session.submitPracticeCheck}
                      onNextExercise={() =>
                        session.activeTrackRun
                          ? session.nextTrackQuestion()
                          : session.activeAssignment
                            ? session.nextAssignmentQuestion()
                            : session.startNewExercise()
                      }
                    />
                  </div>
                </div>
                )}
              </div>
            )}
          </div>

          {/* Global Institutional Creator Footer (visible on every non-projection screen) */}
          {!projectionMode && session.activeTab !== 'home' && (
            <footer className="mt-8 border-t border-[var(--lab-border)] bg-[var(--lab-surface)] px-4 py-3 text-[11px] text-[var(--lab-ink-muted)] lg:px-6">
              <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className="font-bold text-[var(--lab-ink)]"
                    style={{ fontFamily: "'Chakra Petch', sans-serif" }}
                  >
                    DIMENSIO <span className="text-[#B70011]">•</span> MetroLab
                  </span>
                  <span className="text-[var(--lab-ink-subtle)]">|</span>
                  <span>
                    © 2026 Criado por <strong className="text-[var(--lab-ink)]">Wellington Norberto</strong>
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-3 font-semibold">
                  <button
                    type="button"
                    onClick={() => session.setActiveTab('credits')}
                    className="text-[var(--lab-ink)] hover:text-[#B70011] dark:hover:text-[#D4AF37]"
                  >
                    Sobre &amp; Créditos
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setVerifyInitialCode(null);
                      setVerifyModalOpen(true);
                    }}
                    className="text-[var(--lab-ink-muted)] hover:text-[var(--lab-ink)]"
                  >
                    Validar Certificado
                  </button>
                  <a
                    href="https://dimensio-desenho-tecnico.vercel.app/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[var(--lab-ink-muted)] hover:text-[var(--lab-ink)]"
                  >
                    Portal DIMENSIO
                  </a>
                </div>
              </div>
            </footer>
          )}
        </main>
      </div>

      <AuthModal
        isOpen={authModalOpen}
        initialView={authModalView}
        auth={auth}
        onClose={() => setAuthModalOpen(false)}
      />

      <CheckoutModal
        isOpen={checkoutOpen}
        initialPlanId={checkoutPlanId}
        user={auth.user}
        onClose={() => setCheckoutOpen(false)}
        onRequireLogin={() => openAuthModal('login')}
      />

      <CertificateVerifyModal
        isOpen={verifyModalOpen}
        initialCode={verifyInitialCode}
        onClose={() => setVerifyModalOpen(false)}
        onOpenPrintView={(cert) => {
          setVerifyModalOpen(false);
          setActiveCertificate(cert);
        }}
      />

      {activeCertificate && (
        <CertificatePrintView
          certificate={activeCertificate}
          onClose={() => setActiveCertificate(null)}
        />
      )}
    </div>
  );
}
