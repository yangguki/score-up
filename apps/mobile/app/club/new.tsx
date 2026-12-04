import { useState } from "react";
import { Redirect, router } from "expo-router";
import { Pressable, ScrollView, TextInput, ActivityIndicator, View } from "react-native";
import { type ClubSportId } from "@score-up/domain";
import { Btn, Card, H, P, Screen } from "@/components/ui";
import { sportLabel } from "@/lib/match-routes";
import { useAppStore } from "@/store/app-store";
import { useAuthStore } from "@/store/auth-store";
import { isAuthEnabled } from "@/lib/firebase-auth";
import { isFirestoreEnabled, createClub as firestoreCreateClub } from "@/lib/firestore";
import { colors, space } from "@/theme/tokens";

const CLUB_SPORTS: { id: ClubSportId; line: string; nameHint: string; venueHint: string }[] = [
  { id: "basketball", line: "5대5 · 인원 미달 시 4대4", nameHint: "주말 농구 모임", venueHint: "시민체육관 3코트" },
  { id: "volleyball", line: "6대6 · 인원 미달 시 4대4", nameHint: "화요일 배구", venueHint: "시민체육관 배구장" },
  { id: "futsal", line: "5대5 · 인원 미달 시 4대4", nameHint: "목요일 풋살", venueHint: "실내풋살장 A" },
  { id: "table-tennis", line: "단식 · 복식 한 판", nameHint: "금요일 탁구", venueHint: "시민체육관 탁구장" },
  { id: "badminton", line: "단식 · 복식 한 판", nameHint: "수요일 배드민턴", venueHint: "시민체육관 배드민턴장" },
];

export default function NewClubScreen() {
  const accountId = useAppStore((s) => s.accountId);
  const createClubAt = useAppStore((s) => s.createClubAt);
  const firebaseUser = useAuthStore((s) => s.firebaseUser);
  const nickname = useAuthStore((s) => s.nickname);
  const setNickname = useAuthStore((s) => s.setNickname);

  const [sportId, setSportId] = useState<ClubSportId>("basketball");
  const [name, setName] = useState("");
  const [venue, setVenue] = useState("");
  const [nicknameInput, setNicknameInput] = useState(nickname || "");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [createdJoinCode, setCreatedJoinCode] = useState<string | null>(null);
  const [createdClubId, setCreatedClubId] = useState<string | null>(null);

  const isFirebase = isAuthEnabled() && isFirestoreEnabled();

  if (!isFirebase && !accountId) return <Redirect href={"/login?next=/club/new"} />;

  const hint = CLUB_SPORTS.find((sport) => sport.id === sportId) ?? CLUB_SPORTS[0]!;

  const submit = async () => {
    if (!name.trim()) {
      setError("클럽 이름을 입력해 주세요.");
      return;
    }

    if (isFirebase) {
      if (!nicknameInput.trim()) {
        setError("닉네임을 입력해 주세요.");
        return;
      }

      setLoading(true);
      setError("");

      const result = await firestoreCreateClub({
        name: name.trim(),
        sportId,
        venue: venue.trim() || undefined,
        nickname: nicknameInput.trim(),
      });

      setLoading(false);

      if (result.ok && result.club && result.joinCode) {
        setNickname(nicknameInput.trim());
        setCreatedJoinCode(result.joinCode);
        setCreatedClubId(result.club.id);
      } else {
        setError(result.error || "클럽 생성에 실패했습니다.");
      }
    } else {
      try {
        const id = createClubAt({ name, venue, sportId });
        router.replace(`/club/${id}`);
      } catch (err) {
        setError(err instanceof Error ? err.message : "모임을 만들지 못했습니다.");
      }
    }
  };

  if (createdJoinCode && createdClubId) {
    return (
      <Screen>
        <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md }}>
          <H>클럽 생성 완료!</H>
          <Card style={{ padding: space.lg, alignItems: "center", gap: space.md }}>
            <P>클럽 인증번호</P>
            <H testID="invite-code" style={{ fontSize: 32, letterSpacing: 4 }}>{createdJoinCode}</H>
            <P muted style={{ textAlign: "center" }}>
              이 인증번호를 멤버들에게 공유하세요.{"\n"}
              멤버들이 이 번호로 클럽에 참여할 수 있습니다.
            </P>
          </Card>
          <Btn
            label="클럽으로 이동"
            onPress={() => router.replace(`/club/${createdClubId}`)}
          />
        </ScrollView>
      </Screen>
    );
  }

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md }}>
        <H>종목</H>
        {CLUB_SPORTS.map((sport) => (
          <Pressable key={sport.id} onPress={() => setSportId(sport.id)}>
            <Card style={sportId === sport.id ? { borderColor: colors.primary } : undefined}>
              <H style={{ fontSize: 18 }}>{sportLabel(sport.id)}</H>
              <P muted>{sport.line}</P>
            </Card>
          </Pressable>
        ))}

        <P muted>클럽 이름</P>
        <TextInput
          value={name}
          onChangeText={(value) => {
            setName(value);
            setError("");
          }}
          placeholder={hint.nameHint}
          placeholderTextColor={colors.muted}
          style={inputStyle}
        />

        <P muted>기본 장소 (선택)</P>
        <TextInput
          value={venue}
          onChangeText={setVenue}
          placeholder={hint.venueHint}
          placeholderTextColor={colors.muted}
          style={inputStyle}
        />

        {isFirebase ? (
          <>
            <P muted>내 닉네임</P>
            <TextInput
              value={nicknameInput}
              onChangeText={(value) => {
                setNicknameInput(value);
                setError("");
              }}
              placeholder="클럽에서 사용할 이름"
              placeholderTextColor={colors.muted}
              style={inputStyle}
            />
          </>
        ) : null}

        {error ? <P style={{ color: colors.danger }}>{error}</P> : null}

        {loading ? (
          <View style={{ padding: space.md, alignItems: "center" }}>
            <ActivityIndicator color={colors.primary} />
          </View>
        ) : (
          <Btn
            label={isFirebase ? "클럽 만들기" : "모임 만들기"}
            onPress={submit}
            disabled={!name.trim() || (isFirebase && !nicknameInput.trim())}
          />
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
