import { useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { ScrollView, TextInput, View, ActivityIndicator } from "react-native";
import {
  customSubMatchTemplates,
  defaultSubMatchTemplates,
  isTeamFormat,
  type TieCompletionMode,
  type TournamentFormat,
} from "@score-up/domain";
import { Btn, Card, H, P, Screen } from "@/components/ui";
import { useAuthStore } from "@/store/auth-store";
import { createTournament } from "@/lib/firestore";
import { colors, space } from "@/theme/tokens";

const FORMATS: { id: TournamentFormat; label: string; hint: string }[] = [
  { id: "individual_single_elimination", label: "개인 토너먼트", hint: "한 번 지면 탈락합니다." },
  { id: "team_single_elimination", label: "팀전 토너먼트", hint: "팀 대항전을 토너먼트로 진행합니다." },
  { id: "team_round_robin", label: "팀전 리그", hint: "모든 팀이 한 번씩 만나고 순위로 정합니다." },
];

export default function NewTournamentScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const firebaseInitialized = useAuthStore((s) => s.firebaseInitialized);

  const [name, setName] = useState("");
  const [targetPoints, setTargetPoints] = useState("21");
  const [setsToWin, setSetsToWin] = useState("1");
  const [format, setFormat] = useState<TournamentFormat>("individual_single_elimination");
  const [templateMode, setTemplateMode] = useState<"default" | "custom">("default");
  const [customCount, setCustomCount] = useState("3");
  const [tieCompletion, setTieCompletion] = useState<TieCompletionMode>("majority");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const team = isTeamFormat(format);

  const handleCreate = async () => {
    if (!name.trim()) {
      setError("대회 이름을 입력해 주세요.");
      return;
    }

    const points = parseInt(targetPoints, 10);
    const sets = parseInt(setsToWin, 10);
    const count = parseInt(customCount, 10);

    if (isNaN(points) || points < 1) {
      setError("올바른 목표 점수를 입력해 주세요.");
      return;
    }

    if (isNaN(sets) || sets < 1) {
      setError("올바른 세트 수를 입력해 주세요.");
      return;
    }

    if (team && templateMode === "custom" && (isNaN(count) || count < 1)) {
      setError("세부 경기 수를 입력해 주세요.");
      return;
    }

    setLoading(true);
    setError("");

    const result = await createTournament({
      clubId: id!,
      name: name.trim(),
      format,
      sportId: "badminton",
      targetPoints: points,
      setsToWin: sets,
      subMatchTemplates: team
        ? templateMode === "default"
          ? defaultSubMatchTemplates()
          : customSubMatchTemplates(count)
        : undefined,
      tieCompletion: team ? tieCompletion : undefined,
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

        <P muted>형식</P>
        {FORMATS.map((option) => (
          <Btn
            key={option.id}
            label={option.label}
            variant={format === option.id ? "primary" : "ghost"}
            onPress={() => setFormat(option.id)}
          />
        ))}
        <P muted>{FORMATS.find((option) => option.id === format)?.hint}</P>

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

        {team ? (
          <Card style={{ padding: space.md, gap: space.sm }}>
            <P>세부 경기</P>
            <Btn
              label="기본 3경기"
              variant={templateMode === "default" ? "primary" : "ghost"}
              onPress={() => setTemplateMode("default")}
            />
            <P muted>복식1, 복식2, 단식</P>
            <Btn
              label="경기 수 지정"
              variant={templateMode === "custom" ? "primary" : "ghost"}
              onPress={() => setTemplateMode("custom")}
            />
            {templateMode === "custom" ? (
              <TextInput
                value={customCount}
                onChangeText={setCustomCount}
                placeholder="3"
                keyboardType="number-pad"
                placeholderTextColor={colors.muted}
                style={inputStyle}
              />
            ) : null}
            <P>대항전 종료</P>
            <Btn
              label="과반이면 종료"
              variant={tieCompletion === "majority" ? "primary" : "ghost"}
              onPress={() => setTieCompletion("majority")}
            />
            <Btn
              label="전 경기"
              variant={tieCompletion === "play_all" ? "primary" : "ghost"}
              onPress={() => setTieCompletion("play_all")}
            />
          </Card>
        ) : null}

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
