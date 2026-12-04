const state = {
  level: "",
  month: "",
  lms: null, // signed-in LMS member { role, branch_name, display_name } (Phase 3A)
};

// LEVELS (levelLabel, levelFromAny, levelThemeClass …), months, lessonTypes,
// weekdays, TOOLBAR_BUTTONS/
// toolbarButtons, the slot-key helpers and the video URL parsers live in
// video-source.js (loaded before this file; shared with play.html).
const contentTypeMeta = [
  {
    key: "openingSong",
    label: "Opening Song",
    shortLabel: "Song",
    icon: "♪",
    day: "Mon",
  },
  { key: "story", label: "Story", shortLabel: "Story", icon: "📖", day: "Tue" },
  {
    key: "wordChant",
    label: "Word Chant",
    shortLabel: "Words",
    icon: "W",
    day: "Wed",
  },
  {
    key: "sentenceChant",
    label: "Sentence Chant",
    shortLabel: "Sentence",
    icon: "S",
    day: "Thu",
  },
  {
    key: "endingSong",
    label: "Ending Song",
    shortLabel: "Ending",
    icon: "★",
    day: "Fri",
  },
];
const monthlyBooks = [
  {
    title: "Title A",
  },
  {
    title: "Title B",
  },
];

// (Re)build the content-page toolbar for the current level. Called from
// updateContentMonthNumber so every entry path (click or hash) renders it.
const contentToolbar = document.querySelector(
  "#contentScreen .content-toolbar",
);

function renderContentToolbar() {
  if (!contentToolbar) return;
  const buttons = toolbarButtons(state.level);
  contentToolbar.innerHTML = "";
  // 6-button levels get a 2-row grid (see .content-toolbar--wide).
  contentToolbar.classList.toggle("content-toolbar--wide", buttons.length > 4);
  // Markup comes from board-view.js (shared with the student page).
  buttons.forEach((item, index) => {
    contentToolbar.append(
      buildToolbarButton(
        item,
        getSlotLabel(state.level, state.month, item.slot),
        { active: index === 0 },
      ),
    );
  });
  // Render happens before showScreen on every entry path — measure after paint.
  window.requestAnimationFrame(fitToolbarText);
}

// Shrink toolbar labels that overflow their fixed 2-line box (wide toolbar
// only — the Beginner toolbar stays content-sized). Inline font-size is reset
// first so the CSS base applies before measuring; hidden toolbar → all metrics
// 0 → safe no-op. The line-clamp ellipsis is the fallback below the 11px floor.
const FIT_TEXT_MIN = 11;
function fitToolbarText() {
  if (!contentToolbar) return;
  if (!contentToolbar.classList.contains("content-toolbar--wide")) return;
  contentToolbar.querySelectorAll(".content-type-label").forEach((span) => {
    span.style.fontSize = "";
    let size = parseFloat(window.getComputedStyle(span).fontSize);
    while (
      size > FIT_TEXT_MIN &&
      (span.scrollHeight > span.clientHeight + 1 ||
        span.scrollWidth > span.clientWidth + 1)
    ) {
      size -= 0.5;
      span.style.fontSize = `${size}px`;
    }
  });
}

// Refit on resize (fixed widths track the viewport) and after web fonts load
// (Nunito 900 metrics shift once the real font arrives).
let fitTextTimer;
window.addEventListener("resize", () => {
  window.clearTimeout(fitTextTimer);
  fitTextTimer = window.setTimeout(fitToolbarText, 200);
});
if (document.fonts && document.fonts.ready) {
  document.fonts.ready.then(() => fitToolbarText());
}

/* ---- Content data source (Phase 1: local map) --------------------------
   Single source of truth for per-slot video URLs and per-book cover images,
   keyed by level → month. Phase 2 swaps the backing store to Supabase
   WITHOUT changing the getVideoUrl / getCover callers below.

   Slot keys (24 per page for Beginner, 26 for Level 1-3): the level's
   toolbar slots (TOOLBAR_BUTTONS) and the 20 weekday buttons
   "w{1..4}-{Mon..Fri}" — see allSlotKeys(). Cover keys: "book-1", "book-2". */
const contentData = {
  beginner: {
    March: {
      videos: {},
      covers: {
        "book-1": "assets/beginner-march-book-1.jpg",
        "book-2": "assets/beginner-march-book-2.jpg",
      },
    },
  },
};

function getPageData(level, month) {
  return (contentData[level] && contentData[level][month]) || null;
}

// Live content loaded from Supabase (Phase 2), keyed "level||month". Any slot or
// cover not set in the database falls back to the local contentData seed.
const contentCache = {};
function pageKey(level, month) {
  return `${level}||${month}`;
}

function getVideoUrl(level, month, slot) {
  const live = contentCache[pageKey(level, month)];
  if (live && live.videos && live.videos[slot]) return live.videos[slot];
  const page = getPageData(level, month);
  return (page && page.videos && page.videos[slot]) || "";
}

function getCover(level, month, book) {
  const live = contentCache[pageKey(level, month)];
  if (live && live.covers && live.covers[book]) return live.covers[book];
  const page = getPageData(level, month);
  return (page && page.covers && page.covers[book]) || "";
}

// Display name for a toolbar slot: the admin's custom label (content_pages.labels,
// per level+month) when set, else the hardcoded TOOLBAR_BUTTONS default.
function getSlotLabel(level, month, slot) {
  const live = contentCache[pageKey(level, month)];
  if (live && live.labels && live.labels[slot]) return live.labels[slot];
  const item = toolbarButtons(level).find((b) => b.slot === slot);
  return (item && item.label) || "";
}

/* ---- Page backgrounds (페이지1 = month grid, 페이지2 = weekday board) ---
   Admin-composed decorative backgrounds for the body+footer area of the two
   level pages. Rows live in Supabase page_backgrounds keyed (level, page,
   month) where month '' = the level-wide default; a month row REPLACES the
   default entirely (no merging). data: { full, elements: [{ src, x, y, w, r,
   fx, z }] } — x/y = center %, w = width % of the layer, r = deg, fx = flip.
   An element may instead be a FULL-WIDTH BAND (fw:true) — see styleBgBand.
   The layer paints the level tint itself while active so the main/footer
   tints can go transparent without a visible change (seamless body+footer). */
const bgCache = {};
function bgKey(level, page, month) {
  return `${level}||${page}||${month || ""}`;
}
function getBackgroundEntry(level, page, month) {
  return (
    bgCache[bgKey(level, page, month)] ||
    bgCache[bgKey(level, page, "")] ||
    null
  );
}

const appShell = document.querySelector(".app-shell");
// Which screens have an editable background, and their storage page key. The
// teacher-resources page wears its level's 페이지1 (month page) background.
const SCREEN_BG_PAGE = {
  months: "page1",
  resources: "page1",
  content: "page2",
};

function ensureBgLayer() {
  let layer = document.querySelector("#pageBgLayer");
  if (!layer) {
    layer = document.createElement("div");
    layer.id = "pageBgLayer";
    layer.className = "page-bg-layer";
    layer.setAttribute("aria-hidden", "true");
    appShell.append(layer);
  }
  return layer;
}

// Elements are positioned inside a sub-frame that mirrors the content column
// (the screen's .section-inner), so their x/y/w % track the CONTENT, not the
// viewport — placements stay aligned across PC / tablet breakpoints. (The
// full background + tint + scrim still cover the whole layer.) The frame is
// measured in px relative to .app-shell (the layer's containing block) on
// every render and again on window resize/load. The editor renders into the
// same frame (WYSIWYG) via window.craBg.
let bgFrameScreen = "";
// The frame as last measured, for the page-2 screen-size rules below
// (slack = from the frame's bottom down to the page end).
const bgFrameBox = { page2: false, width: 0, height: 0, slack: 0 };
// The stored item each laid-out node shows (page <img> or editor shell), so a
// re-measured frame can lay them out again.
const bgElItems = new WeakMap();

function positionBgElFrame(screenName) {
  bgFrameScreen = screenName;
  const layer = ensureBgLayer();
  let frame = layer.querySelector(".page-bg-el-frame");
  if (!frame) {
    frame = document.createElement("div");
    frame.className = "page-bg-el-frame";
    layer.append(frame);
  }
  // Only page 2 (the weekday board) has the screen-size rules.
  bgFrameBox.page2 = SCREEN_BG_PAGE[screenName] === "page2";
  frame.classList.toggle("page-bg-el-frame--page2", bgFrameBox.page2);
  const inner =
    screens[screenName] && screens[screenName].querySelector(".section-inner");
  const rect = inner ? inner.getBoundingClientRect() : null;
  if (!rect || !rect.width || !rect.height) {
    // Screen not measurable (e.g. hidden) — fall back to covering the layer.
    frame.style.left = "0";
    frame.style.top = "0";
    frame.style.width = "100%";
    frame.style.height = "100%";
    bgFrameBox.width = 0;
    relayoutBgFrame(frame);
    return frame;
  }
  // Both rects are viewport-relative, so the subtraction cancels the scroll.
  const shellRect = appShell.getBoundingClientRect();
  frame.style.left = `${rect.left - shellRect.left}px`;
  frame.style.top = `${rect.top - shellRect.top}px`;
  frame.style.width = `${rect.width}px`;
  frame.style.height = `${rect.height}px`;
  bgFrameBox.width = rect.width;
  bgFrameBox.height = rect.height;
  bgFrameBox.slack = shellRect.bottom - rect.bottom;
  frame.style.setProperty("--bg-el-slack", `${bgFrameBox.slack}px`);
  relayoutBgFrame(frame);
  return frame;
}

function relayoutBgFrame(frame) {
  frame
    .querySelectorAll(":scope > .page-bg-el, :scope > .bg-edit-el")
    .forEach((node) => {
      const item = bgElItems.get(node);
      if (item) layoutBgElement(node, item);
    });
}

// Screen-size rules of page 2 (D98-6b, "1366 모습" = the stored design).
// The saved x/y/w are the 1366px window: a frame of 1351 x 669px whose page
// end is 103px under it. Every other width shows that same design scaled by a
// share s, about the side the picture belongs to — its centre under 35% of the
// width = the left edge, over 65% = the right edge, else the middle — and, for
// the lower half ("floor"), about the page end: the part hidden under the page
// end is the 1366px one times s, whatever the window height. Groups of
// pictures keep their overlaps and gaps (times s). Upper-half ("sky") pictures
// keep their old heights. s: 1367+ = 1 · 1250-1366 = frame / 1351 · tablets =
// the shares below (wide: school bus, girl on a bike; tall: the princess) ·
// phones = 0.4 (the sky is hidden there, and the floor gets its own strip
// under the copyright — syncBgPhoneFloor). The editor uses the same function
// for its shells, and bgElSteps to turn a drag back into stored values.
const BG_DESIGN = { width: 1351, height: 669, slack: 103 };
const BG_WIDE_SRC = /\/level-1\/december-l\.|\/level-3\/september-r\./;
const BG_TALL_SRC = /\/bg-characters\/beginner\/may-r\./;
const BG_MQ = {
  wide: window.matchMedia("(min-width: 1367px)"),
  pc: window.matchMedia("(min-width: 1250px)"),
  tablet1181: window.matchMedia("(min-width: 1181px)"),
  portrait: window.matchMedia("(orientation: portrait)"),
  phone: window.matchMedia("(max-width: 767px)"),
};

// The side and the half a picture belongs to: from x and y, unless the editor
// stored them (side / floor, D98-6c — see bgElDropAt).
function bgElSide(item) {
  if (["left", "right", "center"].includes(item.side)) return item.side;
  return item.x < 35 ? "left" : item.x > 65 ? "right" : "center";
}

function bgElFloor(item) {
  return typeof item.floor === "boolean" ? item.floor : item.y >= 50;
}

function bgElShare(item) {
  if (BG_MQ.wide.matches) return 1;
  if (BG_MQ.pc.matches) return bgFrameBox.width / BG_DESIGN.width;
  if (BG_MQ.phone.matches) return 0.4;
  if (!bgElFloor(item)) return 0.38;
  const wide = BG_WIDE_SRC.test(item.src);
  if (BG_MQ.tablet1181.matches) return wide ? 0.62 : 0.42;
  if (BG_MQ.portrait.matches) return wide ? 0.8 : 0.62;
  if (BG_TALL_SRC.test(item.src)) return 0.33;
  return wide ? 0.68 : 0.47;
}

// Lays out one free element of page 2 (page <img> or editor shell) as the
// screen-size rules say: --bg-cx / --bg-cy (its centre) and --bg-w, in frame
// px; styles.css puts them over the inline left/top/width (which stay the
// stored values). Page 1, and the editor's shells on phones, keep the stored
// % as they are.
function layoutBgElement(node, item) {
  bgElItems.set(node, item);
  const side = bgElSide(item);
  const floor = bgElFloor(item);
  Object.entries({
    left: side === "left",
    right: side === "right",
    center: side === "center",
    floor,
    sky: !floor,
    wide: BG_WIDE_SRC.test(item.src),
    tall: BG_TALL_SRC.test(item.src),
  }).forEach(([name, on]) => node.classList.toggle(`page-bg-el--${name}`, on));
  const laid =
    bgFrameBox.page2 &&
    bgFrameBox.width > 0 &&
    !(node.classList.contains("bg-edit-el") && BG_MQ.phone.matches);
  node.classList.toggle("page-bg-el--laid", laid);
  if (!laid) {
    ["--bg-cx", "--bg-cy", "--bg-w"].forEach((p) =>
      node.style.removeProperty(p),
    );
    return;
  }
  const { cx, cy, s } = bgElCentre(item);
  node.style.setProperty("--bg-cx", `${cx}px`);
  node.style.setProperty("--bg-cy", `${cy}px`);
  node.style.setProperty("--bg-w", `${(item.w / 100) * BG_DESIGN.width * s}px`);
}

// Where a laid-out picture's centre goes in the frame (px) at this width.
function bgElCentre(item) {
  const s = bgElShare(item);
  const frameWidth = bgFrameBox.width;
  const side = bgElSide(item);
  const x = (item.x / 100) * BG_DESIGN.width;
  let cx = frameWidth / 2 + (x - BG_DESIGN.width / 2) * s;
  if (side === "left") cx = x * s;
  if (side === "right") cx = frameWidth - (BG_DESIGN.width - x) * s;
  let cy;
  if (bgElFloor(item)) {
    // From the design's 669px frame on every width: Beginner's own frame is
    // 679px at 1250-1440 (its toolbar wraps) but 669 on wider screens, and the
    // hidden part must be the same everywhere.
    const under = (1 - item.y / 100) * BG_DESIGN.height + BG_DESIGN.slack;
    cy = bgFrameBox.height + bgFrameBox.slack - under * s;
  } else if (BG_MQ.pc.matches) {
    cy = (item.y / 100) * bgFrameBox.height;
  } else {
    // Tablets: beside the toolbar (96px = the L2 sun at y 21.82), heights in
    // 1366px-design px (6.75 = 1% of its frame) times the share.
    cy = 96 + (item.y - 21.82) * s * 6.75;
  }
  return { cx, cy, s };
}

// Editor drop (D98-6c): the picture's centre is at (cx, cy) in the frame, and
// it must stay there. For each half (floor / sky), then each side (left /
// middle / right), the x/y that show it right there are worked back; the one
// whose x/y lead to that half and side by themselves is taken (1366 then shows
// those x/y as ever). On wide screens and tablets the groups are pulled apart
// (left from middle from right, the sky from the floor), so some places have
// none: there the nearest is taken — its x/y the least past its own range,
// which keeps the picture on the board at 1366 — and kept on the item as
// side / floor. Where both fit (a short window), where it was dropped decides:
// under 35% / over 65% of the frame width, below the frame's middle = floor.
function bgElDropAt(item, cx, cy) {
  const frameWidth = bgFrameBox.width;
  const height = bgFrameBox.height;
  const pick = (options, preferred) => {
    const fit = options.filter((o) => o.past === 0 && o.fits);
    if (fit.length) return fit.find((o) => o.key === preferred) || fit[0];
    return options.reduce((a, b) => (b.past < a.past ? b : a));
  };
  const halves = [true, false].map((floor) => {
    item.floor = floor;
    const s = bgElShare(item);
    let y = 21.82 + (cy - 96) / (s * 6.75);
    if (floor) {
      const under = (height + bgFrameBox.slack - cy) / s;
      y = (1 - (under - BG_DESIGN.slack) / BG_DESIGN.height) * 100;
    } else if (BG_MQ.pc.matches) {
      y = (cy / height) * 100;
    }
    return {
      key: floor,
      y,
      fits: floor ? y >= 50 : y < 50,
      past: floor ? Math.max(0, 50 - y) : Math.max(0, y - 50),
    };
  });
  const half = pick(halves, cy >= height / 2);
  item.floor = half.key;
  item.y = half.y;
  const s = bgElShare(item);
  const sides = ["left", "center", "right"].map((side) => {
    let x = BG_DESIGN.width / 2 + (cx - frameWidth / 2) / s;
    if (side === "left") x = cx / s;
    if (side === "right") x = BG_DESIGN.width - (frameWidth - cx) / s;
    x = (x / BG_DESIGN.width) * 100;
    const [low, high] = { left: [-Infinity, 35], center: [35, 65] }[side] || [
      65,
      Infinity,
    ];
    return {
      key: side,
      x,
      fits: side === "left" ? x < 35 : side === "right" ? x > 65 : true,
      past: Math.max(0, low - x, x - high),
    };
  });
  const dropped =
    cx < frameWidth * 0.35
      ? "left"
      : cx > frameWidth * 0.65
        ? "right"
        : "center";
  const side = pick(sides, dropped);
  item.x = side.x;
  delete item.side;
  delete item.floor;
  if (bgElSide(item) !== side.key) item.side = side.key;
  if (bgElFloor(item) !== half.key) item.floor = half.key;
}

// Editor drag (D98-6c): keeps the picture's centre within half a frame of the
// frame's sides and top and of the page end on this screen (at 1366 the old
// -50% to 150% of x and y). Moves along the drag's own side and half.
function bgElKeepOnPage(item) {
  const step = bgElSteps(item);
  const { cx, cy } = bgElCentre(item);
  const width = bgFrameBox.width;
  const height = bgFrameBox.height;
  const keep = (v, low, high) => Math.min(high, Math.max(low, v));
  item.x += (keep(cx, -width / 2, width * 1.5) - cx) / step.x;
  item.y +=
    (keep(cy, -height / 2, height + bgFrameBox.slack + height / 2) - cy) /
    step.y;
}

// Screen px per 1% of a stored x and y at this width (the editor's drag
// divides the pointer's travel by it, so the picture follows the pointer and
// the stored value is what 1366 shows).
function bgElSteps(item) {
  if (!bgFrameBox.page2 || !bgFrameBox.width || BG_MQ.phone.matches) {
    return { x: bgFrameBox.width / 100, y: bgFrameBox.height / 100 };
  }
  const s = bgElShare(item);
  let y = (BG_DESIGN.height / 100) * s;
  if (!bgElFloor(item)) {
    y = BG_MQ.pc.matches ? bgFrameBox.height / 100 : 6.75 * s;
  }
  return { x: (BG_DESIGN.width / 100) * s, y };
}

// Phones (B안, D98-6b): when page 2 has a picture on the floor, the copyright
// moves up under the board and the strip under it holds the pictures, as high
// as the tallest one shows + 12px (styles.css, body.bg-phone-floor). Not while
// the editor is open (it keeps the old phone layout).
function syncBgPhoneFloor() {
  const body = document.body;
  const frame =
    bgFrameScreen && document.querySelector("#pageBgLayer .page-bg-el-frame");
  const floor =
    frame &&
    bgFrameBox.page2 &&
    BG_MQ.phone.matches &&
    !body.classList.contains("bg-editing")
      ? [...frame.querySelectorAll(":scope > .page-bg-el--floor")]
      : [];
  const was = body.classList.contains("bg-phone-floor");
  body.classList.toggle("bg-phone-floor", floor.length > 0);
  if (!floor.length) {
    body.style.removeProperty("--bg-phone-zone");
    if (was && bgFrameScreen) positionBgElFrame(bgFrameScreen);
    return;
  }
  if (!was) positionBgElFrame(bgFrameScreen);
  // The pictures stand on the page end, so how far up they reach does not
  // change when the strip grows (an image still loading reaches its centre;
  // its load event comes back here).
  const end = appShell.getBoundingClientRect().bottom;
  const tallest = Math.max(
    0,
    ...floor.map((img) => end - img.getBoundingClientRect().top),
  );
  const line = document.querySelector(".site-footer p");
  const text = document.createRange();
  text.selectNodeContents(line);
  // Measured from the letters themselves (their box is not the line's).
  const below =
    text.getBoundingClientRect().bottom - line.getBoundingClientRect().bottom;
  body.style.setProperty(
    "--bg-phone-zone",
    `${Math.max(12, 12 + tallest + below)}px`,
  );
  positionBgElFrame(bgFrameScreen);
}

window.addEventListener("resize", () => {
  if (bgFrameScreen) positionBgElFrame(bgFrameScreen);
  syncBgPhoneFloor();
  sizeBgVideoCover();
});
// Fonts/images finishing can change the content height after the first paint.
window.addEventListener("load", () => {
  if (bgFrameScreen) positionBgElFrame(bgFrameScreen);
  syncBgPhoneFloor();
  sizeBgVideoCover();
});

// Background video layer. Appended AFTER .page-bg-full in DOM order, so the
// still image underneath doubles as the loading/failure fallback. Direct
// files self-remove on error; embed iframes can't report failure, in which
// case the image simply stays visible behind them.
function buildBgVideoLayer(videoUrl) {
  const source = parseBgVideoUrl(videoUrl);
  if (!source) return null;
  const wrap = document.createElement("div");
  wrap.className = "page-bg-video";
  if (source.kind === "file") {
    const video = document.createElement("video");
    video.autoplay = true;
    video.loop = true;
    // Autoplay policies check the property, not just the attribute — set
    // both, before src, so playback starts muted everywhere.
    video.muted = true;
    video.setAttribute("muted", "");
    video.setAttribute("playsinline", "");
    video.addEventListener("error", () => wrap.remove());
    video.src = source.url;
    wrap.append(video);
    return wrap;
  }
  const iframe = document.createElement("iframe");
  iframe.title = "";
  iframe.tabIndex = -1;
  iframe.setAttribute("allow", "autoplay; encrypted-media");
  // Vimeo's background=1 needs the owner's paid plan; when unsupported the
  // remaining params still give a muted autoplay loop (with controls).
  iframe.src =
    source.kind === "youtube"
      ? `https://www.youtube-nocookie.com/embed/${source.id}?autoplay=1&mute=1&loop=1&playlist=${source.id}&controls=0&disablekb=1&modestbranding=1&playsinline=1&rel=0&iv_load_policy=3`
      : `https://player.vimeo.com/video/${source.id}?background=1&autoplay=1&muted=1&loop=1&autopause=0`;
  wrap.append(iframe);
  return wrap;
}

// Embeds can't use object-fit, so "cover" is done by hand: size the iframe
// to the smallest 16:9 box that covers the wrapper (px) and let the CSS
// translate center it. Re-run on resize/load — the layer spans .app-shell,
// so its height follows the content, not the viewport.
function sizeBgVideoCover() {
  const iframe = document.querySelector("#pageBgLayer .page-bg-video iframe");
  if (!iframe) return;
  const rect = iframe.parentElement.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const wide = rect.width / rect.height > 16 / 9;
  const w = wide ? rect.width : (rect.height * 16) / 9;
  const h = wide ? (rect.width * 9) / 16 : rect.height;
  iframe.style.width = `${Math.ceil(w)}px`;
  iframe.style.height = `${Math.ceil(h)}px`;
}

/* ---- Full-width band elements (item.fw) --------------------------------
   A band spans the whole PAGE width, so it renders in the layer box (which
   is .app-shell: viewport width, down to the footer bottom) instead of the
   content-column frame — that is what makes "가로 100%" mean the same thing
   on every device. Its vertical placement is an anchored px offset
   (anchor:"bottom"|"top" + off), NOT a % of the layer: page height changes a
   lot per device, so a % would drift, while `bottom:0` keeps a footer
   pattern flush with the page bottom everywhere.
   fmode "stretch" = one image scaled to 100% width (height follows the
   aspect ratio); "tile" = the image repeated on X at a fixed band height
   (th), so the pattern keeps the same thickness on every device.
   item.r is deliberately ignored — a rotated full-width strip leaves
   triangular gaps at the edges, which breaks "always 100% wide". */
const BG_BAND_TILE_HEIGHT = 120;

function styleBgBand(node, item) {
  node.style.left = "0";
  node.style.width = "100%";
  const off = Number(item.off) || 0;
  if (item.anchor === "top") {
    node.style.top = `${off}px`;
    node.style.bottom = "auto";
  } else {
    node.style.bottom = `${off}px`;
    node.style.top = "auto";
  }
  node.style.transform = `scaleX(${item.fx ? -1 : 1})`;
  if (item.fmode === "tile") {
    node.style.height = `${Number(item.th) || BG_BAND_TILE_HEIGHT}px`;
    node.style.backgroundImage = `url("${item.src}")`;
  } else {
    node.style.height = "auto";
  }
}

function applyPageBackground(screenName) {
  const layer = ensureBgLayer();
  const page = SCREEN_BG_PAGE[screenName];
  const entry = page
    ? getBackgroundEntry(state.level, page, page === "page2" ? state.month : "")
    : null;
  layer.innerHTML = "";
  const active = Boolean(
    entry &&
    (entry.full || entry.videoUrl || (entry.elements && entry.elements.length)),
  );
  document.body.classList.toggle("page-bg-active", active);
  // Full-image (or video) pages get a top scrim so the banner stays readable.
  layer.classList.toggle(
    "has-full",
    Boolean(active && (entry.full || entry.videoUrl)),
  );
  if (!active) {
    bgFrameScreen = "";
    syncBgPhoneFloor();
    return;
  }
  if (entry.full) {
    const full = document.createElement("div");
    full.className = "page-bg-full";
    full.style.backgroundImage = `url("${entry.full}")`;
    layer.append(full);
  }
  const video = buildBgVideoLayer(entry.videoUrl);
  if (video) {
    layer.append(video);
    sizeBgVideoCover();
  }
  const frame = positionBgElFrame(screenName);
  // Bands live in the layer and normal elements in the frame, so DOM order
  // alone can no longer express the stacking the admin arranged. An explicit
  // z-index per element restores it across both parents: .page-bg-el-frame
  // has z-index:auto (no stacking context), so its children compete in the
  // layer's context alongside the bands. Starting at 1 keeps every element
  // above .page-bg-full / .page-bg-video exactly as the old DOM order did;
  // the has-full scrim carries a much higher z-index so it still paints on
  // top of elements the way it always has.
  [...(entry.elements || [])]
    .sort((a, b) => (a.z || 0) - (b.z || 0))
    .forEach((item, index) => {
      const tile = Boolean(item.fw) && item.fmode === "tile";
      // A CSS-painted tile can't report a load failure; a plain <img> can, and
      // a deleted library file must never break the page — drop just the node.
      const node = document.createElement(tile ? "div" : "img");
      node.className = item.fw ? "page-bg-el page-bg-band" : "page-bg-el";
      if (tile) node.classList.add("page-bg-band--tile");
      if (!tile) {
        node.alt = "";
        node.draggable = false;
        node.src = item.src;
        node.addEventListener("error", () => {
          node.remove();
          syncBgPhoneFloor();
        });
        // Phones size their picture strip by the loaded pictures.
        node.addEventListener("load", syncBgPhoneFloor);
      }
      node.style.zIndex = String(index + 1);
      if (item.fw) {
        styleBgBand(node, item);
        layer.append(node);
        return;
      }
      node.style.left = `${item.x}%`;
      node.style.top = `${item.y}%`;
      node.style.width = `${item.w}%`;
      node.style.transform = `translate(-50%, -50%) rotate(${item.r || 0}deg) scaleX(${item.fx ? -1 : 1})`;
      layoutBgElement(node, item);
      frame.append(node);
    });
  syncBgPhoneFloor();
}

const screens = {
  home: document.querySelector("#homeScreen"),
  overview: document.querySelector("#overviewScreen"),
  months: document.querySelector("#monthScreen"),
  // The teacher-resources page IS the month page in another mode
  // (body[data-screen="resources"] swaps the month buttons for downloads), so
  // its header, title, colors and background match by construction.
  resources: document.querySelector("#monthScreen"),
  content: document.querySelector("#contentScreen"),
  contentV2: document.querySelector("#contentScreenV2"),
  contentV3: document.querySelector("#contentScreenV3"),
  login: document.querySelector("#loginScreen"),
  admin: document.querySelector("#adminScreen"),
  // 자료실 (resource-board.js, 2026-11-03): the teachers' board.
  board: document.querySelector("#boardScreen"),
};

const levelThemeClasses = LEVELS.map((item) => levelThemeClass(item.key));
const monthGrid = document.querySelector("#monthGrid");
const lessonGrid = document.querySelector("#lessonGrid");
const lessonGridV2 = document.querySelector("#lessonGridV2");
const monthLevelTag = document.querySelector("#monthLevelTag");
const contentPathTag = document.querySelector("#contentPathTag");
const contentTitle = document.querySelector("#contentTitle");
const contentLevelName = document.querySelector("#contentLevelName");
const contentBannerMonthNumber = document.querySelector(
  "#contentBannerMonthNumber",
);
const contentMainMonthNumber = document.querySelector(
  "#contentMainMonthNumber",
);
const contentV2MonthNumber = document.querySelector("#contentV2MonthNumber");
const contentV2Title = document.querySelector("#contentV2Title");
const contentV2Level = document.querySelector("#contentV2Level");
const contentV3MonthNumber = document.querySelector("#contentV3MonthNumber");
const contentV3Title = document.querySelector("#contentV3Title");
const contentV3Level = document.querySelector("#contentV3Level");
const calendarGridV3 = document.querySelector("#calendarGridV3");

// Screens that belong to a specific level — used to theme the shared footer
// (and any body-level styling) with that level's color. Home/overview are not
// level pages, so they keep the default (green) footer.
const levelPageScreens = new Set([
  "months",
  "resources",
  "content",
  "contentV2",
  "contentV3",
]);

function showScreen(name) {
  Object.values(screens).forEach((screen) =>
    screen.classList.remove("screen-active"),
  );
  // Mirror the current level's theme onto <body> so the shared footer can pick
  // up the level color; cleared on home/overview/unknown for the green default.
  document.body.classList.remove(...levelThemeClasses);
  // The login page recolors the shared footer to white (see styles.css).
  document.body.classList.toggle("login-active", name === "login");
  // The admin screen has its own frame (top bar + left menu): admin-mode
  // hides the site header and footer while it shows (3B-2b).
  document.body.classList.toggle("admin-mode", name === "admin");
  setAdminMenuOpen(false);
  if (name === "admin") ensureAdminFont();
  if (!screens[name]) {
    document.body.classList.remove("subpage-active");
    screens.home.classList.add("screen-active");
    document.body.dataset.screen = "home";
    applyPageBackground("home");
    return;
  }
  document.body.classList.toggle("subpage-active", name !== "home");
  if (levelPageScreens.has(name)) {
    const themeClass = levelThemeClass(state.level);
    if (themeClass) {
      document.body.classList.add(themeClass);
    }
  }
  screens[name].classList.add("screen-active");
  document.body.dataset.screen = name;
  // The header's Teacher button says where you are (no fill change — H2).
  const boardBtn = document.querySelector("#teacherBoardBtn");
  if (boardBtn) {
    if (name === "board") boardBtn.setAttribute("aria-current", "page");
    else boardBtn.removeAttribute("aria-current");
  }
  applyPageBackground(name);
  window.scrollTo({ top: 0, behavior: "smooth" });
}

// The admin screen's Korean face (나눔고딕 400/700/800) is fetched the first
// time the admin screen opens — never for the kid-facing pages. Latin and
// numbers stay in Inter (already loaded). Scope: --font-admin in styles.css.
const ADMIN_FONT_URL =
  "https://fonts.googleapis.com/css2?family=Nanum+Gothic:wght@400;700;800&display=swap";
function ensureAdminFont() {
  if (document.getElementById("adminFontLink")) return;
  const link = document.createElement("link");
  link.id = "adminFontLink";
  link.rel = "stylesheet";
  link.href = ADMIN_FONT_URL;
  document.head.append(link);
}

// Phones (< 782px): the left menu slides in from the ☰ button and closes on a
// menu choice, the backdrop or Escape. Wider screens always show it.
function setAdminMenuOpen(open) {
  const root = document.getElementById("admRoot");
  if (!root) return;
  root.classList.toggle("is-menu-open", open);
  const toggle = document.getElementById("adminMenuToggle");
  if (toggle) {
    toggle.setAttribute("aria-expanded", String(open));
    toggle.setAttribute("aria-label", open ? "메뉴 닫기" : "메뉴 열기");
  }
  const backdrop = document.getElementById("adminBackdrop");
  if (backdrop) backdrop.hidden = !open;
}

function applyLevelTheme() {
  [
    screens.months,
    screens.resources,
    screens.content,
    screens.contentV2,
    screens.contentV3,
  ].forEach((screen) => {
    screen.classList.remove(...levelThemeClasses);
    const themeClass = levelThemeClass(state.level);
    if (themeClass) {
      screen.classList.add(themeClass);
    }
  });
}

// The address of a user screen: home = no hash.
function siteHash(view) {
  if (view === "home") return "";
  if (view === "months" || view === "resources") {
    return `#${view}/${encodeURIComponent(state.level)}`;
  }
  if (view === "overview" || view === "login" || view === "admin") {
    return `#${view}`;
  }
  return `#content/${encodeURIComponent(state.level)}/${encodeURIComponent(state.month)}`;
}

// Put a user screen's address in the bar (D88). A move by a button or link
// is a new history entry — the home page too (it used to overwrite the
// entry) — so Back / Forward retrace it; pushState fires no hashchange, so
// the page does not react to its own moves. `replace` keeps the entry (a
// login arriving on the home page). The same address again adds nothing.
function setHash(view, { replace = false } = {}) {
  const base = window.location.pathname + window.location.search;
  const url = base + siteHash(view);
  if (base + window.location.hash === url) return;
  if (replace) history.replaceState(null, "", url);
  else history.pushState(null, "", url);
}

// Paint (or clear) the two book-cover title cards from the content data for
// the current level/month. The cards are static markup (rendered once by
// renderLessons); only their cover art depends on the page, so this runs on
// every content-page show / month change. Pages with no cover keep the empty
// white placeholder.
function refreshCovers() {
  ["book-1", "book-2"].forEach((bookKey) => {
    const card = lessonGrid.querySelector(`.book-title-card.${bookKey}`);
    if (!card) return;
    const url = getCover(state.level, state.month, bookKey);
    if (url) {
      card.classList.add("has-cover");
      card.style.backgroundImage = `url("${url}")`;
    } else {
      card.classList.remove("has-cover");
      card.style.backgroundImage = "";
    }
  });
}

function updateContentMonthNumber() {
  const monthIndex = months.indexOf(state.month);
  contentMainMonthNumber.textContent =
    monthIndex >= 0 ? String(monthIndex + 3) : "";
  contentTitle.textContent = state.month
    ? `${state.month} Reading Plan`
    : "Reading Plan";
  contentPathTag.textContent = levelLabel(state.level) || "Level";
  screens.content.dataset.month = state.month;
  contentLevelName.textContent = levelLabel(state.level);
  contentBannerMonthNumber.textContent =
    monthIndex >= 0 ? String(monthIndex + 3) : "";
  renderContentToolbar();
  refreshCovers();
}

function goToMonth(offset) {
  const index = months.indexOf(state.month);
  if (index < 0) return;
  const next = index + offset;
  if (next < 0 || next >= months.length) return;
  state.month = months[next];
  updateContentMonthNumber();
  setHash("content");
  showScreen("content");
}

function updateContentV2Header() {
  const monthIndex = months.indexOf(state.month);
  contentV2MonthNumber.textContent =
    monthIndex >= 0 ? String(monthIndex + 3) : "";
  contentV2Title.textContent = state.month
    ? `${state.month} Reading Plan`
    : "Reading Plan";
  contentV2Level.textContent = levelLabel(state.level) || "Level";
}

function updateContentV3Header() {
  const monthIndex = months.indexOf(state.month);
  contentV3MonthNumber.textContent =
    monthIndex >= 0 ? String(monthIndex + 3) : "";
  contentV3Title.textContent = state.month
    ? `${state.month} Reading Plan`
    : "Reading Plan";
  contentV3Level.textContent = levelLabel(state.level) || "Level";
}

function renderMonths() {
  monthGrid.innerHTML = "";
  months.forEach((month, index) => {
    const button = document.createElement("button");
    button.className = "month-button";
    button.type = "button";
    button.innerHTML = `<span>${month}</span><strong><i class="month-num">${index + 3}</i><i class="month-suffix">월</i></strong>`;
    button.addEventListener("click", () => {
      state.month = month;
      updateContentMonthNumber();
      setHash("content");
      showScreen("content");
    });
    monthGrid.append(button);
  });
}

function renderLessons() {
  lessonGrid.innerHTML = "";

  // Number weeks continuously 1–4 across both books (instead of restarting at
  // 1 per book) on every content page.
  let weekNumber = 0;

  // Markup comes from board-view.js (shared with the student page): one
  // cover card per book, then its two week rows (label + Mon..Fri).
  monthlyBooks.forEach((book, bookIndex) => {
    lessonGrid.append(buildCoverCard(bookIndex + 1, book.title));
    for (let week = 1; week <= 2; week += 1) {
      weekNumber += 1;
      const row = buildWeekRow(weekNumber, book.title);
      lessonGrid.append(row.label, ...row.buttons);
    }
  });
}

function renderLessonsV2() {
  lessonGridV2.innerHTML = "";

  monthlyBooks.forEach((book, bookIndex) => {
    const titleCard = document.createElement("div");
    titleCard.className = "content-v2-book-card";
    titleCard.setAttribute("role", "img");
    titleCard.setAttribute("aria-label", `${book.title} cover placeholder`);
    titleCard.innerHTML = `
      <span class="content-v2-book-icon" aria-hidden="true"></span>
      <strong>Book ${bookIndex + 1}</strong>
    `;
    lessonGridV2.append(titleCard);

    for (let week = 1; week <= 2; week += 1) {
      const weekLabel = document.createElement("div");
      weekLabel.className = "content-v2-week-label";
      weekLabel.innerHTML = `<span>${week}</span><strong>week</strong>`;
      lessonGridV2.append(weekLabel);

      weekdays.forEach((day, dayIndex) => {
        const button = document.createElement("button");
        button.className = `content-v2-day-button day-${dayIndex + 1}`;
        button.type = "button";
        button.setAttribute(
          "aria-label",
          `${book.title}, ${week} week, ${lessonTypes[dayIndex]}`,
        );
        button.innerHTML = `<strong>${day}</strong>`;
        lessonGridV2.append(button);
      });
    }
  });
}

function renderCalendarV3() {
  calendarGridV3.innerHTML = "";

  const monthIndex = months.indexOf(state.month);
  if (monthIndex < 0) {
    return;
  }

  for (let weekIndex = 0; weekIndex < 4; weekIndex += 1) {
    contentTypeMeta.forEach((type) => {
      const button = document.createElement("button");
      button.className = `content-v3-day-cell type-${type.key}`;
      button.type = "button";
      button.dataset.contentType = type.key;
      button.dataset.week = String(weekIndex + 1);
      button.dataset.day = type.day;
      button.setAttribute(
        "aria-label",
        `${levelLabel(state.level) || "Level"}, ${state.month}, week ${weekIndex + 1}, ${type.day}, ${type.label} sample video`,
      );
      button.innerHTML = `
        <span class="content-v3-day-name">${type.day}</span>
        <span class="content-v3-chip">
          <span aria-hidden="true">${type.icon}</span>
          <strong>${type.shortLabel}</strong>
        </span>
        <span class="content-v3-play" aria-hidden="true">▶</span>
        <small>Week ${weekIndex + 1}</small>
      `;
      calendarGridV3.append(button);
    });
  }
}

/* ---- Video player modal (Level 1 / March only) -------------------------
   A custom-shelled Vimeo player. Bound to the Opening/Ending Song toolbar
   buttons and the 20 weekday lesson buttons, but it only opens on the
   Level 1 / March content page — the check happens at click time so the
   shared #contentScreen markup stays inert on every other level/month. */

const videoModal = document.querySelector("#videoModal");
const vpFrame = document.querySelector("#vpFrame");
const vpClickLayer = document.querySelector("#vpClickLayer");
const vpToggle = document.querySelector("#vpToggle");
const vpStop = document.querySelector("#vpStop");
const vpLoop = document.querySelector("#vpLoop");
const vpMax = document.querySelector("#vpMax");
const vpProgress = document.querySelector("#vpProgress");
const vpProgressFill = document.querySelector("#vpProgressFill");
const vpProgressBuffer = document.querySelector("#vpProgressBuffer");
const vpProgressThumb = document.querySelector("#vpProgressThumb");
const vpCurrent = document.querySelector("#vpCurrent");
const vpDurationLabel = document.querySelector("#vpDurationLabel");
const vpTitle = document.querySelector("#vpTitle");
const vpMute = document.querySelector("#vpMute");
const vpVolume = document.querySelector("#vpVolume");
const vpVolumeWrap = document.querySelector(".vp-volume");
const vpEndOverlay = document.querySelector("#vpEndOverlay");
const vpReplay = document.querySelector("#vpReplay");
const videoPlayerCard = videoModal
  ? videoModal.querySelector(".video-player-card")
  : null;

// The active player exposes a small uniform interface — play(), pause(),
// setCurrentTime(s), setVolume(0..1), setLoop(bool), destroy() — so the shared
// transport controls below work whether the source is a Vimeo or a YouTube
// video. For Vimeo it's the Vimeo.Player instance directly; for YouTube it's a
// thin adapter over the IFrame API (see makeYouTubeAdapter).
let activePlayer = null;
let ytPoll = null; // YouTube has no timeupdate event → poll current time
let ytApiPromise = null; // resolves once the YouTube IFrame API has loaded
let vpLoopOn = false;
let vpPlaying = false;
let vpVolumeLevel = 1;
let vpLastVolume = 1;
let vpVolHideTimer = null;
let vpDuration = 0;
let vpCurrentSeconds = 0;
let vpDragging = false;
let vpHideTimer = null;

// YT_ID_RE, parseVideoSource and isExternalVideoPage are in video-source.js.

// Classify a background-video URL (배경 편집기's 영상 URL field). Unlike
// parseVideoSource, which trusts any non-YouTube string to be Vimeo, this
// only accepts shapes we can actually render as a page background — anything
// else is invalid (null). Direct files are checked first so a ".mp4" URL on
// some host never falls through to the embed branches.
function parseBgVideoUrl(value) {
  if (!value) return null;
  const str = String(value).trim();
  if (!str) return null;
  if (/\.(mp4|webm)(\?|#|$)/i.test(str)) return { kind: "file", url: str };
  const yt = str.match(YT_ID_RE);
  if (yt) return { kind: "youtube", id: yt[1] };
  const vm = str.match(/vimeo\.com\/(?:video\/)?(\d+)/);
  if (vm) return { kind: "vimeo", id: vm[1] };
  return null;
}

// Single entry point for opening a content slot's video. An empty slot shows
// the "coming soon" popup (no sample fallback); otherwise the slot's URL plays.
// Works on every level/month. Every viewer may play — students included (the
// old grade-3 "no access" block was dropped in Phase 3A, decision §6-4).
function openSlot(slot, label) {
  const url = getVideoUrl(state.level, state.month, slot);
  if (!url) {
    showComingSoon();
    return;
  }
  // A game URL (GAME_HOSTS) in a weekday slot behaves exactly like the
  // toolbar Game button: the game modal, never the video window.
  const parsed = parseVideoSource(url);
  if (parsed && parsed.kind === "game") {
    openGameModal(parsed.url, { slot, label });
    return;
  }
  openVideoPlayer(label, url, slot);
}

function formatTime(seconds) {
  const s = Math.max(0, Math.floor(seconds || 0));
  const m = Math.floor(s / 60);
  const r = String(s % 60).padStart(2, "0");
  return `${m}:${r}`;
}

function setVpProgress(percent) {
  const clamped = Math.max(0, Math.min(100, percent));
  if (vpProgressFill) vpProgressFill.style.width = `${clamped}%`;
  if (vpProgressThumb) vpProgressThumb.style.left = `${clamped}%`;
  if (vpProgress)
    vpProgress.setAttribute("aria-valuenow", String(Math.round(clamped)));
}

function setVpBuffer(percent) {
  if (vpProgressBuffer) {
    vpProgressBuffer.style.width = `${Math.max(0, Math.min(100, percent))}%`;
  }
}

function setVpTimes(currentSeconds, durationSeconds) {
  if (vpCurrent) vpCurrent.textContent = formatTime(currentSeconds);
  if (vpDurationLabel)
    vpDurationLabel.textContent = formatTime(durationSeconds);
}

// Seek to an absolute time and reflect it in the UI immediately.
function seekTo(seconds) {
  if (!vpDuration) return;
  const clamped = Math.max(0, Math.min(vpDuration, seconds));
  vpCurrentSeconds = clamped;
  setVpProgress((clamped / vpDuration) * 100);
  setVpTimes(clamped, vpDuration);
  if (activePlayer) activePlayer.setCurrentTime(clamped).catch(() => {});
}

function setVpEnded(ended) {
  if (vpEndOverlay) vpEndOverlay.hidden = !ended;
}

// In fullscreen, reveal the auto-hiding title/controls on pointer/tap activity
// and schedule them to hide again after a short pause (YouTube-style). No-op
// outside fullscreen (where the chrome is always shown).
function revealFsControls() {
  if (
    !videoPlayerCard ||
    !videoPlayerCard.classList.contains("vp-fullscreen")
  ) {
    return;
  }
  videoPlayerCard.classList.add("vp-controls-visible");
  if (vpHideTimer) window.clearTimeout(vpHideTimer);
  vpHideTimer = window.setTimeout(() => {
    videoPlayerCard.classList.remove("vp-controls-visible");
  }, 2500);
}

// Reflect the current volume on the slider + the mute button (muted = volume 0).
function reflectVolumeUI() {
  const pct = Math.round(vpVolumeLevel * 100);
  // A single custom property drives both the horizontal desktop slider (CSS maps
  // --vol -> fill width / thumb left) and the vertical mobile popover (--vol ->
  // fill height / thumb bottom), so the JS is orientation-agnostic.
  if (vpVolume) {
    vpVolume.style.setProperty("--vol", `${pct}%`);
    vpVolume.setAttribute("aria-valuenow", String(pct));
  }
  const muted = vpVolumeLevel === 0;
  if (vpMute) {
    vpMute.dataset.muted = String(muted);
    vpMute.setAttribute("aria-label", muted ? "Unmute" : "Mute");
  }
}

// Single entry point for volume changes (slider, keyboard, mute button). Keeps
// the last non-zero level so the mute toggle can restore it.
function applyVolume(volume, { commit = true } = {}) {
  vpVolumeLevel = Math.max(0, Math.min(1, volume));
  if (vpVolumeLevel > 0) vpLastVolume = vpVolumeLevel;
  reflectVolumeUI();
  if (commit && activePlayer)
    activePlayer.setVolume(vpVolumeLevel).catch(() => {});
}

// On mobile portrait the volume slider is a tap-to-reveal VERTICAL popover above
// the speaker (touch has no hover). Keep this query string identical to the CSS
// media query that styles the vertical slider. Desktop/tablet keep hover.
const vpVolVertical = () =>
  window.matchMedia("(max-width: 767px) and (orientation: portrait)").matches;

// Open the vertical volume popover and arm a 3s inactivity auto-close. In
// fullscreen, hold the auto-hiding chrome open so the popover isn't hidden with
// the controls.
function openVolume() {
  if (!vpVolumeWrap) return;
  vpVolumeWrap.classList.add("vp-volume-open");
  resetVolumeAutoClose();
  if (videoPlayerCard && videoPlayerCard.classList.contains("vp-fullscreen")) {
    if (vpHideTimer) window.clearTimeout(vpHideTimer);
    videoPlayerCard.classList.add("vp-controls-visible");
  }
}

function closeVolume() {
  if (!vpVolumeWrap) return;
  vpVolumeWrap.classList.remove("vp-volume-open");
  if (vpVolHideTimer) window.clearTimeout(vpVolHideTimer);
  vpVolHideTimer = null;
  // Resume the normal fullscreen auto-hide countdown once the popover is gone.
  if (videoPlayerCard && videoPlayerCard.classList.contains("vp-fullscreen")) {
    revealFsControls();
  }
}

function resetVolumeAutoClose() {
  if (vpVolHideTimer) window.clearTimeout(vpVolHideTimer);
  vpVolHideTimer = window.setTimeout(closeVolume, 3000);
}

// Reflect play/paused state on the single Play/Pause toggle button. Driven by
// the Vimeo play/pause/ended events so it stays correct no matter what started
// or stopped playback (button, video click, loop end).
function setVpPlaying(playing) {
  vpPlaying = playing;
  if (vpToggle) {
    vpToggle.dataset.playing = String(playing);
    vpToggle.setAttribute("aria-label", playing ? "Pause" : "Play");
  }
}

function togglePlayback() {
  if (!activePlayer) return;
  if (vpPlaying) {
    activePlayer.pause().catch(() => {});
  } else {
    activePlayer.play().catch(() => {});
  }
}

// Tear down whatever player is mounted (Vimeo instance or YouTube adapter) and
// clear the frame, so the next mount starts clean.
function teardownPlayer() {
  if (ytPoll) {
    window.clearInterval(ytPoll);
    ytPoll = null;
  }
  if (activePlayer) {
    try {
      Promise.resolve(activePlayer.destroy()).catch(() => {});
    } catch {
      /* ignore */
    }
    activePlayer = null;
  }
  if (vpFrame) vpFrame.innerHTML = "";
  if (videoPlayerCard) videoPlayerCard.classList.remove("vp-external");
}

// `slot` names the content slot for the D90 activity log (null = not a slot).
function openVideoPlayer(label, source, slot = null) {
  if (!videoModal) return;
  videoModal.hidden = false;
  pushWindowEntry("video"); // Back closes the window (D88)
  document.body.classList.add("video-open");
  if (vpTitle) vpTitle.textContent = label || "";
  setVpProgress(0);
  setVpBuffer(0);
  setVpTimes(0, 0);
  setVpPlaying(false);
  setVpEnded(false);
  vpDuration = 0;
  vpCurrentSeconds = 0;

  teardownPlayer();

  const parsed = parseVideoSource(source);
  if (!parsed) return; // empty is handled by openSlot, but stay safe
  activityOpen("video", {
    slot,
    label,
    videoKind: PLAYER_KINDS.includes(parsed.kind) ? parsed.kind : "page",
  });
  if (parsed.kind === "youtube") {
    mountYouTube(parsed.id);
  } else if (parsed.kind === "bunny") {
    mountBunny(parsed);
  } else if (parsed.kind === "page" || parsed.kind === "game") {
    // "game" never reaches here from openSlot (it opens the game modal);
    // a direct caller still gets the page framed rather than a Vimeo error.
    mountExternalPage(parsed.url);
  } else {
    mountVimeo(parsed);
  }
}

// Frame an external video page (see isExternalVideoPage). The page runs its
// own player, so there is no activePlayer: .vp-external hides our click layer
// and control bar, and the child uses the page's own buttons (e.g. unmute).
function mountExternalPage(url) {
  vpFrame.innerHTML = "";
  const frame = document.createElement("iframe");
  frame.src = url;
  frame.title = vpTitle ? vpTitle.textContent : "";
  frame.allow = "autoplay; fullscreen; picture-in-picture";
  frame.allowFullscreen = true;
  vpFrame.appendChild(frame);
  videoPlayerCard.classList.add("vp-external");
}

// Mount a Vimeo video and wire its events to the shared transport UI.
function mountVimeo(parsed) {
  if (!(window.Vimeo && window.Vimeo.Player)) return;
  vpFrame.innerHTML = "";
  const player = new window.Vimeo.Player(vpFrame, {
    ...(parsed.id != null ? { id: parsed.id } : { url: parsed.url }),
    controls: false,
    loop: vpLoopOn,
    responsive: false,
  });
  activePlayer = player;
  player
    .getDuration()
    .then((duration) => {
      vpDuration = duration;
      setVpTimes(0, duration);
    })
    .catch(() => {});
  player.on("timeupdate", (data) => {
    activitySample(data.seconds, data.duration); // D90
    vpDuration = data.duration || vpDuration;
    if (!vpDragging) {
      vpCurrentSeconds = data.seconds || 0;
      setVpProgress((data.percent || 0) * 100);
      setVpTimes(data.seconds, vpDuration);
    }
  });
  // Buffered (loaded) amount, for the lighter track indicator.
  player.on("progress", (data) => {
    setVpBuffer((data.percent || 0) * 100);
  });
  // Apply the persisted volume to the fresh player and keep the UI in sync.
  player.setVolume(vpVolumeLevel).catch(() => {});
  player.on("volumechange", (data) => {
    vpVolumeLevel = data.volume;
    if (vpVolumeLevel > 0) vpLastVolume = vpVolumeLevel;
    reflectVolumeUI();
  });
  player.on("play", () => {
    setVpPlaying(true);
    setVpEnded(false);
  });
  player.on("pause", () => setVpPlaying(false));
  // On end, cover Vimeo's related-videos screen with our own end overlay.
  player.on("ended", () => {
    setVpPlaying(false);
    setVpEnded(true);
  });
  player.setLoop(vpLoopOn).catch(() => {});
  player.play().catch(() => {});
}

// Mount a Bunny Stream video (D95) in our shell, like Vimeo: Bunny's own
// controls sit under our click layer, our control bar drives it through
// player.js messages (bunnyPlayer, video-source.js — no library file, no
// CDN). playsinline=true: it plays inside this window (our ⛶ = the card's
// full screen). Loop as for YouTube: from the start on "ended". Checked on
// the real player (D95-2, 2026-11-30): ready, every button, ended, loop. Should
// Bunny's player never answer (no "ready" in BUNNY_READY_MS), our layer and
// bar step aside (.vp-external) so its own controls can be used.
const BUNNY_READY_MS = 10000;

function mountBunny(parsed) {
  vpFrame.innerHTML = "";
  const frame = document.createElement("iframe");
  frame.src = bunnyFrameSrc(parsed, { playsinline: true });
  frame.title = vpTitle ? vpTitle.textContent : "";
  frame.allow = BUNNY_ALLOW;
  frame.allowFullscreen = true;
  const player = bunnyPlayer(frame); // listening before the frame loads
  vpFrame.appendChild(frame);
  let fallback = window.setTimeout(() => {
    fallback = null;
    videoPlayerCard.classList.add("vp-external");
  }, BUNNY_READY_MS);
  player.on("ready", () => {
    if (fallback) window.clearTimeout(fallback);
    fallback = null;
  });
  // The length comes with every timeupdate (Bunny answers getDuration 0
  // until the video has loaded — seen D95-2, so it is not asked).
  player.on("timeupdate", (data) => {
    const seconds = Number(data && data.seconds) || 0;
    const duration = Number(data && data.duration) || vpDuration;
    activitySample(seconds, duration); // D90
    vpDuration = duration;
    if (!vpDragging) {
      vpCurrentSeconds = seconds;
      if (duration > 0) setVpProgress((seconds / duration) * 100);
      setVpTimes(seconds, duration);
    }
  });
  // Bunny's percent is 0..100 (not the player.js spec's 0..1 — D95-2)
  player.on("progress", (data) => {
    setVpBuffer(Number(data && data.percent) || 0);
  });
  player.on("play", () => {
    setVpPlaying(true);
    setVpEnded(false);
  });
  player.on("pause", () => setVpPlaying(false));
  player.on("ended", () => {
    if (vpLoopOn) {
      player.setCurrentTime(0);
      player.play();
    } else {
      setVpPlaying(false);
      setVpEnded(true);
    }
  });
  player.setVolume(vpVolumeLevel);
  player.play();
  activePlayer = {
    play: player.play,
    pause: player.pause,
    setCurrentTime: player.setCurrentTime,
    setVolume: player.setVolume,
    setLoop: () => Promise.resolve(), // vpLoopOn is read on "ended"
    destroy: () => {
      if (fallback) window.clearTimeout(fallback);
      fallback = null;
      return player.destroy();
    },
  };
}

// Lazy-load the YouTube IFrame API once; resolves when window.YT is ready.
function loadYouTubeApi() {
  if (window.YT && window.YT.Player) return Promise.resolve();
  if (ytApiPromise) return ytApiPromise;
  ytApiPromise = new Promise((resolve) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (typeof prev === "function") prev();
      resolve();
    };
    if (!document.querySelector("script[data-yt-api]")) {
      const s = document.createElement("script");
      s.src = "https://www.youtube.com/iframe_api";
      s.setAttribute("data-yt-api", "");
      document.head.appendChild(s);
    }
  });
  return ytApiPromise;
}

// Wrap a YT.Player in the same small interface the transport controls expect.
// Each call is fire-and-forget but returns a thenable so the .then()/.catch()
// chains in the handlers keep working. Loop is driven by vpLoopOn in the ENDED
// state change (the IFrame API's native loop needs a playlist).
function makeYouTubeAdapter(yt) {
  const safe = (fn) => {
    try {
      fn();
    } catch {
      /* player may not be ready yet */
    }
    return Promise.resolve();
  };
  return {
    play: () => safe(() => yt.playVideo()),
    pause: () => safe(() => yt.pauseVideo()),
    setCurrentTime: (s) => safe(() => yt.seekTo(s, true)),
    setVolume: (v) => safe(() => yt.setVolume(Math.round(v * 100))),
    setLoop: () => Promise.resolve(),
    destroy: () => safe(() => yt.destroy()),
  };
}

// disableYouTubeCaptions(yt) is in video-source.js (shared with play.js).

// Mount a YouTube video. The native chrome is hidden (controls:0) and the
// #vpClickLayer sits over the iframe, so our own controls drive playback.
function mountYouTube(videoId) {
  loadYouTubeApi().then(() => {
    if (!vpFrame || videoModal.hidden) return;
    vpFrame.innerHTML = "";
    const host = document.createElement("div");
    vpFrame.appendChild(host);
    const yt = new window.YT.Player(host, {
      videoId,
      width: "100%",
      height: "100%",
      playerVars: {
        autoplay: 1,
        controls: 0,
        rel: 0,
        modestbranding: 1,
        playsinline: 1,
        fs: 0,
        disablekb: 1,
        iv_load_policy: 3,
        // Not an official "off" value (only 1 is documented); harmless.
        // The real work is disableYouTubeCaptions below.
        cc_load_policy: 0,
      },
      events: {
        // Fires when the player loads/unloads a module — the captions module
        // often loads lazily after playback starts, so unload it again here.
        onApiChange: () => disableYouTubeCaptions(yt),
        onReady: () => {
          disableYouTubeCaptions(yt);
          try {
            yt.setVolume(Math.round(vpVolumeLevel * 100));
            const d = yt.getDuration();
            if (d) {
              vpDuration = d;
              setVpTimes(0, d);
            }
            yt.playVideo();
          } catch {
            /* ignore */
          }
        },
        onStateChange: (event) => {
          const S = window.YT.PlayerState;
          if (event.data === S.PLAYING) {
            disableYouTubeCaptions(yt);
            setVpPlaying(true);
            setVpEnded(false);
          } else if (event.data === S.PAUSED) {
            setVpPlaying(false);
          } else if (event.data === S.ENDED) {
            if (vpLoopOn) {
              try {
                yt.seekTo(0, true);
                yt.playVideo();
              } catch {
                /* ignore */
              }
            } else {
              setVpPlaying(false);
              setVpEnded(true);
            }
          }
        },
      },
    });
    activePlayer = makeYouTubeAdapter(yt);
    // YouTube has no timeupdate event — poll position/buffer for the progress UI.
    ytPoll = window.setInterval(() => {
      if (!yt || typeof yt.getCurrentTime !== "function" || vpDragging) return;
      const dur = yt.getDuration() || vpDuration;
      vpDuration = dur;
      const cur = yt.getCurrentTime() || 0;
      activitySample(cur, dur); // D90
      vpCurrentSeconds = cur;
      if (dur > 0) setVpProgress((cur / dur) * 100);
      setVpTimes(cur, dur);
      if (typeof yt.getVideoLoadedFraction === "function") {
        setVpBuffer(yt.getVideoLoadedFraction() * 100);
      }
    }, 250);
  });
}

function closeVideoPlayer() {
  if (!videoModal) return;
  activityClose(); // D90: the window's last save
  if (document.fullscreenElement) {
    document.exitFullscreen().catch(() => {});
  }
  teardownPlayer();
  videoModal.hidden = true;
  document.body.classList.remove("video-open");
  closeVolume();
  if (vpHideTimer) window.clearTimeout(vpHideTimer);
  videoPlayerCard.classList.remove("vp-fullscreen", "vp-controls-visible");
  setVpProgress(0);
  setVpBuffer(0);
  setVpTimes(0, 0);
  setVpPlaying(false);
  setVpEnded(false);
}

if (videoModal) {
  videoModal.querySelectorAll("[data-vp-close]").forEach((el) => {
    el.addEventListener("click", () =>
      closeWindowVia("video", closeVideoPlayer),
    );
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !videoModal.hidden) {
      closeWindowVia("video", closeVideoPlayer);
    }
  });

  // Single Play/Pause toggle, and clicking the video does the same.
  vpToggle.addEventListener("click", togglePlayback);
  vpClickLayer.addEventListener("click", togglePlayback);

  // Replay from the end overlay: restart from 0 and hide the overlay.
  vpReplay.addEventListener("click", () => {
    setVpEnded(false);
    if (!activePlayer) return;
    activePlayer
      .setCurrentTime(0)
      .then(() => activePlayer.play())
      .catch(() => {});
  });

  vpStop.addEventListener("click", () => {
    if (!activePlayer) return;
    activePlayer
      .pause()
      .then(() => activePlayer.setCurrentTime(0))
      .catch(() => {});
    setVpProgress(0);
    setVpTimes(0, vpDuration);
  });

  vpLoop.addEventListener("click", () => {
    vpLoopOn = !vpLoopOn;
    vpLoop.setAttribute("aria-pressed", String(vpLoopOn));
    if (activePlayer) activePlayer.setLoop(vpLoopOn).catch(() => {});
  });

  // Speaker button. Mobile portrait: tap toggles the vertical volume popover
  // (mute is done by dragging the slider to 0). Desktop/tablet: mute toggle
  // between 0 and the last non-zero level (the slider reveals on hover).
  vpMute.addEventListener("click", () => {
    if (vpVolVertical()) {
      if (vpVolumeWrap && vpVolumeWrap.classList.contains("vp-volume-open"))
        closeVolume();
      else openVolume();
      return;
    }
    applyVolume(vpVolumeLevel > 0 ? 0 : vpLastVolume || 1);
  });

  // Volume slider: drag / click / keyboard (±10%). Vertical (mobile popover)
  // reads clientY from the bottom up; horizontal (desktop) reads clientX.
  const volRatioFromEvent = (event) => {
    const rect = vpVolume.getBoundingClientRect();
    if (vpVolVertical())
      return Math.max(
        0,
        Math.min(1, (rect.bottom - event.clientY) / rect.height),
      );
    return Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
  };
  let vpVolDragging = false;
  vpVolume.addEventListener("pointerdown", (event) => {
    vpVolDragging = true;
    vpVolume.classList.add("is-dragging");
    vpVolume.setPointerCapture(event.pointerId);
    applyVolume(volRatioFromEvent(event));
    resetVolumeAutoClose();
  });
  vpVolume.addEventListener("pointermove", (event) => {
    if (vpVolDragging) {
      applyVolume(volRatioFromEvent(event));
      resetVolumeAutoClose();
    }
  });
  const endVolDrag = () => {
    if (!vpVolDragging) return;
    vpVolDragging = false;
    vpVolume.classList.remove("is-dragging");
    resetVolumeAutoClose();
  };
  vpVolume.addEventListener("pointerup", endVolDrag);
  vpVolume.addEventListener("pointercancel", endVolDrag);
  vpVolume.addEventListener("keydown", (event) => {
    if (event.key === "ArrowRight" || event.key === "ArrowUp")
      applyVolume(vpVolumeLevel + 0.1);
    else if (event.key === "ArrowLeft" || event.key === "ArrowDown")
      applyVolume(vpVolumeLevel - 0.1);
    else if (event.key === "Home") applyVolume(0);
    else if (event.key === "End") applyVolume(1);
    else return;
    resetVolumeAutoClose();
    event.preventDefault();
  });

  // Tap outside the volume control closes the popover (capture phase so it runs
  // before the speaker's own toggle, which is excluded by the contains check).
  document.addEventListener(
    "pointerdown",
    (event) => {
      if (
        vpVolumeWrap &&
        vpVolumeWrap.classList.contains("vp-volume-open") &&
        !vpVolumeWrap.contains(event.target)
      ) {
        closeVolume();
      }
    },
    true,
  );

  // Initialise the volume UI (slider fill + mute icon) to the default level.
  reflectVolumeUI();

  vpMax.addEventListener("click", () => {
    if (!videoPlayerCard) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else if (videoPlayerCard.requestFullscreen) {
      videoPlayerCard.requestFullscreen().catch(() => {});
    }
  });

  // Entering/leaving fullscreen toggles the .vp-fullscreen class (drives the
  // auto-hiding overlay chrome); show the chrome briefly on entry.
  document.addEventListener("fullscreenchange", () => {
    const isFs = document.fullscreenElement === videoPlayerCard;
    videoPlayerCard.classList.toggle("vp-fullscreen", isFs);
    if (isFs) {
      revealFsControls();
    } else {
      closeVolume();
      if (vpHideTimer) window.clearTimeout(vpHideTimer);
      videoPlayerCard.classList.remove("vp-controls-visible");
    }
  });
  videoPlayerCard.addEventListener("pointermove", revealFsControls);
  videoPlayerCard.addEventListener("pointerdown", revealFsControls);

  // Drag-to-seek (also handles a plain click). While dragging, the progress UI
  // is driven locally and timeupdate is ignored (vpDragging) so it doesn't
  // fight the user; the final position is committed on release.
  const ratioFromEvent = (event) => {
    const rect = vpProgress.getBoundingClientRect();
    return Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
  };
  const previewSeek = (event) => {
    const ratio = ratioFromEvent(event);
    vpCurrentSeconds = ratio * vpDuration;
    setVpProgress(ratio * 100);
    setVpTimes(ratio * vpDuration, vpDuration);
  };
  vpProgress.addEventListener("pointerdown", (event) => {
    if (!activePlayer || !vpDuration) return;
    vpDragging = true;
    vpProgress.classList.add("is-dragging");
    vpProgress.setPointerCapture(event.pointerId);
    previewSeek(event);
  });
  vpProgress.addEventListener("pointermove", (event) => {
    if (vpDragging) previewSeek(event);
  });
  const endDrag = (event) => {
    if (!vpDragging) return;
    vpDragging = false;
    vpProgress.classList.remove("is-dragging");
    const ratio = ratioFromEvent(event);
    if (activePlayer && vpDuration) {
      activePlayer.setCurrentTime(ratio * vpDuration).catch(() => {});
    }
  };
  vpProgress.addEventListener("pointerup", endDrag);
  vpProgress.addEventListener("pointercancel", endDrag);

  // Keyboard seeking on the slider: ±5s with arrows, Home/End to jump.
  vpProgress.addEventListener("keydown", (event) => {
    if (!activePlayer || !vpDuration) return;
    if (event.key === "ArrowRight") seekTo(vpCurrentSeconds + 5);
    else if (event.key === "ArrowLeft") seekTo(vpCurrentSeconds - 5);
    else if (event.key === "Home") seekTo(0);
    else if (event.key === "End") seekTo(vpDuration);
    else return;
    event.preventDefault();
  });

  // The 20 weekday lesson buttons live in #lessonGrid (shared by all levels
  // and months); each carries its own slot key, so the player opens with that
  // slot's URL on every page.
  lessonGrid.addEventListener("click", (event) => {
    const button = event.target.closest(".lesson-button");
    if (button && button.dataset.slot) {
      openSlot(button.dataset.slot, button.dataset.vpTitle || "");
    }
  });
}

/* ---- "Coming soon" popup (empty slot) ----------------------------------
   Shown when a lesson/song button has no video URL yet — replaces the old
   sample-video fallback so an empty slot reads as "not ready" instead of
   silently playing a placeholder. Reuses the no-access modal styling. */
const comingSoonModal = document.querySelector("#comingSoonModal");

function showComingSoon() {
  if (!comingSoonModal) return;
  comingSoonModal.hidden = false;
  document.body.classList.add("noaccess-open");
}

function hideComingSoon() {
  if (!comingSoonModal) return;
  comingSoonModal.hidden = true;
  document.body.classList.remove("noaccess-open");
}

if (comingSoonModal) {
  comingSoonModal.querySelectorAll("[data-comingsoon-close]").forEach((el) => {
    el.addEventListener("click", hideComingSoon);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !comingSoonModal.hidden) {
      hideComingSoon();
    }
  });
}

/* ---- Game modal ---------------------------------------------------------
   The Game toolbar button opens the admin-entered URL (videos slot "game",
   per level/month) in an iframe. Opens at 70% of the viewport; Maximize
   fills the screen (CSS class, not the Fullscreen API — iframes may block
   it), Restore returns to 70%, X / Escape closes. */
const gameModal = document.querySelector("#gameModal");
const gameModalCard = document.querySelector("#gameModalCard");
let gameFrame = document.querySelector("#gameFrame"); // swapped on close
const gameMaxBtn = document.querySelector("#gameMax");
const gameRestoreBtn = document.querySelector("#gameRestore");

// Fallback layout size for the game iframe, used only when the card is too
// small to give the game its own minimum box — see the #gameFrame comment in
// styles.css.
const GAME_FRAME_WIDTH = 1280;
const GAME_FRAME_HEIGHT = 720;
const GAME_SCALE_MIN_VIEWPORT = 1181; // below this the CSS uses a native iframe
// The game's inner scroll container stops overflowing at >=1024x630. A 16:9
// card 630 tall is already 1120 wide, so height alone decides; 660 adds ~5%
// margin. Above this the iframe is laid out at the card's own size.
const GAME_MIN_NATIVE_HEIGHT = 660;

// The card is sized here rather than by CSS aspect-ratio. With a definite
// `width` the spec computes the height from the ratio and then lets max-height
// CLAMP it — the width never shrinks back — so on a window wider than 16:9 the
// card came out flatter than 16:9 while --game-scale (width-based) kept scaling
// the frame to the full width. The frame ended up taller than the card and
// overflow:hidden clipped the game's title and speaker icon. Taking min() of
// both axes is exact for any window ratio.
function fitGameFrame() {
  if (!gameModal || !gameModalCard) return;
  if (window.innerWidth < GAME_SCALE_MIN_VIEWPORT) {
    // Inline styles beat media queries, so these MUST be cleared or the
    // <=1180px "fill the screen" rules never apply.
    gameModalCard.style.removeProperty("width");
    gameModalCard.style.removeProperty("height");
    gameModalCard.style.removeProperty("--game-scale");
    gameModalCard.classList.remove("game-frame-native");
    if (gameFrame) {
      gameFrame.style.removeProperty("width");
      gameFrame.style.removeProperty("height");
    }
    return;
  }
  // Measure the container, NOT documentElement: with scrollbar-gutter:stable
  // the fixed inset:0 box is ~15px narrower than documentElement.clientWidth,
  // and using the wider number made the maximized card overflow its container
  // (it clamped back to 1905px, breaking the 16:9 ratio).
  const box = gameModal.getBoundingClientRect();
  if (!box.width || !box.height) return; // still display:none
  const fill = gameModalCard.classList.contains("game-maximized") ? 1 : 0.9;
  const scale = Math.min(
    (box.width * fill) / GAME_FRAME_WIDTH,
    (box.height * fill) / GAME_FRAME_HEIGHT,
  );
  const cardWidth = GAME_FRAME_WIDTH * scale;
  const cardHeight = GAME_FRAME_HEIGHT * scale;
  gameModalCard.style.width = `${cardWidth}px`;
  gameModalCard.style.height = `${cardHeight}px`;

  // NEVER scale the iframe up. A cross-origin frame is rasterised at its own
  // layout size and the parent just stretches that bitmap, so any scale > 1
  // loses resolution — at 1.24x the game's text visibly blurred. When the card
  // can host the game's minimum box, lay the frame out at the card's size and
  // drop the transform entirely; only a card that's too small falls back to
  // 1280x720 scaled DOWN, which stays sharp because it's downsampling.
  if (cardHeight >= GAME_MIN_NATIVE_HEIGHT) {
    if (gameFrame) {
      gameFrame.style.width = `${cardWidth}px`;
      gameFrame.style.height = `${cardHeight}px`;
    }
    gameModalCard.classList.add("game-frame-native");
    gameModalCard.style.removeProperty("--game-scale");
    return;
  }
  if (gameFrame) {
    gameFrame.style.removeProperty("width");
    gameFrame.style.removeProperty("height");
  }
  gameModalCard.classList.remove("game-frame-native");
  gameModalCard.style.setProperty("--game-scale", String(scale));
}

// Observe the CONTAINER, not the card: the card's size is now written by
// fitGameFrame(), so observing it would feed back into itself. #gameModal is
// position:fixed inset:0, so it tracks the window exactly.
if (gameModal && window.ResizeObserver) {
  new window.ResizeObserver(fitGameFrame).observe(gameModal);
}

function setGameMaximized(maximized) {
  if (gameModalCard)
    gameModalCard.classList.toggle("game-maximized", maximized);
  fitGameFrame();
}

// A frame's own page changes are history entries: emptying the frame on
// close (src = "") and opening the next game in it each added one, so Back
// only moved the hidden frame (found in D88). Instead the used frame is
// swapped for a new, empty one — removing it unloads the game (stops
// audio / loops) — and a game always opens in a frame that has had no page,
// which leaves no entry.
function freshGameFrame() {
  const fresh = gameFrame.cloneNode(false);
  fresh.removeAttribute("src");
  gameFrame.replaceWith(fresh);
  gameFrame = fresh;
}

// `info` { slot, label } names the content slot for the D90 activity log.
function openGameModal(url, info = {}) {
  if (!gameModal || !gameFrame) return;
  activityOpen("game", info);
  setGameMaximized(false);
  if (gameFrame.hasAttribute("src")) freshGameFrame();
  gameFrame.src = url;
  document.body.classList.add("game-open");
  // The container has to be visible before it can be measured, so the first
  // fit happens with transitions suppressed — otherwise the card would be seen
  // animating from the CSS fallback size to the computed one on every open.
  gameModal.hidden = false;
  pushWindowEntry("game"); // Back closes the window (D88)
  gameModalCard.classList.add("game-no-anim");
  fitGameFrame();
  void gameModalCard.offsetWidth; // flush the layout before re-enabling
  gameModalCard.classList.remove("game-no-anim");
}

function closeGameModal() {
  if (!gameModal || !gameFrame) return;
  activityClose(); // D90: the window's last save
  freshGameFrame(); // unload the game (stops audio/loops), no history entry
  gameModal.hidden = true;
  document.body.classList.remove("game-open");
}

// Same as videos: an empty slot shows the coming-soon popup. `slot` is a
// game-kind toolbar slot ("game" / "game2").
function openGameSlot(slot) {
  const key = slot || "game";
  const url = getVideoUrl(state.level, state.month, key);
  if (!url) {
    showComingSoon();
    return;
  }
  openGameModal(url, {
    slot: key,
    label: getSlotLabel(state.level, state.month, key),
  });
}

if (gameModal) {
  gameModal.querySelectorAll("[data-game-close]").forEach((el) => {
    el.addEventListener("click", () => closeWindowVia("game", closeGameModal));
  });
  if (gameMaxBtn)
    gameMaxBtn.addEventListener("click", () => setGameMaximized(true));
  if (gameRestoreBtn)
    gameRestoreBtn.addEventListener("click", () => setGameMaximized(false));
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !gameModal.hidden) {
      closeWindowVia("game", closeGameModal);
    }
  });
}

/* ---- Student activity log (D90, 2026-11-13) -----------------------------
   A signed-in LMS STUDENT (role 3) — never an admin, branch account,
   teacher or visitor — leaves one row per video / game window it opens
   (student_activity_start), and the window's seconds go into that row
   (student_activity_save): every 30 s while it is open, when it closes (any
   way — [닫기], the backdrop, Esc, Back, another screen or address, D88 /
   D89, Log out) and when the page is hidden or left (fetch keepalive, which
   outlives the page). Vimeo / YouTube / Bunny (D95) in our player: the seconds really
   played = the position's forward steps that keep pace with the clock (a
   pause adds nothing, a skip forward is too fast to count, a replay counts
   again), the length and the furthest point played. A game or a framed
   video page (no player to ask): the seconds the window was on screen (a
   hidden tab not counted, 2 h at most). The server decides who (the
   x-lms-token), checks and caps every value, and writes the login / first
   visit rows itself. Logging never waits and never shows: the window opens
   first and every failure is ignored (D90-9). The student QR page
   (play.js) logs nothing. */
const ACTIVITY_SAVE_MS = 30000;
const ACTIVITY_SCREEN_MAX = 7200; // a game / framed page: 2 h per window
// Video kinds in our own player (played seconds); every other video is a
// framed page ("page", seconds on screen). D95: + Bunny Stream.
const PLAYER_KINDS = ["vimeo", "youtube", "bunny"];
let activity = null; // the open window's record, or null

function activityWanted() {
  return (
    Boolean(sb && LMS_TOKEN_REST && lmsToken) &&
    !isAdmin &&
    state.lms != null &&
    Number(state.lms.role) === 3
  );
}

// One RPC, the token the window opened with (never a later account's).
// keepalive = the request survives the page being closed.
function activityRpc(name, args, token, keepalive = false) {
  return window.fetch(`${LMS_TOKEN_REST}rpc/${name}`, {
    method: "POST",
    keepalive,
    headers: {
      apikey: window.SUPABASE_ANON_KEY,
      Authorization: `Bearer ${window.SUPABASE_ANON_KEY}`,
      "Content-Type": "application/json",
      "x-lms-token": token,
    },
    body: JSON.stringify(args),
  });
}

// The book a slot belongs to on this level (1 / 2), or null when the slot is
// shown with both books (Good Morning / Good Bye on Level 1-3).
function activityBook(level, slot) {
  const books = bookLayout(level).filter((entry) =>
    bookSlotKeys(level, entry.book).includes(slot),
  );
  return books.length === 1 ? books[0].book : null;
}

// kind "video" | "game"; info { slot, label, videoKind: "vimeo" | "youtube"
// | "bunny" | "page" } (videos only).
function activityOpen(kind, { slot = null, label = "", videoKind = null }) {
  activityClose(); // a row still open (not expected): finish it first
  if (!activityWanted()) return;
  const now = window.performance.now();
  const rec = {
    measure: PLAYER_KINDS.includes(videoKind) ? "play" : "screen",
    token: lmsToken,
    id: null,
    played: 0,
    duration: 0,
    maxPos: 0,
    lastPos: 0,
    lastAt: now,
    shown: 0,
    shownSince: document.visibilityState === "hidden" ? null : now,
    sent: "",
    timer: null,
    ready: Promise.resolve(),
  };
  activity = rec;
  try {
    rec.ready = activityRpc(
      "student_activity_start",
      {
        p_kind: kind,
        p_level: state.level || null,
        p_month: state.month || null,
        p_book: slot ? activityBook(state.level, slot) : null,
        p_slot: slot || null,
        p_label: label || null,
        p_video_kind: kind === "video" ? videoKind : null,
      },
      rec.token,
    )
      .then((res) => (res.ok ? res.json() : null))
      .then((id) => {
        if (Number.isSafeInteger(id) && id > 0) rec.id = id;
      })
      .catch(() => {});
  } catch {
    /* no row: nothing to fill */
  }
  rec.timer = window.setInterval(() => activitySave(rec), ACTIVITY_SAVE_MS);
}

// A position report from our player (Vimeo / Bunny timeupdate, the YouTube
// poll).
function activitySample(position, duration) {
  const rec = activity;
  if (!rec || rec.measure !== "play") return;
  const now = window.performance.now();
  if (Number.isFinite(duration) && duration > 0) rec.duration = duration;
  if (!Number.isFinite(position)) return;
  const step = position - rec.lastPos;
  const clock = (now - rec.lastAt) / 1000;
  if (step > 0 && step <= clock * 1.5 + 0.5) {
    rec.played += step;
    if (position > rec.maxPos) rec.maxPos = position;
  }
  rec.lastPos = position;
  rec.lastAt = now;
}

// Fold the on-screen time so far into `shown` and stop the clock.
function activityStopShown(rec) {
  if (rec.shownSince == null) return;
  rec.shown += (window.performance.now() - rec.shownSince) / 1000;
  rec.shownSince = null;
}

function activityValues(rec) {
  if (rec.measure === "play") {
    return {
      p_played_sec: Math.floor(rec.played),
      p_duration_sec: rec.duration > 0 ? Math.round(rec.duration) : null,
      p_max_pos_sec: Math.floor(rec.maxPos),
    };
  }
  const running =
    rec.shownSince == null
      ? 0
      : (window.performance.now() - rec.shownSince) / 1000;
  return {
    p_visible_sec: Math.floor(
      Math.min(rec.shown + running, ACTIVITY_SCREEN_MAX),
    ),
  };
}

// Send the row's values when they changed since the last send.
function activitySave(rec, { keepalive = false } = {}) {
  if (!rec.id) return; // not started (yet): nothing to fill
  const values = activityValues(rec);
  const key = JSON.stringify(values);
  if (key === rec.sent) return;
  rec.sent = key;
  try {
    activityRpc(
      "student_activity_save",
      { p_id: rec.id, ...values },
      rec.token,
      keepalive,
    ).catch(() => {});
  } catch {
    /* ignore */
  }
}

// The window closed (every close path ends in closeVideoPlayer /
// closeGameModal): the last save goes out — after the start answer when that
// is still on its way.
function activityClose() {
  const rec = activity;
  if (!rec) return;
  activity = null;
  window.clearInterval(rec.timer);
  activityStopShown(rec);
  if (rec.id) activitySave(rec);
  else rec.ready.then(() => activitySave(rec));
}

// A hidden tab stops the on-screen clock and saves (keepalive: a phone may
// never come back to this page); the page being left saves as well.
document.addEventListener("visibilitychange", () => {
  const rec = activity;
  if (!rec) return;
  if (document.visibilityState === "hidden") {
    activityStopShown(rec);
    activitySave(rec, { keepalive: true });
  } else if (rec.shownSince == null) {
    rec.shownSince = window.performance.now();
  }
});
window.addEventListener("pagehide", () => {
  if (activity) activitySave(activity, { keepalive: true });
});

/* ---- The windows' history entries (D88, 2026-11-09) ---------------------
   The video and game windows each leave one history entry when they open
   (the same address, state { craWindow }), so Back closes the window and
   moves nothing — the student page's rule (play.js). [닫기] / the backdrop
   / Esc go back through that entry and popstate does the closing, so the
   next Back is a real one. Forward onto a closed window's entry steps back
   over it (the window does not open again). Every other address change
   goes through the one hashchange listener (resource-board.js), which also
   closes them (closeSiteWindows) before a user screen opens. */
let siteWindowEntry = ""; // "video" | "game": that window's entry is current

function pushWindowEntry(kind) {
  if (siteWindowEntry) return;
  siteWindowEntry = kind;
  history.pushState({ craWindow: kind }, "", window.location.href);
}

function closeWindowVia(kind, close) {
  const onEntry =
    siteWindowEntry === kind &&
    Boolean(history.state) &&
    history.state.craWindow === kind;
  siteWindowEntry = "";
  if (onEntry)
    history.back(); // popstate (below) closes it
  else close();
}

// Close whatever sits on top of a user screen; true if a window was open.
function closeSiteWindows() {
  siteWindowEntry = "";
  let open = false;
  if (videoModal && !videoModal.hidden) {
    closeVideoPlayer();
    open = true;
  }
  if (gameModal && !gameModal.hidden) {
    closeGameModal();
    open = true;
  }
  hideComingSoon();
  return open;
}

window.addEventListener("popstate", (event) => {
  if (closeSiteWindows()) return;
  if (event.state && event.state.craWindow) history.back();
});

document.querySelectorAll("[data-level]").forEach((button) => {
  button.addEventListener("click", () => {
    state.level = button.dataset.level;
    state.month = "";
    monthLevelTag.textContent = levelLabel(state.level);
    applyLevelTheme();
    setHash("months");
    showScreen("months");
  });
});

document.querySelectorAll("[data-view]").forEach((button) => {
  button.addEventListener("click", () => {
    const target = button.dataset.view;
    if (target === "home") {
      state.level = "";
      state.month = "";
    }
    if (target === "months") {
      state.month = "";
    }
    setHash(target);
    showScreen(target);
  });
});

document.querySelectorAll(".content-nav-prev").forEach((button) => {
  button.addEventListener("click", () => goToMonth(-1));
});

document.querySelectorAll(".content-nav-next").forEach((button) => {
  button.addEventListener("click", () => goToMonth(1));
});

// Toolbar clicks (delegated — the buttons are re-rendered per level).
// kind "video" plays the slot in the video player; kind "game" opens the
// game modal from the slot's URL.
if (contentToolbar) {
  contentToolbar.addEventListener("click", (event) => {
    const button = event.target.closest(".content-type");
    if (!button) return;
    contentToolbar
      .querySelectorAll(".content-type")
      .forEach((item) => item.classList.remove("active"));
    button.classList.add("active");
    const { slot, kind } = button.dataset;
    if (kind === "game") {
      openGameSlot(slot);
    } else if (slot) {
      // Title comes from data, never the DOM — the corner tag span would
      // otherwise be scraped as the label. Tagged song slots compose
      // "<book title> · Song".
      const item = toolbarButtons(state.level).find((b) => b.slot === slot);
      const label = getSlotLabel(state.level, state.month, slot);
      openSlot(slot, item && item.tag === "song" ? `${label} · Song` : label);
    }
  });
}

document.querySelectorAll(".content-v2-tab").forEach((button) => {
  button.addEventListener("click", () => {
    document
      .querySelectorAll(".content-v2-tab")
      .forEach((item) => item.classList.remove("active"));
    button.classList.add("active");
  });
});

document.querySelectorAll(".content-v3-type").forEach((button) => {
  button.addEventListener("click", () => {
    document
      .querySelectorAll(".content-v3-type")
      .forEach((item) => item.classList.remove("active"));
    button.classList.add("active");
  });
});

/* ---- Supabase: content hydration, admin editor, auth -------------------
   The site reads content URLs/covers from Supabase (public, anon key). Only
   authenticated admins can write. Admins are real Supabase Auth users (IDs
   with "@"); LMS members (branch · teacher · student) log in through the
   lms_login RPC and carry a session token (Phase 3A). */

// The LMS session token rides on ONE Supabase client: this fetch wrapper adds
// it as `x-lms-token` to Supabase REST requests (RLS reads it through
// lms_member()) and to the teacher-resources download Edge Function (which
// forwards it to the database). No token → no header. Auth, Storage and any
// other function are never touched, so the admin (@) login path is
// unchanged. Never put it in a URL.
let lmsToken = null;
const SUPABASE_BASE = window.SUPABASE_URL
  ? String(window.SUPABASE_URL).replace(/\/+$/, "")
  : "";
const LMS_TOKEN_REST = SUPABASE_BASE ? `${SUPABASE_BASE}/rest/v1/` : "";
// That one function exactly (a query string is fine; "…-download-v2" is not).
const LMS_TOKEN_FUNCTION = SUPABASE_BASE
  ? `${SUPABASE_BASE}/functions/v1/teacher-resource-download`
  : "";
function lmsTokenWanted(url) {
  if (!SUPABASE_BASE) return false;
  if (url.startsWith(LMS_TOKEN_REST)) return true;
  const rest = url.slice(LMS_TOKEN_FUNCTION.length);
  return url.startsWith(LMS_TOKEN_FUNCTION) && (rest === "" || rest[0] === "?");
}
function lmsFetch(input, init) {
  const isRequest = input instanceof window.Request;
  const url = isRequest ? input.url : String(input);
  if (!lmsToken || !lmsTokenWanted(url)) {
    return window.fetch(input, init);
  }
  const headers = new window.Headers(
    (init && init.headers) || (isRequest ? input.headers : undefined),
  );
  headers.set("x-lms-token", lmsToken);
  return window.fetch(input, { ...init, headers });
}

const sb =
  window.supabase && window.SUPABASE_URL && window.SUPABASE_ANON_KEY
    ? window.supabase.createClient(
        window.SUPABASE_URL,
        window.SUPABASE_ANON_KEY,
        { global: { fetch: lmsFetch } },
      )
    : null;

let isAdmin = false;
const adminState = { level: "beginner", month: "March" };
const levels = LEVELS.map((item) => item.key);

// Who may open the admin screen, and which of its views (D45, Phase 3.3): the
// top admin (Auth JWT) → everything; an LMS branch account (role 1) or
// teacher (2) → members and classes of its own scope (every lms_* RPC checks
// the caller again on the server) and the bulk upload (3.4, lms-bulk.js).
// '학생 활동' (D91-1) for all three, last in each menu (the server decides
// whose activity — student-activity-admin.js). Students (3) and visitors →
// none.
const ADMIN_VIEWS = {
  admin: [
    "content",
    "members",
    "classes",
    "branches",
    "bulk",
    "banner",
    "board",
    "activity",
  ],
  branch: ["members", "classes", "bulk", "activity"],
  teacher: ["members", "classes", "bulk", "activity"],
};
const ADMIN_BUTTON_LABELS = {
  admin: "Admin",
  branch: "My Branch",
  teacher: "My Class",
};
function adminRole() {
  if (isAdmin) return "admin";
  const role = state.lms ? Number(state.lms.role) : 0;
  if (role === 1) return "branch";
  if (role === 2) return "teacher";
  return null;
}
function adminViewsAllowed() {
  return ADMIN_VIEWS[adminRole()] || [];
}

// LMS member session (role 1 branch · 2 teacher · 3 student). localStorage
// keeps the token plus display fields (a cache — the server decides through
// lms_session() on every page load). The password is never stored.
const LMS_KEY = "cra_lms";
const LEGACY_MEMBER_KEY = "cra_member"; // pre-LMS {id, grade}: deleted on sight
// lms_login issues 43-char base64url tokens; anything else in storage is junk
// (and could not even go into a request header) — drop it.
const LMS_TOKEN_RE = /^[A-Za-z0-9_-]{8,256}$/;
// D92: the teacher's classes on the admin top bar (renderAdminWho).
const adminOrg = { classes: null, loading: false, seq: 0 };
function saveLmsSession(token, info) {
  if (token !== lmsToken) resetAdminOrg(); // another login: nothing kept
  lmsToken = token;
  state.lms = {
    role: info.role,
    branch_name: info.branch_name ?? null,
    display_name: info.display_name ?? null,
  };
  try {
    window.localStorage.setItem(
      LMS_KEY,
      JSON.stringify({ token, ...state.lms }),
    );
  } catch {
    /* private mode: the session lasts for this page only */
  }
}
function clearLmsSession() {
  resetAdminOrg();
  lmsToken = null;
  state.lms = null;
  try {
    window.localStorage.removeItem(LMS_KEY);
  } catch {
    /* ignore */
  }
}
// Page load: one lms_session() call checks the stored token (and slides its
// 30-day expiry). A dead token signs out and drops the key; a failed call
// (offline, API down) only stays signed out for this load.
async function restoreLmsSession() {
  let stored = null;
  try {
    stored = JSON.parse(window.localStorage.getItem(LMS_KEY) || "null");
  } catch {
    stored = null;
  }
  if (
    !stored ||
    typeof stored.token !== "string" ||
    !LMS_TOKEN_RE.test(stored.token)
  ) {
    if (stored) clearLmsSession();
    return;
  }
  if (!sb) return;
  lmsToken = stored.token;
  const { data, error } = await sb.rpc("lms_session");
  // Someone logged in or out while the check was in flight (shared tablet):
  // their session wins over this late answer.
  if (lmsToken !== stored.token) return;
  if (error) {
    lmsToken = null;
    return;
  }
  if (!data) {
    clearLmsSession();
    return;
  }
  saveLmsSession(stored.token, data);
}

const adminBoard = document.querySelector("#adminBoard");
const adminLevelSelect = document.querySelector("#adminLevel");
const adminMonthSelect = document.querySelector("#adminMonth");
const adminStatus = document.querySelector("#adminStatus");
const adminNavBtn = document.querySelector("#adminNavBtn");
const logoutBtn = document.querySelector("#logoutBtn");
const adminSlotModal = document.querySelector("#adminSlotModal");
const adminSlotTitle = document.querySelector("#adminSlotTitle");
const adminSlotSub = document.querySelector("#adminSlotSub");
const adminSlotInput = document.querySelector("#adminSlotInput");
const adminSlotSave = document.querySelector("#adminSlotSave");
// Toolbar-slot-only fields (hidden for weekday slots in openSlotEditor).
const adminSlotNameLabel = document.querySelector("#adminSlotNameLabel");
const adminSlotNameInput = document.querySelector("#adminSlotNameInput");
const adminSlotNameAllRow = document.querySelector("#adminSlotNameAllRow");
const adminSlotNameAll = document.querySelector("#adminSlotNameAll");
const adminSlotUrlAllRow = document.querySelector("#adminSlotUrlAllRow");
const adminSlotUrlAll = document.querySelector("#adminSlotUrlAll");
const loginForm = document.querySelector("#loginForm");
const loginId = document.querySelector("#loginId");
const loginPassword = document.querySelector("#loginPassword");
const loginError = document.querySelector("#loginError");
const signupToggle = document.querySelector("#signupToggle");
const loginSignup = document.querySelector("#loginSignup");
const signupForm = document.querySelector("#signupForm");
const signupNote = document.querySelector("#signupNote");

function setAdminStatus(text) {
  if (adminStatus) adminStatus.textContent = text || "";
}

// Human label for a slot key, e.g. "Week 1 · Mon · Story". Toolbar slots
// (songs/games) use the admin's custom name (per level+month) when set,
// else their TOOLBAR_BUTTONS default.
function slotLabel(slot, level, month) {
  const item = toolbarButtons(level).find((b) => b.slot === slot);
  if (item) return getSlotLabel(level, month, slot);
  const m = slot.match(/^w(\d)-(\w+)$/);
  if (m) {
    const dayIndex = weekdays.indexOf(m[2]);
    return `Week ${m[1]} · ${m[2]} · ${lessonTypes[dayIndex] || ""}`;
  }
  return slot;
}

// Rows are cached by their level key as stored; only the four keys count.
// supabase/levels/01-rename.sql (live 2026-10-31) moved the old keys and the
// DB CHECKs refuse anything else since SQL 2 (D37) — no old-key mapping.
function knownLevelRows(rows) {
  return rows.filter((row) => LEVELS.some((item) => item.key === row.level));
}

// Load every content_pages row into the cache so user pages reflect saved data.
async function hydrateContent() {
  // "settled" = the fetch attempt finished (success OR failure) — tests wait
  // on it before seeding contentCache (mirrors craBg.settled).
  if (!sb) {
    window.craContent.settled = true;
    return;
  }
  const { data, error } = await sb.from("content_pages").select("*");
  window.craContent.settled = true;
  if (error || !data) return;
  knownLevelRows(data).forEach((row) => {
    contentCache[pageKey(row.level, row.month)] = {
      videos: row.videos || {},
      covers: row.covers || {},
      labels: row.labels || {},
    };
  });
  if (screens.content.classList.contains("screen-active")) {
    refreshCovers();
    // Labels may have arrived after the first toolbar paint (defaults).
    renderContentToolbar();
  }
}

// Load every page_backgrounds row so the two level pages paint saved
// backgrounds. Mirrors hydrateContent: fetch-all into the cache, then
// repaint whichever screen is showing.
async function hydrateBackgrounds() {
  // "settled" = the fetch attempt finished (success OR failure) — tests wait
  // on it to seed the cache without racing the hydrate repaint. "ready"
  // (success only) stays the editor's save-safety gate.
  if (!sb) {
    window.craBg.settled = true;
    return;
  }
  const { data, error } = await sb.from("page_backgrounds").select("*");
  window.craBg.settled = true;
  if (error || !data) return;
  knownLevelRows(data).forEach((row) => {
    bgCache[bgKey(row.level, row.page, row.month)] = row.data || {};
  });
  window.craBg.ready = true;
  // Never repaint over an in-progress edit session (would wipe the canvas).
  if (document.body.classList.contains("bg-editing")) return;
  const active = Object.entries(screens).find(([, el]) =>
    el.classList.contains("screen-active"),
  );
  if (active) applyPageBackground(active[0]);
}

// Mutable working copy of a page's data (for editing/saving).
function pageEntry(level, month) {
  const key = pageKey(level, month);
  if (!contentCache[key])
    contentCache[key] = { videos: {}, covers: {}, labels: {} };
  if (!contentCache[key].videos) contentCache[key].videos = {};
  if (!contentCache[key].covers) contentCache[key].covers = {};
  if (!contentCache[key].labels) contentCache[key].labels = {};
  return contentCache[key];
}

// Upsert the whole row so videos, covers and labels never clobber each other.
// ⚠ Requires the content_pages.labels column (supabase/migration.sql ALTER).
async function savePage(level, month) {
  if (!sb) return { error: new Error("no client") };
  const entry = pageEntry(level, month);
  return sb.from("content_pages").upsert({
    level,
    month,
    videos: entry.videos,
    covers: entry.covers,
    labels: entry.labels,
  });
}

// The admin's two on/off switches (public site_settings, read with the
// signup flag in one request — loadSiteFlags): 자료실 (resource_board_enabled,
// default off — B12) and 교사 자료실 (teacher_resources_enabled, default on —
// T1). Only what the page shows; the server checks the same switches.
// #5 (2026-11-05): the board's Korean / Latin faces (board_font_ko /
// board_font_en) ride in the same request — only a value on BOARD_FONTS
// counts, anything else = the default (Pretendard). D77 (2026-11-06):
// 나눔스퀘어라운드 took 나눔고딕's place, so an old 'nanum-gothic' = Pretendard.
const BOARD_FONTS = ["pretendard", "nanum-square-round"];
const siteFlags = {
  board: false,
  teacherRes: true,
  fontKo: "pretendard",
  fontEn: "pretendard",
};
function boardFontOf(value) {
  return BOARD_FONTS.includes(value) ? value : "pretendard";
}

// Teacher resources (교사 자료실) are for admins and LMS branch (1) / teacher
// (2) accounts — never students (3) or visitors — while the admin's switch
// is on (T2: off = no button for anyone, #resources/<level> → the month
// page). This only decides what the page shows; the server checks again on
// every list / download (teacher_resources_allowed, the storage.objects
// policy).
function canSeeTeacherResources() {
  return (
    siteFlags.teacherRes &&
    (isAdmin || (state.lms != null && [1, 2].includes(state.lms.role)))
  );
}

// 자료실 (resource-board.js): the header's Teacher button — the top admin and
// LMS branch / teacher accounts, while the board is on (H1, B2, B12).
function canSeeBoard() {
  return (
    siteFlags.board &&
    (isAdmin || (state.lms != null && [1, 2].includes(Number(state.lms.role))))
  );
}

// The admin menu shows only the views the caller may open (setAdminView
// refuses the others anyway). Nobody signed in cannot open the admin screen
// at all (openAdmin), so the full menu is left as it is then.
function applyAdminMenu() {
  if (!adminRole()) return;
  const allowed = adminViewsAllowed();
  document.querySelectorAll(".admin-menu-btn").forEach((btn) => {
    btn.hidden = !allowed.includes(btn.dataset.adminView);
  });
}

function updateAdminUI() {
  // signed-in = admin OR an LMS member. The header button opens the admin
  // screen for the top admin ("Admin"), a branch account ("My Branch") and a
  // teacher ("My Class") — decision D8 / Phase 3.3; students get Log out only.
  // Login hides when signed in (CSS keys off body.signed-in). Every login /
  // logout / restore passes through here, so the 레벨별 자료실 button flips
  // without a reload.
  const signedIn = isAdmin || state.lms != null;
  const role = adminRole();
  document.body.classList.toggle("is-admin", isAdmin);
  document.body.classList.toggle("signed-in", signedIn);
  document.body.classList.toggle("can-teacher-res", canSeeTeacherResources());
  const boardBtn = document.querySelector("#teacherBoardBtn");
  if (boardBtn) boardBtn.hidden = !canSeeBoard();
  if (adminNavBtn) {
    adminNavBtn.hidden = !role;
    const label = ADMIN_BUTTON_LABELS[role] || ADMIN_BUTTON_LABELS.admin;
    const text = adminNavBtn.querySelector(".action-label");
    if (text) text.textContent = label;
    adminNavBtn.setAttribute(
      "aria-label",
      label === ADMIN_BUTTON_LABELS.admin ? "Admin page" : label,
    );
  }
  if (logoutBtn) logoutBtn.hidden = !signedIn;
  renderAdminWho();
  applyAdminMenu();
}

// D92: the teacher's classes for the admin top bar — the names of the active
// classes it teaches (lms_managed_class_ids), by name; null = not known yet.
// Read only when a teacher opens the admin screen (and taken from
// lms-admin.js loadLmsData, which reads the same two lists); emptied on every
// login / logout so another account never sees them. `seq` drops answers
// that come back after such a change. (adminOrg itself is declared above
// saveLmsSession, which empties it.)
function resetAdminOrg() {
  adminOrg.classes = null;
  adminOrg.loading = false;
  adminOrg.seq += 1;
}
// A read of the classes starts: its `seq`, given back to adminOrgEnd.
function adminOrgBegin() {
  adminOrg.loading = true;
  return adminOrg.seq;
}
// `rows` = the classes the caller can read, `managedIds` = the ids it
// manages; both null when the read failed (the bar keeps the branch only).
function adminOrgEnd(seq, rows, managedIds) {
  if (seq !== adminOrg.seq) return; // another account since
  adminOrg.loading = false;
  if (rows && managedIds) {
    const managed = new Set(managedIds.map((id) => String(id)));
    adminOrg.classes = rows
      .filter((k) => k.active && managed.has(String(k.id)))
      .map((k) => String(k.name))
      .sort((a, b) => a.localeCompare(b, "ko"));
  }
  renderAdminWho();
}
async function loadAdminOrg() {
  if (adminRole() !== "teacher" || !sb) return;
  if (adminOrg.classes || adminOrg.loading) return;
  const seq = adminOrgBegin();
  try {
    const [classes, managed] = await Promise.all([
      sb.from("classes").select("id,name,active"),
      sb.rpc("lms_managed_class_ids"),
    ]);
    if (classes.error || managed.error) adminOrgEnd(seq, null, null);
    else adminOrgEnd(seq, classes.data || [], managed.data || []);
  } catch {
    adminOrgEnd(seq, null, null);
  }
}
// "새싹반" · "새싹반 외 2개" · "맡은 반 없음".
function adminOrgClassText(names) {
  if (!names.length) return "맡은 반 없음";
  if (names.length === 1) return names[0];
  return `${names[0]} 외 ${names.length - 1}개`;
}

// Admin top bar: who is signed in (3B-2b-2, D92). The top admin reads
// "최고관리자"; a branch account [<branch>] "지사"; a teacher
// [<branch> · <its classes>] "<name> · 선생님". [ ] = the affiliation box
// (on a phone the upper of two lines). Plain text only (textContent / title);
// a long box text is cut with "…", the role word always whole. Without a
// name the role word alone is shown (no "선생님 · 선생님"); a branch account
// without a branch name reads "지사 계정" as before.
function renderAdminWho() {
  const box = document.getElementById("adminWhoBox");
  const org = document.getElementById("adminWhoOrg");
  const who = document.getElementById("adminWho");
  const whoRole = document.getElementById("adminWhoRole");
  const role = adminRole();
  const lms = state.lms || {};
  const branch = role === "branch" || role === "teacher" ? lms.branch_name : "";
  let orgText = "";
  let orgTitle = "";
  let name = "";
  let roleWord = "";
  if (role === "admin") {
    roleWord = "최고관리자";
  } else if (role === "branch") {
    orgText = branch || "";
    roleWord = branch ? "지사" : "지사 계정";
  } else if (role === "teacher") {
    const classes = adminOrg.classes;
    const parts = [branch];
    if (classes) parts.push(adminOrgClassText(classes));
    orgText = parts.filter(Boolean).join(" · ");
    if (classes && classes.length > 1) orgTitle = classes.join(", ");
    name = lms.display_name || "";
    roleWord = "선생님";
  }
  if (org) {
    org.textContent = orgText;
    org.hidden = !orgText;
    if (orgTitle) org.title = orgTitle;
    else org.removeAttribute("title");
  }
  if (box) box.classList.toggle("has-org", Boolean(orgText));
  if (who) who.textContent = name || roleWord;
  if (whoRole) whoRole.textContent = name ? ` · ${roleWord}` : "";
}

// D50: the branch of the last LMS login on this device (its id and display
// name only). Later logins send it as p_branch_id, so the server compares
// only that branch's account — a same-ID account in another branch is never
// touched (its failure counter stays as it is). Kept on log out; the login
// card offers "Not <branch>?" to forget it. No automatic retry without it.
const LMS_BRANCH_KEY = "cra_lms_branch";
const loginBranchRemembered = document.querySelector("#loginBranchRemembered");
const loginBranchName = document.querySelector("#loginBranchName");
const loginBranchForget = document.querySelector("#loginBranchForget");
function rememberedBranch() {
  try {
    const value = JSON.parse(
      window.localStorage.getItem(LMS_BRANCH_KEY) || "null",
    );
    if (
      value &&
      typeof value.branch_id === "string" &&
      value.branch_id &&
      typeof value.branch_name === "string"
    ) {
      return value;
    }
  } catch {
    /* junk in storage = nothing remembered */
  }
  return null;
}
function rememberBranch(branchId, branchName) {
  try {
    window.localStorage.setItem(
      LMS_BRANCH_KEY,
      JSON.stringify({ branch_id: branchId, branch_name: branchName }),
    );
  } catch {
    /* private mode: nothing remembered */
  }
}
function showRememberedBranch() {
  if (!loginBranchRemembered) return;
  const remembered = rememberedBranch();
  loginBranchRemembered.hidden = !remembered;
  if (!remembered) return;
  if (loginBranchName) loginBranchName.textContent = remembered.branch_name;
  if (loginBranchForget) {
    loginBranchForget.textContent = `Not ${remembered.branch_name}?`;
  }
}
if (loginBranchForget) {
  loginBranchForget.addEventListener("click", () => {
    try {
      window.localStorage.removeItem(LMS_BRANCH_KEY);
    } catch {
      /* ignore */
    }
    showRememberedBranch();
    if (loginId) loginId.focus();
  });
}
showRememberedBranch();

async function refreshAdminStatus() {
  if (!sb) {
    isAdmin = false;
    updateAdminUI();
    return;
  }
  const {
    data: { session },
  } = await sb.auth.getSession();
  if (!session) {
    isAdmin = false;
  } else {
    const { data, error } = await sb.rpc("is_admin");
    isAdmin = !error && data === true;
  }
  updateAdminUI();
}

function setLoginError(text) {
  if (!loginError) return;
  loginError.textContent = text || "";
  loginError.hidden = !text;
}

// lms_login can answer "choose" (the same ID + password in several branches).
// The branch buttons then wait under the form; the password waits in memory
// only and is dropped when the form changes, a branch is picked or the login
// screen is left.
const loginBranchChoice = document.querySelector("#loginBranchChoice");
const loginBranchList = document.querySelector("#loginBranchList");
let pendingLogin = null; // { id, pw } while the branch buttons are shown
let loginSeq = 0; // bumped by every form edit / screen change: older answers are dropped
let loginBusy = false; // one lms_login at a time (double click, second branch tap)

function hideBranchChoice() {
  pendingLogin = null;
  if (loginBranchList) loginBranchList.replaceChildren();
  if (loginBranchChoice) loginBranchChoice.hidden = true;
}

// The form changed or the screen was left: forget the pending choice and make
// any answer still in flight stale.
function dropPendingLogin() {
  loginSeq += 1;
  hideBranchChoice();
}

function showBranchChoice(branches) {
  if (!loginBranchChoice || !loginBranchList) return;
  loginBranchList.replaceChildren(
    ...branches.map((branch) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "login-branch";
      button.textContent = branch.branch_name;
      button.dataset.branchId = branch.branch_id;
      return button;
    }),
  );
  loginBranchChoice.hidden = false;
}

function lockedMessage(seconds) {
  const minutes = Math.max(1, Math.ceil((Number(seconds) || 0) / 60));
  const unit = minutes === 1 ? "minute" : "minutes";
  return `Too many tries. Please try again in ${minutes} ${unit}.`;
}

// One lms_login round trip. Answers: ok · choose · invalid · locked (never an
// exception — see supabase/migration.sql). An RPC error (network, or the SQL
// not run yet) gets the generic message.
async function lmsLogin(id, pw, branchId) {
  if (loginBusy) return;
  const args = { p_login_id: id, p_password: pw };
  if (branchId) args.p_branch_id = branchId;
  const seq = ++loginSeq;
  loginBusy = true;
  let answer;
  try {
    answer = await sb.rpc("lms_login", args);
  } finally {
    loginBusy = false;
  }
  if (seq !== loginSeq) return; // the form changed or the screen was left meanwhile
  const { data, error } = answer;
  if (error || !data || !data.status) {
    hideBranchChoice();
    setLoginError("Login is not available right now.");
    return;
  }
  if (data.status === "choose" && Array.isArray(data.branches)) {
    pendingLogin = { id, pw };
    showBranchChoice(data.branches);
    return;
  }
  hideBranchChoice();
  if (data.status === "locked") {
    setLoginError(lockedMessage(data.retry_after_sec));
    return;
  }
  if (data.status !== "ok" || !data.token) {
    setLoginError("Please check your ID and password.");
    return;
  }
  saveLmsSession(data.token, data);
  if (data.branch_id) {
    rememberBranch(String(data.branch_id), String(data.branch_name ?? ""));
  }
  updateAdminUI();
  if (loginPassword) loginPassword.value = "";
  setHash("home", { replace: true }); // the login page's entry (D88)
  showScreen("home");
}

if (loginBranchList) {
  loginBranchList.addEventListener("click", async (event) => {
    const button = event.target.closest("button.login-branch");
    if (!button || !pendingLogin || !sb || loginBusy) return;
    const { id, pw } = pendingLogin;
    setLoginError("");
    await lmsLogin(id, pw, button.dataset.branchId);
  });
}
[loginId, loginPassword].forEach((input) => {
  if (input) input.addEventListener("input", dropPendingLogin);
});
// Leaving the login screen (showScreen sets body[data-screen]) drops it too,
// and empties the password box — a shared classroom tablet must not keep it.
new window.MutationObserver(() => {
  if (document.body.dataset.screen === "login") {
    showRememberedBranch();
    return;
  }
  dropPendingLogin();
  if (loginPassword) loginPassword.value = "";
}).observe(document.body, {
  attributes: true,
  attributeFilter: ["data-screen"],
});

if (loginForm) {
  loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (loginBusy) return; // an LMS login is already on its way
    setLoginError("");
    const id = loginId ? loginId.value.trim() : "";
    const pw = loginPassword ? loginPassword.value : "";
    if (!id || !pw) {
      setLoginError("Enter your ID and password.");
      return;
    }
    if (!sb) {
      setLoginError("Login is not available right now.");
      return;
    }

    // Admins log in with an email; members with a plain ID. Branch on "@".
    if (id.includes("@")) {
      const { error } = await sb.auth.signInWithPassword({
        email: id,
        password: pw,
      });
      if (error) {
        setLoginError("Login failed. Check your ID and password.");
        return;
      }
      // An admin session supersedes an LMS one: end that one on the server
      // too (the call needs its header, so before it is dropped here).
      if (lmsToken) await sb.rpc("lms_logout");
      clearLmsSession();
      await refreshAdminStatus();
      if (loginPassword) loginPassword.value = "";
      if (isAdmin) {
        openAdmin();
      } else {
        setHash("home", { replace: true }); // the login page's entry (D88)
        showScreen("home");
      }
      return;
    }

    // LMS member: the server normalizes the ID (Korean allowed) and finds the
    // branch itself, so there is no client-side format rule here. A branch
    // remembered on this device is sent along (D50).
    dropPendingLogin();
    const remembered = rememberedBranch();
    await lmsLogin(id, pw, remembered ? remembered.branch_id : undefined);
  });
}

// Log out — the site header's button and the admin top bar's do the same.
let loggingOut = false; // this tab's own Log out — not "the login ended"
async function logOut() {
  activityClose(); // D90: a window left open saves while the token still works
  loggingOut = true;
  try {
    // LMS first (needs the header; the token dies server-side), then Auth.
    if (sb && lmsToken) await sb.rpc("lms_logout");
    if (sb) await sb.auth.signOut();
  } finally {
    loggingOut = false;
  }
  isAdmin = false;
  clearLmsSession();
  updateAdminUI();
  closeAdminWindows(); // one may be open — the keyboard reaches Log out (D89)
  // D91: nothing of this account's 학생 활동 stays for the next one
  if (window.craActivity) window.craActivity.reset();
  setHash("home");
  showScreen("home");
}
if (logoutBtn) logoutBtn.addEventListener("click", logOut);

/* ---- The login ended while the admin screen is open (2차-2 §5) ----------
   #1's cause (2026-11-05): Log out in another tab of this browser, or an
   expired session whose refresh failed, left this tab's admin screen up
   while every save went out without rights. Supabase tells every tab
   (onAuthStateChange SIGNED_OUT — another tab's Log out arrives through its
   broadcast); an LMS account (branch / teacher admin menus) lives in the
   cra_lms entry, which another tab's Log out removes (the storage event —
   an LMS session that only expires on the server is not seen here: its
   next call fails as before). The admin screen stays as it was (nothing
   typed vanishes) but is locked (inert, so no save can be pressed) under a
   window whose one button goes to the login page. Board uploads not yet
   registered may stay in Storage (no login to delete them) — NOTES. */
const loginEndedModal = document.querySelector("#loginEndedModal");
const loginEndedGo = document.querySelector("#loginEndedGo");

function showLoginEnded() {
  if (!loginEndedModal || !loginEndedModal.hidden) return;
  if (document.body.dataset.screen !== "admin") return;
  const screen = document.querySelector("#adminScreen");
  if (screen) screen.inert = true;
  loginEndedModal.hidden = false;
  if (loginEndedGo) loginEndedGo.focus();
}

if (loginEndedGo) {
  loginEndedGo.addEventListener("click", () => {
    loginEndedModal.hidden = true;
    const screen = document.querySelector("#adminScreen");
    if (screen) screen.inert = false;
    if (window.craBoardAdmin) window.craBoardAdmin.drop();
    closeAdminWindows(); // left open under this window (D89)
    if (window.craActivity) window.craActivity.reset(); // D91, as Log out
    isAdmin = false;
    clearLmsSession();
    updateAdminUI();
    setHash("login");
    showScreen("login");
  });
}

if (sb) {
  sb.auth.onAuthStateChange((event) => {
    if (event === "SIGNED_OUT" && !loggingOut && isAdmin) showLoginEnded();
  });
}
window.addEventListener("storage", (event) => {
  if (event.key === LMS_KEY && !event.newValue && state.lms && !isAdmin) {
    showLoginEnded();
  }
});

function populateAdminSelectors() {
  if (adminLevelSelect && !adminLevelSelect.options.length) {
    levels.forEach((lvl) => {
      const opt = document.createElement("option");
      opt.value = lvl;
      opt.textContent = levelLabel(lvl);
      adminLevelSelect.append(opt);
    });
  }
  if (adminMonthSelect && !adminMonthSelect.options.length) {
    months.forEach((m) => {
      const opt = document.createElement("option");
      opt.value = m;
      opt.textContent = m;
      adminMonthSelect.append(opt);
    });
  }
  if (adminLevelSelect) adminLevelSelect.value = adminState.level;
  if (adminMonthSelect) adminMonthSelect.value = adminState.month;
}

/* ---- Admin addresses (D87, 2026-11-09) ----------------------------------
   One address per admin view — #admin/<view> (the adminViewTitles keys) —
   and for the 교사자료실 editor #admin/board/new and #admin/board/edit/<id>,
   for one student's activity #admin/activity/<member_id> (D91).
   Entering the admin ([Admin] / [My Branch] / [My Class], or an admin
   login) and choosing another menu each leave a history entry
   (pushState: no hashchange, so this page does not react to its own moves).
   Back / Forward / a typed address reach adminFollowRoute through the one
   hashchange listener (resource-board.js), after the open editor has had
   its say (F3). The old #admin, an unknown view or a view outside the
   account's list is rewritten (no new entry) to the account's default
   view; no sign-in → the login page (a student → home) and nothing of the
   admin is drawn. Nothing moves before the load-time sign-in check is done,
   nor while the login-ended window (§5) is up. */
const ADMIN_POST_ID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
let adminRoutesReady = false; // set once the load-time sign-in is known

function adminDefaultView() {
  return adminRole() === "admin" ? "content" : "members";
}

// "#admin/board/edit/<id>" → { view: "board", editor: "<id>" };
// "#admin/activity/<id>" → { view: "activity", student: "<id>" }; "#admin" →
// { view: null, editor: null }; not an admin address → null.
function adminRouteOf(hash) {
  const match = /^#admin(?:\/(.*))?$/.exec(hash || "");
  if (!match) return null;
  const parts = (match[1] || "").split("/");
  const view = Object.keys(adminViewTitles).includes(parts[0])
    ? parts[0]
    : null;
  let editor = null;
  let student = null;
  if (view === "board" && parts.length === 2 && parts[1] === "new") {
    editor = "new";
  } else if (
    view === "board" &&
    parts.length === 3 &&
    parts[1] === "edit" &&
    ADMIN_POST_ID_RE.test(parts[2])
  ) {
    editor = parts[2].toLowerCase();
  } else if (
    view === "activity" &&
    parts.length === 2 &&
    ADMIN_POST_ID_RE.test(parts[1])
  ) {
    student = parts[1].toLowerCase();
  }
  return { view, editor, student };
}

function adminHash(view, editor = null, student = null) {
  if (student) return `#admin/${view}/${student}`;
  if (editor === "new") return `#admin/${view}/new`;
  if (editor) return `#admin/${view}/edit/${editor}`;
  return `#admin/${view}`;
}

function adminAddress(hash) {
  return `${window.location.pathname}${window.location.search}${hash}`;
}

// A new history entry for an admin address (none when it is already there).
function adminPush(hash) {
  if (window.location.hash === hash) return;
  window.history.pushState(null, "", adminAddress(hash));
}

// The login-ended window (§5) is up: addresses move nothing.
function adminFrozen() {
  return Boolean(loginEndedModal) && !loginEndedModal.hidden;
}

/* ---- The admin's small windows and the address (D89, 2026-11-10) --------
   The content slot editor (below) and the member editor (lms-admin.js adds
   its own closer) sit over the admin screen. When Back / Forward / a typed
   address moves the page (resource-board.js rbFollowHash — after the
   login-ended window and the editors have had their say), they close the
   way Esc closes them: what was typed is dropped, no question, and opening
   one adds no history entry. Then the screen follows the address as before
   (D87 · D88). Log out and [로그인 화면으로] close them too. The phone's ☰
   admin menu closes as well (a menu choice already closes it). */
const adminWindowClosers = [];

function closeAdminWindows() {
  adminWindowClosers.forEach((close) => close());
  setAdminMenuOpen(false);
}

// Show what the current admin address says. `reopen` (the load) draws the
// whole admin screen again even if it is already up.
function adminFollowRoute({ reopen = false } = {}) {
  if (!adminRoutesReady || adminFrozen()) return;
  const role = adminRole();
  if (!role) {
    // no admin rights: the login page (a signed-in student: home), the
    // address rewritten — the admin screen is never drawn
    window.history.replaceState(
      null,
      "",
      adminAddress(state.lms ? "" : "#login"),
    );
    showScreen(state.lms ? "home" : "login");
    return;
  }
  const route = adminRouteOf(window.location.hash) || {
    view: null,
    editor: null,
    student: null,
  };
  let { view, editor, student } = route;
  if (!view || !adminViewsAllowed().includes(view)) {
    view = adminDefaultView();
    editor = null;
    student = null;
  }
  const target = adminHash(view, editor, student);
  if (window.location.hash !== target) {
    window.history.replaceState(null, "", adminAddress(target));
  }
  const opening = reopen || document.body.dataset.screen !== "admin";
  if (opening) {
    applyAdminMenu();
    if (role === "admin") {
      populateAdminSelectors();
      renderAdminBoard();
      refreshSignupUI();
    }
  }
  // 학생 활동 (D91): the list or one student — said before the view opens
  // (its opener shows it), or shown now when the view is already up
  const activity = view === "activity" ? window.craActivity : null;
  if (activity) activity.want(student);
  if (opening || adminCurrentView !== view) setAdminView(view);
  else if (activity) activity.open();
  // D92: a teacher's classes for the top bar — skipped when known or when
  // the view just opened is reading them already (loadLmsData)
  if (opening) loadAdminOrg();
  if (opening) showScreen("admin");
  if (view === "board" && window.craBoardAdmin) {
    window.craBoardAdmin.follow(editor);
  }
}

// The admin screen for the top admin, a branch account or a teacher (each
// sees only its views — ADMIN_VIEWS). A visitor goes to the login page, a
// signed-in student to the home page. Entering = a new history entry for
// the account's default view (D87); setAdminView refuses any view outside
// the caller's list.
function openAdmin() {
  const role = adminRole();
  if (!role) {
    if (state.lms) {
      setHash("home", { replace: true }); // a bounce, as before (D88)
      showScreen("home");
    } else {
      setHash("login");
      showScreen("login");
    }
    return;
  }
  adminPush(adminHash(adminDefaultView()));
  adminFollowRoute();
}

if (adminNavBtn) adminNavBtn.addEventListener("click", openAdmin);

/* ---- Admin section tabs ------------------------------------------------ */
// In-page tabs (no separate hash route): the top menu toggles which admin
// panel is visible. The member / class / branch panels are built by
// lms-admin.js, which registers a loader per view in adminViewOpeners (run
// each time that view opens); the banner panel by hero-banner.js.
const adminTitle = document.querySelector("#adminTitle");
const adminMenuButtons = document.querySelectorAll(".admin-menu-btn");
const adminViews = {
  content: document.querySelector("#adminViewContent"),
  members: document.querySelector("#adminViewMembers"),
  classes: document.querySelector("#adminViewClasses"),
  branches: document.querySelector("#adminViewBranches"),
  bulk: document.querySelector("#adminViewBulk"),
  banner: document.querySelector("#adminViewBanner"),
  board: document.querySelector("#adminViewBoard"),
  activity: document.querySelector("#adminViewActivity"),
};
const adminViewTitles = {
  content: "콘텐츠 관리",
  members: "회원 관리",
  classes: "반 관리",
  branches: "지사 관리",
  bulk: "일괄 등록",
  banner: "배너 관리",
  board: "교사자료실",
  activity: "학생 활동",
};
const adminViewOpeners = {};
// List screens: the title row's 새로 추가 opens / closes this box.
const adminAddBoxes = {
  members: document.querySelector("#lmsMemberAddBox"),
  classes: document.querySelector("#lmsClassAddBox"),
  branches: document.querySelector("#lmsBranchAddBox"),
};
const adminAddNew = document.querySelector("#adminAddNew");
let adminCurrentView = null;

function setAddBoxOpen(view, open) {
  const box = adminAddBoxes[view];
  if (!box) return;
  box.hidden = !open;
  if (adminAddNew) adminAddNew.setAttribute("aria-expanded", String(open));
}

// Returns false (and changes nothing) for a view the caller may not open.
function setAdminView(view) {
  if (!adminViewsAllowed().includes(view)) return false;
  Object.entries(adminViews).forEach(([name, el]) => {
    if (el) el.hidden = name !== view;
  });
  adminMenuButtons.forEach((btn) => {
    const current = btn.dataset.adminView === view;
    btn.classList.toggle("active", current);
    if (current) btn.setAttribute("aria-current", "page");
    else btn.removeAttribute("aria-current");
  });
  if (adminTitle && adminViewTitles[view]) {
    adminTitle.textContent = adminViewTitles[view];
  }
  if (view !== adminCurrentView) {
    Object.keys(adminAddBoxes).forEach((name) => setAddBoxOpen(name, false));
  }
  adminCurrentView = view;
  // The 자료실 view's "+ 새 글 쓰기" sits in the shared title row; CSS shows
  // it only while this says "board" (resource-board-admin.js).
  document.body.dataset.adminView = view;
  if (adminAddNew) adminAddNew.hidden = !adminAddBoxes[view];
  if (adminViewOpeners[view]) adminViewOpeners[view]();
  return true;
}

// A menu choice = a new history entry #admin/<view> (D87; the same menu
// again opens it again without one).
adminMenuButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    const view = btn.dataset.adminView;
    if (setAdminView(view)) adminPush(adminHash(view));
    setAdminMenuOpen(false);
  });
});

if (adminAddNew) {
  adminAddNew.addEventListener("click", () => {
    const box = adminAddBoxes[adminCurrentView];
    if (!box) return;
    setAddBoxOpen(adminCurrentView, box.hidden);
    if (!box.hidden) {
      const first = [...box.querySelectorAll("input, select")].find(
        (el) => !el.hidden,
      );
      if (first) first.focus();
    }
  });
}

// Admin top bar + phone menu.
const adminMenuToggle = document.querySelector("#adminMenuToggle");
if (adminMenuToggle) {
  adminMenuToggle.addEventListener("click", () => {
    const root = document.getElementById("admRoot");
    setAdminMenuOpen(!(root && root.classList.contains("is-menu-open")));
  });
}
const adminBackdrop = document.querySelector("#adminBackdrop");
if (adminBackdrop) {
  adminBackdrop.addEventListener("click", () => setAdminMenuOpen(false));
}
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") setAdminMenuOpen(false);
});
const adminSiteBtn = document.querySelector("#adminSiteBtn");
if (adminSiteBtn) {
  adminSiteBtn.addEventListener("click", () => {
    setHash("home");
    showScreen("home");
  });
}
const adminLogoutBtn = document.querySelector("#adminLogoutBtn");
if (adminLogoutBtn) adminLogoutBtn.addEventListener("click", logOut);

/* ---- Signup visibility (placeholder) ---------------------------------- */

// Read the public site_settings flags in ONE request: the signup toggle and
// the optional extra game hosts (`game_hosts`: ["host", ...]), which merge
// into GAME_HOSTS (video-source.js) so a new game provider can be enabled
// without a deploy. No admin UI for game_hosts yet — set it in the SQL Editor.
const GAME_HOSTS_KEY = "game_hosts";
// The same request also brings the 자료실 / 교사 자료실 switches (siteFlags):
// only `false` turns teacher resources off and only `true` turns the board
// on — a missing or odd value keeps the default (= the server's site_flag).
async function getSignupVisible() {
  if (!sb) return false;
  const { data, error } = await sb
    .from("site_settings")
    .select("key,value")
    .in("key", [
      "signup_visible",
      GAME_HOSTS_KEY,
      "resource_board_enabled",
      "teacher_resources_enabled",
      "board_font_ko",
      "board_font_en",
    ]);
  if (error || !data) return false;
  const byKey = Object.fromEntries(data.map((row) => [row.key, row.value]));
  setExtraGameHosts(byKey[GAME_HOSTS_KEY]);
  siteFlags.board = byKey.resource_board_enabled === true;
  siteFlags.teacherRes = byKey.teacher_resources_enabled !== false;
  siteFlags.fontKo = boardFontOf(byKey.board_font_ko);
  siteFlags.fontEn = boardFontOf(byKey.board_font_en);
  return byKey.signup_visible === true;
}

// Sync both the login-page entry point and the admin toggle to the flag.
async function refreshSignupUI() {
  const visible = await getSignupVisible();
  if (loginSignup) loginSignup.hidden = !visible;
  if (signupToggle) signupToggle.checked = visible;
  updateAdminUI(); // the switches may have changed what the header shows
}

if (signupToggle) {
  // Its status line is the members view's (the toggle sits in that view).
  const signupStatus = document.querySelector("#lmsMemberStatus");
  const say = (text) => {
    if (signupStatus) signupStatus.textContent = text;
  };
  signupToggle.addEventListener("change", async () => {
    if (!sb || !isAdmin) return;
    const next = signupToggle.checked;
    const { error } = await sb
      .from("site_settings")
      .upsert({ key: "signup_visible", value: next });
    if (error) {
      signupToggle.checked = !next;
      say("회원가입 표시 설정을 변경할 수 없습니다.");
      return;
    }
    if (loginSignup) loginSignup.hidden = !next;
    say(`회원가입 폼이 ${next ? "표시" : "숨김"} 상태입니다.`);
  });
}

// Placeholder: accounts are created by admins, so signup just guides the
// student to ask their teacher (no account is created here).
if (signupForm) {
  signupForm.addEventListener("submit", (event) => {
    event.preventDefault();
    if (signupNote) {
      signupNote.textContent =
        "Please ask your teacher to create your account.";
      signupNote.hidden = false;
    }
  });
}

if (adminLevelSelect) {
  adminLevelSelect.addEventListener("change", () => {
    adminState.level = adminLevelSelect.value;
    renderAdminBoard();
  });
}
if (adminMonthSelect) {
  adminMonthSelect.addEventListener("change", () => {
    adminState.month = adminMonthSelect.value;
    renderAdminBoard();
  });
}

// One editable slot button reflecting its current URL.
function adminSlotButton(slot) {
  const url = getVideoUrl(adminState.level, adminState.month, slot);
  const button = document.createElement("button");
  button.type = "button";
  button.className = "admin-slot";
  button.dataset.slot = slot;
  button.dataset.filled = String(Boolean(url));
  const name = document.createElement("span");
  name.className = "admin-slot-name";
  name.textContent = slotLabel(slot, adminState.level, adminState.month);
  const value = document.createElement("span");
  value.className = "admin-slot-url";
  value.textContent = url || "미설정";
  button.append(name, value);
  button.addEventListener("click", () => openSlotEditor(slot));
  return button;
}

// One editable cover: the dropzone card showing the current cover, and its
// notes on a line of their own under it (3B-2b-2: never over the picture).
function adminCoverCard(book) {
  const url = getCover(adminState.level, adminState.month, book);
  const cell = document.createElement("div");
  cell.className = "admin-cover-cell";
  const card = document.createElement("div");
  card.className = "admin-cover";
  card.dataset.book = book;
  if (url) {
    card.classList.add("has-cover");
    // An <img> (not a background): a desktop crops it to the card as before,
    // a phone shows the whole cover at its own shape (styles.css).
    const art = document.createElement("img");
    art.className = "admin-cover-img";
    art.src = url;
    art.alt = "";
    art.draggable = false;
    card.append(art);
  }
  const notes = document.createElement("div");
  notes.className = "admin-cover-notes";
  const label = document.createElement("span");
  label.className = "admin-cover-label";
  label.textContent = book === "book-1" ? "표지 1" : "표지 2";
  const hint = document.createElement("span");
  hint.className = "admin-cover-hint";
  hint.textContent = url
    ? "끌어다 놓거나 클릭해 교체"
    : "이미지를 끌어다 놓거나 클릭";
  // The student QR page shows a committed copy of this cover, not Storage
  // (decision D4): after a change, run the sync script and deploy.
  const sync = document.createElement("span");
  sync.className = "admin-cover-sync";
  sync.textContent = "학생 QR 페이지 반영: npm run covers:sync 후 배포";
  notes.append(label, hint, sync);
  cell.append(card, notes);
  wireCoverCard(card, book);
  return cell;
}

function renderAdminBoard() {
  if (!adminBoard) return;
  setAdminStatus("");
  if (adminLevelSelect) adminLevelSelect.value = adminState.level;
  if (adminMonthSelect) adminMonthSelect.value = adminState.month;
  adminBoard.innerHTML = "";

  // Top row mirrors the user toolbar exactly (same slots, same order, same
  // level-aware labels) — one column per toolbar button.
  const songs = document.createElement("div");
  songs.className = "admin-songs";
  const toolbar = toolbarButtons(adminState.level);
  songs.style.gridTemplateColumns = `repeat(${toolbar.length}, 1fr)`;
  toolbar.forEach((item) => songs.append(adminSlotButton(item.slot)));
  adminBoard.append(songs);

  const grid = document.createElement("div");
  grid.className = "admin-grid";

  // Beginner mirrors the public page: a single cover (book-1) centered next to
  // all four weeks, instead of one cover per two-week book block. Slot keys are
  // w1..w4 (independent of the cover), so the four weeks of editors are kept.
  const singleCover = adminState.level === "beginner";
  const books = singleCover ? [1] : [1, 2];
  let weekNumber = 0;
  books.forEach((book) => {
    const bookBlock = document.createElement("div");
    bookBlock.className = singleCover
      ? "admin-book admin-book--single"
      : "admin-book";
    bookBlock.append(adminCoverCard(`book-${book}`));

    const weeks = document.createElement("div");
    weeks.className = "admin-weeks";
    const weekCount = singleCover ? 4 : 2;
    for (let w = 0; w < weekCount; w += 1) {
      weekNumber += 1;
      const row = document.createElement("div");
      row.className = "admin-week-row";
      const label = document.createElement("span");
      label.className = "admin-week-label";
      label.textContent = `${weekNumber} week`;
      row.append(label);
      weekdays.forEach((day) => {
        row.append(adminSlotButton(`w${weekNumber}-${day}`));
      });
      weeks.append(row);
    }
    bookBlock.append(weeks);
    grid.append(bookBlock);
  });
  adminBoard.append(grid);
}

// --- Slot URL editor modal ---
let editingSlot = null;

function openSlotEditor(slot) {
  editingSlot = slot;
  const url = getVideoUrl(adminState.level, adminState.month, slot);
  if (adminSlotTitle)
    adminSlotTitle.textContent = slotLabel(
      slot,
      adminState.level,
      adminState.month,
    );
  if (adminSlotSub)
    adminSlotSub.textContent = `${levelLabel(adminState.level)} · ${adminState.month}`;
  // Game slots (I Sit Game / I Like School Game / Beginner's Game) open their
  // URL in the game modal, not the video player — say so in the editor.
  const item = toolbarButtons(adminState.level).find((b) => b.slot === slot);
  const isGame = Boolean(item && item.kind === "game");
  const label = document.querySelector("#adminSlotLabel");
  if (label)
    label.textContent = isGame
      ? "게임 URL (사용자 화면에서 모달창으로 열림)"
      : "영상 URL (Vimeo · YouTube · Bunny) 또는 게임 URL"; // D95-2: + Bunny
  if (adminSlotInput)
    adminSlotInput.placeholder = isGame
      ? "https://... (게임 페이지 주소)"
      : "vimeo.com/… · youtu.be/… · mediadelivery.net/…"; // fits the box
  if (adminSlotInput) adminSlotInput.value = url || "";
  // Toolbar slots get the name editor + per-field apply-to-level checkboxes;
  // weekday slots keep the URL-only modal. The name input holds only the
  // CUSTOM label (placeholder shows the default → empty = back to default).
  const isToolbar = Boolean(item);
  const entry = pageEntry(adminState.level, adminState.month);
  if (adminSlotNameLabel) adminSlotNameLabel.hidden = !isToolbar;
  if (adminSlotNameInput) {
    adminSlotNameInput.hidden = !isToolbar;
    adminSlotNameInput.value = (isToolbar && entry.labels[slot]) || "";
    adminSlotNameInput.placeholder = isToolbar ? `기본: ${item.label}` : "";
  }
  if (adminSlotNameAllRow) adminSlotNameAllRow.hidden = !isToolbar;
  if (adminSlotUrlAllRow) adminSlotUrlAllRow.hidden = !isToolbar;
  if (adminSlotNameAll) adminSlotNameAll.checked = false;
  if (adminSlotUrlAll) adminSlotUrlAll.checked = false;
  if (adminSlotModal) adminSlotModal.hidden = false;
  document.body.classList.add("admin-modal-open");
  if (adminSlotInput) adminSlotInput.focus();
}

function closeSlotEditor() {
  editingSlot = null;
  if (adminSlotModal) adminSlotModal.hidden = true;
  document.body.classList.remove("admin-modal-open");
}

// Save the modal's fields. Empty url/name = delete (name falls back to the
// TOOLBAR_BUTTONS default). Each apply-all flag propagates ONLY its own field
// to every month of the current level (one batch upsert; missing month rows
// are created). Weekday slots ignore name/apply-all (URL-only, as before).
async function commitSlot({ url, name, applyAllName, applyAllUrl }) {
  if (!editingSlot) return;
  const slot = editingSlot;
  const level = adminState.level;
  const isToolbar = toolbarButtons(level).some((b) => b.slot === slot);
  const applyName = isToolbar ? name : "";
  const allName = isToolbar && applyAllName;
  const allUrl = isToolbar && applyAllUrl;
  const setUrl = (entry) => {
    if (url) entry.videos[slot] = url;
    else delete entry.videos[slot];
  };
  const setName = (entry) => {
    if (applyName) entry.labels[slot] = applyName;
    else delete entry.labels[slot];
  };
  const current = pageEntry(level, adminState.month);
  setUrl(current);
  if (isToolbar) setName(current);
  setAdminStatus("저장 중…");
  let error;
  if (allName || allUrl) {
    const rows = months.map((m) => {
      const entry = pageEntry(level, m);
      if (allUrl) setUrl(entry);
      if (allName) setName(entry);
      return {
        level,
        month: m,
        videos: entry.videos,
        covers: entry.covers,
        labels: entry.labels,
      };
    });
    ({ error } = sb
      ? await sb.from("content_pages").upsert(rows)
      : { error: new Error("no client") });
  } else {
    ({ error } = await savePage(level, adminState.month));
  }
  if (error) {
    setAdminStatus("저장 실패.");
    return;
  }
  setAdminStatus("저장 완료.");
  closeSlotEditor();
  renderAdminBoard();
  // Admin mirrors the user screen — refresh an open content page's toolbar.
  renderContentToolbar();
}

if (adminSlotModal) {
  adminSlotModal.querySelectorAll("[data-admin-close]").forEach((el) => {
    el.addEventListener("click", closeSlotEditor);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !adminSlotModal.hidden) closeSlotEditor();
  });
  // the address moved, Log out, the login ended (D89 — closeAdminWindows)
  adminWindowClosers.push(() => {
    if (!adminSlotModal.hidden) closeSlotEditor();
  });
}
if (adminSlotSave) {
  adminSlotSave.addEventListener("click", () => {
    commitSlot({
      url: adminSlotInput ? adminSlotInput.value.trim() : "",
      name: adminSlotNameInput ? adminSlotNameInput.value.trim() : "",
      applyAllName: Boolean(adminSlotNameAll && adminSlotNameAll.checked),
      applyAllUrl: Boolean(adminSlotUrlAll && adminSlotUrlAll.checked),
    });
  });
}

// --- Cover upload (drag-drop / click) ---
function slugify(text) {
  return String(text)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-");
}

// Art used to reach Storage untouched: a 5 MB phone photo stayed 5 MB, and
// every visitor then paid for it on every view. Re-encode to WebP under a
// sensible ceiling before uploading. Every failure path returns the ORIGINAL
// file — no canvas, a decode error, or a result that is not actually smaller
// must never cost the admin their upload.
const IMG_MAX_EDGE = 1920; // full-bleed art: page backgrounds, hero banners
const COVER_MAX_EDGE = 800; // covers only ever paint as small cards
const IMG_QUALITY = 0.82;

function shrinkImage(file, maxEdge, quality) {
  return new Promise((resolve) => {
    if (!file || !String(file.type).startsWith("image/")) {
      resolve(file);
      return;
    }
    const url = window.URL.createObjectURL(file);
    const img = new window.Image();
    img.addEventListener("load", () => {
      window.URL.revokeObjectURL(url);
      try {
        const longest = Math.max(img.naturalWidth, img.naturalHeight);
        const scale = Math.min(1, maxEdge / longest);
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.naturalWidth * scale);
        canvas.height = Math.round(img.naturalHeight * scale);
        canvas
          .getContext("2d")
          .drawImage(img, 0, 0, canvas.width, canvas.height);
        canvas.toBlob(
          (blob) => {
            // Re-encoding a small PNG can grow it; keep whichever is smaller.
            if (!blob || blob.size >= file.size) {
              resolve(file);
              return;
            }
            const stem = file.name.replace(/.[^.]+$/, "");
            resolve(
              new window.File([blob], stem + ".webp", { type: "image/webp" }),
            );
          },
          "image/webp",
          quality,
        );
      } catch {
        resolve(file);
      }
    });
    img.addEventListener("error", () => {
      window.URL.revokeObjectURL(url);
      resolve(file);
    });
    img.src = url;
  });
}

// Shared with background-editor.js and hero-banner.js (both load after this).
window.craImg = { shrinkImage, MAX_EDGE: IMG_MAX_EDGE, QUALITY: IMG_QUALITY };

async function uploadCover(book, file) {
  if (!sb || !file) return;
  setAdminStatus("업로드 중…");
  const art = await shrinkImage(file, COVER_MAX_EDGE, IMG_QUALITY);
  // levels/<key>/… — NOT <key>/…: the old top-level folders (level-1 = old
  // Beginner) still hold the live covers content_pages.covers points at, and
  // a new Level 1 cover upserted to level-1/… would overwrite Beginner's.
  const path = `levels/${slugify(adminState.level)}/${slugify(adminState.month)}/${book}`;
  const { error: upErr } = await sb.storage
    .from("covers")
    .upload(path, art, { upsert: true, contentType: art.type });
  if (upErr) {
    setAdminStatus("업로드 실패.");
    return;
  }
  const { data } = sb.storage.from("covers").getPublicUrl(path);
  // Cache-bust so a replaced cover shows immediately everywhere.
  const url = `${data.publicUrl}?t=${Date.now()}`;
  const entry = pageEntry(adminState.level, adminState.month);
  entry.covers[book] = url;
  const { error: saveErr } = await savePage(adminState.level, adminState.month);
  if (saveErr) {
    setAdminStatus("저장 실패.");
    return;
  }
  setAdminStatus("표지 업데이트 완료.");
  renderAdminBoard();
}

function wireCoverCard(card, book) {
  card.addEventListener("click", () => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.addEventListener("change", () => {
      if (input.files && input.files[0]) uploadCover(book, input.files[0]);
    });
    input.click();
  });
  card.addEventListener("dragover", (event) => {
    event.preventDefault();
    card.classList.add("is-dragover");
  });
  card.addEventListener("dragleave", () =>
    card.classList.remove("is-dragover"),
  );
  card.addEventListener("drop", (event) => {
    event.preventDefault();
    card.classList.remove("is-dragover");
    const file =
      event.dataTransfer &&
      event.dataTransfer.files &&
      event.dataTransfer.files[0];
    if (file) uploadCover(book, file);
  });
}

renderMonths();
renderLessons();
renderLessonsV2();
renderCalendarV3();

// Level routes: #months/<level>, #resources/<level>,
// #content[-v2|-v3]/<level>/<month>. An old bookmark with an old level key
// (#months/Level%201 = Beginner) is rewritten in place to the new key —
// replaceState, so no extra history entry — and an unknown level opens the
// home page.
const LEVEL_VIEWS = [
  "months",
  "resources",
  "content",
  "content-v2",
  "content-v3",
];

// The user screen the address stands for: on a load (`load`), and when Back
// / Forward / a typed address reaches a user screen (D87 out of the admin,
// D88 everywhere — the same opening, so the address and the screen agree).
// #board… is the board's own (resource-board.js); #admin… waits for the
// sign-in below. Anything else (or nothing) = the home page — on a load it
// is already up.
function openHashScreen({ load = false } = {}) {
  const hashParts = window.location.hash.slice(1).split("/");
  const [view, , hashMonth] = hashParts;
  let hashLevel = null;
  if (LEVEL_VIEWS.includes(view)) {
    let raw = "";
    try {
      raw = decodeURIComponent(hashParts[1] || "");
    } catch {
      raw = "";
    }
    hashLevel = levelFromAny(raw);
    const base = window.location.pathname + window.location.search;
    if (!hashLevel) {
      history.replaceState(null, "", base);
    } else if (hashLevel !== raw) {
      hashParts[1] = hashLevel;
      history.replaceState(null, "", `${base}#${hashParts.join("/")}`);
    }
  }

  // #resources/<level> opens on the month page; teacher-resources.js moves
  // on to the resource page once the sign-in is known (craAuthReady) — or
  // puts #months/<level> in the address for anyone not allowed. No
  // forbidden screen shows even for a moment. Later (D87) the sign-in is
  // known: the same check right here (before that, Back / Forward is a load).
  if ((view === "months" || view === "resources") && hashLevel) {
    state.level = hashLevel;
    state.month = "";
    monthLevelTag.textContent = levelLabel(state.level);
    applyLevelTheme();
    showScreen("months");
    if (!load && adminRoutesReady && view === "resources") {
      if (canSeeTeacherResources() && window.craTeacherRes) {
        window.craTeacherRes.open(hashLevel);
      } else {
        history.replaceState(
          null,
          "",
          `${window.location.pathname}${window.location.search}#months/${hashLevel}`,
        );
      }
    }
    return;
  }

  if (view === "overview") {
    showScreen("overview");
    return;
  }

  if (view === "login") {
    showScreen("login");
    return;
  }

  if (view === "content" && hashLevel && hashMonth) {
    state.level = hashLevel;
    state.month = decodeURIComponent(hashMonth);
    monthLevelTag.textContent = levelLabel(state.level);
    updateContentMonthNumber();
    applyLevelTheme();
    showScreen("content");
    return;
  }

  if (view === "content-v2" && hashLevel && hashMonth) {
    state.level = hashLevel;
    state.month = decodeURIComponent(hashMonth);
    monthLevelTag.textContent = levelLabel(state.level);
    updateContentV2Header();
    applyLevelTheme();
    showScreen("contentV2");
    return;
  }

  if (view === "content-v3" && hashLevel && hashMonth) {
    state.level = hashLevel;
    state.month = decodeURIComponent(hashMonth);
    monthLevelTag.textContent = levelLabel(state.level);
    updateContentV3Header();
    renderCalendarV3();
    applyLevelTheme();
    showScreen("contentV3");
    return;
  }

  if (!load) {
    state.level = "";
    state.month = "";
    showScreen("home");
  }
}

openHashScreen({ load: true });

// Resolves once the load-time sign-in (admin or LMS) is known. Scripts loaded
// after this one (teacher-resources.js) wait on it rather than on timing.
let resolveAuthReady;
window.craAuthReady = new Promise((resolve) => {
  resolveAuthReady = resolve;
});

// Restore any admin session, load saved content from Supabase, then honor an
// #admin deep link (admins only — others are bounced to login).
(async () => {
  try {
    window.localStorage.removeItem(LEGACY_MEMBER_KEY); // pre-LMS: sign in again
  } catch {
    /* ignore */
  }
  // The public switches (자료실 / 교사 자료실, with the signup flag) load in
  // parallel with the sign-in check; deep links (#board, #resources/<level>)
  // wait for both through craAuthReady.
  const flagsLoad = refreshSignupUI();
  await refreshAdminStatus();
  if (!isAdmin) await restoreLmsSession(); // an admin session supersedes it
  await flagsLoad;
  updateAdminUI();
  adminRoutesReady = true; // admin addresses may move the screen from now on
  resolveAuthReady();
  await hydrateContent();
  await hydrateBackgrounds();
  if (adminRouteOf(window.location.hash)) {
    // A load or REFRESH on an admin address (D87: #admin/<view>, the
    // editor's, or the old #admin) restores the FULL admin view — board AND
    // member list — on that view; adminFollowRoute sends anyone without
    // rights to the login page (a student home) and rewrites a view the
    // account may not open to its default one.
    adminFollowRoute({ reopen: true });
  }
})();

// For resource-board.js's hashchange listener (the page's one) and tests.
window.craAdmin = {
  isRoute: (hash) => Boolean(adminRouteOf(hash)),
  follow: () => adminFollowRoute(),
  frozen: adminFrozen,
  closeWindows: closeAdminWindows, // D89
};

// Back / Forward / a typed address reached a user screen (D88 — the one
// hashchange listener calls it after the editors, the admin and the
// board): the windows on top close, then the address's screen opens the
// way a load opens it (rights included).
window.craSite = {
  follow: () => {
    closeSiteWindows();
    openHashScreen();
  },
};

// Bridge for background-editor.js (separate classic script) and Playwright.
window.craBg = {
  bgCache,
  bgKey,
  getBackgroundEntry,
  applyPageBackground,
  positionBgElFrame,
  layoutBgElement,
  bgElSteps,
  bgElSide,
  bgElFloor,
  bgElCentre,
  bgElDropAt,
  bgElKeepOnPage,
  syncBgPhoneFloor,
  styleBgBand,
  BG_BAND_TILE_HEIGHT,
  parseBgVideoUrl,
  buildBgVideoLayer,
  sizeBgVideoCover,
};

// Content bridge for Playwright (mirrors craBg). "settled" flips when the
// hydrateContent fetch attempt finishes — assigned here BEFORE the init IIFE's
// continuation runs (its first await yields past this synchronous tail).
// Video bridge for Playwright (mirrors craBg).
window.craVideo = { parseVideoSource, openVideoPlayer };

window.craContent = {
  contentCache,
  pageKey,
  renderContentToolbar,
  getSlotLabel,
  fitToolbarText,
  settled: false,
};
