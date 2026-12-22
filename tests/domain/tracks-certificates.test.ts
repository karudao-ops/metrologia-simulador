import { describe, expect, it } from 'vitest';
import {
  buildCertificateRecord,
  buildCertificateVerificationUrl,
  CERTIFICATE_CODE_REGEX,
  coerceCertificateRecord,
  generateCertificateCode,
  isValidCertificateCode,
} from '@/domain/certificates';
import { generateQrMatrix, qrMatrixToSvgPath } from '@/domain/qrcode';
import {
  buildTrackStepExercises,
  canAccessTrack,
  computeTrackProgress,
  computeTrackStepSeed,
  evaluateTrackStepAttempt,
  isTrackEligibleForCertificate,
  LEARNING_TRACKS,
  TRACK_PASSING_SCORE,
  type CompletedTrackStep,
} from '@/domain/tracks';

describe('Learning Tracks (Trilhas de Aprendizagem)', () => {
  it('defines the 4 required technical tracks with expected step counts and catalog mapping', () => {
    expect(LEARNING_TRACKS.map((t) => t.id)).toEqual([
      'dimensional-basica',
      'micrometria-precisao',
      'controle-geometrico',
      'angular-nivelamento',
    ]);
    expect(LEARNING_TRACKS[0].isFree).toBe(true);
    expect(LEARNING_TRACKS[0].steps).toHaveLength(5);
    expect(LEARNING_TRACKS[1].steps).toHaveLength(5);
    expect(LEARNING_TRACKS[2].steps).toHaveLength(5);
    expect(LEARNING_TRACKS[3].steps).toHaveLength(4);
  });

  it('enforces Freemium access: free vs student_plus vs individual unlock vs teacher/admin', () => {
    expect(canAccessTrack(null, 'dimensional-basica')).toBe(true);
    expect(canAccessTrack({ plan: 'free' }, 'dimensional-basica')).toBe(true);
    expect(canAccessTrack({ plan: 'free' }, 'micrometria-precisao')).toBe(false);
    expect(canAccessTrack({ plan: 'free' }, 'controle-geometrico')).toBe(false);
    expect(canAccessTrack({ plan: 'free' }, 'angular-nivelamento')).toBe(false);

    // Student Plus unlocks all 4 tracks
    expect(canAccessTrack({ plan: 'student_plus' }, 'micrometria-precisao')).toBe(true);
    expect(canAccessTrack({ plan: 'student_plus' }, 'controle-geometrico')).toBe(true);
    expect(canAccessTrack({ plan: 'student_plus' }, 'angular-nivelamento')).toBe(true);

    // Individual unlock grants only that specific track
    expect(
      canAccessTrack({ plan: 'free', unlockedTrackIds: ['controle-geometrico'] }, 'controle-geometrico')
    ).toBe(true);
    expect(
      canAccessTrack({ plan: 'free', unlockedTrackIds: ['controle-geometrico'] }, 'angular-nivelamento')
    ).toBe(false);

    // Teachers & admins always have access
    expect(canAccessTrack({ plan: 'free', role: 'teacher' }, 'micrometria-precisao')).toBe(true);
    expect(canAccessTrack({ plan: 'free', role: 'admin' }, 'angular-nivelamento')).toBe(true);
  });

  it('generates deterministic per-student seeds and 5 valid exercises per step', () => {
    const s1 = computeTrackStepSeed('dimensional-basica', 1, 'student-A', 0);
    const s2 = computeTrackStepSeed('dimensional-basica', 1, 'student-A', 0);
    const sOther = computeTrackStepSeed('dimensional-basica', 1, 'student-B', 0);

    expect(s1).toBe(s2);
    expect(s1).not.toBe(sOther);

    const exA1 = buildTrackStepExercises('dimensional-basica', 0, 'student-A');
    const exA2 = buildTrackStepExercises('dimensional-basica', 0, 'student-A');
    const exB = buildTrackStepExercises('dimensional-basica', 0, 'student-B');

    expect(exA1).toHaveLength(5);
    expect(exA1.map((e) => e.expectedValue)).toEqual(exA2.map((e) => e.expectedValue));
    expect(exA1.map((e) => e.expectedValue)).not.toEqual(exB.map((e) => e.expectedValue));
    // Step 0 mixes steel-ruler-05 and tape-measure-1
    expect(exA1[0].variantId).toBe('steel-ruler-05');
    expect(exA1[1].variantId).toBe('tape-measure-1');
  });

  it('computes progressive unlock and requires >= 70% to pass steps and qualify for certificate', () => {
    const empty = computeTrackProgress('angular-nivelamento', []);
    expect(empty.percentComplete).toBe(0);
    expect(empty.steps[0].unlocked).toBe(true);
    expect(empty.steps[1].unlocked).toBe(false);
    expect(isTrackEligibleForCertificate(empty)).toBe(false);

    // 3/5 = 60% does NOT pass (< 70%) and does NOT unlock step 1
    const failedStep0 = evaluateTrackStepAttempt('angular-nivelamento', 0, 3, 5);
    expect(failedStep0.bestScore).toBe(60);
    expect(failedStep0.passed).toBe(false);
    const progAfterFail = computeTrackProgress('angular-nivelamento', [failedStep0]);
    expect(progAfterFail.passedCount).toBe(0);
    expect(progAfterFail.steps[1].unlocked).toBe(false);

    // 4/5 = 80% passes and unlocks step 1
    const passedAll: CompletedTrackStep[] = [0, 1, 2, 3].map((idx) =>
      evaluateTrackStepAttempt('angular-nivelamento', idx, 4, 5)
    );
    const full = computeTrackProgress('angular-nivelamento', passedAll);
    expect(full.isCompleted).toBe(true);
    expect(full.percentComplete).toBe(100);
    expect(full.averageScore).toBe(80);
    expect(isTrackEligibleForCertificate(full)).toBe(true);
  });
});

describe('Verifiable Digital Certificates & Native QR Code', () => {
  it('generates deterministic ML-YYYY-XXXXXX codes and verification URLs', () => {
    const c1 = generateCertificateCode({
      uid: 'uid-123',
      trackId: 'dimensional-basica',
      issuedAt: '2026-12-22T12:00:00.000Z',
    });
    const c2 = generateCertificateCode({
      uid: 'uid-123',
      trackId: 'dimensional-basica',
      issuedAt: '2026-12-22T18:30:00.000Z',
    });
    const cOther = generateCertificateCode({
      uid: 'uid-999',
      trackId: 'dimensional-basica',
      issuedAt: '2026-12-22T12:00:00.000Z',
    });

    expect(c1).toMatch(CERTIFICATE_CODE_REGEX);
    expect(c1).toBe(c2);
    expect(c1).not.toBe(cOther);
    expect(isValidCertificateCode(c1)).toBe(true);
    expect(isValidCertificateCode('INVALID-123')).toBe(false);
    expect(buildCertificateVerificationUrl(c1)).toBe(
      `https://metrologia-simulador-well.web.app/?verifyCert=${c1}`
    );
  });

  it('rejects certificate creation when averageScore < 70% and coerces valid records', () => {
    expect(() =>
      buildCertificateRecord({
        uid: 'uid-1',
        studentName: 'João Mecânico',
        trackId: 'dimensional-basica',
        averageScore: TRACK_PASSING_SCORE - 0.1,
      })
    ).toThrow(/Nota média insuficiente/);

    const cert = buildCertificateRecord({
      uid: 'uid-1',
      studentName: 'Maria Técnica',
      registrationId: 'MAT-2026-01',
      trackId: 'micrometria-precisao',
      averageScore: 88.5,
      issuedAt: '2026-12-22T10:00:00.000Z',
    });
    expect(cert.certCode).toMatch(/^ML-2026-[0-9A-F]{6}$/);
    expect(cert.workloadHours).toBe(10);
    expect(cert.averageScore).toBe(88.5);
    expect(cert.syllabus?.length).toBeGreaterThanOrEqual(4);

    const coerced = coerceCertificateRecord(cert);
    expect(coerced).toEqual(cert);
    expect(coerceCertificateRecord({ certCode: 'BAD' })).toBeNull();
  });

  it('generates a valid scannable QR Code matrix and SVG path for verification URLs', () => {
    const url = 'https://metrologia-simulador-well.web.app/?verifyCert=ML-2026-8F4A9C';
    const matrix = generateQrMatrix(url);
    expect(matrix.length).toBeGreaterThanOrEqual(33);
    expect(matrix.length).toBe(matrix[0].length);
    // Top-left 7x7 finder outer border must be dark
    expect(matrix[0][0]).toBe(true);
    expect(matrix[0][6]).toBe(true);
    expect(matrix[6][0]).toBe(true);
    expect(matrix[3][3]).toBe(true); // Finder center 3x3
    expect(matrix[1][1]).toBe(false); // Finder inner white ring

    const pathD = qrMatrixToSvgPath(matrix, 2);
    expect(pathD.length).toBeGreaterThan(200);
    expect(pathD.startsWith('M')).toBe(true);
  });
});
