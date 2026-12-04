import { useEffect, useState } from "react";
import { Link, useLocalSearchParams } from "expo-router";
import { ScrollView, View, ActivityIndicator } from "react-native";
import { teamStandings, type FirebaseTeam, type FirebaseTie } from "@score-up/domain";
import { Btn, Card, H, P, Screen, SectionHead } from "@/components/ui";
import { useAuthStore } from "@/store/auth-store";
import { isAuthEnabled } from "@/lib/firebase-auth";
import { isFirestoreEnabled, subscribeToTeams, subscribeToTies } from "@/lib/firestore";
import { space } from "@/theme/tokens";

export default function StandingsScreen() {
  const { id, tid } = useLocalSearchParams<{ id: string; tid: string }>();
  const firebaseInitialized = useAuthStore((s) => s.firebaseInitialized);
  const [teams, setTeams] = useState<FirebaseTeam[]>([]);
  const [ties, setTies] = useState<FirebaseTie[]>([]);

  const ready = isAuthEnabled() && isFirestoreEnabled() && firebaseInitialized;

  useEffect(() => {
    if (!ready || !id || !tid) return;
    const unsubTeams = subscribeToTeams(id, tid, setTeams);
    const unsubTies = subscribeToTies(id, tid, setTies);
    return () => {
      unsubTeams();
      unsubTies();
    };
  }, [ready, id, tid]);

  if (!firebaseInitialized) {
    return (
      <Screen>
        <View style={{ flex: 1, justifyContent: "center", alignItems: "center" }}>
          <ActivityIndicator color={colors.primary} />
        </View>
      </Screen>
    );
  }

  const nameOf = (teamId: string) => teams.find((team) => team.id === teamId)?.name || "팀";
  const rows = teamStandings(
    teams.map((team) => team.id),
    ties,
  );

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md }}>
        <SectionHead title="순위" hint="승 · 세부 득실 · 점수 득실" />
        {rows.length === 0 ? <P muted>아직 팀이 없습니다.</P> : null}
        {rows.map((row, index) => (
          <Card key={row.teamId} testID="standing-row">
            <H style={{ fontSize: 18 }}>
              {index + 1}. {nameOf(row.teamId)}
            </H>
            <P muted style={{ marginTop: 6 }}>
              {row.wins}승 {row.losses}패 {row.draws}무 · 세부 {row.subMatchDiff > 0 ? "+" : ""}
              {row.subMatchDiff} · 점수 {row.pointDiff > 0 ? "+" : ""}
              {row.pointDiff}
            </P>
          </Card>
        ))}

        <SectionHead title="대항전" />
        {ties.map((tie) => (
          <Card key={tie.id} style={{ gap: space.sm }}>
            <P>
              {tie.team1Name} vs {tie.team2Name}
            </P>
            <P muted>{tie.status === "completed" ? (tie.winnerTeamId ? `${nameOf(tie.winnerTeamId)} 승리` : "무승부") : "진행 전"}</P>
            <Link href={`/club/${id}/tournaments/${tid}/tie/${tie.id}`} asChild>
              <Btn label="대항전 보기" variant="ghost" />
            </Link>
          </Card>
        ))}
      </ScrollView>
    </Screen>
  );
}
