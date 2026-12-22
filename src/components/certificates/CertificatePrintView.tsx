'use client';

import { useMemo, useState } from 'react';
import { Award, Check, Copy, Printer, ShieldCheck, X } from 'lucide-react';
import {
  buildCertificateVerificationUrl,
  type MetroLabCertificate,
} from '@/domain/certificates';
import { generateQrMatrix, qrMatrixToSvgPath } from '@/domain/qrcode';

interface CertificatePrintViewProps {
  certificate: MetroLabCertificate;
  onClose: () => void;
}

function formatIssueDatePtBr(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
}

export function CertificatePrintView({ certificate, onClose }: CertificatePrintViewProps) {
  const [copied, setCopied] = useState(false);

  const verifyUrl = useMemo(
    () => buildCertificateVerificationUrl(certificate.certCode),
    [certificate.certCode]
  );

  const qrSvg = useMemo(() => {
    const matrix = generateQrMatrix(verifyUrl);
    const quietZone = 2;
    const viewBoxSize = matrix.length + quietZone * 2;
    const pathD = qrMatrixToSvgPath(matrix, quietZone);
    return { viewBoxSize, pathD };
  }, [verifyUrl]);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(verifyUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // Fallback ignored if clipboard is unavailable
    }
  };

  return (
    <div
      className="metrolab-cert-overlay fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/75 p-3 backdrop-blur-xs sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Certificado Digital DIMENSIO MetroLab"
    >
      <style>{`
        @media print {
          @page {
            size: A4 landscape;
            margin: 0;
          }
          body * {
            visibility: hidden !important;
          }
          .metrolab-cert-sheet,
          .metrolab-cert-sheet * {
            visibility: visible !important;
          }
          .metrolab-cert-overlay {
            position: fixed !important;
            inset: 0 !important;
            background: #ffffff !important;
            padding: 0 !important;
            margin: 0 !important;
            overflow: visible !important;
          }
          .metrolab-cert-toolbar {
            display: none !important;
          }
          .metrolab-cert-sheet {
            position: fixed !important;
            inset: 0 !important;
            width: 297mm !important;
            height: 210mm !important;
            max-width: none !important;
            margin: 0 !important;
            box-shadow: none !important;
            border-radius: 0 !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
        }
      `}</style>

      <div className="w-full max-w-[1060px] space-y-3">
        {/* Toolbar (hidden on print) */}
        <div className="metrolab-cert-toolbar flex flex-wrap items-center justify-between gap-2 rounded-sm border border-slate-700 bg-[#1E2025] px-4 py-2.5 text-white">
          <div className="flex items-center gap-2 text-xs">
            <ShieldCheck className="h-4 w-4 text-[#D4AF37]" />
            <span className="font-semibold">Certificado Digital Verificável</span>
            <span className="rounded-sm bg-black/40 px-2 py-0.5 font-mono text-[11px] font-bold text-[#D4AF37]">
              {certificate.certCode}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopyLink()}
              className="inline-flex items-center gap-1.5 rounded-sm border border-slate-600 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-100 hover:border-[#D4AF37] hover:text-[#D4AF37]"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Link Copiado' : 'Copiar Link de Validação'}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-sm bg-[#D4AF37] px-3.5 py-1.5 text-xs font-bold text-[#1E2025] hover:bg-[#E5C158]"
            >
              <Printer className="h-3.5 w-3.5" />
              Imprimir / Salvar PDF (A4)
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar certificado"
              className="inline-flex h-8 w-8 items-center justify-center rounded-sm border border-slate-600 text-slate-300 hover:border-white hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Printable A4 Landscape Certificate Sheet */}
        <article
          className="metrolab-cert-sheet relative overflow-hidden rounded-sm bg-white text-[#1E2025] shadow-2xl"
          style={{
            aspectRatio: '297 / 210',
            fontFamily: "'Inter', sans-serif",
          }}
        >
          {/* Outer Technical Graphite Frame */}
          <div className="absolute inset-3 border-[3px] border-[#1E2025]" />
          <div className="absolute inset-5 border border-[#D4AF37]" />

          {/* Corner Precision Marks */}
          <div className="absolute left-3 top-3 h-7 w-7 border-l-[5px] border-t-[5px] border-[#B70011]" />
          <div className="absolute right-3 top-3 h-7 w-7 border-r-[5px] border-t-[5px] border-[#B70011]" />
          <div className="absolute bottom-3 left-3 h-7 w-7 border-b-[5px] border-l-[5px] border-[#B70011]" />
          <div className="absolute bottom-3 right-3 h-7 w-7 border-b-[5px] border-r-[5px] border-[#B70011]" />

          {/* Top Institutional Graphite Ribbon */}
          <div className="relative z-10 flex h-full flex-col justify-between px-10 py-9 sm:px-14 sm:py-11">
            <header className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
              <div className="flex items-center gap-3.5">
                <div className="flex h-12 w-12 items-center justify-center rounded-sm bg-[#1E2025] text-[#D4AF37]">
                  <Award className="h-7 w-7" />
                </div>
                <div>
                  <div
                    className="flex items-center gap-2 text-lg font-bold tracking-wider text-[#1E2025]"
                    style={{ fontFamily: "'Chakra Petch', sans-serif" }}
                  >
                    <span>DIMENSIO</span>
                    <span className="text-[#B70011]">•</span>
                    <span>MetroLab</span>
                  </div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">
                    Ecossistema de Formação Técnica em Metrologia Industrial
                  </p>
                </div>
              </div>

              <div className="text-right">
                <span className="inline-block rounded-sm bg-[#1E2025] px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-widest text-[#D4AF37]">
                  Certificado de Conclusão
                </span>
                <p className="mt-1 font-mono text-[11px] font-bold text-[#B70011]">
                  CÓDIGO: {certificate.certCode}
                </p>
              </div>
            </header>

            {/* Central Content */}
            <div className="my-auto py-3 text-center">
              <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-500">
                Certificamos para os devidos fins técnicos e acadêmicos que
              </p>

              <h1
                className="mt-2 text-3xl font-bold tracking-tight text-[#1E2025] sm:text-4xl"
                style={{ fontFamily: "'Chakra Petch', sans-serif" }}
              >
                {certificate.studentName}
              </h1>

              {certificate.registrationId && (
                <p className="mt-1 font-mono text-xs text-slate-600">
                  Matrícula / Registro: <strong>{certificate.registrationId}</strong>
                </p>
              )}

              <p className="mx-auto mt-3 max-w-2xl text-sm leading-relaxed text-slate-700">
                concluiu com aproveitamento a trilha prática e avaliativa de
              </p>

              <h2
                className="mt-1.5 text-xl font-bold text-[#B70011] sm:text-2xl"
                style={{ fontFamily: "'Chakra Petch', sans-serif" }}
              >
                {certificate.trackTitle}
              </h2>

              {/* KPI Strip */}
              <div className="mx-auto mt-4 grid max-w-xl grid-cols-3 gap-3">
                <div className="rounded-sm border border-slate-200 bg-slate-50 px-3 py-2">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    Carga Horária
                  </div>
                  <div
                    className="text-lg font-bold text-[#1E2025]"
                    style={{ fontFamily: "'Chakra Petch', sans-serif" }}
                  >
                    {certificate.workloadHours}h
                  </div>
                </div>
                <div className="rounded-sm border border-[#D4AF37]/60 bg-[#D4AF37]/10 px-3 py-2">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-600">
                    Aproveitamento Final
                  </div>
                  <div
                    className="text-lg font-bold text-[#1E2025]"
                    style={{ fontFamily: "'Chakra Petch', sans-serif" }}
                  >
                    {certificate.averageScore.toFixed(1)}%
                  </div>
                </div>
                <div className="rounded-sm border border-slate-200 bg-slate-50 px-3 py-2">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    Emissão
                  </div>
                  <div
                    className="text-xs font-bold leading-6 text-[#1E2025]"
                    style={{ fontFamily: "'Chakra Petch', sans-serif" }}
                  >
                    {formatIssueDatePtBr(certificate.issuedAt)}
                  </div>
                </div>
              </div>

              {/* Syllabus of mastered instruments */}
              {certificate.syllabus && certificate.syllabus.length > 0 && (
                <div className="mx-auto mt-4 max-w-3xl">
                  <p className="mb-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500">
                    Ementa de Instrumentos e Competências Dominadas
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-1.5">
                    {certificate.syllabus.map((item) => (
                      <span
                        key={item}
                        className="rounded-sm border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-medium text-[#1E2025]"
                      >
                        {item}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Footer: Gold Seal + Institutional Signature + Native SVG QR Code */}
            <footer className="flex items-end justify-between gap-4 border-t border-slate-200 pt-4">
              <div className="flex items-center gap-3">
                <div className="flex h-14 w-14 flex-col items-center justify-center rounded-full border-2 border-[#D4AF37] bg-[#1E2025] text-[#D4AF37]">
                  <ShieldCheck className="h-6 w-6" />
                  <span className="font-mono text-[8px] font-bold uppercase">Válido</span>
                </div>
                <div className="text-left">
                  <div className="h-px w-48 bg-[#1E2025]" />
                  <p
                    className="mt-1 text-xs font-bold text-[#1E2025]"
                    style={{ fontFamily: "'Chakra Petch', sans-serif" }}
                  >
                    Coordenação Técnica DIMENSIO • MetroLab
                  </p>
                  <p className="text-[10px] text-slate-500">
                    Validação criptográfica determinística • Registro Cloud Firestore
                  </p>
                </div>
              </div>

              {/* Native SVG QR Code */}
              <div className="flex items-center gap-3">
                <div className="max-w-[230px] text-right">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#1E2025]">
                    Verifique a Autenticidade
                  </p>
                  <p className="mt-0.5 text-[10px] leading-snug text-slate-600">
                    Aponte a câmera para o QR Code ou acesse:
                  </p>
                  <p className="mt-0.5 break-all font-mono text-[9px] font-semibold text-[#B70011]">
                    {verifyUrl}
                  </p>
                </div>
                <div className="rounded-sm border-2 border-[#1E2025] bg-white p-1.5">
                  <svg
                    viewBox={`0 0 ${qrSvg.viewBoxSize} ${qrSvg.viewBoxSize}`}
                    className="h-20 w-20"
                    role="img"
                    aria-label={`QR Code de validação do certificado ${certificate.certCode}`}
                  >
                    <rect
                      x={0}
                      y={0}
                      width={qrSvg.viewBoxSize}
                      height={qrSvg.viewBoxSize}
                      fill="#FFFFFF"
                    />
                    <path d={qrSvg.pathD} fill="#1E2025" />
                  </svg>
                </div>
              </div>
            </footer>
          </div>
        </article>
      </div>
    </div>
  );
}
