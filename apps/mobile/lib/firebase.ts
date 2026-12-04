/**
 * Firebase 초기화
 * EXPO_PUBLIC_FIREBASE_* 환경 변수가 없으면 null을 반환하여
 * 기존 mock 데이터로 fallback할 수 있게 합니다.
 */

import { initializeApp, type FirebaseApp, getApps } from "firebase/app";
import { connectAuthEmulator, getAuth, type Auth } from "firebase/auth";
import { connectFirestoreEmulator, getFirestore, type Firestore } from "firebase/firestore";
import Constants from "expo-constants";

export interface FirebaseConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
}

function getFirebaseConfig(): FirebaseConfig | null {
  const extra = Constants.expoConfig?.extra;
  const firebase = extra?.firebase as Partial<FirebaseConfig> | undefined;

  if (
    !firebase?.apiKey ||
    !firebase?.authDomain ||
    !firebase?.projectId ||
    !firebase?.appId
  ) {
    return null;
  }

  return {
    apiKey: firebase.apiKey,
    authDomain: firebase.authDomain,
    projectId: firebase.projectId,
    storageBucket: firebase.storageBucket ?? "",
    messagingSenderId: firebase.messagingSenderId ?? "",
    appId: firebase.appId,
  };
}

let firebaseApp: FirebaseApp | null = null;
let firebaseAuth: Auth | null = null;
let firebaseFirestore: Firestore | null = null;
let authEmulatorConnected = false;
let firestoreEmulatorConnected = false;

function shouldUseEmulator(): boolean {
  if (process.env.EXPO_PUBLIC_USE_FIREBASE_EMULATOR === "1") return true;
  const extra = Constants.expoConfig?.extra as { useFirebaseEmulator?: boolean } | undefined;
  return extra?.useFirebaseEmulator === true;
}

function emulatorHost(): string {
  if (typeof window !== "undefined" && window.location.hostname) {
    return window.location.hostname;
  }
  return "127.0.0.1";
}

export function initializeFirebase(): FirebaseApp | null {
  if (firebaseApp) return firebaseApp;

  const config = getFirebaseConfig();
  if (!config) {
    console.log("[Firebase] 설정이 없습니다. mock 모드로 동작합니다.");
    return null;
  }

  const apps = getApps();
  if (apps.length > 0) {
    firebaseApp = apps[0]!;
  } else {
    firebaseApp = initializeApp(config);
  }

  console.log("[Firebase] 초기화 완료:", config.projectId);
  return firebaseApp;
}

export function getFirebaseApp(): FirebaseApp | null {
  if (!firebaseApp) {
    return initializeFirebase();
  }
  return firebaseApp;
}

export function getFirebaseAuth(): Auth | null {
  const app = getFirebaseApp();
  if (!app) return null;

  if (!firebaseAuth) {
    firebaseAuth = getAuth(app);
    if (shouldUseEmulator() && !authEmulatorConnected) {
      connectAuthEmulator(firebaseAuth, `http://${emulatorHost()}:9099`, { disableWarnings: true });
      authEmulatorConnected = true;
      console.log("[Firebase] Auth 에뮬레이터 연결");
    }
  }
  return firebaseAuth;
}

export function getFirebaseFirestore(): Firestore | null {
  const app = getFirebaseApp();
  if (!app) return null;

  if (!firebaseFirestore) {
    firebaseFirestore = getFirestore(app);
    if (shouldUseEmulator() && !firestoreEmulatorConnected) {
      connectFirestoreEmulator(firebaseFirestore, emulatorHost(), 8080);
      firestoreEmulatorConnected = true;
      console.log("[Firebase] Firestore 에뮬레이터 연결");
    }
  }
  return firebaseFirestore;
}

export function isFirebaseEnabled(): boolean {
  return getFirebaseConfig() !== null;
}

export function getAuthLinkUrl(): string {
  const extra = Constants.expoConfig?.extra;
  return extra?.authLinkUrl || (typeof window !== "undefined" ? window.location.origin : "");
}
