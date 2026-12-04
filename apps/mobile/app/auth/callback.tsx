import { useEffect, useState } from "react";
import { router } from "expo-router";
import { ActivityIndicator, View } from "react-native";
import { H, P, Screen, Btn } from "@/components/ui";
import { completeEmailSignIn, isEmailLinkCallback, getStoredEmail, setStoredEmail } from "@/lib/firebase-auth";
import { useAuthStore } from "@/store/auth-store";
import { colors, space } from "@/theme/tokens";
import { TextInput } from "react-native";

export default function AuthCallbackScreen() {
  const [status, setStatus] = useState<"loading" | "need_email" | "success" | "error">("loading");
  const [error, setError] = useState("");
  const [email, setEmail] = useState("");
  const setFirebaseUser = useAuthStore((s) => s.setFirebaseUser);

  useEffect(() => {
    if (!isEmailLinkCallback()) {
      setStatus("error");
      setError("유효한 로그인 링크가 아닙니다.");
      return;
    }

    const storedEmail = getStoredEmail();
    if (!storedEmail) {
      setStatus("need_email");
      return;
    }

    handleSignIn();
  }, []);

  const handleSignIn = async (manualEmail?: string) => {
    setStatus("loading");
    const emailToUse = manualEmail || getStoredEmail();
    if (!emailToUse) {
      setStatus("need_email");
      return;
    }

    if (manualEmail) {
      setStoredEmail(manualEmail);
    }

    const result = await completeEmailSignIn();
    if (result.ok && result.user) {
      setFirebaseUser(result.user);
      setStatus("success");
      setTimeout(() => {
        router.replace("/");
      }, 1000);
    } else {
      setStatus("error");
      setError(result.error || "로그인에 실패했습니다.");
    }
  };

  if (status === "loading") {
    return (
      <Screen>
        <View style={{ flex: 1, justifyContent: "center", alignItems: "center", padding: space.lg }}>
          <ActivityIndicator size="large" color={colors.primary} />
          <P style={{ marginTop: space.md }}>로그인 중...</P>
        </View>
      </Screen>
    );
  }

  if (status === "need_email") {
    return (
      <Screen>
        <View style={{ flex: 1, justifyContent: "center", padding: space.lg, gap: space.md }}>
          <H>이메일 확인</H>
          <P muted>로그인 링크를 보낸 이메일 주소를 입력해 주세요.</P>
          <TextInput
            value={email}
            onChangeText={setEmail}
            placeholder="이메일"
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            placeholderTextColor={colors.muted}
            style={{
              backgroundColor: colors.surface,
              color: colors.text,
              borderRadius: 12,
              padding: 14,
              borderWidth: 1,
              borderColor: colors.line,
              fontSize: 16,
            }}
          />
          <Btn label="확인" onPress={() => handleSignIn(email)} disabled={!email.includes("@")} />
        </View>
      </Screen>
    );
  }

  if (status === "success") {
    return (
      <Screen>
        <View style={{ flex: 1, justifyContent: "center", alignItems: "center", padding: space.lg }}>
          <H style={{ color: colors.ok }}>로그인 완료</H>
          <P style={{ marginTop: space.md }}>홈으로 이동합니다...</P>
        </View>
      </Screen>
    );
  }

  return (
    <Screen>
      <View style={{ flex: 1, justifyContent: "center", padding: space.lg, gap: space.md }}>
        <H style={{ color: colors.danger }}>로그인 실패</H>
        <P muted>{error}</P>
        <Btn label="홈으로" onPress={() => router.replace("/")} />
      </View>
    </Screen>
  );
}
