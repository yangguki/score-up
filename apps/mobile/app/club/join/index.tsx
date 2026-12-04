import { useState, useEffect } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { ScrollView, TextInput, ActivityIndicator, View } from "react-native";
import { Btn, H, P, Screen } from "@/components/ui";
import { useAppStore } from "@/store/app-store";
import { useAuthStore } from "@/store/auth-store";
import { isAuthEnabled } from "@/lib/firebase-auth";
import { isFirestoreEnabled, joinClubWithCode, getClubByInviteCode } from "@/lib/firestore";
import { colors, space } from "@/theme/tokens";

export default function JoinClubScreen() {
  const params = useLocalSearchParams<{ code?: string }>();
  const accountId = useAppStore((s) => s.accountId);
  const nickname = useAuthStore((s) => s.nickname);
  const setNickname = useAuthStore((s) => s.setNickname);
  const requestJoinAt = useAppStore((s) => s.requestJoinAt);
  const clubs = useAppStore((s) => s.clubs);

  const [code, setCode] = useState("");
  const [name, setName] = useState(nickname || "");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [clubPreview, setClubPreview] = useState<{ name: string; sportId: string } | null>(null);

  const isFirebase = isAuthEnabled() && isFirestoreEnabled();

  useEffect(() => {
    if (params.code && isFirebase) {
      const prefillCode = params.code.replace(/\D/g, "").slice(0, 6);
      if (prefillCode.length === 6) {
        handleCodeChange(prefillCode);
      }
    }
  }, [params.code, isFirebase]);

  const handleCodeChange = async (value: string) => {
    const cleaned = value.replace(/\D/g, "").slice(0, 6);
    setCode(cleaned);
    setError("");
    setClubPreview(null);

    if (cleaned.length === 6 && isFirebase) {
      const club = await getClubByInviteCode(cleaned);
      if (club) {
        setClubPreview({ name: club.name, sportId: club.sportId });
      }
    }
  };

  const handleJoin = async () => {
    if (!name.trim()) {
      setError("닉네임을 입력해 주세요.");
      return;
    }

    if (isFirebase) {
      if (code.length !== 6) {
        setError("6자리 인증번호를 입력해 주세요.");
        return;
      }

      setLoading(true);
      setError("");
      const result = await joinClubWithCode(code, name.trim());
      setLoading(false);

      if (result.ok && result.clubId) {
        setNickname(name.trim());
        router.replace(`/club/${result.clubId}` as const);
      } else {
        setError(result.error || "클럽 가입에 실패했습니다.");
      }
    } else {
      const club = clubs.find((c) => c.inviteToken === code);
      if (!club) {
        setError("인증번호가 올바르지 않습니다.");
        return;
      }
      requestJoinAt(code);
      router.replace(`/club/${club.id}` as const);
    }
  };

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md }}>
        <H>클럽 가입</H>
        <P muted>모임장에게 받은 인증번호와 닉네임을 입력하세요.</P>

        <View style={{ gap: space.sm }}>
          <P style={{ fontSize: 14 }}>인증번호 (6자리)</P>
          <TextInput
            value={code}
            onChangeText={handleCodeChange}
            placeholder="000000"
            keyboardType="number-pad"
            maxLength={6}
            placeholderTextColor={colors.muted}
            style={inputStyle}
          />
          {clubPreview ? (
            <P style={{ color: colors.ok, fontSize: 14 }}>
              ✓ {clubPreview.name}
            </P>
          ) : null}
        </View>

        <View style={{ gap: space.sm }}>
          <P style={{ fontSize: 14 }}>닉네임</P>
          <TextInput
            value={name}
            onChangeText={(value) => {
              setName(value);
              setError("");
            }}
            placeholder="클럽에서 사용할 이름"
            placeholderTextColor={colors.muted}
            style={inputStyle}
          />
        </View>

        {error ? <P style={{ color: colors.danger }}>{error}</P> : null}

        {loading ? (
          <ActivityIndicator color={colors.primary} />
        ) : (
          <Btn
            label="가입하기"
            onPress={handleJoin}
            disabled={code.length !== 6 || !name.trim()}
          />
        )}

        <P muted style={{ fontSize: 12 }}>
          인증번호는 모임장 또는 관리자에게 문의하세요.
        </P>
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
  fontSize: 18,
  letterSpacing: 2,
};
