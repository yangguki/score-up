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

async function pickSide(page: Page, order: number, side: 1 | 2) {
  const picks = page.getByTestId(`pick-${order}-${side}`);
  await expect(picks).toHaveCount(2);
  await picks.nth(0).click();
  await picks.nth(1).click();
}

async function playSubMatch(page: Page, order: number) {
  await pickSide(page, order, 1);
  await pickSide(page, order, 2);
  await expect(page.getByTestId(`score-sub-${order}`)).toBeEnabled();
  await page.getByTestId(`score-sub-${order}`).click();
  await expect(page).toHaveURL(/\/match\//);
  await expect(page.getByTestId("score-1-value")).toHaveText("0");
  await page.getByTestId("score-1").click();
  await expect(page.getByTestId("score-1-value")).toHaveText("1");
  await page.getByTestId("score-1").click();
  await expect(page.getByTestId("score-1-value")).toHaveText("2");
}

test("팀전 토너먼트에서 과반 승리 팀이 다음 라운드로 올라간다", async ({ browser }) => {
  const contextA = await browser.newContext();
  const contextB = await browser.newContext();
  const pageA = await contextA.newPage();
  const pageB = await contextB.newPage();
  watch(pageA, "A");
  watch(pageB, "B");

  await setNickname(pageA, "주장A");
  await pageA.getByRole("link", { name: "클럽 만들기" }).click();
  await pageA.getByPlaceholder("주말 농구 모임").fill("E2E 팀 클럽");
  await pageA.getByRole("button", { name: "클럽 만들기" }).click();
  await expect(pageA.getByTestId("invite-code")).toBeVisible();
  const joinCode = (await pageA.getByTestId("invite-code").innerText()).trim();
  await pageA.getByRole("button", { name: "클럽으로 이동" }).click();
  const clubId = pageA.url().split("/club/")[1]?.split(/[/?#]/)[0];
  expect(clubId).toBeTruthy();

  await pageB.goto(`/club/join?code=${joinCode}`);
  await pageB.getByPlaceholder("클럽에서 사용할 이름").fill("관전B");
  await pageB.getByRole("button", { name: "가입하기" }).click();
  await expect(pageB.getByText("E2E 팀 클럽")).toBeVisible();

  await pageA.goto(`/club/${clubId}/tournaments/new`);
  await pageA.getByPlaceholder("제1회 클럽 배드민턴 대회").fill("E2E 팀전");
  await pageA.getByRole("button", { name: "팀전 토너먼트", exact: true }).click();
  await pageA.getByPlaceholder("21").fill("2");
  await pageA.getByRole("button", { name: "대회 만들기" }).click();
  await expect(pageA.getByRole("button", { name: "참가 신청 열기" })).toBeVisible();
  await expect(pageA).toHaveURL(/\/tournaments\/(?!new$)[^/?#]+$/);
  await expect(pageA.getByText("팀전 토너먼트")).toBeVisible();
  const tournamentUrl = pageA.url();
  await shot(pageA, "e2e-team-01-created.png");

  await pageA.getByRole("button", { name: "참가 신청 열기" }).click();
  await pageA.getByPlaceholder("홍길동, 김철수").fill("가1\n가2\n나1\n나2\n다1\n다2");
  await pageA.getByRole("button", { name: "추가" }).click();
  await expect(pageA.getByText("6명 추가됨")).toBeVisible();

  await pageA.getByRole("link", { name: "팀 관리" }).click();
  await pageA.getByRole("button", { name: "균형 배정" }).click();
  await expect(pageA.getByText("팀 1")).toBeVisible();
  await expect(pageA.getByText("팀 3")).toBeVisible();
  await expect(pageA.getByTestId("team-card")).toHaveCount(3);
  await shot(pageA, "e2e-team-02-teams.png");

  await pageA.goto(tournamentUrl);
  await pageA.getByRole("button", { name: "대진표 생성" }).click();
  await pageA.getByRole("link", { name: "대진표 보기" }).click();
  await expect(pageA.getByTestId("final-round")).toBeVisible();
  await pageA.getByRole("button", { name: "대항전 열기" }).click();
  await expect(pageA).toHaveURL(/\/tie\//);
  const tieUrl = pageA.url();
  const side1Name = (await pageA.getByTestId("tie-team-1").innerText()).trim();
  expect(side1Name.length).toBeGreaterThan(0);
  await shot(pageA, "e2e-team-03-tie.png");

  await playSubMatch(pageA, 1);
  const matchUrl = pageA.url();
  await pageB.goto(matchUrl);
  await expect(pageB.getByTestId("score-1-value")).toHaveText("2");
  await shot(pageB, "e2e-team-04-b-live.png");

  pageA.once("dialog", (dialog) => dialog.accept());
  await pageA.getByRole("button", { name: /경기 승리/ }).click();
  await expect(pageA.getByTestId("sub-done-1")).toBeVisible();

  await playSubMatch(pageA, 2);
  pageA.once("dialog", (dialog) => dialog.accept());
  await pageA.getByRole("button", { name: /경기 승리/ }).click();
  await expect(pageA.getByTestId("tie-winner")).toContainText(side1Name);
  await shot(pageA, "e2e-team-05-tie-winner.png");

  const bracketUrl = tieUrl.replace(/\/tie\/[^/?#]+.*/, "/bracket");
  await pageA.goto(bracketUrl);
  await expect(pageA.getByTestId("final-round")).toContainText(side1Name);
  await shot(pageA, "e2e-team-06-advanced.png");
  await pageB.goto(bracketUrl);
  await expect(pageB.getByTestId("final-round")).toContainText(side1Name);

  await contextA.close();
  await contextB.close();
});
