/**
 * Firebase Auth
 * - Anonymous Auth: 앱 시작 시 자동 로그인 (기본)
 * - Email Link: 플래그로 숨김, 나중에 linkWithCredential로 연결 가능
 */

import {
  signInAnonymously,
  sendSignInLinkToEmail,
  isSignInWithEmailLink,
  signInWithEmailLink,
  linkWithCredential,
  EmailAuthProvider,
  signOut as firebaseSignOut,
  onAuthStateChanged,
  type User,
  type ActionCodeSettings,
} from "firebase/auth";
import { getFirebaseAuth, getAuthLinkUrl, isFirebaseEnabled } from "./firebase";

const EMAIL_STORAGE_KEY = "scoreup_email_for_signin";
const NICKNAME_STORAGE_KEY = "scoreup_nickname";

export const EMAIL_LINK_ENABLED = false;

export function isAuthEnabled(): boolean {
  return isFirebaseEnabled() && getFirebaseAuth() !== null;
}

export async function signInAnonymouslyIfNeeded(): Promise<{ ok: boolean; user?: User; error?: string }> {
  const auth = getFirebaseAuth();
  if (!auth) {
    return { ok: false, error: "Firebase가 설정되지 않았습니다." };
  }

  if (auth.currentUser) {
    return { ok: true, user: auth.currentUser };
  }

  try {
    const result = await signInAnonymously(auth);
    console.log("[Auth] Anonymous 로그인 완료:", result.user.uid);
    return { ok: true, user: result.user };
  } catch (err) {
    console.error("[Auth] Anonymous 로그인 실패:", err);
    const message = err instanceof Error ? err.message : "로그인에 실패했습니다.";
    return { ok: false, error: message };
  }
}

export async function sendEmailLink(email: string): Promise<{ ok: boolean; error?: string }> {
  if (!EMAIL_LINK_ENABLED) {
    return { ok: false, error: "이메일 로그인은 비활성화되어 있습니다." };
  }

  const auth = getFirebaseAuth();
  if (!auth) {
    return { ok: false, error: "Firebase가 설정되지 않았습니다." };
  }

  const linkUrl = getAuthLinkUrl();
  if (!linkUrl) {
    return { ok: false, error: "인증 링크 URL이 설정되지 않았습니다." };
  }

  const actionCodeSettings: ActionCodeSettings = {
    url: `${linkUrl}/auth/callback`,
    handleCodeInApp: true,
  };

  try {
    await sendSignInLinkToEmail(auth, email, actionCodeSettings);
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.setItem(EMAIL_STORAGE_KEY, email);
    }
    return { ok: true };
  } catch (err) {
    console.error("[Auth] 이메일 링크 전송 실패:", err);
    const message = err instanceof Error ? err.message : "이메일 링크 전송에 실패했습니다.";
    return { ok: false, error: message };
  }
}

export async function completeEmailSignIn(url?: string): Promise<{ ok: boolean; user?: User; error?: string }> {
  if (!EMAIL_LINK_ENABLED) {
    return { ok: false, error: "이메일 로그인은 비활성화되어 있습니다." };
  }

  const auth = getFirebaseAuth();
  if (!auth) {
    return { ok: false, error: "Firebase가 설정되지 않았습니다." };
  }

  const currentUrl = url || (typeof window !== "undefined" ? window.location.href : "");
  if (!isSignInWithEmailLink(auth, currentUrl)) {
    return { ok: false, error: "유효한 로그인 링크가 아닙니다." };
  }

  let email: string | null = null;
  if (typeof window !== "undefined" && window.localStorage) {
    email = window.localStorage.getItem(EMAIL_STORAGE_KEY);
  }

  if (!email) {
    return { ok: false, error: "이메일을 찾을 수 없습니다. 다시 로그인해 주세요." };
  }

  try {
    if (auth.currentUser?.isAnonymous) {
      const credential = EmailAuthProvider.credentialWithLink(email, currentUrl);
      const result = await linkWithCredential(auth.currentUser, credential);
      if (typeof window !== "undefined" && window.localStorage) {
        window.localStorage.removeItem(EMAIL_STORAGE_KEY);
      }
      return { ok: true, user: result.user };
    }

    const result = await signInWithEmailLink(auth, email, currentUrl);
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.removeItem(EMAIL_STORAGE_KEY);
    }
    return { ok: true, user: result.user };
  } catch (err) {
    console.error("[Auth] 이메일 로그인 완료 실패:", err);
    const message = err instanceof Error ? err.message : "로그인에 실패했습니다.";
    return { ok: false, error: message };
  }
}

export async function signOut(): Promise<{ ok: boolean; error?: string }> {
  const auth = getFirebaseAuth();
  if (!auth) {
    return { ok: true };
  }

  try {
    await firebaseSignOut(auth);
    return { ok: true };
  } catch (err) {
    console.error("[Auth] 로그아웃 실패:", err);
    const message = err instanceof Error ? err.message : "로그아웃에 실패했습니다.";
    return { ok: false, error: message };
  }
}

export function getCurrentUser(): User | null {
  const auth = getFirebaseAuth();
  return auth?.currentUser ?? null;
}

export function subscribeToAuthState(callback: (user: User | null) => void): () => void {
  const auth = getFirebaseAuth();
  if (!auth) {
    callback(null);
    return () => {};
  }

  return onAuthStateChanged(auth, callback);
}

export function isEmailLinkCallback(url?: string): boolean {
  if (!EMAIL_LINK_ENABLED) return false;

  const auth = getFirebaseAuth();
  if (!auth) return false;

  const currentUrl = url || (typeof window !== "undefined" ? window.location.href : "");
  return isSignInWithEmailLink(auth, currentUrl);
}

export function getStoredEmail(): string | null {
  if (typeof window !== "undefined" && window.localStorage) {
    return window.localStorage.getItem(EMAIL_STORAGE_KEY);
  }
  return null;
}

export function setStoredEmail(email: string): void {
  if (typeof window !== "undefined" && window.localStorage) {
    window.localStorage.setItem(EMAIL_STORAGE_KEY, email);
  }
}

export function getStoredNickname(): string | null {
  if (typeof window !== "undefined" && window.localStorage) {
    return window.localStorage.getItem(NICKNAME_STORAGE_KEY);
  }
  return null;
}

export function setStoredNickname(nickname: string): void {
  if (typeof window !== "undefined" && window.localStorage) {
    window.localStorage.setItem(NICKNAME_STORAGE_KEY, nickname);
  }
}
