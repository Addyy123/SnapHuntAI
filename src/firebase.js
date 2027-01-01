import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInAnonymously, signInWithPopup, signOut, updateProfile } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

// Guard: Firebase Auth pre-authorizes localhost, not 127.0.0.1
if (typeof window !== 'undefined' && window.location.hostname === '127.0.0.1') {
  const redirectUrl = new URL(window.location.href);
  redirectUrl.hostname = 'localhost';
  window.location.replace(redirectUrl.toString());
}

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export const OperationType = {
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write',
};

export function handleFirestoreError(error, operationType, path) {
  const u = auth.currentUser;
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: u?.uid ?? null,
      email: u?.email ?? null,
      emailVerified: u?.emailVerified ?? null,
      isAnonymous: u?.isAnonymous ?? null,
      tenantId: u?.tenantId ?? null,
      providerInfo:
        u?.providerData?.map((p) => ({
          providerId: p.providerId,
          email: p.email,
        })) || [],
    },
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function signInWithGoogle() {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const cred = await signInWithPopup(auth, provider);
  return cred.user;
}

export async function signInAsGuest(nickname = '') {
  const cred = await signInAnonymously(auth);
  const cleanName = String(nickname || '').trim().slice(0, 32) || `Guest_${cred.user.uid.slice(0, 4).toUpperCase()}`;
  await updateProfile(cred.user, { displayName: cleanName }).catch(() => {});
  return cred.user;
}

export async function signOutUser() {
  await signOut(auth);
}
