'use client';

import { useState } from 'react';
import { InstrumentStage } from '@/components/instruments/InstrumentStage';
import { CategorySidebar } from '@/components/layout/CategorySidebar';
import { TopHeader } from '@/components/layout/TopHeader';
import { HistoryDashboard } from '@/components/panels/HistoryDashboard';
import { InstructionsPanel } from '@/components/panels/InstructionsPanel';
import { ResultsPanel } from '@/components/panels/ResultsPanel';
import { useMetrologySession } from '@/hooks/useMetrologySession';

export default function HomePage() {
  const session = useMetrologySession();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  const activeGuidedStep =
    session.guidedStepIndex !== null &&
    session.lesson.guidedDemo.steps[session.guidedStepIndex]
      ? {
          step: session.lesson.guidedDemo.steps[session.guidedStepIndex],
          index: session.guidedStepIndex,
          total: session.lesson.guidedDemo.steps.length,
        }
      : null;

  return (
    <div className="flex min-h-screen flex-col bg-[var(--lab-canvas)] text-[var(--lab-ink)]">
      <TopHeader
        activeTab={session.activeTab}
        onTabChange={session.setActiveTab}
        catalogEntry={session.catalogEntry}
        variant={session.variant}
        theme={session.theme}
        onToggleTheme={session.toggleTheme}
        totalAttempts={session.performanceSummary.totalAttempts}
        hasHistoryWarning={session.historyState.wasRecovered}
        onOpenMobileSidebar={() => setMobileSidebarOpen(true)}
      />

      <div className="flex min-h-0 flex-1">
        <CategorySidebar
          selectedInstrumentId={session.instrumentId}
          onSelectInstrument={session.selectInstrument}
          instrumentStats={session.performanceSummary.byInstrument}
          isCollapsed={sidebarCollapsed}
          onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
          mobileOpen={mobileSidebarOpen}
          onCloseMobile={() => setMobileSidebarOpen(false)}
        />

        <main className="min-w-0 flex-1 p-3 sm:p-4 lg:p-5">
          <div className="mx-auto max-w-[1440px]">
            {session.activeTab === 'history' ? (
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
                  activeGuidedStep={activeGuidedStep}
                  onSelectVariant={session.selectVariant}
                  onStateChange={session.updateInstrumentState}
                  onSelectWorkpiecePreset={session.selectWorkpiecePreset}
                  onUpdateWorkpiece={session.updateWorkpiece}
                />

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
                      onSubmitExercise={session.submitExerciseAnswer}
                      onSubmitPractice={session.submitPracticeCheck}
                      onNextExercise={() => session.startNewExercise()}
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
