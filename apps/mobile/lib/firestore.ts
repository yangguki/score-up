/**
 * Firestore 클럽/토너먼트/대진표/경기 데이터 관리
 *
 * 경로 (쿼리가 보안 규칙을 통과하도록 클럽 아래에 둔다):
 * - joinCodes/{code}
 * - clubs/{clubId}
 * - clubs/{clubId}/members/{uid}
 * - users/{uid}/memberships/{clubId}
 * - clubs/{clubId}/tournaments/{tournamentId}
 * - clubs/{clubId}/tournaments/{tournamentId}/participants/{participantId}
 * - clubs/{clubId}/tournaments/{tournamentId}/slots/{slotId}
 * - clubs/{clubId}/tournaments/{tournamentId}/matches/{matchId}
 */

import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  query,
  where,
  onSnapshot,
  writeBatch,
  type Unsubscribe,
} from "firebase/firestore";
import { advanceWinner, type FirebaseBracketSlot } from "@score-up/domain";
import { getFirebaseFirestore, isFirebaseEnabled } from "./firebase";
import { getCurrentUser, getStoredNickname } from "./firebase-auth";
import type {
  FirebaseClub,
  FirebaseClubMember,
  FirebaseClubRole,
  FirebaseTournament,
  FirebaseParticipant,
  FirebaseBracketMatch,
  TournamentFormat,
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

function withoutUndefined<T extends Record<string, unknown>>(value: T): T {
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    if (item !== undefined) out[key] = item;
  }
  return out as T;
}

function errorMessage(err: unknown, fallback: string): string {
  console.error(`[Firestore] ${fallback}`, err);
  if (err instanceof Error && err.message) return err.message;
  return fallback;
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
  const requireApproval = input.requireApproval ?? false;
  const club: FirebaseClub = {
    id: clubId,
    name: input.name,
    sportId: input.sportId,
    venue: input.venue,
    inviteCode: joinCode,
    ownerUid: user.uid,
    createdAt: now,
    updatedAt: now,
    requireApproval,
  };

  const member: FirebaseClubMember = {
    id: user.uid,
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
    batch.set(doc(db, "clubs", clubId), withoutUndefined(club as unknown as Record<string, unknown>));
    batch.set(doc(db, "clubs", clubId, "members", user.uid), member);
    batch.set(doc(db, "users", user.uid, "memberships", clubId), {
      clubId,
      role: "owner",
      status: "active",
      updatedAt: now,
    });
    batch.set(doc(db, "joinCodes", joinCode), {
      clubId,
      clubName: input.name,
      sportId: input.sportId,
      requireApproval,
      createdAt: now,
    });
    await batch.commit();
    return { ok: true, club, joinCode };
  } catch (err) {
    return { ok: false, error: errorMessage(err, "클럽 생성에 실패했습니다.") };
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
    batch.set(doc(db, "joinCodes", newCode), {
      clubId,
      clubName: club.name,
      sportId: club.sportId,
      requireApproval: club.requireApproval === true,
      createdAt: now,
    });
    batch.update(doc(db, "clubs", clubId), { inviteCode: newCode, updatedAt: now });
    await batch.commit();

    return { ok: true, joinCode: newCode };
  } catch (err) {
    return { ok: false, error: errorMessage(err, "인증번호 재생성에 실패했습니다.") };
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
  nickname: string,
): Promise<{ ok: boolean; clubId?: string; error?: string }> {
  const db = getFirebaseFirestore();
  const user = getCurrentUser();
  if (!db || !user) {
    return { ok: false, error: "로그인이 필요합니다." };
  }

  if (!nickname.trim()) {
    return { ok: false, error: "닉네임을 입력해 주세요." };
  }

  try {
    const codeSnap = await getDoc(doc(db, "joinCodes", joinCode));
    if (!codeSnap.exists()) {
      return { ok: false, error: "인증번호가 올바르지 않습니다." };
    }
    const codeData = codeSnap.data();
    const clubId = codeData.clubId as string;
    const requireApproval = codeData.requireApproval === true;

    const memberRef = doc(db, "clubs", clubId, "members", user.uid);
    const existingSnap = await getDoc(memberRef);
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
    const status = requireApproval ? "pending" : "active";
    const member: FirebaseClubMember & { inviteCode: string } = {
      id: user.uid,
      clubId,
      uid: user.uid,
      displayName: nickname.trim(),
      role: "member",
      status,
      joinedAt: now,
      updatedAt: now,
      inviteCode: joinCode,
    };

    const batch = writeBatch(db);
    batch.set(memberRef, member);
    batch.set(doc(db, "users", user.uid, "memberships", clubId), {
      clubId,
      role: "member",
      status,
      updatedAt: now,
    });
    await batch.commit();
    return { ok: true, clubId };
  } catch (err) {
    return { ok: false, error: errorMessage(err, "클럽 가입에 실패했습니다.") };
  }
}

export async function getClubByInviteCode(inviteCode: string): Promise<FirebaseClub | null> {
  const db = getFirebaseFirestore();
  if (!db) return null;

  try {
    const codeDoc = await getDoc(doc(db, "joinCodes", inviteCode));
    if (!codeDoc.exists()) return null;
    const data = codeDoc.data();
    const now = typeof data.createdAt === "number" ? data.createdAt : Date.now();
    return {
      id: data.clubId as string,
      name: (data.clubName as string) || "클럽",
      sportId: (data.sportId as string) || "",
      inviteCode,
      ownerUid: "",
      createdAt: now,
      updatedAt: now,
      requireApproval: data.requireApproval === true,
    };
  } catch (err) {
    console.error("[Firestore] 클럽 조회 실패:", err);
    return null;
  }
}

export async function requestJoinClub(
  _clubId: string,
  _nickname: string,
): Promise<{ ok: boolean; error?: string }> {
  return { ok: false, error: "인증번호로 가입해 주세요." };
}

export async function decideJoinRequest(
  clubId: string,
  memberUid: string,
  accept: boolean,
): Promise<{ ok: boolean; error?: string }> {
  const db = getFirebaseFirestore();
  if (!db) return { ok: false, error: "Firestore가 설정되지 않았습니다." };

  const status = accept ? "active" : "rejected";
  const now = Date.now();
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, "clubs", clubId, "members", memberUid), { status, updatedAt: now });
    batch.set(
      doc(db, "users", memberUid, "memberships", clubId),
      { clubId, status, updatedAt: now },
      { merge: true },
    );
    await batch.commit();
    return { ok: true };
  } catch (err) {
    return { ok: false, error: errorMessage(err, "처리에 실패했습니다.") };
  }
}

export async function updateMemberRole(
  clubId: string,
  memberUid: string,
  role: FirebaseClubRole,
): Promise<{ ok: boolean; error?: string }> {
  const db = getFirebaseFirestore();
  if (!db) return { ok: false, error: "Firestore가 설정되지 않았습니다." };

  try {
    const now = Date.now();
    const batch = writeBatch(db);
    batch.update(doc(db, "clubs", clubId, "members", memberUid), { role, updatedAt: now });
    batch.set(doc(db, "users", memberUid, "memberships", clubId), { role, updatedAt: now }, { merge: true });
    await batch.commit();
    return { ok: true };
  } catch (err) {
    return { ok: false, error: errorMessage(err, "역할 변경에 실패했습니다.") };
  }
}

export async function removeMember(clubId: string, memberUid: string): Promise<{ ok: boolean; error?: string }> {
  const db = getFirebaseFirestore();
  if (!db) return { ok: false, error: "Firestore가 설정되지 않았습니다." };

  try {
    const now = Date.now();
    const batch = writeBatch(db);
    batch.update(doc(db, "clubs", clubId, "members", memberUid), { status: "removed", updatedAt: now });
    batch.set(
      doc(db, "users", memberUid, "memberships", clubId),
      { status: "removed", updatedAt: now },
      { merge: true },
    );
    await batch.commit();
    return { ok: true };
  } catch (err) {
    return { ok: false, error: errorMessage(err, "멤버 제외에 실패했습니다.") };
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
    await setDoc(doc(db, "clubs", input.clubId, "tournaments", tournamentId), tournament);
    return { ok: true, tournament };
  } catch (err) {
    return { ok: false, error: errorMessage(err, "대회 생성에 실패했습니다.") };
  }
}

export async function updateTournamentStatus(
  clubId: string,
  tournamentId: string,
  status: FirebaseTournament["status"],
): Promise<{ ok: boolean; error?: string }> {
  const db = getFirebaseFirestore();
  if (!db) return { ok: false, error: "Firestore가 설정되지 않았습니다." };

  try {
    await updateDoc(doc(db, "clubs", clubId, "tournaments", tournamentId), {
      status,
      updatedAt: Date.now(),
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: errorMessage(err, "대회 상태 변경에 실패했습니다.") };
  }
}

export async function applyToTournament(
  tournamentId: string,
  clubId: string,
): Promise<{ ok: boolean; error?: string }> {
  const db = getFirebaseFirestore();
  const user = getCurrentUser();
  if (!db || !user) {
    return { ok: false, error: "로그인이 필요합니다." };
  }

  const participants = collection(db, "clubs", clubId, "tournaments", tournamentId, "participants");
  const existingQ = query(participants, where("uid", "==", user.uid));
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
    displayName: getStoredNickname() || "참가자",
    status: "applied",
    appliedAt: now,
  };

  try {
    await setDoc(doc(participants, participant.id), participant);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: errorMessage(err, "참가 신청에 실패했습니다.") };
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
    batch.set(
      doc(db, "clubs", input.clubId, "tournaments", input.tournamentId, "participants", participant.id),
      participant,
    );
    count++;
  }

  if (count === 0) {
    return { ok: false, count: 0, error: "추가할 이름이 없습니다." };
  }

  try {
    await batch.commit();
    return { ok: true, count };
  } catch (err) {
    return { ok: false, count: 0, error: errorMessage(err, "외부 참가자 추가에 실패했습니다.") };
  }
}

export async function decideParticipant(
  clubId: string,
  tournamentId: string,
  participantId: string,
  accept: boolean,
): Promise<{ ok: boolean; error?: string }> {
  const db = getFirebaseFirestore();
  const user = getCurrentUser();
  if (!db || !user) {
    return { ok: false, error: "로그인이 필요합니다." };
  }

  try {
    await updateDoc(doc(db, "clubs", clubId, "tournaments", tournamentId, "participants", participantId), {
      status: accept ? "approved" : "rejected",
      decidedAt: Date.now(),
      decidedByUid: user.uid,
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: errorMessage(err, "처리에 실패했습니다.") };
  }
}

export async function setParticipantSeed(
  clubId: string,
  tournamentId: string,
  participantId: string,
  seed: number | null,
): Promise<{ ok: boolean; error?: string }> {
  const db = getFirebaseFirestore();
  if (!db) return { ok: false, error: "Firestore가 설정되지 않았습니다." };

  try {
    await updateDoc(doc(db, "clubs", clubId, "tournaments", tournamentId, "participants", participantId), {
      seed: seed ?? null,
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: errorMessage(err, "시드 설정에 실패했습니다.") };
  }
}

export async function cancelParticipation(
  clubId: string,
  tournamentId: string,
  participantId: string,
): Promise<{ ok: boolean; error?: string }> {
  const db = getFirebaseFirestore();
  if (!db) return { ok: false, error: "Firestore가 설정되지 않았습니다." };

  try {
    await updateDoc(doc(db, "clubs", clubId, "tournaments", tournamentId, "participants", participantId), {
      status: "cancelled",
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: errorMessage(err, "참가 취소에 실패했습니다.") };
  }
}

export async function saveBracket(
  clubId: string,
  tournamentId: string,
  slots: FirebaseBracketSlot[],
): Promise<{ ok: boolean; error?: string }> {
  const db = getFirebaseFirestore();
  if (!db) return { ok: false, error: "Firestore가 설정되지 않았습니다." };

  try {
    const slotsCol = collection(db, "clubs", clubId, "tournaments", tournamentId, "slots");
    const existingSnap = await getDocs(slotsCol);
    const batch = writeBatch(db);
    for (const docSnap of existingSnap.docs) {
      batch.delete(docSnap.ref);
    }

    for (const slot of slots) {
      batch.set(
        doc(slotsCol, slot.id),
        withoutUndefined({ ...slot, tournamentId } as unknown as Record<string, unknown>),
      );
    }

    batch.update(doc(db, "clubs", clubId, "tournaments", tournamentId), {
      bracketGenerated: true,
      updatedAt: Date.now(),
    });

    await batch.commit();
    return { ok: true };
  } catch (err) {
    return { ok: false, error: errorMessage(err, "대진표 저장에 실패했습니다.") };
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
    batch.set(
      doc(db, "clubs", input.clubId, "tournaments", input.tournamentId, "matches", matchId),
      withoutUndefined(match as unknown as Record<string, unknown>),
    );
    batch.update(doc(db, "clubs", input.clubId, "tournaments", input.tournamentId, "slots", input.bracketSlotId), {
      matchId,
    });
    await batch.commit();
    return { ok: true, match };
  } catch (err) {
    return { ok: false, error: errorMessage(err, "경기 생성에 실패했습니다.") };
  }
}

function matchRef(clubId: string, tournamentId: string, matchId: string) {
  const db = getFirebaseFirestore();
  if (!db) return null;
  return doc(db, "clubs", clubId, "tournaments", tournamentId, "matches", matchId);
}

export async function updateMatchScore(
  clubId: string,
  tournamentId: string,
  matchId: string,
  side: 1 | 2,
): Promise<{ ok: boolean; error?: string }> {
  const db = getFirebaseFirestore();
  const user = getCurrentUser();
  if (!db || !user) return { ok: false, error: "로그인이 필요합니다." };

  try {
    const ref = matchRef(clubId, tournamentId, matchId);
    if (!ref) return { ok: false, error: "Firestore가 설정되지 않았습니다." };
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
    return { ok: false, error: errorMessage(err, "점수 업데이트에 실패했습니다.") };
  }
}

export async function undoMatchScore(
  clubId: string,
  tournamentId: string,
  matchId: string,
  side: 1 | 2,
): Promise<{ ok: boolean; error?: string }> {
  const db = getFirebaseFirestore();
  if (!db) return { ok: false, error: "Firestore가 설정되지 않았습니다." };

  try {
    const ref = matchRef(clubId, tournamentId, matchId);
    if (!ref) return { ok: false, error: "Firestore가 설정되지 않았습니다." };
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
    return { ok: false, error: errorMessage(err, "점수 취소에 실패했습니다.") };
  }
}

export async function completeSet(
  clubId: string,
  tournamentId: string,
  matchId: string,
  winnerSide: 1 | 2,
): Promise<{ ok: boolean; error?: string }> {
  const db = getFirebaseFirestore();
  if (!db) return { ok: false, error: "Firestore가 설정되지 않았습니다." };

  try {
    const ref = matchRef(clubId, tournamentId, matchId);
    if (!ref) return { ok: false, error: "Firestore가 설정되지 않았습니다." };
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
    return { ok: false, error: errorMessage(err, "세트 완료에 실패했습니다.") };
  }
}

export async function completeMatch(
  clubId: string,
  tournamentId: string,
  matchId: string,
  winnerId: string,
): Promise<{ ok: boolean; error?: string }> {
  const db = getFirebaseFirestore();
  if (!db) return { ok: false, error: "Firestore가 설정되지 않았습니다." };

  try {
    const ref = matchRef(clubId, tournamentId, matchId);
    if (!ref) return { ok: false, error: "Firestore가 설정되지 않았습니다." };
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      return { ok: false, error: "경기를 찾을 수 없습니다." };
    }

    const match = snap.data() as FirebaseBracketMatch;
    const slotsSnap = await getDocs(collection(db, "clubs", clubId, "tournaments", tournamentId, "slots"));
    const slots = slotsSnap.docs.map((row) => row.data() as FirebaseBracketSlot);
    const advanced = advanceWinner(slots, match.bracketSlotId, winnerId);
    const batch = writeBatch(db);

    batch.update(ref, {
      status: "completed",
      winnerId,
      completedAt: Date.now(),
      updatedAt: Date.now(),
    });

    for (const slot of advanced) {
      batch.set(
        doc(db, "clubs", clubId, "tournaments", tournamentId, "slots", slot.id),
        withoutUndefined({ ...slot, tournamentId } as unknown as Record<string, unknown>),
      );
    }

    await batch.commit();
    return { ok: true };
  } catch (err) {
    return { ok: false, error: errorMessage(err, "경기 완료에 실패했습니다.") };
  }
}

export function subscribeToClubs(callback: (clubs: FirebaseClub[]) => void): Unsubscribe {
  const db = getFirebaseFirestore();
  const user = getCurrentUser();
  if (!db || !user) {
    callback([]);
    return () => {};
  }

  const loadClubs = async (snap: { docs: { id: string; data: () => Record<string, unknown> }[] }) => {
    const clubs: FirebaseClub[] = [];
    for (const membership of snap.docs) {
      const data = membership.data();
      if (data.status !== "active") continue;
      const clubId = typeof data.clubId === "string" ? data.clubId : membership.id;
      try {
        const clubSnap = await getDoc(doc(db, "clubs", clubId));
        if (clubSnap.exists()) clubs.push(clubSnap.data() as FirebaseClub);
      } catch (err) {
        console.error("[Firestore] 클럽 조회 실패:", clubId, err);
      }
    }
    return clubs;
  };

  return onSnapshot(
    collection(db, "users", user.uid, "memberships"),
    async (snap) => {
      if (snap.metadata.hasPendingWrites) return;
      try {
        const activeCount = snap.docs.filter((row) => row.data().status === "active").length;
        let clubs = await loadClubs(snap);
        if (clubs.length < activeCount) {
          await new Promise((resolve) => setTimeout(resolve, 400));
          clubs = await loadClubs(snap);
        }
        callback(clubs);
      } catch (err) {
        console.error("[Firestore] 클럽 목록 조회 실패:", err);
      }
    },
    (err) => {
      console.error("[Firestore] 클럽 목록 구독 실패:", err);
      callback([]);
    },
  );
}

export function subscribeToClubMembers(
  clubId: string,
  callback: (members: FirebaseClubMember[]) => void,
): Unsubscribe {
  const db = getFirebaseFirestore();
  if (!db) {
    callback([]);
    return () => {};
  }

  return onSnapshot(collection(db, "clubs", clubId, "members"), (snap) => {
    const members = snap.docs.map((row) => row.data() as FirebaseClubMember);
    members.sort((a, b) => a.joinedAt - b.joinedAt);
    callback(members);
  });
}

export function subscribeToTournaments(
  clubId: string,
  callback: (tournaments: FirebaseTournament[]) => void,
): Unsubscribe {
  const db = getFirebaseFirestore();
  if (!db) {
    callback([]);
    return () => {};
  }

  return onSnapshot(collection(db, "clubs", clubId, "tournaments"), (snap) => {
    const tournaments = snap.docs.map((row) => row.data() as FirebaseTournament);
    tournaments.sort((a, b) => b.createdAt - a.createdAt);
    callback(tournaments);
  });
}

export function subscribeToParticipants(
  clubId: string,
  tournamentId: string,
  callback: (participants: FirebaseParticipant[]) => void,
): Unsubscribe {
  const db = getFirebaseFirestore();
  if (!db) {
    callback([]);
    return () => {};
  }

  return onSnapshot(collection(db, "clubs", clubId, "tournaments", tournamentId, "participants"), (snap) => {
    const participants = snap.docs.map((row) => row.data() as FirebaseParticipant);
    participants.sort((a, b) => a.appliedAt - b.appliedAt);
    callback(participants);
  });
}

export function subscribeToBracketSlots(
  clubId: string,
  tournamentId: string,
  callback: (slots: FirebaseBracketSlot[]) => void,
): Unsubscribe {
  const db = getFirebaseFirestore();
  if (!db) {
    callback([]);
    return () => {};
  }

  return onSnapshot(collection(db, "clubs", clubId, "tournaments", tournamentId, "slots"), (snap) => {
    const slots = snap.docs.map((row) => row.data() as FirebaseBracketSlot);
    callback(slots.sort((a, b) => a.round - b.round || a.position - b.position));
  });
}

export function subscribeToBracketMatch(
  clubId: string,
  tournamentId: string,
  matchId: string,
  callback: (match: FirebaseBracketMatch | null) => void,
): Unsubscribe {
  const db = getFirebaseFirestore();
  if (!db) {
    callback(null);
    return () => {};
  }

  return onSnapshot(doc(db, "clubs", clubId, "tournaments", tournamentId, "matches", matchId), (snap) => {
    callback(snap.exists() ? (snap.data() as FirebaseBracketMatch) : null);
  });
}

export function subscribeToBracketMatches(
  clubId: string,
  tournamentId: string,
  callback: (matches: FirebaseBracketMatch[]) => void,
): Unsubscribe {
  const db = getFirebaseFirestore();
  if (!db) {
    callback([]);
    return () => {};
  }

  return onSnapshot(collection(db, "clubs", clubId, "tournaments", tournamentId, "matches"), (snap) => {
    const matches = snap.docs.map((row) => row.data() as FirebaseBracketMatch);
    callback(matches.sort((a, b) => a.round - b.round || a.position - b.position));
  });
}

export async function getTournament(clubId: string, tournamentId: string): Promise<FirebaseTournament | null> {
  const db = getFirebaseFirestore();
  if (!db) return null;
  const snap = await getDoc(doc(db, "clubs", clubId, "tournaments", tournamentId));
  return snap.exists() ? (snap.data() as FirebaseTournament) : null;
}
