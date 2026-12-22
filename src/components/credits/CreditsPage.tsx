'use client';

import {
  ArrowLeft,
  Award,
  BookOpen,
  Code2,
  ExternalLink,
  Mail,
  Scale,
  ShieldCheck,
  UserCheck,
  Wrench,
} from 'lucide-react';

interface CreditsPageProps {
  onBackToBench: () => void;
  onOpenVerifyCertificate: () => void;
}

export function CreditsPage({
  onBackToBench,
  onOpenVerifyCertificate,
}: CreditsPageProps) {
  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-8">
      {/* Header Banner */}
      <section className="rounded-sm border border-[var(--lab-border)] bg-[#1E2025] px-6 py-7 text-slate-100 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 rounded-sm border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-2.5 py-1 font-mono text-[11px] font-bold uppercase tracking-wider text-[#D4AF37]">
              <Award className="h-3.5 w-3.5" />
              Sobre a Plataforma &amp; Créditos Oficiais
            </div>
            <h1
              className="text-2xl font-bold tracking-tight text-white sm:text-3xl"
              style={{ fontFamily: "'Chakra Petch', sans-serif" }}
            >
              DIMENSIO <span className="text-[#B70011]">•</span> MetroLab
            </h1>
            <p className="max-w-2xl text-sm leading-relaxed text-slate-300">
              Simulador educacional interativo de Metrologia Industrial com precisão normativa (DIN / ISO),
              desenvolvido para formação técnica (SENAI, ETECs, Institutos Federais), graduação em engenharia
              e treinamento em controle de qualidade.
            </p>
          </div>

          <button
            type="button"
            onClick={onBackToBench}
            className="inline-flex items-center gap-1.5 rounded-sm border border-slate-600 bg-slate-800/80 px-3.5 py-2 text-xs font-semibold text-slate-100 transition-colors hover:border-[#D4AF37] hover:text-[#D4AF37]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Voltar à Bancada
          </button>
        </div>
      </section>

      {/* Creator & Institutional Identity */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <article className="rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface)] p-5 space-y-3">
          <div className="flex items-center gap-2 text-xs font-mono font-bold uppercase tracking-wider text-[#B70011] dark:text-[#D4AF37]">
            <UserCheck className="h-4 w-4" />
            Idealização &amp; Desenvolvimento
          </div>
          <div>
            <h2
              className="text-lg font-bold text-[var(--lab-ink)]"
              style={{ fontFamily: "'Chakra Petch', sans-serif" }}
            >
              Wellington Norberto
            </h2>
            <p className="text-xs font-medium text-[var(--lab-ink-muted)]">
              Criador, Responsável Técnico e Engenheiro de Software • Formação Técnica e Engenharia Mecânica
            </p>
          </div>
          <p className="text-xs leading-relaxed text-[var(--lab-ink-muted)]">
            Concepção pedagógica, modelagem matemática dos instrumentos de medição, integração com o
            ecossistema DIMENSIO de Desenho Técnico Mecânico, sistema de trilhas progressivas, certificados
            verificáveis com QR Code e painel docente.
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-1 text-xs">
            <a
              href="mailto:wellington.norberto91@gmail.com"
              className="inline-flex items-center gap-1.5 font-mono font-semibold text-[var(--lab-ink)] hover:text-[#B70011] dark:hover:text-[#D4AF37]"
            >
              <Mail className="h-3.5 w-3.5 text-[#D4AF37]" />
              wellington.norberto91@gmail.com
            </a>
            <span className="font-mono text-[11px] text-[var(--lab-ink-subtle)]">
              Edição 2026 • v2.0
            </span>
          </div>
        </article>

        <article className="rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface)] p-5 space-y-3">
          <div className="flex items-center gap-2 text-xs font-mono font-bold uppercase tracking-wider text-[#B70011] dark:text-[#D4AF37]">
            <Wrench className="h-4 w-4" />
            Ecossistema Educacional Integrado
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface-alt)] p-3">
              <div className="font-mono text-lg font-bold text-[var(--lab-ink)]">12 / 30</div>
              <div className="text-[11px] text-[var(--lab-ink-muted)]">
                Instrumentos &amp; Variantes (Linear, Comparação, Angular e Nível)
              </div>
            </div>
            <div className="rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface-alt)] p-3">
              <div className="font-mono text-lg font-bold text-[var(--lab-ink)]">111</div>
              <div className="text-[11px] text-[var(--lab-ink-muted)]">
                Testes Automatizados de Leitura, Conversão e Avaliação
              </div>
            </div>
          </div>
          <p className="text-xs leading-relaxed text-[var(--lab-ink-muted)]">
            Integrado em nuvem ao portal <strong>DIMENSIO — Desenho Técnico Mecânico</strong>,
            compartilhando contas, turmas, atividades avaliativas, certificados e passe unificado.
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-1 text-xs font-semibold">
            <a
              href="https://dimensio-desenho-tecnico.vercel.app/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-[var(--lab-ink)] hover:text-[#B70011] dark:hover:text-[#D4AF37]"
            >
              Portal DIMENSIO
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
            <button
              type="button"
              onClick={onOpenVerifyCertificate}
              className="inline-flex items-center gap-1.5 text-[var(--lab-ink)] hover:text-[#B70011] dark:hover:text-[#D4AF37]"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-[#D4AF37]" />
              Validar Certificado QR Code
            </button>
          </div>
        </article>
      </section>

      {/* Normative References & Technical Stack */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <article className="rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface)] p-5 space-y-3">
          <div className="flex items-center gap-2 text-xs font-mono font-bold uppercase tracking-wider text-[var(--lab-ink)]">
            <BookOpen className="h-4 w-4 text-[#D4AF37]" />
            Referências Normativas &amp; Metrológicas
          </div>
          <ul className="space-y-1.5 text-xs text-[var(--lab-ink-muted)]">
            <li>• <strong>DIN 862 / ISO 13385:</strong> Paquímetros universais (0,05 mm, 0,02 mm, 1/128&quot;, 0,001&quot; e digital).</li>
            <li>• <strong>DIN 863 / ISO 3611:</strong> Micrômetros externos, internos e de profundidade (0,01 mm e 0,001 mm).</li>
            <li>• <strong>DIN 878 &amp; DIN 2270:</strong> Relógios comparadores (Mitutoyo 2929SB) e relógios apalpadores.</li>
            <li>• <strong>ISO 1302 / ISO 4287 / ABNT NBR 8404:</strong> Rugosidade superficial (parâmetros Ra e Rz).</li>
            <li>• <strong>DIN 877 &amp; VIM (INMETRO / JCGM 200):</strong> Níveis de precisão, goniometria e vocabulário metrológico.</li>
          </ul>
        </article>

        <article className="rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface)] p-5 space-y-3">
          <div className="flex items-center gap-2 text-xs font-mono font-bold uppercase tracking-wider text-[var(--lab-ink)]">
            <Code2 className="h-4 w-4 text-[#D4AF37]" />
            Arquitetura &amp; Tecnologias
          </div>
          <ul className="space-y-1.5 text-xs text-[var(--lab-ink-muted)]">
            <li>• <strong>Front-end:</strong> Next.js 15 (App Router), React 19, TypeScript (strict) e Tailwind CSS v4.</li>
            <li>• <strong>Motor Metrológico:</strong> Domínio 100% puro e testável com Vitest + Lupa Óptica 3×/5×/7×.</li>
            <li>• <strong>Visualização CAD:</strong> Instrumentos vetorizados a partir de referências SolidWorks (.SLDASM).</li>
            <li>• <strong>Infraestrutura:</strong> Firebase (Auth, Cloud Firestore, Hosting, Cloud Functions v2) e Vercel.</li>
          </ul>
        </article>
      </section>

      {/* Intellectual Property & Educational License */}
      <section className="rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface)] p-5 space-y-2.5">
        <div className="flex items-center gap-2 text-xs font-mono font-bold uppercase tracking-wider text-[var(--lab-ink)]">
          <Scale className="h-4 w-4 text-[#B70011] dark:text-[#D4AF37]" />
          Propriedade Intelectual &amp; Termos de Uso Educacional
        </div>
        <p className="text-xs leading-relaxed text-[var(--lab-ink-muted)]">
          <strong>© 2026 Wellington Norberto — Todos os direitos reservados.</strong> O simulador{' '}
          <strong>DIMENSIO • MetroLab</strong> é disponibilizado para prática educacional, aulas presenciais
          em Modo Projeção e capacitação técnica. É vedada a redistribuição comercial não autorizada do código-fonte
          ou a remoção dos créditos de autoria. Marcas comerciais mencionadas como referência técnica (como Mitutoyo,
          DIN, ISO e ABNT) pertencem aos seus respectivos titulares e são citadas exclusivamente com finalidade
          didática.
        </p>
      </section>
    </div>
  );
}
