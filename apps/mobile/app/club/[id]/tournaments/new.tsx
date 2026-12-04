import { useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { ScrollView, TextInput, View, ActivityIndicator } from "react-native";
import { Btn, Card, H, P, Screen } from "@/components/ui";
import { useAuthStore } from "@/store/auth-store";
import { isAuthEnabled } from "@/lib/firebase-auth";
import { isFirestoreEnabled, createTournament } from "@/lib/firestore";
import { colors, space } from "@/theme/tokens";

export default function NewTournamentScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const firebaseInitialized = useAuthStore((s) => s.firebaseInitialized);

  const [name, setName] = useState("");
  const [targetPoints, setTargetPoints] = useState("21");
  const [setsToWin, setSetsToWin] = useState("1");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const isFirebase = isAuthEnabled() && isFirestoreEnabled();

  const handleCreate = async () => {
    if (!name.trim()) {
      setError("대회 이름을 입력해 주세요.");
      return;
    }

    const points = parseInt(targetPoints, 10);
    const sets = parseInt(setsToWin, 10);

    if (isNaN(points) || points < 1) {
      setError("올바른 목표 점수를 입력해 주세요.");
      return;
    }

    if (isNaN(sets) || sets < 1) {
      setError("올바른 세트 수를 입력해 주세요.");
      return;
    }

    setLoading(true);
    setError("");

    const result = await createTournament({
      clubId: id!,
      name: name.trim(),
      format: "individual_single_elimination",
      sportId: "badminton",
      targetPoints: points,
      setsToWin: sets,
    });

    setLoading(false);

    if (result.ok && result.tournament) {
      router.replace(`/club/${id}/tournaments/${result.tournament.id}`);
    } else {
      setError(result.error || "대회 생성에 실패했습니다.");
    }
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
        <H>대회 만들기</H>

        <P muted>대회 이름</P>
        <TextInput
          value={name}
          onChangeText={(value) => {
            setName(value);
            setError("");
          }}
          placeholder="제1회 클럽 배드민턴 대회"
          placeholderTextColor={colors.muted}
          style={inputStyle}
        />

        <P muted>목표 점수</P>
        <TextInput
          value={targetPoints}
          onChangeText={setTargetPoints}
          placeholder="21"
          keyboardType="number-pad"
          placeholderTextColor={colors.muted}
          style={inputStyle}
        />

        <P muted>세트 선승</P>
        <TextInput
          value={setsToWin}
          onChangeText={setSetsToWin}
          placeholder="1"
          keyboardType="number-pad"
          placeholderTextColor={colors.muted}
          style={inputStyle}
        />

        <Card style={{ padding: space.md }}>
          <P muted>형식: 싱글 엘리미네이션 (토너먼트)</P>
          <P muted style={{ fontSize: 12, marginTop: 4 }}>
            한 번 지면 탈락하는 토너먼트 방식입니다.
          </P>
        </Card>

        {error ? <P style={{ color: colors.danger }}>{error}</P> : null}

        {loading ? (
          <View style={{ padding: space.md, alignItems: "center" }}>
            <ActivityIndicator color={colors.primary} />
          </View>
        ) : (
          <Btn label="대회 만들기" onPress={handleCreate} disabled={!name.trim()} />
        )}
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
