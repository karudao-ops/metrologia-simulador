'use client';

import {
  AlertCircle,
  Award,
  BarChart3,
  BookOpen,
  ClipboardCheck,
  Compass,
  GraduationCap,
  Home,
  LogIn,
  LogOut,
  Menu,
  Moon,
  Presentation,
  SlidersHorizontal,
  Sun,
} from 'lucide-react';
import {
  ROLE_LABELS,
  STATUS_LABELS,
  type AccessEvaluation,
  type DimensioUserProfile,
} from '@/domain/auth';
import type { InstrumentCatalogEntry, InstrumentVariantSpec } from '@/domain/types';
import type { ThemeMode, WorkspaceTab } from '@/hooks/useMetrologySession';

interface TopHeaderProps {
  activeTab: WorkspaceTab;
  onTabChange: (tab: WorkspaceTab) => void;
  catalogEntry: InstrumentCatalogEntry;
  variant: InstrumentVariantSpec;
  theme: ThemeMode;
  onToggleTheme: () => void;
  projectionMode: boolean;
  onToggleProjectionMode: () => void;
  totalAttempts: number;
  hasHistoryWarning: boolean;
  onOpenMobileSidebar: () => void;
  user: DimensioUserProfile | null;
  access: AccessEvaluation;
  onOpenAuth: (initialView?: 'login' | 'register') => void;
  onLogout: () => void;
}

const BASE_TABS: Array<{
  id: WorkspaceTab;
  label: string;
  shortLabel: string;
  icon: typeof SlidersHorizontal;
}> = [
  { id: 'home', label: 'Início', shortLabel: 'Início', icon: Home },
  { id: 'free', label: 'Prática Livre', shortLabel: 'Livre', icon: SlidersHorizontal },
  { id: 'exercise', label: 'Exercícios', shortLabel: 'Exercícios', icon: ClipboardCheck },
  { id: 'learn', label: 'Autoaprendizagem', shortLabel: 'Aprender', icon: BookOpen },
  { id: 'tracks', label: 'Trilhas', shortLabel: 'Trilhas', icon: Compass },
  { id: 'history', label: 'Histórico', shortLabel: 'Histórico', icon: BarChart3 },
];

export function TopHeader({
  activeTab,
  onTabChange,
  catalogEntry,
  variant,
  theme,
  onToggleTheme,
  projectionMode,
  onToggleProjectionMode,
  totalAttempts,
  hasHistoryWarning,
  onOpenMobileSidebar,
  user,
  access,
  onOpenAuth,
  onLogout,
}: TopHeaderProps) {
  const navTabs = [
    ...BASE_TABS,
    ...(access.canAccessStudentClasses
      ? [
          {
            id: 'classes' as const,
            label: 'Minhas Turmas',
            shortLabel: 'Turmas',
            icon: GraduationCap,
          },
        ]
      : []),
    ...(access.canAccessTeacherDashboard
      ? [
          {
            id: 'teacher' as const,
            label: 'Painel Docente',
            shortLabel: 'Docente',
            icon: Award,
          },
        ]
      : []),
  ];

  return (
    <header className="sticky top-0 z-30 border-b border-[var(--lab-border)] bg-[var(--lab-surface)]">
      <div className="flex min-h-14 flex-wrap items-center justify-between gap-2 px-3 py-1.5 lg:flex-nowrap lg:px-5">
        {/* Left: Mobile drawer trigger + Brand */}
        <div className="flex items-center gap-2.5">
          {activeTab !== 'home' &&
            activeTab !== 'tracks' &&
            activeTab !== 'teacher' &&
            activeTab !== 'classes' &&
            activeTab !== 'credits' && (
            <button
              type="button"
              onClick={onOpenMobileSidebar}
              aria-label="Abrir catálogo de instrumentos"
              className="inline-flex h-9 w-9 items-center justify-center rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface-alt)] text-[var(--lab-ink)] transition-colors hover:border-[var(--lab-border-strong)] lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
          )}

          <button
            type="button"
            onClick={() => onTabChange('home')}
            className="flex items-center gap-2.5 text-left"
          >
            <div
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-sm bg-[#181C22] text-white"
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
                <span className="hidden rounded-sm bg-[#181C22] px-1.5 py-0.2 font-mono text-[9px] font-bold uppercase tracking-wider text-[#EAB308] sm:inline">
                  DIMENSIO
                </span>
              </div>
              <p className="hidden text-[11px] text-[var(--lab-ink-subtle)] xl:block">
                Bancada Digital de Metrologia Industrial
              </p>
            </div>
          </button>
        </div>

        {/* Center: Mode Tabs */}
        <nav
          aria-label="Modos do simulador"
          className="order-3 flex w-full items-center gap-1 overflow-x-auto border-t border-[var(--lab-border)] pt-1.5 lg:order-2 lg:w-auto lg:border-t-0 lg:pt-0"
        >
          {navTabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            const isTeacherTab = tab.id === 'teacher';
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onTabChange(tab.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative inline-flex shrink-0 items-center gap-1.5 rounded-sm px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                  isActive
                    ? isTeacherTab
                      ? 'bg-[#181C22] text-[#EAB308] shadow-xs'
                      : 'bg-[var(--lab-accent)] text-white shadow-xs'
                    : isTeacherTab
                      ? 'border border-[#D4A017]/50 bg-[#D4A017]/10 text-[#B45309] hover:bg-[#D4A017]/20 dark:text-[#EAB308]'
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

        {/* Right: Active instrument badge + Auth + Theme toggle */}
        <div className="order-2 flex items-center gap-2 lg:order-3">
          {activeTab !== 'home' &&
            activeTab !== 'tracks' &&
            activeTab !== 'teacher' &&
            activeTab !== 'classes' &&
            activeTab !== 'credits' && (
            <div
              className="hidden items-center gap-1.5 rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface-alt)] px-2.5 py-1 2xl:flex"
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
          )}

          {user ? (
            <div className="flex items-center gap-1.5 rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface-alt)] px-2 py-1">
              <div className="hidden leading-tight md:block">
                <div className="max-w-[120px] truncate text-[11px] font-bold text-[var(--lab-ink)]">
                  {user.name}
                </div>
                <div className="font-mono text-[9px] uppercase text-[var(--lab-ink-subtle)]">
                  {ROLE_LABELS[user.role]} • {STATUS_LABELS[user.status]}
                </div>
              </div>
              <button
                type="button"
                onClick={onLogout}
                title="Sair da conta DIMENSIO"
                className="inline-flex h-7 items-center gap-1 rounded-sm border border-transparent px-1.5 text-[11px] font-semibold text-[var(--lab-ink-muted)] hover:border-[var(--lab-border)] hover:bg-[var(--lab-surface)] hover:text-[#DC2626]"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Sair</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="inline-flex h-8 items-center gap-1.5 rounded-sm bg-[#181C22] px-3 text-xs font-bold text-[#EAB308] transition-colors hover:bg-[#222831]"
            >
              <LogIn className="h-3.5 w-3.5" />
              <span>Entrar</span>
            </button>
          )}

          <button
            type="button"
            onClick={onToggleProjectionMode}
            aria-pressed={projectionMode}
            title="Modo Projeção para sala de aula (datashow / lousa digital — pressione ESC para sair)"
            className={`inline-flex h-8 items-center gap-1.5 rounded-sm border px-2.5 text-xs font-semibold transition-colors ${
              projectionMode
                ? 'border-[#D4AF37] bg-[#1E2025] text-[#D4AF37]'
                : 'border-[var(--lab-border)] bg-[var(--lab-surface-alt)] text-[var(--lab-ink)] hover:border-[#D4AF37]'
            }`}
          >
            <Presentation className="h-3.5 w-3.5 text-[#D4AF37]" />
            <span className="hidden xl:inline">Modo Projeção</span>
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Ativar modo claro' : 'Ativar modo escuro técnico'}
            title={
              theme === 'dark'
                ? 'Alternar para Laboratório Claro'
                : 'Alternar para Modo Escuro Técnico'
            }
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

      {/* Discreet Pending / Suspended Account Notice */}
      {access.statusBanner && (
        <div
          role="status"
          className={`flex items-center justify-center gap-2 border-t px-4 py-1.5 text-xs ${
            access.isSuspended
              ? 'border-[#DC2626]/30 bg-[#DC2626]/10 text-[#DC2626] dark:text-red-300'
              : 'border-[#D4A017]/35 bg-[#D4A017]/12 text-[#92400E] dark:text-[#FDE047]'
          }`}
        >
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          <span>{access.statusBanner}</span>
        </div>
      )}
    </header>
  );
}
