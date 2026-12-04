/**
 * Firebase Auth 이메일 링크 로그인
 * web PWA에서 동작하도록 구현
 */

import {
  sendSignInLinkToEmail,
  isSignInWithEmailLink,
  signInWithEmailLink,
  signOut as firebaseSignOut,
  onAuthStateChanged,
  type User,
  type ActionCodeSettings,
} from "firebase/auth";
import { getFirebaseAuth, getAuthLinkUrl, isFirebaseEnabled } from "./firebase";

const EMAIL_STORAGE_KEY = "scoreup_email_for_signin";

export function isAuthEnabled(): boolean {
  return isFirebaseEnabled() && getFirebaseAuth() !== null;
}

export async function sendEmailLink(email: string): Promise<{ ok: boolean; error?: string }> {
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
