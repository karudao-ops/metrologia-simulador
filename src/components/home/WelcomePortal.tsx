'use client';

import {
  ArrowRight,
  Award,
  BookOpen,
  Compass,
  Gauge,
  GraduationCap,
  LogIn,
  MoveHorizontal,
  Ruler,
  ShieldCheck,
  SlidersHorizontal,
  Users,
} from 'lucide-react';
import {
  ROLE_LABELS,
  STATUS_LABELS,
  type AccessEvaluation,
  type DimensioUserProfile,
} from '@/domain/auth';
import { CATEGORY_METADATA, getInstrumentsByCategory } from '@/domain/catalog';
import type { InstrumentCategory, InstrumentId } from '@/domain/types';

interface WelcomePortalProps {
  user: DimensioUserProfile | null;
  access: AccessEvaluation;
  onEnterSimulator: (instrumentId?: InstrumentId) => void;
  onOpenAuth: (initialView?: 'login' | 'register') => void;
  onOpenTeacherDashboard: () => void;
  onOpenStudentClasses: () => void;
}

const CATEGORIES: Array<{ id: InstrumentCategory; icon: typeof Ruler }> = [
  { id: 'linear', icon: Ruler },
  { id: 'comparison', icon: Gauge },
  { id: 'angular', icon: Compass },
  { id: 'level', icon: MoveHorizontal },
];

export function WelcomePortal({
  user,
  access,
  onEnterSimulator,
  onOpenAuth,
  onOpenTeacherDashboard,
  onOpenStudentClasses,
}: WelcomePortalProps) {
  return (
    <div className="space-y-6">
      {/* DIMENSIO × MetroLab Industrial Hero */}
      <section className="relative overflow-hidden rounded-sm border border-slate-700 bg-[#181C22] text-white shadow-lg">
        {/* Precision Technical Blueprint Grid */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-20"
          style={{
            backgroundImage:
              'linear-gradient(to right, #475569 1px, transparent 1px), linear-gradient(to bottom, #475569 1px, transparent 1px)',
            backgroundSize: '28px 28px',
          }}
        />
        <div className="relative grid grid-cols-1 gap-8 p-6 sm:p-8 lg:grid-cols-12 lg:items-center lg:p-10">
          <div className="space-y-5 lg:col-span-7">
            <div className="inline-flex flex-wrap items-center gap-2">
              <span className="rounded-sm border border-[#D4A017]/50 bg-[#D4A017]/15 px-2.5 py-1 font-mono text-[11px] font-bold uppercase tracking-widest text-[#EAB308]">
                Ecossistema DIMENSIO • Módulo Metrologia
              </span>
              <span className="rounded-sm border border-slate-600 bg-slate-800/80 px-2 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-300">
                Normas DIN · ISO 1302
              </span>
            </div>

            <div>
              <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-4xl">
                MetroLab — Bancada Digital de{' '}
                <span className="text-[#FB923C]">Metrologia Industrial</span>
              </h1>
              <p className="mt-3 max-w-2xl text-sm leading-relaxed text-slate-300 sm:text-base">
                Pratique leitura e inspeção real em 12 instrumentos dimensionais, geométricos,
                angulares e de nivelamento com lupas ópticas sem corte, defeitos geométricos
                (ovalização, conicidade, planicidade e batimento) e turmas integradas ao portal{' '}
                <strong className="text-white">DIMENSIO</strong>.
              </p>
            </div>

            {/* Action CTAs */}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => onEnterSimulator()}
                className="inline-flex items-center gap-2 rounded-sm bg-[#D95D00] px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-white transition-colors hover:bg-[#B84E00]"
              >
                <SlidersHorizontal className="h-4 w-4" />
                Abrir Bancada (Prática Livre)
                <ArrowRight className="h-4 w-4" />
              </button>

              {!user ? (
                <>
                  <button
                    type="button"
                    onClick={() => onOpenAuth('login')}
                    className="inline-flex items-center gap-2 rounded-sm border border-slate-500 bg-[#222831] px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-white transition-colors hover:border-[#EAB308] hover:text-[#EAB308]"
                  >
                    <LogIn className="h-4 w-4" />
                    Entrar (DIMENSIO)
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenAuth('register')}
                    className="inline-flex items-center gap-2 rounded-sm border border-[#D4A017]/50 bg-transparent px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-[#EAB308] transition-colors hover:bg-[#D4A017]/15"
                  >
                    Solicitar Cadastro
                  </button>
                </>
              ) : (
                <>
                  {access.canAccessTeacherDashboard && (
                    <button
                      type="button"
                      onClick={onOpenTeacherDashboard}
                      className="inline-flex items-center gap-2 rounded-sm border border-[#D4A017] bg-[#D4A017]/15 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-[#EAB308] transition-colors hover:bg-[#D4A017]/25"
                    >
                      <Users className="h-4 w-4" />
                      Painel Docente
                    </button>
                  )}
                  {access.canAccessStudentClasses && (
                    <button
                      type="button"
                      onClick={onOpenStudentClasses}
                      className="inline-flex items-center gap-2 rounded-sm border border-emerald-500/60 bg-emerald-500/15 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-emerald-300 transition-colors hover:bg-emerald-500/25"
                    >
                      <GraduationCap className="h-4 w-4" />
                      Minhas Turmas
                    </button>
                  )}
                </>
              )}
            </div>

            {user && (
              <div className="inline-flex flex-wrap items-center gap-2 rounded-sm border border-slate-700 bg-[#222831] px-3 py-1.5 text-xs text-slate-200">
                <ShieldCheck className="h-4 w-4 text-[#EAB308]" />
                <span>
                  Conectado como <strong>{user.name}</strong>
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
            )}
          </div>

          {/* Right Technical Precision Preview + KPIs */}
          <div className="space-y-4 lg:col-span-5">
            <div className="rounded-sm border border-slate-700 bg-[#222831] p-4">
              <div className="mb-2 flex items-center justify-between font-mono text-[10px] uppercase tracking-widest text-slate-400">
                <span>PAQUÍMETRO DIN 862 • RESOLUÇÃO 0,02 mm</span>
                <span className="text-[#EAB308]">PRECISÃO REAL</span>
              </div>
              {/* Stylized Miniature Precision Vernier SVG */}
              <svg
                viewBox="0 0 420 118"
                className="h-auto w-full rounded-sm border border-slate-700 bg-[#12161B]"
                role="img"
                aria-label="Ilustração técnica de escala e nônio de precisão"
              >
                <defs>
                  <linearGradient id="hero-steel" x1="0%" y1="0%" x2="0%" y2="100%">
                    <stop offset="0%" stopColor="#E2E8F0" />
                    <stop offset="50%" stopColor="#CBD5E1" />
                    <stop offset="100%" stopColor="#94A3B8" />
                  </linearGradient>
                </defs>
                {/* Main beam */}
                <rect x="20" y="24" width="380" height="30" rx="2" fill="url(#hero-steel)" />
                {Array.from({ length: 37 }).map((_, i) => {
                  const x = 34 + i * 9.5;
                  const major = i % 10 === 0;
                  const mid = i % 5 === 0 && !major;
                  return (
                    <g key={i}>
                      <line
                        x1={x}
                        y1={54}
                        x2={x}
                        y2={major ? 36 : mid ? 41 : 45}
                        stroke="#0F172A"
                        strokeWidth={major ? 1.5 : 0.9}
                      />
                      {major && (
                        <text
                          x={x}
                          y={33}
                          textAnchor="middle"
                          fill="#0F172A"
                          fontSize="8.5"
                          fontWeight="700"
                          fontFamily="monospace"
                        >
                          {i}
                        </text>
                      )}
                    </g>
                  );
                })}
                {/* Vernier plate */}
                <rect
                  x="110"
                  y="54"
                  width="182"
                  height="38"
                  rx="2"
                  fill="#F1F5F9"
                  stroke="#334155"
                  strokeWidth="1.2"
                />
                {Array.from({ length: 21 }).map((_, i) => {
                  const x = 122 + i * 7.8;
                  const major = i % 2 === 0;
                  const isCoinc = i === 13;
                  return (
                    <g key={i}>
                      {isCoinc && (
                        <line
                          x1={x}
                          y1={24}
                          x2={x}
                          y2={92}
                          stroke="#22C55E"
                          strokeWidth="3"
                          opacity="0.35"
                        />
                      )}
                      <line
                        x1={x}
                        y1={54}
                        x2={x}
                        y2={major ? 72 : 65}
                        stroke={isCoinc ? '#15803D' : i === 0 ? '#D95D00' : '#0F172A'}
                        strokeWidth={isCoinc || i === 0 ? 1.8 : 1}
                      />
                      {major && (
                        <text
                          x={x}
                          y={83}
                          textAnchor="middle"
                          fill={i === 0 ? '#D95D00' : '#0F172A'}
                          fontSize="8"
                          fontWeight="700"
                          fontFamily="monospace"
                        >
                          {i / 2}
                        </text>
                      )}
                    </g>
                  );
                })}
                <text
                  x="210"
                  y="108"
                  textAnchor="middle"
                  fill="#EAB308"
                  fontSize="9.5"
                  fontWeight="700"
                  fontFamily="monospace"
                >
                  LEITURA VERIFICADA • LUPA PANORÂMICA + RETÍCULO DE COINCIDÊNCIA
                </text>
              </svg>
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-2">
              {[
                { value: '12', label: 'Instrumentos Reais', tone: 'text-white' },
                { value: '30', label: 'Modelos & Escalas', tone: 'text-[#EAB308]' },
                { value: '0,001', label: 'Resolução até mm', tone: 'text-[#FB923C]' },
                { value: '3 Perfis', label: 'Aluno · Prof · Admin', tone: 'text-emerald-400' },
              ].map((kpi) => (
                <div
                  key={kpi.label}
                  className="rounded-sm border border-slate-700 bg-[#222831] px-3.5 py-2.5"
                >
                  <div className={`font-kpi text-2xl font-bold tabular-nums ${kpi.tone}`}>
                    {kpi.value}
                  </div>
                  <div className="text-[11px] font-medium text-slate-400">{kpi.label}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 4 Categories Showcase */}
      <section aria-label="Categorias de instrumentos">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-[var(--lab-ink)]">
              Catálogo de Bancada — Escolha um Instrumento para Praticar
            </h2>
            <p className="text-xs text-[var(--lab-ink-subtle)]">
              Clique em qualquer instrumento abaixo para iniciar diretamente na bancada interativa.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {CATEGORIES.map(({ id, icon: Icon }) => {
            const meta = CATEGORY_METADATA[id];
            const instruments = getInstrumentsByCategory(id);
            return (
              <div
                key={id}
                className="flex flex-col rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface)] shadow-xs"
              >
                <div className="flex items-center gap-2.5 border-b border-[var(--lab-border)] bg-[var(--lab-surface-alt)] px-4 py-3">
                  <div className="flex h-7 w-7 items-center justify-center rounded-sm bg-[#181C22] text-[#EAB308]">
                    <Icon className="h-4 w-4" />
                  </div>
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--lab-ink)]">
                      {meta.label}
                    </h3>
                    <p className="text-[11px] text-[var(--lab-ink-subtle)]">{meta.description}</p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 p-4">
                  {instruments.map((inst) => (
                    <button
                      key={inst.id}
                      type="button"
                      onClick={() => onEnterSimulator(inst.id)}
                      className="group inline-flex items-center gap-1.5 rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface-alt)] px-3 py-1.5 text-xs font-semibold text-[var(--lab-ink)] transition-colors hover:border-[#D95D00] hover:bg-[#D95D00]/10 hover:text-[#D95D00]"
                    >
                      <span>{inst.shortName}</span>
                      <span className="font-mono text-[10px] text-[var(--lab-ink-subtle)] group-hover:text-[#D95D00]">
                        ({inst.variants.length})
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Access Roles & Pedagogical Integration */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface)] p-4">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[var(--lab-ink)]">
            <BookOpen className="h-4 w-4 text-[#D95D00]" />
            <span>Acesso Livre & Aluno</span>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-[var(--lab-ink-muted)]">
            <strong>Prática Livre</strong> e <strong>Autoaprendizagem</strong> ficam sempre
            disponíveis localmente. Alunos com cadastro aprovado no DIMENSIO ingressam em turmas via
            código de convite e enviam listas avaliativas para a nuvem.
          </p>
        </div>

        <div className="rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface)] p-4">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[var(--lab-ink)]">
            <Users className="h-4 w-4 text-[#D4A017]" />
            <span>Painel Docente DIMENSIO</span>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-[var(--lab-ink-muted)]">
            Professores aprovados criam turmas com módulo de Metrologia, geram listas determinísticas
            por <em>seed</em> com bloqueio opcional de lupa, analisam erros conceituais recorrentes
            e exportam pautas CSV e boletins PDF.
          </p>
        </div>

        <div className="rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface)] p-4">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[var(--lab-ink)]">
            <Award className="h-4 w-4 text-[#15803D]" />
            <span>Governança & Aprovação</span>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-[var(--lab-ink-muted)]">
            Contas recém-criadas entram como <strong>Pendentes</strong> até aprovação manual pelo
            administrador. Regras de segurança do Firestore bloqueiam qualquer auto-promoção de
            perfil ou acesso indevido entre turmas.
          </p>
        </div>
      </section>
    </div>
  );
}
