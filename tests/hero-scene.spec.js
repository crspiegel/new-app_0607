import { expect, test } from "@playwright/test";

// D102 — the main hero's "storybook" scene (hero-scene.js). Pinned here:
//   1. the cast for the width: 8 characters on PC (>= 1024), the phone cast
//      of 5 below (sun, seagull, lion, boy, tractor) — run by every project;
//   2. at the end scene the 4 title words and the 2 buttons show and take the
//      click; the buttons take it even before they have faded in;
//   3. once per tab: the first home view plays the intro, a reload starts at
//      the end scene;
//   4. the scene stops on another screen, behind a banner slide and in a
//      hidden tab, and goes on from the same moment when back;
//   5. at 18 widths no character covers a title word or a button (the
//      seagull flies BEHIND the title by design, so it is left out), the
//      cast stays inside the hero and the feet stand under the wave's line;
//   6. pictures that fail to load leave the title and buttons as they are;
//   7. OS "reduce motion" still plays (10/21 decision).
// Nothing here talks to Supabase: the page runs offline on localhost and the
// live project is blocked for the whole context anyway (D76).
const SUPABASE = /^https:\/\/[^/]+\.supabase\.co\//;
const PC_CAST = [
  "sun",
  "seagull",
  "lion",
  "elephant",
  "chameleon",
  "boy",
  "tractor",
  "dog",
];
const PHONE_CAST = ["sun", "seagull", "lion", "boy", "tractor"];
const END = 9000; // ms: past every entrance (pc idle 6200, phone 4600)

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

test("the hero scene shows the cast for the window width", async ({ page }) => {
  await openHome(page);
  await page.evaluate((ms) => window.craHeroScene.freeze(ms), END);
  const width = page.viewportSize().width;
  const cast = width >= 1024 ? PC_CAST : PHONE_CAST;
  const state = await sceneState(page);
  expect(state.mode).toBe(width >= 1024 ? "pc" : "ph");
  expect([...state.shown].sort()).toEqual([...cast].sort());
  // Each one is a real, loaded picture with a size; the rest are hidden.
  const boxes = await page.evaluate(() =>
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
    }),
  );
  for (const b of boxes) {
    expect(b.shown, b.k).toBe(cast.includes(b.k));
    if (!b.shown) continue;
    expect(b.loaded, b.k).toBe(true);
    expect(b.w * b.h, b.k).toBeGreaterThan(400);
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
  expect(again.time).toBeGreaterThanOrEqual(6200); // pc idle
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
// painted outline) against the title words and buttons, in page px.
const SCENE_GEOMETRY = () => {
  const hero = document.querySelector(".hero-section").getBoundingClientRect();
  const wave = document.querySelector(".hero-wave");
  const w = wave.getBoundingClientRect();
  const path = wave.querySelector("path");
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
  const copy = [
    ...document.querySelectorAll(
      ".hero-slide--default .hero-word, .hero-slide--default .app-download-button",
    ),
  ].map((el) => ({
    k: el.textContent.replace(/\s+/g, " ").trim().slice(0, 12),
    r: el.getBoundingClientRect(),
  }));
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
      const x = Math.min(c.r.right, t.r.right) - Math.max(c.r.left, t.r.left);
      const y = Math.min(c.r.bottom, t.r.bottom) - Math.max(c.r.top, t.r.top);
      if (x > 0 && y > 0) covers.push(`${c.k} × ${t.k}`);
    }
  }
  return {
    covers,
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
    await page.setViewportSize({ width, height: 900 });
    await page.evaluate(() => document.fonts.ready);
    // The scene re-lays itself out a frame after the hero resizes.
    await page.waitForTimeout(250);
    const g = await page.evaluate(SCENE_GEOMETRY);
    expect(g.covers, `width ${width}`).toEqual([]);
    expect(g.outside, `width ${width}`).toEqual([]);
    for (const f of g.depth) {
      expect(f.d, `${f.k} @ ${width}`).toBeGreaterThan(2);
      expect(f.d, `${f.k} @ ${width}`).toBeLessThan(30);
    }
  }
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
