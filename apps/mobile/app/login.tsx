import { useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { ScrollView, TextInput, View, ActivityIndicator } from "react-native";
import { Btn, H, P, Screen, Card } from "@/components/ui";
import { useAppStore } from "@/store/app-store";
import { useAuthStore } from "@/store/auth-store";
import { isAuthEnabled, EMAIL_LINK_ENABLED, sendEmailLink } from "@/lib/firebase-auth";
import { colors, space } from "@/theme/tokens";

type Mode = "choose" | "local" | "email" | "email_sent";

export default function LoginScreen() {
  const params = useLocalSearchParams<{ next?: string }>();
  const signInAs = useAppStore((s) => s.signInAs);
  const setNickname = useAuthStore((s) => s.setNickname);
  const firebaseInitialized = useAuthStore((s) => s.firebaseInitialized);
  const [mode, setMode] = useState<Mode>(isAuthEnabled() && EMAIL_LINK_ENABLED ? "choose" : "local");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const submitLocal = () => {
    try {
      if (isAuthEnabled()) {
        setNickname(name);
      } else {
        signInAs(name);
      }
      const next = typeof params.next === "string" && params.next.startsWith("/") ? params.next : "/";
      router.replace(next as "/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "이름을 입력하세요.");
    }
  };

  const submitEmail = async () => {
    setLoading(true);
    setError("");
    const result = await sendEmailLink(email);
    setLoading(false);
    if (result.ok) {
      setMode("email_sent");
    } else {
      setError(result.error || "이메일 전송에 실패했습니다.");
    }
  };

  if (mode === "choose" && EMAIL_LINK_ENABLED) {
    return (
      <Screen>
        <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md }}>
          <H>시작</H>
          <P muted>로그인 방법을 선택하세요.</P>

          <Card style={{ padding: space.md, gap: space.sm }}>
            <H style={{ fontSize: 16 }}>클럽 동기화</H>
            <P muted style={{ fontSize: 14 }}>
              이메일 링크로 로그인하면 같은 클럽 멤버와 대회·점수를 공유할 수 있습니다.
            </P>
            <Btn label="이메일로 로그인" onPress={() => setMode("email")} />
          </Card>

          <Card style={{ padding: space.md, gap: space.sm }}>
            <H style={{ fontSize: 16 }}>이 기기만</H>
            <P muted style={{ fontSize: 14 }}>
              이름을 입력하면 이 기기에서만 사용할 수 있습니다.
            </P>
            <Btn label="이름으로 시작" variant="ghost" onPress={() => setMode("local")} />
          </Card>
        </ScrollView>
      </Screen>
    );
  }

  if (mode === "email" && EMAIL_LINK_ENABLED) {
    return (
      <Screen>
        <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md }}>
          <H>이메일 로그인</H>
          <P muted>이메일 주소를 입력하면 로그인 링크를 보내드립니다.</P>
          <TextInput
            value={email}
            onChangeText={(value) => {
              setEmail(value);
              setError("");
            }}
            placeholder="이메일"
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            placeholderTextColor={colors.muted}
            style={inputStyle}
          />
          {error ? <P style={{ color: colors.danger }}>{error}</P> : null}
          {loading ? (
            <ActivityIndicator color={colors.primary} />
          ) : (
            <Btn label="로그인 링크 받기" onPress={submitEmail} disabled={!email.includes("@")} />
          )}
          <Btn label="뒤로" variant="ghost" onPress={() => setMode("choose")} />
        </ScrollView>
      </Screen>
    );
  }

  if (mode === "email_sent" && EMAIL_LINK_ENABLED) {
    return (
      <Screen>
        <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md }}>
          <H>이메일을 확인하세요</H>
          <P muted>
            {email}로 로그인 링크를 보냈습니다.{"\n"}
            이메일의 링크를 클릭하면 로그인됩니다.
          </P>
          <P muted style={{ fontSize: 12 }}>
            이메일이 오지 않으면 스팸함을 확인하거나 다시 시도해 주세요.
          </P>
          <Btn label="다시 보내기" variant="ghost" onPress={() => setMode("email")} />
          <Btn label="홈으로" variant="ghost" onPress={() => router.replace("/")} />
        </ScrollView>
      </Screen>
    );
  }

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md }}>
        <H>시작</H>
        <P muted>
          {isAuthEnabled()
            ? "이 기기에서 사용할 이름을 입력하세요."
            : "이 기기 이름입니다. 서버 계정은 없습니다."}
        </P>
        <TextInput
          value={name}
          onChangeText={(value) => {
            setName(value);
            setError("");
          }}
          placeholder="이름"
          placeholderTextColor={colors.muted}
          style={inputStyle}
        />
        {error ? <P style={{ color: colors.danger }}>{error}</P> : null}
        <Btn label="시작" onPress={submitLocal} disabled={!name.trim()} />
        {isAuthEnabled() && EMAIL_LINK_ENABLED ? (
          <Btn label="이메일로 로그인" variant="ghost" onPress={() => setMode("choose")} />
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
