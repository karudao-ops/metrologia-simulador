/**
 * Pure MetroLab × Mercado Pago subscription plans & expiration domain module.
 * Shared between the Next.js frontend and Firebase Cloud Functions v2 — zero SDK dependencies.
 */

export type PlanProductId =
  | 'student_plus_semester'
  | 'teacher_pro_monthly'
  | 'teacher_pro_semester';

export type PaidSubscriptionPlan = 'student_plus' | 'teacher_pro';

export type SubscriptionPlan = 'free' | PaidSubscriptionPlan | 'institution';

export interface PlanProductSpec {
  id: PlanProductId;
  title: string;
  shortTitle: string;
  description: string;
  priceBrl: number;
  formattedPrice: string;
  durationDays: number;
  durationLabel: string;
  targetRole: 'student' | 'teacher';
  plan: PaidSubscriptionPlan;
  badge?: string;
  features: readonly string[];
}

export const DAY_MS = 24 * 60 * 60 * 1000;

export const SUBSCRIPTION_PLANS: Record<PlanProductId, PlanProductSpec> = {
  student_plus_semester: {
    id: 'student_plus_semester',
    title: 'Aluno Plus (Passe 6 Meses)',
    shortTitle: 'Aluno Plus • 6 Meses',
    description:
      'Acesso completo às 4 Trilhas Progressivas (38h), exercícios avançados com peças defeituosas e emissão de Certificados Digitais com QR Code.',
    priceBrl: 19.9,
    formattedPrice: 'R$ 19,90',
    durationDays: 180,
    durationLabel: '180 dias (6 meses)',
    targetRole: 'student',
    plan: 'student_plus',
    badge: 'Mais Popular',
    features: [
      'Todas as 4 Trilhas de Aprendizagem (38h)',
      'Exercícios avançados com peças defeituosas (TIR, conicidade, ovalização)',
      'Modo Prova e baterias determinísticas individuais',
      'Certificados Digitais em PDF (A4) com QR Code verificável',
    ],
  },
  teacher_pro_monthly: {
    id: 'teacher_pro_monthly',
    title: 'Professor Pro (Mensal)',
    shortTitle: 'Professor Pro • Mensal',
    description:
      'Painel Docente completo com turmas ilimitadas, listas determinísticas por seed com bloqueio de lupa e relatórios CSV/PDF.',
    priceBrl: 19.9,
    formattedPrice: 'R$ 19,90',
    durationDays: 30,
    durationLabel: '30 dias',
    targetRole: 'teacher',
    plan: 'teacher_pro',
    features: [
      'Turmas e alunos ilimitados integrados ao DIMENSIO',
      'Listas determinísticas por seed com bloqueio opcional de lupa',
      'Diagnóstico automático de erros recorrentes da turma',
      'Exportação de pautas CSV e boletins imprimíveis em PDF',
    ],
  },
  teacher_pro_semester: {
    id: 'teacher_pro_semester',
    title: 'Professor Pro (Semestral — Desconto)',
    shortTitle: 'Professor Pro • 6 Meses',
    description:
      'Todo o poder do Professor Pro por 6 meses com desconto especial para o semestre letivo completo.',
    priceBrl: 89.9,
    formattedPrice: 'R$ 89,90',
    durationDays: 180,
    durationLabel: '180 dias (6 meses)',
    targetRole: 'teacher',
    plan: 'teacher_pro',
    badge: 'Economize 25%',
    features: [
      'Todos os recursos do Professor Pro por 180 dias',
      'Economia equivalente a 25% sobre o plano mensal',
      'Acesso completo às 4 Trilhas + Modo Projeção em sala',
      'Relatórios consolidados de semestre em CSV e PDF',
    ],
  },
};

export const SUBSCRIPTION_PLAN_LIST: readonly PlanProductSpec[] = [
  SUBSCRIPTION_PLANS.student_plus_semester,
  SUBSCRIPTION_PLANS.teacher_pro_monthly,
  SUBSCRIPTION_PLANS.teacher_pro_semester,
];

export function isValidPlanProductId(value: unknown): value is PlanProductId {
  return (
    typeof value === 'string' &&
    Object.prototype.hasOwnProperty.call(SUBSCRIPTION_PLANS, value)
  );
}

export function getPlanProduct(planId: PlanProductId): PlanProductSpec {
  return SUBSCRIPTION_PLANS[planId];
}

export interface SubscriptionCheckSubject {
  plan?: SubscriptionPlan | null;
  planExpiresAt?: string | null;
}

/**
 * Determine whether a user holds an active paid/institutional subscription at `nowMs`.
 * - `free` or missing plan -> `false`
 * - `student_plus` / `teacher_pro` / `institution` without `planExpiresAt` -> `true` (manual/institutional grant)
 * - with `planExpiresAt` -> `true` strictly while `Date.parse(planExpiresAt) > nowMs`
 */
export function isSubscriptionActive(
  user: SubscriptionCheckSubject | null | undefined,
  nowMs: number = Date.now()
): boolean {
  if (!user || !user.plan || user.plan === 'free') {
    return false;
  }
  if (!user.planExpiresAt) {
    return true;
  }
  const expiresMs = Date.parse(user.planExpiresAt);
  if (!Number.isFinite(expiresMs)) {
    return false;
  }
  return expiresMs > nowMs;
}

/**
 * Compute the new ISO expiration timestamp when granting or renewing a plan.
 * If the user already has a future `currentExpiresAt`, adds `durationDays` on top of it
 * (cumulative renewal) so remaining days are never lost.
 */
export function computeNewExpiration(
  currentExpiresAt: string | null | undefined,
  durationDays: number,
  nowMs: number = Date.now()
): string {
  const safeDays = Math.max(1, Math.floor(durationDays));
  const currentMs = currentExpiresAt ? Date.parse(currentExpiresAt) : Number.NaN;
  const baseMs = Number.isFinite(currentMs) && currentMs > nowMs ? currentMs : nowMs;
  return new Date(baseMs + safeDays * DAY_MS).toISOString();
}

/**
 * Build structured `external_reference` (`${uid}|${planId}`) sent to Mercado Pago Checkout Pro.
 */
export function buildExternalReference(uid: string, planId: PlanProductId): string {
  return `${uid.trim()}|${planId}`;
}

/**
 * Safely parse `${uid}|${planId}` returned by Mercado Pago payment details.
 */
export function parseExternalReference(
  ref: unknown
): { uid: string; planId: PlanProductId } | null {
  if (typeof ref !== 'string') return null;
  const parts = ref.split('|');
  if (parts.length !== 2) return null;
  const uid = parts[0].trim();
  const planId = parts[1].trim();
  if (!uid || !isValidPlanProductId(planId)) return null;
  return { uid, planId };
}

/**
 * Parse Mercado Pago `x-signature` header (`ts=...,v1=...`) and construct the HMAC manifest string.
 */
export function parseMercadoPagoSignatureHeader(
  headerValue: string | undefined
): { ts: string; v1: string } | null {
  if (!headerValue || typeof headerValue !== 'string') return null;
  let ts = '';
  let v1 = '';
  for (const part of headerValue.split(',')) {
    const [k, v] = part.split('=').map((s) => s.trim());
    if (k === 'ts' && v) ts = v;
    if (k === 'v1' && v) v1 = v.toLowerCase();
  }
  if (!ts || !v1) return null;
  return { ts, v1 };
}

export function buildMercadoPagoManifest(input: {
  dataId: string;
  requestId: string;
  ts: string;
}): string {
  return `id:${input.dataId};request-id:${input.requestId};ts:${input.ts};`;
}
