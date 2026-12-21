import { describe, expect, it } from 'vitest';
import {
  buildNewUserProfile,
  canAccessStudentClasses,
  canAccessTeacherDashboard,
  canManageUsers,
  coerceDimensioUserProfile,
  evaluateUserAccess,
  filterDimensioUsers,
  hasMetroLabPermission,
  mapFirebaseAuthError,
  validateAdminUserUpdate,
  type DimensioUserProfile,
} from '@/domain/auth';
import {
  aggregateDiagnosticErrors,
  buildAssignmentExercises,
  classifyDiagnosticTag,
  computeClassMetrics,
  createDimensioClassDraft,
  deriveAssignmentQuestionSeed,
  exportClassReportCsv,
  generateInviteCode,
  type MetrologyAssignment,
  type MetrologyAttempt,
} from '@/domain/classroom';

const APPROVED_ADMIN: DimensioUserProfile = {
  uid: 'uid-admin-1',
  name: 'Wellington Admin',
  email: 'admin@dimensio.edu.br',
  role: 'admin',
  status: 'approved',
  registrationId: 'ADM-001',
  createdAt: '2026-01-10T10:00:00.000Z',
};

const APPROVED_TEACHER: DimensioUserProfile = {
  uid: 'uid-teacher-1',
  name: 'Prof. Carlos Lima',
  email: 'carlos@dimensio.edu.br',
  role: 'teacher',
  status: 'approved',
  registrationId: 'DOC-102',
  createdAt: '2026-01-11T10:00:00.000Z',
};

const PENDING_TEACHER: DimensioUserProfile = {
  ...APPROVED_TEACHER,
  uid: 'uid-teacher-pending',
  status: 'pending',
};

const APPROVED_STUDENT: DimensioUserProfile = {
  uid: 'uid-student-1',
  name: 'Ana Souza',
  email: 'ana@dimensio.edu.br',
  role: 'student',
  status: 'approved',
  registrationId: 'ALU-2026-01',
  createdAt: '2026-01-12T10:00:00.000Z',
};

const PENDING_STUDENT: DimensioUserProfile = {
  ...APPROVED_STUDENT,
  uid: 'uid-student-pending',
  status: 'pending',
};

const SUSPENDED_STUDENT: DimensioUserProfile = {
  ...APPROVED_STUDENT,
  uid: 'uid-student-suspended',
  status: 'suspended',
};

describe('DIMENSIO Shared Auth & Manual Approval RBAC', () => {
  it('forces newly registered profiles into student + pending status', () => {
    const profile = buildNewUserProfile({
      uid: 'u-new',
      name: '  João   Pedro  ',
      email: '  JOAO@SENAI.BR ',
      registrationId: '2026-88',
    });

    expect(profile.uid).toBe('u-new');
    expect(profile.name).toBe('João Pedro');
    expect(profile.email).toBe('joao@senai.br');
    expect(profile.role).toBe('student');
    expect(profile.status).toBe('pending');
    expect(profile.registrationId).toBe('2026-88');
  });

  it('restricts Painel Docente strictly to approved teachers and admins', () => {
    expect(canAccessTeacherDashboard(APPROVED_ADMIN)).toBe(true);
    expect(canAccessTeacherDashboard(APPROVED_TEACHER)).toBe(true);

    expect(canAccessTeacherDashboard(PENDING_TEACHER)).toBe(false);
    expect(canAccessTeacherDashboard({ ...APPROVED_ADMIN, status: 'suspended' })).toBe(false);
    expect(canAccessTeacherDashboard(APPROVED_STUDENT)).toBe(false);
    expect(canAccessTeacherDashboard(null)).toBe(false);
  });

  it('restricts Minhas Turmas and cloud submission strictly to approved students', () => {
    expect(canAccessStudentClasses(APPROVED_STUDENT)).toBe(true);
    expect(hasMetroLabPermission(APPROVED_STUDENT, 'student:submit-cloud')).toBe(true);

    expect(canAccessStudentClasses(PENDING_STUDENT)).toBe(false);
    expect(canAccessStudentClasses(SUSPENDED_STUDENT)).toBe(false);
    expect(canAccessStudentClasses(APPROVED_TEACHER)).toBe(false);
    expect(canAccessStudentClasses(APPROVED_ADMIN)).toBe(false);
    expect(canAccessStudentClasses(null)).toBe(false);
  });

  it('keeps local Prática Livre and Autoaprendizagem open for unauthenticated and pending users with discreet notice', () => {
    const guestAccess = evaluateUserAccess(null);
    expect(guestAccess.canUseLocalSimulator).toBe(true);
    expect(guestAccess.canAccessTeacherDashboard).toBe(false);
    expect(guestAccess.canAccessStudentClasses).toBe(false);
    expect(guestAccess.isPendingApproval).toBe(false);
    expect(guestAccess.statusBanner).toBeUndefined();

    const pendingAccess = evaluateUserAccess(PENDING_STUDENT);
    expect(pendingAccess.canUseLocalSimulator).toBe(true);
    expect(pendingAccess.isPendingApproval).toBe(true);
    expect(pendingAccess.canSubmitCloudAttempts).toBe(false);
    expect(pendingAccess.statusBanner).toContain('aguardando aprovação');

    const suspendedAccess = evaluateUserAccess(SUSPENDED_STUDENT);
    expect(suspendedAccess.canUseLocalSimulator).toBe(true);
    expect(suspendedAccess.isSuspended).toBe(true);
    expect(suspendedAccess.statusBanner).toContain('suspensa');
  });

  it('enforces admin-only user management and prevents locking out the last approved admin', () => {
    expect(canManageUsers(APPROVED_ADMIN)).toBe(true);
    expect(canManageUsers(APPROVED_TEACHER)).toBe(false);
    expect(canManageUsers(PENDING_STUDENT)).toBe(false);

    const singleAdminRoster = [APPROVED_ADMIN, APPROVED_TEACHER, PENDING_STUDENT];

    const demoteLastAdmin = validateAdminUserUpdate(
      APPROVED_ADMIN.uid,
      APPROVED_ADMIN,
      singleAdminRoster,
      { role: 'teacher' }
    );
    expect(demoteLastAdmin.allowed).toBe(false);

    const suspendSelf = validateAdminUserUpdate(
      APPROVED_ADMIN.uid,
      APPROVED_ADMIN,
      [APPROVED_ADMIN, { ...APPROVED_ADMIN, uid: 'uid-admin-2', email: 'a2@dimensio.edu.br' }],
      { status: 'suspended' }
    );
    expect(suspendSelf.allowed).toBe(false);

    const approveStudent = validateAdminUserUpdate(
      APPROVED_ADMIN.uid,
      PENDING_STUDENT,
      singleAdminRoster,
      { status: 'approved', role: 'student' }
    );
    expect(approveStudent.allowed).toBe(true);
  });

  it('coerces Firestore user snapshots safely, filters users, and maps auth errors', () => {
    expect(coerceDimensioUserProfile(null)).toBeNull();
    expect(coerceDimensioUserProfile({ uid: 'x', email: 'invalido' })).toBeNull();

    const coerced = coerceDimensioUserProfile({
      uid: 'u1',
      name: 'Maria',
      email: 'MARIA@TEST.COM',
      role: 'unknown-role',
      status: 'unknown-status',
    });
    expect(coerced).not.toBeNull();
    expect(coerced?.role).toBe('student');
    expect(coerced?.status).toBe('pending');

    const filtered = filterDimensioUsers(
      [APPROVED_ADMIN, APPROVED_STUDENT, PENDING_STUDENT],
      { status: 'pending' }
    );
    expect(filtered).toHaveLength(1);
    expect(filtered[0].uid).toBe(PENDING_STUDENT.uid);

    expect(mapFirebaseAuthError('auth/invalid-credential')).toContain('incorretos');
    expect(mapFirebaseAuthError('auth/email-already-in-use')).toContain('DIMENSIO');
  });
});

describe('DIMENSIO Classroom, Deterministic Assignments & Pedagogical Analytics', () => {
  const sampleAssignment: MetrologyAssignment = {
    id: 'assign-metro-2026-01',
    module: 'metrology',
    classId: 'class-mec-2026',
    teacherId: APPROVED_TEACHER.uid,
    title: 'Lista 01 — Paquímetro e Micrômetro',
    seed: 20260415,
    instrumentIds: ['caliper', 'micrometer', 'dial-indicator'],
    difficulty: 'intermediate',
    allowLoupe: false,
    questionCount: 6,
    dueDate: '2026-12-30',
  };

  it('creates DIMENSIO classes with metrology module enabled and clean invite codes', () => {
    const codeA = generateInviteCode(42);
    const codeB = generateInviteCode(42);
    expect(codeA).toBe(codeB);
    expect(codeA).toMatch(/^DIM-[A-Z0-9]{6}$/);

    const draft = createDimensioClassDraft({
      id: 'cls-1',
      name: 'Mecânica Industrial T1',
      institution: 'SENAI SP',
      teacherId: APPROVED_TEACHER.uid,
      modules: ['technical_drawing'],
    });
    expect(draft.modules).toContain('technical_drawing');
    expect(draft.modules).toContain('metrology');
    expect(draft.active).toBe(true);
    expect(draft.studentIds).toEqual([]);
  });

  it('generates 100% deterministic exercises by assignmentId and seed, enforcing allowLoupe', () => {
    const seed1 = deriveAssignmentQuestionSeed(sampleAssignment.id, sampleAssignment.seed, 0);
    const seed2 = deriveAssignmentQuestionSeed(sampleAssignment.id, sampleAssignment.seed, 0);
    const seedOther = deriveAssignmentQuestionSeed('other-id', sampleAssignment.seed, 0);
    expect(seed1).toBe(seed2);
    expect(seed1).not.toBe(seedOther);

    const runA = buildAssignmentExercises(sampleAssignment);
    const runB = buildAssignmentExercises(sampleAssignment);

    expect(runA).toHaveLength(6);
    expect(runA.map((e) => e.expectedValue)).toEqual(runB.map((e) => e.expectedValue));
    expect(runA.map((e) => e.variantId)).toEqual(runB.map((e) => e.variantId));
    expect(runA.map((e) => e.instrumentId)).toEqual([
      'caliper',
      'micrometer',
      'dial-indicator',
      'caliper',
      'micrometer',
      'dial-indicator',
    ]);

    // When allowLoupe is false, no exercise may start with magnifierOpen: true
    for (const ex of runA) {
      expect(ex.initialState.magnifierOpen).toBe(false);
    }

    // Changing assignmentId produces a different deterministic sequence
    const runOtherId = buildAssignmentExercises({
      ...sampleAssignment,
      id: 'assign-metro-2026-02',
    });
    expect(runOtherId.map((e) => e.expectedValue)).not.toEqual(
      runA.map((e) => e.expectedValue)
    );
  });

  it('classifies canonical conceptual diagnostic tags accurately', () => {
    expect(
      classifyDiagnosticTag({
        isPassed: true,
        diagnostics: [],
        submittedValue: 24.65,
        referenceValue: 24.65,
      })
    ).toBe('none');

    expect(
      classifyDiagnosticTag({
        isPassed: false,
        diagnostics: ['Possível erro de paralaxe detectado no ângulo de visada.'],
        submittedValue: 24.75,
        referenceValue: 24.65,
      })
    ).toBe('parallax');

    expect(
      classifyDiagnosticTag(
        {
          isPassed: false,
          diagnostics: ['Erro clássico de 0,50 mm na bainha do micrômetro.'],
          submittedValue: 12.23,
          referenceValue: 12.73,
        },
        { instrumentId: 'micrometer' }
      )
    ).toBe('sleeve_050');

    expect(
      classifyDiagnosticTag(
        {
          isPassed: false,
          diagnostics: ['Erro de 1 volta completa no contador de voltas.'],
          submittedValue: 1.34,
          referenceValue: 2.34,
        },
        { instrumentId: 'dial-indicator' }
      )
    ).toBe('turn_counter');

    expect(
      classifyDiagnosticTag({
        isPassed: false,
        diagnostics: ['Erro de cosseno devido à inclinação da haste.'],
        submittedValue: 0.16,
        referenceValue: 0.14,
      })
    ).toBe('cosine_error');

    expect(
      classifyDiagnosticTag({
        isPassed: false,
        diagnostics: ['Sinal invertido na leitura.'],
        submittedValue: -0.06,
        referenceValue: 0.06,
      })
    ).toBe('sign_inversion');
  });

  it('computes class KPIs, critical instrument ranking, diagnostic aggregates, and safe CSV export', () => {
    const attempts: MetrologyAttempt[] = [
      {
        id: 'att-1',
        module: 'metrology',
        classId: 'class-mec-2026',
        assignmentId: 'assign-1',
        studentId: 'stu-1',
        studentName: 'Ana Souza',
        instrumentId: 'caliper',
        variantId: 'analog-005',
        expectedValue: 24.65,
        submittedValue: 24.65,
        isCorrect: true,
        diagnosticTag: 'none',
        timeSpentMs: 18000,
        timestamp: '2026-12-20T14:00:00.000Z',
        score: 100,
      },
      {
        id: 'att-2',
        module: 'metrology',
        classId: 'class-mec-2026',
        assignmentId: 'assign-1',
        studentId: 'stu-1',
        studentName: 'Ana Souza',
        instrumentId: 'micrometer',
        variantId: 'external-analog-001',
        expectedValue: 12.73,
        submittedValue: 12.23,
        isCorrect: false,
        diagnosticTag: 'sleeve_050',
        timeSpentMs: 24000,
        timestamp: '2026-12-20T14:01:00.000Z',
        score: 30,
      },
      {
        id: 'att-3',
        module: 'metrology',
        classId: 'class-mec-2026',
        assignmentId: 'assign-1',
        studentId: 'stu-2',
        studentName: '=Bruno Costa',
        instrumentId: 'micrometer',
        variantId: 'external-analog-001',
        expectedValue: 12.73,
        submittedValue: 12.23,
        isCorrect: false,
        diagnosticTag: 'sleeve_050',
        timeSpentMs: 30000,
        timestamp: '2026-12-20T14:05:00.000Z',
        score: 20,
      },
      {
        id: 'att-4',
        module: 'metrology',
        classId: 'class-mec-2026',
        assignmentId: 'assign-1',
        studentId: 'stu-2',
        studentName: '=Bruno Costa',
        instrumentId: 'caliper',
        variantId: 'analog-005',
        expectedValue: 24.65,
        submittedValue: 24.8,
        isCorrect: false,
        diagnosticTag: 'parallax',
        timeSpentMs: 20000,
        timestamp: '2026-12-20T14:06:00.000Z',
        score: 40,
      },
    ];

    const metrics = computeClassMetrics(attempts, {
      assignmentQuestionCountById: { 'assign-1': 2 },
    });

    expect(metrics.totalAttempts).toBe(4);
    expect(metrics.correctAttempts).toBe(1);
    expect(metrics.accuracyPercent).toBe(25);
    expect(metrics.averageScore).toBe(47.5);
    expect(metrics.completedDeliveries).toBe(2);
    expect(metrics.criticalInstruments[0].instrumentId).toBe('micrometer');
    expect(metrics.criticalInstruments[0].errorRatePercent).toBe(100);
    expect(metrics.byStudent).toHaveLength(2);
    expect(metrics.byStudent[0].studentId).toBe('stu-1');

    const errorAgg = aggregateDiagnosticErrors(attempts);
    expect(errorAgg).toHaveLength(2);
    expect(errorAgg[0].tag).toBe('sleeve_050');
    expect(errorAgg[0].count).toBe(2);
    expect(errorAgg[0].percentageOfErrors).toBe(66.7);
    expect(errorAgg[1].tag).toBe('parallax');
    expect(errorAgg[1].count).toBe(1);

    const csv = exportClassReportCsv('Mecânica T1', metrics);
    expect(csv).toContain('Turma;Aluno;Tentativas');
    // Formula injection neutralized on '=Bruno Costa'
    expect(csv).toContain("'=Bruno Costa");
  });
});
