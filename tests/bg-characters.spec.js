import { expect, test } from "@playwright/test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { webpSize } from "../scripts/sync-covers.mjs";

// D98 — level background trial on the four May pages (D98-6). The pictures are
// static files (assets/bg-characters, no Supabase egress); page_backgrounds
// rows only hold their placement. Pinned here:
//   1. phones hide the free elements (characters) but keep the full image and
//      full-width bands — the editor's shells are a different class;
//   2. an element whose src is a site path (not a Storage URL) shows on the
//      page and the editor moves, resizes, deletes and saves it as usual;
//   3. the four May pages at 23 window sizes: nothing covered (12px by the real
//      outline), nothing cut off, feet on the page end, the size of each band;
//   4. the editor draws each element at the size and place the page shows at
//      that window width, and dragging saves what the page shows;
//   5. the editor's "책 캐릭터" group: 18 site files by level (5, 6, 3, 4);
//   6. characters.json (the group's list + the May placement): its shape, and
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

  test("phones hide the free elements; full image and bands stay; the editor still shows them", async ({
    page,
  }) => {
    await blockSupabase(page);
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/#content/level-1/March");
    await page.waitForFunction(() => window.craBg && window.craBg.settled);
    await page.evaluate((src) => {
      const { bgCache, bgKey, applyPageBackground } = window.craBg;
      bgCache[bgKey("level-1", "page2", "March")] = {
        full: "assets/beginner-march-book-1.jpg",
        elements: [
          { src, x: 8, y: 90, w: 14, r: 0, fx: false, z: 0 },
          {
            src,
            fw: true,
            fmode: "stretch",
            anchor: "bottom",
            off: 0,
            x: 50,
            y: 50,
            w: 100,
            r: 0,
            fx: false,
            z: 1,
          },
        ],
      };
      applyPageBackground("content");
    }, BAND_SRC);
    const free = page.locator("#pageBgLayer .page-bg-el:not(.page-bg-band)");
    await expect(free).toHaveCount(1);
    await expect(free).toBeHidden();
    await expect(page.locator("#pageBgLayer .page-bg-band")).toBeVisible();
    await expect(page.locator("#pageBgLayer .page-bg-full")).toBeVisible();

    // The 767px phone line is the site's own (styles.css); a tablet shows them.
    await page.setViewportSize({ width: 768, height: 1024 });
    await expect(free).toBeVisible();
    await page.setViewportSize({ width: 767, height: 1024 });
    await expect(free).toBeHidden();

    // The admin editor is not affected: its shells are .bg-edit-el.
    await page.evaluate(() => {
      /* global isAdmin, updateAdminUI */
      isAdmin = true;
      updateAdminUI();
      window.craBg.ready = true;
    });
    await page.locator("#bgEditFab").click();
    await expect(page.locator("#bgEditorPanel")).toBeVisible();
    await expect(
      page.locator("#pageBgLayer .page-bg-el-frame .bg-edit-el img"),
    ).toBeVisible();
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

  // D98-6 — the saved x/y/w are the 1366 design; styles.css "Screen-size
  // rules" turns them into the sizes and places below.
  const SIZES = [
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
    if (y < 50) return 0.38;
    if (width >= 1181) return WIDE.test(src) ? 0.62 : 0.42;
    if (height >= width) return WIDE.test(src) ? 0.8 : 0.62;
    if (TALL.test(src)) return 0.33;
    return WIDE.test(src) ? 0.68 : 0.47;
  }
  for (const level of LEVELS) {
    test(`${level} May at 23 window sizes: two pictures, 12px clear of everything, not cut off, on the page end, the right size`, async ({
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
        expect(seen.pictures, at).toHaveLength(2);
        seen.pictures.forEach((picture, i) => {
          const item = elements[i];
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
  // Runs in the page: each picture's box and the smallest distance from its
  // visible pixels to anything it must not cover.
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
    const pictures = [
      ...document.querySelectorAll("#pageBgLayer .page-bg-el"),
    ].map((img) => {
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

  test("dragging in the editor: the picture follows the pointer at every width, move = pointer / frame (tablet heights = design px x share), resize = distance from the shown centre", async ({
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

      // Move: the saved % changes by pointer px / frame px, and the picture
      // follows the pointer 1:1 on screen.
      const before = await shell.boundingBox();
      const grab = {
        x: Math.round(before.x + before.width / 2),
        y: Math.round(before.y + before.height / 2),
      };
      await page.mouse.move(grab.x, grab.y);
      await page.mouse.down();
      await page.mouse.move(grab.x + 60, grab.y - 45, { steps: 3 });
      await page.mouse.up();
      const moved = await item();
      expect(moved.x, at).toBeCloseTo(8 + (60 / frame.width) * 100, 3);
      const yStep = width === 1024 ? 6.75 * 0.47 : frame.height / 100;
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
    await expect(page.locator("#bgTrialNote")).toBeVisible();
    await expect(page.locator("#bgTrialNote")).toHaveText(
      "5월 시험 중: 이 쪽만 바꾸려면 [이 월에만 저장]을 누르세요. [레벨 기본값으로 저장]은 다른 달에도 퍼집니다.",
    );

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
