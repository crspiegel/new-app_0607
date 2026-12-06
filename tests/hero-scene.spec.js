import { expect, test } from "@playwright/test";

// D102 / D103 / D103-2 — the main hero's "storybook" scene (hero-scene.js). Pinned here:
//   1. the same 8 pictures at every width (D103: phones and tablets too) —
//      run by every project, and at 390 / 360 / 820 / 768 by hand;
//   2. at the end scene the 4 title words and the 2 buttons show and take the
//      click; the buttons take it even before they have faded in;
//   3. once per tab: the first home view plays the intro, a reload starts at
//      the end scene;
//   4. the scene stops on another screen, behind a banner slide and in a
//      hidden tab, and goes on from the same moment when back — and while it
//      is stopped the seagull's next flight does not start;
//   5. at 18 widths (and every width 1024-1366) no character covers a title
//      word or a button (the seagull flies BEHIND the title by design, so it
//      is left out; the phone / tablet sun sits BEHIND the Google Play button
//      by design), the cast stays inside the hero and the feet stand under the
//      wave's line; at 1024-1366 the title takes 3 lines at most and the
//      buttons clear the wave by 12px;
//   6. the phone sun peeks over the Google Play button from behind it and
//      never touches a title word; tablets (768-1023, D103-2) stack like the
//      phones: title → buttons in one row (the sun behind Google Play) → the
//      8 characters x1.5, at least 15px under the buttons;
//   7. <= 1023px stands on the round hill, >= 1024 on the PC wave;
//   8. the seagull: a different flight every time (seeded here);
//   9. pictures that fail to load leave the title and buttons as they are;
//  10. OS "reduce motion" still plays (10/21 decision).
// Nothing here talks to Supabase: the page runs offline on localhost and the
// live project is blocked for the whole context anyway (D76).
const SUPABASE = /^https:\/\/[^/]+\.supabase\.co\//;
const CAST = [
  "sun",
  "seagull",
  "lion",
  "elephant",
  "chameleon",
  "boy",
  "tractor",
  "dog",
];
const END = 9000; // ms: past every entrance (the last, the phone sun, 6650)
const SEED = 7; // window.craHeroSceneSeed: the same seagull flights each run
// The prototype's phone hill (390 x 120) in the wave's 2048 x 220 box.
const HILL =
  "M0 146.667C325.579 73.333 735.179 40.333 1076.513 40.333C1480.862 40.333 1827.446 77 2048 121V220H0Z";

test.beforeEach(async ({ page }) => {
  await page.context().route(SUPABASE, (route) => route.abort());
});

async function openHome(page) {
  await page.goto("/");
  await page.waitForFunction(
    () => window.craHeroScene && window.craHeroScene.state().started,
  );
}

const sceneState = (page) => page.evaluate(() => window.craHeroScene.state());

// The scene re-lays itself out a frame after the hero resizes.
async function resize(page, width, height) {
  await page.setViewportSize({ width, height });
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(
    () =>
      new Promise((done) =>
        requestAnimationFrame(() =>
          requestAnimationFrame(() => requestAnimationFrame(done)),
        ),
      ),
  );
}

// Every title word and button: opacity, and whether a click at its centre
// lands on it (nothing of the scene on top).
const COPY_STATE = () =>
  [
    ...document.querySelectorAll(
      ".hero-slide--default .hero-word, .hero-slide--default .app-download-button",
    ),
  ].map((el) => {
    const r = el.getBoundingClientRect();
    const hit = document.elementFromPoint(
      r.left + r.width / 2,
      r.top + r.height / 2,
    );
    return {
      text: el.textContent.replace(/\s+/g, " ").trim(),
      opacity: Number(getComputedStyle(el).opacity),
      onTop: !!hit && (hit === el || el.contains(hit)),
    };
  });

// Every scene picture: shown, loaded, with a size.
const CAST_BOXES = () =>
  [...document.querySelectorAll("#heroScene .hero-scene-el")].map((el) => {
    const img = el.querySelector("img");
    const r = img.getBoundingClientRect();
    return {
      k: el.dataset.k,
      shown: getComputedStyle(el).display !== "none",
      loaded: img.complete && img.naturalWidth > 1,
      w: r.width,
      h: r.height,
    };
  });

async function expectWholeCast(page, what) {
  const state = await sceneState(page);
  expect([...state.shown].sort(), what).toEqual([...CAST].sort());
  for (const b of await page.evaluate(CAST_BOXES)) {
    expect(b.shown, `${b.k} ${what}`).toBe(true);
    expect(b.loaded, `${b.k} ${what}`).toBe(true);
    expect(b.w * b.h, `${b.k} ${what}`).toBeGreaterThan(400);
  }
}

test("the hero scene shows all 8 pictures at the window width", async ({
  page,
}) => {
  await openHome(page);
  await page.evaluate((ms) => window.craHeroScene.freeze(ms), END);
  const width = page.viewportSize().width;
  const state = await sceneState(page);
  expect(state.mode).toBe(width >= 1024 ? "pc" : "ph");
  await expectWholeCast(page, `@${width}`);
});

test("phones and tablets show the same 8 pictures (D103)", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "desktop", "widths are set by hand");
  await openHome(page);
  await page.evaluate((ms) => window.craHeroScene.freeze(ms), END);
  for (const [width, height, kind] of [
    [390, 844, "phone"],
    [360, 740, "phone"],
    [820, 1180, "tablet"],
    [768, 1024, "tablet"],
  ]) {
    await resize(page, width, height);
    expect((await sceneState(page)).kind, `@${width}`).toBe(kind);
    await expectWholeCast(page, `@${width}`);
  }
});

test("end scene: the 4 title words and 2 buttons show and take the click", async ({
  page,
}) => {
  await openHome(page);
  // Buttons are clickable before they fade in (hit test at scene time 0).
  // (If the pictures were late the scene skips to its end and the buttons
  // are already in — then only the click is checked.)
  const intro = (await sceneState(page)).intro;
  await page.evaluate(() => window.craHeroScene.freeze(0));
  const before = await page.evaluate(COPY_STATE);
  expect(before).toHaveLength(6);
  for (const b of before.slice(4)) {
    if (intro) expect(b.opacity, b.text).toBe(0);
    expect(b.onTop, b.text).toBe(true);
  }
  await page.evaluate((ms) => window.craHeroScene.freeze(ms), END);
  const after = await page.evaluate(COPY_STATE);
  expect(after.map((c) => c.text.split(" ")[0])).toEqual([
    "Brighter",
    "Thinking",
    "Better",
    "Learning",
    "Download",
    "Get",
  ]);
  for (const c of after) {
    expect(c.opacity, c.text).toBe(1);
    expect(c.onTop, c.text).toBe(true);
  }
  const buttons = page.locator(".hero-slide--default .app-download-button");
  for (let i = 0; i < 2; i += 1) {
    await buttons.nth(i).click({ trial: true });
  }
});

test("once per tab: a reload starts at the end scene", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "desktop", "a tab rule, one project");
  await openHome(page);
  let first = await sceneState(page);
  if (!first.intro) {
    // Pictures/fonts later than 1s on a cold cache: that view showed the end
    // scene and did not count as the intro. Warm now — the next one plays it.
    await page.reload();
    await page.waitForFunction(
      () => window.craHeroScene && window.craHeroScene.state().started,
    );
    first = await sceneState(page);
  }
  expect(first.intro).toBe(true);
  expect(
    await page.evaluate(() => sessionStorage.getItem("cra:hero-scene-played")),
  ).toBe("1");
  expect(first.time).toBeLessThan(1500);
  await page.reload();
  await page.waitForFunction(
    () => window.craHeroScene && window.craHeroScene.state().started,
  );
  const again = await sceneState(page);
  expect(again.intro).toBe(false);
  expect(again.time).toBeGreaterThanOrEqual(6700); // SCENE_END
  const copy = await page.evaluate(COPY_STATE);
  for (const c of copy) expect(c.opacity, c.text).toBe(1);
});

test("the scene stops off the home, behind a banner and in a hidden tab", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "desktop", "same rule at every width");
  await openHome(page);
  await page.waitForFunction(() => window.craHero && window.craHero.settled);
  const running = async () => {
    const s = await sceneState(page);
    expect(s.paused).toBe(false);
    expect(s.running).toBeGreaterThan(0);
  };
  // Stopped = no running animation and the scene clock stands still.
  const stopped = async (what) => {
    await expect
      .poll(async () => (await sceneState(page)).paused, { message: what })
      .toBe(true);
    // pause() lands on the next frame: the clock may still move one frame
    // (~17ms) after the call, so read the stopped time a beat later.
    await page.waitForTimeout(100);
    const a = await sceneState(page);
    await page.waitForTimeout(300);
    const b = await sceneState(page);
    expect(b.running, what).toBe(0);
    expect(b.time, what).toBe(a.time);
    return b.time;
  };
  const resumes = async (what, at) => {
    await expect
      .poll(async () => (await sceneState(page)).paused, { message: what })
      .toBe(false);
    await running();
    const t = (await sceneState(page)).time;
    expect(t, what).toBeGreaterThanOrEqual(at);
    expect(t, what).toBeLessThan(at + 1500); // went on, did not jump
  };
  await running();

  // 1. another screen
  await page.evaluate(() => {
    location.hash = "#months/beginner";
  });
  let at = await stopped("months screen");
  await page.locator(".brand").click();
  await resumes("back home", at);

  // 2. an admin banner slide
  await page.evaluate(() =>
    window.craHero.applyHeroBanner({
      mode: "fade",
      interval: 30,
      banners: [{ src: "assets/beginner-march-book-1.jpg", focus: "top" }],
    }),
  );
  await page.evaluate(() => window.craHero.goTo(1));
  at = await stopped("banner slide");
  await page.evaluate(() => window.craHero.goTo(0));
  await resumes("default slide again", at);
  await page.evaluate(() => window.craHero.applyHeroBanner(null));

  // 3. a hidden tab
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", {
      configurable: true,
      get: () => true,
    });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  at = await stopped("hidden tab");
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", {
      configurable: true,
      get: () => false,
    });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await resumes("tab shown again", at);
});

// Character picture boxes (transparent margins included — stricter than the
// painted outline) against the title words and buttons, in page px; the
// wave's line read from the curve that shows (PC wave or phone hill).
const SCENE_GEOMETRY = () => {
  const hero = document.querySelector(".hero-section").getBoundingClientRect();
  const wave = document.querySelector(".hero-wave");
  const w = wave.getBoundingClientRect();
  const path = [...wave.querySelectorAll("path")].find(
    (p) => getComputedStyle(p).display !== "none",
  );
  const vb = wave.viewBox.baseVal;
  const total = path.getTotalLength();
  const curveY = (px) => {
    const x = ((px - w.left) / w.width) * vb.width;
    let lo = 0;
    let hi = total;
    for (let i = 0; i < 40; i += 1) {
      const mid = (lo + hi) / 2;
      if (path.getPointAtLength(mid).x < x) lo = mid;
      else hi = mid;
    }
    return w.top + (path.getPointAtLength(lo).y / vb.height) * w.height;
  };
  const words = [
    ...document.querySelectorAll(".hero-slide--default .hero-word"),
  ].map((el) => el.getBoundingClientRect());
  const buttons = [
    ...document.querySelectorAll(".hero-slide--default .app-download-button"),
  ].map((el) => el.getBoundingClientRect());
  const copy = [
    ...words.map((r, i) => ({ k: `word ${i + 1}`, r })),
    ...buttons.map((r, i) => ({ k: `button ${i + 1}`, r })),
  ];
  // Phones and (since D103-2) tablets: the sun is behind Google Play.
  const stacked = window.innerWidth <= 1023;
  const cast = [...document.querySelectorAll("#heroScene .hero-scene-el")]
    .filter((el) => getComputedStyle(el).display !== "none")
    .map((el) => ({
      k: el.dataset.k,
      r: el.querySelector("img").getBoundingClientRect(),
    }));
  const covers = [];
  for (const c of cast) {
    if (c.k === "seagull") continue;
    for (const t of copy) {
      // The phone / tablet sun sits behind the Google Play button on purpose.
      if (stacked && c.k === "sun" && t.k === "button 2") continue;
      const x = Math.min(c.r.right, t.r.right) - Math.max(c.r.left, t.r.left);
      const y = Math.min(c.r.bottom, t.r.bottom) - Math.max(c.r.top, t.r.top);
      if (x > 0 && y > 0) covers.push(`${c.k} × ${t.k}`);
    }
  }
  // Title lines = distinct word tops; buttons vs the wave along their width.
  const lines = new Set(words.map((r) => Math.round(r.top))).size;
  let clearance = Infinity;
  for (const b of buttons) {
    for (let i = 0; i <= 10; i += 1) {
      const x = b.left + (b.width * i) / 10;
      clearance = Math.min(clearance, curveY(x) - b.bottom);
    }
  }
  return {
    covers,
    lines,
    clearance,
    outside: cast
      .filter(
        (c) =>
          c.k !== "seagull" &&
          (c.r.left < hero.left - 0.5 || c.r.right > hero.right + 0.5),
      )
      .map((c) => c.k),
    // feet: how far under the wave's line the bottom is, at the picture's middle
    depth: cast
      .filter((c) => c.k !== "seagull" && c.k !== "sun")
      .map((c) => ({
        k: c.k,
        d: c.r.bottom - curveY(c.r.left + c.r.width / 2),
      })),
  };
};

test("characters never cover the title or buttons, at any width", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "desktop", "widths are set by hand");
  test.setTimeout(90000);
  await openHome(page);
  await page.evaluate((ms) => window.craHeroScene.freeze(ms), END);
  for (const width of [
    1920, 1536, 1366, 1280, 1181, 1180, 1100, 1024, 1023, 960, 820, 768, 767,
    600, 430, 390, 360, 320,
  ]) {
    await resize(page, width, 900);
    const g = await page.evaluate(SCENE_GEOMETRY);
    expect(g.covers, `width ${width}`).toEqual([]);
    expect(g.outside, `width ${width}`).toEqual([]);
    for (const f of g.depth) {
      expect(f.d, `${f.k} @ ${width}`).toBeGreaterThan(2);
      expect(f.d, `${f.k} @ ${width}`).toBeLessThan(30);
    }
  }
});

// D103 2-5: at 1181-~1215 the title ran to 4 lines and the buttons sat on
// the wave (the empty picture column's 360px floor). Every width 1024-1366.
test("1024-1366: title in 3 lines at most, buttons clear of the wave", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "desktop", "widths are set by hand");
  test.setTimeout(180000);
  await openHome(page);
  await page.evaluate((ms) => window.craHeroScene.freeze(ms), END);
  const bad = [];
  let least = Infinity;
  for (let width = 1024; width <= 1366; width += 1) {
    await resize(page, width, 768);
    const g = await page.evaluate(SCENE_GEOMETRY);
    least = Math.min(least, g.clearance);
    if (g.lines > 3) bad.push(`${width}: ${g.lines} title lines`);
    if (g.clearance < 12)
      bad.push(`${width}: buttons ${g.clearance.toFixed(1)}px over the wave`);
    if (g.covers.length) bad.push(`${width}: ${g.covers.join(", ")}`);
    if (g.outside.length) bad.push(`${width}: outside ${g.outside}`);
  }
  expect(bad).toEqual([]);
  expect(least).toBeGreaterThanOrEqual(12);
});

test("phone sun peeks over Google Play, behind it, clear of the title", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "desktop", "widths are set by hand");
  await openHome(page);
  await page.evaluate((ms) => window.craHeroScene.freeze(ms), END);
  for (const [width, height] of [
    [390, 844],
    [360, 740],
    [430, 932],
    [767, 1024],
  ]) {
    await resize(page, width, height);
    const g = await page.evaluate(() => {
      const sun = document
        .querySelector('#heroScene [data-k="sun"] img')
        .getBoundingClientRect();
      const btn = document.querySelectorAll(
        ".hero-slide--default .app-download-button",
      )[1];
      const b = btn.getBoundingClientRect();
      // Where they overlap the button is on top.
      const x = (Math.max(sun.left, b.left) + Math.min(sun.right, b.right)) / 2;
      const y = (b.top + Math.min(sun.bottom, b.bottom)) / 2;
      const hit = document.elementFromPoint(x, y);
      const words = [
        ...document.querySelectorAll(".hero-slide--default .hero-word"),
      ].filter((el) => {
        const r = el.getBoundingClientRect();
        return (
          r.left < sun.right &&
          r.right > sun.left &&
          r.top < sun.bottom &&
          r.bottom > sun.top
        );
      });
      return {
        above: b.top - sun.top,
        hidden: sun.bottom - b.top,
        within: sun.left >= b.left && sun.right <= b.right,
        buttonOnTop: !!hit && (hit === btn || btn.contains(hit)),
        onWords: words.map((el) => el.textContent),
      };
    });
    const what = `@${width}`;
    expect(g.within, what).toBe(true);
    expect(g.above, what).toBeGreaterThan(10); // some of it shows
    expect(g.hidden, what).toBeGreaterThan(10); // its lower part is behind
    expect(g.buttonOnTop, what).toBe(true);
    expect(g.onWords, what).toEqual([]);
    if (width <= 430) {
      // The prototype's 20px (at 390) behind the button, x width/390 (the
      // sun's small end-scene bob moves it a pixel or two).
      expect(Math.abs(g.hidden - 20 * (width / 390)), what).toBeLessThan(2.5);
    }
  }
});

// D103-2: tablets stack like the phones, the phone scene at x1.5.
const TABLET_STATE = () => {
  const words = [
    ...document.querySelectorAll(".hero-slide--default .hero-word"),
  ].map((el) => el.getBoundingClientRect());
  const btnEls = [
    ...document.querySelectorAll(".hero-slide--default .app-download-button"),
  ];
  const btns = btnEls.map((el) => el.getBoundingClientRect());
  const box = (k) =>
    document
      .querySelector(`#heroScene [data-k="${k}"] img`)
      .getBoundingClientRect();
  const sun = box("sun");
  const g = btns[1];
  const x = (Math.max(sun.left, g.left) + Math.min(sun.right, g.right)) / 2;
  const y = (g.top + Math.min(sun.bottom, g.bottom)) / 2;
  const hit = document.elementFromPoint(x, y);
  const castTop = Math.min(
    ...["lion", "elephant", "boy", "chameleon", "dog", "tractor"].map(
      (k) => box(k).top,
    ),
  );
  const title = document.querySelector("#homeTitle");
  return {
    hero: document.querySelector(".hero-section").getBoundingClientRect()
      .height,
    fontSize: parseFloat(getComputedStyle(title).fontSize),
    lines: new Set(words.map((r) => Math.round(r.top))).size,
    titleToButtons:
      Math.min(...btns.map((b) => b.top)) -
      Math.max(...words.map((r) => r.bottom)),
    buttonRows: new Set(btns.map((r) => Math.round(r.top))).size,
    buttonWidths: btns.map((r) => Math.round(r.width)),
    buttonsToCast: castTop - Math.max(...btns.map((b) => b.bottom)),
    sun: {
      above: g.top - sun.top,
      hiddenShare: (sun.bottom - g.top) / sun.height,
      within: sun.left >= g.left - 0.5 && sun.right <= g.right + 0.5,
      buttonOnTop: !!hit && (hit === btnEls[1] || btnEls[1].contains(hit)),
      onWords: words.filter(
        (r) =>
          r.left < sun.right &&
          r.right > sun.left &&
          r.top < sun.bottom &&
          r.bottom > sun.top,
      ).length,
    },
  };
};

test("tablets stack like the phones: title, buttons, then the cast (D103-2)", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "desktop", "widths are set by hand");
  test.setTimeout(60000);
  await openHome(page);
  await page.evaluate((ms) => window.craHeroScene.freeze(ms), END);
  for (const [width, height] of [
    [768, 1024],
    [820, 1180],
    [900, 1200],
    [1023, 1366],
    // turned round
    [768, 480],
    [820, 560],
    [900, 600],
    [1023, 700],
  ]) {
    await resize(page, width, height);
    const what = `@${width}x${height}`;
    const state = await sceneState(page);
    expect(state.kind, what).toBe("tablet");
    expect(state.s, what).toBe(1.5);
    await expectWholeCast(page, what);
    const t = await page.evaluate(TABLET_STATE);
    // the title: 2 lines at most, no bigger than the tablet's 49px
    expect(t.lines, what).toBeLessThanOrEqual(2);
    expect(t.fontSize, what).toBeLessThanOrEqual(49);
    // top to bottom: title → buttons (one row, 160px as before) → the cast
    expect(t.titleToButtons, what).toBeGreaterThan(0);
    expect(t.buttonRows, what).toBe(1);
    expect(t.buttonWidths, what).toEqual([160, 160]);
    expect(t.buttonsToCast, what).toBeGreaterThanOrEqual(15);
    // the sun over Google Play, ~37% of it behind the button (the phone's 20
    // of 54; its end-scene bob moves it a little)
    expect(t.sun.within, what).toBe(true);
    expect(t.sun.above, what).toBeGreaterThan(10);
    expect(t.sun.hiddenShare, what).toBeGreaterThan(0.3);
    expect(t.sun.hiddenShare, what).toBeLessThan(0.42);
    expect(t.sun.buttonOnTop, what).toBe(true);
    expect(t.sun.onWords, what).toBe(0);
    // nothing covers a title word or a button, all inside the hero
    const g = await page.evaluate(SCENE_GEOMETRY);
    expect(g.covers, what).toEqual([]);
    expect(g.outside, what).toEqual([]);
    // upright tablets: about the D103 height (~610px), +-60
    if (height > width) {
      expect(t.hero, what).toBeGreaterThan(550);
      expect(t.hero, what).toBeLessThan(670);
    }
  }
});

test("<= 1023px stands on the round hill, >= 1024 on the PC wave", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "desktop", "widths are set by hand");
  await openHome(page);
  for (const [width, cap] of [
    [360, 1.9],
    [390, 1.9],
    [767, 1.9],
    [768, 1.5],
    [1023, 1.5],
    [1024, 0],
  ]) {
    await resize(page, width, 900);
    const w = await page.evaluate(() => {
      const wave = document.querySelector(".hero-wave");
      const shown = [...wave.querySelectorAll("path")].filter(
        (p) => getComputedStyle(p).display !== "none",
      );
      return {
        shown: shown.map((p) => p.getAttribute("class")),
        d: shown[0].getAttribute("d"),
        height: wave.getBoundingClientRect().height,
      };
    });
    if (!cap) {
      expect(w.shown, `@${width}`).toEqual(["hero-wave-pc"]);
      expect(w.height, `@${width}`).toBe(170);
      continue;
    }
    expect(w.shown, `@${width}`).toEqual(["hero-wave-ph"]);
    expect(w.d, `@${width}`).toBe(HILL);
    // 120px at 390 wide, x width/390, at most x cap.
    expect(
      Math.abs(w.height - 120 * Math.min(cap, width / 390)),
      `@${width}`,
    ).toBeLessThan(1);
  }
});

test.describe("the seagull's flights (seeded)", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript((seed) => {
      window.craHeroSceneSeed = seed;
    }, SEED);
  });

  test("a different flight each time, never far out of the top", async ({
    page,
  }, info) => {
    test.skip(info.project.name !== "desktop", "widths are set by hand");
    test.setTimeout(60000);
    for (const [width, height, mode] of [
      [1366, 768, "pc"],
      [390, 844, "ph"],
    ]) {
      // A fresh page at this width: the flights are planned for its mode.
      await page.setViewportSize({ width, height });
      await openHome(page);
      const out = await page.evaluate(() => {
        const scene = window.craHeroScene;
        const flights = scene.flights(90000).filter((f) => f.start < 90000);
        const hero = document
          .querySelector(".hero-section")
          .getBoundingClientRect();
        const img = document.querySelector('#heroScene [data-k="seagull"] img');
        // How far above the hero's top edge the bird goes, as a share of its
        // own height; and that it is on screen mid-flight.
        let worst = 0;
        let seen = 0;
        for (const f of flights) {
          for (let i = 1; i < 24; i += 1) {
            scene.freeze(f.start + (f.dur * i) / 24);
            const r = img.getBoundingClientRect();
            worst = Math.max(worst, (hero.top - r.top) / r.height);
            if (r.right > hero.left && r.left < hero.right) seen += 1;
          }
        }
        // At rest between flights: off-screen.
        const a = flights[0];
        scene.freeze(a.start + a.dur + a.rest / 2);
        const rest = img.getBoundingClientRect();
        return {
          mode: scene.state().mode,
          flights,
          worst,
          seen,
          restOff: rest.right <= hero.left || rest.left >= hero.right,
        };
      });
      const names = out.flights.map((f) => f.name);
      const what = `@${width}: ${names.join(" ")}`;
      expect(out.mode, what).toBe(mode);
      expect(names.length, what).toBeGreaterThanOrEqual(6);
      expect(new Set(names).size, what).toBeGreaterThanOrEqual(3);
      for (let i = 1; i < names.length; i += 1)
        expect(names[i], what).not.toBe(names[i - 1]);
      // Times from the prototype's MODES.*.gull: cross x (uturn 1.15,
      // circle 1.35), rest; the first at 4.3s; each right after the rest.
      const cross = mode === "pc" ? [8000, 12000] : [5500, 8500];
      const rest = mode === "pc" ? [1500, 6000] : [1500, 5000];
      const longer = { uturn: 1.15, circle: 1.35 };
      expect(out.flights[0].start, what).toBe(4300);
      out.flights.forEach((f, i) => {
        const k = longer[f.name] || 1;
        expect(f.dur, what).toBeGreaterThanOrEqual(cross[0] * k);
        expect(f.dur, what).toBeLessThanOrEqual(cross[1] * k);
        expect(f.size, what).toBeGreaterThanOrEqual(0.8);
        expect(f.size, what).toBeLessThanOrEqual(1.12);
        expect(f.rest, what).toBeGreaterThanOrEqual(rest[0]);
        expect(f.rest, what).toBeLessThanOrEqual(rest[1]);
        if (i) {
          const p = out.flights[i - 1];
          expect(f.start, what).toBeCloseTo(p.start + p.dur + p.rest, 6);
        }
      });
      expect(out.worst, what).toBeLessThan(0.5); // at least half shows
      expect(out.seen, what).toBeGreaterThan(out.flights.length * 15);
      expect(out.restOff, what).toBe(true);
    }
    // A re-layout in the same mode keeps the planned flights.
    const plan = () =>
      page.evaluate(() =>
        window.craHeroScene
          .flights(0)
          .map((f) => `${f.name} ${Math.round(f.start)}`),
      );
    const before = await plan();
    await resize(page, 400, 844);
    expect((await plan()).slice(0, before.length)).toEqual(before);
  });

  test("while the scene is stopped the next flight does not start", async ({
    page,
  }, info) => {
    test.skip(info.project.name !== "desktop", "one project is enough");
    await openHome(page);
    const second = await page.evaluate(
      () => window.craHeroScene.flights(20000)[1],
    );
    const gullOnScreen = () =>
      page.evaluate(() => {
        const hero = document
          .querySelector(".hero-section")
          .getBoundingClientRect();
        const r = document
          .querySelector('#heroScene [data-k="seagull"] img')
          .getBoundingClientRect();
        return r.right > hero.left && r.left < hero.right;
      });
    // Stop it (another screen), then put it in the rest just before the
    // second flight and wait well past where that flight would start.
    await page.evaluate(() => {
      location.hash = "#months/beginner";
    });
    await expect.poll(async () => (await sceneState(page)).paused).toBe(true);
    const at = Math.round(second.start) - 300;
    await page.evaluate((ms) => window.craHeroScene.seek(ms), at);
    await page.waitForTimeout(1500);
    let s = await sceneState(page);
    expect(s.time).toBeCloseTo(at, 1);
    expect(s.gull).toBeNull();
    expect(s.running).toBe(0);
    // Back home: the rest goes on from where it stood, then the flight.
    await page.locator(".brand").click();
    await expect
      .poll(async () => (await sceneState(page)).gull, { timeout: 5000 })
      .toBe(second.name);
    s = await sceneState(page);
    expect(s.time).toBeGreaterThanOrEqual(second.start);
    expect(s.time).toBeLessThan(second.start + 2500);
    await expect.poll(gullOnScreen, { timeout: 5000 }).toBe(true);
  });
});

test("pictures that fail leave the title and buttons as they are", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "desktop", "one project is enough");
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.route("**/assets/hero-scene/**", (route) => route.abort());
  await openHome(page);
  await page.evaluate((ms) => window.craHeroScene.freeze(ms), END);
  const copy = await page.evaluate(COPY_STATE);
  expect(copy).toHaveLength(6);
  for (const c of copy) {
    expect(c.opacity, c.text).toBe(1);
    expect(c.onTop, c.text).toBe(true);
  }
  // A broken picture is hidden, not drawn as a broken-image box.
  expect((await sceneState(page)).shown).toEqual([]);
  expect(errors).toEqual([]);
});

test("OS reduce-motion still plays the scene", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "one project is enough");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openHome(page);
  const s = await sceneState(page);
  expect(s.paused).toBe(false);
  expect(s.running).toBeGreaterThan(0);
});
