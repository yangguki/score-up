/**
 * Firebase Auth 상태 관리
 * - Anonymous Auth: 앱 시작 시 자동 로그인
 * - Firebase가 설정되지 않으면 기존 로컬 계정으로 fallback
 */

import { create } from "zustand";
import type { User } from "firebase/auth";
import {
  isAuthEnabled,
  subscribeToAuthState,
  signInAnonymouslyIfNeeded,
  getStoredNickname,
  setStoredNickname,
} from "@/lib/firebase-auth";

interface AuthState {
  firebaseUser: User | null;
  firebaseInitialized: boolean;
  nickname: string | null;
  setFirebaseUser: (user: User | null) => void;
  setFirebaseInitialized: (initialized: boolean) => void;
  setNickname: (nickname: string) => void;
}

export const useAuthStore = create<AuthState>()((set) => ({
  firebaseUser: null,
  firebaseInitialized: false,
  nickname: null,
  setFirebaseUser: (user) => set({ firebaseUser: user }),
  setFirebaseInitialized: (initialized) => set({ firebaseInitialized: initialized }),
  setNickname: (nickname) => {
    setStoredNickname(nickname);
    set({ nickname });
  },
}));

let unsubscribe: (() => void) | null = null;
let initialized = false;

export async function initializeAuthListener() {
  if (initialized) return;
  initialized = true;

  if (!isAuthEnabled()) {
    useAuthStore.getState().setFirebaseInitialized(true);
    return;
  }

  const storedNickname = getStoredNickname();
  if (storedNickname) {
    useAuthStore.setState({ nickname: storedNickname });
  }

  unsubscribe = subscribeToAuthState(async (user) => {
    useAuthStore.getState().setFirebaseUser(user);
    useAuthStore.getState().setFirebaseInitialized(true);

    if (!user) {
      const result = await signInAnonymouslyIfNeeded();
      if (result.ok && result.user) {
        useAuthStore.getState().setFirebaseUser(result.user);
      }
    }
  });
}

export function cleanupAuthListener() {
  if (unsubscribe) {
    unsubscribe();
    unsubscribe = null;
  }
  initialized = false;
}

export function useIsFirebaseAuth(): boolean {
  const firebaseUser = useAuthStore((s) => s.firebaseUser);
  const firebaseInitialized = useAuthStore((s) => s.firebaseInitialized);
  return firebaseInitialized && firebaseUser !== null;
}

export function useCurrentUid(): string | null {
  const firebaseUser = useAuthStore((s) => s.firebaseUser);
  return firebaseUser?.uid ?? null;
}

export function useCurrentDisplayName(): string | null {
  const nickname = useAuthStore((s) => s.nickname);
  const firebaseUser = useAuthStore((s) => s.firebaseUser);
  return nickname ?? firebaseUser?.displayName ?? firebaseUser?.email ?? null;
}
