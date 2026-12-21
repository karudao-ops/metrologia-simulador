'use client';

import { useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Compass,
  Gauge,
  MoveHorizontal,
  Ruler,
  X,
} from 'lucide-react';
import { CATEGORY_METADATA, getInstrumentsByCategory } from '@/domain/catalog';
import type {
  InstrumentCategory,
  InstrumentId,
  InstrumentStats,
} from '@/domain/types';

interface CategorySidebarProps {
  selectedInstrumentId: InstrumentId;
  onSelectInstrument: (id: InstrumentId) => void;
  instrumentStats: InstrumentStats[];
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const CATEGORIES: InstrumentCategory[] = ['linear', 'comparison', 'angular', 'level'];

const CATEGORY_ICONS: Record<InstrumentCategory, typeof Ruler> = {
  linear: Ruler,
  comparison: Gauge,
  angular: Compass,
  level: MoveHorizontal,
};

function getAccuracyColor(accuracy: number): string {
  if (accuracy >= 70) {
    return 'bg-[var(--lab-pass-soft)] text-[var(--lab-pass)]';
  }
  if (accuracy >= 45) {
    return 'bg-[var(--lab-warn-soft)] text-[var(--lab-warn)]';
  }
  return 'bg-[var(--lab-fail-soft)] text-[var(--lab-fail)]';
}

export function CategorySidebar({
  selectedInstrumentId,
  onSelectInstrument,
  instrumentStats,
  isCollapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
}: CategorySidebarProps) {
  const [openCategories, setOpenCategories] = useState<Record<InstrumentCategory, boolean>>({
    linear: true,
    comparison: true,
    angular: true,
    level: true,
  });

  const statsMap = new Map<InstrumentId, InstrumentStats>(
    instrumentStats.map((s) => [s.instrumentId, s])
  );

  const toggleCategory = (cat: InstrumentCategory) => {
    setOpenCategories((prev) => ({ ...prev, [cat]: !prev[cat] }));
  };

  const handleSelect = (id: InstrumentId) => {
    onSelectInstrument(id);
    onCloseMobile();
  };

  const renderCatalogList = (compact: boolean) => (
    <div className="flex-1 overflow-y-auto px-2 py-2.5">
      {CATEGORIES.map((category) => {
        const meta = CATEGORY_METADATA[category];
        const Icon = CATEGORY_ICONS[category];
        const instruments = getInstrumentsByCategory(category);
        const isOpen = openCategories[category];

        return (
          <div key={category} className="mb-3 last:mb-0">
            {!compact ? (
              <button
                type="button"
                onClick={() => toggleCategory(category)}
                className="flex w-full items-center justify-between gap-1.5 rounded-sm px-2 py-1.5 text-left text-[11px] font-bold leading-tight tracking-wider uppercase text-[var(--lab-ink-subtle)] transition-colors hover:bg-[var(--lab-surface-alt)] hover:text-[var(--lab-ink)]"
              >
                <span className="flex min-w-0 items-center gap-1.5">
                  <Icon className="h-3.5 w-3.5 shrink-0 text-[var(--lab-accent)]" />
                  <span className="truncate">{meta.label}</span>
                </span>
                {isOpen ? (
                  <ChevronDown className="h-3.5 w-3.5 shrink-0" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5 shrink-0" />
                )}
              </button>
            ) : (
              <div
                className="mb-1 flex items-center justify-center py-1 text-[var(--lab-ink-subtle)]"
                title={meta.label}
              >
                <Icon className="h-4 w-4 text-[var(--lab-accent)]" />
              </div>
            )}

            {(isOpen || compact) && (
              <ul className="mt-1 space-y-0.5">
                {instruments.map((inst) => {
                  const isSelected = inst.id === selectedInstrumentId;
                  const stat = statsMap.get(inst.id);
                  const hasAttempts = stat && stat.attempts > 0;

                  if (compact) {
                    return (
                      <li key={inst.id}>
                        <button
                          type="button"
                          onClick={() => handleSelect(inst.id)}
                          title={`${inst.name} (${inst.variants.length} variantes)`}
                          className={`flex h-9 w-full items-center justify-center rounded-sm border text-[11px] font-bold transition-colors ${
                            isSelected
                              ? 'border-[var(--lab-accent)] bg-[var(--lab-accent-soft)] text-[var(--lab-accent)]'
                              : 'border-transparent text-[var(--lab-ink-muted)] hover:bg-[var(--lab-surface-alt)] hover:text-[var(--lab-ink)]'
                          }`}
                        >
                          {inst.shortName.slice(0, 3).toUpperCase()}
                        </button>
                      </li>
                    );
                  }

                  return (
                    <li key={inst.id}>
                      <button
                        type="button"
                        onClick={() => handleSelect(inst.id)}
                        aria-current={isSelected ? 'true' : undefined}
                        className={`group flex w-full items-center justify-between gap-2 rounded-sm border-l-2 px-2.5 py-2 text-left transition-colors ${
                          isSelected
                            ? 'border-l-[var(--lab-accent)] bg-[var(--lab-accent-soft)] text-[var(--lab-ink)]'
                            : 'border-l-transparent text-[var(--lab-ink-muted)] hover:bg-[var(--lab-surface-alt)] hover:text-[var(--lab-ink)]'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div
                            className={`truncate text-xs ${
                              isSelected ? 'font-bold text-[var(--lab-ink)]' : 'font-medium'
                            }`}
                          >
                            {inst.shortName}
                          </div>
                          <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-[var(--lab-ink-subtle)]">
                            <span className="font-mono tabular-nums">
                              {inst.variants.length}{' '}
                              {inst.variants.length === 1 ? 'modelo' : 'modelos'}
                            </span>
                            {inst.supportedDefects.some((d) => d !== 'none') && (
                              <span className="rounded-sm bg-[var(--lab-surface)] px-1 py-0.2 border border-[var(--lab-border)] text-[9px] uppercase tracking-wide">
                                Peça
                              </span>
                            )}
                          </div>
                        </div>

                        {hasAttempts && (
                          <span
                            title={`Taxa de acerto: ${stat.accuracyPercent.toFixed(0)}% (${stat.passed}/${stat.attempts})`}
                            className={`shrink-0 rounded-sm px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${getAccuracyColor(
                              stat.accuracyPercent
                            )}`}
                          >
                            {Math.round(stat.accuracyPercent)}%
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        );
      })}
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      <aside
        aria-label="Catálogo de instrumentos"
        className={`hidden shrink-0 flex-col border-r border-[var(--lab-border)] bg-[var(--lab-surface)] transition-[width] duration-150 lg:flex ${
          isCollapsed ? 'w-14' : 'w-64'
        }`}
      >
        <div className="flex h-10 items-center justify-between border-b border-[var(--lab-border)] px-2.5">
          {!isCollapsed && (
            <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--lab-ink-subtle)]">
              Instrumentos (12)
            </span>
          )}
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={isCollapsed ? 'Expandir barra lateral' : 'Recolher barra lateral'}
            title={isCollapsed ? 'Expandir catálogo' : 'Recolher catálogo'}
            className="ml-auto inline-flex h-7 w-7 items-center justify-center rounded-sm text-[var(--lab-ink-subtle)] transition-colors hover:bg-[var(--lab-surface-alt)] hover:text-[var(--lab-ink)]"
          >
            {isCollapsed ? (
              <ChevronRight className="h-4 w-4" />
            ) : (
              <ChevronLeft className="h-4 w-4" />
            )}
          </button>
        </div>
        {renderCatalogList(isCollapsed)}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-[1px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col border-r border-[var(--lab-border)] bg-[var(--lab-surface)] shadow-xl">
            <div className="flex h-12 items-center justify-between border-b border-[var(--lab-border)] px-3">
              <span className="text-xs font-bold uppercase tracking-wider text-[var(--lab-ink)]">
                Catálogo de Instrumentos
              </span>
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Fechar catálogo"
                className="inline-flex h-8 w-8 items-center justify-center rounded-sm text-[var(--lab-ink-muted)] hover:bg-[var(--lab-surface-alt)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {renderCatalogList(false)}
          </aside>
        </div>
      )}
    </>
  );
}
