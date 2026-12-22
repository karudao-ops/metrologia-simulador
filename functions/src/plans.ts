/**
 * Self-contained copy of MetroLab subscription plans & helpers for Firebase Cloud Functions v2
 * (kept in sync with `src/domain/plans.ts` and verified by `tests/domain/plans.test.ts`).
 */

export type PlanProductId =
  | 'student_plus_semester'
  | 'teacher_pro_monthly'
  | 'teacher_pro_semester';

export type PaidSubscriptionPlan = 'student_plus' | 'teacher_pro';

export interface PlanProductSpec {
  id: PlanProductId;
  title: string;
  description: string;
  priceBrl: number;
  durationDays: number;
  targetRole: 'student' | 'teacher';
  plan: PaidSubscriptionPlan;
}

export const DAY_MS = 24 * 60 * 60 * 1000;

export const SUBSCRIPTION_PLANS: Record<PlanProductId, PlanProductSpec> = {
  student_plus_semester: {
    id: 'student_plus_semester',
    title: 'MetroLab — Aluno Plus (Passe 6 Meses)',
    description: '4 Trilhas Progressivas (38h), exercícios avançados e Certificados com QR Code.',
    priceBrl: 19.9,
    durationDays: 180,
    targetRole: 'student',
    plan: 'student_plus',
  },
  teacher_pro_monthly: {
    id: 'teacher_pro_monthly',
    title: 'MetroLab — Professor Pro (Mensal)',
    description: 'Turmas ilimitadas, listas determinísticas com bloqueio de lupa e relatórios CSV/PDF.',
    priceBrl: 19.9,
    durationDays: 30,
    targetRole: 'teacher',
    plan: 'teacher_pro',
  },
  teacher_pro_semester: {
    id: 'teacher_pro_semester',
    title: 'MetroLab — Professor Pro (Semestral — Desconto)',
    description: 'Painel Docente completo por 180 dias com desconto semestral.',
    priceBrl: 89.9,
    durationDays: 180,
    targetRole: 'teacher',
    plan: 'teacher_pro',
  },
};

export function isValidPlanProductId(value: unknown): value is PlanProductId {
  return (
    typeof value === 'string' &&
    Object.prototype.hasOwnProperty.call(SUBSCRIPTION_PLANS, value)
  );
}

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

export function buildExternalReference(uid: string, planId: PlanProductId): string {
  return `${uid.trim()}|${planId}`;
}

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
