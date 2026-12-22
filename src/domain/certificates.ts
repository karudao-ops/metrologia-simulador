/**
 * Pure domain module for MetroLab Digital Verifiable Certificates (`ML-YYYY-XXXXXX`).
 * Zero React/DOM/Firebase dependencies — 100% unit-testable with Vitest.
 */

import {
  getLearningTrack,
  hashStringToUint32,
  isValidTrackId,
  TRACK_PASSING_SCORE,
  type TrackId,
} from './tracks';

export const METROLAB_PUBLIC_URL = 'https://metrologia-simulador-well.web.app';
export const CERTIFICATE_CODE_REGEX = /^ML-\d{4}-[0-9A-F]{6}$/;

export interface MetroLabCertificate {
  certCode: string;
  uid: string;
  studentName: string;
  registrationId: string;
  trackId: TrackId;
  trackTitle: string;
  workloadHours: number;
  averageScore: number;
  issuedAt: string;
  syllabus?: string[];
}

/**
 * Generate a short, deterministic, human-verifiable certificate code in the format `ML-YYYY-XXXXXX`.
 */
export function generateCertificateCode(input: {
  uid: string;
  trackId: TrackId;
  issuedAt?: string;
}): string {
  const date = input.issuedAt ? new Date(input.issuedAt) : new Date();
  const year = Number.isNaN(date.getTime()) ? new Date().getUTCFullYear() : date.getUTCFullYear();
  const h1 = hashStringToUint32(`ML:${year}:${input.uid.trim()}:${input.trackId}`);
  const h2 = hashStringToUint32(`DIMENSIO:${input.trackId}:${input.uid.trim()}:${year}`);
  const combined = ((h1 ^ (h2 >>> 8)) >>> 0) & 0xffffff;
  const hex = combined.toString(16).toUpperCase().padStart(6, '0');
  return `ML-${year}-${hex}`;
}

export function normalizeCertificateCode(raw: string): string {
  return raw.trim().toUpperCase();
}

export function isValidCertificateCode(code: string): boolean {
  return CERTIFICATE_CODE_REGEX.test(normalizeCertificateCode(code));
}

export function buildCertificateVerificationUrl(certCode: string): string {
  const clean = normalizeCertificateCode(certCode);
  return `${METROLAB_PUBLIC_URL}/?verifyCert=${encodeURIComponent(clean)}`;
}

/**
 * Construct a validated certificate payload ready for Firestore persistence at `certificates/{certCode}`.
 */
export function buildCertificateRecord(input: {
  uid: string;
  studentName: string;
  registrationId?: string;
  trackId: TrackId;
  averageScore: number;
  issuedAt?: string;
}): MetroLabCertificate {
  const roundedScore = Number(input.averageScore.toFixed(1));
  if (roundedScore < TRACK_PASSING_SCORE) {
    throw new Error(
      `Nota média insuficiente (${roundedScore}%). É necessário atingir no mínimo ${TRACK_PASSING_SCORE}% para emitir o certificado.`
    );
  }
  const uid = input.uid.trim();
  if (!uid) {
    throw new Error('Identificador de usuário inválido para emissão do certificado.');
  }

  const track = getLearningTrack(input.trackId);
  const issuedAt = input.issuedAt ?? new Date().toISOString();
  const certCode = generateCertificateCode({
    uid,
    trackId: track.id,
    issuedAt,
  });

  return {
    certCode,
    uid,
    studentName: input.studentName.trim() || 'Estudante DIMENSIO',
    registrationId: (input.registrationId ?? '').trim().slice(0, 32),
    trackId: track.id,
    trackTitle: track.title,
    workloadHours: track.workloadHours,
    averageScore: roundedScore,
    issuedAt,
    syllabus: [...track.instrumentsSummary],
  };
}

/**
 * Safely coerce a Firestore document snapshot into a validated MetroLabCertificate.
 */
export function coerceCertificateRecord(raw: unknown): MetroLabCertificate | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.certCode !== 'string' || !isValidCertificateCode(obj.certCode)) return null;
  if (typeof obj.uid !== 'string' || !obj.uid.trim()) return null;
  if (typeof obj.studentName !== 'string' || !obj.studentName.trim()) return null;
  if (!isValidTrackId(obj.trackId)) return null;
  if (typeof obj.averageScore !== 'number' || !Number.isFinite(obj.averageScore)) return null;

  const track = getLearningTrack(obj.trackId);
  const syllabus = Array.isArray(obj.syllabus)
    ? obj.syllabus.filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
    : [...track.instrumentsSummary];

  return {
    certCode: normalizeCertificateCode(obj.certCode),
    uid: obj.uid.trim(),
    studentName: obj.studentName.trim(),
    registrationId: typeof obj.registrationId === 'string' ? obj.registrationId.trim() : '',
    trackId: obj.trackId,
    trackTitle:
      typeof obj.trackTitle === 'string' && obj.trackTitle.trim()
        ? obj.trackTitle.trim()
        : track.title,
    workloadHours:
      typeof obj.workloadHours === 'number' && obj.workloadHours > 0
        ? obj.workloadHours
        : track.workloadHours,
    averageScore: Number(obj.averageScore.toFixed(1)),
    issuedAt:
      typeof obj.issuedAt === 'string' && obj.issuedAt.trim()
        ? obj.issuedAt
        : new Date().toISOString(),
    syllabus,
  };
}
