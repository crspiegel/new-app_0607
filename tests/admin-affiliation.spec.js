import { expect, test } from "@playwright/test";
import { TOKENS, stubLms } from "./lms-admin-stub.mjs";
import { CLASS_MEMBERS, KID, MEMBERS } from "./student-activity-fixtures.mjs";

// D92 (PM brief 2026-11-15, design approved by BigWave): the admin top bar
// shows a branch account's / teacher's affiliation — [지사] / [지사 · 반] —
// the 회원 관리 list's first column reads "아이디 (이름)" (no 이름 column),
// and a student page's Back is a button. Every Supabase request is answered
// by tests/lms-admin-stub.mjs; the live project is blocked for the whole
// context first (D76). The teacher (ta1, 선생님1) teaches A1반 in 지사A.

const SUPABASE = /^https:\/\/[^/]+\.supabase\.co\//;
const PC = { width: 1366, height: 900 };
const PHONE = { width: 375, height: 812 };
// more classes of the teacher: two active ones and an inactive one (which
// would sort first — 닫힌반 — if it were counted)
const MORE = [
  ["c-a3", "새싹반", true],
  ["c-a4", "열매반", true],
  ["c-a5", "닫힌반", false],
].map(([id, name, active]) => ({
  id,
  branch_id: "br-a",
  name,
  teacher_id: "m-ta1",
  active,
}));

async function stub(page, options) {
  await page.context().route(SUPABASE, (route) => route.abort());
  // copies: a test may rename its classes without touching the next test's
  const classes = (options.classes || []).map((k) => ({ ...k }));
  return stubLms(page, { ...options, classes });
}
// Requests for the teacher's classes: the classes table and its id list.
function countClassReads(page) {
  const seen = { classes: 0, managed: 0 };
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (pathname === "/rest/v1/classes") seen.classes += 1;
    if (pathname === "/rest/v1/rpc/lms_managed_class_ids") seen.managed += 1;
  });
  return seen;
}
async function openAdmin(page, view = "") {
  await page.goto("/");
  await expect(page.locator("#adminNavBtn")).toBeVisible();
  if (view) await page.goto(`/#admin/${view}`);
  else await page.locator("#adminNavBtn").click();
  await expect(page.locator("#adminScreen")).toHaveClass(/screen-active/);
}
const org = (page) => page.locator("#adminWhoOrg");
const whoText = (page) => page.locator(".adm-who-text");

test.beforeEach(async ({}, info) => {
  test.skip(info.project.name !== "desktop", "flows on a set viewport, once");
});

test("D92-1 top bar: the top admin unchanged; a branch account [지사] 지사; a teacher [지사 · 반] name · 선생님", async ({
  browser,
}) => {
  const cases = [
    ["admin", null, "최고관리자"],
    ["branch", "지사A", "지사"],
    ["teacher", "지사A · A1반", "선생님1 · 선생님"],
  ];
  for (const [role, orgText, text] of cases) {
    const context = await browser.newContext({ viewport: PC });
    const page = await context.newPage();
    await stub(page, { role });
    await openAdmin(page);
    if (orgText) await expect(org(page), role).toHaveText(orgText);
    else await expect(org(page), role).toBeHidden();
    await expect(whoText(page), role).toHaveText(text);
    await expect(org(page), role).not.toHaveAttribute("title", /.+/);
    if (orgText) {
      // the box of the design: white bold 13px on a light veil, 3px corners
      const look = await org(page).evaluate((el) => {
        const s = getComputedStyle(el);
        return [s.color, s.fontWeight, s.fontSize, s.borderRadius, s.padding];
      });
      expect(look, role).toEqual([
        "rgb(255, 255, 255)",
        "700",
        "13px",
        "3px",
        "3px 8px",
      ]);
      const bg = await org(page).evaluate(
        (el) => getComputedStyle(el).backgroundColor,
      );
      expect(bg, role).toBe("rgba(255, 255, 255, 0.16)");
    }
    await context.close();
  }

  // a teacher without a name: the role word alone, the box as before
  const context = await browser.newContext({ viewport: PC });
  const page = await context.newPage();
  const { data } = await stub(page, { role: "teacher" });
  data.members.find((m) => m.member_id === "m-ta1").display_name = null;
  await openAdmin(page);
  await expect(org(page)).toHaveText("지사A · A1반");
  await expect(whoText(page)).toHaveText("선생님");
  await context.close();
});

test("D92-1 class text: 1 class = its name; several = '<first> 외 n개' with every name in the title; none = 맡은 반 없음; inactive ones never count", async ({
  browser,
}) => {
  // three active classes (+ an inactive one): by name, the first + 외 2개
  let context = await browser.newContext({ viewport: PC });
  let page = await context.newPage();
  await stub(page, { role: "teacher", classes: MORE });
  await openAdmin(page);
  await expect(org(page)).toHaveText("지사A · 새싹반 외 2개");
  await expect(org(page)).toHaveAttribute("title", "새싹반, 열매반, A1반");
  await context.close();

  // only inactive classes: 맡은 반 없음, no title
  context = await browser.newContext({ viewport: PC });
  page = await context.newPage();
  const { data } = await stub(page, { role: "teacher", classes: [MORE[2]] });
  data.classes.find((k) => k.id === "c-a1").active = false;
  await openAdmin(page);
  await expect(org(page)).toHaveText("지사A · 맡은 반 없음");
  await expect(org(page)).not.toHaveAttribute("title", /.+/);
  await context.close();
});

test("D92-1 class data: a teacher reads it once when the admin screen opens (with its view's own read, never twice); branch and top admin read nothing more", async ({
  browser,
}) => {
  // teacher on 학생 활동 (no list of its own): one read each
  let context = await browser.newContext({ viewport: PC });
  let page = await context.newPage();
  await stub(page, {
    role: "teacher",
    members: MEMBERS,
    classMembers: CLASS_MEMBERS,
  });
  let seen = countClassReads(page);
  await openAdmin(page, "activity");
  await expect(org(page)).toHaveText("지사A · A1반");
  await page.waitForTimeout(300);
  expect(seen).toEqual({ classes: 1, managed: 1 });
  // leave for the site and come back: known — nothing read again
  await page.locator("#adminSiteBtn").click();
  await expect(page.locator("#homeScreen")).toHaveClass(/screen-active/);
  await page.locator("#adminNavBtn").click();
  await expect(page.locator("#adminScreen")).toHaveClass(/screen-active/);
  await expect(org(page)).toHaveText("지사A · A1반");
  // (회원 관리 opened: its own list read — the bar takes it from there)
  await page.waitForTimeout(300);
  expect(seen).toEqual({ classes: 2, managed: 2 });
  await context.close();

  // teacher on 회원 관리: the list's read only — no second one for the bar
  context = await browser.newContext({ viewport: PC });
  page = await context.newPage();
  const stubbed = await stub(page, { role: "teacher" });
  seen = countClassReads(page);
  await openAdmin(page);
  await expect(page).toHaveURL(/#admin\/members$/);
  await expect(org(page)).toHaveText("지사A · A1반");
  await page.waitForTimeout(300);
  expect(seen).toEqual({ classes: 1, managed: 1 });
  // a list read later (반 관리) updates the bar from the same answer
  stubbed.data.classes.push(MORE[0]);
  await page.locator('.admin-menu-btn[data-admin-view="classes"]').click();
  await expect(org(page)).toHaveText("지사A · 새싹반 외 1개");
  await page.waitForTimeout(300);
  expect(seen).toEqual({ classes: 2, managed: 2 });
  await context.close();

  // branch account and top admin on 학생 활동: no class read at all
  for (const role of ["branch", "admin"]) {
    context = await browser.newContext({ viewport: PC });
    page = await context.newPage();
    await stub(page, { role, members: MEMBERS, classMembers: CLASS_MEMBERS });
    seen = countClassReads(page);
    await openAdmin(page, "activity");
    await expect(page.locator("#saList")).toBeVisible();
    await page.waitForTimeout(500);
    expect(seen, role).toEqual({ classes: 0, managed: 0 });
    await context.close();
  }
});

test("D92-1 class data: a failed read leaves the branch name only — no message, the view still works", async ({
  page,
}) => {
  await page.setViewportSize(PC);
  await stub(page, {
    role: "teacher",
    members: MEMBERS,
    classMembers: CLASS_MEMBERS,
  });
  await page.route(/\/rest\/v1\/classes(\?|$)/, (route) =>
    route.fulfill({ status: 500, json: { message: "down" } }),
  );
  await openAdmin(page, "activity");
  await expect(page.locator("#saList")).toBeVisible();
  await page.waitForTimeout(500);
  await expect(org(page)).toHaveText("지사A");
  await expect(whoText(page)).toHaveText("선생님1 · 선생님");
  await expect(page.locator(".sa-list .sa-row").first()).toBeVisible();
});

test("D92-1 log out → another account → nothing of the earlier affiliation; the same teacher again reads afresh", async ({
  page,
}) => {
  await page.setViewportSize(PC);
  const ok = (token, role, name) => ({
    status: "ok",
    token,
    role,
    branch_id: "br-a",
    branch_name: "지사A",
    display_name: name,
  });
  const { data } = await stub(page, {
    role: "teacher",
    classes: MORE,
    login: [ok(TOKENS.branch, 1, "지사 A"), ok(TOKENS.teacher, 2, "선생님1")],
  });
  await openAdmin(page);
  await expect(org(page)).toHaveText("지사A · 새싹반 외 2개");
  await page.locator("#adminLogoutBtn").click();
  await expect(page.locator("#homeScreen")).toHaveClass(/screen-active/);
  expect(
    await page.evaluate(() => ({
      org: document.querySelector("#adminWhoOrg").textContent,
      title: document.querySelector("#adminWhoOrg").title,
    })),
  ).toEqual({ org: "", title: "" });

  const login = async () => {
    await page.goto("/#login");
    await page.locator("#loginId").fill("x1");
    await page.locator("#loginPassword").fill("0000");
    await page.locator("#loginForm .login-submit").click();
    await expect(page.locator("#adminNavBtn")).toBeVisible();
    await page.locator("#adminNavBtn").click();
    await expect(page.locator("#adminScreen")).toHaveClass(/screen-active/);
  };
  await login(); // the branch account
  await expect(org(page)).toHaveText("지사A");
  await expect(org(page)).not.toHaveAttribute("title", /.+/);
  await expect(whoText(page)).toHaveText("지사");

  await page.locator("#adminLogoutBtn").click();
  await expect(page.locator("#homeScreen")).toHaveClass(/screen-active/);
  data.classes.find((k) => k.id === "c-a3").name = "가람반"; // renamed since
  await login(); // the teacher again
  await expect(org(page)).toHaveText("지사A · 가람반 외 2개");
});

test("D92-1 markup in names stays text: the box, its title and the 회원 관리 name show it as typed, no element is made", async ({
  page,
}) => {
  await page.setViewportSize(PC);
  const mark = "<b>굵게</b><img src=x onerror=window.__xss=1>";
  const { data } = await stub(page, {
    role: "teacher",
    classes: [{ ...MORE[0], name: `${mark}반` }],
  });
  data.branches.find((b) => b.id === "br-a").name = `<b>지사</b>`;
  data.members.find((m) => m.member_id === "m-s1").display_name = mark;
  await openAdmin(page);
  await expect(org(page)).toHaveText(`<b>지사</b> · ${mark}반 외 1개`);
  await expect(org(page)).toHaveAttribute("title", `${mark}반, A1반`);
  const name = page.locator(
    '.lms-member-row[data-member-id="m-s1"] .lms-member-name',
  );
  await expect(name).toHaveText(`(${mark})`);
  expect(
    await page.evaluate(() => ({
      made: document.querySelectorAll(
        "#adminWhoBox b, #adminWhoBox img, #lmsMemberList b, #lmsMemberList img",
      ).length,
      xss: window.__xss,
    })),
  ).toEqual({ made: 0, xss: undefined });
});

test("D92-1 long names: the box is cut with …, the role stays whole, nothing overlaps 사이트 보기 / 로그아웃 (PC and a narrow PC)", async ({
  page,
}) => {
  const { data } = await stub(page, { role: "teacher", classes: MORE });
  data.branches.find((b) => b.id === "br-a").name =
    "아주아주긴이름의서울강남중앙지사";
  data.classes.find((k) => k.id === "c-a3").name =
    "아주아주긴이름의새싹반입니다";
  data.members.find((m) => m.member_id === "m-ta1").display_name =
    "아주아주아주긴이름의담임선생님입니다";
  for (const width of [1366, 782]) {
    await page.setViewportSize({ width, height: 900 });
    await openAdmin(page);
    await expect(org(page)).toContainText("외 2개");
    const geo = await page.evaluate(() => {
      const box = (sel) => document.querySelector(sel).getBoundingClientRect();
      const o = document.querySelector("#adminWhoOrg");
      const brand = document.querySelector(".adm-brand");
      return {
        cut: o.scrollWidth > o.clientWidth,
        ellipsis: getComputedStyle(o).textOverflow,
        role: document.querySelector(".adm-who-role").textContent,
        roleRect: box(".adm-who-role"),
        who: box(".adm-who"),
        site: box("#adminSiteBtn"),
        logout: box("#adminLogoutBtn"),
        brandCut: brand.scrollWidth > brand.clientWidth,
        barHeight: box(".adm-bar").height,
      };
    });
    expect(geo.cut, `${width}`).toBe(true);
    expect(geo.ellipsis).toBe("ellipsis");
    expect(geo.role).toBe(" · 선생님");
    expect(geo.roleRect.right).toBeLessThanOrEqual(geo.who.right + 0.5);
    expect(geo.roleRect.width).toBeGreaterThan(30);
    expect(geo.site.right).toBeLessThanOrEqual(geo.who.left + 0.5);
    expect(geo.who.right).toBeLessThanOrEqual(geo.logout.left + 0.5);
    expect(geo.brandCut, `${width}`).toBe(false);
    expect(Math.round(geo.barHeight)).toBe(46);
    await page.goto("/");
  }
});

test("D92-1 phone: two lines, right-aligned — the affiliation above (13px bold white), name · role below (11px grey); the top admin one line", async ({
  browser,
}) => {
  const context = await browser.newContext({ viewport: PHONE });
  const page = await context.newPage();
  await stub(page, { role: "teacher", classes: MORE });
  await openAdmin(page);
  await expect(org(page)).toHaveText("지사A · 새싹반 외 2개");
  const geo = await page.evaluate(() => {
    const box = (sel) => document.querySelector(sel).getBoundingClientRect();
    const look = (sel) => {
      const s = getComputedStyle(document.querySelector(sel));
      return [s.fontSize, s.fontWeight, s.color];
    };
    return {
      org: box("#adminWhoOrg"),
      text: box(".adm-who-text"),
      bar: box(".adm-bar"),
      orgLook: look("#adminWhoOrg"),
      textLook: look(".adm-who-text"),
      orgBg: getComputedStyle(document.querySelector("#adminWhoOrg"))
        .backgroundColor,
      icons: ["#adminMenuToggle", "#adminSiteBtn", "#adminLogoutBtn"].map(
        (sel) => {
          const r = box(sel);
          return { left: r.left, right: r.right };
        },
      ),
      who: box(".adm-who"),
      width: document.documentElement.clientWidth,
    };
  });
  expect(geo.org.bottom).toBeLessThanOrEqual(geo.text.top + 1); // two lines
  expect(Math.abs(geo.org.right - geo.text.right)).toBeLessThanOrEqual(1);
  expect(geo.orgLook).toEqual(["13px", "700", "rgb(255, 255, 255)"]);
  expect(geo.textLook).toEqual(["11px", "400", "rgb(195, 196, 199)"]);
  expect(geo.orgBg).toBe("rgba(0, 0, 0, 0)"); // no box on a phone
  expect(Math.round(geo.bar.height)).toBe(46);
  expect(geo.org.top).toBeGreaterThanOrEqual(geo.bar.top);
  expect(geo.text.bottom).toBeLessThanOrEqual(geo.bar.bottom);
  for (const icon of geo.icons) {
    expect(icon.left).toBeGreaterThanOrEqual(0);
    expect(icon.right).toBeLessThanOrEqual(geo.width);
    expect(
      icon.right <= geo.who.left + 0.5 || icon.left >= geo.who.right - 0.5,
    ).toBe(true);
  }
  await context.close();

  const admin = await browser.newContext({ viewport: PHONE });
  const adminPage = await admin.newPage();
  await stub(adminPage, { role: "admin" });
  await openAdmin(adminPage);
  await expect(org(adminPage)).toBeHidden();
  await expect(whoText(adminPage)).toHaveText("최고관리자");
  await admin.close();
});

test("D92-2 회원 관리: first column '아이디 (이름)' — the ID bold, the name plain; no name → the ID alone; no 이름 column; search by name", async ({
  browser,
}) => {
  // the top admin: both branches, members with and without a name
  const context = await browser.newContext({ viewport: PC });
  const page = await context.newPage();
  await stub(page, { role: "admin" });
  await openAdmin(page, "members");
  await expect(page.locator("#lmsMemberList thead th")).toHaveText([
    "아이디 (이름)",
    "역할",
    "지사",
    "반",
    "상태",
  ]);
  const first = (id) =>
    page.locator(`.lms-member-row[data-member-id="${id}"] td.adm-col-primary`);
  await expect(first("m-s1").locator(".adm-row-title")).toHaveText("s1");
  await expect(first("m-s1").locator(".lms-member-name")).toHaveText("(학생1)");
  expect(
    await first("m-s1").evaluate((td) => {
      const title = td.querySelector(".adm-row-title");
      const name = td.querySelector(".lms-member-name");
      return {
        line: `${title.textContent}${title.nextSibling.textContent}${name.textContent}`,
        weights: [title, name].map((n) => getComputedStyle(n).fontWeight),
        sameLine:
          Math.abs(
            title.getBoundingClientRect().top -
              name.getBoundingClientRect().top,
          ) < 2,
      };
    }),
  ).toEqual({ line: "s1 (학생1)", weights: ["700", "400"], sameLine: true });
  // no name (branch B's student): the ID alone, no brackets
  await expect(first("m-sb").locator(".lms-member-name")).toHaveCount(0);
  expect(await first("m-sb").locator(".adm-row-title").textContent()).toBe(
    "sb",
  );
  expect(await first("m-sb").textContent()).not.toContain("(");
  await expect(page.locator('td[data-colname="이름"]')).toHaveCount(0);
  // search by a name
  await page.locator("#lmsMemberSearch").fill("학생1");
  await expect(page.locator("#lmsMemberList .lms-member-row")).toHaveCount(1);
  await expect(first("m-s1")).toBeVisible();
  await context.close();

  // a teacher: no 지사 column; the row buttons as before
  const teacher = await browser.newContext({ viewport: PC });
  const tPage = await teacher.newPage();
  await stub(tPage, { role: "teacher" });
  await openAdmin(tPage);
  await expect(tPage.locator("#lmsMemberList thead th")).toHaveText([
    "아이디 (이름)",
    "역할",
    "반",
    "상태",
  ]);
  const s1 = tPage.locator('.lms-member-row[data-member-id="m-s1"]');
  await expect(s1.locator("td.adm-col-primary")).toContainText("s1 (학생1)");
  await expect(s1.locator(".lms-member-activity")).toBeVisible();
  await expect(s1.locator(".lms-member-edit")).toBeVisible();
  await expect(s1.locator(".lms-member-toggle")).toBeVisible();
  await teacher.close();
});

test("D92-2 회원 관리 on a phone: the folded row shows '아이디 (이름)'; unfolded, no 이름 line", async ({
  browser,
}) => {
  const context = await browser.newContext({ viewport: PHONE });
  const page = await context.newPage();
  await stub(page, { role: "branch" });
  await openAdmin(page);
  const row = page.locator('.lms-member-row[data-member-id="m-s1"]');
  await expect(row.locator("td.adm-col-primary")).toBeVisible();
  await expect(row.locator(".lms-member-name")).toBeVisible();
  await expect(row.locator("td.adm-col-primary")).toContainText("s1 (학생1)");
  await expect(row.locator('td[data-colname="역할"]')).toBeHidden();
  await row.locator(".adm-row-toggle").click();
  await expect(row.locator('td[data-colname="역할"]')).toBeVisible();
  expect(
    await row
      .locator("td[data-colname]:not(.adm-col-primary)")
      .evaluateAll((tds) => tds.map((td) => td.dataset.colname)),
  ).toEqual(["역할", "반", "상태"]);
  // the fold button stays clear of the name
  const [name, toggle] = await Promise.all([
    row.locator(".lms-member-name").boundingBox(),
    row.locator(".adm-row-toggle").boundingBox(),
  ]);
  expect(name.x + name.width).toBeLessThanOrEqual(toggle.x + 0.5);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await context.close();
});

test("D92-3 a student page's Back is a button: both texts, white with the accent border, 36px on a PC and 44px on a phone", async ({
  browser,
}) => {
  for (const [size, height] of [
    [PC, 36],
    [PHONE, 44],
  ]) {
    const context = await browser.newContext({ viewport: size });
    const page = await context.newPage();
    await stub(page, {
      role: "teacher",
      members: MEMBERS,
      classMembers: CLASS_MEMBERS,
    });
    await openAdmin(page, "activity");
    await page.getByRole("button", { name: "김하준 활동 자세히" }).click();
    await expect(page).toHaveURL(/#admin\/activity\/[0-9a-f-]{36}$/);
    const back = page.locator("#saBack");
    await expect(back).toHaveText("학생 활동 목록");
    const look = await back.evaluate((el) => {
      const s = getComputedStyle(el);
      return {
        height: el.getBoundingClientRect().height,
        border: [s.borderTopWidth, s.borderTopStyle, s.borderTopColor],
        radius: s.borderRadius,
        bg: s.backgroundColor,
        color: s.color,
        font: [s.fontSize, s.fontWeight],
        icon: Boolean(el.querySelector("svg")),
      };
    });
    expect(Math.round(look.height), `${size.width}`).toBe(height);
    expect(look.border).toEqual(["1px", "solid", "rgb(31, 102, 168)"]);
    expect(look.radius).toBe("3px");
    expect(look.bg).toBe("rgb(255, 255, 255)");
    expect(look.color).toBe("rgb(31, 102, 168)");
    expect(look.font).toEqual(["14px", "700"]);
    expect(look.icon).toBe(true);
    await back.click();
    await expect(page).toHaveURL(/#admin\/activity$/);

    // from 회원 관리's [활동]: the same button, its other text
    await page.goto("/#admin/members");
    await page
      .locator(
        `.lms-member-row[data-member-id="${KID.hajun}"] .lms-member-activity`,
      )
      .click();
    await expect(back).toHaveText("회원 관리");
    expect(Math.round((await back.boundingBox()).height), `${size.width}`).toBe(
      height,
    );
    await back.click();
    await expect(page).toHaveURL(/#admin\/members$/);
    await context.close();
  }
});
