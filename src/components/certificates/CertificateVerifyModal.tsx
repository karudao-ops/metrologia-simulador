'use client';

import { useEffect, useState } from 'react';
import { AlertTriangle, Award, CheckCircle2, Loader2, Search, ShieldCheck, X } from 'lucide-react';
import {
  isValidCertificateCode,
  normalizeCertificateCode,
  type MetroLabCertificate,
} from '@/domain/certificates';
import { getCloudCertificateByCode } from '@/lib/firebase';

interface CertificateVerifyModalProps {
  initialCode: string | null;
  isOpen: boolean;
  onClose: () => void;
  onOpenPrintView?: (cert: MetroLabCertificate) => void;
}

export function CertificateVerifyModal({
  initialCode,
  isOpen,
  onClose,
  onOpenPrintView,
}: CertificateVerifyModalProps) {
  const [inputCode, setInputCode] = useState(initialCode ?? '');
  const [loading, setLoading] = useState(false);
  const [certificate, setCertificate] = useState<MetroLabCertificate | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [searchedCode, setSearchedCode] = useState<string | null>(null);

  const runLookup = async (rawCode: string) => {
    const clean = normalizeCertificateCode(rawCode);
    setSearchedCode(clean);
    setCertificate(null);
    setErrorMsg(null);

    if (!clean) {
      setErrorMsg('Informe o código do certificado no formato ML-YYYY-XXXXXX.');
      return;
    }
    if (!isValidCertificateCode(clean)) {
      setErrorMsg(
        `Formato inválido ("${clean}"). O código oficial segue o padrão ML-YYYY-XXXXXX (ex.: ML-2026-8F4A9C).`
      );
      return;
    }

    setLoading(true);
    try {
      const found = await getCloudCertificateByCode(clean);
      if (!found) {
        setErrorMsg(
          `Nenhum certificado autêntico foi localizado para o código ${clean}. Verifique os caracteres informados.`
        );
      } else {
        setCertificate(found);
      }
    } catch {
      setErrorMsg(
        'Não foi possível consultar o registro público no Cloud Firestore. Verifique sua conexão e tente novamente.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    if (initialCode) {
      setInputCode(initialCode);
      void runLookup(initialCode);
    }
  }, [initialCode, isOpen]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Verificação Pública de Autenticidade de Certificado"
    >
      <div className="w-full max-w-lg overflow-hidden rounded-sm border border-slate-700 bg-[var(--lab-surface)] text-[var(--lab-ink)] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-700 bg-[#1E2025] px-5 py-4 text-white">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-5 w-5 text-[#D4AF37]" />
            <div>
              <h2
                className="text-sm font-bold tracking-wide"
                style={{ fontFamily: "'Chakra Petch', sans-serif" }}
              >
                Autenticidade de Certificado • DIMENSIO MetroLab
              </h2>
              <p className="text-[11px] text-slate-300">
                Validação pública em tempo real (não requer login)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar verificação"
            className="rounded-sm p-1 text-slate-300 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          {/* Search Form */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runLookup(inputCode);
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={inputCode}
              onChange={(e) => setInputCode(e.target.value.toUpperCase())}
              placeholder="Ex.: ML-2026-8F4A9C"
              aria-label="Código de autenticação do certificado"
              className="flex-1 rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface-alt)] px-3 py-2 font-mono text-xs font-bold uppercase tracking-wider text-[var(--lab-ink)] focus:border-[#D4AF37] focus:outline-none"
            />
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-sm bg-[#1E2025] px-4 py-2 text-xs font-bold text-[#D4AF37] hover:bg-slate-800 disabled:opacity-50"
            >
              {loading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Search className="h-3.5 w-3.5" />
              )}
              Validar
            </button>
          </form>

          {/* Loading */}
          {loading && (
            <div className="flex items-center gap-2 rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface-alt)] p-4 text-xs text-[var(--lab-ink-muted)]">
              <Loader2 className="h-4 w-4 animate-spin text-[#D4AF37]" />
              <span>Consultando registro oficial do código {searchedCode}...</span>
            </div>
          )}

          {/* Error / Not Found */}
          {!loading && errorMsg && (
            <div className="flex items-start gap-2.5 rounded-sm border border-[#B70011]/50 bg-[#B70011]/10 p-4 text-xs text-[#991B1B] dark:text-rose-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#B70011]" />
              <div>
                <p className="font-bold">Certificado não encontrado ou inválido</p>
                <p className="mt-1 leading-relaxed">{errorMsg}</p>
              </div>
            </div>
          )}

          {/* Valid Certificate Result */}
          {!loading && certificate && (
            <div className="space-y-3 rounded-sm border-2 border-[#D4AF37] bg-emerald-500/5 p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-sm bg-emerald-700 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-white">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Certificado Autêntico e Válido
                </span>
                <span className="font-mono text-xs font-bold text-[#B70011] dark:text-[#F87171]">
                  {certificate.certCode}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-2.5 border-t border-[var(--lab-border)] pt-3 text-xs sm:grid-cols-2">
                <div>
                  <span className="block text-[10px] font-semibold uppercase text-[var(--lab-ink-subtle)]">
                    Titular
                  </span>
                  <strong className="text-sm text-[var(--lab-ink)]">{certificate.studentName}</strong>
                  {certificate.registrationId && (
                    <span className="block font-mono text-[11px] text-[var(--lab-ink-muted)]">
                      Matrícula: {certificate.registrationId}
                    </span>
                  )}
                </div>
                <div>
                  <span className="block text-[10px] font-semibold uppercase text-[var(--lab-ink-subtle)]">
                    Trilha Concluída
                  </span>
                  <strong className="text-sm text-[var(--lab-ink)]">{certificate.trackTitle}</strong>
                </div>
                <div>
                  <span className="block text-[10px] font-semibold uppercase text-[var(--lab-ink-subtle)]">
                    Aproveitamento Final
                  </span>
                  <span
                    className="text-base font-bold text-emerald-700 dark:text-emerald-400"
                    style={{ fontFamily: "'Chakra Petch', sans-serif" }}
                  >
                    {certificate.averageScore.toFixed(1)}%
                  </span>
                </div>
                <div>
                  <span className="block text-[10px] font-semibold uppercase text-[var(--lab-ink-subtle)]">
                    Carga Horária & Emissão
                  </span>
                  <span className="font-semibold text-[var(--lab-ink)]">
                    {certificate.workloadHours}h •{' '}
                    {new Date(certificate.issuedAt).toLocaleDateString('pt-BR')}
                  </span>
                </div>
              </div>

              {onOpenPrintView && (
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => onOpenPrintView(certificate)}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-sm bg-[#D4AF37] px-3 py-2 text-xs font-bold text-[#1E2025] hover:bg-[#E5C158]"
                  >
                    <Award className="h-4 w-4" />
                    Visualizar / Imprimir Certificado Completo
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
