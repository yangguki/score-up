#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

export EXPO_PUBLIC_FIREBASE_API_KEY="${EXPO_PUBLIC_FIREBASE_API_KEY:-demo-api-key}"
export EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN="${EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN:-demo-score-up.firebaseapp.com}"
export EXPO_PUBLIC_FIREBASE_PROJECT_ID="${EXPO_PUBLIC_FIREBASE_PROJECT_ID:-demo-score-up}"
export EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET="${EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET:-demo-score-up.appspot.com}"
export EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID="${EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID:-000000000000}"
export EXPO_PUBLIC_FIREBASE_APP_ID="${EXPO_PUBLIC_FIREBASE_APP_ID:-1:000000000000:web:demo}"
export EXPO_PUBLIC_USE_FIREBASE_EMULATOR=1
export EXPO_NO_TELEMETRY=1
export CI=1

LOG=/tmp/score-up-firebase-emulator.log
rm -f "$LOG"

cleanup() {
  if [[ -n "${WEB_PID:-}" ]]; then
    kill "$WEB_PID" 2>/dev/null || true
  fi
  if [[ -n "${EMU_PID:-}" ]]; then
    pkill -P "$EMU_PID" 2>/dev/null || true
    kill "$EMU_PID" 2>/dev/null || true
  fi
  pkill -f cloud-firestore-emulator >/dev/null 2>&1 || true
}
trap cleanup EXIT INT TERM

pkill -f cloud-firestore-emulator >/dev/null 2>&1 || true
pkill -f "firebase emulators:start" >/dev/null 2>&1 || true
sleep 1

pnpm exec firebase emulators:start --only auth,firestore --project demo-score-up >"$LOG" 2>&1 &
EMU_PID=$!

for _ in $(seq 1 120); do
  if grep -q "All emulators ready" "$LOG"; then
    break
  fi
  if ! kill -0 "$EMU_PID" 2>/dev/null; then
    echo "Firebase emulator exited early" >&2
    cat "$LOG" >&2
    exit 1
  fi
  sleep 1
done

if ! grep -q "All emulators ready" "$LOG"; then
  echo "Firebase emulator did not become ready" >&2
  cat "$LOG" >&2
  exit 1
fi

pnpm --filter mobile exec expo start --web --port 8081 --host localhost &
WEB_PID=$!
wait "$WEB_PID"
