# SCORE UP — Firebase 설정 가이드

| 항목 | 내용 |
| --- | --- |
| 문서명 | Firebase 클럽 동기화 설정 |
| 버전 | v1.1 |
| 작성일 | 2026-12-04 |
| 상태 | **Phase 1** |
| 담당 | Infra |
| 플랜 | Firebase Spark (무료) |

---

## 1. 개요

SCORE UP에 Firebase를 추가하여 같은 클럽 멤버끼리 대회와 점수를 실시간으로 공유합니다.

**Phase 1 범위:**
- Firebase Auth **Anonymous 로그인** (앱 시작 시 자동, UI 없음)
- 클럽 가입: **6자리 인증번호 + 닉네임** (승인 불필요, 선택적 승인 옵션)
- 클럽 생성/역할 관리 (owner/admin/scorer/member)
- 클럽 자체대회 (개인 싱글엘리미네이션)
- 참가자 관리 (멤버 신청, 외부 참가자 수동 추가, 시드)
- 대진표 자동/수동 생성
- 실시간 스코어링 (Firestore onSnapshot)

**Spark 무료 플랜 제약:**
- Cloud Functions 사용 불가
- 일일 읽기/쓰기 제한 (소규모 클럽에 충분)
- Storage 1GB, Firestore 1GB

**제한사항:**
- 앱 재설치, 데이터 삭제, 새 폰 = 새로운 uid (기존 멤버십 연결 안 됨)
- 소유자가 인증번호로 다시 가입하도록 안내 필요

---

## 2. Firebase 프로젝트 생성

### 2.1 프로젝트 만들기

1. [Firebase Console](https://console.firebase.google.com/) 접속
2. **프로젝트 추가** 클릭
3. 프로젝트 이름: `score-up` (또는 원하는 이름)
4. Google 애널리틱스: 비활성화 (선택)
5. **프로젝트 만들기** 클릭

### 2.2 웹 앱 등록

1. 프로젝트 개요 → **웹 앱 추가** (</> 아이콘)
2. 앱 별명: `score-up-web`
3. Firebase Hosting: 체크 안 함 (S3 사용)
4. **앱 등록** 클릭
5. 표시된 `firebaseConfig` 값을 복사해 둡니다:

```javascript
const firebaseConfig = {
  apiKey: "...",
  authDomain: "...",
  projectId: "...",
  storageBucket: "...",
  messagingSenderId: "...",
  appId: "..."
};
```

---

## 3. Authentication 설정

### 3.1 Anonymous 로그인 활성화

1. Firebase Console → **Authentication** → **Sign-in method**
2. **익명** 클릭
3. **사용 설정** 활성화
4. **저장**

> **참고:** 이메일 링크 로그인은 현재 비활성화되어 있지만, 나중에 계정 연결(linkWithCredential)을 위해 코드가 유지되어 있습니다.

### 3.2 승인된 도메인 추가 (권장)

1. Authentication → **Settings** → **승인된 도메인**
2. **도메인 추가** 클릭
3. CloudFront 도메인 입력: `d1mlafmpbyfjk6.cloudfront.net`
4. 로컬 개발용: `localhost` (기본 포함)

---

## 4. Firestore 설정

### 4.1 데이터베이스 생성

1. Firebase Console → **Firestore Database** → **데이터베이스 만들기**
2. **프로덕션 모드에서 시작** 선택
3. 위치: `asia-northeast3` (서울) 권장
4. **완료**

### 4.2 보안 규칙 배포

저장소 루트에 `firestore.rules` 파일이 있습니다. Firebase CLI로 배포합니다.

```bash
# Firebase CLI 설치 (한 번만)
npm install -g firebase-tools

# Firebase 로그인
firebase login

# 프로젝트 선택
firebase use --add
# 프로젝트 ID 입력 후 별칭 설정 (예: default)

# 보안 규칙과 인덱스를 함께 배포한다.
# 중첩 경로로 바꾼 뒤에는 둘 다 다시 배포해야 한다.
# indexes가 비어 있으면 예전 복합 인덱스는 삭제된다.
firebase deploy --only firestore:rules,firestore:indexes
```

---

## 5. GitHub Secrets 설정

GitHub 저장소 → **Settings** → **Secrets and variables** → **Actions** → **New repository secret**

| Secret 이름 | 값 |
| --- | --- |
| `EXPO_PUBLIC_FIREBASE_API_KEY` | firebaseConfig의 apiKey |
| `EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN` | firebaseConfig의 authDomain |
| `EXPO_PUBLIC_FIREBASE_PROJECT_ID` | firebaseConfig의 projectId |
| `EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET` | firebaseConfig의 storageBucket |
| `EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID` | firebaseConfig의 messagingSenderId |
| `EXPO_PUBLIC_FIREBASE_APP_ID` | firebaseConfig의 appId |
| `EXPO_PUBLIC_AUTH_LINK_URL` | `https://d1mlafmpbyfjk6.cloudfront.net` |

---

## 6. 재배포

```bash
# main 브랜치에 push
git push origin-hub main
```

GitHub Actions가 자동으로:
1. Firebase 환경 변수를 포함하여 웹 빌드
2. S3에 배포

### CloudFront 캐시 무효화 (선택)

배포 후 바로 반영하려면:

```bash
aws cloudfront create-invalidation \
  --distribution-id <DISTRIBUTION_ID> \
  --paths "/*"
```

---

## 7. 로컬 개발

`.env` 파일을 만들어 로컬에서 테스트할 수 있습니다:

```bash
cp .env.example .env
# .env 파일에 Firebase 값 입력
```

```bash
pnpm web
```

**주의:** `.env` 파일은 `.gitignore`에 추가되어 있지 않으면 추가하세요.

---

## 8. 클럽 가입 흐름

### 8.1 클럽 생성

1. 소유자가 클럽 생성 시 **6자리 숫자 인증번호** 자동 생성
2. 인증번호는 `joinCodes/{code}` 문서에 `clubId`와 함께 저장
3. 소유자/관리자는 클럽 설정에서 인증번호 조회 및 재생성 가능

### 8.2 클럽 가입

1. 멤버가 소유자에게 인증번호를 받음 (카톡, 문자 등)
2. 앱에서 "클럽 가입" → 인증번호 + 닉네임 입력
3. 앱이 `joinCodes/{code}` 조회 → clubId 확인
4. 확인되면 `clubs/{clubId}/members/{uid}`와 `users/{uid}/memberships/{clubId}`를 함께 쓴다. 승인 옵션이 꺼져 있으면 즉시 가입된다.

### 8.3 승인 필요 옵션 (선택)

- 클럽 설정에서 `requireApproval: true` 설정 가능
- 활성화하면 가입 시 `status: "pending"` → 소유자/관리자 승인 필요

---

## 9. Fallback 동작

Firebase 환경 변수가 설정되지 않으면:
- 앱은 이 기기 저장만 사용합니다. 데모 시드는 넣지 않고, 빈 화면에서 만들기로 시작합니다.
- 로그인 화면에 "이 기기만" 모드만 표시됩니다
- 클럽 동기화 기능은 비활성화됩니다

저장된 시드가 있는 브라우저는 persist 버전 8에서 빈 상태로 바뀝니다.

로컬에서 익명 로그인과 Firestore를 에뮬레이터로 확인하려면:

```bash
pnpm e2e:firebase
```

에뮬레이터 프로젝트 ID는 `demo-score-up`이다. 프로덕션 `.firebaserc`를 이 값으로 바꾸지 않는다.

---

## 10. 역할 및 권한

| 역할 | 클럽 관리 | 대회 관리 | 참가자 관리 | 스코어 기록 | 조회 |
| --- | --- | --- | --- | --- | --- |
| owner | ✅ | ✅ | ✅ | ✅ | ✅ |
| admin | ❌ | ✅ | ✅ | ✅ | ✅ |
| scorer | ❌ | ❌ | ❌ | ✅ | ✅ |
| member | ❌ | ❌ | ❌ | ❌ | ✅ |

---

## 11. 데이터 구조

### Firestore 컬렉션

```
joinCodes/{code}
  - clubId, clubName, sportId, requireApproval, createdAt
  (보안: 정확한 코드로만 get 가능, list 불가)

clubs/{clubId}
  - name, sportId, venue, inviteCode, ownerUid, requireApproval?,
    createdAt, updatedAt

clubs/{clubId}/members/{uid}
  - id, clubId, uid, displayName, role, status, joinedAt, updatedAt, inviteCode?

users/{uid}/memberships/{clubId}
  - clubId, role, status, updatedAt
  (내 클럽 목록. 본인 또는 그 클럽 관리자만 씀)

clubs/{clubId}/tournaments/{tournamentId}
  - clubId, name, format, sportId, targetPoints, setsToWin, status,
    createdByUid, createdAt, updatedAt, bracketGenerated, participantCount

clubs/{clubId}/tournaments/{tournamentId}/participants/{participantId}
  - tournamentId, clubId, type, uid?, externalName?, displayName,
    status, seed?, appliedAt, decidedAt?, decidedByUid?

clubs/{clubId}/tournaments/{tournamentId}/slots/{slotId}
  - tournamentId, round, position, participant1Id?, participant2Id?,
    matchId?, winnerId?, bye

clubs/{clubId}/tournaments/{tournamentId}/matches/{matchId}
  - tournamentId, clubId, bracketSlotId?, tieId?, subMatchId?, team1Id?, team2Id?,
    round, position, participant1Id?, participant2Id?, participant1Name, participant2Name,
    score1, score2, sets1, sets2, currentSet, setScores[],
    status, winnerId?, startedAt?, completedAt?, scorerUid?, updatedAt

clubs/{clubId}/tournaments/{tournamentId}/teams/{teamId}
  - name, memberIds[]

clubs/{clubId}/tournaments/{tournamentId}/ties/{tieId}
  - team1Id, team2Id, team1Name, team2Name, bracketSlotId?, status, winnerTeamId?,
    subMatches[] (order, label, sideSize, team1MemberIds, team2MemberIds, matchId?, score1, score2, winnerSide?)
```

대회 문서의 팀전 필드는 `format` (`team_single_elimination` | `team_round_robin`), `subMatchTemplates`, `tieCompletion` (`majority` | `play_all`)이다.

규칙이 바뀌었으면 소유자는 `firebase deploy --only firestore:rules` 를 다시 실행해야 한다. 팀전은 복합 인덱스를 추가하지 않는다. 예전 최상위 `clubMembers` / `tournaments` 컬렉션은 더 이상 쓰지 않는다.

---

## 12. 제한사항

### Anonymous Auth 제약

- **앱 재설치** / **데이터 삭제** / **새 폰** = **새로운 uid** 생성
- 기존 멤버십(owner/admin/scorer/member)은 연결되지 않음
- **해결책:** 소유자가 인증번호를 알려주어 다시 가입하도록 안내

### 나중에 계정 연결 (Phase 2+)

코드에 이메일 링크 로그인이 `EMAIL_LINK_ENABLED = false`로 숨겨져 있습니다.
나중에 `linkWithCredential`로 Anonymous 계정을 이메일에 연결하면:
- 같은 uid 유지
- 기존 멤버십 유지
- 기기 변경 시에도 복구 가능

---

## 13. 문제 해결

### Anonymous 로그인이 안 됨
- Firebase Console → Authentication → Sign-in method → 익명 활성화 확인
- 승인된 도메인에 배포 URL 추가 확인

### 인증번호가 올바르지 않습니다
- 6자리 숫자인지 확인
- 소유자에게 최신 인증번호 확인 (재생성했을 수 있음)

### Firestore 권한 오류
- Firebase Console에서 보안 규칙이 배포되었는지 확인
- `firebase deploy --only firestore:rules` 재실행
- 클럽 멤버십이 `active` 상태인지 확인

### 빌드 시 Firebase 오류
- GitHub Secrets가 올바르게 설정되었는지 확인
- Secret 이름의 오타 확인

---

## 14. 다음 단계 (Phase 2 이후)

- [ ] 이메일 연결로 계정 복구 (linkWithCredential)
- [ ] 푸시 알림 (FCM)
- [ ] 오프라인 지원 (Firestore 오프라인 지속성)
- [ ] Expo 네이티브 앱 Firebase 연동
- [ ] 팀 토너먼트 형식
- [ ] 조별리그 + 토너먼트 형식
- [ ] 실시간 스코어보드 TV 모드
