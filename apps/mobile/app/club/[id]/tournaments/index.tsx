import { useEffect, useState } from "react";
import { Link, useLocalSearchParams } from "expo-router";
import { ScrollView, View, ActivityIndicator, Pressable } from "react-native";
import { type FirebaseTournament } from "@score-up/domain";
import { Btn, Card, H, P, Pill, Screen, SectionHead } from "@/components/ui";
import { useAuthStore } from "@/store/auth-store";
import { isAuthEnabled } from "@/lib/firebase-auth";
import { isFirestoreEnabled, subscribeToTournaments } from "@/lib/firestore";
import { colors, space } from "@/theme/tokens";

const statusLabel = (status: FirebaseTournament["status"]) => {
  switch (status) {
    case "draft": return "준비 중";
    case "registration": return "참가 신청";
    case "in_progress": return "진행 중";
    case "completed": return "완료";
    case "cancelled": return "취소됨";
  }
};

export default function TournamentsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const firebaseInitialized = useAuthStore((s) => s.firebaseInitialized);

  const [tournaments, setTournaments] = useState<FirebaseTournament[]>([]);
  const [loading, setLoading] = useState(true);

  const isFirebase = isAuthEnabled() && isFirestoreEnabled();

  useEffect(() => {
    if (!isFirebase || !firebaseInitialized || !id) {
      setLoading(false);
      return;
    }

    const unsubscribe = subscribeToTournaments(id, (list) => {
      setTournaments(list);
      setLoading(false);
    });

    return unsubscribe;
  }, [isFirebase, firebaseInitialized, id]);

  if (!firebaseInitialized || loading) {
    return (
      <Screen>
        <View style={{ flex: 1, justifyContent: "center", alignItems: "center" }}>
          <ActivityIndicator color={colors.primary} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md }}>
        <SectionHead title="대회" hint="클럽 내 토너먼트" />

        <Link href={`/club/${id}/tournaments/new`} asChild>
          <Btn label="대회 만들기" />
        </Link>

        {tournaments.length === 0 ? (
          <P muted>아직 대회가 없습니다. 대회를 만들어 보세요.</P>
        ) : null}

        {tournaments.map((tournament) => (
          <Link key={tournament.id} href={`/club/${id}/tournaments/${tournament.id}`} asChild>
            <Pressable>
              <Card>
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                  <H style={{ fontSize: 18, flex: 1 }}>{tournament.name}</H>
                  <Pill label={statusLabel(tournament.status)} />
                </View>
                <P muted style={{ marginTop: 8 }}>
                  {tournament.participantCount}명 · {tournament.setsToWin} 세트 선승 · {tournament.targetPoints}점
                </P>
              </Card>
            </Pressable>
          </Link>
        ))}
      </ScrollView>
    </Screen>
  );
}
