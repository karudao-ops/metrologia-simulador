/**
 * Pure DIMENSIO × MetroLab authentication & RBAC domain module.
 * Zero React/DOM/Firebase SDK dependencies — 100% unit-testable with Vitest.
 */

export type DimensioUserRole = 'student' | 'teacher' | 'admin';

export type DimensioAccountStatus = 'pending' | 'approved' | 'suspended';

export interface DimensioUserProfile {
  uid: string;
  name: string;
  email: string;
  role: DimensioUserRole;
  status: DimensioAccountStatus;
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
      : obj.createdAt &&
          typeof obj.createdAt === 'object' &&
          'toDate' in obj.createdAt &&
          typeof (obj.createdAt as { toDate: () => Date }).toDate === 'function'
        ? (obj.createdAt as { toDate: () => Date }).toDate().toISOString()
        : nowIso;

  return {
    uid: obj.uid.trim(),
    name: rawName,
    email,
    role: isValidRole(obj.role) ? obj.role : 'student',
    status: isValidStatus(obj.status) ? obj.status : 'pending',
    registrationId:
      typeof obj.registrationId === 'string' ? obj.registrationId.trim() : '',
    createdAt,
    ...(typeof obj.updatedAt === 'string' ? { updatedAt: obj.updatedAt } : {}),
    ...(typeof obj.lastLoginAt === 'string' ? { lastLoginAt: obj.lastLoginAt } : {}),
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
