/**
 * Pure DIMENSIO × MetroLab authentication & RBAC domain module.
 * Zero React/DOM/Firebase SDK dependencies — 100% unit-testable with Vitest.
 */

import type { SubscriptionPlan } from './plans';
export type { SubscriptionPlan } from './plans';

export type DimensioUserRole = 'student' | 'teacher' | 'admin';

export type DimensioAccountStatus = 'pending' | 'approved' | 'suspended';

export interface DimensioUserProfile {
  uid: string;
  name: string;
  email: string;
  role: DimensioUserRole;
  status: DimensioAccountStatus;
  plan?: SubscriptionPlan;
  planExpiresAt?: string;
  unlockedTrackIds?: string[];
  registrationId: string;
  createdAt: string;
  updatedAt?: string;
  lastLoginAt?: string;
}

export type MetroLabPermission =
  | 'practice:local'
  | 'learn:local'
  | 'student:classes'
  | 'student:submit-cloud'
  | 'teacher:dashboard'
  | 'teacher:manage-classes'
  | 'teacher:create-assignments'
  | 'admin:manage-users';

export interface AccessEvaluation {
  canUseLocalSimulator: boolean;
  canAccessTeacherDashboard: boolean;
  canAccessStudentClasses: boolean;
  canSubmitCloudAttempts: boolean;
  canManageUsers: boolean;
  isPendingApproval: boolean;
  isSuspended: boolean;
  statusBanner?: string;
}

export interface UserDirectoryFilters {
  query?: string;
  role?: DimensioUserRole | 'all';
  status?: DimensioAccountStatus | 'all';
}

export const ROLE_LABELS: Record<DimensioUserRole, string> = {
  student: 'Aluno',
  teacher: 'Professor',
  admin: 'Administrador',
};

export const STATUS_LABELS: Record<DimensioAccountStatus, string> = {
  pending: 'Aguardando Aprovação',
  approved: 'Aprovado',
  suspended: 'Suspenso',
};

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidRole(value: unknown): value is DimensioUserRole {
  return value === 'student' || value === 'teacher' || value === 'admin';
}

export function isValidStatus(value: unknown): value is DimensioAccountStatus {
  return value === 'pending' || value === 'approved' || value === 'suspended';
}

// ==================== DIMENSIO STORAGE COMPATIBILITY ====================
// The DIMENSIO portal is the source of truth for `users/{uid}`. It stores legacy values
// (`role: 'user'`, `status: 'active'`, `emailValidated`, `displayName`, `created_at`, `last_login`)
// and its Firestore rules only accept a fixed whitelist of keys. MetroLab keeps a clean internal
// model and translates at the boundary with the pure helpers below.

/** Role values accepted by the shared DIMENSIO Firestore rules. */
export type DimensioStoredRole = 'user' | 'student' | 'teacher' | 'admin';

/** Status values accepted by the shared DIMENSIO Firestore rules. */
export type DimensioStoredStatus = 'pending' | 'active' | 'approved' | 'suspended';

/** Hard deadline enforced by DIMENSIO firestore.rules: `request.time <= timestamp.date(2027, 1, 12)`. */
export const DIMENSIO_OPEN_VALIDATION_RULES_DEADLINE = '2027-01-12T00:00:00Z';

/** Default portal deadline (`BETA_OPEN_ACCESS_UNTIL` in DIMENSIO PlatformStore.js). */
export const DIMENSIO_OPEN_VALIDATION_DEFAULT_UNTIL = '2027-01-11T23:59:59-03:00';

/** Keys DIMENSIO rules allow on self-created profiles (`hasAllowedSelfCreateKeys`). */
export const DIMENSIO_SELF_CREATE_KEYS = [
  'uid',
  'email',
  'displayName',
  'role',
  'status',
  'emailValidated',
  'createdAt',
  'created_at',
  'last_login',
  'registrationId',
] as const;

export interface DimensioAuthSettingsSnapshot {
  openValidationUntil?: unknown;
  openValidationClosed?: unknown;
}

/**
 * Map any stored DIMENSIO role to the MetroLab role. Legacy `user` and unknown values become `student`
 * (fail-secure: never escalate privileges on malformed data).
 */
export function normalizeDimensioRole(value: unknown): DimensioUserRole {
  if (value === 'admin') return 'admin';
  if (value === 'teacher') return 'teacher';
  return 'student';
}

/**
 * Map a stored DIMENSIO status to the MetroLab status.
 * - `active` and `approved` → `approved`, except non-admin accounts still awaiting e-mail validation
 *   (`emailValidated === false`), which DIMENSIO also blocks → `pending`.
 * - `suspended` → `suspended`; anything else → `pending`.
 */
export function normalizeDimensioStatus(
  value: unknown,
  options: { emailValidated?: unknown; role?: DimensioUserRole } = {}
): DimensioAccountStatus {
  if (value === 'suspended') return 'suspended';
  if (value === 'active' || value === 'approved') {
    if (options.role !== 'admin' && options.emailValidated === false) return 'pending';
    return 'approved';
  }
  return 'pending';
}

/** Convert a MetroLab status to the canonical value written to DIMENSIO (`approved` → `active`). */
export function toDimensioStoredStatus(status: DimensioAccountStatus): DimensioStoredStatus {
  return status === 'approved' ? 'active' : status;
}

/** Convert a MetroLab role to the value written to DIMENSIO. */
export function toDimensioStoredRole(role: DimensioUserRole): DimensioStoredRole {
  return role;
}

/**
 * Mirror of DIMENSIO's "Modo Validação Aberta": new accounts enter already active as students
 * until the deadline, unless the admin closed it early (`platformConfig/authSettings.openValidationClosed`).
 * The rules deadline is a hard cap regardless of `openValidationUntil`.
 */
export function isDimensioOpenValidationActive(
  now: Date,
  authSettings: DimensioAuthSettingsSnapshot | null | undefined
): boolean {
  if (authSettings?.openValidationClosed === true) return false;
  const nowMs = now.getTime();
  const rulesDeadline = Date.parse(DIMENSIO_OPEN_VALIDATION_RULES_DEADLINE);
  const configured =
    typeof authSettings?.openValidationUntil === 'string'
      ? Date.parse(authSettings.openValidationUntil)
      : Date.parse(DIMENSIO_OPEN_VALIDATION_DEFAULT_UNTIL);
  const portalDeadline = Number.isFinite(configured) ? configured : rulesDeadline;
  return nowMs <= Math.min(portalDeadline, rulesDeadline);
}

/**
 * Build the exact Firestore document MetroLab writes when a user signs up, restricted to the keys
 * DIMENSIO rules accept on self-create.
 * - Normal mode: `role: 'user'`, `status: 'pending'`, `emailValidated: false` (manual admin approval).
 * - Open validation mode: `role: 'student'`, `status: 'active'`, `emailValidated: true`.
 */
export function buildDimensioSignupDocument(input: {
  uid: string;
  name: string;
  email: string;
  registrationId?: string;
  nowIso?: string;
  openValidation: boolean;
}): Record<(typeof DIMENSIO_SELF_CREATE_KEYS)[number], string | boolean> {
  const nowIso = input.nowIso ?? new Date().toISOString();
  const email = normalizeEmail(input.email);
  const displayName =
    input.name.trim().replace(/\s+/g, ' ').slice(0, 120) || email.split('@')[0] || 'Usuário';
  return {
    uid: input.uid.trim(),
    email,
    displayName,
    role: input.openValidation ? 'student' : 'user',
    status: input.openValidation ? 'active' : 'pending',
    emailValidated: input.openValidation,
    createdAt: nowIso,
    created_at: nowIso,
    last_login: nowIso,
    registrationId: (input.registrationId ?? '').trim().slice(0, 32),
  };
}

/**
 * Build the admin patch written to DIMENSIO when a MetroLab admin changes role/status.
 * Approving from MetroLab is a manual admin decision, so e-mail validation is marked as done
 * (otherwise DIMENSIO would keep the account blocked as "awaiting_validation").
 */
export function buildDimensioAdminPatch(
  patch: { role?: DimensioUserRole; status?: DimensioAccountStatus; registrationId?: string },
  actorEmail: string,
  nowIso: string = new Date().toISOString()
): Record<string, string | boolean> {
  const out: Record<string, string | boolean> = {};
  if (patch.role) out.role = toDimensioStoredRole(patch.role);
  if (patch.status) {
    out.status = toDimensioStoredStatus(patch.status);
    out.statusUpdatedAt = nowIso;
    out.statusUpdatedBy = normalizeEmail(actorEmail).slice(0, 254);
    if (patch.status === 'approved') {
      out.approvedAt = nowIso;
      out.emailValidated = true;
    }
  }
  if (typeof patch.registrationId === 'string') {
    out.registrationId = patch.registrationId.trim().slice(0, 32);
  }
  return out;
}

/**
 * Build the default profile payload for a newly registered user in the shared DIMENSIO collection.
 * All newly created accounts enter with role = 'student' and status = 'pending' awaiting manual admin approval.
 */
export function buildNewUserProfile(input: {
  uid: string;
  name: string;
  email: string;
  registrationId?: string;
  createdAt?: string;
}): DimensioUserProfile {
  const now = input.createdAt ?? new Date().toISOString();
  const cleanName = input.name.trim().replace(/\s+/g, ' ');
  const email = normalizeEmail(input.email);
  return {
    uid: input.uid.trim(),
    name: cleanName || email.split('@')[0] || 'Usuário',
    email,
    role: 'student',
    status: 'pending',
    registrationId: (input.registrationId ?? '').trim().slice(0, 32),
    createdAt: now,
    updatedAt: now,
    lastLoginAt: now,
  };
}

/**
 * Check whether an account is approved and holds teacher or admin privileges.
 */
export function canAccessTeacherDashboard(
  user: Pick<DimensioUserProfile, 'role' | 'status'> | null | undefined
): boolean {
  if (!user || user.status !== 'approved') return false;
  return user.role === 'teacher' || user.role === 'admin';
}

/**
 * Check whether an account is an approved student allowed to access "Minhas Turmas"
 * and submit graded assignment attempts to Cloud Firestore.
 */
export function canAccessStudentClasses(
  user: Pick<DimensioUserProfile, 'role' | 'status'> | null | undefined
): boolean {
  if (!user || user.status !== 'approved') return false;
  return user.role === 'student';
}

/**
 * Check whether an account is an approved administrator allowed to approve/suspend users and change roles.
 */
export function canManageUsers(
  user: Pick<DimensioUserProfile, 'role' | 'status'> | null | undefined
): boolean {
  if (!user || user.status !== 'approved') return false;
  return user.role === 'admin';
}

/**
 * Fine-grained permission helper following fail-secure defaults.
 */
export function hasMetroLabPermission(
  user: Pick<DimensioUserProfile, 'role' | 'status'> | null | undefined,
  permission: MetroLabPermission
): boolean {
  // Local practice and guided self-learning remain available even when logged out or pending approval
  if (permission === 'practice:local' || permission === 'learn:local') {
    return true;
  }

  if (!user || user.status !== 'approved') {
    return false;
  }

  switch (permission) {
    case 'student:classes':
    case 'student:submit-cloud':
      return user.role === 'student';
    case 'teacher:dashboard':
    case 'teacher:manage-classes':
    case 'teacher:create-assignments':
      return user.role === 'teacher' || user.role === 'admin';
    case 'admin:manage-users':
      return user.role === 'admin';
  }
}

/**
 * Evaluate full effective access state for UI navigation and discreet pending/suspended banners.
 */
export function evaluateUserAccess(
  user: Pick<DimensioUserProfile, 'role' | 'status'> | null | undefined
): AccessEvaluation {
  const isPendingApproval = user?.status === 'pending';
  const isSuspended = user?.status === 'suspended';

  let statusBanner: string | undefined;
  if (isPendingApproval) {
    statusBanner =
      'Seu cadastro está aguardando aprovação manual do administrador no portal DIMENSIO. Enquanto isso, Prática Livre e Autoaprendizagem continuam liberadas localmente.';
  } else if (isSuspended) {
    statusBanner =
      'Sua conta está suspensa no ecossistema DIMENSIO. Contate a coordenação para reativar o envio em nuvem; a Prática Livre local permanece disponível.';
  }

  return {
    canUseLocalSimulator: true,
    canAccessTeacherDashboard: canAccessTeacherDashboard(user),
    canAccessStudentClasses: canAccessStudentClasses(user),
    canSubmitCloudAttempts: canAccessStudentClasses(user),
    canManageUsers: canManageUsers(user),
    isPendingApproval,
    isSuspended,
    statusBanner,
  };
}

/**
 * Prevent an administrator from removing/demoting/suspending the last remaining approved admin.
 */
export function validateAdminUserUpdate(
  actorUid: string,
  target: DimensioUserProfile,
  allUsers: readonly DimensioUserProfile[],
  patch: { role?: DimensioUserRole; status?: DimensioAccountStatus }
): { allowed: boolean; error?: string } {
  const approvedAdmins = allUsers.filter(
    (u) => u.role === 'admin' && u.status === 'approved'
  );
  const targetIsApprovedAdmin = target.role === 'admin' && target.status === 'approved';
  const isLastApprovedAdmin = targetIsApprovedAdmin && approvedAdmins.length <= 1;

  const nextRole = patch.role ?? target.role;
  const nextStatus = patch.status ?? target.status;

  if (actorUid === target.uid && nextStatus !== 'approved') {
    return {
      allowed: false,
      error: 'Você não pode suspender ou colocar em pendência a própria conta de administrador.',
    };
  }

  if (isLastApprovedAdmin && (nextRole !== 'admin' || nextStatus !== 'approved')) {
    return {
      allowed: false,
      error: 'Mantenha ao menos um administrador aprovado ativo antes de alterar este perfil.',
    };
  }

  return { allowed: true };
}

/**
 * Safely coerce a Firestore document snapshot into a validated DimensioUserProfile.
 */
export function coerceDimensioUserProfile(raw: unknown): DimensioUserProfile | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.uid !== 'string' || !obj.uid.trim()) return null;
  if (typeof obj.email !== 'string' || !obj.email.includes('@')) return null;

  const email = normalizeEmail(obj.email);
  const fallbackName = email.split('@')[0] || 'Usuário';
  const rawName =
    typeof obj.name === 'string' && obj.name.trim()
      ? obj.name.trim()
      : typeof obj.displayName === 'string' && obj.displayName.trim()
        ? obj.displayName.trim()
        : fallbackName;

  const nowIso = new Date().toISOString();
  const createdAt =
    typeof obj.createdAt === 'string'
      ? obj.createdAt
      : typeof obj.created_at === 'string'
        ? obj.created_at
      : obj.createdAt &&
          typeof obj.createdAt === 'object' &&
          'toDate' in obj.createdAt &&
          typeof (obj.createdAt as { toDate: () => Date }).toDate === 'function'
        ? (obj.createdAt as { toDate: () => Date }).toDate().toISOString()
        : nowIso;

  // Accept both MetroLab and DIMENSIO legacy vocabularies (user/active/emailValidated)
  const role = normalizeDimensioRole(obj.role);
  const status = normalizeDimensioStatus(obj.status, {
    emailValidated: obj.emailValidated,
    role,
  });
  const lastLoginAt =
    typeof obj.lastLoginAt === 'string'
      ? obj.lastLoginAt
      : typeof obj.last_login === 'string'
        ? obj.last_login
        : undefined;
  const updatedAt =
    typeof obj.updatedAt === 'string'
      ? obj.updatedAt
      : typeof obj.statusUpdatedAt === 'string'
        ? obj.statusUpdatedAt
        : undefined;

  const plan: SubscriptionPlan =
    obj.plan === 'student_plus' ||
    obj.plan === 'teacher_pro' ||
    obj.plan === 'institution'
      ? obj.plan
      : 'free';
  const planExpiresAt =
    typeof obj.planExpiresAt === 'string' && obj.planExpiresAt.trim()
      ? obj.planExpiresAt.trim()
      : undefined;
  const unlockedTrackIds = Array.isArray(obj.unlockedTrackIds)
    ? obj.unlockedTrackIds.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    : undefined;

  return {
    uid: obj.uid.trim(),
    name: rawName,
    email,
    role,
    status,
    plan,
    ...(planExpiresAt ? { planExpiresAt } : {}),
    ...(unlockedTrackIds && unlockedTrackIds.length > 0 ? { unlockedTrackIds } : {}),
    registrationId:
      typeof obj.registrationId === 'string' ? obj.registrationId.trim() : '',
    createdAt,
    ...(updatedAt ? { updatedAt } : {}),
    ...(lastLoginAt ? { lastLoginAt } : {}),
  };
}

export function filterDimensioUsers(
  users: readonly DimensioUserProfile[],
  filters: UserDirectoryFilters
): DimensioUserProfile[] {
  const q = (filters.query ?? '').trim().toLowerCase();
  const roleFilter = filters.role ?? 'all';
  const statusFilter = filters.status ?? 'all';

  const statusOrder: Record<DimensioAccountStatus, number> = {
    pending: 0,
    approved: 1,
    suspended: 2,
  };

  return users
    .filter((u) => {
      if (roleFilter !== 'all' && u.role !== roleFilter) return false;
      if (statusFilter !== 'all' && u.status !== statusFilter) return false;
      if (!q) return true;
      return (
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.registrationId.toLowerCase().includes(q)
      );
    })
    .sort((a, b) => {
      const sDiff = statusOrder[a.status] - statusOrder[b.status];
      if (sDiff !== 0) return sDiff;
      return a.name.localeCompare(b.name, 'pt-BR');
    });
}

export function mapFirebaseAuthError(code: string | undefined): string {
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'E-mail ou senha incorretos. Verifique seus dados e tente novamente.';
    case 'auth/email-already-in-use':
      return 'Este e-mail já possui cadastro no ecossistema DIMENSIO. Faça login ou recupere sua senha.';
    case 'auth/weak-password':
      return 'A senha deve conter no mínimo 6 caracteres.';
    case 'auth/invalid-email':
      return 'Informe um endereço de e-mail válido.';
    case 'auth/too-many-requests':
      return 'Muitas tentativas em sequência. Aguarde alguns minutos e tente novamente.';
    case 'auth/popup-closed-by-user':
      return 'Autenticação com Google cancelada antes de concluir.';
    case 'auth/popup-blocked':
      return 'Pop-up bloqueado pelo navegador. Libere pop-ups para entrar com Google.';
    case 'auth/network-request-failed':
      return 'Falha de conexão com o Firebase Authentication. Verifique sua internet.';
    case 'auth/operation-not-allowed':
      return 'Provedor de autenticação desabilitado no projeto Firebase DIMENSIO.';
    case 'auth/user-disabled':
      return 'Esta conta foi desabilitada no Firebase Authentication.';
    default:
      return 'Não foi possível concluir a autenticação. Tente novamente.';
  }
}
