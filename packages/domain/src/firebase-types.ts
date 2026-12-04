/**
 * Firebase/Firestore 데이터 모델
 * Spark 무료 플랜용 클럽 동기화
 */

export type FirebaseClubRole = "owner" | "admin" | "scorer" | "member";
export type FirebaseClubMemberStatus = "pending" | "active" | "rejected" | "removed";

export type TournamentFormat =
  | "individual_single_elimination"
  | "team_single_elimination"
  | "team_round_robin"
  | "group_knockout";

export type TieCompletionMode = "majority" | "play_all";

export type ParticipantStatus = "applied" | "approved" | "rejected" | "cancelled";
export type ParticipantType = "member" | "external";

export type BracketMatchStatus = "pending" | "in_progress" | "completed";

export interface FirebaseClub {
  id: string;
  name: string;
  sportId: string;
  venue?: string;
  /** 6자리 숫자 인증번호. joinCodes/{code}에도 저장됨 */
  inviteCode: string;
  ownerUid: string;
  createdAt: number;
  updatedAt: number;
  /** true면 가입 시 owner/admin 승인 필요. 기본 false (즉시 가입) */
  requireApproval?: boolean;
}

export interface FirebaseClubMember {
  id: string;
  clubId: string;
  uid: string;
  displayName: string;
  email?: string;
  role: FirebaseClubRole;
  status: FirebaseClubMemberStatus;
  joinedAt: number;
  updatedAt: number;
}

export interface FirebaseUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  createdAt: number;
}

export interface FirebaseTournament {
  id: string;
  clubId: string;
  name: string;
  format: TournamentFormat;
  sportId: string;
  targetPoints: number;
  setsToWin: number;
  status: "draft" | "registration" | "in_progress" | "completed";
  createdByUid: string;
  createdAt: number;
  updatedAt: number;
  bracketGenerated: boolean;
  participantCount: number;
  /** 팀전 세부 경기. 개인전은 없다. */
  subMatchTemplates?: FirebaseSubMatchTemplate[];
  /** 과반에서 끝낼지, 세부 경기를 모두 할지 */
  tieCompletion?: TieCompletionMode;
}

export interface FirebaseSubMatchTemplate {
  order: number;
  label: string;
  sideSize: 1 | 2;
}

export interface FirebaseTeam {
  id: string;
  tournamentId: string;
  clubId: string;
  name: string;
  memberIds: string[];
  createdAt: number;
  updatedAt: number;
}

export interface FirebaseTieSubMatch {
  id: string;
  order: number;
  label: string;
  sideSize: 1 | 2;
  team1MemberIds: string[];
  team2MemberIds: string[];
  matchId?: string;
  winnerSide?: 1 | 2;
  score1: number;
  score2: number;
}

export interface FirebaseTie {
  id: string;
  tournamentId: string;
  clubId: string;
  team1Id: string;
  team2Id: string;
  team1Name: string;
  team2Name: string;
  bracketSlotId?: string;
  status: "pending" | "in_progress" | "completed";
  winnerTeamId?: string;
  subMatches: FirebaseTieSubMatch[];
  updatedAt: number;
}

export interface FirebaseParticipant {
  id: string;
  tournamentId: string;
  clubId: string;
  type: ParticipantType;
  uid?: string;
  externalName?: string;
  displayName: string;
  status: ParticipantStatus;
  seed?: number;
  appliedAt: number;
  decidedAt?: number;
  decidedByUid?: string;
}

export interface FirebaseBracketSlot {
  id: string;
  tournamentId: string;
  round: number;
  position: number;
  participant1Id?: string;
  participant2Id?: string;
  matchId?: string;
  tieId?: string;
  winnerId?: string;
  bye: boolean;
}

export interface FirebaseBracketMatch {
  id: string;
  tournamentId: string;
  clubId: string;
  bracketSlotId?: string;
  tieId?: string;
  subMatchId?: string;
  team1Id?: string;
  team2Id?: string;
  round: number;
  position: number;
  participant1Id?: string;
  participant2Id?: string;
  participant1Name: string;
  participant2Name: string;
  score1: number;
  score2: number;
  sets1: number;
  sets2: number;
  currentSet: number;
  setScores: Array<{ score1: number; score2: number; winner?: 1 | 2 }>;
  status: BracketMatchStatus;
  winnerId?: string;
  startedAt?: number;
  completedAt?: number;
  scorerUid?: string;
  updatedAt: number;
}

export interface FirebaseMatchEvent {
  id: string;
  matchId: string;
  type: "point" | "undo" | "set_end" | "match_end";
  participantSide: 1 | 2;
  timestamp: number;
  scorerUid: string;
  payload?: {
    score1?: number;
    score2?: number;
    setNumber?: number;
  };
}

export function generateInviteCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 6; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

export function canManageClub(role?: FirebaseClubRole): boolean {
  return role === "owner" || role === "admin";
}

export function canScore(role?: FirebaseClubRole): boolean {
  return role === "owner" || role === "admin" || role === "scorer";
}

export function roleLabel(role: FirebaseClubRole): string {
  switch (role) {
    case "owner":
      return "소유자";
    case "admin":
      return "관리자";
    case "scorer":
      return "기록원";
    case "member":
      return "멤버";
  }
}

export function memberStatusLabel(status: FirebaseClubMemberStatus): string {
  switch (status) {
    case "pending":
      return "승인 대기";
    case "active":
      return "활성";
    case "rejected":
      return "거절됨";
    case "removed":
      return "제외됨";
  }
}

export function tournamentFormatLabel(format: TournamentFormat): string {
  switch (format) {
    case "individual_single_elimination":
      return "개인 토너먼트";
    case "team_single_elimination":
      return "팀전 토너먼트";
    case "team_round_robin":
      return "팀전 리그";
    case "group_knockout":
      return "조별리그 + 토너먼트";
  }
}

export function participantStatusLabel(status: ParticipantStatus): string {
  switch (status) {
    case "applied":
      return "신청함";
    case "approved":
      return "승인됨";
    case "rejected":
      return "거절됨";
    case "cancelled":
      return "취소됨";
  }
}
