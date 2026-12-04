import { useEffect, useState } from "react";
import { Link, useLocalSearchParams } from "expo-router";
import { ScrollView, View, ActivityIndicator, Pressable } from "react-native";
import {
  type FirebaseTournament,
  type FirebaseBracketSlot,
  type FirebaseBracketMatch,
  type FirebaseParticipant,
} from "@score-up/domain";
import { Btn, Card, H, P, Pill, Screen, SectionHead } from "@/components/ui";
import { useAuthStore } from "@/store/auth-store";
import { isAuthEnabled } from "@/lib/firebase-auth";
import {
  isFirestoreEnabled,
  subscribeToBracketSlots,
  subscribeToBracketMatches,
  subscribeToParticipants,
  createBracketMatch,
} from "@/lib/firestore";
import { getFirebaseFirestore } from "@/lib/firebase";
import { doc, getDoc } from "firebase/firestore";
import { colors, space } from "@/theme/tokens";

export default function BracketScreen() {
  const { id, tid } = useLocalSearchParams<{ id: string; tid: string }>();
  const firebaseInitialized = useAuthStore((s) => s.firebaseInitialized);

  const [tournament, setTournament] = useState<FirebaseTournament | null>(null);
  const [slots, setSlots] = useState<FirebaseBracketSlot[]>([]);
  const [matches, setMatches] = useState<FirebaseBracketMatch[]>([]);
  const [participants, setParticipants] = useState<FirebaseParticipant[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState<string | null>(null);

  const isFirebase = isAuthEnabled() && isFirestoreEnabled();

  useEffect(() => {
    if (!isFirebase || !firebaseInitialized || !tid) {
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
      setLoading(false);
    };

    loadTournament();

    const unsubSlots = subscribeToBracketSlots(tid, setSlots);
    const unsubMatches = subscribeToBracketMatches(tid, setMatches);
    const unsubParticipants = subscribeToParticipants(tid, setParticipants);

    return () => {
      unsubSlots();
      unsubMatches();
      unsubParticipants();
    };
  }, [isFirebase, firebaseInitialized, tid]);

  const getParticipantName = (participantId?: string) => {
    if (!participantId) return "TBD";
    const p = participants.find((p) => p.id === participantId);
    return p?.displayName || "TBD";
  };

  const handleStartMatch = async (slot: FirebaseBracketSlot) => {
    if (!tid || !id || creating) return;

    setCreating(slot.id);

    const result = await createBracketMatch({
      tournamentId: tid,
      clubId: id,
      bracketSlotId: slot.id,
      round: slot.round,
      position: slot.position,
      participant1Id: slot.participant1Id,
      participant2Id: slot.participant2Id,
      participant1Name: getParticipantName(slot.participant1Id),
      participant2Name: getParticipantName(slot.participant2Id),
    });

    setCreating(null);
  };

  if (!firebaseInitialized || loading) {
    return (
      <Screen>
        <View style={{ flex: 1, justifyContent: "center", alignItems: "center" }}>
          <ActivityIndicator color={colors.primary} />
        </View>
      </Screen>
    );
  }

  if (!tournament) {
    return (
      <Screen>
        <View style={{ padding: space.lg }}>
          <P>대회를 찾을 수 없습니다.</P>
        </View>
      </Screen>
    );
  }

  const rounds = [...new Set(slots.map((s) => s.round))].sort((a, b) => a - b);

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md }}>
        <SectionHead title={tournament.name} hint="대진표" />

        {rounds.map((round) => {
          const roundSlots = slots.filter((s) => s.round === round);
          const roundLabel = round === rounds.length ? "결승" : round === rounds.length - 1 ? "준결승" : `${round}라운드`;

          return (
            <View key={round}>
              <H style={{ fontSize: 16, marginBottom: space.sm }}>{roundLabel}</H>

              {roundSlots.map((slot) => {
                const match = matches.find((m) => m.bracketSlotId === slot.id);
                const isBye = slot.bye;
                const canStart = slot.participant1Id && slot.participant2Id && !slot.bye && !match;

                return (
                  <Card key={slot.id} style={{ marginBottom: space.sm }}>
                    {isBye ? (
                      <P muted>부전승: {getParticipantName(slot.participant1Id || slot.participant2Id)}</P>
                    ) : (
                      <>
                        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                          <View style={{ flex: 1 }}>
                            <P style={slot.winnerId === slot.participant1Id ? { fontWeight: "700" } : undefined}>
                              {getParticipantName(slot.participant1Id)}
                            </P>
                            <P
                              muted
                              style={[
                                { marginTop: 4 },
                                slot.winnerId === slot.participant2Id ? { fontWeight: "700", color: colors.text } : {},
                              ]}
                            >
                              {getParticipantName(slot.participant2Id)}
                            </P>
                          </View>

                          {match ? (
                            <View style={{ alignItems: "flex-end" }}>
                              <P style={{ fontSize: 18, fontWeight: "700" }}>
                                {match.score1} - {match.score2}
                              </P>
                              {match.setsToWin > 1 || match.sets1 > 0 || match.sets2 > 0 ? (
                                <P muted style={{ fontSize: 12 }}>
                                  세트 {match.sets1} - {match.sets2}
                                </P>
                              ) : null}
                              <Pill
                                label={
                                  match.status === "completed"
                                    ? "완료"
                                    : match.status === "in_progress"
                                      ? "진행 중"
                                      : "대기"
                                }
                              />
                            </View>
                          ) : slot.winnerId ? (
                            <Pill label="완료" />
                          ) : null}
                        </View>

                        {match && match.status !== "completed" ? (
                          <Link href={`/club/${id}/tournaments/${tid}/match/${match.id}`} asChild>
                            <Btn label="스코어 기록" style={{ marginTop: space.sm }} />
                          </Link>
                        ) : canStart ? (
                          <Btn
                            label={creating === slot.id ? "생성 중..." : "경기 시작"}
                            variant="ghost"
                            style={{ marginTop: space.sm }}
                            onPress={() => handleStartMatch(slot)}
                            disabled={creating === slot.id}
                          />
                        ) : null}
                      </>
                    )}
                  </Card>
                );
              })}
            </View>
          );
        })}
      </ScrollView>
    </Screen>
  );
}
