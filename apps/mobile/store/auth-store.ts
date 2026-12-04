/**
 * Firebase Auth 상태 관리
 * Firebase가 설정되지 않으면 기존 로컬 계정으로 fallback
 */

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { User } from "firebase/auth";
import { createAppPersistStorage } from "./persist";
import { isAuthEnabled, subscribeToAuthState } from "@/lib/firebase-auth";

interface AuthState {
  firebaseUser: User | null;
  firebaseInitialized: boolean;
  setFirebaseUser: (user: User | null) => void;
  setFirebaseInitialized: (initialized: boolean) => void;
}

export const useAuthStore = create<AuthState>()((set) => ({
  firebaseUser: null,
  firebaseInitialized: false,
  setFirebaseUser: (user) => set({ firebaseUser: user }),
  setFirebaseInitialized: (initialized) => set({ firebaseInitialized: initialized }),
}));

let unsubscribe: (() => void) | null = null;

export function initializeAuthListener() {
  if (unsubscribe) return;

  if (!isAuthEnabled()) {
    useAuthStore.getState().setFirebaseInitialized(true);
    return;
  }

  unsubscribe = subscribeToAuthState((user) => {
    useAuthStore.getState().setFirebaseUser(user);
    useAuthStore.getState().setFirebaseInitialized(true);
  });
}

export function cleanupAuthListener() {
  if (unsubscribe) {
    unsubscribe();
    unsubscribe = null;
  }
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
  const firebaseUser = useAuthStore((s) => s.firebaseUser);
  return firebaseUser?.displayName ?? firebaseUser?.email ?? null;
}
