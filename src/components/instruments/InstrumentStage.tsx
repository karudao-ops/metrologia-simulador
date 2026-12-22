'use client';

import {
  Compass,
  Eye,
  Link2,
  Link2Off,
  Minimize2,
  Presentation,
  RotateCcw,
  Search,
  Sliders,
  TriangleAlert,
} from 'lucide-react';
import {
  BoreGaugeInstrument,
  CaliperInstrument,
  HeightGaugeInstrument,
  MicrometerInstrument,
  RulerTapeInstrument,
} from '@/components/instruments/linear';
import {
  BevelProtractorInstrument,
  DialIndicatorInstrument,
  DialTestIndicatorInstrument,
  DigitalInclinometerInstrument,
  ProtractorInstrument,
  RoughnessTesterInstrument,
  SpiritLevelInstrument,
} from '@/components/instruments/other';
import type {
  DefectType,
  GuidedDemoStep,
  InstrumentCatalogEntry,
  InstrumentReading,
  InstrumentRenderProps,
  InstrumentState,
  InstrumentVariantSpec,
  MeasurementUnit,
  SessionMode,
  VirtualWorkpiece,
} from '@/domain/types';
import { clamp, formatBrazilianNumber, formatMeasurement, getUnitLabel } from '@/domain/units';
import type { WorkpieceEvaluation } from '@/domain/workpieces';

interface InstrumentStageProps {
  catalogEntry: InstrumentCatalogEntry;
  variant: InstrumentVariantSpec;
  state: InstrumentState;
  reading: InstrumentReading;
  workpiece: VirtualWorkpiece;
  workpiecePresets: VirtualWorkpiece[];
  workpieceEvaluation: WorkpieceEvaluation;
  workpieceTir: number;
  mode: SessionMode;
  hideAnswerHints: boolean;
  loupeLocked?: boolean;
  projectionMode?: boolean;
  onToggleProjectionMode?: () => void;
  activeGuidedStep: { step: GuidedDemoStep; index: number; total: number } | null;
  onSelectVariant: (variantId: string) => void;
  onStateChange: (patch: Partial<InstrumentState>) => void;
  onSelectWorkpiecePreset: (presetId: string) => void;
  onUpdateWorkpiece: (patch: Partial<VirtualWorkpiece>) => void;
}

const DEFECT_LABELS: Record<DefectType, string> = {
  none: 'Peça Ideal (Sem Defeito)',
  ovality: 'Ovalização',
  taper: 'Conicidade',
  flatness: 'Planicidade',
  runout: 'Batimento (TIR)',
  roughness: 'Rugosidade Superficial',
};

function renderInstrumentComponent(props: InstrumentRenderProps) {
  switch (props.state.instrumentId) {
    case 'caliper':
      return <CaliperInstrument {...props} />;
    case 'micrometer':
      return <MicrometerInstrument {...props} />;
    case 'height-gauge':
      return <HeightGaugeInstrument {...props} />;
    case 'ruler-tape':
      return <RulerTapeInstrument {...props} />;
    case 'bore-gauge':
      return <BoreGaugeInstrument {...props} />;
    case 'dial-indicator':
      return <DialIndicatorInstrument {...props} />;
    case 'dial-test-indicator':
      return <DialTestIndicatorInstrument {...props} />;
    case 'roughness-tester':
      return <RoughnessTesterInstrument {...props} />;
    case 'protractor':
      return <ProtractorInstrument {...props} />;
    case 'bevel-protractor':
      return <BevelProtractorInstrument {...props} />;
    case 'spirit-level':
      return <SpiritLevelInstrument {...props} />;
    case 'digital-inclinometer':
      return <DigitalInclinometerInstrument {...props} />;
  }
}

function getUnitShortLabel(unit: MeasurementUnit): string {
  switch (unit) {
    case 'mm':
      return 'mm';
    case 'in':
      return 'pol';
    case 'in-frac':
      return '1/128"';
    case 'deg':
      return '°';
    case 'dms':
      return 'GMS';
    case 'um':
      return 'µm';
    case 'mm/m':
      return 'mm/m';
    case 'percent':
      return '%';
  }
}

export function InstrumentStage({
  catalogEntry,
  variant,
  state,
  reading,
  workpiece,
  workpiecePresets,
  workpieceEvaluation,
  workpieceTir,
  mode,
  hideAnswerHints,
  loupeLocked = false,
  projectionMode = false,
  onToggleProjectionMode,
  activeGuidedStep,
  onSelectVariant,
  onStateChange,
  onSelectWorkpiecePreset,
  onUpdateWorkpiece,
}: InstrumentStageProps) {
  const isExerciseLocked = mode === 'exercise';
  const step = variant.canonicalStep;
  const maxDefectAmplitude =
    catalogEntry.canonicalUnit === 'um'
      ? 6.0
      : catalogEntry.id === 'dial-test-indicator'
        ? 0.3
        : catalogEntry.id === 'bore-gauge'
          ? 0.25
          : 0.4;
  const defectStep = catalogEntry.canonicalUnit === 'um' ? 0.1 : 0.01;

  const supportsWorkpieceDefects =
    catalogEntry.supportedDefects.some((d) => d !== 'none') || workpiecePresets.length > 0;

  const hasRotationalDefect =
    workpiece.defect.type === 'ovality' ||
    workpiece.defect.type === 'runout' ||
    catalogEntry.supportedDefects.includes('ovality') ||
    catalogEntry.supportedDefects.includes('runout');

  const hasAxialDefect =
    workpiece.defect.type === 'taper' ||
    workpiece.defect.type === 'flatness' ||
    workpiece.defect.type === 'roughness' ||
    catalogEntry.supportedDefects.includes('taper') ||
    catalogEntry.supportedDefects.includes('flatness') ||
    catalogEntry.supportedDefects.includes('roughness');

  const nudgeRawValue = (multiplier: number) => {
    const nextVal = clamp(
      Number((state.rawValue + step * multiplier).toFixed(6)),
      variant.min,
      variant.max
    );
    onStateChange({ rawValue: nextVal, coupledToWorkpiece: false });
  };

  const formattedResolution = formatMeasurement(variant.resolution, variant.defaultUnit, variant.resolution, {
    stepMinutes: variant.id === 'analog-5min' ? 5 : undefined,
  });

  const formattedRange = `${formatBrazilianNumber(variant.min, variant.min % 1 === 0 ? 0 : 2)} a ${formatBrazilianNumber(variant.max, variant.max % 1 === 0 ? 0 : 2)} ${getUnitShortLabel(catalogEntry.canonicalUnit)}`;

  const showErrorRow =
    variant.supportsParallax ||
    variant.supportsCosineError ||
    variant.supportsRocking ||
    variant.supportsTolerance;

  return (
    <section
      aria-label="Palco do instrumento"
      className="flex flex-col overflow-hidden rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface)] shadow-xs"
    >
      {/* Top Bar inside Stage */}
      <div className="border-b border-[var(--lab-border)] bg-[var(--lab-surface)] px-4 py-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-base font-bold tracking-tight text-[var(--lab-ink)] sm:text-lg">
                {catalogEntry.name}
              </h1>
              <span
                className={`rounded-sm border px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wide ${
                  variant.technology === 'digital'
                    ? 'border-[var(--lab-accent)]/40 bg-[var(--lab-accent-soft)] text-[var(--lab-accent)]'
                    : 'border-[var(--lab-border)] bg-[var(--lab-surface-alt)] text-[var(--lab-ink-muted)]'
                }`}
              >
                {variant.technology === 'digital' ? 'Digital' : 'Analógico'}
              </span>
              <span className="rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface-alt)] px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-[var(--lab-ink-muted)]">
                Res. {formattedResolution}
              </span>
              <span className="hidden rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface-alt)] px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-[var(--lab-ink-subtle)] sm:inline">
                Faixa: {formattedRange}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-[var(--lab-ink-subtle)]">{catalogEntry.summary}</p>
          </div>

          {/* Right Stage Tools: Lupa + Modo Projeção + Unit Switcher */}
          <div className="flex flex-wrap items-center gap-2">
            {onToggleProjectionMode && (
              <button
                type="button"
                onClick={onToggleProjectionMode}
                aria-pressed={projectionMode}
                title={
                  projectionMode
                    ? 'Sair do Modo Projeção (ou pressione ESC)'
                    : 'Ampliar instrumento e lupa em tela cheia para datashow ou lousa digital'
                }
                className={`inline-flex items-center gap-1.5 rounded-sm border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                  projectionMode
                    ? 'border-[#B70011] bg-[#B70011] text-white hover:bg-[#99000E]'
                    : 'border-[var(--lab-border)] bg-[#1E2025] text-[#D4AF37] hover:bg-slate-800'
                }`}
              >
                {projectionMode ? (
                  <>
                    <Minimize2 className="h-3.5 w-3.5" />
                    <span>Sair da Projeção (ESC)</span>
                  </>
                ) : (
                  <>
                    <Presentation className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Modo Projeção</span>
                  </>
                )}
              </button>
            )}

            {variant.technology === 'analog' && (
              <div className="flex items-center gap-1.5">
                {mode === 'exercise' && !hideAnswerHints && (
                  <span
                    className="inline-flex items-center gap-1 rounded-sm border border-emerald-500/40 bg-emerald-500/10 px-2 py-1 font-mono text-[10px] font-semibold text-emerald-700 dark:text-emerald-300"
                    title="Resposta enviada: o retículo verde de coincidência está visível na lupa óptica"
                  >
                    <span
                      className="h-1.5 w-1.5 rounded-full bg-emerald-500"
                      aria-hidden="true"
                    />
                    Gabarito na Lupa
                  </span>
                )}
                <button
                  type="button"
                  disabled={loupeLocked}
                  onClick={() => {
                    if (!loupeLocked) {
                      onStateChange({ magnifierOpen: !state.magnifierOpen });
                    }
                  }}
                  aria-pressed={state.magnifierOpen}
                  title={
                    loupeLocked
                      ? 'Lupa óptica bloqueada pelo professor nesta atividade avaliativa'
                      : state.magnifierOpen
                        ? 'Fechar lupa óptica de ampliação da escala'
                        : 'Abrir lupa óptica para inspecionar as graduações da escala com ampliação'
                  }
                  className={`inline-flex items-center gap-1.5 rounded-sm border px-2.5 py-1.5 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-55 ${
                    loupeLocked
                      ? 'border-[#DC2626]/40 bg-[#DC2626]/10 text-[#DC2626] dark:text-red-400'
                      : state.magnifierOpen
                        ? 'border-[var(--lab-accent)] bg-[var(--lab-accent)] text-white'
                        : 'border-[var(--lab-border)] bg-[var(--lab-surface-alt)] text-[var(--lab-ink)] hover:border-[var(--lab-border-strong)]'
                  }`}
                >
                  <Search className="h-3.5 w-3.5" />
                  <span>
                    {loupeLocked
                      ? 'Lupa Bloqueada'
                      : `Lupa ${state.magnifierOpen ? 'Ativa' : ''}`}
                  </span>
                </button>
              </div>
            )}

            {variant.supportedUnits.length > 1 && (
              <div
                className="inline-flex items-center rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface-alt)] p-0.5"
                role="group"
                aria-label="Selecionar unidade de exibição"
              >
                {variant.supportedUnits.map((unitOption) => {
                  const isActiveUnit = state.unit === unitOption;
                  return (
                    <button
                      key={unitOption}
                      type="button"
                      onClick={() => onStateChange({ unit: unitOption })}
                      title={getUnitLabel(unitOption)}
                      className={`rounded-sm px-2 py-1 font-mono text-[11px] font-semibold transition-colors ${
                        isActiveUnit
                          ? 'bg-[var(--lab-surface)] text-[var(--lab-accent)] shadow-xs'
                          : 'text-[var(--lab-ink-muted)] hover:text-[var(--lab-ink)]'
                      }`}
                    >
                      {getUnitShortLabel(unitOption)}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Variant Selector Pills */}
        {catalogEntry.variants.length > 1 && (
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-[var(--lab-border)] pt-2.5">
            <span className="mr-1 text-[10px] font-bold uppercase tracking-wider text-[var(--lab-ink-subtle)]">
              Modelo:
            </span>
            {catalogEntry.variants.map((v) => {
              const isSelected = v.id === variant.id;
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => onSelectVariant(v.id)}
                  title={v.label}
                  className={`rounded-sm border px-2.5 py-1 text-xs font-medium transition-colors ${
                    isSelected
                      ? 'border-[var(--lab-accent)] bg-[var(--lab-accent-soft)] font-semibold text-[var(--lab-accent)]'
                      : 'border-[var(--lab-border)] bg-[var(--lab-surface)] text-[var(--lab-ink-muted)] hover:border-[var(--lab-border-strong)] hover:text-[var(--lab-ink)]'
                  }`}
                >
                  {v.shortLabel}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Central SVG Stage */}
      <div
        className={`lab-grid-bg relative flex flex-col items-center justify-center overflow-x-auto px-3 py-5 sm:px-6 ${
          projectionMode ? 'min-h-[72vh] px-4 py-8 sm:px-10' : 'min-h-[340px] sm:min-h-[390px]'
        }`}
      >
        {/* Classroom Projection Mode Watermark */}
        {projectionMode && (
          <div className="pointer-events-none absolute right-4 top-3 z-20 rounded-sm border border-[#D4AF37]/60 bg-[#1E2025]/95 px-3 py-1 font-mono text-[11px] font-bold text-[#D4AF37] shadow-md">
            MetroLab • Pratique em casa: metrologia-simulador-well.web.app
          </div>
        )}

        {activeGuidedStep && (
          <div className="mb-3 flex w-full max-w-3xl items-center justify-between gap-2 rounded-sm border border-[var(--lab-accent)]/40 bg-[var(--lab-surface)]/95 px-3 py-1.5 text-xs shadow-xs">
            <div className="flex items-center gap-2">
              <span className="rounded-sm bg-[var(--lab-accent)] px-1.5 py-0.5 font-mono text-[10px] font-bold text-white tabular-nums">
                PASSO {activeGuidedStep.index + 1}/{activeGuidedStep.total}
              </span>
              <span className="font-semibold text-[var(--lab-ink)]">
                {activeGuidedStep.step.title}
              </span>
            </div>
            <span className="hidden font-mono text-[11px] text-[var(--lab-accent)] sm:inline">
              Foco: {activeGuidedStep.step.highlightPart}
            </span>
          </div>
        )}

        {reading.isOutOfRange && (
          <div className="mb-3 flex w-full max-w-3xl items-center gap-2 rounded-sm border border-[var(--lab-fail)]/40 bg-[var(--lab-fail-soft)] px-3 py-1.5 text-xs font-medium text-[var(--lab-fail)]">
            <TriangleAlert className="h-4 w-4 shrink-0" />
            <span>
              {reading.rangeWarning ??
                'Valor fora da capacidade nominal de medição deste modelo.'}
            </span>
          </div>
        )}

        <div
          className={`w-full ${
            projectionMode ? 'max-w-[1600px] contrast-[1.18]' : 'max-w-4xl'
          }`}
        >
          {renderInstrumentComponent({
            variant,
            state,
            reading,
            workpiece,
            hideAnswerHints,
            onStateChange,
          })}
        </div>
      </div>

      {/* Tactile Precision Control Strip */}
      <div className="space-y-3 border-t border-[var(--lab-border)] bg-[var(--lab-surface-alt)] px-4 py-3">
        {/* Row 1: Primary Positioning + Step Buttons */}
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center">
          <div className="flex items-center gap-2 text-xs font-semibold text-[var(--lab-ink)] lg:w-44 lg:shrink-0">
            <Sliders className="h-3.5 w-3.5 text-[var(--lab-accent)]" />
            <span>Ajuste Fino</span>
            {state.coupledToWorkpiece && (
              <span className="rounded-sm bg-[var(--lab-accent-soft)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--lab-accent)]">
                Peça
              </span>
            )}
          </div>

          <div className="flex flex-1 items-center gap-2">
            <span className="hidden font-mono text-[11px] tabular-nums text-[var(--lab-ink-subtle)] sm:inline">
              {formatBrazilianNumber(variant.min, variant.min % 1 === 0 ? 0 : 2)}
            </span>
            <input
              type="range"
              aria-label="Controle de posição do instrumento"
              min={variant.min}
              max={variant.max}
              step={variant.canonicalStep}
              value={clamp(state.rawValue, variant.min, variant.max)}
              onChange={(e) =>
                onStateChange({
                  rawValue: Number.parseFloat(e.target.value),
                  coupledToWorkpiece: false,
                })
              }
              className="metrology-slider w-full"
            />
            <span className="hidden font-mono text-[11px] tabular-nums text-[var(--lab-ink-subtle)] sm:inline">
              {formatBrazilianNumber(variant.max, variant.max % 1 === 0 ? 0 : 2)}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1">
            {([-10, -1, 1, 10] as const).map((mult) => (
              <button
                key={mult}
                type="button"
                onClick={() => nudgeRawValue(mult)}
                title={`${mult > 0 ? '+' : ''}${mult}× resolução`}
                className="rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface)] px-2 py-1 font-mono text-xs font-semibold tabular-nums text-[var(--lab-ink)] transition-colors hover:border-[var(--lab-accent)] hover:text-[var(--lab-accent)]"
              >
                {mult > 0 ? `+${mult}×` : `${mult}×`}
              </button>
            ))}

            {variant.supportsZero && (
              <button
                type="button"
                onClick={() =>
                  onStateChange({
                    zeroOffset: state.zeroOffset !== 0 ? 0 : state.rawValue,
                  })
                }
                title="Zerar referência relativa (ZERO)"
                className={`ml-1 rounded-sm border px-2 py-1 font-mono text-[11px] font-semibold transition-colors ${
                  state.zeroOffset !== 0
                    ? 'border-[var(--lab-accent)] bg-[var(--lab-accent-soft)] text-[var(--lab-accent)]'
                    : 'border-[var(--lab-border)] bg-[var(--lab-surface)] text-[var(--lab-ink-muted)] hover:text-[var(--lab-ink)]'
                }`}
              >
                {state.zeroOffset !== 0 ? 'Reset ZERO' : 'ZERO'}
              </button>
            )}

            {/* Instrument-specific quick switches */}
            {catalogEntry.id === 'ruler-tape' && variant.subtype === 'tape' && (
              <button
                type="button"
                onClick={() =>
                  onStateChange({
                    tapeMode: state.tapeMode === 'external' ? 'internal' : 'external',
                  })
                }
                className="ml-1 rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface)] px-2 py-1 text-[11px] font-semibold text-[var(--lab-ink)] hover:border-[var(--lab-accent)]"
              >
                Gancho: {state.tapeMode === 'external' ? 'Externo (Puxar)' : 'Interno (Empurrar)'}
              </button>
            )}

            {catalogEntry.id === 'spirit-level' && (
              <select
                aria-label="Comprimento de base do nível"
                value={state.levelBaseLengthMm}
                onChange={(e) =>
                  onStateChange({ levelBaseLengthMm: Number.parseInt(e.target.value, 10) })
                }
                className="ml-1 rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface)] px-2 py-1 font-mono text-[11px] text-[var(--lab-ink)]"
              >
                <option value={200}>Base 200 mm</option>
                <option value={500}>Base 500 mm</option>
                <option value={1000}>Base 1000 mm</option>
              </select>
            )}

            {catalogEntry.id === 'roughness-tester' && (
              <select
                aria-label="Comprimento de amostragem cutoff"
                value={state.cutoffMm}
                onChange={(e) =>
                  onStateChange({
                    cutoffMm: Number.parseFloat(e.target.value) as 0.25 | 0.8 | 2.5,
                  })
                }
                className="ml-1 rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface)] px-2 py-1 font-mono text-[11px] text-[var(--lab-ink)]"
              >
                <option value={0.25}>λc 0,25 mm</option>
                <option value={0.8}>λc 0,80 mm</option>
                <option value={2.5}>λc 2,50 mm</option>
              </select>
            )}
          </div>
        </div>

        {/* Row 2: Metrology Errors (Parallax, Cosine, Rocking) & Tolerances */}
        {showErrorRow && (
          <div className="grid grid-cols-1 gap-3 border-t border-[var(--lab-border)] pt-2.5 md:grid-cols-2">
            {variant.supportsParallax && (
              <div className="flex flex-col gap-1.5 rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface)] px-3 py-2">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="parallax-slider"
                    className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--lab-ink)]"
                  >
                    <Eye className="h-3.5 w-3.5 text-[var(--lab-warn)]" />
                    <span>Ângulo de Visada (Paralaxe)</span>
                  </label>
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`font-mono text-[11px] font-semibold tabular-nums ${
                        state.parallaxAngleDeg !== 0
                          ? 'text-[var(--lab-warn)]'
                          : 'text-[var(--lab-pass)]'
                      }`}
                    >
                      {state.parallaxAngleDeg > 0 ? `+${state.parallaxAngleDeg}°` : `${state.parallaxAngleDeg}°`}
                    </span>
                    <button
                      type="button"
                      onClick={() => onStateChange({ parallaxAngleDeg: 0 })}
                      className="inline-flex items-center gap-1 rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface-alt)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--lab-ink-muted)] hover:border-[var(--lab-accent)] hover:text-[var(--lab-ink)]"
                    >
                      <RotateCcw className="h-2.5 w-2.5" />
                      Alinhar 0°
                    </button>
                  </div>
                </div>
                <input
                  id="parallax-slider"
                  type="range"
                  min={-25}
                  max={25}
                  step={1}
                  value={state.parallaxAngleDeg}
                  onChange={(e) =>
                    onStateChange({ parallaxAngleDeg: Number.parseInt(e.target.value, 10) })
                  }
                  className="metrology-slider w-full"
                />
              </div>
            )}

            {variant.supportsCosineError && (
              <div className="flex flex-col gap-1.5 rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface)] px-3 py-2">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="cosine-slider"
                    className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--lab-ink)]"
                  >
                    <Compass className="h-3.5 w-3.5 text-[var(--lab-warn)]" />
                    <span>Inclinação da Haste (Erro de Cosseno)</span>
                  </label>
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`font-mono text-[11px] font-semibold tabular-nums ${
                        state.cosineAngleDeg > 0
                          ? 'text-[var(--lab-warn)]'
                          : 'text-[var(--lab-pass)]'
                      }`}
                    >
                      {state.cosineAngleDeg}° (×
                      {(1 / Math.cos((state.cosineAngleDeg * Math.PI) / 180)).toFixed(3)})
                    </span>
                    <button
                      type="button"
                      onClick={() => onStateChange({ cosineAngleDeg: 0 })}
                      className="rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface-alt)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--lab-ink-muted)] hover:border-[var(--lab-accent)]"
                    >
                      0°
                    </button>
                  </div>
                </div>
                <input
                  id="cosine-slider"
                  type="range"
                  min={0}
                  max={30}
                  step={1}
                  value={state.cosineAngleDeg}
                  onChange={(e) =>
                    onStateChange({ cosineAngleDeg: Number.parseInt(e.target.value, 10) })
                  }
                  className="metrology-slider w-full"
                />
              </div>
            )}

            {variant.supportsRocking && (
              <div className="flex flex-col gap-1.5 rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface)] px-3 py-2">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="rocking-slider"
                    className="text-[11px] font-semibold text-[var(--lab-ink)]"
                  >
                    Balanço do Súbito (Ponto de Inversão)
                  </label>
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`font-mono text-[11px] font-semibold tabular-nums ${
                        Math.abs(state.rockAngleDeg) > 0.25
                          ? 'text-[var(--lab-warn)]'
                          : 'text-[var(--lab-pass)]'
                      }`}
                    >
                      {state.rockAngleDeg > 0 ? `+${state.rockAngleDeg}°` : `${state.rockAngleDeg}°`}
                    </span>
                    <button
                      type="button"
                      onClick={() => onStateChange({ rockAngleDeg: 0 })}
                      className="rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface-alt)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--lab-ink-muted)] hover:border-[var(--lab-accent)]"
                    >
                      Centro 0°
                    </button>
                  </div>
                </div>
                <input
                  id="rocking-slider"
                  type="range"
                  min={-12}
                  max={12}
                  step={0.5}
                  value={state.rockAngleDeg}
                  onChange={(e) =>
                    onStateChange({ rockAngleDeg: Number.parseFloat(e.target.value) })
                  }
                  className="metrology-slider w-full"
                />
                <p className="text-[10px] text-[var(--lab-ink-subtle)]">
                  Oscile a haste até encontrar o ponto de inversão do ponteiro (menor diâmetro = diâmetro real do furo).
                </p>
              </div>
            )}

            {variant.supportsTolerance && (
              <div className="flex flex-col gap-1.5 rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface)] px-3 py-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-[var(--lab-ink)]">
                    Limites Passa / Não-Passa ({getUnitShortLabel(catalogEntry.canonicalUnit)})
                  </span>
                  {reading.passFailStatus && !hideAnswerHints && (
                    <span
                      className={`rounded-sm px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase ${
                        reading.passFailStatus === 'pass'
                          ? 'bg-[var(--lab-pass-soft)] text-[var(--lab-pass)]'
                          : 'bg-[var(--lab-fail-soft)] text-[var(--lab-fail)]'
                      }`}
                    >
                      {reading.passFailStatus === 'pass' ? 'PASSA' : 'NÃO-PASSA'}
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="flex items-center gap-1.5 text-[11px] text-[var(--lab-ink-subtle)]">
                    <span>Mín:</span>
                    <input
                      type="number"
                      step={variant.canonicalStep * 5}
                      value={state.toleranceLower}
                      onChange={(e) => {
                        const parsed = Number.parseFloat(e.target.value);
                        if (Number.isFinite(parsed)) {
                          onStateChange({ toleranceLower: parsed });
                        }
                      }}
                      className="w-full rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface-alt)] px-2 py-1 font-mono text-xs tabular-nums text-[var(--lab-ink)]"
                    />
                  </label>
                  <label className="flex items-center gap-1.5 text-[11px] text-[var(--lab-ink-subtle)]">
                    <span>Máx:</span>
                    <input
                      type="number"
                      step={variant.canonicalStep * 5}
                      value={state.toleranceUpper}
                      onChange={(e) => {
                        const parsed = Number.parseFloat(e.target.value);
                        if (Number.isFinite(parsed)) {
                          onStateChange({ toleranceUpper: parsed });
                        }
                      }}
                      className="w-full rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface-alt)] px-2 py-1 font-mono text-xs tabular-nums text-[var(--lab-ink)]"
                    />
                  </label>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Row 3: Virtual Workpiece & Geometric Defects Bar */}
        {supportsWorkpieceDefects && (
          <div className="rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface)] px-3 py-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--lab-ink-subtle)]">
                  Peça Virtual &amp; Defeitos
                </span>

                <button
                  type="button"
                  onClick={() =>
                    onStateChange({ coupledToWorkpiece: !state.coupledToWorkpiece })
                  }
                  className={`inline-flex items-center gap-1.5 rounded-sm border px-2 py-1 text-[11px] font-semibold transition-colors ${
                    state.coupledToWorkpiece
                      ? 'border-[var(--lab-accent)] bg-[var(--lab-accent-soft)] text-[var(--lab-accent)]'
                      : 'border-[var(--lab-border)] bg-[var(--lab-surface-alt)] text-[var(--lab-ink-muted)] hover:text-[var(--lab-ink)]'
                  }`}
                >
                  {state.coupledToWorkpiece ? (
                    <>
                      <Link2 className="h-3.5 w-3.5" />
                      <span>Acoplado à Peça</span>
                    </>
                  ) : (
                    <>
                      <Link2Off className="h-3.5 w-3.5" />
                      <span>Acoplar à Peça</span>
                    </>
                  )}
                </button>

                {!isExerciseLocked && workpiecePresets.length > 0 && (
                  <select
                    aria-label="Selecionar peça virtual pré-configurada"
                    value={workpiece.id}
                    onChange={(e) => onSelectWorkpiecePreset(e.target.value)}
                    className="rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface-alt)] px-2 py-1 text-xs text-[var(--lab-ink)]"
                  >
                    {workpiecePresets.map((preset) => (
                      <option key={preset.id} value={preset.id}>
                        {preset.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {state.coupledToWorkpiece && !hideAnswerHints && (
                <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums text-[var(--lab-ink-muted)]">
                  <span>{workpieceEvaluation.defectSummary}</span>
                  {workpieceTir > 0 && (
                    <span className="rounded-sm bg-[var(--lab-warn-soft)] px-1.5 py-0.5 font-semibold text-[var(--lab-warn)]">
                      TIR: {formatBrazilianNumber(workpieceTir, 3)}{' '}
                      {getUnitShortLabel(catalogEntry.canonicalUnit)}
                    </span>
                  )}
                </div>
              )}
            </div>

            <div className="mt-2.5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {/* Defect Type */}
              {!isExerciseLocked && catalogEntry.supportedDefects.length > 1 && (
                <label className="flex flex-col gap-1 text-[11px] font-medium text-[var(--lab-ink-subtle)]">
                  <span>Tipo de Defeito</span>
                  <select
                    value={workpiece.defect.type}
                    onChange={(e) => {
                      const nextType = e.target.value as DefectType;
                      onUpdateWorkpiece({
                        defect: {
                          type: nextType,
                          amplitude:
                            nextType === 'none'
                              ? 0
                              : workpiece.defect.amplitude > 0
                                ? workpiece.defect.amplitude
                                : defectStep * 4,
                        },
                      });
                    }}
                    className="rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface-alt)] px-2 py-1 text-xs text-[var(--lab-ink)]"
                  >
                    {catalogEntry.supportedDefects.map((defect) => (
                      <option key={defect} value={defect}>
                        {DEFECT_LABELS[defect]}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              {/* Defect Amplitude */}
              {!isExerciseLocked && workpiece.defect.type !== 'none' && (
                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-medium text-[var(--lab-ink-subtle)]">Amplitude</span>
                    <span className="font-mono font-semibold tabular-nums text-[var(--lab-ink)]">
                      {formatBrazilianNumber(workpiece.defect.amplitude, 2)}{' '}
                      {getUnitShortLabel(catalogEntry.canonicalUnit)}
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="Amplitude do defeito geométrico"
                    min={0}
                    max={maxDefectAmplitude}
                    step={defectStep}
                    value={clamp(workpiece.defect.amplitude, 0, maxDefectAmplitude)}
                    onChange={(e) =>
                      onUpdateWorkpiece({
                        defect: {
                          type: workpiece.defect.type,
                          amplitude: Number.parseFloat(e.target.value),
                        },
                      })
                    }
                    className="metrology-slider mt-1 w-full"
                  />
                </div>
              )}

              {/* Workpiece Rotation 0-360° */}
              {hasRotationalDefect && (
                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-medium text-[var(--lab-ink-subtle)]">
                      Rotação da Peça
                    </span>
                    <span className="font-mono font-semibold tabular-nums text-[var(--lab-ink)]">
                      {state.workpieceAngleDeg}°
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="Ângulo de rotação da peça virtual"
                    min={0}
                    max={360}
                    step={5}
                    value={state.workpieceAngleDeg}
                    onChange={(e) =>
                      onStateChange({
                        workpieceAngleDeg: Number.parseInt(e.target.value, 10),
                      })
                    }
                    className="metrology-slider mt-1 w-full"
                  />
                </div>
              )}

              {/* Axial/Linear Scan Position 0-100 mm */}
              {hasAxialDefect && (
                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-medium text-[var(--lab-ink-subtle)]">
                      Posição Axial (Varredura)
                    </span>
                    <span className="font-mono font-semibold tabular-nums text-[var(--lab-ink)]">
                      {state.workpiecePositionMm} mm
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="Posição axial de varredura na peça virtual"
                    min={0}
                    max={Math.max(workpiece.lengthMm || 100, 100)}
                    step={1}
                    value={state.workpiecePositionMm}
                    onChange={(e) =>
                      onStateChange({
                        workpiecePositionMm: Number.parseInt(e.target.value, 10),
                      })
                    }
                    className="metrology-slider mt-1 w-full"
                  />
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
