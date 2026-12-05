import { expect, test } from "@playwright/test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { webpSize } from "../scripts/sync-covers.mjs";

// D98 — level background trial on the four May pages (D98-6). The pictures are
// static files (assets/bg-characters, no Supabase egress); page_backgrounds
// rows only hold their placement. Pinned here:
//   1. phones (B안, D98-6b): the copyright goes up under the board and a strip
//      under it holds the lower pictures at 40%, standing on the page end; the
//      upper ("sky") ones are hidden; full image and bands stay; the editor
//      keeps the old phone layout;
//   2. an element whose src is a site path (not a Storage URL) shows on the
//      page and the editor moves, resizes, deletes and saves it as usual;
//   3. the D98-6 May layout at 27 window sizes: nothing covered (12px by the
//      real outline), nothing cut off, feet on the page end, the size of each
//      band;
//   4. the edge rule (D98-6b) on the live May layout of 2026-12-04: every
//      picture keeps its 1366px distance from its side (left / right edge or
//      the middle) and its 1366px hidden part under the page end, times the
//      share of that width — with the PM's own numbers;
//   5. the editor draws each element at the size and place the page shows at
//      that window width, and dragging saves what 1366 shows;
//   6. the editor's "책 캐릭터" group: 18 site files by level (5, 6, 3, 4);
//   7. characters.json (the group's list + the May placement): its shape, and
//      every file it names exists, in exactly that case.
// Production Supabase is blocked for the whole context; reads are stubbed.
const SUPABASE = /^https:\/\/[^/]+\.supabase\.co\//;
const LAYOUT = "assets/bg-characters/characters.json";
const LEVELS = ["beginner", "level-1", "level-2", "level-3"];

async function blockSupabase(
  page,
  rows = [],
  writes = [],
  asked = [],
  content = [],
) {
  await page.context().route(SUPABASE, (route) => {
    const request = route.request();
    const url = request.url();
    asked.push(`${request.method()} ${url}`);
    if (/\/rest\/v1\/page_backgrounds/.test(url)) {
      if (request.method() === "GET") return route.fulfill({ json: rows });
      writes.push({ method: request.method(), body: request.postDataJSON() });
      return route.fulfill({ status: 201, json: [] });
    }
    if (/\/rest\/v1\/content_pages/.test(url) && request.method() === "GET") {
      return route.fulfill({ json: content });
    }
    if (/\/rest\/v1\//.test(url) && request.method() === "GET") {
      return route.fulfill({ json: [] });
    }
    return route.abort();
  });
  await page.addInitScript(() => {
    try {
      localStorage.setItem("cra:dev-live", "1");
    } catch {
      /* offline config: the stubs are simply never asked */
    }
  });
}

// Any existing picture will do here (the D98 files are pinned by the last test).
const BAND_SRC = "assets/beginner-march-book-2.jpg";

test.describe("D98 background characters", () => {
  test.beforeEach(async ({}, testInfo) => {
    test.skip(
      testInfo.project.name !== "desktop",
      "sets its own viewport sizes; run once",
    );
  });

  // B안 (D98-6b): page 2 on a phone with pictures on the floor. Two of them
  // (left, and the wide school bus on the right) and one in the sky.
  const PHONE_ELEMENTS = [
    {
      src: "/assets/bg-characters/level-2/october-l.webp",
      x: 6.37,
      y: 97.4,
      w: 12.45,
      r: 0,
      z: 0,
      fx: false,
    },
    {
      src: "/assets/bg-characters/level-3/september-r.webp",
      x: 93.63,
      y: 103.02,
      w: 12.3,
      r: 0,
      z: 1,
      fx: false,
    },
    {
      src: "/assets/bg-characters/level-2/may-r.webp",
      x: 93.78,
      y: 21.82,
      w: 11.85,
      r: 0,
      z: 2,
      fx: false,
    },
  ];
  // Runs in the page: the strip and the pictures (left/right = from the
  // frame's own edges, under = below the page end).
  function phoneLayout() {
    const box = (el) => el.getBoundingClientRect();
    const line = document.querySelector(".site-footer p");
    const text = document.createRange();
    text.selectNodeContents(line);
    const inner = document.querySelector("#contentScreen .section-inner");
    const footer = document.querySelector(".site-footer");
    const frame = box(document.querySelector("#pageBgLayer .page-bg-el-frame"));
    const end = box(document.querySelector(".app-shell")).bottom;
    return {
      strip: document.body.classList.contains("bg-phone-floor"),
      innerPad: getComputedStyle(inner).paddingBottom,
      footerPad: getComputedStyle(footer).paddingTop,
      board: box(document.querySelector("#contentScreen .lesson-board")).bottom,
      inner: box(inner).bottom,
      footer: box(footer).top,
      textBottom: text.getBoundingClientRect().bottom,
      pictures: [
        ...document.querySelectorAll(
          "#pageBgLayer .page-bg-el:not(.page-bg-band)",
        ),
      ].map((img) => {
        const r = box(img);
        return {
          src: img.getAttribute("src"),
          shown: getComputedStyle(img).display !== "none",
          left: r.left - frame.left,
          right: frame.right - r.right,
          top: r.top,
          width: r.width,
          under: r.bottom - end,
        };
      }),
    };
  }

  test("phones (B안): the copyright under the board, the lower pictures at 40% in a strip under it on the page end, 12px clear; no sky; full image and bands stay; the editor keeps the old layout", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const row = (elements) => ({
      level: "level-1",
      page: "page2",
      month: "May",
      data: { full: null, videoUrl: null, elements },
    });
    await blockSupabase(page, [row(PHONE_ELEMENTS)]);
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto("/#content/level-1/May");
    await page.waitForFunction(
      () => window.craBg?.settled && window.craContent?.settled,
    );
    await page.evaluate(() => document.fonts.ready);
    await loaded(page, "#pageBgLayer .page-bg-el");
    const design = await page.evaluate(phoneLayout);
    expect(design.strip).toBe(false);
    expect(design.pictures.every((p) => p.shown)).toBe(true);

    for (const [width, height] of [
      [375, 812],
      [360, 740],
      [414, 896],
      [600, 960],
    ]) {
      const at = `${width}x${height}`;
      await resizeTo(page, width, height);
      await loaded(page, "#pageBgLayer .page-bg-el:not(.page-bg-el--sky)");
      const seen = await page.evaluate(phoneLayout);
      expect(seen.strip, at).toBe(true);
      expect(seen.innerPad, at).toBe("16px");
      expect(seen.footerPad, at).toBe("4px");
      expect(Math.abs(seen.inner - seen.board - 16), at).toBeLessThan(1);
      expect(Math.abs(seen.footer - seen.inner), at).toBeLessThan(1);
      const [left, right, sky] = seen.pictures;
      expect(sky.shown, `${at} sky`).toBe(false);
      for (const [name, now, then] of [
        ["left", left, design.pictures[0]],
        ["right", right, design.pictures[1]],
      ]) {
        expect(now.shown, `${at} ${name}`).toBe(true);
        expect(
          Math.abs(now.width - 0.4 * then.width),
          `${at} ${name} width`,
        ).toBeLessThan(1);
        expect(
          Math.abs(now.under - 0.4 * then.under),
          `${at} ${name} under`,
        ).toBeLessThan(1);
      }
      expect(
        Math.abs(left.left - 0.4 * design.pictures[0].left),
        at,
      ).toBeLessThan(1);
      expect(
        Math.abs(right.right - 0.4 * design.pictures[1].right),
        at,
      ).toBeLessThan(1);
      // The strip = 12px + the tallest picture as shown.
      const top = Math.min(left.top, right.top);
      expect(top - seen.textBottom, `${at} strip`).toBeGreaterThan(11.9);
      expect(top - seen.textBottom, `${at} strip`).toBeLessThan(12.5);
      const clear = await page.evaluate(measurePictures);
      clear.pictures
        .filter((p) => p.width > 0)
        .forEach((p) =>
          expect(p.gap, `${at} near ${p.near}`).toBeGreaterThan(11.5),
        );
    }

    // No picture on the floor (only the sky one): the phone page as before.
    await page.evaluate(
      ([sky]) => {
        const { bgCache, bgKey, applyPageBackground } = window.craBg;
        bgCache[bgKey("level-1", "page2", "May")] = { elements: [sky] };
        applyPageBackground("content");
      },
      [PHONE_ELEMENTS[2]],
    );
    let seen = await page.evaluate(phoneLayout);
    expect(seen.strip).toBe(false);
    expect(seen.innerPad).toBe("151px");
    expect(seen.pictures[0].shown).toBe(false);

    // Full image and full-width bands stay on phones.
    await page.evaluate(
      ([elements, full, band]) => {
        const { bgCache, bgKey, applyPageBackground } = window.craBg;
        bgCache[bgKey("level-1", "page2", "May")] = {
          full,
          elements: [
            ...elements,
            {
              src: band,
              fw: true,
              fmode: "stretch",
              anchor: "bottom",
              off: 0,
              x: 50,
              y: 50,
              w: 100,
              r: 0,
              fx: false,
              z: 3,
            },
          ],
        };
        applyPageBackground("content");
      },
      [PHONE_ELEMENTS, "assets/beginner-march-book-1.jpg", BAND_SRC],
    );
    await expect(page.locator("#pageBgLayer .page-bg-band")).toBeVisible();
    await expect(page.locator("#pageBgLayer .page-bg-full")).toBeVisible();
    await loaded(page, "#pageBgLayer .page-bg-el:not(.page-bg-el--sky)");
    seen = await page.evaluate(phoneLayout);
    expect(seen.strip).toBe(true);

    // The editor keeps the old phone layout: no strip, every element's shell
    // at its stored % (the sky one too).
    await openEditor(page);
    seen = await page.evaluate(phoneLayout);
    expect(seen.strip).toBe(false);
    expect(seen.innerPad).toBe("151px");
    const shells = page.locator("#pageBgLayer .page-bg-el-frame .bg-edit-el");
    await expect(shells).toHaveCount(3);
    await expect(shells.locator("img").first()).toBeVisible();
    await expect(page.locator(".bg-edit-el.page-bg-el--laid")).toHaveCount(0);
    const [shellWidth, frameWidth] = await page.evaluate(() =>
      [".bg-edit-el", ".page-bg-el-frame"].map(
        (s) =>
          document.querySelector(`#pageBgLayer ${s}`).getBoundingClientRect()
            .width,
      ),
    );
    expect(Math.abs(shellWidth - 0.1245 * frameWidth)).toBeLessThan(1);
    await page.locator("#bgEditorClose").click();
    await expect(page.locator("#bgEditorPanel")).toBeHidden();
    await expect
      .poll(() =>
        page.evaluate(() => document.body.classList.contains("bg-phone-floor")),
      )
      .toBe(true);

    // The site's 767px line: a tablet has no strip and shows the sky too.
    await resizeTo(page, 768, 1024);
    seen = await page.evaluate(phoneLayout);
    expect(seen.strip).toBe(false);
    expect(seen.pictures.every((p) => p.shown)).toBe(true);
  });

  test("a static-file element shows on the page; the editor moves, resizes, deletes and saves it", async ({
    page,
  }) => {
    const left = "/assets/bg-characters/level-1/july-l.webp";
    const right = "/assets/bg-characters/level-1/april-r.webp";
    const writes = [];
    await blockSupabase(
      page,
      [
        {
          level: "level-1",
          page: "page2",
          month: "March",
          data: {
            full: null,
            videoUrl: null,
            elements: [
              { src: left, x: 7, y: 95, w: 12, r: 0, z: 0, fx: false },
              { src: right, x: 93, y: 95, w: 12, r: 0, z: 1, fx: true },
            ],
          },
        },
      ],
      writes,
    );
    await page.setViewportSize({ width: 1366, height: 900 });
    await page.goto("/#content/level-1/March");
    await page.waitForFunction(() => window.craBg && window.craBg.settled);
    const els = page.locator("#pageBgLayer .page-bg-el");
    await expect(els).toHaveCount(2);
    await expect
      .poll(() =>
        els.evaluateAll((nodes) =>
          nodes.map((n) => n.complete && n.naturalWidth > 0),
        ),
      )
      .toEqual([true, true]);

    await page.evaluate(() => {
      isAdmin = true;
      updateAdminUI();
      window.craBg.ready = true;
    });
    await page.locator("#bgEditFab").click();
    await expect(page.locator("#bgEditorPanel")).toBeVisible();
    // The ghost preview lifts the page content over the edit layer
    // (pointer-events:none), so the shells still take the drag.
    const shells = page.locator("#pageBgLayer .bg-edit-el");
    await expect(shells).toHaveCount(2);

    const before = await page.evaluate(() =>
      /* global bgEdit */
      JSON.parse(JSON.stringify(bgEdit.data.elements)),
    );
    const box = await shells.nth(0).boundingBox();
    await expectOnTop(
      page,
      { x: box.x + box.width / 2, y: box.y + box.height / 3 },
      '#pageBgLayer .bg-edit-el[data-bg-index="0"]',
    );
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 3);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 40, box.y + box.height / 3, {
      steps: 4,
    });
    await page.mouse.up();
    const handle = page.locator(
      "#pageBgLayer .bg-edit-el.selected .bg-edit-resize",
    );
    await expect(handle).toHaveCount(1);
    // The drag ended in a re-render: until its fresh <img> has loaded the shell
    // has no height and the handle sits elsewhere.
    await expect
      .poll(() =>
        shells
          .locator("img")
          .evaluateAll((n) => n.every((i) => i.naturalWidth)),
      )
      .toBe(true);
    const hb = await handle.boundingBox();
    await expectOnTop(
      page,
      { x: hb.x + hb.width / 2, y: hb.y + hb.height / 2 },
      "#pageBgLayer .bg-edit-el.selected .bg-edit-resize",
    );
    await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
    await page.mouse.down();
    await page.mouse.move(hb.x + hb.width / 2 + 30, hb.y + hb.height / 2 + 30, {
      steps: 4,
    });
    await page.mouse.up();
    const moved = await page.evaluate(() => bgEdit.data.elements[0]);
    expect(moved.src).toBe(left);
    expect(moved.x).toBeGreaterThan(before[0].x);
    expect(moved.w).toBeGreaterThan(before[0].w);

    // Select the right one and delete it. (The floating editor panel sits
    // over the right edge, so the selection is made the way a click on the
    // shell makes it; the delete itself is the panel button.)
    await page.evaluate(() => {
      /* global selectBgElement */
      selectBgElement(1);
    });
    await expect(
      page.locator('#pageBgLayer .bg-edit-el.selected[data-bg-index="1"]'),
    ).toHaveCount(1);
    await page.locator('#bgElTools [data-el-act="delete"]').click();
    await expect(shells).toHaveCount(1);

    page.once("dialog", (dialog) => dialog.dismiss());
    await page.locator("#bgSaveMonth").click();
    await expect.poll(() => writes.length).toBe(1);
    const sent = writes[0].body;
    const row = Array.isArray(sent) ? sent[0] : sent;
    expect(row.level).toBe("level-1");
    expect(row.page).toBe("page2");
    expect(row.month).toBe("March");
    expect(row.data.elements).toHaveLength(1);
    expect(row.data.elements[0].src).toBe(left);
    expect(row.data.elements[0].x).toBeCloseTo(moved.x, 5);
    expect(row.data.elements[0].w).toBeCloseTo(moved.w, 5);
    expect(row.data.full).toBeNull();
    expect(row.data.videoUrl).toBeNull();
  });

  // D98-6 — the saved x/y/w are the 1366 design; app.js layoutBgElement
  // (D98-6b) turns them into the sizes and places below.
  const SIZES = [
    [360, 740],
    [375, 812],
    [414, 896],
    [600, 960],
    [768, 700],
    [768, 1024],
    [820, 1180],
    [960, 700],
    [1024, 600],
    [1024, 768],
    [1024, 1366],
    [1180, 650],
    [1180, 820],
    [1181, 700],
    [1220, 700],
    [1249, 700],
    [1249, 900],
    [1250, 700],
    [1280, 800],
    [1366, 768],
    [1366, 900],
    [1367, 768],
    [1440, 900],
    [1536, 864],
    [1680, 1050],
    [1920, 1080],
    [2560, 1440],
  ];
  const WIDE = /level-1\/december-l|level-3\/september-r/;
  const TALL = /beginner\/may-r/;
  // Share of the 1366px size (1351px frame) on this screen.
  function shareAt(width, height, frameWidth, { src, y }) {
    if (width >= 1367) return 1;
    if (width >= 1250) return frameWidth / 1351;
    if (width <= 767) return 0.4;
    if (y < 50) return 0.38;
    if (width >= 1181) return WIDE.test(src) ? 0.62 : 0.42;
    if (height >= width) return WIDE.test(src) ? 0.8 : 0.62;
    if (TALL.test(src)) return 0.33;
    return WIDE.test(src) ? 0.68 : 0.47;
  }
  for (const level of LEVELS) {
    test(`${level} May at 27 window sizes: its pictures (phones: not the sky one), 12px clear of everything, not cut off, on the page end, the right size`, async ({
      page,
    }) => {
      test.setTimeout(120_000);
      const { pages } = JSON.parse(readFileSync(LAYOUT, "utf8"));
      const elements = pages[`${level}|May`];
      const covers = Object.fromEntries(
        ["book-1", "book-2"].map((b) => [
          b,
          `/assets/covers/${level}/may/${b}.jpg`,
        ]),
      );
      await blockSupabase(
        page,
        [
          {
            level,
            page: "page2",
            month: "May",
            data: { full: null, videoUrl: null, elements },
          },
        ],
        [],
        [],
        [{ level, month: "May", videos: {}, labels: {}, covers }],
      );
      await page.goto(`/#content/${level}/May`);
      await page.waitForFunction(
        () => window.craBg?.settled && window.craContent?.settled,
      );
      await page.evaluate(() => document.fonts.ready);
      for (const [width, height] of SIZES) {
        const at = `${level} ${width}x${height}`;
        await resizeTo(page, width, height);
        await loaded(page, "#pageBgLayer .page-bg-el");
        await page.waitForFunction(() =>
          [...document.querySelectorAll("#lessonGrid img")].every(
            (img) => img.complete,
          ),
        );
        const seen = await page.evaluate(measurePictures);
        const shown = elements.filter((item) => width > 767 || item.y >= 50);
        expect(seen.pictures, at).toHaveLength(shown.length);
        seen.pictures.forEach((picture, i) => {
          const item = shown[i];
          const name = `${at} ${item.src}`;
          expect(picture.gap, `${name} near ${picture.near}`).toBeGreaterThan(
            11.5,
          );
          expect(picture.left, name).toBeGreaterThanOrEqual(0);
          expect(picture.right, name).toBeLessThanOrEqual(seen.pageWidth);
          expect(picture.bottom, name).toBeLessThanOrEqual(seen.pageBottom);
          const share = shareAt(width, height, seen.frameWidth, item);
          expect(
            Math.abs(picture.width - share * (item.w / 100) * 1351),
            `${name} width`,
          ).toBeLessThan(1.5);
          if (item.y >= 50) {
            const under = seen.pageBottom - picture.bottom;
            expect(under, `${name} feet`).toBeGreaterThan(0);
            expect(under, `${name} feet`).toBeLessThan(9);
          }
        });
      }
    });
  }
  // Runs in the page: each shown picture's box and the smallest distance from
  // its visible pixels to anything it must not cover.
  function measurePictures() {
    const text = document.createRange();
    text.selectNodeContents(document.querySelector(".site-footer p"));
    const obstacles = [
      [".lesson-button", "day"],
      [".book-title-card", "cover"],
      [".content-type", "toolbar"],
      [".week-label", "week"],
      [".content-nav-prev, #contentScreen .content-nav-next", "nav"],
      ["#contentLevelName, #contentScreen .content-month-badge", "title"],
    ]
      .flatMap(([selector, kind]) =>
        [...document.querySelectorAll(`#contentScreen ${selector}`)].map(
          (el) => [kind, el.getBoundingClientRect()],
        ),
      )
      .concat([["footer", text.getBoundingClientRect()]])
      .filter(([, r]) => r.width && r.height);
    const pictures = [...document.querySelectorAll("#pageBgLayer .page-bg-el")]
      .filter((img) => getComputedStyle(img).display !== "none")
      .map((img) => {
        const r = img.getBoundingClientRect();
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(r.width);
        canvas.height = Math.round(r.height);
        const ctx = canvas.getContext("2d");
        if (/scaleX\(-1\)/.test(img.style.transform)) {
          ctx.translate(canvas.width, 0);
          ctx.scale(-1, 1);
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
        let gap = Infinity;
        let near = "";
        for (let y = 0; y < canvas.height; y += 1) {
          for (let x = 0; x < canvas.width; x += 1) {
            if (data[(y * canvas.width + x) * 4 + 3] <= 40) continue;
            for (const [kind, o] of obstacles) {
              const dx = Math.max(o.left - r.left - x, r.left + x - o.right, 0);
              const dy = Math.max(o.top - r.top - y, r.top + y - o.bottom, 0);
              const d = Math.hypot(dx, dy);
              if (d < gap) [gap, near] = [d, kind];
            }
          }
        }
        const { left, right, bottom, width } = r;
        return { left, right, bottom, width, gap, near };
      });
    return {
      pictures,
      frameWidth: document
        .querySelector("#pageBgLayer .page-bg-el-frame")
        .getBoundingClientRect().width,
      pageWidth: document.documentElement.clientWidth,
      pageBottom: document.querySelector(".app-shell").getBoundingClientRect()
        .bottom,
    };
  }

  // The way a teacher gets there: no reload on the May page itself.
  test("opened from the month page the May pictures stand at the same places as after a reload", async ({
    page,
  }) => {
    const { pages } = JSON.parse(readFileSync(LAYOUT, "utf8"));
    const rows = LEVELS.map((level) => ({
      level,
      page: "page2",
      month: "May",
      data: { full: null, videoUrl: null, elements: pages[`${level}|May`] },
    }));
    await blockSupabase(page, rows);
    await page.setViewportSize({ width: 1920, height: 1080 });
    const seat = async () => {
      await loaded(page, "#pageBgLayer .page-bg-el");
      await expect(page.locator("#pageBgLayer .page-bg-el")).toHaveCount(2);
      return boxes(page, "#pageBgLayer .page-bg-el");
    };
    for (const level of LEVELS) {
      await page.goto(`/#months/${level}`);
      await page.waitForFunction(() => window.craBg && window.craBg.settled);
      await page.evaluate((l) => {
        location.hash = `#content/${l}/May`;
      }, level);
      await page.waitForTimeout(800);
      const walked = await seat();
      await page.reload();
      await page.waitForFunction(() => window.craBg && window.craBg.settled);
      await page.waitForTimeout(800);
      const reloaded = await seat();
      walked.forEach((box, i) =>
        box.forEach((v, j) =>
          expect(Math.abs(v - reloaded[i][j]), `${level} ${i}`).toBeLessThan(2),
        ),
      );
    }
  });

  // D98-3 — what the editor shows IS what the page shows at that width.
  const EDIT_ELEMENTS = [
    {
      src: "/assets/bg-characters/level-1/july-l.webp",
      x: 8,
      y: 95,
      w: 12,
      r: 0,
      z: 0,
      fx: false,
    },
    {
      src: "assets/beginner-march-book-1.jpg",
      x: 30,
      y: 80,
      w: 6,
      r: 15,
      z: 1,
      fx: false,
    },
    {
      src: "/assets/bg-characters/level-1/april-r.webp",
      x: 92,
      y: 95,
      w: 12,
      r: 0,
      z: 2,
      fx: true,
    },
    {
      src: "/assets/bg-characters/level-1/december-l.webp", // "wide"
      x: 60,
      y: 103,
      w: 12,
      r: 0,
      z: 3,
      fx: false,
    },
    {
      src: "/assets/bg-characters/beginner/may-r.webp", // "tall"
      x: 94,
      y: 84,
      w: 9,
      r: 0,
      z: 4,
      fx: true,
    },
    {
      src: "/assets/bg-characters/level-2/may-r.webp", // "sky"
      x: 93,
      y: 21.82,
      w: 11,
      r: 0,
      z: 5,
      fx: false,
    },
  ];
  const boxes = (page, selector) =>
    page.locator(selector).evaluateAll((nodes) =>
      nodes.map((n) => {
        const r = n.getBoundingClientRect();
        return [r.left, r.top, r.right, r.bottom];
      }),
    );
  const loaded = (page, selector) =>
    expect
      .poll(() =>
        page
          .locator(selector)
          .evaluateAll(
            (n) => n.length > 0 && n.every((i) => i.naturalWidth > 0),
          ),
      )
      .toBe(true);
  // The page re-measures the content frame on the window's resize event, which
  // can come after setViewportSize returns: wait until the frame fits again.
  async function resizeTo(page, width, height) {
    await page.setViewportSize({ width, height });
    await expect
      .poll(() =>
        page.evaluate(() => {
          const f = document
            .querySelector("#pageBgLayer .page-bg-el-frame")
            .getBoundingClientRect();
          const c = document
            .querySelector("#contentScreen .section-inner")
            .getBoundingClientRect();
          // A height-only change leaves the frame's own box as it was: the
          // distance to the page end is what tells it has been re-measured.
          const slack = parseFloat(
            document
              .querySelector("#pageBgLayer .page-bg-el-frame")
              .style.getPropertyValue("--bg-el-slack"),
          );
          const end = document
            .querySelector(".app-shell")
            .getBoundingClientRect().bottom;
          return (
            ["left", "top", "width", "height"].every(
              (k) => Math.abs(f[k] - c[k]) < 1,
            ) && Math.abs(end - f.bottom - slack) < 1
          );
        }),
      )
      .toBe(true);
  }
  async function openEditor(page) {
    await page.evaluate(() => {
      isAdmin = true;
      updateAdminUI();
      window.craBg.ready = true;
    });
    await page.locator("#bgEditFab").click();
    await expect(page.locator("#bgEditorPanel")).toBeVisible();
  }
  // D98-7 — the docked panel stands over the right edge (1366, 1920): drag it
  // by its header to `left`, as an editor user does, before pressing there.
  async function movePanelTo(page, left) {
    const panel = page.locator("#bgEditorPanel");
    const head = panel.locator(".bg-editor-head");
    const hb = await head.boundingBox();
    await head.hover({ position: { x: 12, y: 12 } });
    await page.mouse.down();
    await page.mouse.move(left + 12, hb.y + 12, { steps: 4 });
    await page.mouse.up();
    await expect
      .poll(async () => Math.round((await panel.boundingBox()).x))
      .toBe(left);
  }
  // The topmost thing at the press point must be what the test means to
  // press, not the panel over it (D98-7: a drag at 1920 had been pressing
  // the docked panel and passed by chance).
  async function expectOnTop(page, point, selector) {
    const top = await page.evaluate(
      ([x, y, sel]) => {
        const el = document.elementFromPoint(x, y);
        if (el && el.closest(sel)) return "ok";
        return el ? `${el.tagName}.${el.className}` : "nothing";
      },
      [point.x, point.y, selector],
    );
    expect(top, `pressed at ${point.x},${point.y}: ${selector}`).toBe("ok");
  }

  test("the editor shows each element at the size and place the page shows, at every width, and saves the stored values", async ({
    page,
  }) => {
    const writes = [];
    await blockSupabase(
      page,
      [
        {
          level: "level-1",
          page: "page2",
          month: "March",
          data: { full: null, videoUrl: null, elements: EDIT_ELEMENTS },
        },
      ],
      writes,
    );
    await page.goto("/#content/level-1/March");
    await page.waitForFunction(() => window.craBg && window.craBg.settled);
    for (const [width, height] of [
      [1366, 900],
      [1280, 800],
      [1920, 1080],
      [2560, 1440],
      [1220, 700],
      [1024, 768],
      [768, 1024],
    ]) {
      await resizeTo(page, width, height);
      await loaded(page, "#pageBgLayer .page-bg-el");
      const shown = await boxes(page, "#pageBgLayer .page-bg-el");
      expect(shown).toHaveLength(EDIT_ELEMENTS.length);
      await openEditor(page);
      await loaded(page, "#pageBgLayer .bg-edit-el img");
      const edited = await boxes(page, "#pageBgLayer .bg-edit-el");
      expect(edited).toHaveLength(EDIT_ELEMENTS.length);
      edited.forEach((box, i) =>
        box.forEach((v, j) =>
          expect(
            Math.abs(v - shown[i][j]),
            `${width}x${height} element ${i} edge ${j}`,
          ).toBeLessThan(1.5),
        ),
      );
      if (width === 768) break; // saved from here (the shrunk view)
      await page.locator("#bgEditorClose").click();
    }
    page.once("dialog", (dialog) => dialog.dismiss());
    await page.locator("#bgSaveMonth").click();
    await expect.poll(() => writes.length).toBe(1);
    const sent = writes[0].body;
    const row = Array.isArray(sent) ? sent[0] : sent;
    expect(row.data.elements).toEqual(EDIT_ELEMENTS);
  });

  // D98-3 — the Beginner March model page (its row is untouched; saved live on
  // 2026-07-21). On wide screens it must look as at 1366: the small bear clear
  // of the week labels, the princess no more cut off by the page edge.
  test("the Beginner March model keeps its 1366 places on wide screens, on the page and in the editor", async ({
    page,
  }) => {
    const library =
      "https://jguuexcgyvyljbcqfpib.supabase.co/storage/v1/object/public/backgrounds/library/";
    const model = [
      ["1785033280852-6_edit.png", 6.416, 84.282, 15.006, false],
      ["1785035965464-3_edit.png", 20.212, 96.463, 4.958, false],
      ["1785033340467-9_edit.png", 95.109, 76.63, 17.672, true],
    ].map(([file, x, y, w, fx], z) => ({
      src: library + file,
      x,
      y,
      w,
      r: 0,
      z,
      fx,
    }));
    await blockSupabase(page, [
      {
        level: "beginner",
        page: "page2",
        month: "March",
        data: { full: null, videoUrl: null, elements: model },
      },
    ]);
    // Any picture will do: widths and left/right edges do not depend on it.
    await page.context().route(`${library}*`, (route) =>
      route.fulfill({
        path: "assets/bg-characters/beginner/april-l.webp",
        contentType: "image/webp",
      }),
    );
    await page.setViewportSize({ width: 1366, height: 900 });
    await page.goto("/#content/beginner/March");
    await page.waitForFunction(() => window.craBg && window.craBg.settled);
    // From the page's own side: the bear from the left, the princess from the
    // right (negative = cut off by the page edge).
    const places = async (selector) => {
      await loaded(
        page,
        selector === ".bg-edit-el" ? ".bg-edit-el img" : selector,
      );
      const [king, bear, princess] = await boxes(page, selector);
      const right = await page.evaluate(
        () => document.documentElement.clientWidth,
      );
      const weekLeft = await page
        .locator("#contentScreen .week-label")
        .first()
        .evaluate((n) => n.getBoundingClientRect().left);
      expect(king[2]).toBeLessThan(bear[0]);
      return {
        bearLeft: bear[0],
        bearRight: bear[2],
        princessCut: (princess[2] - right) / (princess[2] - princess[0]),
        weekLeft,
      };
    };
    const base = await places(".page-bg-el");
    for (const [width, height] of [
      [1440, 900],
      [1920, 1080],
      [2560, 1440],
    ]) {
      await resizeTo(page, width, height);
      const now = await places(".page-bg-el");
      const at = `${width}x${height}`;
      expect(Math.abs(now.bearLeft - base.bearLeft), at).toBeLessThan(25);
      expect(now.bearRight, at).toBeLessThan(now.weekLeft - 8);
      expect(Math.abs(now.princessCut - base.princessCut), at).toBeLessThan(
        0.02,
      );
      await openEditor(page);
      const edit = await places(".bg-edit-el");
      expect(edit.bearLeft, at).toBeCloseTo(now.bearLeft, 0);
      expect(edit.princessCut, at).toBeCloseTo(now.princessCut, 2);
      await page.locator("#bgEditorClose").click();
    }
  });

  test("dragging in the editor: the picture follows the pointer at every width, move = pointer / (1366px design px x share), resize = distance from the shown centre", async ({
    page,
  }) => {
    await blockSupabase(page, [
      {
        level: "level-1",
        page: "page2",
        month: "March",
        data: { full: null, videoUrl: null, elements: EDIT_ELEMENTS },
      },
    ]);
    await page.goto("/#content/level-1/March");
    await page.waitForFunction(() => window.craBg && window.craBg.settled);
    for (const [width, height] of [
      [1366, 900],
      [1920, 1080],
      [1024, 768],
    ]) {
      const at = `${width}x${height}`;
      await resizeTo(page, width, height);
      await openEditor(page);
      const shell = page.locator('#pageBgLayer .bg-edit-el[data-bg-index="0"]');
      await loaded(page, '#pageBgLayer .bg-edit-el[data-bg-index="0"] img');
      const frame = await page
        .locator("#pageBgLayer .page-bg-el-frame")
        .boundingBox();
      const item = () => page.evaluate(() => ({ ...bgEdit.data.elements[0] }));

      // Move: the saved % changes by pointer px / the 1366px design's px
      // (1% of x = 13.51px, of y on the floor = 6.69px) times this width's
      // share, and the picture follows the pointer 1:1 on screen.
      const before = await shell.boundingBox();
      const grab = {
        x: Math.round(before.x + before.width / 2),
        y: Math.round(before.y + before.height / 2),
      };
      await expectOnTop(
        page,
        grab,
        '#pageBgLayer .bg-edit-el[data-bg-index="0"]',
      );
      await page.mouse.move(grab.x, grab.y);
      await page.mouse.down();
      await page.mouse.move(grab.x + 60, grab.y - 45, { steps: 3 });
      await page.mouse.up();
      const moved = await item();
      const share = width === 1024 ? 0.47 : Math.min(1, frame.width / 1351);
      expect(moved.x, at).toBeCloseTo(8 + 60 / (13.51 * share), 3);
      const yStep = 6.69 * share;
      expect(Math.abs(moved.y - (95 - 45 / yStep)), at).toBeLessThan(0.1);
      expect(moved.w, at).toBe(12);
      // The drag ends in a re-render with a fresh <img>; wait for its height.
      await loaded(page, '#pageBgLayer .bg-edit-el[data-bg-index="0"] img');
      const after = await shell.boundingBox();
      expect(Math.abs(after.x - before.x - 60), at).toBeLessThan(1);
      expect(Math.abs(after.y - before.y + 45), at).toBeLessThan(1);

      // Resize: w grows by how much farther the pointer is from the centre of
      // the picture as it is shown. With no scaling (1366) that centre is the
      // stored x/y, moved down with the page end.
      const centre = {
        x: after.x + after.width / 2,
        y: after.y + after.height / 2,
      };
      if (width === 1366) {
        // A window taller than the content moves lower pictures down with the
        // page end (103px under the frame = the 1366x768 design).
        const floorDrop = await page.evaluate(() => {
          const end = (selector) =>
            document.querySelector(selector).getBoundingClientRect().bottom;
          return Math.max(
            0,
            end(".app-shell") - end("#pageBgLayer .page-bg-el-frame") - 103,
          );
        });
        expect(centre.x).toBeCloseTo(
          frame.x + (moved.x / 100) * frame.width,
          0,
        );
        expect(centre.y).toBeCloseTo(
          frame.y + (moved.y / 100) * frame.height + floorDrop,
          0,
        );
      }
      const handle = page.locator("#pageBgLayer .bg-edit-resize");
      const hb = await handle.boundingBox();
      expect(hb.width, `${at} handle stays 16px`).toBeCloseTo(16, 0);
      const p0 = {
        x: Math.round(hb.x + hb.width / 2),
        y: Math.round(hb.y + hb.height / 2),
      };
      await expectOnTop(page, p0, "#pageBgLayer .bg-edit-resize");
      await page.mouse.move(p0.x, p0.y);
      await page.mouse.down();
      await page.mouse.move(p0.x + 20, p0.y - 24, { steps: 3 });
      await page.mouse.up();
      const dist = (p) => Math.hypot(p.x - centre.x, p.y - centre.y);
      const resized = await item();
      expect(resized.w, at).toBeCloseTo(
        (12 * dist({ x: p0.x + 20, y: p0.y - 24 })) / dist(p0),
        1,
      );
      expect(resized.w, at).toBeGreaterThan(12);
      expect(resized.x, at).toBe(moved.x);
      expect(resized.y, at).toBe(moved.y);

      // Throw the changes away (two-step close) before the next width.
      await page.locator("#bgEditorClose").click();
      await page.locator("#bgEditorClose").click();
      await expect(page.locator("#bgEditorPanel")).toBeHidden();
    }
  });

  // D98-6b — the edge rule, on the live May layout of 2026-12-04 (Bigwave's
  // edit, read from the site). Its Storage pictures are served here as blank
  // pictures of their own size: only the boxes are measured.
  const LIVE = JSON.parse(
    readFileSync("tests/fixtures/bg-live-may-2026-12-04.json", "utf8"),
  );
  async function serveLiveStorage(page) {
    await page
      .context()
      .route(
        /\/storage\/v1\/object\/public\/backgrounds\/library\//,
        (route) => {
          const [w, h] =
            LIVE.storageSizes[route.request().url().split("/").pop()];
          return route.fulfill({
            contentType: "image/svg+xml",
            body: `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"></svg>`,
          });
        },
      );
  }
  // Runs in the page: every picture's box from the frame's own edges and
  // middle, and below the page end.
  function edgeLayout(selector) {
    const frame = document
      .querySelector("#pageBgLayer .page-bg-el-frame")
      .getBoundingClientRect();
    const end = document
      .querySelector(".app-shell")
      .getBoundingClientRect().bottom;
    return {
      frameWidth: frame.width,
      frameHeight: frame.height,
      pictures: [...document.querySelectorAll(`#pageBgLayer ${selector}`)].map(
        (node) => {
          const r = node.getBoundingClientRect();
          return {
            src: (node.getAttribute("src") || "").split("/").pop(),
            shown: getComputedStyle(node).display !== "none",
            left: r.left - frame.left,
            right: frame.right - r.right,
            centre: (r.left + r.right) / 2 - (frame.left + frame.width / 2),
            cy: (r.top + r.bottom) / 2 - frame.top,
            under: r.bottom - end,
            width: r.width,
            absLeft: r.left,
            absRight: r.right,
          };
        },
      ),
    };
  }

  test("the edge rule on the live May pages: each picture keeps its 1366px distance from its side and its hidden part under the page end, times the share of the width; the PM's numbers", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const rows = LEVELS.map((level) => ({
      level,
      page: "page2",
      month: "May",
      data: {
        full: null,
        videoUrl: null,
        elements: LIVE.pages[`${level}|May`],
      },
    }));
    await blockSupabase(page, rows);
    await serveLiveStorage(page);
    // The PM's measurements on the live site (1366) times the share (±2px).
    const PM = {
      overlap: { 1366: 92, 1920: 92, 2560: 92, 1024: 43, 1200: 39, 375: 37 },
      centre: { 1366: 151, 1920: 151, 375: 60 },
      under: {
        beginner: [
          "may-l.webp",
          { 1366: 21, 1920: 21, 2560: 21, 1024: 10, 375: 8 },
        ],
        "level-2": [
          "1785042131809-18_edit.png",
          { 1366: 153, 1024: 72, 375: 61 },
        ],
        "level-3": [
          "1785042417375-24_edit.png",
          { 1366: 65, 1024: 31, 375: 26 },
        ],
      },
    };
    const pmChecked = new Set();
    for (const level of LEVELS) {
      const elements = LIVE.pages[`${level}|May`];
      await page.setViewportSize({ width: 1366, height: 768 });
      await page.goto(`/#content/${level}/May`);
      await page.waitForFunction(
        () => window.craBg?.settled && window.craContent?.settled,
      );
      await resizeTo(page, 1366, 768);
      await loaded(page, "#pageBgLayer .page-bg-el");
      const design = await page.evaluate(edgeLayout, ".page-bg-el");
      expect(design.frameWidth).toBeCloseTo(1351, 0);
      for (const [width, height] of [
        [1366, 768],
        [1366, 900],
        [1920, 1080],
        [2560, 1440],
        [1280, 800],
        [1200, 800],
        [1024, 768],
        [820, 1180],
        [375, 812],
      ]) {
        const at = `${level} ${width}x${height}`;
        await resizeTo(page, width, height);
        await loaded(page, "#pageBgLayer .page-bg-el");
        const now = await page.evaluate(edgeLayout, ".page-bg-el");
        now.pictures.forEach((p, i) => {
          const item = elements[i];
          const was = design.pictures[i];
          const name = `${at} ${p.src}`;
          if (width <= 767 && item.y < 50) {
            expect(p.shown, `${name} sky on a phone`).toBe(false);
            return;
          }
          expect(p.shown, name).toBe(true);
          const s = shareAt(width, height, now.frameWidth, item);
          expect(
            Math.abs(p.width - s * was.width),
            `${name} width`,
          ).toBeLessThan(1);
          const side = item.x < 35 ? "left" : item.x > 65 ? "right" : "centre";
          expect(
            Math.abs(p[side] - s * was[side]),
            `${name} from the ${side}`,
          ).toBeLessThan(1.5);
          if (item.y >= 50) {
            expect(
              Math.abs(p.under - s * was.under),
              `${name} under the page end`,
            ).toBeLessThan(1.5);
          } else if (width >= 1250) {
            expect(
              Math.abs(p.cy - (item.y / 100) * now.frameHeight),
              name,
            ).toBeLessThan(1);
          } else {
            expect(
              Math.abs(p.cy - (96 + (item.y - 21.82) * 0.38 * 6.75)),
              name,
            ).toBeLessThan(1);
          }
        });
        const pick = (file) => now.pictures.find((p) => p.src === file);
        if (level === "beginner" && PM.overlap[width]) {
          const overlap =
            pick("1785033280852-6_edit.png").absRight -
            pick("may-l.webp").absLeft;
          expect(
            Math.abs(overlap - PM.overlap[width]),
            `${at} overlap ${overlap}`,
          ).toBeLessThan(2);
          pmChecked.add(`overlap ${width}`);
        }
        if (level === "beginner" && PM.centre[width]) {
          const centre = pick("1785036008987-1_edit.png").centre;
          expect(
            Math.abs(centre - PM.centre[width]),
            `${at} centre ${centre}`,
          ).toBeLessThan(2);
          pmChecked.add(`centre ${width}`);
        }
        const under = PM.under[level];
        if (under && under[1][width]) {
          const hidden = pick(under[0]).under;
          expect(
            Math.abs(hidden - under[1][width]),
            `${at} hidden ${hidden}`,
          ).toBeLessThan(2);
          pmChecked.add(`${level} under ${width}`);
        }
      }
    }
    expect(pmChecked.size).toBe(6 + 3 + 5 + 3 + 3);
  });

  test("dragged in the editor at 1920, pictures stand at the same distance from their side and the page end at 1366, on the page and in the editor", async ({
    page,
  }) => {
    const writes = [];
    await blockSupabase(
      page,
      [
        {
          level: "level-1",
          page: "page2",
          month: "March",
          data: { full: null, videoUrl: null, elements: EDIT_ELEMENTS },
        },
      ],
      writes,
    );
    await page.goto("/#content/level-1/March");
    await page.waitForFunction(() => window.craBg && window.craBg.settled);
    await resizeTo(page, 1920, 1080);
    await openEditor(page);
    // Clear of every picture here: the cover ends at 457px, December starts
    // at 1006px.
    await movePanelTo(page, 560);
    // The left picture (0) and the right one (2), both on the floor. The
    // right one is grabbed at a fifth of its width: the tall Beginner picture
    // (4) stands over its middle.
    for (const [index, dx, dy, along] of [
      [0, 70, -30, 0.5],
      [2, -50, -20, 0.2],
    ]) {
      const shell = `#pageBgLayer .bg-edit-el[data-bg-index="${index}"]`;
      await loaded(page, `${shell} img`);
      const b = await page.locator(shell).boundingBox();
      const grab = {
        x: Math.round(b.x + b.width * along),
        y: Math.round(b.y + b.height / 2),
      };
      await expectOnTop(page, grab, shell);
      await page.mouse.move(grab.x, grab.y);
      await page.mouse.down();
      await page.mouse.move(grab.x + dx, grab.y + dy, { steps: 3 });
      const held = await page.locator(shell).boundingBox();
      await page.mouse.up();
      await loaded(page, `${shell} img`);
      const dropped = await page.locator(shell).boundingBox();
      // Recorded for the report, not checked: how far the picture missed
      // the pointer while held, and how far it moved on the drop.
      test.info().annotations.push({
        type: "drag 1920",
        description: `picture ${index}: follow ${Math.max(
          Math.abs(held.x - b.x - dx),
          Math.abs(held.y - b.y - dy),
        ).toFixed(2)}px, drop ${Math.max(
          Math.abs(dropped.x - held.x),
          Math.abs(dropped.y - held.y),
        ).toFixed(2)}px`,
      });
    }
    const dragged = await page.evaluate(edgeLayout, ".bg-edit-el");
    page.once("dialog", (dialog) => dialog.dismiss());
    await page.locator("#bgSaveMonth").click();
    await expect.poll(() => writes.length).toBe(1);
    const sent = writes[0].body;
    const saved = (Array.isArray(sent) ? sent[0] : sent).data;
    await page.locator("#bgEditorClose").click();
    await expect(page.locator("#bgEditorPanel")).toBeHidden();
    await page.evaluate((data) => {
      const { bgCache, bgKey, applyPageBackground } = window.craBg;
      bgCache[bgKey("level-1", "page2", "March")] = data;
      applyPageBackground("content");
    }, saved);
    await resizeTo(page, 1366, 768);
    await loaded(page, "#pageBgLayer .page-bg-el");
    const shown = await page.evaluate(edgeLayout, ".page-bg-el");
    for (const [index, side] of [
      [0, "left"],
      [2, "right"],
    ]) {
      for (const key of [side, "under"]) {
        expect(
          Math.abs(shown.pictures[index][key] - dragged.pictures[index][key]),
          `${index} ${key}`,
        ).toBeLessThan(1);
      }
    }
    await openEditor(page);
    await loaded(page, "#pageBgLayer .bg-edit-el img");
    const edited = await page.evaluate(edgeLayout, ".bg-edit-el");
    for (const index of [0, 2]) {
      for (const key of ["left", "right", "under", "width"]) {
        expect(
          Math.abs(edited.pictures[index][key] - shown.pictures[index][key]),
          `editor ${index} ${key}`,
        ).toBeLessThan(1);
      }
    }
  });

  // D98-6c — a drag keeps the side and half the picture started with, so
  // crossing 35% / 65% or the middle height no longer jumps; the drop takes
  // the side and half from where it landed on this screen and works x/y back,
  // so it stays there. Where no plain x/y leads there (wide screens and
  // tablets pull the groups apart) side / floor are stored with it.
  // Drags in 16 steps; the picture's centre must move exactly as the pointer.
  async function dragInSteps(page, index, to) {
    const shell = page.locator(
      `#pageBgLayer .bg-edit-el[data-bg-index="${index}"]`,
    );
    await loaded(
      page,
      `#pageBgLayer .bg-edit-el[data-bg-index="${index}"] img`,
    );
    const centre = (r) => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });
    const before = await shell.boundingBox();
    const grab = {
      x: Math.round(centre(before).x),
      y: Math.round(centre(before).y),
    };
    await expectOnTop(
      page,
      grab,
      `#pageBgLayer .bg-edit-el[data-bg-index="${index}"]`,
    );
    await page.mouse.move(grab.x, grab.y);
    await page.mouse.down();
    let jump = 0;
    let last = before;
    for (let i = 1; i <= 16; i += 1) {
      const px = grab.x + Math.round(((to.x - grab.x) * i) / 16);
      const py = grab.y + Math.round(((to.y - grab.y) * i) / 16);
      await page.mouse.move(px, py);
      last = await shell.boundingBox();
      jump = Math.max(
        jump,
        Math.abs(centre(last).x - centre(before).x - (px - grab.x)),
        Math.abs(centre(last).y - centre(before).y - (py - grab.y)),
        Math.abs(last.width - before.width),
      );
    }
    await page.mouse.up();
    await loaded(
      page,
      `#pageBgLayer .bg-edit-el[data-bg-index="${index}"] img`,
    );
    const after = await shell.boundingBox();
    return {
      jump,
      drop: Math.max(
        Math.abs(centre(after).x - centre(last).x),
        Math.abs(centre(after).y - centre(last).y),
      ),
      sizeRatio: after.width / last.width,
      item: await page.evaluate((i) => ({ ...bgEdit.data.elements[i] }), index),
    };
  }

  test("dragging across 35% / 65% or the middle height: the picture follows the pointer (no jump), stays where it is dropped (±1px), and 1366 shows the stored x/y", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await blockSupabase(page, [
      {
        level: "level-1",
        page: "page2",
        month: "March",
        data: { full: null, videoUrl: null, elements: EDIT_ELEMENTS },
      },
    ]);
    await page.goto("/#content/level-1/March");
    await page.waitForFunction(() => window.craBg && window.craBg.settled);
    // Three pictures that do not overlap: 0 = left floor (x 8, y 95),
    // 1 = right floor (x 92), 2 = sky (x 93, y 21.82).
    const PICTURES = [0, 2, 5].map((i) => EDIT_ELEMENTS[i]);
    // [case, picture, where to drop its centre (share of the frame), what is
    // stored with it at 1920 and at 1024]. Where no plain x/y shows the spot,
    // the nearest side / half is kept: e.g. 60% of the height at 1920 is
    // y 60 in the sky rather than y 25.8 on the floor (1366 keeps it there).
    const CASES = [
      [
        "① 35% → left part",
        0,
        { x: 0.3 },
        [{ side: "left" }, { side: "left" }],
      ],
      ["① 35% → middle", 0, { x: 0.5 }, [{}, {}]],
      [
        "① 65% → middle",
        1,
        { x: 0.62 },
        [{ side: "center" }, { side: "center" }],
      ],
      [
        "② up, past the middle line",
        0,
        { y: 0.6 },
        [{ floor: false }, { floor: true }],
      ],
      ["② up to the sky", 0, { y: 0.3 }, [{}, { floor: false }]],
      [
        "② sky down to the floor",
        2,
        { y: 0.7 },
        [{ floor: true }, { floor: true }],
      ],
    ];
    const dropped1920 = [];
    for (const [width, height] of [
      [1920, 1080],
      [1024, 768],
    ]) {
      await resizeTo(page, width, height);
      await openEditor(page);
      // The panel stands over the right side: move it to the middle, clear
      // of the three pictures (only the drops land under it).
      await movePanelTo(page, Math.round(width / 2 - 160));
      const frame = await page
        .locator("#pageBgLayer .page-bg-el-frame")
        .boundingBox();
      for (const [name, index, share, kept] of CASES) {
        const at = `${width} ${name}`;
        await page.evaluate((elements) => {
          bgEdit.data.elements = elements.map((item) => ({ ...item }));
          bgEdit.selected = -1;
          renderBgEditCanvas();
        }, PICTURES);
        const box = await page
          .locator(`#pageBgLayer .bg-edit-el[data-bg-index="${index}"]`)
          .boundingBox();
        const to = {
          x: share.x ? frame.x + share.x * frame.width : box.x + box.width / 2,
          y: share.y
            ? frame.y + share.y * frame.height
            : box.y + box.height / 2,
        };
        const result = await dragInSteps(page, index, to);
        test.info().annotations.push({
          type: "drag",
          description: `${at}: jump ${result.jump.toFixed(2)}px, drop ${result.drop.toFixed(2)}px`,
        });
        expect(result.jump, `${at}: jump while dragging`).toBeLessThan(1);
        expect(result.drop, `${at}: moved after the drop`).toBeLessThanOrEqual(
          1,
        );
        // Tablets: a picture that changes half takes that half's share
        // (sky 0.38, floor 0.47) about the same centre.
        const ratio =
          width === 1024 && index === 0 && share.y === 0.3
            ? 0.38 / 0.47
            : width === 1024 && index === 2
              ? 0.47 / 0.38
              : 1;
        expect(result.sizeRatio, `${at}: size`).toBeCloseTo(ratio, 2);
        // Only what x/y alone would get wrong is stored.
        const expected = kept[width === 1920 ? 0 : 1];
        expect(result.item.side, `${at}: side`).toBe(expected.side);
        expect(result.item.floor, `${at}: floor`).toBe(expected.floor);
        if (width === 1920) dropped1920.push(result.item);
      }
      await page.locator("#bgEditorClose").click();
      await page.locator("#bgEditorClose").click();
      await expect(page.locator("#bgEditorPanel")).toBeHidden();
    }
    // At 1366 every picture stands at its stored x/y (the design), whatever
    // side or half it keeps.
    await resizeTo(page, 1366, 768);
    await openEditor(page);
    await page.evaluate((elements) => {
      bgEdit.data.elements = elements;
      bgEdit.selected = -1;
      renderBgEditCanvas();
    }, dropped1920);
    await loaded(page, "#pageBgLayer .bg-edit-el img");
    const frame = await page
      .locator("#pageBgLayer .page-bg-el-frame")
      .boundingBox();
    expect(frame.width).toBeCloseTo(1351, 0);
    for (const [i, item] of dropped1920.entries()) {
      const b = await page
        .locator(`#pageBgLayer .bg-edit-el[data-bg-index="${i}"]`)
        .boundingBox();
      expect(
        Math.abs(b.x + b.width / 2 - frame.x - (item.x / 100) * 1351),
        `1366 x ${CASES[i][0]}`,
      ).toBeLessThan(1);
      expect(
        Math.abs(b.y + b.height / 2 - frame.y - (item.y / 100) * frame.height),
        `1366 y ${CASES[i][0]}`,
      ).toBeLessThan(1);
    }
  });

  test("책 캐릭터: 18 site files by level (5, 6, 3, 4), no month box, added at the listed placement and saved; no Storage request, no upload or delete", async ({
    page,
  }) => {
    const { library } = JSON.parse(readFileSync(LAYOUT, "utf8"));
    const writes = [];
    const asked = [];
    await blockSupabase(page, [], writes, asked);
    await page.setViewportSize({ width: 1366, height: 900 });
    await page.goto("/#content/level-1/May");
    await page.waitForFunction(() => window.craBg && window.craBg.settled);
    await openEditor(page);

    const section = page.locator("#bgCharSection");
    const cards = section.locator(".bg-char-item");
    const labels = section.locator(".bg-char-label");
    const level = section.locator("#bgCharLevel");
    // Starts from the level being edited.
    await expect(level).toHaveValue("level-1");
    await expect(labels).toHaveText(
      library["level-1"].map(({ name }) => `Level 1 · ${name}`),
    );
    await expect(section.locator("select")).toHaveCount(1);
    // Nothing but the thumbnails and the help "?" can be pressed here.
    await expect(section.locator("button:not(.bg-help)")).toHaveCount(6);
    await expect(section.locator('input[type="file"]')).toHaveCount(0);
    await expect(
      page.getByText(
        "옮긴 뒤 노트북·큰 모니터 등 다른 화면에서도 버튼·표지를 가리지 않는지 확인하세요.",
      ),
    ).toBeVisible();
    // The May-trial note is gone (D98-7: level backgrounds on all 10 months).
    await expect(page.locator("#bgTrialNote")).toHaveCount(0);
    await expect(page.getByText("5월 시험 중")).toHaveCount(0);

    // Opening the editor lists the uploads (Storage) as before; from here on
    // the group itself asks Supabase nothing.
    // (The list is stubbed to fail, so its status line marks the end of it.)
    await expect(page.locator("#bgEditorStatus")).toHaveText(
      "라이브러리를 불러올 수 없습니다.",
    );
    const askedBefore = asked.length;

    for (const [key, count] of [
      ["beginner", 5],
      ["level-1", 6],
      ["level-2", 3],
      ["level-3", 4],
      ["", 18],
    ]) {
      await level.selectOption(key);
      await expect(cards, key || "all").toHaveCount(count);
    }
    await cards.last().scrollIntoViewIfNeeded();
    await expect
      .poll(() =>
        cards
          .last()
          .locator("img")
          .evaluate((img) => img.naturalWidth),
      )
      .toBeGreaterThan(0);

    // Another level's character goes in at its own placement.
    await level.selectOption("level-2");
    await cards.nth(1).locator("button").click();
    const { name, ...placed } = library["level-2"][1];
    expect(name).toBe("해");
    const elements = () => page.evaluate(() => bgEdit.data.elements);
    expect(await elements()).toEqual([{ ...placed, z: 0 }]);
    await expect(
      page.locator('#pageBgLayer .bg-edit-el.selected[data-bg-index="0"]'),
    ).toHaveCount(1);
    expect(await page.evaluate(() => bgEdit.dirty)).toBe(true);

    // The same one again is not hidden exactly behind the first.
    await cards.nth(1).locator("button").click();
    const two = await elements();
    expect(two).toHaveLength(2);
    expect(two[1].src).toBe(placed.src);
    expect(two[1].w).toBe(placed.w);
    expect(Math.abs(two[1].x - placed.x)).toBeGreaterThan(1);
    await page.locator('#bgElTools [data-el-act="delete"]').click();

    expect(asked.slice(askedBefore)).toEqual([]);
    page.once("dialog", (dialog) => dialog.dismiss());
    await page.locator("#bgSaveMonth").click();
    await expect.poll(() => writes.length).toBe(1);
    const sent = writes[0].body;
    const row = Array.isArray(sent) ? sent[0] : sent;
    expect(row.level).toBe("level-1");
    expect(row.month).toBe("May");
    expect(row.data.elements).toEqual([{ ...placed, z: 0 }]);
  });

  test("characters.json: 18 pictures by level, the four May pages, every file exists and nothing else is in the folder", () => {
    const { library, pages, ...rest } = JSON.parse(
      readFileSync(LAYOUT, "utf8"),
    );
    expect(rest).toEqual({});
    expect(Object.keys(library)).toEqual(LEVELS);
    expect(LEVELS.map((level) => library[level].length)).toEqual([5, 6, 3, 4]);
    expect(Object.keys(pages)).toEqual(LEVELS.map((level) => `${level}|May`));

    const shape = (item, keys, at) => {
      expect(Object.keys(item).sort(), at).toEqual([...keys].sort());
      expect(typeof item.fx, at).toBe("boolean");
      expect(item.r, at).toBe(0);
      for (const k of ["x", "y", "w"]) {
        expect(Number.isFinite(item[k]), `${at} ${k}`).toBe(true);
      }
      expect(item.w, at).toBeGreaterThanOrEqual(5);
      expect(item.w, at).toBeLessThanOrEqual(25);
    };
    // Exact on-disk names (Vercel is case-sensitive, Windows is not).
    const onDisk = LEVELS.flatMap((level) =>
      readdirSync(path.join("assets/bg-characters", level)).map(
        (file) => `/assets/bg-characters/${level}/${file}`,
      ),
    );
    const listed = LEVELS.flatMap((level) =>
      library[level].map((item) => {
        shape(item, ["name", "src", "x", "y", "w", "r", "fx"], item.src);
        expect(item.name).toBeTruthy();
        expect(item.src).toContain(`/assets/bg-characters/${level}/`);
        return item.src;
      }),
    );
    expect([...listed].sort()).toEqual([...onDisk].sort());
    for (const level of LEVELS) {
      const elements = pages[`${level}|May`];
      expect(elements, level).toHaveLength(2);
      elements.forEach((item, index) => {
        shape(item, ["src", "x", "y", "w", "r", "z", "fx"], item.src);
        expect(item.z).toBe(index);
        expect(library[level].map(({ src }) => src)).toContain(item.src);
      });
    }
    let bytes = 0;
    for (const src of onDisk) {
      const file = path.join(".", src);
      bytes += statSync(file).size;
      const size = webpSize(readFileSync(file));
      expect(size, src).not.toBeNull();
      expect(Math.max(size.width, size.height), src).toBeLessThanOrEqual(1200);
    }
    expect(bytes / onDisk.length).toBeLessThan(300 * 1024);
  });
});
