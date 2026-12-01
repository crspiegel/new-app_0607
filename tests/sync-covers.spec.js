import { expect, test } from "@playwright/test";
import {
  JPEG_QUALITY,
  jpegSize,
  parseArgs,
  planFiles,
  selectFiles,
  toJpeg,
  webpSize,
} from "../scripts/sync-covers.mjs";

// scripts/sync-covers.mjs (D97): admin cover uploads are WebP since
// shrinkImage, but the student page reads <book>.jpg (COVER_EXT) — so a WebP
// is re-encoded to JPEG on the way in, same width × height. `--only` also takes
// single covers (`level-1/may/book-1`) so an admin replacing 7 covers costs 7
// Storage GETs, not a whole level. No network here: the browser runs on
// about:blank with every request aborted.
test.describe("sync-covers", () => {
  test.beforeEach(async ({}, testInfo) => {
    test.skip(
      testInfo.project.name !== "desktop",
      "Node + one browser, run once",
    );
  });

  test("--only takes a level or single covers, typos stop before any request", () => {
    const all = planFiles();
    expect(all).toHaveLength(70);

    expect(parseArgs([]).only).toEqual([]);
    const one = parseArgs(["--only", "level-1"]).only;
    expect(selectFiles(all, one)).toHaveLength(20);

    const some = parseArgs([
      "--only",
      "level-1/may/book-1,level-1/july/book-2",
      "--only",
      "level-1/september/book-2.jpg",
    ]).only;
    expect(selectFiles(all, some).map((job) => job.file)).toEqual([
      "assets/covers/level-1/may/book-1.jpg",
      "assets/covers/level-1/july/book-2.jpg",
      "assets/covers/level-1/september/book-2.jpg",
    ]);

    // Beginner has one book a month: book-2 does not exist → error, not 0 files.
    expect(() =>
      selectFiles(all, parseArgs(["--only", "beginner/may/book-2"]).only),
    ).toThrow(/matches no cover/);
    expect(() => selectFiles(all, ["Level 2"])).toThrow(/matches no cover/);
    expect(() => parseArgs(["--only"])).toThrow(/--only/);
  });

  test("a WebP becomes a JPEG of the same size, transparency on white", async ({
    browser,
  }) => {
    // Make a WebP the way the admin upload does (canvas → image/webp), 30×20:
    // left half red, right half transparent.
    const context = await browser.newContext();
    await context.route("**/*", (route) => route.abort());
    const page = await context.newPage();
    const webpB64 = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 30;
      canvas.height = 20;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "rgb(220, 30, 30)";
      ctx.fillRect(0, 0, 15, 20);
      return canvas.toDataURL("image/webp", 0.9).split(",")[1];
    });
    const webp = Buffer.from(webpB64, "base64");
    expect(webp.subarray(8, 12).toString("latin1")).toBe("WEBP");
    expect(webpSize(webp)).toEqual({ width: 30, height: 20 });

    // An opaque picture (a real cover) is the simple "VP8 " layout instead.
    const opaque = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 31;
      canvas.height = 17;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "rgb(40, 90, 200)";
      ctx.fillRect(0, 0, 31, 17);
      return canvas.toDataURL("image/webp", 0.82).split(",")[1];
    });
    const opaqueWebp = Buffer.from(opaque, "base64");
    expect(webpSize(opaqueWebp)).toEqual({ width: 31, height: 17 });
    expect(jpegSize((await toJpeg(opaqueWebp, { browser })).data)).toEqual({
      width: 31,
      height: 17,
    });

    const out = await toJpeg(webp, { browser });
    expect([...out.data.subarray(0, 3)]).toEqual([0xff, 0xd8, 0xff]);
    expect(jpegSize(out.data)).toEqual({ width: 30, height: 20 });
    expect(out).toMatchObject({ width: 30, height: 20 });
    expect(JPEG_QUALITY).toBeGreaterThanOrEqual(0.9); // old covers were q≈90

    // Decode the JPEG and sample both halves.
    const pixels = await page.evaluate(async (b64) => {
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const bitmap = await createImageBitmap(
        new Blob([bytes], { type: "image/jpeg" }),
      );
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const ctx = canvas.getContext("2d");
      ctx.drawImage(bitmap, 0, 0);
      return [
        [...ctx.getImageData(5, 10, 1, 1).data],
        [...ctx.getImageData(25, 10, 1, 1).data],
      ];
    }, out.data.toString("base64"));
    await context.close();
    const near = (actual, expected) =>
      expected.every((value, i) => Math.abs(actual[i] - value) <= 24);
    expect(near(pixels[0], [220, 30, 30, 255])).toBe(true);
    expect(near(pixels[1], [255, 255, 255, 255])).toBe(true);
  });

  test("toJpeg refuses what is not a picture", async ({ browser }) => {
    await expect(
      toJpeg(Buffer.from("not an image at all"), { browser }),
    ).rejects.toThrow();
  });
});
