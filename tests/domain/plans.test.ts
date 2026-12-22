import { describe, expect, it } from 'vitest';
import {
  buildExternalReference,
  buildMercadoPagoManifest,
  computeNewExpiration,
  DAY_MS,
  getPlanProduct,
  isSubscriptionActive,
  isValidPlanProductId,
  parseExternalReference,
  parseMercadoPagoSignatureHeader,
  SUBSCRIPTION_PLANS,
} from '@/domain/plans';
import { canAccessTrack } from '@/domain/tracks';

describe('Subscription Plans & Expiration Engine (Mercado Pago)', () => {
  it('defines the 3 required products with exact prices, durations, and plans', () => {
    expect(isValidPlanProductId('student_plus_semester')).toBe(true);
    expect(isValidPlanProductId('teacher_pro_monthly')).toBe(true);
    expect(isValidPlanProductId('teacher_pro_semester')).toBe(true);
    expect(isValidPlanProductId('invalid_plan')).toBe(false);

    expect(getPlanProduct('student_plus_semester')).toMatchObject({
      priceBrl: 19.9,
      durationDays: 180,
      targetRole: 'student',
      plan: 'student_plus',
    });
    expect(getPlanProduct('teacher_pro_monthly')).toMatchObject({
      priceBrl: 19.9,
      durationDays: 30,
      targetRole: 'teacher',
      plan: 'teacher_pro',
    });
    expect(getPlanProduct('teacher_pro_semester')).toMatchObject({
      priceBrl: 89.9,
      durationDays: 180,
      targetRole: 'teacher',
      plan: 'teacher_pro',
    });
    expect(Object.keys(SUBSCRIPTION_PLANS)).toHaveLength(3);
  });

  it('evaluates active, manual, free, and expired subscriptions accurately', () => {
    const nowMs = Date.parse('2026-12-22T12:00:00.000Z');

    expect(isSubscriptionActive(null, nowMs)).toBe(false);
    expect(isSubscriptionActive({ plan: 'free' }, nowMs)).toBe(false);
    // Manual grant without expiration date remains active
    expect(isSubscriptionActive({ plan: 'student_plus' }, nowMs)).toBe(true);
    // Future expiration is active
    expect(
      isSubscriptionActive(
        { plan: 'student_plus', planExpiresAt: '2027-06-20T12:00:00.000Z' },
        nowMs
      )
    ).toBe(true);
    // Expired subscription is blocked
    expect(
      isSubscriptionActive(
        { plan: 'student_plus', planExpiresAt: '2026-12-21T23:59:59.000Z' },
        nowMs
      )
    ).toBe(false);
    // Corrupted expiration string fails closed
    expect(
      isSubscriptionActive({ plan: 'teacher_pro', planExpiresAt: 'not-a-date' }, nowMs)
    ).toBe(false);

    // Track access reflects expiration date
    expect(
      canAccessTrack(
        { plan: 'student_plus', planExpiresAt: '2026-12-01T00:00:00.000Z' },
        'micrometria-precisao',
        nowMs
      )
    ).toBe(false);
    expect(
      canAccessTrack(
        { plan: 'student_plus', planExpiresAt: '2027-03-01T00:00:00.000Z' },
        'micrometria-precisao',
        nowMs
      )
    ).toBe(true);
  });

  it('computes cumulative renewal when renewing before expiration and fresh period when expired', () => {
    const nowMs = Date.parse('2026-12-22T00:00:00.000Z');

    // First purchase (no current expiration): now + 180 days
    const first = computeNewExpiration(null, 180, nowMs);
    expect(Date.parse(first)).toBe(nowMs + 180 * DAY_MS);

    // Renewal 10 days before expiration: adds 30 days on top of existing expiration (40 days total)
    const tenDaysLeft = new Date(nowMs + 10 * DAY_MS).toISOString();
    const renewed = computeNewExpiration(tenDaysLeft, 30, nowMs);
    expect(Date.parse(renewed)).toBe(nowMs + 40 * DAY_MS);

    // Renewal after expiration: starts fresh from nowMs (does not penalize expired gap)
    const expiredFiveDaysAgo = new Date(nowMs - 5 * DAY_MS).toISOString();
    const fresh = computeNewExpiration(expiredFiveDaysAgo, 30, nowMs);
    expect(Date.parse(fresh)).toBe(nowMs + 30 * DAY_MS);
  });

  it('encodes/parses external_reference and Mercado Pago x-signature headers safely', () => {
    const ref = buildExternalReference('uid-abc-123', 'student_plus_semester');
    expect(ref).toBe('uid-abc-123|student_plus_semester');
    expect(parseExternalReference(ref)).toEqual({
      uid: 'uid-abc-123',
      planId: 'student_plus_semester',
    });
    expect(parseExternalReference('uid-only')).toBeNull();
    expect(parseExternalReference('uid|fake_plan')).toBeNull();

    const parsedSig = parseMercadoPagoSignatureHeader('ts=1734864000,v1=ABCDEF0123456789');
    expect(parsedSig).toEqual({
      ts: '1734864000',
      v1: 'abcdef0123456789',
    });
    expect(parseMercadoPagoSignatureHeader('invalid-header')).toBeNull();
    expect(
      buildMercadoPagoManifest({
        dataId: '99887766',
        requestId: 'req-01',
        ts: '1734864000',
      })
    ).toBe('id:99887766;request-id:req-01;ts:1734864000;');
  });
});
