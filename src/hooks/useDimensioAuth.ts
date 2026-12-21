'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  evaluateUserAccess,
  type AccessEvaluation,
  type DimensioUserProfile,
} from '@/domain/auth';
import {
  isFirebaseConfigured,
  registerWithEmail,
  requestPasswordReset,
  signInWithEmail,
  signInWithGoogle,
  signOutDimensio,
  subscribeDimensioAuth,
} from '@/lib/firebase';

export interface DimensioAuthState {
  user: DimensioUserProfile | null;
  access: AccessEvaluation;
  isLoading: boolean;
  isConfigured: boolean;
  error: string | null;
  signIn: (email: string, password: string) => Promise<DimensioUserProfile>;
  register: (input: {
    name: string;
    email: string;
    password: string;
    registrationId?: string;
  }) => Promise<DimensioUserProfile>;
  signInGoogle: () => Promise<DimensioUserProfile>;
  resetPassword: (email: string) => Promise<void>;
  logout: () => Promise<void>;
  clearError: () => void;
}

export function useDimensioAuth(): DimensioAuthState {
  const [user, setUser] = useState<DimensioUserProfile | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const configured = useMemo(() => isFirebaseConfigured(), []);

  useEffect(() => {
    const unsubscribe = subscribeDimensioAuth((profile) => {
      setUser(profile);
      setIsLoading(false);
    });
    return () => unsubscribe();
  }, []);

  const access = useMemo(() => evaluateUserAccess(user), [user]);

  const signIn = useCallback(async (email: string, password: string) => {
    setError(null);
    try {
      const profile = await signInWithEmail(email, password);
      setUser(profile);
      return profile;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Erro ao entrar.';
      setError(message);
      throw err;
    }
  }, []);

  const register = useCallback(
    async (input: {
      name: string;
      email: string;
      password: string;
      registrationId?: string;
    }) => {
      setError(null);
      try {
        const profile = await registerWithEmail(input);
        setUser(profile);
        return profile;
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Erro ao criar conta.';
        setError(message);
        throw err;
      }
    },
    []
  );

  const signInGoogle = useCallback(async () => {
    setError(null);
    try {
      const profile = await signInWithGoogle();
      setUser(profile);
      return profile;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Erro ao autenticar com Google.';
      setError(message);
      throw err;
    }
  }, []);

  const resetPassword = useCallback(async (email: string) => {
    setError(null);
    try {
      await requestPasswordReset(email);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Erro ao enviar e-mail de recuperação.';
      setError(message);
      throw err;
    }
  }, []);

  const logout = useCallback(async () => {
    setError(null);
    await signOutDimensio();
    setUser(null);
  }, []);

  const clearError = useCallback(() => setError(null), []);

  return {
    user,
    access,
    isLoading,
    isConfigured: configured,
    error,
    signIn,
    register,
    signInGoogle,
    resetPassword,
    logout,
    clearError,
  };
}
