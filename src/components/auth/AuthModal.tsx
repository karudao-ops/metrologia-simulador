'use client';

import { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  LogIn,
  ShieldCheck,
  UserPlus,
  X,
} from 'lucide-react';
import type { DimensioAuthState } from '@/hooks/useDimensioAuth';

interface AuthModalProps {
  isOpen: boolean;
  initialView?: 'login' | 'register';
  auth: DimensioAuthState;
  onClose: () => void;
  onAuthenticated?: () => void;
}

export function AuthModal({
  isOpen,
  initialView = 'login',
  auth,
  onClose,
  onAuthenticated,
}: AuthModalProps) {
  const [view, setView] = useState<'login' | 'register' | 'reset'>(initialView);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [registrationId, setRegistrationId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [localMessage, setLocalMessage] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  if (!isOpen) return null;

  const resetMessages = () => {
    setLocalMessage(null);
    setLocalError(null);
    auth.clearError();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();

    if (!auth.isConfigured) {
      setLocalError(
        'As credenciais NEXT_PUBLIC_FIREBASE_* ainda não estão configuradas neste ambiente.'
      );
      return;
    }

    setSubmitting(true);
    try {
      if (view === 'login') {
        await auth.signIn(email, password);
        onAuthenticated?.();
        onClose();
      } else if (view === 'register') {
        if (name.trim().length < 2) {
          setLocalError('Informe seu nome completo (mínimo 2 caracteres).');
          return;
        }
        await auth.register({
          name,
          email,
          password,
          registrationId,
        });
        setLocalMessage(
          'Cadastro criado no ecossistema DIMENSIO com status "Aguardando Aprovação". Você já pode usar Prática Livre e Autoaprendizagem localmente!'
        );
        onAuthenticated?.();
      } else {
        await auth.resetPassword(email);
        setLocalMessage(
          'Link de recuperação enviado para o seu e-mail, caso exista uma conta cadastrada.'
        );
      }
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Erro na operação.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogle = async () => {
    resetMessages();
    if (!auth.isConfigured) {
      setLocalError('Firebase não configurado neste ambiente.');
      return;
    }
    setSubmitting(true);
    try {
      await auth.signInGoogle();
      onAuthenticated?.();
      onClose();
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Falha ao entrar com Google.');
    } finally {
      setSubmitting(false);
    }
  };

  const displayError = localError || auth.error;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Acesso ao ecossistema DIMENSIO MetroLab"
    >
      <div className="w-full max-w-md overflow-hidden rounded-sm border border-[var(--lab-border-strong)] bg-[var(--lab-surface)] shadow-2xl">
        {/* DIMENSIO Charcoal Header */}
        <div className="flex items-center justify-between border-b border-slate-700 bg-[#181C22] px-5 py-4 text-white">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-sm bg-[#D95D00] text-white">
              <ShieldCheck className="h-4 w-4" />
            </div>
            <div>
              <div className="font-mono text-[10px] font-bold uppercase tracking-widest text-[#EAB308]">
                DIMENSIO • MetroLab
              </div>
              <h2 className="text-sm font-bold text-white">
                {view === 'login'
                  ? 'Entrar na Plataforma'
                  : view === 'register'
                    ? 'Criar Conta de Aluno'
                    : 'Recuperar Senha'}
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela de acesso"
            className="inline-flex h-8 w-8 items-center justify-center rounded-sm text-slate-300 transition-colors hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="grid grid-cols-2 border-b border-[var(--lab-border)] bg-[var(--lab-surface-alt)]">
          <button
            type="button"
            onClick={() => {
              resetMessages();
              setView('login');
            }}
            className={`flex items-center justify-center gap-1.5 border-b-2 py-2.5 text-xs font-bold transition-colors ${
              view === 'login'
                ? 'border-[#D95D00] bg-[var(--lab-surface)] text-[var(--lab-ink)]'
                : 'border-transparent text-[var(--lab-ink-muted)] hover:text-[var(--lab-ink)]'
            }`}
          >
            <LogIn className="h-3.5 w-3.5" />
            Entrar
          </button>
          <button
            type="button"
            onClick={() => {
              resetMessages();
              setView('register');
            }}
            className={`flex items-center justify-center gap-1.5 border-b-2 py-2.5 text-xs font-bold transition-colors ${
              view === 'register'
                ? 'border-[#D95D00] bg-[var(--lab-surface)] text-[var(--lab-ink)]'
                : 'border-transparent text-[var(--lab-ink-muted)] hover:text-[var(--lab-ink)]'
            }`}
          >
            <UserPlus className="h-3.5 w-3.5" />
            Criar Conta
          </button>
        </div>

        <div className="space-y-4 p-5">
          {view === 'register' && (
            <div className="rounded-sm border border-[#D4A017]/40 bg-[#D4A017]/10 px-3 py-2 text-xs leading-relaxed text-[var(--lab-ink)]">
              <strong className="text-[#B45309] dark:text-[#EAB308]">
                Aprovação Manual DIMENSIO:
              </strong>{' '}
              novas contas entram como <strong>Aluno (Pendente)</strong> até liberação pelo
              administrador. Prática Livre e Autoaprendizagem permanecem liberadas localmente.
            </div>
          )}

          {displayError && (
            <div className="flex items-start gap-2 rounded-sm border border-[#DC2626]/45 bg-[#DC2626]/10 px-3 py-2 text-xs text-[#DC2626] dark:text-red-400">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{displayError}</span>
            </div>
          )}

          {localMessage && (
            <div className="flex items-start gap-2 rounded-sm border border-[#15803D]/45 bg-[#15803D]/10 px-3 py-2 text-xs text-[#15803D] dark:text-emerald-400">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{localMessage}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3">
            {view === 'register' && (
              <>
                <div>
                  <label
                    htmlFor="auth-name"
                    className="block text-xs font-semibold text-[var(--lab-ink)]"
                  >
                    Nome Completo
                  </label>
                  <input
                    id="auth-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ex.: Maria Oliveira"
                    className="mt-1 w-full rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface-alt)] px-3 py-2 text-sm text-[var(--lab-ink)] focus:border-[#D95D00] focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="auth-reg"
                    className="block text-xs font-semibold text-[var(--lab-ink)]"
                  >
                    Matrícula / Registro (opcional)
                  </label>
                  <input
                    id="auth-reg"
                    type="text"
                    value={registrationId}
                    onChange={(e) => setRegistrationId(e.target.value)}
                    placeholder="Ex.: SENAI-2026-042"
                    className="mt-1 w-full rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface-alt)] px-3 py-2 font-mono text-sm text-[var(--lab-ink)] focus:border-[#D95D00] focus:outline-none"
                  />
                </div>
              </>
            )}

            <div>
              <label
                htmlFor="auth-email"
                className="block text-xs font-semibold text-[var(--lab-ink)]"
              >
                E-mail Institucional ou Pessoal
              </label>
              <input
                id="auth-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nome@escola.edu.br"
                className="mt-1 w-full rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface-alt)] px-3 py-2 text-sm text-[var(--lab-ink)] focus:border-[#D95D00] focus:outline-none"
              />
            </div>

            {view !== 'reset' && (
              <div>
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="auth-password"
                    className="block text-xs font-semibold text-[var(--lab-ink)]"
                  >
                    Senha
                  </label>
                  {view === 'login' && (
                    <button
                      type="button"
                      onClick={() => {
                        resetMessages();
                        setView('reset');
                      }}
                      className="text-[11px] font-semibold text-[#D95D00] hover:underline"
                    >
                      Esqueci minha senha
                    </button>
                  )}
                </div>
                <input
                  id="auth-password"
                  type="password"
                  required
                  minLength={6}
                  autoComplete={view === 'login' ? 'current-password' : 'new-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Mínimo 6 caracteres"
                  className="mt-1 w-full rounded-sm border border-[var(--lab-border)] bg-[var(--lab-surface-alt)] px-3 py-2 text-sm text-[var(--lab-ink)] focus:border-[#D95D00] focus:outline-none"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex w-full items-center justify-center gap-2 rounded-sm bg-[#D95D00] px-4 py-2.5 text-xs font-bold uppercase tracking-wide text-white transition-colors hover:bg-[#B84E00] disabled:opacity-60"
            >
              {view === 'reset' ? (
                <>
                  <KeyRound className="h-3.5 w-3.5" />
                  Enviar Link de Recuperação
                </>
              ) : view === 'register' ? (
                <>
                  <UserPlus className="h-3.5 w-3.5" />
                  {submitting ? 'Criando conta...' : 'Solicitar Cadastro'}
                </>
              ) : (
                <>
                  <LogIn className="h-3.5 w-3.5" />
                  {submitting ? 'Autenticando...' : 'Entrar no MetroLab'}
                </>
              )}
            </button>
          </form>

          {view !== 'reset' && (
            <>
              <div className="relative flex items-center py-1">
                <div className="flex-1 border-t border-[var(--lab-border)]" />
                <span className="px-2.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--lab-ink-subtle)]">
                  ou acesso rápido
                </span>
                <div className="flex-1 border-t border-[var(--lab-border)]" />
              </div>

              <button
                type="button"
                disabled={submitting}
                onClick={handleGoogle}
                className="inline-flex w-full items-center justify-center gap-2 rounded-sm border border-[var(--lab-border-strong)] bg-[var(--lab-surface-alt)] px-4 py-2 text-xs font-semibold text-[var(--lab-ink)] transition-colors hover:border-[#D95D00] disabled:opacity-60"
              >
                <span className="font-mono text-sm font-black text-[#D95D00]">G</span>
                Continuar com conta Google DIMENSIO
              </button>
            </>
          )}

          {view === 'reset' && (
            <button
              type="button"
              onClick={() => {
                resetMessages();
                setView('login');
              }}
              className="w-full text-center text-xs font-semibold text-[var(--lab-ink-muted)] hover:text-[var(--lab-ink)]"
            >
              Voltar para o login
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
