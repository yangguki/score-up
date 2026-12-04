/**
 * Firestore 클럽/토너먼트/대진표/경기 데이터 관리
 * Spark 무료 플랜용 - 읽기 최소화, 배치 쓰기 사용
 *
 * 클럽 가입 흐름:
 * 1. 클럽 생성 시 6자리 인증번호 생성 → joinCodes/{code} 문서에 clubId 저장
 * 2. 가입 시 인증번호 + 닉네임 입력 → joinCodes/{code}로 clubId 조회 → 멤버 문서 생성
 * 3. 보안: joinCodes는 정확한 코드로만 get 가능 (list 불가)
 */

import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  onSnapshot,
  writeBatch,
  serverTimestamp,
  type Unsubscribe,
  type DocumentReference,
} from "firebase/firestore";
import { getFirebaseFirestore, isFirebaseEnabled } from "./firebase";
import { getCurrentUser } from "./firebase-auth";
import type {
  FirebaseClub,
  FirebaseClubMember,
  FirebaseClubRole,
  FirebaseTournament,
  FirebaseParticipant,
  FirebaseBracketSlot,
  FirebaseBracketMatch,
  TournamentFormat,
  ParticipantStatus,
} from "@score-up/domain";

function uuid(): string {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function generateJoinCode(): string {
  const chars = "0123456789";
  let code = "";
  for (let i = 0; i < 6; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

export function isFirestoreEnabled(): boolean {
  return isFirebaseEnabled() && getFirebaseFirestore() !== null;
}

export async function createClub(input: {
  name: string;
  sportId: string;
  venue?: string;
  nickname: string;
  requireApproval?: boolean;
}): Promise<{ ok: boolean; club?: FirebaseClub; joinCode?: string; error?: string }> {
  const db = getFirebaseFirestore();
  const user = getCurrentUser();
  if (!db || !user) {
    return { ok: false, error: "로그인이 필요합니다." };
  }

  const clubId = uuid();
  const joinCode = generateJoinCode();
  const now = Date.now();
  const club: FirebaseClub = {
    id: clubId,
    name: input.name,
    sportId: input.sportId,
    venue: input.venue,
    inviteCode: joinCode,
    ownerUid: user.uid,
    createdAt: now,
    updatedAt: now,
    requireApproval: input.requireApproval ?? false,
  };

  const memberId = `${clubId}_${user.uid}`;
  const member: FirebaseClubMember = {
    id: memberId,
    clubId,
    uid: user.uid,
    displayName: input.nickname,
    role: "owner",
    status: "active",
    joinedAt: now,
    updatedAt: now,
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, "clubs", clubId), club);
    batch.set(doc(db, "clubMembers", memberId), member);
    batch.set(doc(db, "joinCodes", joinCode), { clubId, createdAt: now });
    await batch.commit();
    return { ok: true, club, joinCode };
  } catch (err) {
    console.error("[Firestore] 클럽 생성 실패:", err);
    return { ok: false, error: "클럽 생성에 실패했습니다." };
  }
}

export async function regenerateJoinCode(clubId: string): Promise<{ ok: boolean; joinCode?: string; error?: string }> {
  const db = getFirebaseFirestore();
  const user = getCurrentUser();
  if (!db || !user) {
    return { ok: false, error: "로그인이 필요합니다." };
  }

  try {
    const clubSnap = await getDoc(doc(db, "clubs", clubId));
    if (!clubSnap.exists()) {
      return { ok: false, error: "클럽을 찾을 수 없습니다." };
    }
    const club = clubSnap.data() as FirebaseClub;
    const oldCode = club.inviteCode;

    const newCode = generateJoinCode();
    const now = Date.now();

    const batch = writeBatch(db);
    if (oldCode) {
      batch.delete(doc(db, "joinCodes", oldCode));
    }
    batch.set(doc(db, "joinCodes", newCode), { clubId, createdAt: now });
    batch.update(doc(db, "clubs", clubId), { inviteCode: newCode, updatedAt: now });
    await batch.commit();

    return { ok: true, joinCode: newCode };
  } catch (err) {
    console.error("[Firestore] 인증번호 재생성 실패:", err);
    return { ok: false, error: "인증번호 재생성에 실패했습니다." };
  }
}

export async function getClubIdByJoinCode(joinCode: string): Promise<string | null> {
  const db = getFirebaseFirestore();
  if (!db) return null;

  try {
    const codeDoc = await getDoc(doc(db, "joinCodes", joinCode));
    if (!codeDoc.exists()) return null;
    return codeDoc.data().clubId as string;
  } catch (err) {
    console.error("[Firestore] 인증번호 조회 실패:", err);
    return null;
  }
}

export async function joinClubWithCode(
  joinCode: string,
  nickname: string
): Promise<{ ok: boolean; clubId?: string; error?: string }> {
  const db = getFirebaseFirestore();
  const user = getCurrentUser();
  if (!db || !user) {
    return { ok: false, error: "로그인이 필요합니다." };
  }

  if (!nickname.trim()) {
    return { ok: false, error: "닉네임을 입력해 주세요." };
  }

  const clubId = await getClubIdByJoinCode(joinCode);
  if (!clubId) {
    return { ok: false, error: "인증번호가 올바르지 않습니다." };
  }

  const memberId = `${clubId}_${user.uid}`;
  const existingSnap = await getDoc(doc(db, "clubMembers", memberId));
  if (existingSnap.exists()) {
    const existing = existingSnap.data() as FirebaseClubMember;
    if (existing.status === "active") {
      return { ok: false, error: "이미 클럽 멤버입니다." };
    }
    if (existing.status === "pending") {
      return { ok: false, error: "이미 가입 신청 중입니다." };
    }
  }

  const clubSnap = await getDoc(doc(db, "clubs", clubId));
  if (!clubSnap.exists()) {
    return { ok: false, error: "클럽을 찾을 수 없습니다." };
  }
  const club = clubSnap.data() as FirebaseClub;
  const requireApproval = club.requireApproval ?? false;

  const now = Date.now();
  const member: FirebaseClubMember = {
    id: memberId,
    clubId,
    uid: user.uid,
    displayName: nickname.trim(),
    role: "member",
    status: requireApproval ? "pending" : "active",
    joinedAt: now,
    updatedAt: now,
  };

  try {
    await setDoc(doc(db, "clubMembers", memberId), member);
    return { ok: true, clubId };
  } catch (err) {
    console.error("[Firestore] 클럽 가입 실패:", err);
    return { ok: false, error: "클럽 가입에 실패했습니다." };
  }
}

export async function getClubByInviteCode(inviteCode: string): Promise<FirebaseClub | null> {
  const clubId = await getClubIdByJoinCode(inviteCode);
  if (!clubId) return null;

  const db = getFirebaseFirestore();
  if (!db) return null;

  try {
    const clubSnap = await getDoc(doc(db, "clubs", clubId));
    if (!clubSnap.exists()) return null;
    return clubSnap.data() as FirebaseClub;
  } catch (err) {
    console.error("[Firestore] 클럽 조회 실패:", err);
    return null;
  }
}

export async function requestJoinClub(clubId: string, nickname: string): Promise<{ ok: boolean; error?: string }> {
  const db = getFirebaseFirestore();
  const user = getCurrentUser();
  if (!db || !user) {
    return { ok: false, error: "로그인이 필요합니다." };
  }

  const memberId = `${clubId}_${user.uid}`;
  const existingSnap = await getDoc(doc(db, "clubMembers", memberId));
  if (existingSnap.exists()) {
    const existing = existingSnap.data() as FirebaseClubMember;
    if (existing.status === "active") {
      return { ok: false, error: "이미 클럽 멤버입니다." };
    }
    if (existing.status === "pending") {
      return { ok: false, error: "이미 가입 신청 중입니다." };
    }
  }

  const now = Date.now();
  const member: FirebaseClubMember = {
    id: memberId,
    clubId,
    uid: user.uid,
    displayName: nickname || "멤버",
    role: "member",
    status: "pending",
    joinedAt: now,
    updatedAt: now,
  };

  try {
    await setDoc(doc(db, "clubMembers", memberId), member);
    return { ok: true };
  } catch (err) {
    console.error("[Firestore] 가입 신청 실패:", err);
    return { ok: false, error: "가입 신청에 실패했습니다." };
  }
}

export async function decideJoinRequest(
  memberId: string,
  accept: boolean
): Promise<{ ok: boolean; error?: string }> {
  const db = getFirebaseFirestore();
  if (!db) return { ok: false, error: "Firestore가 설정되지 않았습니다." };

  try {
    const ref = doc(db, "clubMembers", memberId);
    await updateDoc(ref, {
      status: accept ? "active" : "rejected",
      updatedAt: Date.now(),
    });
    return { ok: true };
  } catch (err) {
    console.error("[Firestore] 가입 결정 실패:", err);
    return { ok: false, error: "처리에 실패했습니다." };
  }
}

export async function updateMemberRole(
  memberId: string,
  role: FirebaseClubRole
): Promise<{ ok: boolean; error?: string }> {
  const db = getFirebaseFirestore();
  if (!db) return { ok: false, error: "Firestore가 설정되지 않았습니다." };

  try {
    const ref = doc(db, "clubMembers", memberId);
    await updateDoc(ref, { role, updatedAt: Date.now() });
    return { ok: true };
  } catch (err) {
    console.error("[Firestore] 역할 변경 실패:", err);
    return { ok: false, error: "역할 변경에 실패했습니다." };
  }
}

export async function removeMember(memberId: string): Promise<{ ok: boolean; error?: string }> {
  const db = getFirebaseFirestore();
  if (!db) return { ok: false, error: "Firestore가 설정되지 않았습니다." };

  try {
    const ref = doc(db, "clubMembers", memberId);
    await updateDoc(ref, { status: "removed", updatedAt: Date.now() });
    return { ok: true };
  } catch (err) {
    console.error("[Firestore] 멤버 제외 실패:", err);
    return { ok: false, error: "멤버 제외에 실패했습니다." };
  }
}

export async function createTournament(input: {
  clubId: string;
  name: string;
  format: TournamentFormat;
  sportId: string;
  targetPoints: number;
  setsToWin: number;
}): Promise<{ ok: boolean; tournament?: FirebaseTournament; error?: string }> {
  const db = getFirebaseFirestore();
  const user = getCurrentUser();
  if (!db || !user) {
    return { ok: false, error: "로그인이 필요합니다." };
  }

  const tournamentId = uuid();
  const now = Date.now();
  const tournament: FirebaseTournament = {
    id: tournamentId,
    clubId: input.clubId,
    name: input.name,
    format: input.format,
    sportId: input.sportId,
    targetPoints: input.targetPoints,
    setsToWin: input.setsToWin,
    status: "draft",
    createdByUid: user.uid,
    createdAt: now,
    updatedAt: now,
    bracketGenerated: false,
    participantCount: 0,
  };

  try {
    await setDoc(doc(db, "tournaments", tournamentId), tournament);
    return { ok: true, tournament };
  } catch (err) {
    console.error("[Firestore] 대회 생성 실패:", err);
    return { ok: false, error: "대회 생성에 실패했습니다." };
  }
}

export async function updateTournamentStatus(
  tournamentId: string,
  status: FirebaseTournament["status"]
): Promise<{ ok: boolean; error?: string }> {
  const db = getFirebaseFirestore();
  if (!db) return { ok: false, error: "Firestore가 설정되지 않았습니다." };

  try {
    await updateDoc(doc(db, "tournaments", tournamentId), {
      status,
      updatedAt: Date.now(),
    });
    return { ok: true };
  } catch (err) {
    console.error("[Firestore] 대회 상태 변경 실패:", err);
    return { ok: false, error: "대회 상태 변경에 실패했습니다." };
  }
}

export async function applyToTournament(
  tournamentId: string,
  clubId: string
): Promise<{ ok: boolean; error?: string }> {
  const db = getFirebaseFirestore();
  const user = getCurrentUser();
  if (!db || !user) {
    return { ok: false, error: "로그인이 필요합니다." };
  }

  const existingQ = query(
    collection(db, "participants"),
    where("tournamentId", "==", tournamentId),
    where("uid", "==", user.uid)
  );
  const existingSnap = await getDocs(existingQ);
  if (!existingSnap.empty) {
    const existing = existingSnap.docs[0]!.data() as FirebaseParticipant;
    if (existing.status === "applied" || existing.status === "approved") {
      return { ok: false, error: "이미 신청했습니다." };
    }
  }

  const now = Date.now();
  const participant: FirebaseParticipant = {
    id: uuid(),
    tournamentId,
    clubId,
    type: "member",
    uid: user.uid,
    displayName: user.displayName || user.email || "참가자",
    status: "applied",
    appliedAt: now,
  };

  try {
    await setDoc(doc(db, "participants", participant.id), participant);
    return { ok: true };
  } catch (err) {
    console.error("[Firestore] 참가 신청 실패:", err);
    return { ok: false, error: "참가 신청에 실패했습니다." };
  }
}

export async function addExternalParticipant(input: {
  tournamentId: string;
  clubId: string;
  names: string[];
}): Promise<{ ok: boolean; count: number; error?: string }> {
  const db = getFirebaseFirestore();
  const user = getCurrentUser();
  if (!db || !user) {
    return { ok: false, count: 0, error: "로그인이 필요합니다." };
  }

  const now = Date.now();
  const batch = writeBatch(db);
  let count = 0;

  for (const name of input.names) {
    const trimmed = name.trim();
    if (!trimmed) continue;

    const participant: FirebaseParticipant = {
      id: uuid(),
      tournamentId: input.tournamentId,
      clubId: input.clubId,
      type: "external",
      externalName: trimmed,
      displayName: trimmed,
      status: "approved",
      appliedAt: now,
      decidedAt: now,
      decidedByUid: user.uid,
    };
    batch.set(doc(db, "participants", participant.id), participant);
    count++;
  }

  if (count === 0) {
    return { ok: false, count: 0, error: "추가할 이름이 없습니다." };
  }

  try {
    await batch.commit();
    return { ok: true, count };
  } catch (err) {
    console.error("[Firestore] 외부 참가자 추가 실패:", err);
    return { ok: false, count: 0, error: "외부 참가자 추가에 실패했습니다." };
  }
}

export async function decideParticipant(
  participantId: string,
  accept: boolean
): Promise<{ ok: boolean; error?: string }> {
  const db = getFirebaseFirestore();
  const user = getCurrentUser();
  if (!db || !user) {
    return { ok: false, error: "로그인이 필요합니다." };
  }

  try {
    await updateDoc(doc(db, "participants", participantId), {
      status: accept ? "approved" : "rejected",
      decidedAt: Date.now(),
      decidedByUid: user.uid,
    });
    return { ok: true };
  } catch (err) {
    console.error("[Firestore] 참가자 결정 실패:", err);
    return { ok: false, error: "처리에 실패했습니다." };
  }
}

export async function setParticipantSeed(
  participantId: string,
  seed: number | null
): Promise<{ ok: boolean; error?: string }> {
  const db = getFirebaseFirestore();
  if (!db) return { ok: false, error: "Firestore가 설정되지 않았습니다." };

  try {
    await updateDoc(doc(db, "participants", participantId), {
      seed: seed ?? null,
    });
    return { ok: true };
  } catch (err) {
    console.error("[Firestore] 시드 설정 실패:", err);
    return { ok: false, error: "시드 설정에 실패했습니다." };
  }
}

export async function cancelParticipation(participantId: string): Promise<{ ok: boolean; error?: string }> {
  const db = getFirebaseFirestore();
  if (!db) return { ok: false, error: "Firestore가 설정되지 않았습니다." };

  try {
    await updateDoc(doc(db, "participants", participantId), {
      status: "cancelled",
    });
    return { ok: true };
  } catch (err) {
    console.error("[Firestore] 참가 취소 실패:", err);
    return { ok: false, error: "참가 취소에 실패했습니다." };
  }
}

export async function saveBracket(
  tournamentId: string,
  slots: FirebaseBracketSlot[]
): Promise<{ ok: boolean; error?: string }> {
  const db = getFirebaseFirestore();
  if (!db) return { ok: false, error: "Firestore가 설정되지 않았습니다." };

  try {
    const batch = writeBatch(db);

    const existingQ = query(collection(db, "bracketSlots"), where("tournamentId", "==", tournamentId));
    const existingSnap = await getDocs(existingQ);
    for (const docSnap of existingSnap.docs) {
      batch.delete(docSnap.ref);
    }

    for (const slot of slots) {
      batch.set(doc(db, "bracketSlots", slot.id), { ...slot, tournamentId });
    }

    batch.update(doc(db, "tournaments", tournamentId), {
      bracketGenerated: true,
      updatedAt: Date.now(),
    });

    await batch.commit();
    return { ok: true };
  } catch (err) {
    console.error("[Firestore] 대진표 저장 실패:", err);
    return { ok: false, error: "대진표 저장에 실패했습니다." };
  }
}

export async function createBracketMatch(input: {
  tournamentId: string;
  clubId: string;
  bracketSlotId: string;
  round: number;
  position: number;
  participant1Id?: string;
  participant2Id?: string;
  participant1Name: string;
  participant2Name: string;
}): Promise<{ ok: boolean; match?: FirebaseBracketMatch; error?: string }> {
  const db = getFirebaseFirestore();
  if (!db) return { ok: false, error: "Firestore가 설정되지 않았습니다." };

  const matchId = uuid();
  const now = Date.now();
  const match: FirebaseBracketMatch = {
    id: matchId,
    tournamentId: input.tournamentId,
    clubId: input.clubId,
    bracketSlotId: input.bracketSlotId,
    round: input.round,
    position: input.position,
    participant1Id: input.participant1Id,
    participant2Id: input.participant2Id,
    participant1Name: input.participant1Name,
    participant2Name: input.participant2Name,
    score1: 0,
    score2: 0,
    sets1: 0,
    sets2: 0,
    currentSet: 1,
    setScores: [],
    status: "pending",
    updatedAt: now,
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, "bracketMatches", matchId), match);
    batch.update(doc(db, "bracketSlots", input.bracketSlotId), { matchId });
    await batch.commit();
    return { ok: true, match };
  } catch (err) {
    console.error("[Firestore] 경기 생성 실패:", err);
    return { ok: false, error: "경기 생성에 실패했습니다." };
  }
}

export async function updateMatchScore(
  matchId: string,
  side: 1 | 2
): Promise<{ ok: boolean; error?: string }> {
  const db = getFirebaseFirestore();
  const user = getCurrentUser();
  if (!db || !user) return { ok: false, error: "로그인이 필요합니다." };

  try {
    const ref = doc(db, "bracketMatches", matchId);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      return { ok: false, error: "경기를 찾을 수 없습니다." };
    }

    const match = snap.data() as FirebaseBracketMatch;
    const scoreField = side === 1 ? "score1" : "score2";
    const newScore = (side === 1 ? match.score1 : match.score2) + 1;

    await updateDoc(ref, {
      [scoreField]: newScore,
      status: "in_progress",
      scorerUid: user.uid,
      updatedAt: Date.now(),
    });
    return { ok: true };
  } catch (err) {
    console.error("[Firestore] 점수 업데이트 실패:", err);
    return { ok: false, error: "점수 업데이트에 실패했습니다." };
  }
}

export async function undoMatchScore(
  matchId: string,
  side: 1 | 2
): Promise<{ ok: boolean; error?: string }> {
  const db = getFirebaseFirestore();
  if (!db) return { ok: false, error: "Firestore가 설정되지 않았습니다." };

  try {
    const ref = doc(db, "bracketMatches", matchId);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      return { ok: false, error: "경기를 찾을 수 없습니다." };
    }

    const match = snap.data() as FirebaseBracketMatch;
    const scoreField = side === 1 ? "score1" : "score2";
    const currentScore = side === 1 ? match.score1 : match.score2;
    if (currentScore <= 0) {
      return { ok: false, error: "점수가 0입니다." };
    }

    await updateDoc(ref, {
      [scoreField]: currentScore - 1,
      updatedAt: Date.now(),
    });
    return { ok: true };
  } catch (err) {
    console.error("[Firestore] 점수 취소 실패:", err);
    return { ok: false, error: "점수 취소에 실패했습니다." };
  }
}

export async function completeSet(
  matchId: string,
  winnerSide: 1 | 2
): Promise<{ ok: boolean; error?: string }> {
  const db = getFirebaseFirestore();
  if (!db) return { ok: false, error: "Firestore가 설정되지 않았습니다." };

  try {
    const ref = doc(db, "bracketMatches", matchId);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      return { ok: false, error: "경기를 찾을 수 없습니다." };
    }

    const match = snap.data() as FirebaseBracketMatch;
    const newSetScores = [
      ...match.setScores,
      { score1: match.score1, score2: match.score2, winner: winnerSide },
    ];
    const newSets1 = match.sets1 + (winnerSide === 1 ? 1 : 0);
    const newSets2 = match.sets2 + (winnerSide === 2 ? 1 : 0);

    await updateDoc(ref, {
      setScores: newSetScores,
      sets1: newSets1,
      sets2: newSets2,
      currentSet: match.currentSet + 1,
      score1: 0,
      score2: 0,
      updatedAt: Date.now(),
    });
    return { ok: true };
  } catch (err) {
    console.error("[Firestore] 세트 완료 실패:", err);
    return { ok: false, error: "세트 완료에 실패했습니다." };
  }
}

export async function completeMatch(
  matchId: string,
  winnerId: string
): Promise<{ ok: boolean; error?: string }> {
  const db = getFirebaseFirestore();
  if (!db) return { ok: false, error: "Firestore가 설정되지 않았습니다." };

  try {
    const ref = doc(db, "bracketMatches", matchId);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      return { ok: false, error: "경기를 찾을 수 없습니다." };
    }

    const match = snap.data() as FirebaseBracketMatch;
    const batch = writeBatch(db);

    batch.update(ref, {
      status: "completed",
      winnerId,
      completedAt: Date.now(),
      updatedAt: Date.now(),
    });

    batch.update(doc(db, "bracketSlots", match.bracketSlotId), {
      winnerId,
    });

    await batch.commit();
    return { ok: true };
  } catch (err) {
    console.error("[Firestore] 경기 완료 실패:", err);
    return { ok: false, error: "경기 완료에 실패했습니다." };
  }
}

export function subscribeToClubs(
  callback: (clubs: FirebaseClub[]) => void
): Unsubscribe {
  const db = getFirebaseFirestore();
  const user = getCurrentUser();
  if (!db || !user) {
    callback([]);
    return () => {};
  }

  const q = query(
    collection(db, "clubMembers"),
    where("uid", "==", user.uid),
    where("status", "==", "active")
  );

  return onSnapshot(q, async (snap) => {
    const clubIds = snap.docs.map((d) => (d.data() as FirebaseClubMember).clubId);
    if (clubIds.length === 0) {
      callback([]);
      return;
    }

    const clubs: FirebaseClub[] = [];
    for (const clubId of clubIds) {
      const clubSnap = await getDoc(doc(db, "clubs", clubId));
      if (clubSnap.exists()) {
        clubs.push(clubSnap.data() as FirebaseClub);
      }
    }
    callback(clubs);
  });
}

export function subscribeToClubMembers(
  clubId: string,
  callback: (members: FirebaseClubMember[]) => void
): Unsubscribe {
  const db = getFirebaseFirestore();
  if (!db) {
    callback([]);
    return () => {};
  }

  const q = query(
    collection(db, "clubMembers"),
    where("clubId", "==", clubId),
    orderBy("joinedAt", "asc")
  );

  return onSnapshot(q, (snap) => {
    const members = snap.docs.map((d) => d.data() as FirebaseClubMember);
    callback(members);
  });
}

export function subscribeToTournaments(
  clubId: string,
  callback: (tournaments: FirebaseTournament[]) => void
): Unsubscribe {
  const db = getFirebaseFirestore();
  if (!db) {
    callback([]);
    return () => {};
  }

  const q = query(
    collection(db, "tournaments"),
    where("clubId", "==", clubId),
    orderBy("createdAt", "desc")
  );

  return onSnapshot(q, (snap) => {
    const tournaments = snap.docs.map((d) => d.data() as FirebaseTournament);
    callback(tournaments);
  });
}

export function subscribeToParticipants(
  tournamentId: string,
  callback: (participants: FirebaseParticipant[]) => void
): Unsubscribe {
  const db = getFirebaseFirestore();
  if (!db) {
    callback([]);
    return () => {};
  }

  const q = query(
    collection(db, "participants"),
    where("tournamentId", "==", tournamentId),
    orderBy("appliedAt", "asc")
  );

  return onSnapshot(q, (snap) => {
    const participants = snap.docs.map((d) => d.data() as FirebaseParticipant);
    callback(participants);
  });
}

export function subscribeToBracketSlots(
  tournamentId: string,
  callback: (slots: FirebaseBracketSlot[]) => void
): Unsubscribe {
  const db = getFirebaseFirestore();
  if (!db) {
    callback([]);
    return () => {};
  }

  const q = query(
    collection(db, "bracketSlots"),
    where("tournamentId", "==", tournamentId)
  );

  return onSnapshot(q, (snap) => {
    const slots = snap.docs.map((d) => d.data() as FirebaseBracketSlot);
    callback(slots.sort((a, b) => a.round - b.round || a.position - b.position));
  });
}

export function subscribeToBracketMatch(
  matchId: string,
  callback: (match: FirebaseBracketMatch | null) => void
): Unsubscribe {
  const db = getFirebaseFirestore();
  if (!db) {
    callback(null);
    return () => {};
  }

  return onSnapshot(doc(db, "bracketMatches", matchId), (snap) => {
    if (snap.exists()) {
      callback(snap.data() as FirebaseBracketMatch);
    } else {
      callback(null);
    }
  });
}

export function subscribeToBracketMatches(
  tournamentId: string,
  callback: (matches: FirebaseBracketMatch[]) => void
): Unsubscribe {
  const db = getFirebaseFirestore();
  if (!db) {
    callback([]);
    return () => {};
  }

  const q = query(
    collection(db, "bracketMatches"),
    where("tournamentId", "==", tournamentId)
  );

  return onSnapshot(q, (snap) => {
    const matches = snap.docs.map((d) => d.data() as FirebaseBracketMatch);
    callback(matches.sort((a, b) => a.round - b.round || a.position - b.position));
  });
}
