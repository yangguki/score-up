# SCORE UP — Firebase 설정 가이드

| 항목 | 내용 |
| --- | --- |
| 문서명 | Firebase 클럽 동기화 설정 |
| 버전 | v1.0 |
| 작성일 | 2026-12-04 |
| 상태 | **Phase 1** |
| 담당 | Infra |
| 플랜 | Firebase Spark (무료) |

---

## 1. 개요

SCORE UP에 Firebase를 추가하여 같은 클럽 멤버끼리 대회와 점수를 실시간으로 공유합니다.

**Phase 1 범위:**
- Firebase Auth 이메일 링크(패스워드리스) 로그인
- 클럽 생성/초대/가입/역할 관리
- 클럽 자체대회 (개인 싱글엘리미네이션)
- 참가자 관리 (멤버 신청, 외부 참가자 수동 추가, 시드)
- 대진표 자동/수동 생성
- 실시간 스코어링 (Firestore onSnapshot)

**Spark 무료 플랜 제약:**
- Cloud Functions 사용 불가
- 일일 읽기/쓰기 제한 (소규모 클럽에 충분)
- Storage 1GB, Firestore 1GB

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

### 3.1 이메일 링크 로그인 활성화

1. Firebase Console → **Authentication** → **Sign-in method**
2. **이메일/비밀번호** 클릭
3. **이메일 링크(비밀번호 없이 로그인)** 활성화
4. **저장**

### 3.2 승인된 도메인 추가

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

# 보안 규칙 배포
firebase deploy --only firestore:rules

# 인덱스 배포
firebase deploy --only firestore:indexes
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

## 8. Fallback 동작

Firebase 환경 변수가 설정되지 않으면:
- 앱은 기존 로컬 mock 데이터로 동작합니다
- 로그인 화면에 "이 기기만" 모드만 표시됩니다
- 클럽 동기화 기능은 비활성화됩니다

이를 통해 Firebase 설정 없이도 기존 미리보기가 계속 동작합니다.

---

## 9. 역할 및 권한

| 역할 | 클럽 관리 | 대회 관리 | 참가자 관리 | 스코어 기록 | 조회 |
| --- | --- | --- | --- | --- | --- |
| owner | ✅ | ✅ | ✅ | ✅ | ✅ |
| admin | ❌ | ✅ | ✅ | ✅ | ✅ |
| scorer | ❌ | ❌ | ❌ | ✅ | ✅ |
| member | ❌ | ❌ | ❌ | ❌ | ✅ |

---

## 10. 데이터 구조

### Firestore 컬렉션

```
clubs/{clubId}
  - name, sportId, venue, inviteCode, ownerUid, createdAt, updatedAt

clubMembers/{memberId}
  - clubId, uid, displayName, email, role, status, joinedAt, updatedAt

tournaments/{tournamentId}
  - clubId, name, format, sportId, targetPoints, setsToWin, status,
    createdByUid, createdAt, updatedAt, bracketGenerated, participantCount

participants/{participantId}
  - tournamentId, clubId, type, uid?, externalName?, displayName,
    status, seed?, appliedAt, decidedAt?, decidedByUid?

bracketSlots/{slotId}
  - tournamentId, round, position, participant1Id?, participant2Id?,
    matchId?, winnerId?, bye

bracketMatches/{matchId}
  - tournamentId, clubId, bracketSlotId, round, position,
    participant1Id?, participant2Id?, participant1Name, participant2Name,
    score1, score2, sets1, sets2, currentSet, setScores[],
    status, winnerId?, startedAt?, completedAt?, scorerUid?, updatedAt
```

---

## 11. 문제 해결

### 이메일 링크가 오지 않음
- Firebase Console → Authentication → Templates에서 이메일 템플릿 확인
- 스팸함 확인
- 승인된 도메인에 올바른 URL 추가 여부 확인

### 로그인 후 "유효한 로그인 링크가 아닙니다"
- 이메일 링크를 클릭한 브라우저가 링크를 보낸 브라우저와 다르면 발생
- 같은 브라우저/기기에서 링크 클릭 필요

### Firestore 권한 오류
- Firebase Console에서 보안 규칙이 배포되었는지 확인
- `firebase deploy --only firestore:rules` 재실행

### 빌드 시 Firebase 오류
- GitHub Secrets가 올바르게 설정되었는지 확인
- Secret 이름의 오타 확인

---

## 12. 다음 단계 (Phase 2 이후)

- [ ] 푸시 알림 (FCM)
- [ ] 오프라인 지원 (Firestore 오프라인 지속성)
- [ ] Expo 네이티브 앱 Firebase 연동
- [ ] 팀 토너먼트 형식
- [ ] 조별리그 + 토너먼트 형식
- [ ] 실시간 스코어보드 TV 모드
