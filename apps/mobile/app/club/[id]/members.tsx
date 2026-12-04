import { useMemo, useState, useEffect } from "react";
import { useLocalSearchParams } from "expo-router";
import { Pressable, ScrollView, View, ActivityIndicator } from "react-native";
import {
  accountName,
  canOperateClub,
  gradeLabel,
  memberOf,
  MEMBER_GRADES,
  type MemberGrade,
  type FirebaseClubMember,
  type FirebaseClubRole,
} from "@score-up/domain";
import { Btn, Card, H, P, Screen } from "@/components/ui";
import { confirmAction } from "@/lib/confirm";
import { copyText } from "@/lib/copy-text";
import { useAppStore } from "@/store/app-store";
import { useAuthStore } from "@/store/auth-store";
import { isAuthEnabled } from "@/lib/firebase-auth";
import {
  isFirestoreEnabled,
  subscribeToClubMembers,
  decideJoinRequest,
  updateMemberRole,
  removeMember,
} from "@/lib/firestore";
import { colors, space } from "@/theme/tokens";

export default function ClubMembersScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const accountId = useAppStore((s) => s.accountId);
  const club = useAppStore((s) => s.clubs.find((row) => row.id === id));
  const accounts = useAppStore((s) => s.accounts);
  const clubMembers = useAppStore((s) => s.clubMembers);
  const localMembers = useMemo(() => clubMembers.filter((row) => row.clubId === id), [clubMembers, id]);
  const decideJoinAt = useAppStore((s) => s.decideJoinAt);
  const setMemberGradeAt = useAppStore((s) => s.setMemberGradeAt);
  const kickMemberAt = useAppStore((s) => s.kickMemberAt);
  const setMemberRoleAt = useAppStore((s) => s.setMemberRoleAt);
  const [notice, setNotice] = useState("");

  const firebaseUser = useAuthStore((s) => s.firebaseUser);
  const firebaseInitialized = useAuthStore((s) => s.firebaseInitialized);
  const [firebaseMembers, setFirebaseMembers] = useState<FirebaseClubMember[]>([]);
  const [loading, setLoading] = useState(true);

  const isFirebase = isAuthEnabled() && isFirestoreEnabled();

  useEffect(() => {
    if (!isFirebase || !firebaseInitialized || !id) {
      setLoading(false);
      return;
    }

    const unsubscribe = subscribeToClubMembers(id, (members) => {
      setFirebaseMembers(members);
      setLoading(false);
    });

    return unsubscribe;
  }, [isFirebase, firebaseInitialized, id]);

  const handleDecideJoin = async (memberId: string, accept: boolean) => {
    const result = await decideJoinRequest(id!, memberId, accept);
    if (!result.ok) {
      setNotice(result.error || "처리에 실패했습니다.");
    }
  };

  const handleUpdateRole = async (memberId: string, role: FirebaseClubRole) => {
    const result = await updateMemberRole(id!, memberId, role);
    if (!result.ok) {
      setNotice(result.error || "역할 변경에 실패했습니다.");
    }
  };

  const handleRemoveMember = async (memberId: string, name: string) => {
    confirmAction("강퇴", `${name}를 클럽에서 내보낼까요?`, async () => {
      const result = await removeMember(id!, memberId);
      if (!result.ok) {
        setNotice(result.error || "강퇴에 실패했습니다.");
      }
    });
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

    const myMembership = firebaseMembers.find((m) => m.uid === firebaseUser?.uid);
    const isOwnerOrAdmin = myMembership?.role === "owner" || myMembership?.role === "admin";
    const isOwner = myMembership?.role === "owner";

    const pending = firebaseMembers.filter((m) => m.status === "pending");
    const active = firebaseMembers.filter((m) => m.status === "active");

    const firebaseRoleLabel = (role: FirebaseClubRole) => {
      switch (role) {
        case "owner": return "소유자";
        case "admin": return "관리자";
        case "scorer": return "기록원";
        case "member": return "멤버";
      }
    };

    return (
      <Screen>
        <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md }}>
          {notice ? (
            <Card style={{ backgroundColor: colors.danger + "20", padding: space.sm }}>
              <P style={{ color: colors.danger }}>{notice}</P>
            </Card>
          ) : null}

          {pending.length > 0 ? (
            <>
              <H style={{ fontSize: 18 }}>대기 중 {pending.length}</H>
              {pending.map((member) => (
                <Card key={member.id}>
                  <P>{member.displayName}</P>
                  {isOwnerOrAdmin ? (
                    <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>
                      <View style={{ flex: 1 }}>
                        <Btn label="수락" onPress={() => handleDecideJoin(member.id, true)} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Btn
                          label="거절"
                          variant="ghost"
                          onPress={() =>
                            confirmAction("가입 거절", "가입 요청을 거절할까요?", () =>
                              handleDecideJoin(member.id, false)
                            )
                          }
                        />
                      </View>
                    </View>
                  ) : null}
                </Card>
              ))}
            </>
          ) : null}

          <H style={{ fontSize: 18 }}>멤버 {active.length}</H>
          {active.map((member) => (
            <Card key={member.id}>
              <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                <P>{member.displayName}</P>
                <P muted>{firebaseRoleLabel(member.role)}</P>
              </View>

              {isOwner && member.role !== "owner" ? (
                <View style={{ gap: 8, marginTop: 10 }}>
                  <View style={{ flexDirection: "row", gap: 8 }}>
                    <RoleChip
                      label="멤버"
                      selected={member.role === "member"}
                      onPress={() => handleUpdateRole(member.id, "member")}
                    />
                    <RoleChip
                      label="기록원"
                      selected={member.role === "scorer"}
                      onPress={() => handleUpdateRole(member.id, "scorer")}
                    />
                    <RoleChip
                      label="관리자"
                      selected={member.role === "admin"}
                      onPress={() => handleUpdateRole(member.id, "admin")}
                    />
                  </View>
                  <Btn
                    label="강퇴"
                    variant="ghost"
                    onPress={() => handleRemoveMember(member.id, member.displayName)}
                  />
                </View>
              ) : null}
            </Card>
          ))}
        </ScrollView>
      </Screen>
    );
  }

  if (!club) {
    return (
      <Screen>
        <P>모임을 찾을 수 없습니다.</P>
      </Screen>
    );
  }

  const members = localMembers;
  const mine = memberOf(members, club.id, accountId);
  const operate = canOperateClub(mine?.role);
  const isOwner = mine?.role === "owner";
  const pending = members.filter((row) => row.status === "pending");
  const active = members.filter((row) => row.status === "active");
  const roleLabel = (role: string) => (role === "owner" ? "모임장" : role === "operator" ? "운영" : "멤버");

  const setGrade = (memberId: string, grade: MemberGrade) => {
    try {
      setMemberGradeAt(memberId, grade);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "급수를 바꾸지 못했습니다.");
    }
  };

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md }}>
        <H>초대 링크</H>
        <Card>
          <P>score-up.app/c/{club.inviteToken}</P>
          <P muted style={{ marginTop: 6 }}>
            가입은 승인 후 멤버가 됩니다.
          </P>
          <Btn
            label="복사"
            variant="ghost"
            style={{ marginTop: 12 }}
            onPress={async () => {
              const ok = await copyText(`/club/join/${club.inviteToken}`);
              setNotice(ok ? "복사됨" : "복사하지 못했습니다");
            }}
          />
          {notice ? <P muted>{notice}</P> : null}
        </Card>

        {pending.length ? (
          <>
            <H style={{ fontSize: 18 }}>대기 {pending.length}</H>
            {pending.map((row) => (
              <Card key={row.id}>
                <P>{accountName(accounts, row.accountId)}</P>
                {operate ? (
                  <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>
                    <View style={{ flex: 1 }}>
                      <Btn label="수락" onPress={() => decideJoinAt(row.id, true)} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Btn
                        label="거절"
                        variant="ghost"
                        onPress={() =>
                          confirmAction("가입 거절", "가입 요청을 거절할까요?", () => decideJoinAt(row.id, false))
                        }
                      />
                    </View>
                  </View>
                ) : null}
              </Card>
            ))}
          </>
        ) : null}

        <H style={{ fontSize: 18 }}>멤버 {active.length}</H>
        {active.map((row) => (
          <Card key={row.id}>
            <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
              <P>{accountName(accounts, row.accountId)}</P>
              <P muted>
                {roleLabel(row.role)} · {gradeLabel(row.grade)}
              </P>
            </View>
            {operate ? (
              <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>
                {MEMBER_GRADES.map((grade) => (
                  <GradeChip
                    key={grade}
                    label={gradeLabel(grade)}
                    selected={row.grade === grade}
                    onPress={() => setGrade(row.id, grade)}
                  />
                ))}
              </View>
            ) : null}
            {isOwner && row.role !== "owner" ? (
              <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>
                <View style={{ flex: 1 }}>
                  <Btn
                    label={row.role === "operator" ? "멤버로" : "운영으로"}
                    variant="ghost"
                    onPress={() => {
                      try {
                        setMemberRoleAt(row.id, row.role === "operator" ? "member" : "operator");
                      } catch (err) {
                        setNotice(err instanceof Error ? err.message : "역할을 바꾸지 못했습니다.");
                      }
                    }}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Btn
                    label="강퇴"
                    variant="ghost"
                    onPress={() =>
                      confirmAction("강퇴", `${accountName(accounts, row.accountId)}를 모임에서 내보낼까요?`, () => {
                        try {
                          kickMemberAt(row.id);
                        } catch (err) {
                          setNotice(err instanceof Error ? err.message : "강퇴하지 못했습니다.");
                        }
                      })
                    }
                  />
                </View>
              </View>
            ) : null}
          </Card>
        ))}
      </ScrollView>
    </Screen>
  );
}

function RoleChip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={{ flex: 1 }}>
      <View
        style={{
          borderWidth: 1,
          borderColor: selected ? colors.primary : colors.line,
          borderRadius: 10,
          paddingVertical: 8,
          alignItems: "center",
          backgroundColor: selected ? colors.primary + "20" : "transparent",
        }}
      >
        <P style={{ color: selected ? colors.primary : colors.text }}>{label}</P>
      </View>
    </Pressable>
  );
}

function GradeChip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={{ flex: 1 }}>
      <View
        style={{
          borderWidth: 1,
          borderColor: selected ? colors.primary : colors.line,
          borderRadius: 10,
          paddingVertical: 8,
          alignItems: "center",
        }}
      >
        <P>{label}</P>
      </View>
    </Pressable>
  );
}
