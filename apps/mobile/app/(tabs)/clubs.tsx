import { useEffect, useState } from "react";
import { Link, type Href } from "expo-router";
import { Pressable, ScrollView, View, TextInput, ActivityIndicator } from "react-native";
import { accountName, type FirebaseClub } from "@score-up/domain";
import { Btn, Card, H, P, Screen, SectionHead } from "@/components/ui";
import { myClubCards } from "@/lib/club-home";
import { sportLabel } from "@/lib/match-routes";
import { useAppStore } from "@/store/app-store";
import { useAuthStore } from "@/store/auth-store";
import { isAuthEnabled } from "@/lib/firebase-auth";
import { isFirestoreEnabled, subscribeToClubs } from "@/lib/firestore";
import { colors, space } from "@/theme/tokens";

export default function ClubsScreen() {
  const clubs = useAppStore((s) => s.clubs);
  const sessions = useAppStore((s) => s.sessions);
  const votes = useAppStore((s) => s.sessionVotes);
  const members = useAppStore((s) => s.clubMembers);
  const accounts = useAppStore((s) => s.accounts);
  const accountId = useAppStore((s) => s.accountId);
  const name = accountName(accounts, accountId);
  const cards = myClubCards(clubs, sessions, votes, accountId, members);

  const firebaseUser = useAuthStore((s) => s.firebaseUser);
  const firebaseInitialized = useAuthStore((s) => s.firebaseInitialized);
  const nickname = useAuthStore((s) => s.nickname);
  const setNickname = useAuthStore((s) => s.setNickname);

  const [firebaseClubs, setFirebaseClubs] = useState<FirebaseClub[]>([]);
  const [loading, setLoading] = useState(true);
  const [nicknameInput, setNicknameInput] = useState("");
  const [showNicknameInput, setShowNicknameInput] = useState(false);

  const isFirebase = isAuthEnabled() && isFirestoreEnabled();

  useEffect(() => {
    if (!isFirebase || !firebaseInitialized) {
      setLoading(false);
      return;
    }

    if (!firebaseUser) {
      setLoading(false);
      return;
    }

    const unsubscribe = subscribeToClubs((clubs) => {
      setFirebaseClubs(clubs);
      setLoading(false);
    });

    return unsubscribe;
  }, [isFirebase, firebaseUser, firebaseInitialized]);

  const handleSetNickname = () => {
    if (nicknameInput.trim()) {
      setNickname(nicknameInput.trim());
      setShowNicknameInput(false);
    }
  };

  if (isFirebase) {
    if (!firebaseInitialized || loading) {
      return (
        <Screen>
          <View style={{ flex: 1, justifyContent: "center", alignItems: "center" }}>
            <ActivityIndicator color={colors.primary} />
          </View>
        </Screen>
      );
    }

    const needsNickname = !nickname && showNicknameInput;

    return (
      <Screen>
        <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md }}>
          <SectionHead
            title="내 클럽"
            hint={nickname ? `${nickname}` : "닉네임을 설정하세요"}
          />

          {needsNickname ? (
            <Card style={{ padding: space.md, gap: space.sm }}>
              <P>클럽에서 사용할 닉네임을 입력하세요.</P>
              <TextInput
                value={nicknameInput}
                onChangeText={setNicknameInput}
                placeholder="닉네임"
                placeholderTextColor={colors.muted}
                style={inputStyle}
              />
              <Btn label="확인" onPress={handleSetNickname} disabled={!nicknameInput.trim()} />
            </Card>
          ) : (
            <View style={{ flexDirection: "row", gap: space.sm }}>
              <View style={{ flex: 1 }}>
                <Link href="/club/new" asChild>
                  <Btn label="클럽 만들기" />
                </Link>
              </View>
              <View style={{ flex: 1 }}>
                <Link href="/club/join" asChild>
                  <Btn label="인증번호로 참여" variant="ghost" />
                </Link>
              </View>
            </View>
          )}

          {!nickname && !showNicknameInput ? (
            <Btn
              label="닉네임 설정"
              variant="ghost"
              onPress={() => setShowNicknameInput(true)}
            />
          ) : null}

          {firebaseClubs.length === 0 && !needsNickname ? (
            <P muted>아직 클럽이 없습니다. 클럽을 만들거나 인증번호로 참여하세요.</P>
          ) : null}

          {firebaseClubs.map((club) => (
            <Link key={club.id} href={`/club/${club.id}`} asChild>
              <Pressable>
                <Card>
                  <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                    <H style={{ fontSize: 18, flex: 1 }}>{club.name}</H>
                  </View>
                  <P muted style={{ marginTop: 8 }}>
                    {sportLabel(club.sportId)}
                    {club.venue ? ` · ${club.venue}` : ""}
                  </P>
                </Card>
              </Pressable>
            </Link>
          ))}
        </ScrollView>
      </Screen>
    );
  }

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md }}>
        <SectionHead title="내 모임" hint={name ? `${name} · 참석 투표는 회차에서` : "이 기기 이름이 있으면 모임이 보입니다."} />
        {accountId ? (
          <Link href="/club/new" asChild>
            <Btn label="모임 만들기" />
          </Link>
        ) : (
          <>
            <P muted>모임 목록과 투표에는 이 기기 이름이 필요합니다.</P>
            <Link href={"/login?next=/clubs" as Href} asChild>
              <Btn label="시작" />
            </Link>
          </>
        )}
        {accountId && cards.length === 0 ? <P muted>아직 모임이 없습니다. 모임을 만들어 보세요.</P> : null}
        {cards.map(({ club, nextLine, voteLine }) => (
          <Link key={club.id} href={`/club/${club.id}`} asChild>
            <Pressable>
              <Card>
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                  <H style={{ fontSize: 18, flex: 1 }}>{club.name}</H>
                </View>
                <P muted style={{ marginTop: 8 }}>
                  {sportLabel(club.sportId)} · 다음 회차 {nextLine}
                </P>
                {voteLine ? (
                  <P style={{ marginTop: 6, fontWeight: "700" }}>내 투표 {voteLine}</P>
                ) : null}
              </Card>
            </Pressable>
          </Link>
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
