/* ==== Home hero story scene — "펼쳐지는 이야기책" (D102 2026-12-06, D103, D103-2) ====
   Classic script loaded after hero-banner.js. Decorative: no input, no data.
   It reads the hero's geometry, body[data-screen] and the default slide's
   .is-active, and writes only inline styles + Web Animations on the scene,
   the four title words and the two app-download buttons.

   Source of truth = the approved prototype, 4th version (local only):
   docs/worker-briefs/2026-12-05-hero-proto/index-v4.html. SCENE_MODES,
   SCENE_TIME, SCENE_FLIGHTS and the motion in sceneBuild() / sceneGullFly()
   are its MODES, play(), FLIGHTS and gullLoop(), unchanged; the code around
   them only maps those 1351px (pc) / 390px (ph) numbers onto the live hero.
   Motion distances in px scale with the cast (x s).

   Where the cast stands (sceneLayout):
   - pc (>= 1024px): MODES.pc measured from the title's left edge (the
     section-inner content box), s = min(1, hero width / 1351). A
     character that would cover a title word or a button moves the cast right;
     if the cast then leaves the hero, it shrinks.
   - phone (<= 767): the same 8 pictures — the PC cast with its heights x
     castSize (0.66) and its gaps x castGap (0.58) — centred, x (hero width /
     390) at most SCENE_PHONE_MAX. The sun peeks over the Google Play button
     from behind it (never onto a title word: then it sits lower).
   - tablet (768-1023, D103-2): stacked like a phone (styles.css), the same
     cast and sun at a fixed x SCENE_TABLET_MAX. Its buttons keep their 160px,
     narrower than the scaled sun's place on them, so the sun keeps the
     prototype's margin to the button's right end instead.
   - Feet: the bottom of a character = the wave's top line at its feet + the
     depth there (pc: the prototype's own, clamped to 12-20px; ph: 14px x s),
     and never less than 4px under the curve anywhere along its feet. Phones
     and tablets stand on the round hill (.hero-wave-ph), PCs on the wave.
   - The seagull: a different flight every time (sceneGullNext), all of it on
     the scene clock, so a pause also holds the rest between two flights.

   When it plays:
   - Once per tab (sessionStorage, guarded): the first home view plays the
     whole intro; a later start (reload, or the home after a reload) begins at
     the end scene (SCENE_END). No storage = the intro every time.
   - The intro waits for its pictures + fonts, at most SCENE_WAIT_MS once the
     home is on screen; if they are late it is the end scene instead.
   - Stops (any one): document.hidden; body[data-screen] set and not "home";
     default slide not .is-active (a banner is showing). Pause = pause only
     RUNNING animations and play only those again (play() restarts a finished
     one) — the rule from hero-cast-v1:hero-cast.js.
   - Reduced motion is NOT a stop (10/21 decision, same as the old rig). */

const SCENE_ROOT = document.querySelector("#heroScene");
const SCENE_SLIDE = document.querySelector(".hero-slide--default");
const SCENE_KEY = "cra:hero-scene-played";
// Pictures + fonts this late (after the home shows) → end scene instead.
const SCENE_WAIT_MS = 1000;
// The CSS hold (styles.css, heroSceneHold 2.6s) starts showing the title at
// ~2.3s. A script that starts later than this must not hide it again.
const SCENE_LATE_MS = 2000;
const SCENE_EASE = "cubic-bezier(.25,.8,.3,1)";
const SCENE_GAP = 10; // px kept between a character and a title word / button
const SCENE_DEPTH = [12, 20]; // pc: feet under the wave's top line, px
const SCENE_PHONE_MAX = 1.9; // 420px-tall pictures stay >= 2x on retina
const SCENE_TABLET_MAX = 1.5; // tablets: the phone scene at this scale
const SCENE_EDGE = 16; // pc: px the cast keeps from the hero's right edge
// The end scene (a second visit, late pictures) starts here: every entrance
// is over by then — the last one is the phone sun's (5750 + 900ms).
const SCENE_END = 6700;
// The seagull's flights are laid on the scene clock this far ahead.
const SCENE_GULL_AHEAD = 30000;

// From the prototype (4th version), unchanged (its captions `tl` left out).
const SCENE_MODES = {
  pc: {
    W: 1351,
    H: 434,
    waveH: 170,
    copy: { left: 203, top: 53, w: 450, fs: 49 },
    btns: { left: 203, top: 189 },
    book: { x: 954, y: 242 },
    el: {
      sun: { l: 1150, t: 26, h: 105 },
      seagull: { l: 0, t: 0, h: 52 },
      lion: { l: 610, t: 114, h: 170 },
      elephant: { l: 722, t: 147, h: 150 },
      boy: { l: 862, t: 95, h: 210 },
      chameleon: { l: 977, t: 200, h: 120 },
      dog: { l: 1045, t: 201, h: 125 },
      tractor: { l: 1075, t: 213, h: 140 },
    },
    gull: {
      yMin: 8,
      yMax: 96,
      dip: 130,
      cross: [8000, 12000],
      rest: [1500, 6000],
    },
  },
  ph: {
    W: 390,
    H: 410,
    waveH: 120,
    copy: { left: 24, top: 26, w: 342, fs: 29 },
    btns: { left: 24, top: 108, w: 166, gap: 10 },
    // The PC cast at 0.66 of its height, 0.58 of its gaps (a bit more
    // overlap) → all 8 fit in 390px.
    castSize: 0.66,
    castGap: 0.58,
    depth: 14,
    el: { sun: { l: 282, t: 74, h: 54 }, seagull: { l: 0, t: 0, h: 30 } },
    gull: {
      yMin: 4,
      yMax: 62,
      dip: 82,
      cross: [5500, 8500],
      rest: [1500, 5000],
    },
  },
};

// The prototype's play() schedule (ms from the start) — one for both modes.
const SCENE_TIME = {
  sun: 0, // pc: up from behind the wave
  sunPh: 5750, // phone + tablet: up from behind Google Play, once it is in
  boy: 1000,
  glow: 1850,
  pops: [2000, 2700, 3400],
  words: [2350, 3050, 3750, 4950],
  tractor: 4100,
  dog: 4250,
  gull: 4300,
  btn: [5400, 5550],
  idle: 6200,
};

const SCENE_CAST = ["lion", "elephant", "boy", "chameleon", "dog", "tractor"];

// Where the feet / wheels are: the opaque x-range of each picture's bottom
// rows, as a fraction of its width (measured from the webp files).
const SCENE_FEET = {
  lion: [0.26, 0.74],
  elephant: [0.25, 0.74],
  boy: [0.29, 0.72],
  chameleon: [0.22, 0.81],
  dog: [0.21, 0.9],
  tractor: [0.07, 0.71],
};

const sceneSmooth = (u) => u * u * (3 - 2 * u);

// The prototype's FLIGHTS: where the seagull is at u (0 → 1) of one flight,
// in prototype px from the hero's top-left. g = { yMin, yMax, dip, k, x0, x1 }
// (x0 / x1 = off-screen start / end); r(a, b) = the flight's next random
// number in [a, b). `dur` = this kind takes that much longer.
const SCENE_FLIGHTS = {
  glide: {
    // 곧게 활공
    make: (g, r) => {
      const y0 = r(g.yMin, g.yMax);
      const y1 = Math.max(g.yMin, Math.min(g.yMax, y0 + r(-30, 30)));
      return (u) => ({ x: g.x0 + (g.x1 - g.x0) * u, y: y0 + (y1 - y0) * u });
    },
  },
  wave: {
    // 물결처럼 오르내리기
    make: (g, r) => {
      const y0 = r(g.yMin + 12, g.yMax - 12);
      const amp = r(10, 18) * g.k;
      const n = r(1.5, 2.5);
      return (u) => ({
        x: g.x0 + (g.x1 - g.x0) * u,
        y: y0 + amp * Math.sin(2 * Math.PI * n * u),
      });
    },
  },
  swoop: {
    // 아래로 휙 내려왔다 솟기
    make: (g, r) => {
      const y0 = r(g.yMin, g.yMin + 25 * g.k);
      const c = r(0.35, 0.65);
      const d = g.dip - y0;
      return (u) => ({
        x: g.x0 + (g.x1 - g.x0) * u,
        y: y0 + d * Math.exp(-(((u - c) / 0.16) ** 2)) - 18 * g.k * u,
      });
    },
  },
  uturn: {
    // 들어왔다 돌아 나가기
    dur: 1.15,
    make: (g, r) => {
      const y0 = r(g.yMin + 10, g.yMax);
      const xm = g.x0 + (g.x1 - g.x0) * r(0.45, 0.7);
      const up = r(25, 45) * g.k;
      return (u) => {
        const v = u < 0.5 ? sceneSmooth(u / 0.5) : sceneSmooth((1 - u) / 0.5);
        return {
          x: g.x0 + (xm - g.x0) * v,
          y: y0 - up * Math.sin(Math.PI * v) * (u < 0.5 ? 0.4 : 1),
        };
      };
    },
  },
  circle: {
    // 한가운데서 크게 한 바퀴
    dur: 1.35,
    make: (g, r) => {
      const y0 = r(g.yMin + 40 * g.k, g.yMax + 10 * g.k);
      const c0 = r(0.3, 0.45);
      const len = 0.3;
      const R = r(26, 38) * g.k;
      const dir = Math.sign(g.x1 - g.x0);
      return (u) => {
        const s = (u < c0 ? u : u < c0 + len ? c0 : u - len) / (1 - len);
        let x = g.x0 + (g.x1 - g.x0) * s;
        let y = y0;
        if (u > c0 && u < c0 + len) {
          const th = (2 * Math.PI * (u - c0)) / len;
          x += dir * R * Math.sin(th);
          y -= R * (1 - Math.cos(th)) * 0.8;
        }
        return { x, y };
      };
    },
  },
};
const SCENE_FLIGHT_NAMES = Object.keys(SCENE_FLIGHTS);

// Wing beats: two quick folds, then a glide (the prototype's, per flight).
const SCENE_FLAP = [
  { transform: "scaleY(1) translateY(0)", offset: 0 },
  { transform: "scaleY(.7) translateY(2px)", offset: 0.06 },
  { transform: "scaleY(1.06) translateY(-1px)", offset: 0.12 },
  { transform: "scaleY(.74) translateY(2px)", offset: 0.18 },
  { transform: "scaleY(1) translateY(0)", offset: 0.25 },
  { transform: "scaleY(1) translateY(0)", offset: 1 },
];

// Random numbers for the flights. The live site uses Math.random; a test
// page that sets window.craHeroSceneSeed (a number) before this script runs
// gets the same flights every time (mulberry32).
function sceneRandom(seed) {
  if (typeof seed !== "number") return Math.random;
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const scenePc = window.matchMedia("(min-width: 1024px)");
const sceneTablet = window.matchMedia("(min-width: 768px)");
const sceneHero = SCENE_ROOT && SCENE_ROOT.closest(".hero-section");
const sceneWave = sceneHero && sceneHero.querySelector(".hero-wave");
const sceneTitle = document.querySelector("#homeTitle");
const sceneWords = [...document.querySelectorAll("#homeTitle .hero-word")];
const sceneBtns = SCENE_SLIDE
  ? [...SCENE_SLIDE.querySelectorAll(".app-download-button")]
  : [];
const sceneEls = {};
if (SCENE_ROOT) {
  SCENE_ROOT.querySelectorAll(".hero-scene-el").forEach((el) => {
    sceneEls[el.dataset.k] = el;
  });
}
const sceneGlow = SCENE_ROOT && SCENE_ROOT.querySelector(".hero-scene-glow");

const scene = {
  intro: false, // this tab still owes the visitor the whole intro
  armed: false, // the home has been on screen once (waiting has begun)
  started: false, // the timeline may run (intro ready, or end scene)
  paused: true,
  frozen: false, // test / screenshot hold (window.craHeroScene.freeze)
  stale: true, // geometry not measured yet (home not displayed)
  geo: null,
  sig: "",
  anims: [],
  held: [],
  clock: null, // an empty endless animation: its currentTime = scene time
  gullBuilt: 0, // flights of sceneGull.plan already laid on this build
  ready: false,
  waitTimer: 0,
};

// Every flight so far, in scene time (kept across re-layouts, so a resize
// mid-flight goes on with the same flight).
const sceneGull = {
  rand: sceneRandom(window.craHeroSceneSeed),
  plan: [],
};

/* ---- the wave's top line ---- */

// Cubic segments of a live <path> (so a new curve needs no edit here); each
// one runs left to right, so x(t) is monotonic within it.
function sceneParseCurve(path) {
  const d = path ? path.getAttribute("d") : "";
  const segs = [];
  let from = null;
  (d.match(/[MC][^A-Za-z]*/g) || []).forEach((cmd) => {
    const n = cmd
      .slice(1)
      .trim()
      .split(/[\s,]+/)
      .map(Number);
    if (cmd[0] === "M") {
      from = n;
      return;
    }
    for (let i = 0; i + 5 < n.length; i += 6) {
      const seg = [from, n.slice(i, i + 2), n.slice(i + 2, i + 4)];
      from = n.slice(i + 4, i + 6);
      seg.push(from);
      segs.push(seg);
    }
  });
  return segs;
}

// PC wave and the phones'/tablets' round hill, both in the SVG's viewBox.
const SCENE_CURVES = {
  pc: sceneParseCurve(sceneWave && sceneWave.querySelector(".hero-wave-pc")),
  ph: sceneParseCurve(sceneWave && sceneWave.querySelector(".hero-wave-ph")),
};

function sceneBezier(a, b, c, d, t) {
  const u = 1 - t;
  return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d;
}

// y of a curve's top line at viewBox x.
function sceneCurveY(curve, x) {
  if (!curve.length) return 0;
  const last = curve[curve.length - 1];
  const sx = Math.max(curve[0][0][0], Math.min(last[3][0], x));
  const seg = curve.find((s) => sx <= s[3][0]) || last;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 30; i += 1) {
    const mid = (lo + hi) / 2;
    if (sceneBezier(seg[0][0], seg[1][0], seg[2][0], seg[3][0], mid) < sx)
      lo = mid;
    else hi = mid;
  }
  const t = (lo + hi) / 2;
  return sceneBezier(seg[0][1], seg[1][1], seg[2][1], seg[3][1], t);
}

/* ---- layout ---- */

// Position inside `top` from offsets — this ignores transforms on purpose:
// the words and buttons may be mid-entrance (translateY) and a banner
// rotation slides the whole slide, but the cast needs their resting places.
function sceneBox(el, top) {
  let x = 0;
  let y = 0;
  for (let n = el; n && n !== top; n = n.offsetParent) {
    x += n.offsetLeft;
    y += n.offsetTop;
  }
  const w = el.offsetWidth;
  const h = el.offsetHeight;
  return { left: x, top: y, right: x + w, bottom: y + h, width: w, height: h };
}

// Everything in hero coordinates (0,0 = the hero's top-left).
function sceneMeasure() {
  const hero = sceneHero.getBoundingClientRect();
  if (!hero.width || !hero.height || !SCENE_SLIDE.offsetParent) return null;
  const at = sceneBox(SCENE_SLIDE, sceneHero);
  const box = (el) => {
    const b = sceneBox(el, SCENE_SLIDE);
    return {
      left: b.left + at.left,
      top: b.top + at.top,
      right: b.right + at.left,
      bottom: b.bottom + at.top,
      width: b.width,
      height: b.height,
    };
  };
  const wave = sceneWave.getBoundingClientRect();
  const vb = sceneWave.viewBox.baseVal;
  return {
    W: hero.width,
    // The scene layer's origin: the padding box of .section-inner.hero-grid.
    grid: box(SCENE_ROOT.parentElement),
    // The title's left edge = that box's content edge (the prototype anchor).
    copy: box(SCENE_SLIDE.querySelector(".hero-copy")),
    stage: box(SCENE_SLIDE.querySelector(".hero-stage")),
    title: box(sceneTitle),
    fs: parseFloat(window.getComputedStyle(sceneTitle).fontSize),
    words: sceneWords.map(box),
    btns: sceneBtns.map(box),
    wave: {
      left: wave.left - hero.left,
      top: wave.top - hero.top,
      width: wave.width,
      height: wave.height,
      vw: vb.width,
      vh: vb.height,
    },
  };
}

function sceneAspect(k) {
  const img = sceneEls[k].querySelector("img");
  return Number(img.getAttribute("width")) / Number(img.getAttribute("height"));
}

// pc: the prototype's MODES.pc, from the title's left edge (unchanged, D102).
function sceneLayoutPc(m, curve) {
  const M = SCENE_MODES.pc;
  const cast = Object.keys(M.el).filter((k) => k !== "seagull");
  const protoWaveTop = M.H - M.waveH;
  const protoCurve = (x) =>
    protoWaveTop +
    (sceneCurveY(SCENE_CURVES.pc, (x / M.W) * m.wave.vw) / m.wave.vh) * M.waveH;
  const width = (k) => M.el[k].h * sceneAspect(k);
  const obstacles = [...m.words, ...m.btns];

  // How deep each character's feet sat under its wave line in the prototype.
  const depth = {};
  cast.forEach((k) => {
    const f = SCENE_FEET[k];
    if (!f) return;
    const p = M.el[k];
    const proto = p.t + p.h - protoCurve(p.l + (width(k) * (f[0] + f[1])) / 2);
    depth[k] = Math.max(SCENE_DEPTH[0], Math.min(SCENE_DEPTH[1], proto));
  });

  // x of a prototype x in the hero, for a cast scale s: x0 maps to the
  // title's left edge.
  const s0 = Math.min(1, m.W / M.W);
  const x0 = M.copy.left;
  const baseX = m.copy.left;

  const place = (s, shift) => {
    const pos = {};
    cast.forEach((k) => {
      const p = M.el[k];
      const h = p.h * s;
      const w = width(k) * s;
      const x = baseX + (p.l - x0) * s + shift;
      let y;
      const f = SCENE_FEET[k];
      if (f) {
        let bottom = curve(x + (w * (f[0] + f[1])) / 2) + depth[k];
        for (let i = 0; i <= 8; i += 1) {
          const fx = x + w * (f[0] + ((f[1] - f[0]) * i) / 8);
          bottom = Math.max(bottom, curve(fx) + 4);
        }
        y = bottom - h;
      } else {
        // The sun: as high over the wave as in the prototype.
        y = m.wave.top - (protoWaveTop - p.t) * s;
      }
      pos[k] = { x, y, w, h };
    });
    return pos;
  };
  // How far right the cast must move to clear every word / button it covers.
  const cover = (pos) => {
    let need = 0;
    cast.forEach((k) => {
      const b = pos[k];
      obstacles.forEach((o) => {
        if (
          b.y < o.bottom + SCENE_GAP &&
          b.y + b.h > o.top - SCENE_GAP &&
          b.x < o.right + SCENE_GAP &&
          b.x + b.w > o.left - SCENE_GAP
        )
          need = Math.max(need, o.right + SCENE_GAP - b.x);
      });
    });
    return need;
  };
  const rightEdge = (pos) => Math.max(...cast.map((k) => pos[k].x + pos[k].w));
  const limit = m.W - SCENE_EDGE;

  let s = s0;
  let shift = 0;
  let pos = place(s, 0);
  for (let tries = 0; tries < 30; tries += 1) {
    shift = 0;
    pos = place(s, 0);
    for (let i = 0; i < 6; i += 1) {
      const need = cover(pos);
      if (need <= 0.5) break;
      shift += need;
      pos = place(s, shift);
    }
    if (cover(pos) <= 0.5 && rightEdge(pos) <= limit) break;
    s *= 0.97;
  }

  const boy = pos.boy;
  return {
    s,
    shift,
    pos,
    book: {
      x: boy.x + (M.book.x - M.el.boy.l) * s,
      y: boy.y + (M.book.y - M.el.boy.t) * s,
    },
    sunRise: 240 * s, // play(): from behind the wave
    sunClip: 0,
    // A wider hero than the prototype's: walk in from its right edge, not
    // from the middle of the sky.
    extra: Math.max(0, m.W - (baseX + (M.W - x0) * s + shift)),
  };
}

// phone + tablet: the PC cast squeezed by MODES.ph.castSize / castGap.
function sceneLayoutPh(m, curve, kind) {
  const M = SCENE_MODES.ph;
  const PC = SCENE_MODES.pc;
  const left0 = (k) => (PC.el[k].l - PC.el.lion.l) * M.castGap;
  const width0 = (k) => PC.el[k].h * M.castSize * sceneAspect(k);
  const castSpan =
    Math.max(...SCENE_CAST.map((k) => left0(k) + width0(k))) -
    Math.min(...SCENE_CAST.map(left0));
  const from = Math.min(...SCENE_CAST.map(left0));

  const s =
    kind === "phone" ? Math.min(SCENE_PHONE_MAX, m.W / M.W) : SCENE_TABLET_MAX;
  const x0 = (m.W - castSpan * s) / 2; // the whole group centred
  const xOf = (k) => x0 + (left0(k) - from) * s;

  const pos = {};
  SCENE_CAST.forEach((k) => {
    const h = PC.el[k].h * M.castSize * s;
    const w = h * sceneAspect(k);
    const x = xOf(k);
    const f = SCENE_FEET[k];
    let bottom = curve(x + (w * (f[0] + f[1])) / 2) + M.depth * s;
    for (let i = 0; i <= 8; i += 1) {
      const fx = x + w * (f[0] + ((f[1] - f[0]) * i) / 8);
      bottom = Math.max(bottom, curve(fx) + 4);
    }
    pos[k] = { x, y: bottom - h, w, h };
  });

  // The sun: over the Google Play button, its lower part behind it
  // (prototype: sun l282 t74 h54 for that button at x200 y108, w166),
  // scaled with the cast. A tablet's button stays 160px, narrower than that
  // place x1.5: there the sun keeps the prototype's margin to the button's
  // right end instead (~6px x s), so all of it stays over the button.
  const b = m.btns[1];
  const p = M.el.sun;
  const h = p.h * s;
  const w = h * sceneAspect("sun");
  const gpLeft = M.btns.left + M.btns.w + M.btns.gap;
  let x = b.left + (p.l - gpLeft) * s;
  if (kind === "tablet") {
    const endGap = gpLeft + M.btns.w - (p.l + p.h * sceneAspect("sun"));
    x = Math.min(x, b.right - endGap * s - w);
  }
  let y = b.top - (M.btns.top - p.t) * s;
  // Never on a title word: lower it (more of it behind the button) — a
  // one-line title near 767px ends right above the button.
  m.words.forEach((o) => {
    if (o.left < x + w && o.right > x) y = Math.max(y, o.bottom + 4);
  });
  pos.sun = { x, y, w, h };
  const sunRise = 44 * s; // play(): from 44px down, behind the button
  // A wide phone's sun is taller than the button: cut off what would show
  // under its bottom edge while the sun comes up.
  const sunClip = Math.max(0, y + h + sunRise - b.bottom);

  const boy = pos.boy;
  // The prototype's 390px frame around the cast: walk in from its right
  // edge, or from the hero's when that is further right.
  const frameRight = pos.lion.x + (M.W - (M.W - castSpan) / 2) * s;
  return {
    s,
    shift: 0,
    pos,
    book: {
      x: boy.x + (PC.book.x - PC.el.boy.l) * M.castSize * s,
      y: boy.y + (PC.book.y - PC.el.boy.t) * M.castSize * s,
    },
    sunRise,
    sunClip,
    extra: Math.max(0, m.W - frameRight),
  };
}

function sceneLayout() {
  if (!sceneHero || !sceneWave || !SCENE_SLIDE || !sceneTitle) return null;
  const m = sceneMeasure();
  if (!m) return null;
  const kind = scenePc.matches
    ? "pc"
    : sceneTablet.matches
      ? "tablet"
      : "phone";
  const mode = kind === "pc" ? "pc" : "ph";
  const curve = (x) =>
    m.wave.top +
    (sceneCurveY(
      SCENE_CURVES[mode],
      ((x - m.wave.left) / m.wave.width) * m.wave.vw,
    ) /
      m.wave.vh) *
      m.wave.height;
  const g =
    mode === "pc" ? sceneLayoutPc(m, curve) : sceneLayoutPh(m, curve, kind);
  // The seagull's box sits at the hero's top-left corner: each flight moves
  // it (translate), and between flights it waits off-screen on the left.
  const gh = SCENE_MODES[mode].el.seagull.h * g.s;
  const gw = gh * sceneAspect("seagull");
  g.pos.seagull = { x: 0, y: 0, w: gw, h: gh };
  return Object.assign(g, {
    kind,
    mode,
    W: m.W,
    gullAway: -(gw * 1.3 + 40),
    origin: { x: m.grid.left, y: m.grid.top },
  });
}

function sceneApply(g) {
  const px = (v) => `${v.toFixed(2)}px`;
  Object.keys(sceneEls).forEach((k) => {
    const el = sceneEls[k];
    const p = g.pos[k];
    if (!p || el.dataset.broken) {
      el.style.display = "none";
      return;
    }
    el.style.display = "";
    el.style.left = px(p.x - g.origin.x);
    el.style.top = px(p.y - g.origin.y);
    el.style.height = px(p.h);
  });
  sceneEls.seagull.style.transform = `translate(${px(g.gullAway)},0px)`;
  const size = 90 * g.s; // the prototype's 90px glow
  sceneGlow.style.width = px(size);
  sceneGlow.style.height = px(size);
  sceneGlow.style.left = px(g.book.x - g.origin.x - size / 2);
  sceneGlow.style.top = px(g.book.y - g.origin.y - size / 2);
  SCENE_ROOT.classList.add("is-ready");
}

/* ---- animations ---- */

// Every animation goes through here, so one made while paused is held.
function sceneAnimate(node, keyframes, options) {
  const anim = node.animate(keyframes, options);
  scene.anims.push(anim);
  if (scene.paused || scene.frozen) {
    anim.pause();
    scene.held.push(anim);
  }
  return anim;
}

// The prototype's play(), on the live geometry (the seagull's flights are
// laid on separately: sceneGullBuild).
function sceneBuild(g) {
  const P = g.mode === "pc";
  const T = SCENE_TIME;
  const s = g.s;
  const els = sceneEls;
  const A = (node, kf, o) =>
    sceneAnimate(node, kf, { fill: "backwards", easing: SCENE_EASE, ...o });
  const inner = (k) => els[k].querySelector(".hero-scene-in");
  const idle = (k, at, dur, kf) =>
    sceneAnimate(inner(k), kf, {
      duration: dur,
      delay: at,
      iterations: Infinity,
      direction: "alternate",
      easing: "ease-in-out",
    });
  const sway = (k, at, dur, deg) =>
    idle(k, at, dur, [
      { transform: `rotate(${-deg}deg)` },
      { transform: `rotate(${deg}deg)` },
    ]);
  const bob = (k, at, dur, px) =>
    idle(k, at, dur, [
      { transform: "translateY(0)" },
      { transform: `translateY(${-px * s}px)` },
    ]);
  const rattle = (k, at, n) =>
    sceneAnimate(
      inner(k),
      [
        { transform: "translateY(0) rotate(0)" },
        { transform: `translateY(${-3 * s}px) rotate(-.6deg)` },
        { transform: "translateY(0) rotate(.4deg)" },
        { transform: `translateY(${-2 * s}px) rotate(0)` },
        { transform: "translateY(0) rotate(0)" },
      ],
      { duration: 200, delay: at, iterations: n },
    );
  // Out of the book: tiny at the book, an arc up, a squash on landing.
  const pop = (k, at) => {
    const p = g.pos[k];
    const dx = g.book.x - (p.x + p.w / 2);
    const dy = g.book.y - (p.y + p.h);
    A(
      els[k],
      [
        { transform: `translate(${dx}px,${dy}px) scale(.2)`, opacity: 0 },
        {
          transform: `translate(${dx * 0.85}px,${dy * 0.85}px) scale(.45)`,
          opacity: 1,
          offset: 0.15,
        },
        {
          transform: `translate(${dx * 0.4}px,${dy * 0.4 - (P ? 90 : 50) * s}px) scale(1.04)`,
          offset: 0.55,
        },
        { transform: "translate(0,0) scale(1.03,.93)", offset: 0.85 },
        { transform: "translate(0,0) scale(1)", opacity: 1 },
      ],
      { duration: 780, delay: at, easing: "ease-out" },
    );
  };
  const word = (i, at) =>
    A(
      sceneWords[i],
      [
        { opacity: 0, transform: "translateY(14px)" },
        { opacity: 1, transform: "none" },
      ],
      { duration: 520, delay: at },
    );

  // The scene clock: empty and endless, started with everything else, so
  // its currentTime is the scene time (seek / pause move it with the rest).
  scene.clock = sceneAnimate(SCENE_ROOT, [], {
    duration: 1000,
    iterations: Infinity,
  });
  scene.gullBuilt = 0;

  if (!P) {
    // From behind the Google Play button once it is in: 44px down, clear →
    // up into place (its lower part stays behind the button).
    const cut = (c) => `inset(0px 0px ${c.toFixed(2)}px 0px)`;
    A(
      els.sun,
      [
        {
          transform: `translateY(${g.sunRise}px)`,
          clipPath: cut(g.sunClip),
          opacity: 0,
        },
        {
          transform: `translateY(${g.sunRise}px)`,
          clipPath: cut(g.sunClip),
          opacity: 1,
          offset: 0.05,
        },
        { transform: "none", clipPath: cut(0), opacity: 1 },
      ],
      { duration: 900, delay: T.sunPh },
    );
  } else {
    A(
      els.sun,
      [{ transform: `translateY(${g.sunRise}px)` }, { transform: "none" }],
      { duration: 1000, delay: T.sun },
    );
  }
  A(
    els.boy,
    [
      { transform: `translateX(${(P ? 480 : 260) * s + g.extra}px)` },
      { transform: "none" },
    ],
    { duration: 1000, delay: T.boy, easing: "ease-out" },
  );
  sceneAnimate(
    inner("boy"),
    [
      { transform: "translateY(0)" },
      { transform: `translateY(${(P ? -8 : -5) * s}px)` },
      { transform: "translateY(0)" },
    ],
    { duration: 250, delay: T.boy, iterations: 4 },
  );
  A(
    sceneGlow,
    [
      { opacity: 0, transform: "scale(.5)" },
      { opacity: 0.95, transform: `scale(${P ? 1.25 : 0.8})`, offset: 0.4 },
      { opacity: 0, transform: `scale(${P ? 1.7 : 1.1})` },
    ],
    { duration: 750, delay: T.glow, easing: "ease-out" },
  );
  ["lion", "elephant", "chameleon"].forEach((k, i) => pop(k, T.pops[i]));
  T.words.forEach((at, i) => word(i, at));
  A(
    els.tractor,
    [
      { transform: `translateX(${(P ? 420 : 200) * s + g.extra}px)` },
      { transform: "none" },
    ],
    { duration: 1200, delay: T.tractor, easing: "cubic-bezier(.2,.6,.35,1)" },
  );
  rattle("tractor", T.tractor, 6);
  A(
    els.dog,
    [
      { transform: `translateX(${(P ? 360 : 200) * s + g.extra}px)` },
      { transform: "none" },
    ],
    { duration: 1100, delay: T.dog, easing: "cubic-bezier(.2,.6,.35,1)" },
  );
  sceneAnimate(
    inner("dog"),
    [
      { transform: "translateY(0)" },
      { transform: `translateY(${(P ? -9 : -5) * s}px)` },
      { transform: "translateY(0)" },
    ],
    { duration: 220, delay: T.dog, iterations: 5 },
  );
  // The seagull's gentle bob, all the time (its flights: sceneGullBuild).
  sceneAnimate(
    inner("seagull"),
    [
      { transform: "translateY(0)" },
      { transform: `translateY(${(P ? -6 : -3) * s}px)` },
    ],
    {
      duration: 1300,
      iterations: Infinity,
      direction: "alternate",
      easing: "ease-in-out",
    },
  );
  sceneBtns.forEach((b, i) =>
    A(
      b,
      [
        { opacity: 0, transform: "translateY(18px)" },
        { opacity: 1, transform: "none" },
      ],
      { duration: 520, delay: T.btn[i] },
    ),
  );
  // End scene: only a very small sway, and the tractor's odd jolt.
  bob("sun", T.idle, 5200, P ? 4 : 2);
  bob("boy", T.idle, 3400, P ? 3 : 2);
  sway("lion", T.idle + 300, 3800, 1.2);
  sway("elephant", T.idle + 600, 4200, 1);
  bob("chameleon", T.idle + 200, 3000, P ? 3 : 2);
  sway("dog", T.idle + 900, 2600, 1.5);
  sceneAnimate(
    inner("tractor"),
    [
      { transform: "translateY(0)" },
      { transform: `translateY(${-3 * s}px)`, offset: 0.03 },
      { transform: "translateY(0)", offset: 0.06 },
      { transform: `translateY(${-2 * s}px)`, offset: 0.09 },
      { transform: "translateY(0)", offset: 0.12 },
      { transform: "translateY(0)" },
    ],
    { duration: 4200, delay: T.idle + 1500, iterations: Infinity },
  );
}

/* ---- the seagull: a different flight every time ---- */

// The next flight on the scene clock, right after the last one's rest (the
// first at SCENE_TIME.gull). The random draws come in the prototype's
// order: kind (never the same twice running), side, size, the flight's own
// shape (3 numbers, kept so a re-layout redraws the same flight), its time,
// the wing beat, then the rest after it. Times are in scene ms, so a pause
// holds a rest exactly like a flight — nothing here uses a timer.
function sceneGullNext(mode) {
  const R = sceneGull.rand;
  const between = (a, b) => a + R() * (b - a);
  const g = SCENE_MODES[mode].gull;
  const plan = sceneGull.plan;
  const prev = plan[plan.length - 1];
  const names = SCENE_FLIGHT_NAMES.filter((n) => !prev || n !== prev.name);
  const name = names[Math.floor(R() * names.length)];
  const f = {
    name,
    fromLeft: R() < 0.5,
    size: between(0.8, 1.12),
    draws: [R(), R(), R()],
    start: prev ? prev.start + prev.dur + prev.rest : SCENE_TIME.gull,
  };
  f.dur = between(g.cross[0], g.cross[1]) * (SCENE_FLIGHTS[name].dur || 1);
  f.flap = between(1800, 3400); // wing beat every 1.8-3.4s
  f.flapAt = between(200, 900);
  f.rest = between(g.rest[0], g.rest[1]);
  plan.push(f);
}

function sceneGullPlan(until, mode) {
  const plan = sceneGull.plan;
  while (!plan.length || plan[plan.length - 1].start <= until)
    sceneGullNext(mode);
}

// One planned flight as two animations on the current geometry: the path
// (72 points, tilted along the way and turned to face where it goes) and
// its wing beats. New ones join at the clock's time.
function sceneGullFly(g, f, now) {
  const M = SCENE_MODES[g.mode];
  const s = g.s;
  const el = sceneEls.seagull;
  const w = (g.pos.seagull.w / s) * f.size; // prototype px from here on
  const off = [-w - 20, g.W / s + 20];
  let i = 0;
  const r = (a, b) => {
    const v = a + f.draws[i] * (b - a);
    i += 1;
    return v;
  };
  const at = SCENE_FLIGHTS[f.name].make(
    {
      yMin: M.gull.yMin,
      yMax: M.gull.yMax,
      dip: M.gull.dip,
      k: g.mode === "pc" ? 1 : 0.6,
      x0: f.fromLeft ? off[0] : off[1],
      x1: f.fromLeft ? off[1] : off[0],
    },
    r,
  );
  const N = 72;
  const pts = [];
  for (let j = 0; j <= N; j += 1) pts.push(at(j / N));
  const kf = pts.map((p, j) => {
    const a = pts[Math.max(0, j - 1)];
    const b = pts[Math.min(N, j + 1)];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const face = Math.abs(dx) < 0.01 ? (f.fromLeft ? 1 : -1) : Math.sign(dx);
    const rot = Math.max(
      -18,
      Math.min(
        18,
        ((Math.atan2(dy, Math.abs(dx) + 0.001) * 180) / Math.PI) * 0.6,
      ),
    );
    return {
      transform: `translate(${(p.x * s).toFixed(2)}px,${(p.y * s).toFixed(2)}px) scale(${f.size.toFixed(3)}) scaleX(${face}) rotate(${rot.toFixed(2)}deg)`,
      offset: j / N,
    };
  });
  const fly = sceneAnimate(el, kf, {
    duration: f.dur,
    delay: f.start,
    easing: "linear",
  });
  const flap = sceneAnimate(el.querySelector("img"), SCENE_FLAP, {
    duration: f.flap,
    delay: f.start + f.flapAt,
    iterations: Math.max(0, (f.dur - f.flapAt) / f.flap),
    easing: "ease-in-out",
  });
  if (now !== null) {
    fly.currentTime = now;
    flap.currentTime = now;
  }
  // Keep flights laid ahead of the clock. (Cancelled by a re-layout or a
  // seek past it: the promise rejects and nothing happens.)
  fly.finished
    .then(() => {
      if (scene.anims.includes(fly)) sceneGullBuild(f.start + f.dur);
    })
    .catch(() => {});
}

// Lay every planned flight not over at scene time `at`, up to
// SCENE_GULL_AHEAD after it, on the current build.
function sceneGullBuild(at) {
  const g = scene.geo;
  if (!g || !scene.clock) return;
  sceneGullPlan(at + SCENE_GULL_AHEAD, g.mode);
  const now = scene.clock.currentTime;
  for (; scene.gullBuilt < sceneGull.plan.length; scene.gullBuilt += 1) {
    const f = sceneGull.plan[scene.gullBuilt];
    if (f.start + f.dur > at) sceneGullFly(g, f, now);
  }
}

// The flight in the air at the clock's time (for tests), or null.
function sceneGullNow() {
  const t = scene.clock ? scene.clock.currentTime : null;
  if (t === null) return null;
  const f = sceneGull.plan.find((x) => x.start <= t && t < x.start + x.dur);
  return f ? f.name : null;
}

// Move every animation to scene time `at`. Ones already over are dropped:
// they would replay from the start if a paused one were play()ed (auto-rewind),
// and their end state is the element's own style anyway.
function sceneSeek(at) {
  sceneGullBuild(at);
  scene.anims = scene.anims.filter((a) => {
    const end = a.effect.getComputedTiming().endTime;
    if (end !== Infinity && end <= at) {
      a.cancel();
      return false;
    }
    a.currentTime = at;
    return true;
  });
  scene.held = scene.held.filter((a) => scene.anims.includes(a));
}

// (Re)measure and rebuild at the same scene time. Cheap no-op when nothing
// moved; `force` rebuilds anyway (first build, mode change).
function sceneRebuild(force) {
  const g = sceneLayout();
  if (!g) {
    scene.stale = true;
    return;
  }
  const sig = JSON.stringify(g, (_k, v) =>
    typeof v === "number" ? Math.round(v * 10) / 10 : v,
  );
  if (!force && !scene.stale && sig === scene.sig) return;
  let at = scene.clock ? scene.clock.currentTime : null;
  if (at === null) at = scene.intro ? 0 : SCENE_END;
  // pc <-> phone/tablet (a tablet turned round): flights not begun yet are
  // planned again with the new mode's times.
  if (scene.geo && scene.geo.mode !== g.mode) {
    sceneGull.plan = sceneGull.plan.filter((f) => f.start <= at);
  }
  scene.anims.forEach((a) => a.cancel());
  scene.anims = [];
  scene.held = [];
  scene.clock = null;
  scene.sig = sig;
  scene.stale = false;
  scene.geo = g;
  sceneApply(g);
  sceneBuild(g);
  sceneSeek(at);
}

/* ---- play / pause ---- */

function sceneShouldPause() {
  if (document.hidden) return true;
  const screen = document.body.dataset.screen;
  if (screen && screen !== "home") return true;
  return !SCENE_SLIDE.classList.contains("is-active");
}

function sceneRemembered() {
  try {
    return window.sessionStorage.getItem(SCENE_KEY) === "1";
  } catch {
    return false; // no storage: the intro every time
  }
}

function sceneRemember() {
  try {
    window.sessionStorage.setItem(SCENE_KEY, "1");
  } catch {
    /* no storage: the intro plays again next time, which is allowed */
  }
}

// Leave the waiting state: the intro (pictures ready) or the end scene.
function sceneGo(intro) {
  if (scene.started) return;
  window.clearTimeout(scene.waitTimer);
  if (!intro && scene.intro) {
    scene.intro = false;
    if (scene.geo) sceneSeek(SCENE_END);
  }
  scene.started = true;
  sceneSync();
}

// The home is on screen for the first time: start, or wait for the pictures.
function sceneArm() {
  if (scene.armed) return;
  scene.armed = true;
  if (!scene.intro || scene.ready) {
    scene.started = true;
    return;
  }
  scene.waitTimer = window.setTimeout(() => sceneGo(false), SCENE_WAIT_MS);
}

function sceneSync() {
  if (scene.stale) sceneRebuild(true);
  if (scene.frozen) return;
  const visible = !sceneShouldPause();
  if (visible) sceneArm();
  const pause = !visible || !scene.started;
  if (pause === scene.paused) return;
  scene.paused = pause;
  if (pause) {
    scene.anims.forEach((a) => {
      if (a.playState !== "running") return;
      a.pause();
      scene.held.push(a);
    });
    return;
  }
  scene.held.forEach((a) => {
    if (a.playState === "paused") a.play();
  });
  scene.held = [];
  if (scene.intro) sceneRemember();
}

/* ---- boot ---- */

function sceneBoot() {
  // Hidden for good: a picture that failed. The title and buttons never wait
  // on pictures beyond SCENE_WAIT_MS.
  const imgs = [...SCENE_ROOT.querySelectorAll("img")];
  const broken = (img) => {
    const el = img.closest(".hero-scene-el");
    el.dataset.broken = "1";
    el.style.display = "none";
  };
  imgs.forEach((img) => {
    // A fast failure can come before this script runs: complete with no
    // pixels.
    if (img.complete && img.naturalWidth === 0) broken(img);
    else img.addEventListener("error", () => broken(img));
  });
  scene.intro = !sceneRemembered();
  // Started so late that the CSS hold is about to show the title by itself.
  if (!sceneShouldPause() && window.performance.now() > SCENE_LATE_MS) {
    scene.intro = false;
  }
  SCENE_SLIDE.classList.add("hero-scene-live");
  const fonts = document.fonts ? document.fonts.ready : Promise.resolve();
  Promise.all(
    [fonts, ...imgs.map((img) => (img.decode ? img.decode() : null))].map((p) =>
      Promise.resolve(p).catch(() => {}),
    ),
  ).then(() => {
    scene.ready = true;
    sceneRebuild(false); // fonts may have moved the words
    if (scene.armed && !scene.started) sceneGo(true);
  });

  sceneSync();

  document.addEventListener("visibilitychange", sceneSync);
  new window.MutationObserver(sceneSync).observe(document.body, {
    attributes: true,
    attributeFilter: ["data-screen"],
  });
  new window.MutationObserver(sceneSync).observe(SCENE_SLIDE, {
    attributes: true,
    attributeFilter: ["class"],
  });
  let frame = 0;
  const relayout = () => {
    if (frame) return;
    frame = window.requestAnimationFrame(() => {
      frame = 0;
      sceneRebuild(false);
    });
  };
  if (window.ResizeObserver) {
    const ro = new window.ResizeObserver(relayout);
    ro.observe(sceneHero);
    ro.observe(sceneTitle);
  }
  window.addEventListener("resize", relayout);
}

if (
  SCENE_ROOT &&
  SCENE_SLIDE &&
  sceneHero &&
  typeof SCENE_ROOT.animate === "function"
) {
  sceneBoot();
} else if (SCENE_SLIDE) {
  // No Web Animations: show the title and buttons, keep the cast hidden.
  SCENE_SLIDE.classList.add("hero-scene-live");
}

/* ---- bridge for Playwright + the screenshot tool ---- */

window.craHeroScene = {
  state: () => ({
    kind: scene.geo && scene.geo.kind,
    mode: scene.geo && scene.geo.mode,
    s: scene.geo && scene.geo.s,
    shift: scene.geo && scene.geo.shift,
    intro: scene.intro,
    started: scene.started,
    paused: scene.paused,
    frozen: scene.frozen,
    time: scene.clock ? scene.clock.currentTime : null,
    running: scene.anims.filter((a) => a.playState === "running").length,
    shown: Object.keys(sceneEls).filter(
      (k) => sceneEls[k].style.display !== "none" && scene.geo,
    ),
    gull: sceneGullNow(), // the flight in the air now, or null (resting)
  }),
  // Hold the whole scene at scene time `ms` (tests, screenshots).
  freeze: (ms) => {
    scene.frozen = true;
    sceneGullBuild(ms);
    scene.anims.forEach((a) => {
      a.pause();
      a.currentTime = ms;
    });
  },
  // Move the scene to `ms`, running or paused as it is (tests).
  seek: (ms) => sceneSeek(ms),
  // The seagull's flights planned up to scene time `ms` (tests, photos).
  flights: (ms) => {
    if (scene.geo) sceneGullPlan(ms, scene.geo.mode);
    return sceneGull.plan.map((f) => ({
      name: f.name,
      fromLeft: f.fromLeft,
      size: f.size,
      start: f.start,
      dur: f.dur,
      rest: f.rest,
    }));
  },
};
