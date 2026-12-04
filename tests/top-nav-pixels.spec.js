import { expect, test } from "@playwright/test";

// D98-6b — the level buttons (B · 1 · 2 · 3) of the top bar sit on whole
// pixels. On a 1x screen a half-pixel left/top blurs their letters; centring
// with 50% put them there at most widths (e.g. 1024: 377.5 / 15.5). The
// "desktop" project is 1x. Local dev runs offline (no Supabase request).
const WIDTHS = [
  360, 375, 414, 600, 768, 820, 1000, 1024, 1180, 1181, 1280, 1366, 1440, 1920,
];

test("the level buttons sit on whole pixels at 1x, still centred", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "desktop", "1x, sets its own sizes");
  await page.goto("/#content/level-1/March");
  await expect(page.locator(".top-nav")).toBeVisible();
  expect(await page.evaluate(() => window.devicePixelRatio)).toBe(1);
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: width < 768 ? 812 : 900 });
    const seen = await page.evaluate(() => {
      const box = (el) => el.getBoundingClientRect();
      const bar = box(document.querySelector(".topbar"));
      const nav = box(document.querySelector(".top-nav"));
      const books = [...document.querySelectorAll(".nav-book")].map(box);
      return {
        points: [nav, ...books].flatMap((r) => [r.left, r.top]),
        // The books as a group, against the bar's own width.
        middle:
          (books[0].left + books[books.length - 1].right) / 2 -
          (bar.left + bar.right) / 2,
        books: books.length,
      };
    });
    expect(seen.books, `${width}`).toBe(4);
    seen.points.forEach((v) =>
      expect(Math.abs(v - Math.round(v)), `${width}: ${v}`).toBeLessThan(0.01),
    );
    // Still in the middle of the bar (half a pixel at most).
    expect(Math.abs(seen.middle), `${width} centred`).toBeLessThanOrEqual(0.5);
  }
});
