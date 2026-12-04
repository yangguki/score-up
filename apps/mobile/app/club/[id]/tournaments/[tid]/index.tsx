import { useEffect, useState } from "react";
import { Link, useLocalSearchParams, router } from "expo-router";
import { ScrollView, View, ActivityIndicator, TextInput, Pressable } from "react-native";
import {
  type FirebaseTournament,
  type FirebaseParticipant,
  type FirebaseClubMember,
  type FirebaseTeam,
  advanceWinner,
  generateSingleEliminationBracket,
  isTeamFormat,
  roundRobinPairs,
  tournamentFormatLabel,
} from "@score-up/domain";
import { Btn, Card, H, P, Pill, Screen, SectionHead } from "@/components/ui";
import { useAuthStore } from "@/store/auth-store";
import { isAuthEnabled } from "@/lib/firebase-auth";
import {
  isFirestoreEnabled,
  subscribeToParticipants,
  subscribeToClubMembers,
  applyToTournament,
  addExternalParticipant,
  decideParticipant,
  updateTournamentStatus,
  saveBracket,
  saveLeagueTies,
  subscribeToTeams,
  getTournament,
} from "@/lib/firestore";
import { getFirebaseFirestore } from "@/lib/firebase";
import { doc, updateDoc } from "firebase/firestore";
import { colors, space } from "@/theme/tokens";

export default function TournamentDetailScreen() {
  const { id, tid } = useLocalSearchParams<{ id: string; tid: string }>();
  const firebaseUser = useAuthStore((s) => s.firebaseUser);
  const firebaseInitialized = useAuthStore((s) => s.firebaseInitialized);

  const [tournament, setTournament] = useState<FirebaseTournament | null>(null);
  const [participants, setParticipants] = useState<FirebaseParticipant[]>([]);
  const [teams, setTeams] = useState<FirebaseTeam[]>([]);
  const [members, setMembers] = useState<FirebaseClubMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [externalNames, setExternalNames] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const isFirebase = isAuthEnabled() && isFirestoreEnabled();

  useEffect(() => {
    if (!isFirebase || !firebaseInitialized || !tid) {
      setLoading(false);
      return;
    }

    const loadTournament = async () => {
      try {
        const row = await getTournament(id, tid);
        setTournament(row);
      } catch (err) {
        console.error("[Tournament] 조회 실패:", err);
      }
      setLoading(false);
    };

    loadTournament();

    const unsubParticipants = subscribeToParticipants(id, tid, (list) => {
      setParticipants(list);
    });
    const unsubTeams = subscribeToTeams(id, tid, setTeams);

    const unsubMembers = subscribeToClubMembers(id, setMembers);

    return () => {
      unsubParticipants();
      unsubTeams();
      unsubMembers();
    };
  }, [isFirebase, firebaseInitialized, tid, id]);

  const mine = members.find((member) => member.uid === firebaseUser?.uid && member.status === "active");
  const isOwnerOrAdmin = mine?.role === "owner" || mine?.role === "admin";
  const myParticipation = participants.find((p) => p.uid === firebaseUser?.uid);
  const approvedParticipants = participants.filter((p) => p.status === "approved");
  const appliedParticipants = participants.filter((p) => p.status === "applied");

  const handleApply = async () => {
    if (!tid || !id) return;
    setError("");
    const result = await applyToTournament(tid, id);
    if (!result.ok) {
      setError(result.error || "참가 신청에 실패했습니다.");
    } else {
      setNotice("참가 신청되었습니다.");
    }
  };

  const handleAddExternal = async () => {
    if (!tid || !id || !externalNames.trim()) return;
    setError("");
    const names = externalNames.split(/[,\n]/).map((n) => n.trim()).filter(Boolean);
    const result = await addExternalParticipant({ tournamentId: tid, clubId: id, names });
    if (result.ok) {
      setNotice(`${result.count}명 추가됨`);
      setExternalNames("");
    } else {
      setError(result.error || "추가에 실패했습니다.");
    }
  };

  const handleDecide = async (participantId: string, accept: boolean) => {
    const result = await decideParticipant(id!, tid!, participantId, accept);
    if (!result.ok) {
      setError(result.error || "처리에 실패했습니다.");
    }
  };

  const handleStartRegistration = async () => {
    if (!tid) return;
    const result = await updateTournamentStatus(id!, tid, "registration");
    if (result.ok) {
      setTournament((prev) => prev ? { ...prev, status: "registration" } : null);
    }
  };

  const handleGenerateBracket = async () => {
    if (!tid || !tournament) return;
    if (isTeamFormat(tournament.format)) {
      if (teams.length < 2) {
        setError("팀이 2개 이상 필요합니다.");
        return;
      }
      if (tournament.format === "team_round_robin") {
        const pairs = roundRobinPairs(teams).map(([team1, team2]) => ({
          team1Id: team1.id,
          team2Id: team2.id,
          team1Name: team1.name,
          team2Name: team2.name,
        }));
        const league = await saveLeagueTies(id!, tid, pairs);
        if (!league.ok) {
          setError(league.error || "리그 생성에 실패했습니다.");
          return;
        }
        setTournament((prev) => (prev ? { ...prev, bracketGenerated: true, status: "in_progress" } : prev));
        setNotice("리그가 생성되었습니다.");
        return;
      }
    } else if (approvedParticipants.length < 2) {
      setError("최소 2명의 참가자가 필요합니다.");
      return;
    }

    const bracketParticipants = isTeamFormat(tournament.format)
      ? teams.map((team) => ({ id: team.id, name: team.name }))
      : approvedParticipants.map((p) => ({
          id: p.id,
          name: p.displayName,
          seed: p.seed,
        }));

    const result = generateSingleEliminationBracket(bracketParticipants, { mode: "seeded" });
    let slots = result.slots;
    for (const slot of result.slots) {
      if (slot.bye && slot.winnerId) {
        slots = advanceWinner(slots, slot.id, slot.winnerId);
      }
    }
    const saveResult = await saveBracket(
      id!,
      tid,
      slots.map((slot) => ({ ...slot, tournamentId: tid })),
    );

    if (saveResult.ok) {
      const db = getFirebaseFirestore();
      if (db) {
        await updateDoc(doc(db, "clubs", id!, "tournaments", tid), {
          participantCount: bracketParticipants.length,
          status: "in_progress",
        });
        setTournament((prev) =>
          prev ? { ...prev, bracketGenerated: true, status: "in_progress", participantCount: bracketParticipants.length } : null
        );
      }
      setNotice("대진표가 생성되었습니다.");
    } else {
      setError(saveResult.error || "대진표 생성에 실패했습니다.");
    }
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

  const statusLabel = {
    draft: "준비 중",
    registration: "참가 신청",
    in_progress: "진행 중",
    completed: "완료",
    cancelled: "취소됨",
  }[tournament.status];

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <H>{tournament.name}</H>
          <Pill label={statusLabel} />
        </View>

        <P muted>
          {tournamentFormatLabel(tournament.format)} · {tournament.setsToWin} 세트 선승 · {tournament.targetPoints}점
          {isTeamFormat(tournament.format)
            ? ` · 세부 ${tournament.subMatchTemplates?.length ?? 3}경기 · ${tournament.tieCompletion === "play_all" ? "전 경기" : "과반 종료"}`
            : ""}
        </P>

        {error ? (
          <Card style={{ backgroundColor: colors.danger + "20", padding: space.sm }}>
            <P style={{ color: colors.danger }}>{error}</P>
          </Card>
        ) : null}

        {notice ? (
          <Card style={{ backgroundColor: colors.ok + "20", padding: space.sm }}>
            <P style={{ color: colors.ok }}>{notice}</P>
          </Card>
        ) : null}

        {tournament.status === "draft" && isOwnerOrAdmin ? (
          <Btn label="참가 신청 열기" onPress={handleStartRegistration} />
        ) : null}

        {tournament.status === "registration" ? (
          <>
            {!myParticipation ? (
              <Btn label="참가 신청" onPress={handleApply} />
            ) : (
              <Card style={{ padding: space.sm }}>
                <P style={{ color: colors.ok }}>
                  참가 신청됨 ({myParticipation.status === "approved" ? "승인됨" : "대기 중"})
                </P>
              </Card>
            )}

            {isOwnerOrAdmin ? (
              <Card style={{ padding: space.md, gap: space.sm }}>
                <P muted>외부 참가자 추가 (이름, 쉼표 또는 줄바꿈 구분)</P>
                <TextInput
                  key={externalNames ? "names" : "empty"}
                  value={externalNames}
                  onChangeText={setExternalNames}
                  placeholder="홍길동, 김철수"
                  placeholderTextColor={colors.muted}
                  multiline
                  style={[inputStyle, { minHeight: 60 }]}
                />
                <Btn label="추가" variant="ghost" onPress={handleAddExternal} disabled={!externalNames.trim()} />
              </Card>
            ) : null}
          </>
        ) : null}

        {appliedParticipants.length > 0 && isOwnerOrAdmin ? (
          <>
            <SectionHead title="대기 중" hint={`${appliedParticipants.length}명`} />
            {appliedParticipants.map((p) => (
              <Card key={p.id}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                  <P>{p.displayName}</P>
                  <View style={{ flexDirection: "row", gap: 8 }}>
                    <Btn label="승인" onPress={() => handleDecide(p.id, true)} style={{ paddingHorizontal: 12 }} />
                    <Btn
                      label="거절"
                      variant="ghost"
                      onPress={() => handleDecide(p.id, false)}
                      style={{ paddingHorizontal: 12 }}
                    />
                  </View>
                </View>
              </Card>
            ))}
          </>
        ) : null}

        <SectionHead title="참가자" hint={`${approvedParticipants.length}명`} />
        {approvedParticipants.length === 0 ? (
          <P muted>아직 참가자가 없습니다.</P>
        ) : (
          approvedParticipants.map((p, idx) => (
            <Card key={p.id}>
              <P>
                {idx + 1}. {p.displayName}
                {p.seed ? ` (시드 ${p.seed})` : ""}
              </P>
            </Card>
          ))
        )}

        {isTeamFormat(tournament.format) && isOwnerOrAdmin ? (
          <Link href={`/club/${id}/tournaments/${tid}/teams`} asChild>
            <Btn label="팀 관리" variant="ghost" />
          </Link>
        ) : null}

        {tournament.status === "registration" &&
        isOwnerOrAdmin &&
        (isTeamFormat(tournament.format) ? teams.length >= 2 : approvedParticipants.length >= 2) ? (
          <Btn
            label={tournament.format === "team_round_robin" ? "리그 생성" : "대진표 생성"}
            onPress={handleGenerateBracket}
          />
        ) : null}

        {tournament.bracketGenerated && tournament.format === "team_round_robin" ? (
          <Link href={`/club/${id}/tournaments/${tid}/standings`} asChild>
            <Btn label="순위 보기" />
          </Link>
        ) : null}

        {tournament.bracketGenerated && tournament.format !== "team_round_robin" ? (
          <Link href={`/club/${id}/tournaments/${tid}/bracket`} asChild>
            <Btn label="대진표 보기" />
          </Link>
        ) : null}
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
