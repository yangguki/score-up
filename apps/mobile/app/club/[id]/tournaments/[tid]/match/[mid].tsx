import { useEffect, useState, useCallback } from "react";
import { useLocalSearchParams, router } from "expo-router";
import { View, ActivityIndicator, Pressable, StyleSheet } from "react-native";
import { type FirebaseBracketMatch, type FirebaseTournament } from "@score-up/domain";
import { Btn, H, P, Screen } from "@/components/ui";
import { confirmAction } from "@/lib/confirm";
import { useAuthStore } from "@/store/auth-store";
import { isAuthEnabled } from "@/lib/firebase-auth";
import {
  isFirestoreEnabled,
  subscribeToBracketMatch,
  updateMatchScore,
  undoMatchScore,
  completeSet,
  completeMatch,
} from "@/lib/firestore";
import { getFirebaseFirestore } from "@/lib/firebase";
import { doc, getDoc } from "firebase/firestore";
import { colors, space } from "@/theme/tokens";

export default function MatchScoringScreen() {
  const { id, tid, mid } = useLocalSearchParams<{ id: string; tid: string; mid: string }>();
  const firebaseInitialized = useAuthStore((s) => s.firebaseInitialized);

  const [tournament, setTournament] = useState<FirebaseTournament | null>(null);
  const [match, setMatch] = useState<FirebaseBracketMatch | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const isFirebase = isAuthEnabled() && isFirestoreEnabled();

  useEffect(() => {
    if (!isFirebase || !firebaseInitialized || !mid || !tid) {
      setLoading(false);
      return;
    }

    const db = getFirebaseFirestore();
    if (!db) {
      setLoading(false);
      return;
    }

    const loadTournament = async () => {
      try {
        const snap = await getDoc(doc(db, "tournaments", tid));
        if (snap.exists()) {
          setTournament(snap.data() as FirebaseTournament);
        }
      } catch (err) {
        console.error("[Tournament] 조회 실패:", err);
      }
    };

    loadTournament();

    const unsubscribe = subscribeToBracketMatch(mid, (m) => {
      setMatch(m);
      setLoading(false);
    });

    return unsubscribe;
  }, [isFirebase, firebaseInitialized, mid, tid]);

  const handleScore = useCallback(
    async (side: 1 | 2) => {
      if (!mid) return;
      setError("");
      const result = await updateMatchScore(mid, side);
      if (!result.ok) {
        setError(result.error || "점수 업데이트에 실패했습니다.");
      }
    },
    [mid]
  );

  const handleUndo = useCallback(
    async (side: 1 | 2) => {
      if (!mid) return;
      setError("");
      const result = await undoMatchScore(mid, side);
      if (!result.ok) {
        setError(result.error || "점수 취소에 실패했습니다.");
      }
    },
    [mid]
  );

  const handleCompleteSet = useCallback(
    async (winnerSide: 1 | 2) => {
      if (!mid) return;
      confirmAction("세트 완료", `${winnerSide === 1 ? match?.participant1Name : match?.participant2Name}가 이 세트를 이겼습니까?`, async () => {
        const result = await completeSet(mid, winnerSide);
        if (!result.ok) {
          setError(result.error || "세트 완료에 실패했습니다.");
        }
      });
    },
    [mid, match]
  );

  const handleCompleteMatch = useCallback(
    async (winnerId: string, winnerName: string) => {
      if (!mid) return;
      confirmAction("경기 완료", `${winnerName}가 경기에서 이겼습니까?`, async () => {
        const result = await completeMatch(mid, winnerId);
        if (result.ok) {
          router.back();
        } else {
          setError(result.error || "경기 완료에 실패했습니다.");
        }
      });
    },
    [mid]
  );

  if (!firebaseInitialized || loading) {
    return (
      <Screen>
        <View style={{ flex: 1, justifyContent: "center", alignItems: "center" }}>
          <ActivityIndicator color={colors.primary} />
        </View>
      </Screen>
    );
  }

  if (!match) {
    return (
      <Screen>
        <View style={{ padding: space.lg }}>
          <P>경기를 찾을 수 없습니다.</P>
        </View>
      </Screen>
    );
  }

  if (match.status === "completed") {
    return (
      <Screen>
        <View style={{ flex: 1, padding: space.lg, justifyContent: "center", alignItems: "center", gap: space.md }}>
          <H>경기 완료</H>
          <P style={{ fontSize: 48, fontWeight: "700" }}>
            {match.sets1} - {match.sets2}
          </P>
          <P muted>
            {match.participant1Name} vs {match.participant2Name}
          </P>
          <Btn label="돌아가기" onPress={() => router.back()} />
        </View>
      </Screen>
    );
  }

  const targetPoints = tournament?.targetPoints || 21;
  const setsToWin = tournament?.setsToWin || 1;

  const canCompleteSet1 = match.score1 >= targetPoints && match.score1 - match.score2 >= 2;
  const canCompleteSet2 = match.score2 >= targetPoints && match.score2 - match.score1 >= 2;
  const canCompleteMatch1 = match.sets1 + 1 >= setsToWin && canCompleteSet1;
  const canCompleteMatch2 = match.sets2 + 1 >= setsToWin && canCompleteSet2;

  return (
    <Screen>
      <View style={styles.container}>
        {error ? (
          <View style={styles.errorBar}>
            <P style={{ color: colors.danger }}>{error}</P>
          </View>
        ) : null}

        <View style={styles.header}>
          <P muted>
            세트 {match.currentSet} · 목표 {targetPoints}점 · {setsToWin} 세트 선승
          </P>
          {match.sets1 > 0 || match.sets2 > 0 ? (
            <H style={{ marginTop: 4 }}>
              세트 {match.sets1} - {match.sets2}
            </H>
          ) : null}
        </View>

        <View style={styles.scoreContainer}>
          <Pressable style={styles.scoreBox} onPress={() => handleScore(1)}>
            <P style={styles.playerName}>{match.participant1Name}</P>
            <H style={styles.score}>{match.score1}</H>
            <Btn label="-1" variant="ghost" onPress={() => handleUndo(1)} style={styles.undoBtn} />
          </Pressable>

          <View style={styles.divider}>
            <P style={styles.vs}>VS</P>
          </View>

          <Pressable style={styles.scoreBox} onPress={() => handleScore(2)}>
            <P style={styles.playerName}>{match.participant2Name}</P>
            <H style={styles.score}>{match.score2}</H>
            <Btn label="-1" variant="ghost" onPress={() => handleUndo(2)} style={styles.undoBtn} />
          </Pressable>
        </View>

        <View style={styles.actions}>
          {canCompleteMatch1 && match.participant1Id ? (
            <Btn
              label={`${match.participant1Name} 경기 승리`}
              onPress={() => handleCompleteMatch(match.participant1Id!, match.participant1Name)}
            />
          ) : canCompleteSet1 ? (
            <Btn label={`${match.participant1Name} 세트 승리`} onPress={() => handleCompleteSet(1)} />
          ) : null}

          {canCompleteMatch2 && match.participant2Id ? (
            <Btn
              label={`${match.participant2Name} 경기 승리`}
              onPress={() => handleCompleteMatch(match.participant2Id!, match.participant2Name)}
            />
          ) : canCompleteSet2 ? (
            <Btn label={`${match.participant2Name} 세트 승리`} onPress={() => handleCompleteSet(2)} />
          ) : null}

          <Btn label="돌아가기" variant="ghost" onPress={() => router.back()} />
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: space.lg,
  },
  errorBar: {
    backgroundColor: colors.danger + "20",
    padding: space.sm,
    borderRadius: 8,
    marginBottom: space.md,
  },
  header: {
    alignItems: "center",
    marginBottom: space.lg,
  },
  scoreContainer: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
  },
  scoreBox: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: space.lg,
    marginHorizontal: space.sm,
  },
  playerName: {
    fontSize: 16,
    marginBottom: space.sm,
    textAlign: "center",
  },
  score: {
    fontSize: 72,
    fontWeight: "700",
  },
  undoBtn: {
    marginTop: space.md,
    paddingHorizontal: space.md,
  },
  divider: {
    alignItems: "center",
    justifyContent: "center",
  },
  vs: {
    fontSize: 20,
    fontWeight: "700",
    color: colors.muted,
  },
  actions: {
    gap: space.sm,
    marginTop: space.lg,
  },
});
