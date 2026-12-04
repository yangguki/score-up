import { useEffect, useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { Pressable, ScrollView, View, ActivityIndicator } from "react-native";
import {
  decideTie,
  type FirebaseBracketMatch,
  type FirebaseParticipant,
  type FirebaseTeam,
  type FirebaseTie,
  type FirebaseTournament,
} from "@score-up/domain";
import { Btn, Card, H, P, Pill, Screen } from "@/components/ui";
import { useAuthStore } from "@/store/auth-store";
import { isAuthEnabled } from "@/lib/firebase-auth";
import {
  createSubMatch,
  getTournament,
  isFirestoreEnabled,
  saveTieLineup,
  subscribeToBracketMatches,
  subscribeToParticipants,
  subscribeToTeams,
  subscribeToTie,
} from "@/lib/firestore";
import { colors, space } from "@/theme/tokens";

export default function TieScreen() {
  const { id, tid, tieId } = useLocalSearchParams<{ id: string; tid: string; tieId: string }>();
  const firebaseInitialized = useAuthStore((s) => s.firebaseInitialized);
  const [tournament, setTournament] = useState<FirebaseTournament | null>(null);
  const [tie, setTie] = useState<FirebaseTie | null>(null);
  const [teams, setTeams] = useState<FirebaseTeam[]>([]);
  const [participants, setParticipants] = useState<FirebaseParticipant[]>([]);
  const [matches, setMatches] = useState<FirebaseBracketMatch[]>([]);
  const [picks, setPicks] = useState<Record<string, { side1: string[]; side2: string[] }>>({});
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const ready = isAuthEnabled() && isFirestoreEnabled() && firebaseInitialized;

  useEffect(() => {
    if (!ready || !id || !tid || !tieId) {
      setLoading(false);
      return;
    }
    void getTournament(id, tid).then((row) => {
      setTournament(row);
      setLoading(false);
    });
    const unsubTie = subscribeToTie(id, tid, tieId, setTie);
    const unsubTeams = subscribeToTeams(id, tid, setTeams);
    const unsubParticipants = subscribeToParticipants(id, tid, setParticipants);
    const unsubMatches = subscribeToBracketMatches(id, tid, setMatches);
    return () => {
      unsubTie();
      unsubTeams();
      unsubParticipants();
      unsubMatches();
    };
  }, [ready, id, tid, tieId]);

  useEffect(() => {
    if (!tie) return;
    setPicks((prev) => {
      if (Object.keys(prev).length > 0) return prev;
      const next: Record<string, { side1: string[]; side2: string[] }> = {};
      for (const sub of tie.subMatches) {
        next[sub.id] = { side1: [...sub.team1MemberIds], side2: [...sub.team2MemberIds] };
      }
      return next;
    });
  }, [tie]);

  if (!firebaseInitialized || loading) {
    return (
      <Screen>
        <View style={{ flex: 1, justifyContent: "center", alignItems: "center" }}>
          <ActivityIndicator color={colors.primary} />
        </View>
      </Screen>
    );
  }

  if (!tie) {
    return (
      <Screen>
        <View style={{ padding: space.lg }}>
          <P>팀 대항전을 찾을 수 없습니다.</P>
        </View>
      </Screen>
    );
  }

  const nameOf = (participantId: string) =>
    participants.find((person) => person.id === participantId)?.displayName || "참가자";
  const membersOf = (teamId: string) => teams.find((team) => team.id === teamId)?.memberIds ?? [];
  const decision = decideTie(tie.subMatches, tournament?.tieCompletion ?? "majority");
  const winnerName =
    tie.winnerTeamId === tie.team1Id ? tie.team1Name : tie.winnerTeamId === tie.team2Id ? tie.team2Name : "";

  const toggle = (subId: string, side: 1 | 2, participantId: string, sideSize: number) => {
    setPicks((prev) => {
      const current = prev[subId] ?? { side1: [], side2: [] };
      const key = side === 1 ? "side1" : "side2";
      const list = current[key];
      const nextList = list.includes(participantId)
        ? list.filter((id) => id !== participantId)
        : list.length >= sideSize
          ? list
          : [...list, participantId];
      return { ...prev, [subId]: { ...current, [key]: nextList } };
    });
  };

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", gap: space.sm }}>
          <H testID="tie-team-1" style={{ fontSize: 22, flex: 1 }}>
            {tie.team1Name}
          </H>
          <P muted>vs</P>
          <H testID="tie-team-2" style={{ fontSize: 22, flex: 1, textAlign: "right" }}>
            {tie.team2Name}
          </H>
        </View>
        {decision.done ? (
          <Card testID="tie-winner" style={{ padding: space.md }}>
            <P style={{ color: colors.ok }}>{winnerName ? `${winnerName} 승리` : "무승부"}</P>
          </Card>
        ) : (
          <P muted>{tournament?.tieCompletion === "play_all" ? "전 경기 진행" : "과반이면 종료"}</P>
        )}
        {error ? <P style={{ color: colors.danger }}>{error}</P> : null}

        {tie.subMatches
          .slice()
          .sort((a, b) => a.order - b.order)
          .map((sub) => {
            const pick = picks[sub.id] ?? { side1: [...sub.team1MemberIds], side2: [...sub.team2MemberIds] };
            const live = matches.find((match) => match.id === sub.matchId);
            const lineupReady = pick.side1.length === sub.sideSize && pick.side2.length === sub.sideSize;
            const finished = Boolean(sub.winnerSide) || decision.done;
            return (
              <Card key={sub.id} style={{ padding: space.md, gap: space.sm }}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                  <H style={{ fontSize: 16 }}>
                    {sub.order}. {sub.label}
                  </H>
                  {sub.winnerSide || live?.status === "completed" ? <Pill label="완료" /> : null}
                </View>
                <P testID={`sub-score-${sub.order}`}>
                  {live ? `${live.score1} - ${live.score2}` : `${sub.score1} - ${sub.score2}`}
                </P>
                {sub.winnerSide ? <P testID={`sub-done-${sub.order}`}>완료</P> : null}
                <View style={{ flexDirection: "row", gap: space.sm }}>
                  <View style={{ flex: 1, gap: 8 }}>
                    {membersOf(tie.team1Id).map((memberId) => (
                      <Pressable
                        key={memberId}
                        testID={`pick-${sub.order}-1`}
                        onPress={() => toggle(sub.id, 1, memberId, sub.sideSize)}
                        style={{
                          padding: 10,
                          borderRadius: 10,
                          borderWidth: 1,
                          borderColor: pick.side1.includes(memberId) ? colors.primary : colors.line,
                        }}
                      >
                        <P>{nameOf(memberId)}</P>
                      </Pressable>
                    ))}
                  </View>
                  <View style={{ flex: 1, gap: 8 }}>
                    {membersOf(tie.team2Id).map((memberId) => (
                      <Pressable
                        key={memberId}
                        testID={`pick-${sub.order}-2`}
                        onPress={() => toggle(sub.id, 2, memberId, sub.sideSize)}
                        style={{
                          padding: 10,
                          borderRadius: 10,
                          borderWidth: 1,
                          borderColor: pick.side2.includes(memberId) ? colors.primary : colors.line,
                        }}
                      >
                        <P>{nameOf(memberId)}</P>
                      </Pressable>
                    ))}
                  </View>
                </View>
                <Btn
                  testID={`save-lineup-${sub.order}`}
                  label="라인업 저장"
                  variant="ghost"
                  disabled={finished}
                  onPress={() => {
                    if (!id || !tid || !tieId) return;
                    void saveTieLineup(id, tid, tieId, sub.id, pick.side1, pick.side2).then((result) => {
                      if (!result.ok) setError(result.error || "라인업 저장에 실패했습니다.");
                    });
                  }}
                />
                {!finished ? (
                  <Btn
                    testID={`score-sub-${sub.order}`}
                    label={live ? "스코어 기록" : "경기 시작"}
                    disabled={!lineupReady && !live}
                    onPress={() => {
                      if (!id || !tid || !tieId) return;
                      void (async () => {
                        const saved = await saveTieLineup(id, tid, tieId, sub.id, pick.side1, pick.side2);
                        if (!saved.ok) {
                          setError(saved.error || "라인업 저장에 실패했습니다.");
                          return;
                        }
                        if (live) {
                          router.push(`/club/${id}/tournaments/${tid}/match/${live.id}`);
                          return;
                        }
                        const result = await createSubMatch({
                          clubId: id,
                          tournamentId: tid,
                          tieId,
                          subMatchId: sub.id,
                          name1: pick.side1.map(nameOf).join(" / "),
                          name2: pick.side2.map(nameOf).join(" / "),
                        });
                        if (result.ok && result.matchId) {
                          router.push(`/club/${id}/tournaments/${tid}/match/${result.matchId}`);
                        } else {
                          setError(result.error || "경기를 시작하지 못했습니다.");
                        }
                      })();
                    }}
                  />
                ) : null}
              </Card>
            );
          })}
      </ScrollView>
    </Screen>
  );
}
