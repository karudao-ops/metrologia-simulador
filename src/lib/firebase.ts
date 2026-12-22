'use client';

import { getApp, getApps, initializeApp, type FirebaseApp, type FirebaseOptions } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type Auth,
  type User,
} from 'firebase/auth';
import {
  arrayUnion,
  collection,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
  type Firestore,
} from 'firebase/firestore';
import { getFunctions, httpsCallable, type Functions } from 'firebase/functions';
import {
  buildDimensioAdminPatch,
  buildDimensioSignupDocument,
  coerceDimensioUserProfile,
  isDimensioOpenValidationActive,
  mapFirebaseAuthError,
  type DimensioAuthSettingsSnapshot,
  type DimensioAccountStatus,
  type DimensioUserProfile,
  type DimensioUserRole,
} from '@/domain/auth';
import {
  coerceCertificateRecord,
  normalizeCertificateCode,
  type MetroLabCertificate,
} from '@/domain/certificates';
import type { PlanProductId } from '@/domain/plans';
import {
  createDimensioClassDraft,
  normalizeInviteCode,
  type DimensioClass,
  type MetrologyAssignment,
  type MetrologyAttempt,
} from '@/domain/classroom';

const firebaseConfig: FirebaseOptions = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

export function isFirebaseConfigured(): boolean {
  return Boolean(
    firebaseConfig.apiKey &&
      firebaseConfig.authDomain &&
      firebaseConfig.projectId &&
      firebaseConfig.appId
  );
}

let cachedApp: FirebaseApp | null = null;
let cachedAuth: Auth | null = null;
let cachedDb: Firestore | null = null;
let cachedFunctions: Functions | null = null;

export function getFirebaseServices(): {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
  functions: Functions;
} | null {
  if (typeof window === 'undefined' || !isFirebaseConfigured()) {
    return null;
  }
  if (!cachedApp) {
    cachedApp = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
    cachedAuth = getAuth(cachedApp);
    cachedDb = getFirestore(cachedApp);
    cachedFunctions = getFunctions(cachedApp, 'southamerica-east1');
  }
  return {
    app: cachedApp,
    auth: cachedAuth!,
    db: cachedDb!,
    functions: cachedFunctions!,
  };
}

function extractAuthErrorCode(err: unknown): string | undefined {
  if (err && typeof err === 'object' && 'code' in err) {
    return String((err as { code?: unknown }).code);
  }
  return undefined;
}

async function readDimensioAuthSettings(db: Firestore): Promise<DimensioAuthSettingsSnapshot | null> {
  try {
    const snap = await getDoc(doc(db, 'platformConfig', 'authSettings'));
    return snap.exists() ? (snap.data() as DimensioAuthSettingsSnapshot) : null;
  } catch {
    return null;
  }
}

/**
 * Fetch or bootstrap a user profile inside the shared DIMENSIO `users/{uid}` collection.
 * New accounts are written in DIMENSIO's native format (see `buildDimensioSignupDocument`):
 * `role: 'user'` + `status: 'pending'` awaiting manual approval, or already active students while
 * DIMENSIO's open validation window is on.
 */
export async function ensureUserProfile(
  firebaseUser: User,
  overrides?: { name?: string; registrationId?: string }
): Promise<DimensioUserProfile> {
  const services = getFirebaseServices();
  if (!services) {
    throw new Error('Firebase não configurado.');
  }

  const ref = doc(services.db, 'users', firebaseUser.uid);
  const snap = await getDoc(ref);

  if (snap.exists()) {
    const coerced = coerceDimensioUserProfile({
      uid: firebaseUser.uid,
      ...snap.data(),
    });
    if (coerced) {
      // Best-effort update of `last_login` (a self-update key allowed by DIMENSIO rules)
      try {
        await updateDoc(ref, { last_login: new Date().toISOString() });
      } catch {
        // Ignore if rules restrict updates for pending/suspended accounts
      }
      return coerced;
    }
  }

  const baseInput = {
    uid: firebaseUser.uid,
    name: overrides?.name || firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'Aluno',
    email: firebaseUser.email || '',
    registrationId: overrides?.registrationId,
  };
  const authSettings = await readDimensioAuthSettings(services.db);
  const openValidation = isDimensioOpenValidationActive(new Date(), authSettings);

  let payload = buildDimensioSignupDocument({ ...baseInput, openValidation });
  try {
    await setDoc(ref, payload);
  } catch (err) {
    // Client clock or cached settings may disagree with the rules window: retry with the other mode once.
    if (extractAuthErrorCode(err) !== 'permission-denied') throw err;
    payload = buildDimensioSignupDocument({ ...baseInput, openValidation: !openValidation });
    await setDoc(ref, payload);
  }

  const created = coerceDimensioUserProfile(payload);
  if (!created) {
    throw new Error('Perfil DIMENSIO inválido após o cadastro.');
  }
  return created;
}

export async function signInWithEmail(
  email: string,
  password: string
): Promise<DimensioUserProfile> {
  const services = getFirebaseServices();
  if (!services) {
    throw new Error('Firebase não configurado neste ambiente.');
  }
  try {
    const credential = await signInWithEmailAndPassword(
      services.auth,
      email.trim(),
      password
    );
    return await ensureUserProfile(credential.user);
  } catch (err) {
    throw new Error(mapFirebaseAuthError(extractAuthErrorCode(err)));
  }
}

export async function registerWithEmail(input: {
  name: string;
  email: string;
  password: string;
  registrationId?: string;
}): Promise<DimensioUserProfile> {
  const services = getFirebaseServices();
  if (!services) {
    throw new Error('Firebase não configurado neste ambiente.');
  }
  try {
    const credential = await createUserWithEmailAndPassword(
      services.auth,
      input.email.trim(),
      input.password
    );
    if (input.name.trim()) {
      await updateProfile(credential.user, { displayName: input.name.trim() });
    }
    return await ensureUserProfile(credential.user, {
      name: input.name,
      registrationId: input.registrationId,
    });
  } catch (err) {
    throw new Error(mapFirebaseAuthError(extractAuthErrorCode(err)));
  }
}

export async function signInWithGoogle(): Promise<DimensioUserProfile> {
  const services = getFirebaseServices();
  if (!services) {
    throw new Error('Firebase não configurado neste ambiente.');
  }
  try {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    const credential = await signInWithPopup(services.auth, provider);
    return await ensureUserProfile(credential.user);
  } catch (err) {
    throw new Error(mapFirebaseAuthError(extractAuthErrorCode(err)));
  }
}

export async function requestPasswordReset(email: string): Promise<void> {
  const services = getFirebaseServices();
  if (!services) {
    throw new Error('Firebase não configurado neste ambiente.');
  }
  try {
    await sendPasswordResetEmail(services.auth, email.trim());
  } catch (err) {
    throw new Error(mapFirebaseAuthError(extractAuthErrorCode(err)));
  }
}

export async function signOutDimensio(): Promise<void> {
  const services = getFirebaseServices();
  if (!services) return;
  await signOut(services.auth);
}

export function subscribeDimensioAuth(
  onChange: (profile: DimensioUserProfile | null, firebaseUser: User | null) => void
): () => void {
  const services = getFirebaseServices();
  if (!services) {
    onChange(null, null);
    return () => {};
  }

  let unsubProfile: (() => void) | null = null;

  const unsubAuth = onAuthStateChanged(services.auth, async (fbUser) => {
    if (unsubProfile) {
      unsubProfile();
      unsubProfile = null;
    }

    if (!fbUser) {
      onChange(null, null);
      return;
    }
    try {
      const profile = await ensureUserProfile(fbUser);
      onChange(profile, fbUser);

      // Real-time Firestore listener so plan upgrades from Mercado Pago webhook unlock immediately
      unsubProfile = onSnapshot(
        doc(services.db, 'users', fbUser.uid),
        (snap) => {
          if (!snap.exists()) return;
          const liveProfile = coerceDimensioUserProfile({
            uid: fbUser.uid,
            ...snap.data(),
          });
          if (liveProfile) {
            onChange(liveProfile, fbUser);
          }
        },
        () => {
          // Ignore transient snapshot errors; initial profile remains active
        }
      );
    } catch {
      onChange(null, fbUser);
    }
  });

  return () => {
    if (unsubProfile) unsubProfile();
    unsubAuth();
  };
}

// ==================== ADMIN USER MANAGEMENT ====================

export async function listAllDimensioUsers(): Promise<DimensioUserProfile[]> {
  const services = getFirebaseServices();
  if (!services) return [];
  const snap = await getDocs(collection(services.db, 'users'));
  const users: DimensioUserProfile[] = [];
  snap.forEach((docSnap) => {
    const coerced = coerceDimensioUserProfile({ uid: docSnap.id, ...docSnap.data() });
    if (coerced) users.push(coerced);
  });
  return users;
}

export async function updateDimensioUserAccess(
  uid: string,
  patch: { role?: DimensioUserRole; status?: DimensioAccountStatus; registrationId?: string }
): Promise<void> {
  const services = getFirebaseServices();
  if (!services) {
    throw new Error('Firebase não configurado.');
  }
  // Translate to DIMENSIO's stored vocabulary (approved → active) before writing
  const actorEmail = services.auth.currentUser?.email ?? '';
  await updateDoc(doc(services.db, 'users', uid), buildDimensioAdminPatch(patch, actorEmail));
}

// ==================== CLASSES, ASSIGNMENTS & ATTEMPTS ====================

export async function createCloudClass(input: {
  name: string;
  institution: string;
  teacherId: string;
}): Promise<DimensioClass> {
  const services = getFirebaseServices();
  if (!services) {
    throw new Error('Firebase não configurado.');
  }
  const ref = doc(collection(services.db, 'classes'));
  const draft = createDimensioClassDraft({
    id: ref.id,
    name: input.name,
    institution: input.institution,
    teacherId: input.teacherId,
    modules: ['metrology'],
  });
  await setDoc(ref, draft);
  return draft;
}

export async function listTeacherClasses(
  teacherId: string,
  isAdmin: boolean
): Promise<DimensioClass[]> {
  const services = getFirebaseServices();
  if (!services) return [];
  const baseRef = collection(services.db, 'classes');
  const q = isAdmin ? baseRef : query(baseRef, where('teacherId', '==', teacherId));
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ ...(d.data() as DimensioClass), id: d.id }));
}

export async function listStudentClasses(studentId: string): Promise<DimensioClass[]> {
  const services = getFirebaseServices();
  if (!services) return [];
  const q = query(
    collection(services.db, 'classes'),
    where('studentIds', 'array-contains', studentId)
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ ...(d.data() as DimensioClass), id: d.id }));
}

export async function joinClassByInviteCode(
  inviteCode: string,
  studentId: string
): Promise<DimensioClass> {
  const services = getFirebaseServices();
  if (!services) {
    throw new Error('Firebase não configurado.');
  }
  const normalized = normalizeInviteCode(inviteCode);
  if (!normalized) {
    throw new Error('Informe um código de convite válido.');
  }

  const q = query(
    collection(services.db, 'classes'),
    where('inviteCode', '==', normalized),
    where('active', '==', true)
  );
  const snap = await getDocs(q);
  if (snap.empty) {
    throw new Error(`Nenhuma turma ativa encontrada para o código ${normalized}.`);
  }

  const targetDoc = snap.docs[0];
  const classData = { ...(targetDoc.data() as DimensioClass), id: targetDoc.id };

  if (!classData.studentIds.includes(studentId)) {
    await updateDoc(targetDoc.ref, {
      studentIds: arrayUnion(studentId),
    });
    classData.studentIds = [...classData.studentIds, studentId];
  }

  return classData;
}

export async function createCloudAssignment(
  input: Omit<MetrologyAssignment, 'id' | 'module' | 'createdAt'>
): Promise<MetrologyAssignment> {
  const services = getFirebaseServices();
  if (!services) {
    throw new Error('Firebase não configurado.');
  }
  const ref = doc(collection(services.db, 'assignments'));
  const assignment: MetrologyAssignment = {
    ...input,
    id: ref.id,
    module: 'metrology',
    createdAt: new Date().toISOString(),
  };
  await setDoc(ref, assignment);
  return assignment;
}

export async function getCloudAssignmentById(
  assignmentId: string
): Promise<MetrologyAssignment | null> {
  const services = getFirebaseServices();
  if (!services || !assignmentId.trim()) return null;
  const snap = await getDoc(doc(services.db, 'assignments', assignmentId.trim()));
  if (!snap.exists()) return null;
  return { ...(snap.data() as MetrologyAssignment), id: snap.id };
}

export async function listAssignmentsForClass(
  classId: string
): Promise<MetrologyAssignment[]> {
  const services = getFirebaseServices();
  if (!services) return [];
  const q = query(
    collection(services.db, 'assignments'),
    where('classId', '==', classId),
    where('module', '==', 'metrology')
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ ...(d.data() as MetrologyAssignment), id: d.id }));
}

export async function submitCloudAttempt(
  input: Omit<MetrologyAttempt, 'id' | 'module'>
): Promise<MetrologyAttempt> {
  const services = getFirebaseServices();
  if (!services) {
    throw new Error('Firebase não configurado.');
  }
  const ref = doc(collection(services.db, 'attempts'));
  const attempt: MetrologyAttempt = {
    ...input,
    id: ref.id,
    module: 'metrology',
  };
  await setDoc(ref, attempt);
  return attempt;
}

export async function listClassAttempts(classId: string): Promise<MetrologyAttempt[]> {
  const services = getFirebaseServices();
  if (!services) return [];
  const q = query(
    collection(services.db, 'attempts'),
    where('classId', '==', classId),
    where('module', '==', 'metrology')
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ ...(d.data() as MetrologyAttempt), id: d.id }));
}

// ==================== VERIFIABLE CERTIFICATES ====================

export async function issueCloudCertificate(
  certificate: MetroLabCertificate
): Promise<MetroLabCertificate> {
  const services = getFirebaseServices();
  if (!services) {
    throw new Error('Firebase não configurado.');
  }
  const code = normalizeCertificateCode(certificate.certCode);
  const ref = doc(services.db, 'certificates', code);
  const existing = await getDoc(ref);
  if (existing.exists()) {
    const coerced = coerceCertificateRecord({ certCode: existing.id, ...existing.data() });
    if (coerced) return coerced;
  }

  const payload: MetroLabCertificate = {
    ...certificate,
    certCode: code,
  };
  await setDoc(ref, payload);
  return payload;
}

export async function getCloudCertificateByCode(
  certCode: string
): Promise<MetroLabCertificate | null> {
  const services = getFirebaseServices();
  const clean = normalizeCertificateCode(certCode);
  if (!services || !clean) return null;
  const snap = await getDoc(doc(services.db, 'certificates', clean));
  if (!snap.exists()) return null;
  return coerceCertificateRecord({ certCode: snap.id, ...snap.data() });
}

export async function listUserCertificates(uid: string): Promise<MetroLabCertificate[]> {
  const services = getFirebaseServices();
  if (!services || !uid.trim()) return [];
  const q = query(collection(services.db, 'certificates'), where('uid', '==', uid.trim()));
  const snap = await getDocs(q);
  const out: MetroLabCertificate[] = [];
  snap.forEach((d) => {
    const coerced = coerceCertificateRecord({ certCode: d.id, ...d.data() });
    if (coerced) out.push(coerced);
  });
  return out;
}

// ==================== MERCADO PAGO CHECKOUT (CLOUD FUNCTIONS V2) ====================

export interface CheckoutPreferenceResult {
  preferenceId: string;
  initPoint: string;
  sandboxInitPoint: string;
}

export async function createMercadoPagoCheckout(
  planId: PlanProductId
): Promise<CheckoutPreferenceResult> {
  const services = getFirebaseServices();
  if (!services) {
    throw new Error('Firebase não configurado neste ambiente.');
  }
  const callable = httpsCallable<{ planId: PlanProductId }, CheckoutPreferenceResult>(
    services.functions,
    'createCheckout'
  );
  const response = await callable({ planId });
  return response.data;
}

export async function listStudentAttempts(studentId: string): Promise<MetrologyAttempt[]> {
  const services = getFirebaseServices();
  if (!services) return [];
  const q = query(
    collection(services.db, 'attempts'),
    where('studentId', '==', studentId),
    where('module', '==', 'metrology')
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ ...(d.data() as MetrologyAttempt), id: d.id }));
}
