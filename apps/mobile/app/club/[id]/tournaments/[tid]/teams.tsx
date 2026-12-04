import { useEffect, useState } from "react";
import { useLocalSearchParams } from "expo-router";
import { ScrollView, TextInput, View, ActivityIndicator } from "react-native";
import { autoAssignTeams, type FirebaseParticipant, type FirebaseTeam } from "@score-up/domain";
import { Btn, Card, H, P, Screen, SectionHead } from "@/components/ui";
import { confirmAction } from "@/lib/confirm";
import { useAuthStore } from "@/store/auth-store";
import {
  addGuestToTeam,
  createEmptyTeam,
  isFirestoreEnabled,
  replaceTeams,
  setTeamRoster,
  subscribeToParticipants,
  subscribeToTeams,
} from "@/lib/firestore";
import { isAuthEnabled } from "@/lib/firebase-auth";
import { colors, space } from "@/theme/tokens";

export default function TeamsScreen() {
  const { id, tid } = useLocalSearchParams<{ id: string; tid: string }>();
  const firebaseInitialized = useAuthStore((s) => s.firebaseInitialized);
  const [teams, setTeams] = useState<FirebaseTeam[]>([]);
  const [participants, setParticipants] = useState<FirebaseParticipant[]>([]);
  const [teamSize, setTeamSize] = useState("2");
  const [teamName, setTeamName] = useState("");
  const [guests, setGuests] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const ready = isAuthEnabled() && isFirestoreEnabled() && firebaseInitialized;

  useEffect(() => {
    if (!ready || !id || !tid) return;
    const unsubTeams = subscribeToTeams(id, tid, setTeams);
    const unsubParticipants = subscribeToParticipants(id, tid, setParticipants);
    return () => {
      unsubTeams();
      unsubParticipants();
    };
  }, [ready, id, tid]);

  const approved = participants.filter((person) => person.status === "approved");
  const assigned = new Set(teams.flatMap((team) => team.memberIds));
  const unassigned = approved.filter((person) => !assigned.has(person.id));
  const nameOf = (participantId: string) => approved.find((person) => person.id === participantId)?.displayName || "참가자";

  const assign = async (mode: "random" | "balanced") => {
    if (!id || !tid) return;
    const size = parseInt(teamSize, 10);
    if (isNaN(size) || size < 1) {
      setError("팀 인원을 숫자로 입력해 주세요.");
      return;
    }
    if (approved.length < 2) {
      setError("승인된 참가자가 2명 이상 필요합니다.");
      return;
    }
    const run = async () => {
      setError("");
      const next = autoAssignTeams(
        approved.map((person) => ({ id: person.id, seed: person.seed })),
        size,
        mode,
      );
      const result = await replaceTeams(id, tid, next);
      if (result.ok) setNotice(mode === "random" ? "무작위로 팀을 나눴습니다." : "균형 있게 팀을 나눴습니다.");
      else setError(result.error || "팀 배정에 실패했습니다.");
    };
    if (teams.length > 0) {
      confirmAction("팀 다시 배정", "현재 팀을 지우고 다시 나눕니다.", () => void run());
      return;
    }
    await run();
  };

  const addToTeam = async (team: FirebaseTeam, participantId: string) => {
    if (!id || !tid) return;
    const result = await setTeamRoster(id, tid, team.id, [...team.memberIds, participantId]);
    if (!result.ok) setError(result.error || "명단 저장에 실패했습니다.");
  };

  const removeFromTeam = async (team: FirebaseTeam, participantId: string) => {
    if (!id || !tid) return;
    const result = await setTeamRoster(
      id,
      tid,
      team.id,
      team.memberIds.filter((memberId) => memberId !== participantId),
    );
    if (!result.ok) setError(result.error || "명단 저장에 실패했습니다.");
  };

  if (!firebaseInitialized) {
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
        <SectionHead title="팀" hint={`${teams.length}팀 · 참가 ${approved.length}명`} />
        {error ? <P style={{ color: colors.danger }}>{error}</P> : null}
        {notice ? <P style={{ color: colors.ok }}>{notice}</P> : null}

        <Card style={{ padding: space.md, gap: space.sm }}>
          <P muted>한 팀 인원</P>
          <TextInput
            value={teamSize}
            onChangeText={setTeamSize}
            keyboardType="number-pad"
            placeholder="2"
            placeholderTextColor={colors.muted}
            style={inputStyle}
          />
          <Btn label="무작위 배정" variant="ghost" onPress={() => void assign("random")} />
          <Btn label="균형 배정" onPress={() => void assign("balanced")} />
        </Card>

        <Card style={{ padding: space.md, gap: space.sm }}>
          <P muted>직접 팀 추가</P>
          <TextInput
            value={teamName}
            onChangeText={setTeamName}
            placeholder="팀 이름"
            placeholderTextColor={colors.muted}
            style={inputStyle}
          />
          <Btn
            label="팀 추가"
            variant="ghost"
            disabled={!teamName.trim()}
            onPress={() => {
              if (!id || !tid) return;
              void createEmptyTeam(id, tid, teamName).then((result) => {
                if (result.ok) setTeamName("");
                else setError(result.error || "팀 추가에 실패했습니다.");
              });
            }}
          />
        </Card>

        {teams.map((team) => (
          <Card key={team.id} testID="team-card" style={{ padding: space.md, gap: space.sm }}>
            <H style={{ fontSize: 18 }}>{team.name}</H>
            {team.memberIds.length === 0 ? <P muted>아직 팀원이 없습니다.</P> : null}
            {team.memberIds.map((memberId) => (
              <View key={memberId} style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <P>{nameOf(memberId)}</P>
                <Btn label="빼기" variant="ghost" size="sm" onPress={() => void removeFromTeam(team, memberId)} />
              </View>
            ))}
            {unassigned.map((person) => (
              <Btn
                key={person.id}
                label={`${person.displayName} 넣기`}
                variant="ghost"
                size="sm"
                onPress={() => void addToTeam(team, person.id)}
              />
            ))}
            <TextInput
              value={guests[team.id] ?? ""}
              onChangeText={(value) => setGuests((prev) => ({ ...prev, [team.id]: value }))}
              placeholder="게스트 이름"
              placeholderTextColor={colors.muted}
              style={inputStyle}
            />
            <Btn
              label="게스트 추가"
              variant="ghost"
              disabled={!(guests[team.id] ?? "").trim()}
              onPress={() => {
                if (!id || !tid) return;
                void addGuestToTeam(id, tid, team.id, guests[team.id] ?? "").then((result) => {
                  if (result.ok) setGuests((prev) => ({ ...prev, [team.id]: "" }));
                  else setError(result.error || "게스트 추가에 실패했습니다.");
                });
              }}
            />
          </Card>
        ))}
      </ScrollView>
    </Screen>
  );
}

const inputStyle = {
  backgroundColor: colors.surface,
  color: colors.text,
  borderRadius: 12,
  padding: 14,
  borderWidth: 1,
  borderColor: colors.line,
  fontSize: 16,
};
