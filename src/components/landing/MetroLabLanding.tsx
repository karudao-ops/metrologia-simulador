'use client';

import { useState } from 'react';
import {
  ArrowRight,
  Award,
  CheckCircle2,
  Compass,
  ExternalLink,
  Eye,
  Gauge,
  GraduationCap,
  Layers,
  LogIn,
  MoveHorizontal,
  Play,
  Presentation,
  Ruler,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Target,
  Users,
  X,
} from 'lucide-react';
import {
  ROLE_LABELS,
  STATUS_LABELS,
  type AccessEvaluation,
  type DimensioUserProfile,
} from '@/domain/auth';
import { CATEGORY_METADATA, getInstrumentsByCategory } from '@/domain/catalog';
import type { PlanProductId } from '@/domain/plans';
import type { InstrumentCategory, InstrumentId } from '@/domain/types';

interface MetroLabLandingProps {
  user: DimensioUserProfile | null;
  access: AccessEvaluation;
  onEnterSimulator: (instrumentId?: InstrumentId) => void;
  onEnterProjectionMode: () => void;
  onOpenTracks: () => void;
  onOpenCheckout: (planId?: PlanProductId) => void;
  onOpenVerifyCertificate: () => void;
  onOpenAuth: (initialView?: 'login' | 'register') => void;
  onOpenTeacherDashboard: () => void;
  onOpenStudentClasses: () => void;
  onOpenCredits: () => void;
}

type PreviewFeature = 'loupe' | 'parallax' | 'defects';
type PlanModalKind = 'student_plus' | 'teacher_pro' | 'terms' | null;

const CATEGORIES: Array<{ id: InstrumentCategory; icon: typeof Ruler }> = [
  { id: 'linear', icon: Ruler },
  { id: 'comparison', icon: Gauge },
  { id: 'angular', icon: Compass },
  { id: 'level', icon: MoveHorizontal },
];

const PEDAGOGICAL_PILLARS = [
  {
    icon: Layers,
    title: '12 Instrumentos & 30 Variantes',
    description:
      'Do paquímetro 0,05 mm e micrômetro milesimal 0,001 mm ao rugosímetro Ra/Rz, súbito interno e goniômetro universal 5\'.',
  },
  {
    icon: Eye,
    title: 'Física de Erro Real',
    description:
      'Simulação autêntica de erro de paralaxe óptica, erro de cosseno no apalpador, ponto de inversão no súbito e gancho móvel na trena.',
  },
  {
    icon: Target,
    title: 'Peças Virtuais Defeituosas',
    description:
      'Configure ovalização, conicidade, erro de planicidade e batimento radial (TIR) para treinar inspeção Passa / Não-Passa.',
  },
  {
    icon: Search,
    title: 'Diagnóstico Inteligente',
    description:
      'Identifica exatamente onde o aluno errou na leitura (escala fixa, meio-milímetro da bainha, contador de voltas ou sinal).',
  },
];

const PREVIEW_FEATURES: Array<{
  id: PreviewFeature;
  label: string;
  badge: string;
  caption: string;
}> = [
  {
    id: 'loupe',
    label: 'Lupa Óptica Sem Corte',
    badge: 'ZOOM 3,5× DIN 862',
    caption:
      'O retículo acompanha dinamicamente o traço de coincidência do nônio sem jamais cortar a leitura.',
  },
  {
    id: 'parallax',
    label: 'Erro de Paralaxe',
    badge: 'ÂNGULO DE VISÃO ±15°',
    caption:
      'Desloca a projeção aparente entre escalas até o aluno alinhar a visão ortogonalmente em 0°.',
  },
  {
    id: 'defects',
    label: 'Defeitos Geométricos',
    badge: 'TIR • OVALIZAÇÃO • CONICIDADE',
    caption:
      'Gire e varra peças virtuais acopladas ao instrumento para detectar desvios fora de tolerância.',
  },
];

export function MetroLabLanding({
  user,
  access,
  onEnterSimulator,
  onEnterProjectionMode,
  onOpenTracks,
  onOpenCheckout,
  onOpenVerifyCertificate,
  onOpenAuth,
  onOpenTeacherDashboard,
  onOpenStudentClasses,
  onOpenCredits,
}: MetroLabLandingProps) {
  const [videoFailed, setVideoFailed] = useState(false);
  const [activePreview, setActivePreview] = useState<PreviewFeature>('loupe');
  const [planModal, setPlanModal] = useState<PlanModalKind>(null);

  const scrollToPlans = () => {
    const el = document.getElementById('planos-metrolab');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const activePreviewMeta =
    PREVIEW_FEATURES.find((f) => f.id === activePreview) ?? PREVIEW_FEATURES[0];

  return (
    <div className="space-y-10 pb-8">
      {/* 1. HERO SECTION DE AÇÃO IMEDIATA */}
      <section className="relative overflow-hidden rounded-sm border border-slate-700 bg-[#1E2025] text-white shadow-xl">
        {/* Precision Blueprint Grid */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-20"
          style={{
            backgroundImage:
              'linear-gradient(to right, #475569 1px, transparent 1px), linear-gradient(to bottom, #475569 1px, transparent 1px)',
            backgroundSize: '28px 28px',
          }}
        />
        {/* Technical Red Precision Accent Strip */}
        <div className="h-1 w-full bg-gradient-to-r from-[#B70011] via-[#D4AF37] to-[#1E2025]" />

        <div className="relative grid grid-cols-1 gap-8 p-6 sm:p-8 lg:grid-cols-12 lg:items-center lg:p-10">
          {/* Left Copy & CTAs */}
          <div className="space-y-5 lg:col-span-7">
            <div className="inline-flex flex-wrap items-center gap-2">
              <span className="rounded-sm border border-[#D4AF37]/60 bg-[#D4AF37]/15 px-2.5 py-1 font-mono text-[11px] font-bold uppercase tracking-widest text-[#D4AF37]">
                DIMENSIO • MetroLab
              </span>
              <span className="rounded-sm border border-[#B70011]/60 bg-[#B70011]/20 px-2 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-rose-200">
                DIN 862 · DIN 863 · ISO 1302
              </span>
            </div>

            <div>
              <h1
                className="text-2xl font-bold leading-tight tracking-tight text-white sm:text-4xl"
                style={{ fontFamily: "'Chakra Petch', sans-serif" }}
              >
                Bancada Digital de Metrologia Industrial com{' '}
                <span className="text-[#D4AF37]">Precisão Normativa (DIN / ISO)</span>
              </h1>
              <p className="mt-3 max-w-2xl text-sm leading-relaxed text-slate-300 sm:text-base">
                Desenvolvido para <strong className="text-white">escolas técnicas (SENAI, ETECs, IFs)</strong>,
                cursos de <strong className="text-white">engenharia mecânica</strong> e equipes de{' '}
                <strong className="text-white">controle de qualidade</strong>. Pratique leituras reais,
                diagnostique erros de medição e emita certificados digitais com QR Code.
              </p>
            </div>

            {/* Primary CTAs */}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => onEnterSimulator()}
                className="inline-flex items-center gap-2 rounded-sm bg-[#B70011] px-5 py-3 text-xs font-bold uppercase tracking-wider text-white shadow-md transition-colors hover:bg-[#99000E]"
              >
                <SlidersHorizontal className="h-4 w-4" />
                Abrir Bancada (Prática Livre Gratuita)
                <ArrowRight className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={scrollToPlans}
                className="inline-flex items-center gap-2 rounded-sm border border-[#D4AF37]/70 bg-[#D4AF37]/10 px-4 py-3 text-xs font-bold uppercase tracking-wider text-[#D4AF37] transition-colors hover:bg-[#D4AF37]/20"
              >
                <Sparkles className="h-4 w-4" />
                Conhecer Trilhas e Planos
              </button>

              <button
                type="button"
                onClick={onEnterProjectionMode}
                className="inline-flex items-center gap-1.5 rounded-sm border border-slate-600 bg-slate-800/70 px-3.5 py-3 text-xs font-semibold text-slate-200 transition-colors hover:border-slate-400 hover:text-white"
                title="Abrir a bancada em tela cheia de alto contraste para projetor ou lousa digital"
              >
                <Presentation className="h-4 w-4 text-[#D4AF37]" />
                Modo Projeção
              </button>
            </div>

            {/* Contextual User Status / Quick Portal Links */}
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              {!user ? (
                <button
                  type="button"
                  onClick={() => onOpenAuth('login')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-300 underline-offset-4 hover:text-[#D4AF37] hover:underline"
                >
                  <LogIn className="h-3.5 w-3.5" />
                  Já possui conta DIMENSIO? Entrar para sincronizar turmas e certificados
                </button>
              ) : (
                <>
                  <div className="inline-flex flex-wrap items-center gap-2 rounded-sm border border-slate-700 bg-[#14161A] px-3 py-1.5 text-xs text-slate-200">
                    <ShieldCheck className="h-4 w-4 text-[#D4AF37]" />
                    <span>
                      <strong>{user.name}</strong>
                    </span>
                    <span className="rounded-sm bg-slate-700 px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-white">
                      {ROLE_LABELS[user.role]}
                    </span>
                    <span
                      className={`rounded-sm px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase ${
                        user.status === 'approved'
                          ? 'bg-emerald-600/25 text-emerald-300'
                          : user.status === 'pending'
                            ? 'bg-amber-500/25 text-amber-300'
                            : 'bg-red-600/25 text-red-300'
                      }`}
                    >
                      {STATUS_LABELS[user.status]}
                    </span>
                  </div>
                  {access.canAccessTeacherDashboard && (
                    <button
                      type="button"
                      onClick={onOpenTeacherDashboard}
                      className="inline-flex items-center gap-1.5 rounded-sm border border-[#D4AF37]/60 bg-[#D4AF37]/15 px-3 py-1.5 text-xs font-bold text-[#D4AF37] hover:bg-[#D4AF37]/25"
                    >
                      <Users className="h-3.5 w-3.5" />
                      Painel Docente
                    </button>
                  )}
                  {access.canAccessStudentClasses && (
                    <button
                      type="button"
                      onClick={onOpenStudentClasses}
                      className="inline-flex items-center gap-1.5 rounded-sm border border-emerald-500/60 bg-emerald-500/15 px-3 py-1.5 text-xs font-bold text-emerald-300 hover:bg-emerald-500/25"
                    >
                      <GraduationCap className="h-3.5 w-3.5" />
                      Minhas Turmas
                    </button>
                  )}
                </>
              )}
            </div>
          </div>

          {/* Right Preview Container: Video with Interactive Technical Fallback */}
          <div className="space-y-3 lg:col-span-5">
            <div className="overflow-hidden rounded-sm border border-slate-700 bg-[#14161A] shadow-lg">
              <div className="flex items-center justify-between border-b border-slate-800 bg-[#181B20] px-3.5 py-2 font-mono text-[10px] uppercase tracking-wider text-slate-400">
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[#B70011]" />
                  <span>{activePreviewMeta.badge}</span>
                </span>
                <span className="text-[#D4AF37]">PREVIEW INTERATIVO</span>
              </div>

              {!videoFailed ? (
                <div className="relative aspect-video w-full bg-black">
                  <video
                    src="/metrologia-validacao.webm"
                    controls
                    muted
                    loop
                    playsInline
                    onError={() => setVideoFailed(true)}
                    className="h-full w-full object-cover"
                    aria-label="Vídeo demonstrativo do simulador MetroLab"
                  />
                </div>
              ) : (
                <div className="p-4">
                  {/* Interactive Precision SVG Fallback */}
                  {activePreview === 'loupe' && (
                    <svg
                      viewBox="0 0 440 185"
                      className="h-auto w-full rounded-sm border border-slate-700 bg-[#0F1217]"
                      role="img"
                      aria-label="Demonstração da Lupa Óptica Sem Corte no Paquímetro 0,02 mm"
                    >
                      <defs>
                        <linearGradient id="land-steel" x1="0%" y1="0%" x2="0%" y2="100%">
                          <stop offset="0%" stopColor="#E2E8F0" />
                          <stop offset="50%" stopColor="#CBD5E1" />
                          <stop offset="100%" stopColor="#94A3B8" />
                        </linearGradient>
                      </defs>
                      <rect x="18" y="18" width="404" height="32" rx="2" fill="url(#land-steel)" />
                      {Array.from({ length: 38 }).map((_, i) => {
                        const x = 32 + i * 10;
                        const major = i % 10 === 0;
                        const mid = i % 5 === 0 && !major;
                        return (
                          <g key={i}>
                            <line
                              x1={x}
                              y1={50}
                              x2={x}
                              y2={major ? 32 : mid ? 38 : 43}
                              stroke="#0F172A"
                              strokeWidth={major ? 1.4 : 0.85}
                            />
                            {major && (
                              <text
                                x={x}
                                y={29}
                                textAnchor="middle"
                                fontSize="8"
                                fontFamily="monospace"
                                fontWeight="700"
                                fill="#0F172A"
                              >
                                {i + 20}
                              </text>
                            )}
                          </g>
                        );
                      })}
                      {/* Vernier Slider */}
                      <rect x="98" y="50" width="198" height="24" rx="2" fill="#334155" stroke="#94A3B8" />
                      {Array.from({ length: 21 }).map((_, i) => {
                        const x = 108 + i * 9;
                        const isMatch = i === 13;
                        return (
                          <line
                            key={i}
                            x1={x}
                            y1={50}
                            x2={x}
                            y2={i % 5 === 0 ? 64 : 59}
                            stroke={isMatch ? '#D4AF37' : '#F8FAFC'}
                            strokeWidth={isMatch ? 2.2 : 0.9}
                          />
                        );
                      })}
                      {/* Optical Loupe Callout */}
                      <rect
                        x="72"
                        y="90"
                        width="296"
                        height="80"
                        rx="4"
                        fill="#11161D"
                        stroke="#D4AF37"
                        strokeWidth="2"
                      />
                      <text x="84" y="106" fontSize="9" fontFamily="monospace" fontWeight="700" fill="#D4AF37">
                        LUPA ÓPTICA 3,5× • COINCIDÊNCIA EXATA: 27,65 mm
                      </text>
                      <rect x="84" y="114" width="272" height="20" fill="#E2E8F0" />
                      <rect x="84" y="134" width="272" height="22" fill="#1E293B" />
                      {Array.from({ length: 17 }).map((_, i) => {
                        const x = 100 + i * 15;
                        const isCoin = i === 9;
                        return (
                          <g key={i}>
                            <line
                              x1={x}
                              y1={118}
                              x2={x}
                              y2={134}
                              stroke={isCoin ? '#B70011' : '#0F172A'}
                              strokeWidth={isCoin ? 2.2 : 1.1}
                            />
                            <line
                              x1={x + (isCoin ? 0 : (i - 9) * 0.7)}
                              y1={134}
                              x2={x + (isCoin ? 0 : (i - 9) * 0.7)}
                              y2={150}
                              stroke={isCoin ? '#D4AF37' : '#F8FAFC'}
                              strokeWidth={isCoin ? 2.4 : 1.1}
                            />
                          </g>
                        );
                      })}
                      <circle cx="235" cy="134" r="9" fill="none" stroke="#D4AF37" strokeWidth="1.6" strokeDasharray="3 2" />
                    </svg>
                  )}

                  {activePreview === 'parallax' && (
                    <svg
                      viewBox="0 0 440 185"
                      className="h-auto w-full rounded-sm border border-slate-700 bg-[#0F1217]"
                      role="img"
                      aria-label="Simulação de erro de paralaxe óptica"
                    >
                      <line x1="220" y1="24" x2="220" y2="145" stroke="#10B981" strokeWidth="1.8" strokeDasharray="5 3" />
                      <line x1="335" y1="30" x2="188" y2="145" stroke="#B70011" strokeWidth="1.8" strokeDasharray="4 3" />
                      <circle cx="220" cy="24" r="7" fill="#10B981" />
                      <circle cx="335" cy="30" r="7" fill="#B70011" />
                      <text x="234" y="28" fontSize="10" fontFamily="monospace" fontWeight="700" fill="#6EE7B7">
                        0° ORTOGONAL (LEITURA REAL)
                      </text>
                      <text x="292" y="54" fontSize="9" fontFamily="monospace" fontWeight="700" fill="#FCA5A5">
                        +12° PARALAXE
                      </text>
                      <rect x="55" y="138" width="330" height="28" rx="2" fill="#CBD5E1" />
                      <line x1="220" y1="138" x2="220" y2="166" stroke="#10B981" strokeWidth="3" />
                      <line x1="188" y1="138" x2="188" y2="166" stroke="#B70011" strokeWidth="3" />
                      <text x="220" y="179" textAnchor="middle" fontSize="9.5" fontFamily="monospace" fill="#E2E8F0">
                        Desvio aparente: +0,10 mm corrigido ao alinhar a visão em 0°
                      </text>
                    </svg>
                  )}

                  {activePreview === 'defects' && (
                    <svg
                      viewBox="0 0 440 185"
                      className="h-auto w-full rounded-sm border border-slate-700 bg-[#0F1217]"
                      role="img"
                      aria-label="Inspeção de peça virtual com ovalização e batimento radial"
                    >
                      <circle cx="130" cy="92" r="54" fill="none" stroke="#475569" strokeWidth="1.5" strokeDasharray="4 3" />
                      <ellipse cx="130" cy="92" rx="62" ry="46" fill="#334155" fillOpacity="0.45" stroke="#D4AF37" strokeWidth="2.5" />
                      <line x1="68" y1="92" x2="192" y2="92" stroke="#B70011" strokeWidth="1.5" />
                      <text x="130" y="166" textAnchor="middle" fontSize="9.5" fontFamily="monospace" fontWeight="700" fill="#D4AF37">
                        OVALIZAÇÃO: Ømax − Ømin = 0,08 mm
                      </text>
                      <rect x="236" y="42" width="174" height="96" rx="4" fill="#181C22" stroke="#334155" />
                      <text x="248" y="64" fontSize="10" fontFamily="monospace" fontWeight="700" fill="#F8FAFC">
                        INSPEÇÃO TIR / FORMA
                      </text>
                      <text x="248" y="86" fontSize="10" fontFamily="monospace" fill="#CBD5E1">
                        Nominal: Ø 30,00 ± 0,03
                      </text>
                      <text x="248" y="104" fontSize="10" fontFamily="monospace" fill="#FCA5A5">
                        Leitura 0°: 30,05 (NÃO-PASSA)
                      </text>
                      <text x="248" y="122" fontSize="10" fontFamily="monospace" fill="#6EE7B7">
                        Leitura 90°: 29,97 (PASSA)
                      </text>
                    </svg>
                  )}

                  <p className="mt-2.5 text-[11px] leading-relaxed text-slate-300">
                    {activePreviewMeta.caption}
                  </p>
                </div>
              )}

              {/* Preview Feature Switcher Pills */}
              <div className="grid grid-cols-3 border-t border-slate-800 bg-[#181B20]">
                {PREVIEW_FEATURES.map((feat) => {
                  const isActive = activePreview === feat.id && videoFailed;
                  return (
                    <button
                      key={feat.id}
                      type="button"
                      onClick={() => {
                        setVideoFailed(true);
                        setActivePreview(feat.id);
                      }}
                      className={`border-r border-slate-800 px-2 py-2 text-[10px] font-bold transition-colors last:border-r-0 ${
                        isActive
                          ? 'bg-[#D4AF37]/15 text-[#D4AF37]'
                          : 'text-slate-400 hover:bg-white/5 hover:text-white'
                      }`}
                    >
                      {feat.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Technical KPI Strip */}
            <div className="grid grid-cols-3 gap-2.5">
              <div className="rounded-sm border border-slate-700 bg-[#14161A] p-3 text-center">
                <div
                  className="text-xl font-bold text-[#D4AF37]"
                  style={{ fontFamily: "'Chakra Petch', sans-serif" }}
                >
                  12 / 30
                </div>
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Instrumentos / Modelos
                </div>
              </div>
              <div className="rounded-sm border border-slate-700 bg-[#14161A] p-3 text-center">
                <div
                  className="text-xl font-bold text-white"
                  style={{ fontFamily: "'Chakra Petch', sans-serif" }}
                >
                  0,001 mm
                </div>
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Resolução Milesimal
                </div>
              </div>
              <div className="rounded-sm border border-slate-700 bg-[#14161A] p-3 text-center">
                <div
                  className="text-xl font-bold text-emerald-400"
                  style={{ fontFamily: "'Chakra Petch', sans-serif" }}
                >
                  QR PDF
                </div>
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Certificado Verificável
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. SEÇÃO "POR QUE USAR O METROLAB?" */}
      <section aria-labelledby="why-metrolab-heading" className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <span className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#B70011] dark:text-[#F87171]">
              Diferenciais Pedagógicos
            </span>
            <h2
              id="why-metrolab-heading"
              className="mt-0.5 text-xl font-bold text-[var(--lab-ink)] sm:text-2xl"
              style={{ fontFamily: "'Chakra Petch', sans-serif" }}
            >
              Por que usar o MetroLab?
            </h2>
          </div>
          <button
            type="button"
            onClick={onOpenTracks}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--lab-accent)] hover:underline"
          >
            Ver as 4 Trilhas Progressivas
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {PEDAGOGICAL_PILLARS.map((pillar) => {
            const Icon = pillar.icon;
            return (
              <article
                key={pillar.title}
                className="flex flex-col gap-3 rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface)] p-5 shadow-xs transition-colors hover:border-[#D4AF37]/70"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-sm bg-[#1E2025] text-[#D4AF37]">
                  <Icon className="h-5 w-5" />
                </div>
                <div>
                  <h3
                    className="text-sm font-bold text-[var(--lab-ink)]"
                    style={{ fontFamily: "'Chakra Petch', sans-serif" }}
                  >
                    {pillar.title}
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[var(--lab-ink-muted)]">
                    {pillar.description}
                  </p>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* 3. CATÁLOGO INTERATIVO DE BANCADA (ACESSO DIRETO) */}
      <section aria-labelledby="catalog-heading" className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <span className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#D4AF37]">
              Acesso Direto Sem Cadastro
            </span>
            <h2
              id="catalog-heading"
              className="mt-0.5 text-xl font-bold text-[var(--lab-ink)] sm:text-2xl"
              style={{ fontFamily: "'Chakra Petch', sans-serif" }}
            >
              Catálogo Interativo de Bancada (12 Instrumentos)
            </h2>
          </div>
          <p className="text-xs text-[var(--lab-ink-muted)]">
            Clique em qualquer instrumento para abrir a bancada já posicionada nele.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {CATEGORIES.map(({ id, icon: CatIcon }) => {
            const meta = CATEGORY_METADATA[id];
            const instruments = getInstrumentsByCategory(id);
            return (
              <div
                key={id}
                className="rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface)] p-4 shadow-xs"
              >
                <div className="mb-3 flex items-center justify-between gap-2 border-b border-[var(--lab-border)] pb-2.5">
                  <div className="flex items-center gap-2">
                    <span className="flex h-8 w-8 items-center justify-center rounded-sm bg-[#1E2025] text-[#D4AF37]">
                      <CatIcon className="h-4 w-4" />
                    </span>
                    <div>
                      <h3
                        className="text-sm font-bold text-[var(--lab-ink)]"
                        style={{ fontFamily: "'Chakra Petch', sans-serif" }}
                      >
                        {meta.label}
                      </h3>
                      <p className="text-[11px] text-[var(--lab-ink-subtle)]">{meta.description}</p>
                    </div>
                  </div>
                  <span className="rounded-sm bg-[var(--lab-surface-alt)] px-2 py-0.5 font-mono text-[10px] font-bold text-[var(--lab-ink-muted)]">
                    {instruments.length} {instruments.length === 1 ? 'inst.' : 'insts.'}
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {instruments.map((inst) => (
                    <button
                      key={inst.id}
                      type="button"
                      onClick={() => onEnterSimulator(inst.id)}
                      className="group flex items-center justify-between gap-2 rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface-alt)]/55 px-3 py-2.5 text-left transition-colors hover:border-[#B70011] hover:bg-[var(--lab-surface)]"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-xs font-bold text-[var(--lab-ink)] group-hover:text-[#B70011] dark:group-hover:text-[#D4AF37]">
                          {inst.shortName}
                        </div>
                        <div className="font-mono text-[10px] text-[var(--lab-ink-subtle)]">
                          {inst.variants.length}{' '}
                          {inst.variants.length === 1 ? 'variante' : 'variantes'}
                        </div>
                      </div>
                      <Play className="h-3.5 w-3.5 shrink-0 text-[var(--lab-ink-subtle)] transition-transform group-hover:translate-x-0.5 group-hover:text-[#B70011] dark:group-hover:text-[#D4AF37]" />
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 4. COMPARATIVO DE PLANOS */}
      <section
        id="planos-metrolab"
        aria-labelledby="plans-heading"
        className="scroll-mt-20 space-y-5"
      >
        <div className="text-center">
          <span className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#B70011] dark:text-[#F87171]">
            Acessibilidade & Sustentabilidade Educacional
          </span>
          <h2
            id="plans-heading"
            className="mt-1 text-2xl font-bold text-[var(--lab-ink)] sm:text-3xl"
            style={{ fontFamily: "'Chakra Petch', sans-serif" }}
          >
            Escolha como usar o MetroLab
          </h2>
          <p className="mx-auto mt-1.5 max-w-2xl text-xs text-[var(--lab-ink-muted)] sm:text-sm">
            A bancada de prática livre é sempre gratuita. Planos acessíveis financiam a infraestrutura
            em nuvem, certificação verificável e gestão docente de turmas.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          {/* Plan 1: Prática Livre */}
          <article className="flex flex-col justify-between rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface)] p-6 shadow-xs">
            <div className="space-y-4">
              <div>
                <span className="rounded-sm bg-emerald-600/15 px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                  Sempre Gratuito
                </span>
                <h3
                  className="mt-2 text-lg font-bold text-[var(--lab-ink)]"
                  style={{ fontFamily: "'Chakra Petch', sans-serif" }}
                >
                  Prática Livre
                </h3>
                <div className="mt-1 flex items-baseline gap-1">
                  <span
                    className="text-3xl font-bold text-[var(--lab-ink)]"
                    style={{ fontFamily: "'Chakra Petch', sans-serif" }}
                  >
                    R$ 0
                  </span>
                  <span className="text-xs text-[var(--lab-ink-subtle)]">/ para sempre</span>
                </div>
              </div>

              <ul className="space-y-2.5 text-xs text-[var(--lab-ink-muted)]">
                {[
                  '12 instrumentos e 30 variantes livres',
                  'Autoaprendizagem guiada passo a passo',
                  'Trilha 1 (Dimensional Básica) + exercícios iniciantes',
                  'Modo Projeção em sala de aula (datashow / lousa)',
                  'Histórico local de desempenho no navegador',
                ].map((feat) => (
                  <li key={feat} className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                    <span>{feat}</span>
                  </li>
                ))}
              </ul>
            </div>

            <button
              type="button"
              onClick={() => onEnterSimulator()}
              className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-sm border border-[var(--lab-border-strong)] bg-[var(--lab-surface-alt)] px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-[var(--lab-ink)] transition-colors hover:border-[#1E2025] hover:bg-[#1E2025] hover:text-white"
            >
              Começar Agora Gratuitamente
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </article>

          {/* Plan 2: Aluno Plus (Highlighted) */}
          <article className="relative flex flex-col justify-between rounded-sm border-2 border-[#D4AF37] bg-[#1E2025] p-6 text-white shadow-lg">
            <div className="space-y-4">
              <div>
                <span className="rounded-sm bg-[#D4AF37] px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-[#1E2025]">
                  Certificação Profissional
                </span>
                <h3
                  className="mt-2 text-lg font-bold text-white"
                  style={{ fontFamily: "'Chakra Petch', sans-serif" }}
                >
                  Aluno Plus
                </h3>
                <div className="mt-1 flex items-baseline gap-1.5">
                  <span
                    className="text-2xl font-bold text-[#D4AF37]"
                    style={{ fontFamily: "'Chakra Petch', sans-serif" }}
                  >
                    Por Trilha ou Passe
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-slate-300">
                  Acesso acessível para estudantes técnicos e universitários
                </p>
              </div>

              <ul className="space-y-2.5 text-xs text-slate-200">
                {[
                  'Todas as 4 Trilhas Progressivas (38h de prática)',
                  'Exercícios avançados com peças defeituosas (TIR, conicidade, ovalização)',
                  'Baterias avaliativas individuais em Modo Prova',
                  'Certificado Digital em PDF (A4) com QR Code verificável',
                  'Sincronização em nuvem no ecossistema DIMENSIO',
                ].map((feat) => (
                  <li key={feat} className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#D4AF37]" />
                    <span>{feat}</span>
                  </li>
                ))}
              </ul>
            </div>

            <button
              type="button"
              onClick={() => onOpenCheckout('student_plus_semester')}
              className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-sm bg-[#D4AF37] px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-[#1E2025] transition-colors hover:bg-[#E5C158]"
            >
              <Award className="h-4 w-4" />
              Assinar Aluno Plus (R$ 19,90)
            </button>
          </article>

          {/* Plan 3: Professor Pro */}
          <article className="flex flex-col justify-between rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface)] p-6 shadow-xs">
            <div className="space-y-4">
              <div>
                <span className="rounded-sm bg-[#B70011]/15 px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-[#B70011] dark:text-rose-300">
                  Docentes & Instituições
                </span>
                <h3
                  className="mt-2 text-lg font-bold text-[var(--lab-ink)]"
                  style={{ fontFamily: "'Chakra Petch', sans-serif" }}
                >
                  Professor Pro
                </h3>
                <div className="mt-1 flex items-baseline gap-1.5">
                  <span
                    className="text-2xl font-bold text-[var(--lab-ink)]"
                    style={{ fontFamily: "'Chakra Petch', sans-serif" }}
                  >
                    Institucional
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-[var(--lab-ink-subtle)]">
                  Para SENAI, ETECs, IFs, universidades e escolas técnicas
                </p>
              </div>

              <ul className="space-y-2.5 text-xs text-[var(--lab-ink-muted)]">
                {[
                  'Turmas e alunos ilimitados integrados ao DIMENSIO',
                  'Listas determinísticas por seed com bloqueio opcional de lupa',
                  'Diagnóstico automático de erros recorrentes da turma',
                  'Exportação de pautas em CSV e boletins imprimíveis em PDF',
                  'Liberação institucional das 4 Trilhas + Certificados para turmas',
                ].map((feat) => (
                  <li key={feat} className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#B70011] dark:text-rose-400" />
                    <span>{feat}</span>
                  </li>
                ))}
              </ul>
            </div>

            <button
              type="button"
              onClick={() => onOpenCheckout('teacher_pro_monthly')}
              className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-sm bg-[#1E2025] px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-[#D4AF37] transition-colors hover:bg-slate-800"
            >
              <Users className="h-4 w-4" />
              Assinar Professor Pro (A partir de R$ 19,90)
            </button>
          </article>
        </div>
      </section>

      {/* 5. RODAPÉ INSTITUCIONAL */}
      <footer className="rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface)] px-5 py-6 text-xs text-[var(--lab-ink-muted)]">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <div
              className="flex items-center gap-2 text-sm font-bold text-[var(--lab-ink)]"
              style={{ fontFamily: "'Chakra Petch', sans-serif" }}
            >
              <span>DIMENSIO</span>
              <span className="text-[#B70011]">•</span>
              <span>MetroLab</span>
            </div>
            <p className="mt-1 text-[11px] text-[var(--lab-ink-subtle)]">
              Simulador Educacional de Metrologia Industrial (DIN / ISO) • © 2026 Criado por{' '}
              <strong className="text-[var(--lab-ink)]">Wellington Norberto</strong>.
            </p>
          </div>

          <nav aria-label="Links institucionais" className="flex flex-wrap items-center gap-4 font-semibold">
            <button
              type="button"
              onClick={onOpenCredits}
              className="text-[var(--lab-ink)] hover:text-[#B70011] dark:hover:text-[#D4AF37]"
            >
              Sobre &amp; Créditos
            </button>
            <button
              type="button"
              onClick={onOpenVerifyCertificate}
              className="inline-flex items-center gap-1 text-[var(--lab-ink)] hover:text-[#B70011] dark:hover:text-[#D4AF37]"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-[#D4AF37]" />
              Validar Certificado
            </button>
            <a
              href="https://dimensio-desenho-tecnico.vercel.app/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[var(--lab-ink)] hover:text-[#B70011] dark:hover:text-[#D4AF37]"
            >
              Portal DIMENSIO
              <ExternalLink className="h-3 w-3" />
            </a>
            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="text-[var(--lab-ink)] hover:text-[#B70011] dark:hover:text-[#D4AF37]"
            >
              Login / Cadastro
            </button>
            <button
              type="button"
              onClick={() => setPlanModal('terms')}
              className="text-[var(--lab-ink-subtle)] hover:text-[var(--lab-ink)]"
            >
              Termos de Uso Educacional
            </button>
          </nav>
        </div>
      </footer>

      {/* Plan Interest / Institutional / Terms Modal */}
      {planModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Informações de desbloqueio e uso educacional"
        >
          <div className="w-full max-w-md overflow-hidden rounded-sm border border-[#D4AF37]/60 bg-[var(--lab-surface)] text-[var(--lab-ink)] shadow-2xl">
            <div className="flex items-center justify-between bg-[#1E2025] px-5 py-4 text-white">
              <div className="flex items-center gap-2">
                <Award className="h-5 w-5 text-[#D4AF37]" />
                <h3
                  className="text-sm font-bold"
                  style={{ fontFamily: "'Chakra Petch', sans-serif" }}
                >
                  {planModal === 'student_plus'
                    ? 'Desbloquear Plano Aluno Plus'
                    : planModal === 'teacher_pro'
                      ? 'Acesso Professor Pro & Instituições'
                      : 'Termos de Uso Educacional'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPlanModal(null)}
                aria-label="Fechar janela"
                className="text-slate-300 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 p-5 text-xs leading-relaxed text-[var(--lab-ink-muted)]">
              {planModal === 'student_plus' && (
                <>
                  <p>
                    O plano <strong className="text-[var(--lab-ink)]">Aluno Plus</strong> libera as
                    4 Trilhas Progressivas (38h) e a emissão de{' '}
                    <strong className="text-[var(--lab-ink)]">Certificados Digitais com QR Code</strong>.
                  </p>
                  <div className="rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface-alt)] p-3.5 space-y-1.5">
                    <p className="font-bold text-[var(--lab-ink)]">Como ativar agora:</p>
                    <p>1. Crie ou acesse sua conta gratuita no ecossistema DIMENSIO.</p>
                    <p>
                      2. Solicite a ativação Pix / Cartão ou vínculo com sua escola técnica junto à
                      coordenação DIMENSIO.
                    </p>
                    <p>3. Assim que ativado, seu perfil recebe automaticamente `student_plus`.</p>
                  </div>
                </>
              )}

              {planModal === 'teacher_pro' && (
                <>
                  <p>
                    O acesso <strong className="text-[var(--lab-ink)]">Professor Pro</strong> habilita
                    o Painel Docente com turmas ilimitadas, listas determinísticas com bloqueio de
                    lupa, diagnóstico de erros da turma e exportação CSV/PDF.
                  </p>
                  <div className="rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface-alt)] p-3.5 space-y-1.5">
                    <p className="font-bold text-[var(--lab-ink)]">Ativação Docente / Escolar:</p>
                    <p>
                      Cadastre-se com seu e-mail institucional (SENAI, ETEC, IF, universidade ou
                      escola técnica) e solicite o perfil <strong>Professor</strong> ao administrador
                      do portal DIMENSIO.
                    </p>
                  </div>
                </>
              )}

              {planModal === 'terms' && (
                <>
                  <p>
                    O <strong className="text-[var(--lab-ink)]">MetroLab • DIMENSIO</strong> é um
                    ambiente educacional de simulação metrológica baseado nas normas DIN e ISO.
                  </p>
                  <p>
                    Os certificados digitais emitidos possuem código único verificável publicamente
                    via QR Code e atestam o aproveitamento prático nas baterias avaliativas do
                    simulador. Os dados de conta seguem o controle de acesso do ecossistema DIMENSIO.
                  </p>
                </>
              )}

              <div className="flex flex-wrap justify-end gap-2 pt-2">
                {planModal !== 'terms' && !user && (
                  <button
                    type="button"
                    onClick={() => {
                      setPlanModal(null);
                      onOpenAuth('register');
                    }}
                    className="rounded-sm bg-[#D4AF37] px-3.5 py-2 text-xs font-bold text-[#1E2025] hover:bg-[#E5C158]"
                  >
                    Criar Conta DIMENSIO
                  </button>
                )}
                {planModal === 'student_plus' && (
                  <button
                    type="button"
                    onClick={() => {
                      setPlanModal(null);
                      onOpenTracks();
                    }}
                    className="rounded-sm bg-[#1E2025] px-3.5 py-2 text-xs font-bold text-[#D4AF37] hover:bg-slate-800"
                  >
                    Ver Trilhas
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPlanModal(null)}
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
