// Copies the book covers the admin uploaded to Supabase Storage into the
// repo as static files for the student QR page (decision D4: that page never
// reads Storage). One REST read of content_pages (level, month, covers), then
// one GET per cover → assets/covers/<level-slug>/<month-slug>/book-<n>.<ext>
// (video-source.js coverAssetPath; ext = COVER_EXT). A manifest with sizes
// and the source URLs of ALL 70 covers (also the ones not fetched) is written
// to qr/covers-manifest.json (git-ignored) — diff its `source` URLs against the
// next REST read to see which covers the admin replaced.
//
//   node scripts/sync-covers.mjs --dry-run          REST + HEAD only: list + total bytes
//   node scripts/sync-covers.mjs                    download every cover (Storage egress!)
//   node scripts/sync-covers.mjs --only level-2   one level (after an admin replaced a cover)
//   node scripts/sync-covers.mjs --only level-1/may/book-1,level-1/july/book-2
//                                                   single covers (repeat --only or use commas)
//   npm run covers:sync -- --only level-2         (keys: beginner, level-1, level-2, level-3)
//
// Afterwards: commit assets/covers and push (the student page reads the
// committed file). A JPEG is saved byte for byte. A WebP (what the admin
// upload makes since shrinkImage, app.js) is re-encoded to JPEG at the same
// width × height (D97) in the Playwright Chromium the tests already use, so
// the student page and the printed QR codes keep their .jpg paths.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const root = process.cwd();

// The covers committed before D97 are IJG quality ≈ 90 (4:2:0): match it.
export const JPEG_QUALITY = 0.9;

export function parseArgs(argv) {
  const args = { dryRun: false, only: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--dry-run") args.dryRun = true;
    else if (arg === "--only") {
      const value = argv[(i += 1)];
      if (!value || value.startsWith("--")) {
        throw new Error("--only needs a level key or <level>/<month>/book-<n>");
      }
      args.only.push(
        ...value
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean),
      );
    } else throw new Error(`Unknown option: ${arg}`);
  }
  return args;
}

function loadVideoSource() {
  const context = vm.createContext({ URL });
  const file = path.join(root, "video-source.js");
  vm.runInContext(readFileSync(file, "utf8"), context, { filename: file });
  return vm.runInContext(
    "({ LEVELS, levelFromAny, months, bookLayout, coverAssetPath, COVER_EXT })",
    context,
  );
}

// Every cover the site has (70), in level → month → book order. No network.
export function planFiles(vs = loadVideoSource()) {
  const files = [];
  for (const { key: level } of vs.LEVELS) {
    for (const month of vs.months) {
      for (const entry of vs.bookLayout(level)) {
        files.push({
          level,
          month,
          book: entry.book,
          cover: entry.cover,
          file: vs.coverAssetPath(level, month, entry.book),
        });
      }
    }
  }
  return files;
}

// `--only` items: a level key ("level-1") or one cover as its asset path
// without "assets/covers/" ("level-1/may/book-1", ".jpg" optional). Each item
// must match something — a typo stops here, before any request.
export function selectFiles(files, only) {
  if (!only.length) return files;
  const matches = (item, file) => {
    const key = item.replace(/\.[a-z]+$/, "");
    return (
      file.startsWith(`assets/covers/${key}/`) ||
      file.replace(/\.[a-z]+$/, "") === `assets/covers/${key}`
    );
  };
  for (const item of only) {
    if (!files.some((job) => matches(item, job.file))) {
      throw new Error(
        `--only ${item} matches no cover (use a level key such as level-1, ` +
          "or level-1/may/book-1)",
      );
    }
  }
  return files.filter((job) => only.some((item) => matches(item, job.file)));
}

// Width × height from the frame header, without decoding.
export function jpegSize(data) {
  let i = 2;
  while (i + 9 < data.length) {
    if (data[i] !== 0xff) {
      i += 1;
      continue;
    }
    const marker = data[i + 1];
    if (
      marker >= 0xc0 &&
      marker <= 0xcf &&
      ![0xc4, 0xc8, 0xcc].includes(marker)
    ) {
      return {
        width: data.readUInt16BE(i + 7),
        height: data.readUInt16BE(i + 5),
      };
    }
    i += 2 + data.readUInt16BE(i + 2);
  }
  return null;
}

export function webpSize(data) {
  if (
    data.subarray(0, 4).toString("latin1") !== "RIFF" ||
    data.subarray(8, 12).toString("latin1") !== "WEBP"
  ) {
    return null;
  }
  const chunk = data.subarray(12, 16).toString("latin1");
  if (chunk === "VP8X") {
    return {
      width: 1 + data.readUIntLE(24, 3),
      height: 1 + data.readUIntLE(27, 3),
    };
  }
  if (chunk === "VP8L") {
    const bits = data.readUInt32LE(21);
    return { width: 1 + (bits & 0x3fff), height: 1 + ((bits >> 14) & 0x3fff) };
  }
  if (chunk === "VP8 ") {
    return {
      width: data.readUInt16LE(26) & 0x3fff,
      height: data.readUInt16LE(28) & 0x3fff,
    };
  }
  return null;
}

// Decode in Chromium (createImageBitmap), paint on white (JPEG has no alpha),
// encode image/jpeg. The page is about:blank with every request aborted.
export async function toJpeg(
  data,
  { browser, type = "image/webp", quality = JPEG_QUALITY } = {},
) {
  const context = await browser.newContext();
  try {
    await context.route("**/*", (route) => route.abort());
    const page = await context.newPage();
    const out = await page.evaluate(
      async ({ b64, type, quality }) => {
        const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
        const bitmap = await createImageBitmap(new Blob([bytes], { type }));
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, bitmap.width, bitmap.height);
        ctx.drawImage(bitmap, 0, 0);
        const blob = await canvas.convertToBlob({
          type: "image/jpeg",
          quality,
        });
        const jpeg = new Uint8Array(await blob.arrayBuffer());
        let binary = "";
        for (let i = 0; i < jpeg.length; i += 0x8000) {
          binary += String.fromCharCode(...jpeg.subarray(i, i + 0x8000));
        }
        return {
          b64: btoa(binary),
          width: bitmap.width,
          height: bitmap.height,
        };
      },
      { b64: Buffer.from(data).toString("base64"), type, quality },
    );
    const jpeg = Buffer.from(out.b64, "base64");
    const size = jpegSize(jpeg);
    if (
      jpeg[0] !== 0xff ||
      jpeg[1] !== 0xd8 ||
      !size ||
      size.width !== out.width ||
      size.height !== out.height
    ) {
      throw new Error("re-encoding did not give a JPEG of the same size");
    }
    return { data: jpeg, width: out.width, height: out.height };
  } finally {
    await context.close();
  }
}

function supabaseConfig() {
  const source = readFileSync(path.join(root, "supabase-config.js"), "utf8");
  const url = source.match(/window\.SUPABASE_URL\s*=\s*"([^"]+)"/);
  const key = source.match(/window\.SUPABASE_ANON_KEY\s*=\s*"([^"]+)"/);
  if (!url || !key) throw new Error("Could not read supabase-config.js");
  return { url: url[1], key: key[1] };
}

// Keyed "<new level key>||<month>". Rows may still carry the old level keys
// until supabase/levels/01-rename.sql has run: the new-key row wins.
async function fetchCovers(vs) {
  const { url, key } = supabaseConfig();
  const response = await fetch(
    `${url}/rest/v1/content_pages?select=level,month,covers`,
    { headers: { apikey: key, Authorization: `Bearer ${key}` } },
  );
  if (!response.ok) throw new Error(`content_pages: HTTP ${response.status}`);
  const rows = await response.json();
  const byKey = {};
  for (const legacy of [true, false]) {
    for (const row of rows) {
      const level = vs.levelFromAny(row.level);
      if (level && (level !== row.level) === legacy) {
        byKey[`${level}||${row.month}`] = row.covers || {};
      }
    }
  }
  return byKey;
}

const EXT_BY_TYPE = {
  "image/webp": "webp",
  "image/jpeg": "jpg",
  "image/png": "png",
};

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const vs = loadVideoSource();
  const all = planFiles(vs);
  const selected = new Set(selectFiles(all, args.only));
  const covers = await fetchCovers(vs);
  const jobs = all.map((job) => ({
    ...job,
    source: (covers[`${job.level}||${job.month}`] || {})[job.cover] || null,
    selected: selected.has(job),
  }));

  let browser = null;
  const manifest = [];
  let total = 0;
  let missing = 0;
  let skipped = 0;
  const types = {};
  try {
    for (const job of jobs) {
      const { cover: _cover, selected: chosen, ...entry } = job;
      if (!chosen) {
        skipped += 1;
        manifest.push({ ...entry, bytes: 0, type: null, status: "skipped" });
        continue;
      }
      if (!job.source) {
        missing += 1;
        manifest.push({ ...entry, bytes: 0, type: null, status: "no cover" });
        console.log(`  (none)   ${job.file}`);
        continue;
      }
      const response = await fetch(job.source, {
        method: args.dryRun ? "HEAD" : "GET",
      });
      if (!response.ok) {
        manifest.push({
          ...entry,
          bytes: 0,
          type: null,
          status: `HTTP ${response.status}`,
        });
        console.log(`  HTTP ${response.status}  ${job.file}`);
        continue;
      }
      const type = (response.headers.get("content-type") || "").split(";")[0];
      types[type] = (types[type] || 0) + 1;
      let bytes = Number(response.headers.get("content-length") || 0);
      let note = "";
      const extra = {};
      if (!args.dryRun) {
        let data = Buffer.from(await response.arrayBuffer());
        const ext = EXT_BY_TYPE[type];
        if (!ext) throw new Error(`${job.file}: unexpected type ${type}`);
        if (ext === "webp" && vs.COVER_EXT === "jpg") {
          const size = webpSize(data);
          if (!browser) {
            const { chromium } = await import("@playwright/test");
            browser = await chromium.launch();
          }
          const jpeg = await toJpeg(data, { browser, type });
          if (
            !size ||
            size.width !== jpeg.width ||
            size.height !== jpeg.height
          ) {
            throw new Error(
              `${job.file}: WebP header ${JSON.stringify(size)} ≠ decoded ` +
                `${jpeg.width}×${jpeg.height}`,
            );
          }
          extra.sourceType = type;
          extra.sourceBytes = data.length;
          extra.width = jpeg.width;
          extra.height = jpeg.height;
          note = `  (webp ${data.length}B → jpg ${jpeg.width}×${jpeg.height})`;
          data = jpeg.data;
        } else if (ext !== vs.COVER_EXT) {
          throw new Error(
            `${job.file}: ${type} but COVER_EXT is "${vs.COVER_EXT}" — fix video-source.js first`,
          );
        }
        bytes = data.length;
        const target = path.join(root, job.file);
        mkdirSync(path.dirname(target), { recursive: true });
        writeFileSync(target, data);
      }
      total += bytes;
      manifest.push({
        ...entry,
        bytes,
        type,
        ...extra,
        status: args.dryRun ? "head" : "saved",
      });
      console.log(
        `  ${String(bytes).padStart(8)}B ${type.padEnd(11)} ${job.file}${note}`,
      );
    }
  } finally {
    if (browser) await browser.close();
  }

  const fetched = jobs.length - skipped;
  const summary = {
    generated: new Date().toISOString(),
    dryRun: args.dryRun,
    only: args.only,
    files: jobs.length,
    fetched,
    withCover: jobs.filter((job) => job.source).length,
    totalBytes: total,
    contentTypes: types,
    covers: manifest,
  };
  if (!args.dryRun) {
    const out = path.join(root, "qr", "covers-manifest.json");
    mkdirSync(path.dirname(out), { recursive: true });
    writeFileSync(out, `${JSON.stringify(summary, null, 2)}\n`);
  }
  console.log(
    `${args.dryRun ? "Dry run" : "Saved"}: ${fetched - missing}/${fetched} covers, ` +
      `${(total / 1024 / 1024).toFixed(2)} MB, types ${JSON.stringify(types)}` +
      (missing ? `, ${missing} without a cover` : "") +
      (skipped ? `, ${skipped} not selected (no request)` : ""),
  );
}

// Run only as a command — the tests import the helpers above.
if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
