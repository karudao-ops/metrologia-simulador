import { describe, expect, it } from 'vitest';
import {
  DIMENSIO_SELF_CREATE_KEYS,
  buildDimensioAdminPatch,
  buildDimensioSignupDocument,
  canAccessStudentClasses,
  canAccessTeacherDashboard,
  coerceDimensioUserProfile,
  isDimensioOpenValidationActive,
  normalizeDimensioRole,
  normalizeDimensioStatus,
  toDimensioStoredStatus,
} from '@/domain/auth';

describe('DIMENSIO profile compatibility', () => {
  it('maps legacy DIMENSIO roles to MetroLab roles without privilege escalation', () => {
    expect(normalizeDimensioRole('user')).toBe('student');
    expect(normalizeDimensioRole('student')).toBe('student');
    expect(normalizeDimensioRole('teacher')).toBe('teacher');
    expect(normalizeDimensioRole('admin')).toBe('admin');
    expect(normalizeDimensioRole('superuser')).toBe('student');
    expect(normalizeDimensioRole(undefined)).toBe('student');
  });

  it('maps DIMENSIO status, honouring pending e-mail validation for non-admins', () => {
    expect(normalizeDimensioStatus('active')).toBe('approved');
    expect(normalizeDimensioStatus('approved')).toBe('approved');
    expect(normalizeDimensioStatus('active', { emailValidated: false, role: 'student' })).toBe('pending');
    expect(normalizeDimensioStatus('active', { emailValidated: false, role: 'admin' })).toBe('approved');
    expect(normalizeDimensioStatus('suspended')).toBe('suspended');
    expect(normalizeDimensioStatus('pending')).toBe('pending');
    expect(normalizeDimensioStatus('weird')).toBe('pending');
    expect(toDimensioStoredStatus('approved')).toBe('active');
    expect(toDimensioStoredStatus('pending')).toBe('pending');
  });

  it('coerces a real DIMENSIO student document into an approved MetroLab student', () => {
    const profile = coerceDimensioUserProfile({
      uid: 'u1',
      email: 'Aluno@Senai.br',
      displayName: 'Maria Souza',
      role: 'user',
      status: 'active',
      emailValidated: true,
      created_at: '2026-10-01T10:00:00.000Z',
      last_login: '2026-12-20T08:00:00.000Z',
    });
    expect(profile).not.toBeNull();
    expect(profile!.name).toBe('Maria Souza');
    expect(profile!.email).toBe('aluno@senai.br');
    expect(profile!.role).toBe('student');
    expect(profile!.status).toBe('approved');
    expect(profile!.createdAt).toBe('2026-10-01T10:00:00.000Z');
    expect(profile!.lastLoginAt).toBe('2026-12-20T08:00:00.000Z');
    expect(canAccessStudentClasses(profile)).toBe(true);
    expect(canAccessTeacherDashboard(profile)).toBe(false);
  });

  it('grants the teacher dashboard to an active DIMENSIO teacher', () => {
    const teacher = coerceDimensioUserProfile({
      uid: 't1',
      email: 'prof@senai.br',
      role: 'teacher',
      status: 'active',
      emailValidated: true,
    });
    expect(teacher!.role).toBe('teacher');
    expect(canAccessTeacherDashboard(teacher)).toBe(true);
    expect(canAccessStudentClasses(teacher)).toBe(false);
  });

  it('keeps a DIMENSIO student awaiting e-mail validation out of cloud features', () => {
    const awaiting = coerceDimensioUserProfile({
      uid: 'u2',
      email: 'novo@senai.br',
      role: 'user',
      status: 'active',
      emailValidated: false,
    });
    expect(awaiting!.status).toBe('pending');
    expect(canAccessStudentClasses(awaiting)).toBe(false);
  });

  it('builds signup documents restricted to keys accepted by DIMENSIO rules', () => {
    const normal = buildDimensioSignupDocument({
      uid: ' u3 ',
      name: '  João   Lima ',
      email: 'JOAO@x.com',
      registrationId: 'MAT-123',
      nowIso: '2027-02-01T00:00:00.000Z',
      openValidation: false,
    });
    expect(normal).toEqual({
      uid: 'u3',
      email: 'joao@x.com',
      displayName: 'João Lima',
      role: 'user',
      status: 'pending',
      emailValidated: false,
      createdAt: '2027-02-01T00:00:00.000Z',
      created_at: '2027-02-01T00:00:00.000Z',
      last_login: '2027-02-01T00:00:00.000Z',
      registrationId: 'MAT-123',
    });
    for (const key of Object.keys(normal)) {
      expect(DIMENSIO_SELF_CREATE_KEYS).toContain(key);
    }

    const open = buildDimensioSignupDocument({
      uid: 'u4',
      name: '',
      email: 'ana@x.com',
      openValidation: true,
    });
    expect(open.role).toBe('student');
    expect(open.status).toBe('active');
    expect(open.emailValidated).toBe(true);
    expect(open.displayName).toBe('ana');
  });

  it('mirrors the DIMENSIO open validation window and early closing', () => {
    expect(isDimensioOpenValidationActive(new Date('2026-12-22T12:00:00Z'), null)).toBe(true);
    expect(isDimensioOpenValidationActive(new Date('2027-01-13T00:00:00Z'), null)).toBe(false);
    expect(
      isDimensioOpenValidationActive(new Date('2026-12-22T12:00:00Z'), { openValidationClosed: true })
    ).toBe(false);
    // The rules hard cap wins even if the portal setting is extended
    expect(
      isDimensioOpenValidationActive(new Date('2027-03-01T00:00:00Z'), {
        openValidationUntil: '2027-12-31T23:59:59Z',
      })
    ).toBe(false);
  });

  it('translates admin patches to DIMENSIO vocabulary and clears e-mail validation on approval', () => {
    const patch = buildDimensioAdminPatch(
      { role: 'teacher', status: 'approved' },
      'Admin@Dimensio.br',
      '2026-12-22T10:00:00.000Z'
    );
    expect(patch).toEqual({
      role: 'teacher',
      status: 'active',
      statusUpdatedAt: '2026-12-22T10:00:00.000Z',
      statusUpdatedBy: 'admin@dimensio.br',
      approvedAt: '2026-12-22T10:00:00.000Z',
      emailValidated: true,
    });
    expect(buildDimensioAdminPatch({ status: 'suspended' }, 'a@b.c', 'X')).toEqual({
      status: 'suspended',
      statusUpdatedAt: 'X',
      statusUpdatedBy: 'a@b.c',
    });
  });
});
