import { useEffect, useState, useCallback } from "react";
import { Link, Redirect, useLocalSearchParams } from "expo-router";
import { ScrollView, View, Share, Platform, ActivityIndicator, Pressable } from "react-native";
import * as Clipboard from "expo-clipboard";
import {
  canOperateClub,
  memberOf,
  recurrenceLabel,
  sessionStatusLabel,
  voteLabel,
  type FirebaseClub,
  type FirebaseClubMember,
} from "@score-up/domain";
import { Btn, Card, H, P, Pill, Screen, SectionHead } from "@/components/ui";
import { myVoteValue, nextClubSession, sessionLine } from "@/lib/club-home";
import { sportLabel } from "@/lib/match-routes";
import { useAppStore } from "@/store/app-store";
import { useAuthStore } from "@/store/auth-store";
import { isAuthEnabled } from "@/lib/firebase-auth";
import {
  isFirestoreEnabled,
  subscribeToClubMembers,
  regenerateJoinCode,
} from "@/lib/firestore";
import { getFirebaseFirestore } from "@/lib/firebase";
import { doc, getDoc } from "firebase/firestore";
import { colors, space } from "@/theme/tokens";

const APP_URL = "https://d1mlafmpbyfjk6.cloudfront.net";

export default function ClubOverviewScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const accountId = useAppStore((s) => s.accountId);
  const localClub = useAppStore((s) => s.clubs.find((row) => row.id === id));
  const localMembers = useAppStore((s) => s.clubMembers);
  const sessions = useAppStore((s) => s.sessions);
  const votes = useAppStore((s) => s.sessionVotes);

  const firebaseUser = useAuthStore((s) => s.firebaseUser);
  const firebaseInitialized = useAuthStore((s) => s.firebaseInitialized);

  const [firebaseClub, setFirebaseClub] = useState<FirebaseClub | null>(null);
  const [firebaseMembers, setFirebaseMembers] = useState<FirebaseClubMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [joinCode, setJoinCode] = useState<string | null>(null);
  const [regenerating, setRegenerating] = useState(false);
  const [copied, setCopied] = useState(false);

  const isFirebase = isAuthEnabled() && isFirestoreEnabled();

  useEffect(() => {
    if (!isFirebase || !firebaseInitialized || !id) {
      setLoading(false);
      return;
    }

    const db = getFirebaseFirestore();
    if (!db) {
      setLoading(false);
      return;
    }

    const loadClub = async () => {
      try {
        const clubSnap = await getDoc(doc(db, "clubs", id));
        if (clubSnap.exists()) {
          const club = clubSnap.data() as FirebaseClub;
          setFirebaseClub(club);
          setJoinCode(club.inviteCode);
        }
      } catch (err) {
        console.error("[Club] 클럽 조회 실패:", err);
      }
      setLoading(false);
    };

    loadClub();

    const unsubscribe = subscribeToClubMembers(id, (members) => {
      setFirebaseMembers(members);
    });

    return unsubscribe;
  }, [isFirebase, firebaseInitialized, id]);

  const handleCopyCode = useCallback(async () => {
    if (!joinCode) return;
    await Clipboard.setStringAsync(joinCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }, [joinCode]);

  const handleShare = useCallback(async () => {
    if (!joinCode || !firebaseClub) return;

    const message = `[${firebaseClub.name}] SCORE-UP 초대 인증번호: ${joinCode}\n\n${APP_URL}/club/join?code=${joinCode}`;

    if (Platform.OS === "web") {
      if (navigator.share) {
        try {
          await navigator.share({ text: message });
        } catch {
          await Clipboard.setStringAsync(message);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        }
      } else {
        await Clipboard.setStringAsync(message);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
    } else {
      try {
        await Share.share({ message });
      } catch {
        await Clipboard.setStringAsync(message);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
    }
  }, [joinCode, firebaseClub]);

  const handleRegenerate = useCallback(async () => {
    if (!id) return;
    setRegenerating(true);
    const result = await regenerateJoinCode(id);
    if (result.ok && result.joinCode) {
      setJoinCode(result.joinCode);
    }
    setRegenerating(false);
  }, [id]);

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

    if (!firebaseClub) {
      return (
        <Screen>
          <View style={{ padding: space.lg }}>
            <P>클럽을 찾을 수 없습니다.</P>
            <Link href="/clubs" asChild>
              <Btn label="클럽 목록" variant="ghost" style={{ marginTop: space.md }} />
            </Link>
          </View>
        </Screen>
      );
    }

    const myMembership = firebaseMembers.find((m) => m.uid === firebaseUser?.uid);
    const isOwnerOrAdmin = myMembership?.role === "owner" || myMembership?.role === "admin";
    const activeCount = firebaseMembers.filter((m) => m.status === "active").length;

    return (
      <Screen>
        <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md }}>
          <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
            <View style={{ flex: 1 }}>
              <SectionHead
                title={firebaseClub.name}
                hint={`${sportLabel(firebaseClub.sportId)} · 멤버 ${activeCount}`}
              />
              {firebaseClub.venue ? <P muted>{firebaseClub.venue}</P> : null}
            </View>
            {isOwnerOrAdmin ? (
              <Link href={`/club/${id}/settings`} asChild>
                <Btn label="설정" variant="ghost" style={{ minHeight: 44, paddingHorizontal: 12 }} />
              </Link>
            ) : null}
          </View>

          {isOwnerOrAdmin && joinCode ? (
            <Card style={{ padding: space.md, gap: space.sm }}>
              <P muted>초대 인증번호</P>
              <Pressable onPress={handleCopyCode}>
                <H testID="invite-code" style={{ fontSize: 28, letterSpacing: 4, textAlign: "center", marginVertical: space.sm }}>
                  {joinCode}
                </H>
              </Pressable>
              {copied ? <P style={{ color: colors.ok, textAlign: "center" }}>복사됨!</P> : null}
              <View style={{ flexDirection: "row", gap: space.sm }}>
                <View style={{ flex: 1 }}>
                  <Btn label="복사" variant="ghost" onPress={handleCopyCode} />
                </View>
                <View style={{ flex: 1 }}>
                  <Btn label="공유" onPress={handleShare} />
                </View>
              </View>
              <Btn
                label={regenerating ? "생성 중..." : "새 인증번호"}
                variant="ghost"
                onPress={handleRegenerate}
                disabled={regenerating}
              />
              <P muted style={{ fontSize: 12, textAlign: "center" }}>
                인증번호를 공유하면 누구나 클럽에 참여할 수 있습니다.
              </P>
            </Card>
          ) : null}

          <View style={{ flexDirection: "row", gap: space.sm }}>
            <View style={{ flex: 1 }}>
              <Link href={`/club/${id}/members`} asChild>
                <Btn label="멤버" />
              </Link>
            </View>
            <View style={{ flex: 1 }}>
              <Link href={`/club/${id}/tournaments`} asChild>
                <Btn label="대회" variant="ghost" />
              </Link>
            </View>
          </View>

          {isOwnerOrAdmin ? (
            <Link href={`/club/${id}/tournaments/new`} asChild>
              <Btn label="대회 만들기" variant="ghost" />
            </Link>
          ) : null}
        </ScrollView>
      </Screen>
    );
  }

  if (!accountId) return <Redirect href={`/login?next=/club/${id}`} />;

  const club = localClub;
  const members = localMembers;

  if (!club) {
    return (
      <Screen>
        <P>모임을 찾을 수 없습니다.</P>
      </Screen>
    );
  }

  const mine = memberOf(members, club.id, accountId);
  if (!mine || mine.status === "pending") return <Redirect href={`/club/join/${club.inviteToken}`} />;

  const activeCount = members.filter((row) => row.clubId === club.id && row.status === "active").length;
  const next = nextClubSession(club.id, sessions);
  const operate = canOperateClub(mine.role);
  const upcoming = sessions
    .filter((row) => row.clubId === club.id && row.status !== "completed" && row.status !== "cancelled")
    .slice(0, 4);
  const myVote = next ? voteLabel(myVoteValue(next.id, accountId, votes)) : undefined;

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md }}>
        <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
          <View style={{ flex: 1 }}>
            <SectionHead title={club.name} hint={`${sportLabel(club.sportId)} · 멤버 ${activeCount}`} />
            {recurrenceLabel(club) !== "정기 없음" ? <P muted>{recurrenceLabel(club)}</P> : null}
          </View>
          {operate ? (
            <Link href={`/club/${club.id}/settings`} asChild>
              <Btn label="설정" variant="ghost" style={{ minHeight: 44, paddingHorizontal: 12 }} />
            </Link>
          ) : null}
        </View>
        {next ? (
          <Card>
            <P muted>다음 회차</P>
            <H style={{ fontSize: 18, marginTop: 6 }}>{sessionLine(next)}</H>
            {next.venue ? <P muted>{next.venue}</P> : null}
            {next.status === "voting" ? <P style={{ marginTop: 8 }}>내 투표 {myVote}</P> : null}
            <View style={{ flexDirection: "row", gap: 8, marginTop: 12 }}>
              <View style={{ flex: 1 }}>
                <Link href={`/club/${club.id}/sessions/${next.id}`} asChild>
                  <Btn label="회차 열기" />
                </Link>
              </View>
              <View style={{ flex: 1 }}>
                <Link href={`/club/${club.id}/members`} asChild>
                  <Btn label="멤버" variant="ghost" />
                </Link>
              </View>
            </View>
          </Card>
        ) : (
          <Card>
            <P>다음 회차를 만들면 참석 투표를 받을 수 있습니다.</P>
            {operate ? (
              <Link href={`/club/${club.id}/sessions/new`} asChild>
                <Btn label="회차 만들기" style={{ marginTop: 12 }} />
              </Link>
            ) : null}
          </Card>
        )}

        {upcoming.length ? (
          <>
            <H style={{ fontSize: 18 }}>다가오는 회차</H>
            {upcoming.map((session) => {
              const going = votes.filter((row) => row.sessionId === session.id && row.value === "going").length;
              const maybe = votes.filter((row) => row.sessionId === session.id && row.value === "maybe").length;
              return (
                <Link key={session.id} href={`/club/${club.id}/sessions/${session.id}`} asChild>
                  <Card>
                    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                      <P>{sessionLine(session)}</P>
                      <Pill label={sessionStatusLabel(session.status)} />
                    </View>
                    {session.status === "voting" ? (
                      <P muted style={{ marginTop: 6 }}>
                        참석 {going} · 미정 {maybe}
                      </P>
                    ) : null}
                  </Card>
                </Link>
              );
            })}
            <Link href={`/club/${club.id}/sessions`} asChild>
              <Btn label="회차 모두 보기" variant="ghost" />
            </Link>
          </>
        ) : sessions.some((row) => row.clubId === club.id) ? (
          <Link href={`/club/${club.id}/sessions`} asChild>
            <Btn label="회차 모두 보기" variant="ghost" />
          </Link>
        ) : null}

        {operate && next ? (
          <Link href={`/club/${club.id}/sessions/new`} asChild>
            <Btn label="회차 만들기" variant="ghost" />
          </Link>
        ) : null}
        <View style={{ flexDirection: "row", gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Link href={`/club/${club.id}/ranking`} asChild>
              <Btn label="랭킹" variant="ghost" />
            </Link>
          </View>
          <View style={{ flex: 1 }}>
            <Link href={`/club/${club.id}/records`} asChild>
              <Btn label="전적" variant="ghost" />
            </Link>
          </View>
        </View>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Link href={`/club/${club.id}/challenges`} asChild>
              <Btn label="도전" variant="ghost" />
            </Link>
          </View>
          <View style={{ flex: 1 }}>
            <Link href={`/club/${club.id}/ladder/new`} asChild>
              <Btn label="결과 넣기" variant="ghost" />
            </Link>
          </View>
        </View>
      </ScrollView>
    </Screen>
  );
}
