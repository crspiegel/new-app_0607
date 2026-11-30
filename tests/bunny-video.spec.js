import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { SUPABASE, TOKEN, stubBoard } from "./resource-board-stub.mjs";
import { stubLms } from "./lms-admin-stub.mjs";
import {
  ACTIVITY,
  CLASS_MEMBERS,
  KID,
  MEMBERS,
  NOW,
  V,
  at,
} from "./student-activity-fixtures.mjs";
import {
  BUNNY_ALLOW,
  BUNNY_EMBED,
  BUNNY_ID,
  BUNNY_LIBRARY,
  BUNNY_PLAY,
  bunnyEmit,
  bunnyFrame,
  bunnyGot,
  fakeBunny,
} from "./bunny-fake.mjs";

// D95 (PM brief 2026-11-30): Bunny Stream videos. A player.mediadelivery.net
// or iframe.mediadelivery.net address (/embed/ or /play/ <library>/<video>)
// is its own video kind "bunny" and always plays as
// https://player.mediadelivery.net/embed/<library>/<video> in an iframe,
// driven by player.js messages — on the teacher site in our own player shell
// (like Vimeo), on the QR student page like its Vimeo (iPhone: iOS's own
// full screen). A student's Bunny window is logged like a Vimeo one
// (video_kind 'bunny', played seconds) and shows like one on the admin
// '학생 활동' page. Bunny itself is never reached: tests/bunny-fake.mjs
// stands in for the embed page; Supabase is refused for the whole context.

const desktopOnly = (info) =>
  test.skip(info.project.name !== "desktop", "flow only, run once");

/* ---- Address → kind (video-source.js, in Node) --------------------------- */

function videoSource() {
  const context = vm.createContext({ URL, URLSearchParams });
  const file = path.resolve("video-source.js");
  vm.runInContext(readFileSync(file, "utf8"), context, { filename: file });
  return vm.runInContext(
    "({ parseVideoSource, bunnyVideo, bunnyFrameSrc, BUNNY_ORIGIN, BUNNY_ALLOW })",
    context,
  );
}

test("bunny (D95a): /embed and /play on both hosts → kind bunny, played as player.mediadelivery.net/embed", async ({}, info) => {
  desktopOnly(info);
  const vs = videoSource();
  const kind = (url) => JSON.parse(JSON.stringify(vs.parseVideoSource(url)));
  const bunny = { kind: "bunny", library: BUNNY_LIBRARY, id: BUNNY_ID };
  for (const url of [
    BUNNY_PLAY,
    BUNNY_EMBED,
    `https://iframe.mediadelivery.net/embed/${BUNNY_LIBRARY}/${BUNNY_ID}`,
    `https://iframe.mediadelivery.net/play/${BUNNY_LIBRARY}/${BUNNY_ID}`,
    `${BUNNY_EMBED}/`,
    `${BUNNY_PLAY}?autoplay=true&loop=false&muted=false&preload=true&responsive=true`,
    `${BUNNY_EMBED}?t=30#x`,
    `  ${BUNNY_PLAY}  `,
    `https://PLAYER.MediaDelivery.net/embed/${BUNNY_LIBRARY}/${BUNNY_ID.toUpperCase()}`,
    `http://player.mediadelivery.net/play/${BUNNY_LIBRARY}/${BUNNY_ID}`,
  ]) {
    expect(kind(url), url).toEqual(bunny);
  }
  // any other mediadelivery address (or a look-alike host) stays a framed page
  for (const url of [
    `https://player.mediadelivery.net/embed/${BUNNY_LIBRARY}`,
    `https://player.mediadelivery.net/embed/lib-1/${BUNNY_ID}`,
    `https://player.mediadelivery.net/embed/${BUNNY_LIBRARY}/not-a-uuid`,
    `https://player.mediadelivery.net/embed/${BUNNY_LIBRARY}/${BUNNY_ID}/x`,
    `https://player.mediadelivery.net/video/${BUNNY_LIBRARY}/${BUNNY_ID}`,
    `https://player.mediadelivery.net/embed/1234567890123/${BUNNY_ID}`,
    `https://video.mediadelivery.net/embed/${BUNNY_LIBRARY}/${BUNNY_ID}`,
    `https://player.mediadelivery.net.example.com/embed/${BUNNY_LIBRARY}/${BUNNY_ID}`,
    `https://example.com/player.mediadelivery.net/embed/${BUNNY_LIBRARY}/${BUNNY_ID}`,
  ]) {
    expect(kind(url), url).toEqual({ kind: "page", url });
  }
  expect(vs.bunnyVideo("ftp://player.mediadelivery.net/embed/1/x")).toBeNull();
  expect(vs.bunnyVideo("")).toBeNull();
  // the others are unchanged
  expect(kind("https://vimeo.com/76979871").kind).toBe("vimeo");
  expect(kind("https://youtu.be/LPl2AR2rm0g").kind).toBe("youtube");
  expect(kind("https://tps-education.com/58?video=1").kind).toBe("page");

  // the iframe address: always the embed host, fixed iPhone values
  expect(vs.BUNNY_ORIGIN).toBe("https://player.mediadelivery.net");
  expect(vs.BUNNY_ALLOW).toBe(BUNNY_ALLOW);
  expect(
    vs.bunnyFrameSrc(
      { library: BUNNY_LIBRARY, id: BUNNY_ID },
      {
        playsinline: true,
      },
    ),
  ).toBe(`${BUNNY_EMBED}?playsinline=true&disableIosPlayer=false`);
  expect(
    vs.bunnyFrameSrc(
      { library: BUNNY_LIBRARY, id: BUNNY_ID },
      {
        playsinline: false,
      },
    ),
  ).toBe(`${BUNNY_EMBED}?playsinline=false&disableIosPlayer=false`);
});

/* ---- Teacher site: our player shell (app.js) ----------------------------- */

async function teacherSite(page, fake = {}) {
  await page.context().route(SUPABASE, (route) => route.abort());
  await page.route("https://player.vimeo.com/api/player.js", (route) =>
    route.fulfill({ contentType: "text/javascript", body: "" }),
  );
  const bunny = await fakeBunny(page, fake);
  const scripts = [];
  page.on("request", (request) => {
    if (request.resourceType() === "script") scripts.push(request.url());
  });
  await page.goto("/");
  await expect(page.locator("#homeTitle")).toBeVisible();
  return { bunny, scripts };
}

const openBunny = (page, url = BUNNY_PLAY) =>
  page.evaluate((u) => window.craVideo.openVideoPlayer("Opening Song", u), url);

const methods = async (page) => (await bunnyGot(page)).map((m) => m.method);

test("bunny (D95b): teacher site — our shell drives the Bunny iframe; only its own messages count; closed = gone", async ({
  page,
}, info) => {
  desktopOnly(info);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const { bunny, scripts } = await teacherSite(page);
  await openBunny(page);

  const frame = page.locator("#vpFrame iframe");
  await expect(frame).toHaveCount(1);
  await expect(frame).toHaveAttribute(
    "src",
    `${BUNNY_EMBED}?playsinline=true&disableIosPlayer=false`,
  );
  await expect(frame).toHaveAttribute("allow", BUNNY_ALLOW);
  await expect(frame).toHaveAttribute("allowfullscreen", "");
  await expect(frame).toHaveAttribute("title", "Opening Song");
  // our shell, like Vimeo: click layer + control bar (not a framed page)
  const card = page.locator("#videoModal .video-player-card");
  await expect(card).not.toHaveClass(/vp-external/);
  await expect(page.locator("#vpClickLayer")).toBeVisible();
  await expect(card.locator(".vp-controls")).toBeVisible();

  // the player subscribes, sets the volume and plays (after Bunny's "ready")
  await expect.poll(() => methods(page)).toContain("play");
  const got = await bunnyGot(page);
  const listened = got
    .filter((m) => m.method === "addEventListener")
    .map((m) => m.value);
  expect(listened).toEqual(
    expect.arrayContaining([
      "timeupdate",
      "progress",
      "play",
      "pause",
      "ended",
    ]),
  );
  expect(got).toContainEqual({ method: "setVolume", value: 100 });
  await expect(page.locator("#vpToggle")).toHaveAttribute(
    "data-playing",
    "true",
  );

  // Bunny's reports drive the bar (shapes as the real player sent them,
  // D95-2 2026-11-30: timeupdate {seconds, duration}; progress {percent
  // 0..100 — not the spec's 0..1 —, seconds, duration})
  await bunnyEmit(page, "timeupdate", { seconds: 30, duration: 120 });
  await expect(page.locator("#vpCurrent")).toHaveText("0:30");
  await expect(page.locator("#vpDurationLabel")).toHaveText("2:00");
  await expect(page.locator("#vpProgress")).toHaveAttribute(
    "aria-valuenow",
    "25",
  );
  await bunnyEmit(page, "progress", { percent: 50, seconds: 0, duration: 120 });
  await expect
    .poll(() =>
      page.evaluate(
        () => document.querySelector("#vpProgressBuffer").style.width,
      ),
    )
    .toBe("50%");

  // our buttons → Bunny methods
  await page.locator("#vpToggle").click();
  await expect.poll(() => methods(page)).toContain("pause");
  await expect(page.locator("#vpToggle")).toHaveAttribute(
    "data-playing",
    "false",
  );
  await page.locator("#vpProgress").click(); // the middle = 60 of 120 s
  await expect
    .poll(async () => (await bunnyGot(page)).at(-1))
    .toEqual({ method: "setCurrentTime", value: 60 });
  await page.locator("#vpMute").click();
  await expect
    .poll(async () => (await bunnyGot(page)).at(-1))
    .toEqual({ method: "setVolume", value: 0 });

  // the end: our end overlay; with [반복] on, from the start instead
  await bunnyEmit(page, "ended");
  await expect(page.locator("#vpEndOverlay")).toBeVisible();
  await page.locator("#vpReplay").click();
  await expect(page.locator("#vpEndOverlay")).toBeHidden();
  await page.locator("#vpLoop").click();
  const before = (await bunnyGot(page)).length;
  await bunnyEmit(page, "ended");
  await expect
    .poll(async () => (await bunnyGot(page)).slice(before))
    .toEqual([{ method: "setCurrentTime", value: 0 }, { method: "play" }]);
  await expect(page.locator("#vpEndOverlay")).toBeHidden();

  // messages that do not come from THIS iframe are ignored: the page itself,
  // another frame on Bunny's host — even with the right listener id
  const ids = await bunnyFrame(page).evaluate(() => window.__bunny.ids);
  const forged = (seconds) =>
    JSON.stringify({
      context: "player.js",
      version: "0.0.11",
      event: "timeupdate",
      value: { seconds, duration: 120 },
      listener: ids.timeupdate,
    });
  await page.evaluate((msg) => window.postMessage(msg, "*"), forged(99));
  await page.evaluate((src) => {
    const other = document.createElement("iframe");
    other.src = src;
    other.id = "zzOther";
    document.body.append(other);
  }, `${BUNNY_EMBED}?other=1`);
  await expect
    .poll(() => page.frames().some((f) => f.url().includes("other=1")))
    .toBe(true);
  await page
    .frames()
    .find((f) => f.url().includes("other=1"))
    .evaluate((msg) => window.parent.postMessage(msg, "*"), forged(98));
  await bunnyEmit(page, "timeupdate", { seconds: 45, duration: 120 });
  await expect(page.locator("#vpCurrent")).toHaveText("0:45");
  await page.evaluate(() => document.querySelector("#zzOther").remove());

  // closed: the iframe goes; nothing else was asked of Bunny; no script from it
  await page.locator("#videoModal .vp-close").click();
  await expect(page.locator("#videoModal")).toBeHidden();
  await expect(page.locator("#vpFrame iframe")).toHaveCount(0);
  expect(bunny.every((url) => url.startsWith(`${BUNNY_EMBED}?`))).toBe(true);
  expect(
    scripts
      .filter((url) => /mediadelivery|bunny|playerjs|player\.js/i.test(url))
      .filter((url) => !url.startsWith("https://player.vimeo.com/")),
  ).toEqual([]);
  expect(errors).toEqual([]);
});

test("bunny (D95c): the message helper stops listening when destroyed", async ({
  page,
}, info) => {
  desktopOnly(info);
  await teacherSite(page);
  await page.evaluate(async (src) => {
    const frame = document.createElement("iframe");
    frame.src = src;
    const player = bunnyPlayer(frame);
    document.body.append(frame);
    const seen = [];
    window.__helper = { player, seen, frame };
    player.on("timeupdate", (v) => seen.push(v.seconds));
    await new Promise((resolve) => player.on("ready", resolve));
  }, `${BUNNY_EMBED}?helper=1`);
  // the subscription reached the stand-in
  await expect
    .poll(async () => (await bunnyGot(page)).map((m) => m.value))
    .toContain("timeupdate");
  const seen = () => page.evaluate(() => window.__helper.seen);
  await bunnyEmit(page, "timeupdate", { seconds: 1 });
  await expect.poll(seen).toEqual([1]);
  await page.evaluate(() => window.__helper.player.destroy());
  await bunnyEmit(page, "timeupdate", { seconds: 2 });
  await bunnyEmit(page, "timeupdate", { seconds: 3 });
  await page.waitForTimeout(200); // nothing more arrives
  expect(await seen()).toEqual([1]);
});

test("bunny (D95b): teacher site — no answer from Bunny's player in 10 s: its own controls take over", async ({
  page,
}, info) => {
  desktopOnly(info);
  await page.clock.install();
  await teacherSite(page, { ready: false });
  await openBunny(page);
  const card = page.locator("#videoModal .video-player-card");
  await expect(page.locator("#vpFrame iframe")).toHaveCount(1);
  await page.clock.runFor(9000);
  await expect(card).not.toHaveClass(/vp-external/);
  await page.clock.runFor(1500);
  await expect(card).toHaveClass(/vp-external/);
  await expect(page.locator("#vpClickLayer")).toBeHidden();
  await page.locator("#videoModal .vp-close").click();
  await expect(card).not.toHaveClass(/vp-external/);
});

/* ---- Teacher site: the student activity log (D90 rules) ------------------ */

async function student(page) {
  await page.clock.install();
  await stubBoard(page, { role: "student" });
  const calls = [];
  let nextId = 70;
  await page.route(/\/rest\/v1\/rpc\//, async (route) => {
    const request = route.request();
    const name = new URL(request.url()).pathname.split("/").pop();
    calls.push({
      name,
      args: request.postDataJSON(),
      token: request.headers()["x-lms-token"] ?? null,
    });
    if (!name.startsWith("student_activity_")) return route.fallback();
    if (name === "student_activity_save")
      return route.fulfill({ status: 204, body: "" });
    nextId += 1;
    return route.fulfill({ json: nextId });
  });
  await page.route("https://player.vimeo.com/api/player.js", (route) =>
    route.fulfill({ contentType: "text/javascript", body: "" }),
  );
  await fakeBunny(page);
  await page.goto("/");
  await page.waitForFunction(() => window.craBoard && window.craBoard.ready);
  await page.locator("#homeScreen .level-button--level-1").click();
  await page.locator("#monthGrid .month-button").first().click();
  await expect(page).toHaveURL(/#content\/level-1\/March$/);
  await page.waitForFunction(
    () => window.craContent && window.craContent.settled,
  );
  await page.evaluate((url) => {
    const { contentCache, pageKey } = window.craContent;
    contentCache[pageKey("level-1", "March")] = {
      videos: { "w3-Tue": url },
      covers: {},
      labels: {},
    };
  }, BUNNY_PLAY);
  const now = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(now + 1000);
  const saves = () =>
    calls.filter((c) => c.name === "student_activity_save").map((c) => c.args);
  const starts = () => calls.filter((c) => c.name === "student_activity_start");
  return { calls, saves, starts };
}

// Bunny reports the position every `step` s of the page's clock.
async function play(page, from, to, step = 1) {
  for (let s = from + step; s <= to; s += step) {
    await page.clock.runFor(step * 1000);
    await bunnyEmit(page, "timeupdate", { seconds: s, duration: 100 });
  }
}

test("bunny (D95d): a student's Bunny window is logged like Vimeo — kind 'bunny', played seconds without skips, to the end ≥ 90 %", async ({
  page,
}, info) => {
  desktopOnly(info);
  const log = await student(page);
  await page.locator('#lessonGrid .lesson-button[data-slot="w3-Tue"]').click();
  await expect(page.locator("#videoModal")).toBeVisible();
  await expect.poll(() => log.starts().length).toBe(1);
  expect(log.starts()[0]).toEqual({
    name: "student_activity_start",
    args: {
      p_kind: "video",
      p_level: "level-1",
      p_month: "March",
      p_book: 2,
      p_slot: "w3-Tue",
      p_label: "Story · Week 3 · Tue",
      p_video_kind: "bunny",
    },
    token: TOKEN,
  });
  await expect.poll(() => page.evaluate("activity && activity.id")).toBe(71);
  await expect.poll(() => methods(page)).toContain("play");

  await play(page, 0, 10); // 0 → 10 counted
  await page.clock.runFor(1000);
  await bunnyEmit(page, "timeupdate", { seconds: 50, duration: 100 }); // a skip
  await play(page, 50, 55); // 50 → 55 counted
  await page.locator("#videoModal .vp-close").click();
  await expect(page.locator("#videoModal")).toBeHidden();
  await expect.poll(() => log.saves().length).toBe(1);
  expect(log.saves()[0]).toEqual({
    p_id: 71,
    p_played_sec: 15,
    p_duration_sec: 100,
    p_max_pos_sec: 55,
  });

  // watched to the end: saved every 30 s on the way, 95 of 100 s at [닫기]
  await page.locator('#lessonGrid .lesson-button[data-slot="w3-Tue"]').click();
  await expect.poll(() => log.starts().length).toBe(2);
  await expect.poll(() => page.evaluate("activity && activity.id")).toBe(72);
  await play(page, 0, 95, 5);
  await bunnyEmit(page, "ended");
  await expect(page.locator("#vpEndOverlay")).toBeVisible();
  expect(log.saves().length).toBeGreaterThanOrEqual(3); // the 30-s saves
  await page.keyboard.press("Escape");
  await expect(page.locator("#videoModal")).toBeHidden();
  await expect
    .poll(() => log.saves().at(-1))
    .toEqual({
      p_id: 72,
      p_played_sec: 95,
      p_duration_sec: 100,
      p_max_pos_sec: 95,
    });
});

/* ---- QR student page (play.js) -------------------------------------------- */

const BUNNY_ROW = {
  videos: {
    opening: BUNNY_PLAY,
    ending: `https://iframe.mediadelivery.net/embed/${BUNNY_LIBRARY}/${BUNNY_ID}?autoplay=true`,
    "w1-Mon": `https://player.mediadelivery.net/embed/${BUNNY_LIBRARY}/zzz`,
  },
  labels: {},
};

async function qrPage(page, { fullscreenApi = true } = {}) {
  await page.addInitScript(() => {
    try {
      localStorage.setItem("cra:dev-live", "1");
    } catch {
      /* offline config */
    }
  });
  if (!fullscreenApi) {
    await page.addInitScript(() => {
      for (const name of ["fullscreenEnabled", "webkitFullscreenEnabled"]) {
        Object.defineProperty(Document.prototype, name, {
          configurable: true,
          get: () => false,
        });
      }
    });
  }
  const rpc = [];
  await page.context().route(SUPABASE, (route) => {
    const url = route.request().url();
    if (/\/rest\/v1\/content_pages/.test(url))
      return route.fulfill({ json: [BUNNY_ROW] });
    if (/\/rest\/v1\/rpc\//.test(url)) rpc.push(url);
    return route.abort();
  });
  await page.route(/\/assets\/covers\//, (route) =>
    route.fulfill({ status: 404, body: "" }),
  );
  const bunny = await fakeBunny(page);
  await page.goto("/play.html?l=b&m=3&b=1");
  await expect(page.locator("#play")).toHaveAttribute("data-state", "board");
  return { rpc, bunny };
}

const qrFrameParams = async (page) => {
  const frame = page.locator("#playFrame iframe");
  await expect(frame).toHaveCount(1);
  const url = new URL(await frame.getAttribute("src"));
  return {
    path: `${url.origin}${url.pathname}`,
    params: Object.fromEntries(url.searchParams),
  };
};

test("bunny (D95b): QR page — the Bunny iframe like its Vimeo: tap layer after play, end overlay, our ⛶; nothing logged", async ({
  page,
}, info) => {
  desktopOnly(info);
  const { rpc, bunny } = await qrPage(page);
  const resolved = await page.evaluate(
    ([a, b]) => ({
      play: window.craPlay.resolvePlayback(a, "video"),
      iframeHost: window.craPlay.resolvePlayback(b, "video", "direct"),
    }),
    [BUNNY_PLAY, BUNNY_ROW.videos.ending],
  );
  const target = { type: "bunny", library: BUNNY_LIBRARY, id: BUNNY_ID };
  expect(resolved).toEqual({ play: target, iframeHost: target });

  await page.locator('#contentScreen [data-slot="opening"]').click();
  const overlay = page.locator("#playOverlay");
  await expect(overlay).toHaveAttribute("data-state", "playing");
  expect(await qrFrameParams(page)).toEqual({
    path: BUNNY_EMBED,
    params: { playsinline: "true", disableIosPlayer: "false" },
  });
  const frame = page.locator("#playFrame iframe");
  await expect(frame).toHaveAttribute("allow", BUNNY_ALLOW);
  await expect(frame).toHaveAttribute("allowfullscreen", "");
  await expect(frame).toHaveAttribute("title", "Good Morning Song");
  await expect.poll(() => methods(page)).toContain("play");
  // the fake fired "play" for our play(): playing → the tap layer goes on
  await expect(overlay).toHaveAttribute("data-player", "bunny");
  await expect(page.locator("#playClickLayer")).toBeVisible();
  await expect(page.locator("#playFullscreen")).toBeVisible();
  await page.locator("#playClickLayer").click();
  await expect.poll(() => methods(page)).toContain("pause");
  await expect(page.locator("#playStart")).toBeVisible();
  await page.locator("#playStart").click();
  await expect(page.locator("#playStart")).toBeHidden();

  // the end: Watch again / Next (the next filled video slot: ending)
  await bunnyEmit(page, "ended");
  await expect(overlay).toHaveAttribute("data-state", "ended");
  await expect(page.locator("#playAgain")).toBeVisible();
  await expect(page.locator("#playNext")).toBeVisible();
  await page.locator("#playNext").click();
  await expect(page.locator("#playTitle")).toHaveText("Good Bye Song");
  expect((await qrFrameParams(page)).path).toBe(BUNNY_EMBED);

  // a mediadelivery address of another shape: framed as it is
  await page.locator("#playClose").click();
  await expect(overlay).toBeHidden();
  await page.locator('#contentScreen [data-slot="w1-Mon"]').click();
  await expect(page.locator("#playFrame iframe")).toHaveAttribute(
    "src",
    BUNNY_ROW.videos["w1-Mon"],
  );
  expect(rpc).toEqual([]); // the QR page logs nothing
  expect(bunny.length).toBeGreaterThan(0);
});

test("bunny (D95b): QR page on an iPhone (no Fullscreen API) — playsinline=false: iOS's own full screen; our ⛶ hidden", async ({
  page,
}, info) => {
  desktopOnly(info);
  await qrPage(page, { fullscreenApi: false });
  await page.locator('#contentScreen [data-slot="opening"]').click();
  await expect(page.locator("#playOverlay")).toHaveAttribute(
    "data-state",
    "playing",
  );
  expect(await qrFrameParams(page)).toEqual({
    path: BUNNY_EMBED,
    params: { playsinline: "false", disableIosPlayer: "false" },
  });
  await expect.poll(() => methods(page)).toContain("play");
  await expect(page.locator("#playClickLayer")).toBeVisible();
  await expect(page.locator("#playFullscreen")).toBeHidden();
  await bunnyEmit(page, "ended");
  await expect(page.locator("#playFullscreen")).toBeHidden();
});

/* ---- Admin '콘텐츠': the URL box says it takes Bunny too (D95-2) ---------- */

test("bunny (D95-2): admin '콘텐츠' — a video slot's URL box names Bunny next to Vimeo and YouTube; a game slot's is unchanged", async ({
  page,
}, info) => {
  desktopOnly(info);
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.context().route(SUPABASE, (route) => route.abort());
  await stubBoard(page, { role: "admin" });
  await page.goto("/");
  await page.waitForFunction(() => window.craBoard && window.craBoard.ready);
  await page.locator("#adminNavBtn").click();
  await expect(page).toHaveURL(/#admin\/content$/);
  // a weekday (video) slot
  await page.locator("#adminBoard .admin-week-row .admin-slot").first().click();
  await expect(page.locator("#adminSlotModal")).toBeVisible();
  await expect(page.locator("#adminSlotLabel")).toHaveText(
    "영상 URL (Vimeo · YouTube · Bunny) 또는 게임 URL",
  );
  await expect(page.locator("#adminSlotInput")).toHaveAttribute(
    "placeholder",
    "vimeo.com/… · youtu.be/… · mediadelivery.net/…",
  );
  // the whole example fits the box (no cut-off text)
  expect(
    await page.locator("#adminSlotInput").evaluate((el) => {
      const probe = document.createElement("span");
      const css = getComputedStyle(el);
      probe.style.font = css.font;
      probe.style.whiteSpace = "pre";
      probe.textContent = el.placeholder;
      document.body.append(probe);
      const fits =
        probe.getBoundingClientRect().width <=
        el.clientWidth -
          parseFloat(css.paddingLeft) -
          parseFloat(css.paddingRight);
      probe.remove();
      return fits;
    }),
  ).toBe(true);
  // the page's own first text (before any slot is opened) says the same
  const html = readFileSync(path.resolve("index.html"), "utf8");
  expect(html).toContain(">영상 URL (Vimeo · YouTube · Bunny) 또는 게임 URL<");
  expect(html).not.toContain("Vimeo 또는 YouTube");
  await page.keyboard.press("Escape");
  await expect(page.locator("#adminSlotModal")).toBeHidden();
  // a toolbar game slot keeps its own words
  await page
    .locator('#adminBoard .admin-slot[data-slot="game"]')
    .first()
    .click();
  await expect(page.locator("#adminSlotLabel")).toHaveText(
    "게임 URL (사용자 화면에서 모달창으로 열림)",
  );
});

/* ---- Admin '학생 활동': a Bunny row reads like a Vimeo row (D91) ---------- */

test("bunny (D95d): admin '학생 활동' — a Bunny row shows played / length and 끝까지 봄 like Vimeo, and counts in 영상 시청 시간", async ({
  page,
}, info) => {
  desktopOnly(info);
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.context().route(SUPABASE, (route) => route.abort());
  await page.clock.setFixedTime(NOW);
  const activity = [
    ...ACTIVITY,
    {
      member_id: KID.sua,
      ...V,
      slot: "w2-Thu",
      label: "Bunny Story",
      video_kind: "bunny",
      played_sec: 95,
      duration_sec: 100,
      started_at: at("12", "09:00"),
    },
    {
      member_id: KID.sua,
      ...V,
      slot: "w2-Fri",
      label: "Bunny Song",
      video_kind: "bunny",
      played_sec: 30,
      duration_sec: 120,
      started_at: at("12", "09:05"),
    },
  ];
  await stubLms(page, {
    role: "teacher",
    members: MEMBERS,
    classMembers: CLASS_MEMBERS,
    activity,
  });
  await page.goto(`/#admin/activity/${KID.sua}`);
  await expect(page.locator("#saName")).toHaveText("오수아");
  const rows = page.locator("#saDays .sa-log-row.is-video");
  await expect(rows).toHaveCount(2);
  const song = rows.filter({ hasText: "Bunny Song" });
  await expect(song.locator(".sa-log-amount")).toHaveText("0:30 / 2:00");
  await expect(song.locator(".sa-log-result")).toHaveText("25%만 봄");
  const story = rows.filter({ hasText: "Bunny Story" });
  await expect(story.locator(".sa-log-amount")).toHaveText("1:35 / 1:40");
  await expect(story.locator(".sa-log-result")).toHaveText("끝까지 봄");
  await expect(page.locator("#saDetail .sa-res-na")).toHaveCount(0);
  // 95 + 30 s of Bunny = 2분 (Vimeo / YouTube rows are counted the same way)
  await expect(
    page
      .locator("#saDetailSummary .sa-card4")
      .filter({ hasText: "영상 시청 시간" })
      .locator(".sa-card-value"),
  ).toHaveText("2분");
});
