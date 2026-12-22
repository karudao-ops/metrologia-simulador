/**
 * Firebase Cloud Functions v2 — MetroLab × Mercado Pago (Checkout Pro + Webhook HMAC-SHA256).
 * Releases `student_plus` and `teacher_pro` automatically in Cloud Firestore via Admin SDK.
 */

import crypto from 'node:crypto';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { defineSecret } from 'firebase-functions/params';
import { HttpsError, onCall, onRequest } from 'firebase-functions/v2/https';
import * as logger from 'firebase-functions/logger';
import {
  buildExternalReference,
  buildMercadoPagoManifest,
  computeNewExpiration,
  isValidPlanProductId,
  parseExternalReference,
  parseMercadoPagoSignatureHeader,
  SUBSCRIPTION_PLANS,
} from './plans';

if (getApps().length === 0) {
  initializeApp();
}

const db = getFirestore();

const REGION = 'southamerica-east1';
const APP_BASE_URL = 'https://metrologia-simulador-well.web.app';

const MP_ACCESS_TOKEN = defineSecret('MP_ACCESS_TOKEN');
const MP_WEBHOOK_SECRET = defineSecret('MP_WEBHOOK_SECRET');

function getWebhookUrl(): string {
  const projectId = process.env.GCLOUD_PROJECT || process.env.GCP_PROJECT || 'desenho-tecnico-abnt-well';
  return `https://${REGION}-${projectId}.cloudfunctions.net/paymentWebhook`;
}

function verifyHmacSignature(input: {
  xSignature: string | undefined;
  xRequestId: string | undefined;
  dataId: string;
  secret: string;
}): boolean {
  const parsed = parseMercadoPagoSignatureHeader(input.xSignature);
  if (!parsed || !input.xRequestId || !input.dataId || !input.secret) {
    return false;
  }

  const manifest = buildMercadoPagoManifest({
    dataId: input.dataId,
    requestId: input.xRequestId,
    ts: parsed.ts,
  });

  const expected = crypto
    .createHmac('sha256', input.secret)
    .update(manifest)
    .digest('hex')
    .toLowerCase();

  const expectedBuf = Buffer.from(expected, 'utf8');
  const receivedBuf = Buffer.from(parsed.v1, 'utf8');
  if (expectedBuf.length !== receivedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, receivedBuf);
}

interface MercadoPagoPreferenceResponse {
  id: string;
  init_point: string;
  sandbox_init_point?: string;
}

interface MercadoPagoPaymentResponse {
  id: number | string;
  status: string;
  external_reference?: string;
  transaction_amount?: number;
  payment_method_id?: string;
  payment_type_id?: string;
}

/**
 * 1. `createCheckout` (`onCall` autenticado):
 * Valida sessão Firebase Auth + `planId`, cria preferência no Mercado Pago Checkout Pro
 * (Pix e Cartão) e retorna `{ initPoint, sandboxInitPoint, preferenceId }`.
 */
export const createCheckout = onCall(
  {
    region: REGION,
    secrets: [MP_ACCESS_TOKEN],
    cors: true,
  },
  async (request) => {
    if (!request.auth?.uid) {
      throw new HttpsError(
        'unauthenticated',
        'É necessário estar conectado com sua conta DIMENSIO para iniciar o pagamento.'
      );
    }

    const planId = request.data?.planId;
    if (!isValidPlanProductId(planId)) {
      throw new HttpsError('invalid-argument', 'Plano selecionado inválido.');
    }

    const plan = SUBSCRIPTION_PLANS[planId];
    const uid = request.auth.uid;
    const payerEmail =
      typeof request.auth.token.email === 'string' && request.auth.token.email.includes('@')
        ? request.auth.token.email
        : undefined;

    const accessToken = MP_ACCESS_TOKEN.value().trim();
    if (!accessToken) {
      throw new HttpsError(
        'failed-precondition',
        'Gateway de pagamento não configurado no servidor (MP_ACCESS_TOKEN ausente).'
      );
    }

    const preferencePayload = {
      items: [
        {
          id: plan.id,
          title: plan.title,
          description: plan.description,
          quantity: 1,
          currency_id: 'BRL',
          unit_price: plan.priceBrl,
        },
      ],
      ...(payerEmail ? { payer: { email: payerEmail } } : {}),
      external_reference: buildExternalReference(uid, plan.id),
      notification_url: getWebhookUrl(),
      back_urls: {
        success: `${APP_BASE_URL}/?payment=success&plan=${encodeURIComponent(plan.id)}`,
        pending: `${APP_BASE_URL}/?payment=pending&plan=${encodeURIComponent(plan.id)}`,
        failure: `${APP_BASE_URL}/?payment=failure&plan=${encodeURIComponent(plan.id)}`,
      },
      auto_return: 'approved',
      statement_descriptor: 'DIMENSIO METROLAB',
    };

    const mpRes = await fetch('https://api.mercadopago.com/checkout/preferences', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify(preferencePayload),
    });

    if (!mpRes.ok) {
      const errBody = await mpRes.text();
      logger.error('Mercado Pago preference creation failed', {
        status: mpRes.status,
        errBody,
        uid,
        planId,
      });
      throw new HttpsError(
        'internal',
        'Não foi possível criar o checkout no Mercado Pago. Tente novamente em instantes.'
      );
    }

    const pref = (await mpRes.json()) as MercadoPagoPreferenceResponse;
    return {
      preferenceId: pref.id,
      initPoint: pref.init_point,
      sandboxInitPoint: pref.sandbox_init_point ?? pref.init_point,
    };
  }
);

/**
 * 2. `paymentWebhook` (`onRequest`):
 * Valida assinatura HMAC-SHA256 (`x-signature`), consulta `GET /v1/payments/{id}` na API oficial
 * do Mercado Pago e, se `status === 'approved'`, aplica transação idempotente atualizando
 * `users/{uid}` e gravando o recibo imutável em `payments/{paymentId}`.
 */
export const paymentWebhook = onRequest(
  {
    region: REGION,
    secrets: [MP_ACCESS_TOKEN, MP_WEBHOOK_SECRET],
  },
  async (req, res) => {
    if (req.method !== 'POST' && req.method !== 'GET') {
      res.status(405).send('Method Not Allowed');
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const query = (req.query ?? {}) as Record<string, unknown>;
    const dataObj = (body.data ?? {}) as Record<string, unknown>;

    const eventType = String(body.type || query.type || body.topic || query.topic || '').toLowerCase();
    const rawPaymentId = String(
      dataObj.id || query['data.id'] || query.id || body.id || ''
    ).trim();

    const xSignature = req.header('x-signature');
    const xRequestId = req.header('x-request-id');

    const webhookSecret = MP_WEBHOOK_SECRET.value().trim();
    if (!webhookSecret) {
      logger.error('MP_WEBHOOK_SECRET not configured');
      res.status(500).send('Webhook secret not configured');
      return;
    }

    if (
      !verifyHmacSignature({
        xSignature,
        xRequestId,
        dataId: rawPaymentId,
        secret: webhookSecret,
      })
    ) {
      logger.warn('Rejected webhook with invalid HMAC signature', {
        rawPaymentId,
        eventType,
        hasSignature: Boolean(xSignature),
      });
      res.status(401).send('Invalid signature');
      return;
    }

    // Ignore non-payment notifications cleanly with 200 OK
    if (eventType !== 'payment' || !rawPaymentId) {
      res.status(200).json({ received: true, ignored: true });
      return;
    }

    const accessToken = MP_ACCESS_TOKEN.value().trim();
    const paymentRes = await fetch(
      `https://api.mercadopago.com/v1/payments/${encodeURIComponent(rawPaymentId)}`,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      }
    );

    if (!paymentRes.ok) {
      logger.error('Failed to fetch payment details from Mercado Pago', {
        paymentId: rawPaymentId,
        status: paymentRes.status,
      });
      // Return 200 to prevent infinite retries on deleted/invalid IDs while logging for audit
      res.status(200).json({ received: true, fetched: false });
      return;
    }

    const payment = (await paymentRes.json()) as MercadoPagoPaymentResponse;
    if (payment.status !== 'approved') {
      res.status(200).json({ received: true, status: payment.status });
      return;
    }

    const parsedRef = parseExternalReference(payment.external_reference);
    if (!parsedRef) {
      logger.warn('Approved payment missing valid external_reference', {
        paymentId: rawPaymentId,
        externalReference: payment.external_reference,
      });
      res.status(200).json({ received: true, processed: false });
      return;
    }

    const plan = SUBSCRIPTION_PLANS[parsedRef.planId];
    const paymentDocRef = db.collection('payments').doc(rawPaymentId);
    const userDocRef = db.collection('users').doc(parsedRef.uid);
    const nowIso = new Date().toISOString();

    let alreadyProcessed = false;

    await db.runTransaction(async (tx) => {
      const existingPayment = await tx.get(paymentDocRef);
      if (existingPayment.exists) {
        alreadyProcessed = true;
        return;
      }

      const userSnap = await tx.get(userDocRef);
      const userData = userSnap.exists ? (userSnap.data() as Record<string, unknown>) : {};
      const currentExpiresAt =
        typeof userData.planExpiresAt === 'string' ? userData.planExpiresAt : null;
      const nextExpiresAt = computeNewExpiration(currentExpiresAt, plan.durationDays);

      const userUpdate: Record<string, unknown> = {
        plan: plan.plan,
        planExpiresAt: nextExpiresAt,
        updatedAt: nowIso,
      };

      // If purchasing Professor Pro, also ensure teacher role & active status when not already admin
      if (plan.targetRole === 'teacher' && userData.role !== 'admin') {
        userUpdate.role = 'teacher';
        userUpdate.status = 'active';
        userUpdate.emailValidated = true;
      }

      tx.set(userDocRef, userUpdate, { merge: true });
      tx.set(paymentDocRef, {
        paymentId: rawPaymentId,
        uid: parsedRef.uid,
        planId: plan.id,
        plan: plan.plan,
        amount: payment.transaction_amount ?? plan.priceBrl,
        paymentMethod: payment.payment_method_id || payment.payment_type_id || 'mercadopago',
        status: 'approved',
        expiresAt: nextExpiresAt,
        processedAt: nowIso,
      });
    });

    logger.info('Payment webhook processed', {
      paymentId: rawPaymentId,
      uid: parsedRef.uid,
      planId: plan.id,
      alreadyProcessed,
    });

    res.status(200).json({ received: true, processed: !alreadyProcessed });
  }
);
