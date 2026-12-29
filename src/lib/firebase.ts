import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export interface FriendlyFirebaseError {
  message: string;
  ignore?: boolean;
  isPermissionDenied?: boolean;
  code?: string;
}

export function formatFirebaseError(error: unknown): FriendlyFirebaseError {
  const rawCode =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';
  const rawMessage = error instanceof Error ? error.message : String(error || '');

  // Handle JSON-serialized FirestoreErrorInfo thrown by handleFirestoreError
  if (rawMessage.startsWith('{')) {
    try {
      const parsed = JSON.parse(rawMessage) as Partial<FirestoreErrorInfo>;
      if (parsed && typeof parsed.error === 'string') {
        const inner = parsed.error;
        const lower = inner.toLowerCase();
        if (lower.includes('quota exceeded')) {
          const isFreeDailyMetric = inner.includes('Free daily');
          const link = isFreeDailyMetric
            ? ` https://console.firebase.google.com/project/${firebaseConfig.projectId}/firestore/databases/${firebaseConfig.firestoreDatabaseId}/data?openUpgradeDialog=true`
            : '';
          return {
            message: `Cloud database daily quota exceeded. Quota resets daily at midnight Pacific.${link ? ` Upgrade or view usage at:${link}` : ''}`,
            code: 'resource-exhausted',
          };
        }
        if (lower.includes('missing or insufficient permissions') || lower.includes('permission-denied')) {
          if (parsed.authInfo?.emailVerified === false) {
            return {
              message:
                'Your signed-in account email is not verified. Please verify your Google email address and sign in again to access saved cloud data.',
              isPermissionDenied: true,
              code: 'permission-denied',
            };
          }
          const target = parsed.path ? ` (${parsed.operationType || 'read'} on ${parsed.path})` : '';
          return {
            message: `Could not access your saved cloud workspace${target}. Please sign out and sign in again to refresh your session.`,
            isPermissionDenied: true,
            code: 'permission-denied',
          };
        }
        if (lower.includes('offline') || lower.includes('unavailable')) {
          return {
            message: 'Unable to reach the cloud database right now. Check your internet connection and click Retry.',
            code: 'unavailable',
          };
        }
        return {
          message: `${inner}${parsed.path ? ` (${parsed.path})` : ''}`,
          code: rawCode || undefined,
        };
      }
    } catch {
      // Fall through to standard message handling
    }
  }

  const host = typeof window !== 'undefined' ? window.location.hostname : '';
  const code =
    rawCode ||
    (rawMessage.match(/\((auth\/[a-z0-9-]+)\)/i)?.[1] ?? '');

  switch (code) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return { message: '', ignore: true, code };
    case 'auth/popup-blocked':
      return {
        message: 'Sign-in popup was blocked by your browser. Allow popups for this site and click "Sign in with Google" again.',
        code,
      };
    case 'auth/unauthorized-domain':
      return {
        message: `Sign-in domain "${host}" is not authorized in Firebase Authentication. Add "${host}" under Firebase Console → Authentication → Settings → Authorized domains.`,
        code,
      };
    case 'auth/operation-not-allowed':
      return {
        message: 'Google Sign-In is not enabled for this Firebase project. Enable the Google provider under Firebase Console → Authentication → Sign-in method.',
        code,
      };
    case 'auth/configuration-not-found':
      return {
        message: 'Firebase Authentication is not fully configured for this project yet. Check Authentication settings in the Firebase Console.',
        code,
      };
    case 'auth/invalid-api-key':
      return {
        message: 'The Firebase API key for this app is invalid or restricted. Check API key restrictions in Google Cloud Console.',
        code,
      };
    case 'auth/network-request-failed':
      return {
        message: 'Network error during Google Sign-In. Check your connection (or disable ad/tracker blockers blocking Google Auth) and try again.',
        code,
      };
    case 'auth/web-storage-unsupported':
      return {
        message: 'Your browser is blocking storage/cookies required for Google Sign-In inside this frame. Enable third-party cookies or open the app in a new tab.',
        code,
      };
    case 'auth/too-many-requests':
      return {
        message: 'Too many sign-in attempts in a short time. Please wait a minute and try again.',
        code,
      };
    case 'auth/user-disabled':
      return {
        message: 'This Google account has been disabled for this application.',
        code,
      };
    case 'auth/internal-error':
      return {
        message: 'Google Sign-In encountered an unexpected browser or frame error. Try allowing popups/cookies or open the app in a new browser tab.',
        code,
      };
    default:
      if (rawMessage.toLowerCase().includes('permission-denied') || rawMessage.toLowerCase().includes('missing or insufficient permissions')) {
        return {
          message: 'Could not access your saved cloud workspace. Please sign out and sign in again to refresh your session.',
          isPermissionDenied: true,
          code: code || 'permission-denied',
        };
      }
      return {
        message: rawMessage || 'Google Sign-In failed. Please try again.',
        code: code || undefined,
      };
  }
}

let connectionTested = false;
export async function testConnection(): Promise<void> {
  if (connectionTested) return;
  connectionTested = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration: client is offline.');
    }
  }
}
