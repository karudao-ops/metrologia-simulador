'use client';

import {
  BarChart3,
  BookOpen,
  ClipboardCheck,
  Menu,
  Moon,
  SlidersHorizontal,
  Sun,
} from 'lucide-react';
import type { InstrumentCatalogEntry, InstrumentVariantSpec } from '@/domain/types';
import type { ThemeMode, WorkspaceTab } from '@/hooks/useMetrologySession';

interface TopHeaderProps {
  activeTab: WorkspaceTab;
  onTabChange: (tab: WorkspaceTab) => void;
  catalogEntry: InstrumentCatalogEntry;
  variant: InstrumentVariantSpec;
  theme: ThemeMode;
  onToggleTheme: () => void;
  totalAttempts: number;
  hasHistoryWarning: boolean;
  onOpenMobileSidebar: () => void;
}

const NAV_TABS: Array<{
  id: WorkspaceTab;
  label: string;
  shortLabel: string;
  icon: typeof SlidersHorizontal;
}> = [
  { id: 'free', label: 'Prática Livre', shortLabel: 'Livre', icon: SlidersHorizontal },
  { id: 'exercise', label: 'Exercícios', shortLabel: 'Exercícios', icon: ClipboardCheck },
  { id: 'learn', label: 'Autoaprendizagem', shortLabel: 'Aprender', icon: BookOpen },
  { id: 'history', label: 'Histórico', shortLabel: 'Histórico', icon: BarChart3 },
];

export function TopHeader({
  activeTab,
  onTabChange,
  catalogEntry,
  variant,
  theme,
  onToggleTheme,
  totalAttempts,
  hasHistoryWarning,
  onOpenMobileSidebar,
}: TopHeaderProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-[var(--lab-border)] bg-[var(--lab-surface)]">
      <div className="flex min-h-14 flex-wrap items-center justify-between gap-2 px-3 py-1.5 lg:flex-nowrap lg:px-5">
        {/* Left: Mobile drawer trigger + Brand */}
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenMobileSidebar}
            aria-label="Abrir catálogo de instrumentos"
            className="inline-flex h-9 w-9 items-center justify-center rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface-alt)] text-[var(--lab-ink)] transition-colors hover:border-[var(--lab-border-strong)] lg:hidden"
          >
            <Menu className="h-4 w-4" />
          </button>

          <div className="flex items-center gap-2.5">
            <div
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-sm bg-[#1E293B] text-white dark:bg-[#263241]"
              aria-hidden="true"
            >
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none">
                <rect x="2" y="9" width="20" height="4" rx="0.5" fill="#CBD5E1" />
                <path d="M5 13V19L7.5 17.5V13H5Z" fill="#94A3B8" />
                <path d="M12 13V19L14.5 17.5V13H12Z" fill="#D95D00" />
                <rect x="11" y="7" width="6" height="6" rx="0.5" fill="#D95D00" />
                <path
                  d="M4 9V11M7 9V10.5M10 9V11M16 9V10.5M19 9V11"
                  stroke="#0F172A"
                  strokeWidth="1"
                />
              </svg>
            </div>
            <div className="leading-tight">
              <div className="flex items-baseline gap-1.5">
                <span className="text-sm font-bold tracking-tight text-[var(--lab-ink)]">
                  MetroLab
                </span>
                <span className="hidden text-xs font-medium text-[var(--lab-ink-subtle)] sm:inline">
                  — Simulador de Metrologia
                </span>
              </div>
              <p className="hidden text-[11px] text-[var(--lab-ink-subtle)] xl:block">
                Bancada Digital de Precisão Industrial
              </p>
            </div>
          </div>
        </div>

        {/* Center: Mode Tabs */}
        <nav
          aria-label="Modos do simulador"
          className="order-3 flex w-full items-center gap-1 overflow-x-auto border-t border-[var(--lab-border)] pt-1.5 lg:order-2 lg:w-auto lg:border-t-0 lg:pt-0"
        >
          {NAV_TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onTabChange(tab.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative inline-flex shrink-0 items-center gap-1.5 rounded-sm px-3 py-1.5 text-xs font-semibold transition-colors ${
                  isActive
                    ? 'bg-[var(--lab-accent)] text-white shadow-xs'
                    : 'text-[var(--lab-ink-muted)] hover:bg-[var(--lab-surface-alt)] hover:text-[var(--lab-ink)]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{tab.label}</span>
                <span className="sm:hidden">{tab.shortLabel}</span>
                {tab.id === 'history' && totalAttempts > 0 && (
                  <span
                    className={`ml-0.5 rounded-sm px-1.5 py-0.5 font-mono text-[10px] tabular-nums ${
                      isActive
                        ? 'bg-black/20 text-white'
                        : 'bg-[var(--lab-surface-alt)] text-[var(--lab-ink-muted)]'
                    }`}
                  >
                    {totalAttempts}
                  </span>
                )}
                {tab.id === 'history' && hasHistoryWarning && (
                  <span
                    title="Histórico recuperado de dados corrompidos"
                    className="h-2 w-2 rounded-full bg-[#B45309] dark:bg-[#F59E0B]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Right: Active instrument badge + Theme toggle */}
        <div className="order-2 flex items-center gap-2 lg:order-3">
          <div
            className="hidden items-center gap-1.5 rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface-alt)] px-2.5 py-1 md:flex"
            title={`${catalogEntry.name} — ${variant.label}`}
          >
            <span className="h-2 w-2 rounded-full bg-[var(--lab-accent)]" />
            <span className="text-xs font-semibold text-[var(--lab-ink)]">
              {catalogEntry.shortName}
            </span>
            <span className="text-[var(--lab-border-strong)]">/</span>
            <span className="font-mono text-[11px] font-medium tabular-nums text-[var(--lab-ink-muted)]">
              {variant.shortLabel}
            </span>
          </div>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Ativar modo claro' : 'Ativar modo escuro técnico'}
            title={theme === 'dark' ? 'Alternar para Laboratório Claro' : 'Alternar para Modo Escuro Técnico'}
            className="inline-flex h-8 items-center gap-1.5 rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface-alt)] px-2.5 text-xs font-medium text-[var(--lab-ink)] transition-colors hover:border-[var(--lab-border-strong)]"
          >
            {theme === 'dark' ? (
              <>
                <Sun className="h-3.5 w-3.5 text-[#F59E0B]" />
                <span className="hidden sm:inline">Claro</span>
              </>
            ) : (
              <>
                <Moon className="h-3.5 w-3.5 text-[#334155]" />
                <span className="hidden sm:inline">Escuro</span>
              </>
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
