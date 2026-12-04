import fs from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

const shotDirs = ["/opt/cursor/artifacts", path.join(process.cwd(), "e2e/artifacts")];
for (const dir of shotDirs) fs.mkdirSync(dir, { recursive: true });

async function shot(page: Page, name: string) {
  for (const dir of shotDirs) {
    await page.screenshot({ path: path.join(dir, name), fullPage: true });
  }
}

function watch(page: Page, label: string) {
  page.on("console", (msg) => {
    if (msg.type() === "error") console.log(`[${label} console]`, msg.text());
  });
  page.on("pageerror", (err) => console.log(`[${label} pageerror]`, err.message));
}

async function setNickname(page: Page, name: string) {
  await page.goto("/clubs");
  await expect(page.getByPlaceholder("닉네임")).toBeVisible();
  await page.getByPlaceholder("닉네임").fill(name);
  await page.getByRole("button", { name: "확인" }).click();
  await expect(page.getByRole("link", { name: "클럽 만들기" })).toBeVisible();
}

test("두 익명 사용자가 클럽·대회·실시간 점수를 공유한다", async ({ browser }) => {
  const contextA = await browser.newContext();
  const contextB = await browser.newContext();
  const pageA = await contextA.newPage();
  const pageB = await contextB.newPage();
  watch(pageA, "A");
  watch(pageB, "B");

  await setNickname(pageA, "선수A");
  await shot(pageA, "e2e-01-clubs-empty.png");
  await expect(pageA.getByText("아직 클럽이 없습니다")).toBeVisible();

  await pageA.getByRole("link", { name: "클럽 만들기" }).click();
  await pageA.getByPlaceholder("주말 농구 모임").fill("E2E 배드민턴");
  await pageA.getByRole("button", { name: "클럽 만들기" }).click();
  await expect(pageA.getByTestId("invite-code")).toBeVisible();
  const joinCode = (await pageA.getByTestId("invite-code").innerText()).trim();
  expect(joinCode).toMatch(/^\d{6}$/);
  await shot(pageA, "e2e-02-club-created-code.png");

  await pageA.getByRole("button", { name: "클럽으로 이동" }).click();
  await expect(pageA.getByText("E2E 배드민턴")).toBeVisible();
  await expect(pageA.getByTestId("invite-code")).toHaveText(joinCode);
  await shot(pageA, "e2e-03-club-home-invite.png");
  const clubUrl = pageA.url();
  const clubId = clubUrl.split("/club/")[1]?.split(/[/?#]/)[0];
  expect(clubId).toBeTruthy();

  await pageB.goto(`/club/join?code=${joinCode}`);
  await expect(pageB.getByPlaceholder("000000")).toHaveValue(joinCode);
  await expect(pageB.getByText("E2E 배드민턴")).toBeVisible();
  await pageB.getByPlaceholder("클럽에서 사용할 이름").fill("선수B");
  await shot(pageB, "e2e-04-join-prefilled.png");
  await pageB.getByRole("button", { name: "가입하기" }).click();
  await expect(pageB.getByText("E2E 배드민턴")).toBeVisible();
  await shot(pageB, "e2e-05-b-joined-club.png");

  await pageA.goto(`/club/${clubId}/members`);
  await expect(pageA.getByText("선수B")).toBeVisible();
  await expect(pageA.getByText("선수A")).toBeVisible();
  await shot(pageA, "e2e-06-members.png");

  await pageA.goto(`/club/${clubId}/tournaments/new`);
  await pageA.getByPlaceholder("제1회 클럽 배드민턴 대회").fill("E2E 대회");
  await pageA.getByRole("button", { name: "대회 만들기" }).click();
  await expect(pageA).toHaveURL(/\/tournaments\/(?!new$)[^/?#]+$/);
  await shot(pageA, "e2e-07-tournament-created.png");
  const tournamentUrl = pageA.url();

  await pageA.getByRole("button", { name: "참가 신청 열기" }).click();
  await expect(pageA.getByRole("button", { name: "참가 신청", exact: true })).toBeVisible();

  await pageB.goto(tournamentUrl);
  await pageB.getByRole("button", { name: "참가 신청", exact: true }).click();
  await expect(pageB.getByText("참가 신청됨")).toBeVisible();
  await shot(pageB, "e2e-08-b-applied.png");

  await expect(pageA.getByText("선수B")).toBeVisible();
  await pageA.getByRole("button", { name: "승인" }).click();
  await pageA.getByPlaceholder("홍길동, 김철수").fill("외부1\n외부2");
  await pageA.getByRole("button", { name: "추가" }).click();
  await expect(pageA.getByText("2명 추가됨")).toBeVisible();
  await expect(pageA.getByText(/^\d+\. 외부1$/)).toBeVisible();
  await expect(pageA.getByText(/^\d+\. 외부2$/)).toBeVisible();
  await shot(pageA, "e2e-09-participants.png");

  await pageA.getByRole("button", { name: "대진표 생성" }).click();
  await pageA.getByRole("link", { name: "대진표 보기" }).click();
  await expect(pageA.getByTestId("final-round").getByText("결승", { exact: true })).toBeVisible();
  await shot(pageA, "e2e-10-bracket.png");

  await pageA.getByRole("button", { name: "경기 시작" }).click();
  await pageA.getByRole("link", { name: "스코어 기록" }).click();
  await expect(pageA).toHaveURL(/\/match\//);
  await expect(pageA.getByTestId("score-1-value")).toHaveText("0");
  const side1Name = (await pageA.getByTestId("score-1").innerText()).split("\n")[0]?.trim() ?? "";
  expect(side1Name.length).toBeGreaterThan(0);

  for (const point of [1, 2, 3]) {
    await pageA.getByTestId("score-1").click();
    await expect(pageA.getByTestId("score-1-value")).toHaveText(String(point));
  }
  await shot(pageA, "e2e-11-a-scored-3.png");

  const matchUrl = pageA.url();
  await pageB.goto(matchUrl);
  await expect(pageB.getByTestId("score-1-value")).toHaveText("3");
  await shot(pageB, "e2e-12-b-sees-live-score.png");

  for (let point = 4; point <= 21; point++) {
    await pageA.getByTestId("score-1").click();
    await expect(pageA.getByTestId("score-1-value")).toHaveText(String(point));
  }
  await shot(pageA, "e2e-13-a-match-point.png");

  pageA.once("dialog", (dialog) => dialog.accept());
  await pageA.getByRole("button", { name: new RegExp(`${side1Name} 경기 승리`) }).click();
  await expect(pageB.getByText("경기 완료")).toBeVisible();
  await shot(pageB, "e2e-14-b-match-completed.png");

  const bracketUrl = matchUrl.replace(/\/match\/[^/?#]+.*/, "/bracket");
  await pageA.goto(bracketUrl);
  await expect(pageA.getByTestId("final-round")).toContainText(side1Name);
  await shot(pageA, "e2e-15-winner-advanced.png");
  await pageB.goto(bracketUrl);
  await expect(pageB.getByTestId("final-round")).toContainText(side1Name);
  await shot(pageB, "e2e-16-b-sees-winner.png");

  await contextA.close();
  await contextB.close();
});
