'use client';

import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  CreditCard,
  Loader2,
  LogIn,
  QrCode,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import type { DimensioUserProfile } from '@/domain/auth';
import {
  isSubscriptionActive,
  SUBSCRIPTION_PLAN_LIST,
  SUBSCRIPTION_PLANS,
  type PlanProductId,
} from '@/domain/plans';
import { createMercadoPagoCheckout } from '@/lib/firebase';

interface CheckoutModalProps {
  isOpen: boolean;
  initialPlanId?: PlanProductId;
  user: DimensioUserProfile | null;
  onClose: () => void;
  onRequireLogin: () => void;
}

export function CheckoutModal({
  isOpen,
  initialPlanId = 'student_plus_semester',
  user,
  onClose,
  onRequireLogin,
}: CheckoutModalProps) {
  const [selectedPlanId, setSelectedPlanId] = useState<PlanProductId>(initialPlanId);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setSelectedPlanId(initialPlanId);
      setErrorMsg(null);
    }
  }, [initialPlanId, isOpen]);

  if (!isOpen) return null;

  const selectedPlan = SUBSCRIPTION_PLANS[selectedPlanId];
  const hasActiveSub = isSubscriptionActive(user);

  const handleCheckout = async () => {
    setErrorMsg(null);

    if (!user) {
      onClose();
      onRequireLogin();
      return;
    }

    setLoading(true);
    try {
      const result = await createMercadoPagoCheckout(selectedPlanId);
      const targetUrl = result.initPoint || result.sandboxInitPoint;
      if (!targetUrl) {
        throw new Error('Link de checkout não retornado pelo servidor.');
      }
      window.location.href = targetUrl;
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Não foi possível iniciar o checkout no Mercado Pago. Verifique se as Cloud Functions e o segredo MP_ACCESS_TOKEN já foram publicados.';
      setErrorMsg(msg);
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/75 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Assinar Plano MetroLab via Pix ou Cartão"
    >
      <div className="w-full max-w-2xl overflow-hidden rounded-sm border border-[#D4AF37]/60 bg-[var(--lab-surface)] text-[var(--lab-ink)] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-700 bg-[#1E2025] px-5 py-4 text-white">
          <div className="flex items-center gap-2.5">
            <Sparkles className="h-5 w-5 text-[#D4AF37]" />
            <div>
              <h2
                className="text-sm font-bold tracking-wide sm:text-base"
                style={{ fontFamily: "'Chakra Petch', sans-serif" }}
              >
                Desbloqueio Automático • DIMENSIO MetroLab
              </h2>
              <p className="text-[11px] text-slate-300">
                Pagamento seguro via Mercado Pago (Pix com liberação em segundos ou Cartão)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar checkout"
            className="rounded-sm p-1 text-slate-300 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-5 p-5">
          {hasActiveSub && user?.planExpiresAt && (
            <div className="flex items-center gap-2 rounded-sm border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-800 dark:text-emerald-200">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              <span>
                Sua assinatura atual está ativa até{' '}
                <strong>{new Date(user.planExpiresAt).toLocaleDateString('pt-BR')}</strong>. Ao
                renovar agora, os novos dias serão <strong>somados automaticamente</strong> ao prazo
                restante.
              </span>
            </div>
          )}

          {/* Plan Selector Cards */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {SUBSCRIPTION_PLAN_LIST.map((plan) => {
              const isSelected = plan.id === selectedPlanId;
              return (
                <button
                  key={plan.id}
                  type="button"
                  onClick={() => {
                    setSelectedPlanId(plan.id);
                    setErrorMsg(null);
                  }}
                  className={`relative flex flex-col justify-between rounded-sm border p-3.5 text-left transition-colors ${
                    isSelected
                      ? 'border-2 border-[#D4AF37] bg-[#1E2025] text-white shadow-md'
                      : 'border-[var(--lab-border)] bg-[var(--lab-surface-alt)]/60 text-[var(--lab-ink)] hover:border-[#D4AF37]/60'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className={`font-mono text-[9px] font-bold uppercase tracking-wider ${
                          isSelected ? 'text-[#D4AF37]' : 'text-[var(--lab-ink-subtle)]'
                        }`}
                      >
                        {plan.durationLabel}
                      </span>
                      {plan.badge && (
                        <span className="rounded-sm bg-[#D4AF37] px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-[#1E2025]">
                          {plan.badge}
                        </span>
                      )}
                    </div>
                    <div
                      className="mt-1.5 text-xs font-bold leading-snug"
                      style={{ fontFamily: "'Chakra Petch', sans-serif" }}
                    >
                      {plan.shortTitle}
                    </div>
                  </div>
                  <div
                    className={`mt-3 text-xl font-bold ${
                      isSelected ? 'text-[#D4AF37]' : 'text-[var(--lab-ink)]'
                    }`}
                    style={{ fontFamily: "'Chakra Petch', sans-serif" }}
                  >
                    {plan.formattedPrice}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Selected Plan Details */}
          <div className="rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface-alt)]/60 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--lab-border)] pb-2.5">
              <div>
                <h3
                  className="text-sm font-bold text-[var(--lab-ink)]"
                  style={{ fontFamily: "'Chakra Petch', sans-serif" }}
                >
                  {selectedPlan.title}
                </h3>
                <p className="text-[11px] text-[var(--lab-ink-muted)]">{selectedPlan.description}</p>
              </div>
              <span
                className="text-lg font-bold text-[#B70011] dark:text-[#D4AF37]"
                style={{ fontFamily: "'Chakra Petch', sans-serif" }}
              >
                {selectedPlan.formattedPrice}
              </span>
            </div>
            <ul className="mt-3 grid grid-cols-1 gap-1.5 text-xs text-[var(--lab-ink-muted)] sm:grid-cols-2">
              {selectedPlan.features.map((feat) => (
                <li key={feat} className="flex items-start gap-1.5">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                  <span>{feat}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Error Notice */}
          {errorMsg && (
            <div className="flex items-start gap-2 rounded-sm border border-[#B70011]/50 bg-[#B70011]/10 p-3 text-xs text-[#991B1B] dark:text-rose-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#B70011]" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Footer Action */}
          <div className="flex flex-col gap-3 border-t border-[var(--lab-border)] pt-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3 text-[11px] text-[var(--lab-ink-subtle)]">
              <span className="inline-flex items-center gap-1">
                <QrCode className="h-3.5 w-3.5 text-emerald-600" />
                Pix instantâneo
              </span>
              <span className="inline-flex items-center gap-1">
                <CreditCard className="h-3.5 w-3.5 text-[#D4AF37]" />
                Cartão de Crédito
              </span>
              <span className="inline-flex items-center gap-1">
                <ShieldCheck className="h-3.5 w-3.5 text-sky-600" />
                Webhook HMAC
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-sm border border-[var(--lab-border)] px-3.5 py-2 text-xs font-semibold text-[var(--lab-ink)] hover:bg-[var(--lab-surface-alt)]"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={() => void handleCheckout()}
                className="inline-flex items-center gap-2 rounded-sm bg-[#D4AF37] px-4 py-2 text-xs font-bold uppercase tracking-wider text-[#1E2025] shadow-xs hover:bg-[#E5C158] disabled:opacity-60"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Gerando Checkout...
                  </>
                ) : !user ? (
                  <>
                    <LogIn className="h-4 w-4" />
                    Entrar para Assinar
                  </>
                ) : (
                  <>
                    <Award className="h-4 w-4" />
                    Pagar {selectedPlan.formattedPrice} (Pix / Cartão)
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
