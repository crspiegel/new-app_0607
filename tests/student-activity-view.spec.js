import { expect, test } from "@playwright/test";
import { stubLms } from "./lms-admin-stub.mjs";
import {
  ACTIVITY,
  CLASS_MEMBERS,
  KID,
  MEMBERS,
  NOW,
  U,
  V,
  XSS,
} from "./student-activity-fixtures.mjs";

// D91 (PM brief 2026-11-14): the admin menu '학생 활동' — the list (A안),
// one student's page, 회원 관리 [활동], the addresses (D87 rules) and the
// phone cards. Every Supabase request is answered by tests/lms-admin-stub.mjs
// (its scope rules follow migration.sql "Student activity views", which the
// PGlite spec checks); the live project is blocked for the whole context
// first (D76). "Today" = Thursday 2026-11-12 09:30 KST (this week = 11-09
// Mon .. 11-15 Sun).

const SUPABASE = /^https:\/\/[^/]+\.supabase\.co\//;
const historyLength = (page) => page.evaluate(() => window.history.length);
const hashOf = (page) => new URL(page.url()).hash;
const rpcArgs = (sent, name) =>
  sent.rpc.filter((r) => r.name === name).map((r) => r.args);

async function open(page, role, extra = {}) {
  await page.context().route(SUPABASE, (route) => route.abort());
  await page.clock.setFixedTime(NOW);
  const stub = await stubLms(page, {
    role,
    members: MEMBERS,
    classMembers: CLASS_MEMBERS,
    activity: ACTIVITY,
    ...extra,
  });
  return stub;
}
async function home(page) {
  await page.goto("/");
  await expect(page.locator("#adminNavBtn")).toBeVisible();
}
async function menu(page, view) {
  const button = page.locator(`.admin-menu-btn[data-admin-view="${view}"]`);
  if (!(await button.isVisible()))
    await page.locator("#adminMenuToggle").click();
  await button.click();
}
// The list's student names, in order (the table on PC, the cards on a phone).
const names = (page) =>
  page
    .locator(".sa-list :is(.sa-student-name, .sa-card-name):visible")
    .allTextContents();
async function activityList(page) {
  await page.locator("#adminNavBtn").click();
  await menu(page, "activity");
  await expect(page).toHaveURL(/#admin\/activity$/);
  await expect(page.locator("#saList")).toBeVisible();
  await expect(
    page.locator(".sa-list :is(.sa-row, .sa-card)").first(),
  ).toBeVisible();
}
test.beforeEach(async ({}, info) => {
  test.skip(info.project.name !== "desktop", "flows on a set viewport, once");
});

test("student activity (D91-1): the menu last for all three accounts; #admin/activity and #admin/activity/<id> as new entries; Back / Forward / reload", async ({
  page,
  browser,
}) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await open(page, "teacher");
  await home(page);
  const start = await historyLength(page);
  await activityList(page);
  // [My Class] + the menu = two entries
  expect(await historyLength(page)).toBe(start + 2);
  const menus = await page
    .locator(".admin-menu-btn:visible")
    .evaluateAll((els) => els.map((el) => el.dataset.adminView));
  expect(menus).toEqual(["members", "classes", "bulk", "activity"]);
  await expect(page.locator("#adminTitle")).toHaveText("학생 활동");
  await expect(
    page.locator('.admin-menu-btn[data-admin-view="activity"]'),
  ).toHaveClass(/active/);

  // a student's page: a new entry; Back = the list, Forward = the student
  await page.getByRole("button", { name: "김하준 활동 자세히" }).click();
  await expect(page).toHaveURL(new RegExp(`#admin/activity/${KID.hajun}$`));
  await expect(page.locator("#saName")).toHaveText("김하준");
  expect(await historyLength(page)).toBe(start + 3);
  await page.goBack();
  await expect(page).toHaveURL(/#admin\/activity$/);
  await expect(page.locator("#saList")).toBeVisible();
  await expect(page.locator("#saDetail")).toBeHidden();
  await page.goForward();
  await expect(page.locator("#saName")).toHaveText("김하준");
  await expect(page.locator("#saList")).toBeHidden();
  // reload: the same student; its back link = the list entry below
  await page.reload();
  await expect(page.locator("#saName")).toHaveText("김하준");
  await expect(page.locator("#saBackText")).toHaveText("학생 활동 목록");
  await page.locator("#saBack").click();
  await expect(page).toHaveURL(/#admin\/activity$/);
  await expect(page.locator("#saList")).toBeVisible();
  // the list again from the list: no new entry; another menu and Back
  const length = await historyLength(page);
  await menu(page, "activity");
  expect(await historyLength(page)).toBe(length);
  await menu(page, "members");
  await expect(page).toHaveURL(/#admin\/members$/);
  await page.goBack();
  await expect(page).toHaveURL(/#admin\/activity$/);
  await expect(page.locator("#saList")).toBeVisible();

  // a branch account and the top admin: the menu last too
  for (const [role, expected] of [
    ["branch", ["members", "classes", "bulk", "activity"]],
    [
      "admin",
      [
        "content",
        "members",
        "classes",
        "branches",
        "bulk",
        "banner",
        "board",
        "activity",
      ],
    ],
  ]) {
    const context = await browser.newContext({
      viewport: { width: 1366, height: 900 },
    });
    const other = await context.newPage();
    await open(other, role);
    await home(other);
    await other.locator("#adminNavBtn").click();
    await expect(other.locator("#adminScreen")).toHaveClass(/screen-active/);
    expect(
      await other
        .locator(".admin-menu-btn:visible")
        .evaluateAll((els) => els.map((el) => el.dataset.adminView)),
      role,
    ).toEqual(expected);
    await context.close();
  }
});

test("student activity (D91-1, D91-7): a typed address of another teacher's student, an unknown id or a non-id → the list, rewritten; nothing of that student shows; a student / visitor never get the screen", async ({
  page,
  browser,
}) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  const { sent } = await open(page, "teacher");
  // 박도윤 is in A2 (teacher 2): teacher 1 types its address
  await page.goto(`/#admin/activity/${KID.doyun}`);
  await expect.poll(() => hashOf(page)).toBe("#admin/activity");
  await expect(page.locator("#saList")).toBeVisible();
  await expect(page.locator("#saStatus")).toHaveText(
    "그 학생의 활동은 볼 수 없어요.",
  );
  await expect(page.locator("#saDetail")).toBeHidden();
  await expect(page.locator(".sa-row").first()).toBeVisible();
  const text = await page.locator("#adminScreen").innerText();
  expect(text).not.toContain("박도윤");
  expect(text).not.toContain("doyun03");
  // the server was asked and said nothing (NULL)
  expect(rpcArgs(sent, "student_activity_detail")).toEqual([
    expect.objectContaining({ p_member_id: KID.doyun }),
  ]);
  // an id nobody has: the same answer, the same words
  await page.goto("about:blank");
  await page.goto(`/#admin/activity/${U(999)}`);
  await expect.poll(() => hashOf(page)).toBe("#admin/activity");
  await expect(page.locator("#saStatus")).toHaveText(
    "그 학생의 활동은 볼 수 없어요.",
  );
  // not an id: the list address, no question to the server
  await page.goto("about:blank");
  await page.goto("/#admin/activity/doyun03");
  await expect.poll(() => hashOf(page)).toBe("#admin/activity");
  await expect(page.locator("#saList")).toBeVisible();
  await expect(page.locator("#saStatus")).toHaveText("");
  expect(rpcArgs(sent, "student_activity_detail")).toHaveLength(2);

  // a signed-in student → home; a visitor → the login page (no admin drawn)
  for (const [role, where] of [
    ["student", ""],
    [null, "#login"],
  ]) {
    const context = await browser.newContext();
    const other = await context.newPage();
    await open(other, role);
    await other.goto(`/#admin/activity/${KID.hajun}`);
    await expect.poll(() => hashOf(other)).toBe(where);
    await expect(other.locator("#adminScreen")).not.toHaveClass(
      /screen-active/,
    );
    await expect(other.locator("#saName")).toHaveText("");
    await context.close();
  }
});

test("student activity list (D91-3, D91-4): this week's summary, the table, sort, only without a visit, search, periods", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  const { sent } = await open(page, "teacher");
  await home(page);
  await activityList(page);
  await expect(page.locator("#saRange")).toHaveText("11.09 (월) – 11.15 (일)");
  await expect(page.locator("#saClass")).toHaveValue("c-a1");
  await expect(page.locator("#saClass option")).toHaveText(["A1반 (6명)"]);
  await expect(page.locator("#saBranchRow")).toBeHidden();
  await expect
    .poll(() => rpcArgs(sent, "student_activity_list").at(-1))
    .toEqual({
      p_from: "2026-11-09",
      p_to: "2026-11-15",
      p_branch_id: null,
      p_class_id: "c-a1",
    });
  // summary: 2 of 6 visited · 16 + 1 min · 4 / 7 to the end · 4 without
  await expect(page.locator("#saSumVisited")).toHaveText("2 / 6명");
  await expect(page.locator("#saSumTime")).toHaveText("18분");
  await expect(page.locator("#saSumDone")).toHaveText("4 / 연 영상 7개");
  await expect(page.locator("#saSumIdle")).toHaveText("4명");
  await expect(page.locator("#saSumIdleLabel")).toHaveText("이번 주 접속 없음");
  // only the teacher's class: not A2's, not branch B's, not the inactive one
  expect(await names(page)).toEqual([
    "김하준",
    "이서아",
    "임하은",
    "오수아",
    "잠긴학생",
    "학생1",
  ]);
  const row = page.locator(`.sa-row[data-member-id="${KID.hajun}"] td`);
  await expect(row).toHaveText([
    "김하준hajun01",
    "오늘 09:10",
    "3일",
    "6개",
    "4개",
    "16분",
    "2회",
    "자세히",
  ]);
  await expect(
    page.locator(`.sa-row[data-member-id="${KID.seoa}"] .sa-col-seen`),
  ).toHaveText("어제 08:40");
  const idle = page.locator(`.sa-row[data-member-id="${KID.haeun}"]`);
  await expect(idle.locator(".sa-idle-chip")).toHaveText("접속 없음");
  await expect(idle.locator("td")).toHaveText([
    "임하은haeun10접속 없음",
    "11.03 (화)",
    "—",
    "—",
    "—",
    "—",
    "—",
    "자세히",
  ]);
  await expect(
    page.locator(`.sa-row[data-member-id="${KID.sua}"] .sa-col-seen`),
  ).toHaveText("접속 기록 없음");
  // the bar: 4 of 6
  expect(
    await page
      .locator(`.sa-row[data-member-id="${KID.hajun}"] .sa-bar-fill`)
      .evaluate((el) => el.style.width),
  ).toBe("67%");

  // sort, filter, search (as typed, no Enter)
  await page.locator("#saSort").selectOption("time");
  expect((await names(page)).slice(0, 3)).toEqual([
    "김하준",
    "이서아",
    "오수아",
  ]);
  await page.locator("#saSort").selectOption("name");
  expect(await names(page)).toEqual([
    "김하준",
    "오수아",
    "이서아",
    "임하은",
    "잠긴학생",
    "학생1",
  ]);
  await page.locator("#saSort").selectOption("last");
  await page.locator("#saIdleOnly").check();
  expect(await names(page)).toEqual(["임하은", "오수아", "잠긴학생", "학생1"]);
  await page.locator("#saIdleOnly").uncheck();
  await page.locator("#saSearch").pressSequentially("seoa");
  expect(await names(page)).toEqual(["이서아"]);
  await page.locator("#saSearch").fill("하");
  expect(await names(page)).toEqual(["김하준", "임하은"]);
  await page.locator("#saSearch").fill("없는 이름");
  await expect(page.locator(".sa-list .sa-empty")).toHaveText(
    "이 조건에 맞는 학생이 없어요.",
  );
  await page.locator("#saSearch").fill("");

  // periods: last week, this month, a chosen range (KST days)
  await page.locator('[data-sa-period="last"]').click();
  await expect(page.locator("#saRange")).toHaveText("11.02 (월) – 11.08 (일)");
  await expect(page.locator("#saSumVisited")).toHaveText("2 / 6명");
  await expect(page.locator("#saSumIdleLabel")).toHaveText("지난 주 접속 없음");
  await expect(
    page.locator(`.sa-row[data-member-id="${KID.hajun}"] .sa-col-time`),
  ).toHaveText("1분");
  await expect
    .poll(() => rpcArgs(sent, "student_activity_list").at(-1))
    .toMatchObject({
      p_from: "2026-11-02",
      p_to: "2026-11-08",
    });
  await page.locator('[data-sa-period="month"]').click();
  await expect(page.locator("#saRange")).toHaveText("11.01 – 11.30");
  await expect
    .poll(() => rpcArgs(sent, "student_activity_list").at(-1))
    .toMatchObject({
      p_from: "2026-11-01",
      p_to: "2026-11-30",
    });
  await page.locator('[data-sa-period="custom"]').click();
  await expect(page.locator("#saCustom")).toBeVisible();
  await expect(page.locator("#saFrom")).toHaveValue("2026-11-01");
  await page.locator("#saFrom").fill("2026-11-03");
  await page.locator("#saTo").fill("2026-11-11");
  await expect(page.locator("#saRange")).toHaveText("11.03 (화) – 11.11 (수)");
  await expect
    .poll(() => rpcArgs(sent, "student_activity_list").at(-1))
    .toMatchObject({
      p_from: "2026-11-03",
      p_to: "2026-11-11",
    });
  await expect(page.locator("#saSumIdleLabel")).toHaveText("기간 중 접속 없음");
  // the end before the start: a note, no request
  const asked = rpcArgs(sent, "student_activity_list").length;
  await page.locator("#saTo").fill("2026-11-01");
  await expect(page.locator("#saCustomNote")).toHaveText(
    "시작과 끝 날짜를 고르세요 (최대 1년).",
  );
  expect(rpcArgs(sent, "student_activity_list")).toHaveLength(asked);
});

test("student activity detail (D91-5): summary of five, rows by day, 측정 불가, label as text only, kind buttons, period", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  const { sent } = await open(page, "teacher");
  await page.addInitScript(() => {
    window.__xss = undefined;
  });
  await home(page);
  await activityList(page);
  await page.getByRole("button", { name: "김하준 활동 자세히" }).click();
  await expect(page.locator("#saName")).toHaveText("김하준");
  await expect(page.locator("#saSub")).toHaveText("hajun01 · A1반");
  await expect(page.locator("#saDetailPeriod")).toHaveValue("week");
  await expect(page.locator("#saDetailPeriod option")).toHaveText([
    "이번 주 (11.09 – 11.15)",
    "지난 주 (11.02 – 11.08)",
    "이번 달 (11.01 – 11.30)",
    "전체",
  ]);
  await expect(page.locator("#saDetailSummary .sa-card4")).toHaveText([
    "마지막 접속오늘 09:10",
    "접속일3일",
    "끝까지 본 영상4 / 연 영상 6개",
    "영상 시청 시간16분",
    "게임2회 · 17분",
  ]);
  await expect(page.locator(".sa-day-head")).toHaveText([
    "11.12 (목) 오늘",
    "11.11 (수) 어제",
    "11.10 (화)",
  ]);
  const rows = page.locator(".sa-log-row");
  await expect(rows).toHaveCount(11);
  const cells = (i) =>
    rows
      .nth(i)
      .locator(
        ".sa-log-time, .sa-tag, .sa-log-label, .sa-log-where, .sa-log-amount, .sa-log-result",
      )
      .allTextContents();
  expect(await cells(0)).toEqual([
    "09:23",
    "게임",
    "I Sit Game",
    "Level 1 · 11월 · Book 1",
    "창 6분",
    "",
  ]);
  expect(await cells(1)).toEqual([
    "09:15",
    "영상",
    "Story Time",
    "Level 1 · 11월 · Week 2 · Thu",
    "6:40 / 7:10",
    "끝까지 봄",
  ]);
  expect(await cells(3)).toEqual(["09:10", "접속", "로그인", "", ""]);
  expect(await cells(4)).toEqual([
    "19:10",
    "영상",
    "Story page",
    "Level 1 · 11월 · Week 2 · Wed",
    "창 5분",
    "측정 불가",
  ]);
  expect(await cells(6)).toEqual([
    "19:03",
    "영상",
    "Phonics Chant",
    "Level 1 · 11월 · Week 2 · Wed",
    "1:12 / 2:40",
    "45%만 봄",
  ]);
  expect(await cells(7)).toEqual([
    "19:02",
    "접속",
    "접속 (로그인 유지)",
    "",
    "",
  ]);
  // a label with markup: the very characters, no element, nothing ran
  const label = rows.nth(8).locator(".sa-log-label");
  await expect(label).toHaveText(XSS);
  expect(await page.locator("#saDays img, #saDays b").count()).toBe(0);
  expect(await page.evaluate(() => window.__xss)).toBeUndefined();
  await expect(rows.nth(8).locator(".sa-log-where")).toHaveText(
    "Level 1 · 11월 · Book 2",
  );

  // kind buttons: the server filters (접속 = login + visit)
  await page.locator('[data-sa-kind="video"]').click();
  await expect(rows).toHaveCount(6);
  await expect(page.locator(".sa-log-row .sa-tag")).toHaveText(
    Array(6).fill("영상"),
  );
  await page.locator('[data-sa-kind="login"]').click();
  await expect(page.locator(".sa-log-row .sa-log-label")).toHaveText([
    "로그인",
    "접속 (로그인 유지)",
    "로그인",
  ]);
  await page.locator('[data-sa-kind="game"]').click();
  await expect(rows).toHaveCount(2);
  expect(rpcArgs(sent, "student_activity_detail").map((a) => a.p_kind)).toEqual(
    [null, "video", "login", "game"],
  );
  await page.locator('[data-sa-kind=""]').click();
  await expect(rows).toHaveCount(11);
  // the period: 전체 = no ends
  await page.locator("#saDetailPeriod").selectOption("all");
  await expect(rows).toHaveCount(13);
  expect(rpcArgs(sent, "student_activity_detail").at(-1)).toMatchObject({
    p_member_id: KID.hajun,
    p_from: null,
    p_to: null,
    p_kind: null,
    p_limit: 200,
  });
  await page.locator("#saDetailPeriod").selectOption("last");
  await expect(rows).toHaveCount(2);
  await expect(page.locator(".sa-day-head")).toHaveText(["11.03 (화)"]);
  await expect(page.locator("#saDetailSummary .sa-card4").nth(3)).toHaveText(
    "영상 시청 시간1분",
  );
  await expect(page.locator("#saMore")).toBeHidden();
});

test("student activity detail (D91-5): 200 rows at a time, 더 불러오기 adds the older ones", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  const many = Array.from({ length: 230 }, (_, i) => ({
    member_id: KID.seoa,
    ...V,
    slot: "w2-Mon",
    label: `Song ${i + 1}`,
    video_kind: "vimeo",
    played_sec: 30,
    duration_sec: 60,
    started_at: new Date(
      Date.parse("2026-11-09T08:00:00+09:00") + i * 60000,
    ).toISOString(),
  }));
  const { sent } = await open(page, "teacher", {
    activity: [...ACTIVITY, ...many],
  });
  await home(page);
  await activityList(page);
  await page.getByRole("button", { name: "이서아 활동 자세히" }).click();
  const rows = page.locator(".sa-log-row");
  await expect(rows).toHaveCount(200);
  await expect(page.locator("#saMore")).toBeVisible();
  await page.locator("#saMore").click();
  await expect(rows).toHaveCount(232); // 230 + the login + one video
  await expect(page.locator("#saMore")).toBeHidden();
  const asks = rpcArgs(sent, "student_activity_detail");
  expect(asks).toHaveLength(2);
  expect(asks[1].p_before_id).toBeGreaterThan(0);
  expect(asks[1].p_before_at).toMatch(/^2026-11-08T23:32:00/); // Song 33, 11-09 08:32 KST
  // newest first all the way down, each row once
  const labels = await page
    .locator(".sa-log-row .sa-log-label")
    .allTextContents();
  expect(new Set(labels.filter((l) => l.startsWith("Song "))).size).toBe(230);
  expect(labels.at(-1)).toBe("Song 1");
});

test("회원 관리 [활동] (D91-6): only on students the account may see; opens the student; its back link and Back return to 회원 관리", async ({
  page,
  browser,
}) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await open(page, "teacher");
  await home(page);
  await page.locator("#adminNavBtn").click();
  await expect(page).toHaveURL(/#admin\/members$/);
  const buttonOf = (id) =>
    page.locator(
      `.lms-member-row[data-member-id="${id}"] .lms-member-activity`,
    );
  await expect(buttonOf(KID.hajun)).toBeVisible();
  await expect(buttonOf(KID.hajun)).toHaveText("활동");
  await expect(buttonOf(KID.hajun)).toHaveAccessibleName("김하준 활동 보기");
  // another teacher's student, an inactive one, a student with no class
  for (const id of [KID.doyun, KID.off, "m-s3"]) {
    await expect(
      page.locator(`.lms-member-row[data-member-id="${id}"]`),
    ).toBeVisible();
    await expect(buttonOf(id)).toHaveCount(0);
  }
  const start = await historyLength(page);
  await buttonOf(KID.hajun).click();
  await expect(page).toHaveURL(new RegExp(`#admin/activity/${KID.hajun}$`));
  await expect(page.locator("#saName")).toHaveText("김하준");
  await expect(page.locator("#saBackText")).toHaveText("회원 관리");
  await expect(
    page.locator('.admin-menu-btn[data-admin-view="activity"]'),
  ).toHaveClass(/active/);
  expect(await historyLength(page)).toBe(start + 1);
  // its back link
  await page.locator("#saBack").click();
  await expect(page).toHaveURL(/#admin\/members$/);
  await expect(page.locator("#adminViewMembers")).toBeVisible();
  // the browser's Back
  await buttonOf(KID.hajun).click();
  await expect(page.locator("#saName")).toHaveText("김하준");
  await page.goBack();
  await expect(page).toHaveURL(/#admin\/members$/);
  await expect(page.locator("#adminViewMembers")).toBeVisible();

  // a branch account: every active student of its branch (class or not)
  const context = await browser.newContext({
    viewport: { width: 1366, height: 900 },
  });
  const other = await context.newPage();
  await open(other, "branch");
  await home(other);
  await other.locator("#adminNavBtn").click();
  const otherButton = (id) =>
    other.locator(
      `.lms-member-row[data-member-id="${id}"] .lms-member-activity`,
    );
  await expect(otherButton(KID.doyun)).toBeVisible();
  await expect(otherButton("m-s3")).toBeVisible();
  await expect(otherButton(KID.off)).toHaveCount(0);
  await expect(otherButton("m-ta1")).toHaveCount(0); // a teacher
  await context.close();
});

test("student activity (D91-2): a branch account picks a class or 전체 반 (students with no class too); the top admin picks a branch first", async ({
  page,
  browser,
}) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  const { sent } = await open(page, "branch");
  await home(page);
  await activityList(page);
  await expect(page.locator("#saClass option")).toHaveText([
    "전체 반 (10명)",
    "A1반 (6명)",
    "A2반 (2명)",
  ]);
  await expect(page.locator("#saClass")).toHaveValue("");
  expect(await names(page)).toContain("학생3"); // no class
  expect(await names(page)).toContain("박도윤");
  expect(await names(page)).not.toContain("B학생");
  await page.locator("#saClass").selectOption("c-a2");
  await expect
    .poll(() => rpcArgs(sent, "student_activity_list").at(-1))
    .toMatchObject({
      p_class_id: "c-a2",
      p_branch_id: null,
    });
  await expect.poll(() => names(page)).toEqual(["박도윤", "학생2"]);

  const context = await browser.newContext({
    viewport: { width: 1366, height: 900 },
  });
  const admin = await context.newPage();
  const stub = await open(admin, "admin");
  await home(admin);
  await activityList(admin);
  await expect(admin.locator("#saBranchRow")).toBeVisible();
  await expect(admin.locator("#saBranch option")).toHaveText([
    "지사A (10명)",
    "지사B (2명)",
  ]);
  await admin.locator("#saBranch").selectOption("br-b");
  await expect(admin.locator("#saClass option")).toHaveText([
    "전체 반 (2명)",
    "B반 (2명)",
  ]);
  await expect.poll(() => names(admin)).toEqual(["B학생", "sb"]);
  await expect
    .poll(() => rpcArgs(stub.sent, "student_activity_list").at(-1))
    .toMatchObject({
      p_branch_id: "br-b",
      p_class_id: null,
    });
  // the admin may open any student
  await admin.getByRole("button", { name: "B학생 활동 자세히" }).click();
  await expect(admin.locator("#saName")).toHaveText("B학생");
  await expect(admin.locator("#saSub")).toHaveText("bkid01 · B반");
  await context.close();
});

test("student activity on a phone (D91-3): three period buttons, two summary cards, cards instead of the table, nothing wider than the screen", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "teacher");
  await page.goto("/#admin/activity");
  await expect(page.locator(".sa-card").first()).toBeVisible();
  await expect(page.locator(".sa-table")).toBeHidden();
  await expect(page.locator(".sa-cards")).toBeVisible();
  await expect(page.locator(".sa-periods .rb-seg-btn:visible")).toHaveText([
    "이번 주",
    "지난 주",
    "이번 달",
  ]);
  await expect(page.locator(".sa-summary .sa-card4:visible")).toHaveCount(2);
  const card = page.locator(`.sa-card[data-member-id="${KID.haeun}"]`);
  await expect(card.locator(".sa-card-seen")).toHaveText(
    "접속 없음 · 마지막 11.03 (화)",
  );
  await expect(
    page.locator(`.sa-card[data-member-id="${KID.sua}"] .sa-card-seen`),
  ).toHaveText("접속 기록 없음");
  await expect(
    page.locator(`.sa-card[data-member-id="${KID.hajun}"] .sa-card-stats`),
  ).toHaveText("접속 3일끝까지 봄 4/6시청 16분");
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  // press areas: 44 px
  const box = await page
    .locator(`.sa-card[data-member-id="${KID.hajun}"] .sa-card-btn`)
    .boundingBox();
  expect(box.height).toBeGreaterThanOrEqual(44);
  await page.getByRole("button", { name: "김하준 활동 자세히" }).click();
  await expect(page.locator("#saName")).toHaveText("김하준");
  await expect(page.locator(".sa-log-row").first()).toBeVisible();
  await expect(page.locator(".sa-summary-5 .sa-card4:visible")).toHaveCount(5);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
});

test("student activity: KST days in the page — weeks Mon–Sun, the day after Sunday 23:59 is a new week, months, last visits", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  // 2026-11-15 15:30 UTC = Monday 11-16 00:30 KST (UTC is still Sunday)
  await page.context().route(SUPABASE, (route) => route.abort());
  await page.clock.setFixedTime(new Date("2026-11-15T15:30:00Z"));
  await stubLms(page, {
    role: "teacher",
    members: MEMBERS,
    classMembers: CLASS_MEMBERS,
    activity: ACTIVITY,
  });
  await home(page);
  await activityList(page);
  await expect(page.locator("#saRange")).toHaveText("11.16 (월) – 11.22 (일)");
  const helpers = await page.evaluate(() => {
    const c = window.craActivity;
    return {
      sunday: c.periodRange("week", "2026-11-15"),
      monday: c.periodRange("week", "2026-11-16"),
      lastOfMonday: c.periodRange("last", "2026-11-16"),
      february: c.periodRange("month", "2026-02-10"),
      leap: c.periodRange("month", "2028-02-10"),
      newYear: c.periodRange("week", "2027-01-01"),
      seenToday: c.seenText("2026-11-15T15:00:00Z", "2026-11-16"),
      seenYesterday: c.seenText("2026-11-15T14:59:00Z", "2026-11-16"),
      seenLastYear: c.seenText("2025-12-31T03:00:00Z", "2026-11-16"),
      seenNever: c.seenText(null, "2026-11-16"),
      durations: [0, 30, 60, 2759, 3600, 4320].map(c.duration),
      where: [
        { level: "beginner", month: "March", slot: "w1-Mon", book: 1 },
        { level: "level-2", month: "December", slot: "song2", book: 2 },
        { level: "beginner", month: "April", slot: "unit", book: 1 },
        { level: "nope", month: "Smarch", slot: "<b>x</b>", book: 9 },
      ].map(c.where),
    };
  });
  expect(helpers).toEqual({
    sunday: { from: "2026-11-09", to: "2026-11-15" },
    monday: { from: "2026-11-16", to: "2026-11-22" },
    lastOfMonday: { from: "2026-11-09", to: "2026-11-15" },
    february: { from: "2026-02-01", to: "2026-02-28" },
    leap: { from: "2028-02-01", to: "2028-02-29" },
    newYear: { from: "2026-12-28", to: "2027-01-03" },
    seenToday: "오늘 00:00",
    seenYesterday: "어제 23:59",
    seenLastYear: "2025.12.31 (수)",
    seenNever: "접속 기록 없음",
    durations: ["—", "1분 미만", "1분", "45분", "1시간", "1시간 12분"],
    where: [
      "Beginner · 3월 · Week 1 · Mon",
      "Level 2 · 12월 · Book 2",
      "Beginner · 4월",
      "",
    ],
  });
});

test("student activity (security review L1): Log out forgets this account's students — nothing left in the hidden admin screen for the next account", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await open(page, "teacher");
  await home(page);
  await activityList(page);
  await page.getByRole("button", { name: "김하준 활동 자세히" }).click();
  await expect(page.locator(".sa-log-row").first()).toBeVisible();
  await page.goBack();
  await expect(page.locator("#saList")).toBeVisible();
  await page.locator("#adminLogoutBtn").click();
  await expect(page.locator("#homeTitle")).toBeVisible();
  const left = await page.evaluate(() => ({
    text: document.querySelector("#adminViewActivity").textContent,
    rows: document.querySelectorAll(
      "#adminViewActivity .sa-row, .sa-card, .sa-log-row",
    ).length,
    classes: document.querySelector("#saClass").options.length,
    name: document.querySelector("#saName").textContent,
  }));
  expect(left.rows).toBe(0);
  expect(left.classes).toBe(0);
  expect(left.name).toBe("");
  for (const word of ["김하준", "hajun01", "이서아", "A1반", "Opening Song"]) {
    expect(left.text).not.toContain(word);
  }
});
