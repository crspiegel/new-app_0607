/* ==== Home hero story scene — "펼쳐지는 이야기책" (D102, 2026-12-06) =======
   Classic script loaded after hero-banner.js. Decorative: no input, no data.
   It reads the hero's geometry, body[data-screen] and the default slide's
   .is-active, and writes only inline styles + Web Animations on the scene,
   the four title words and the two app-download buttons.

   Source of truth = the approved prototype (local only):
   docs/worker-briefs/2026-12-05-hero-proto/index.html. SCENE_MODES, SCENE_TIME
   and the motion in sceneBuild() are its MODES and play(), unchanged; the code
   around them only maps those 1351px (pc) / 390px (ph) numbers onto the live
   hero. Motion distances in px scale with the cast (x s).

   Where the cast stands (sceneLayout):
   - pc (>= 1024px): MODES.pc measured from the title's left edge (the
     section-inner content box), s = min(1, hero width / 1351). A
     character that would cover a title word or a button moves the cast right;
     if the cast then leaves the hero, it shrinks.
   - tablet (768-1023): the phone cast (MODES.ph) fitted into the picture
     column (.hero-stage) up to SCENE_EDGE from the hero's right edge.
   - phone (<= 767): MODES.ph x (hero width / 390), at most SCENE_PHONE_MAX.
   - Feet: the bottom of a character = the wave's top line at its feet + the
     prototype's own depth there, clamped to 12-20px, and never less than 4px
     under the curve anywhere along its feet (the curve slopes).

   When it plays:
   - Once per tab (sessionStorage, guarded): the first home view plays the
     whole intro; a later start (reload, or the home after a reload) begins at
     the end scene. No storage = the intro every time.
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
const SCENE_DEPTH = [12, 20]; // feet under the wave's top line, px
const SCENE_PHONE_MAX = 1.9; // 420px-tall pictures stay >= 2x on retina
const SCENE_TABLET_MAX = 1.5;
const SCENE_EDGE = 16; // px the cast keeps from the hero's right edge

// From the prototype, unchanged (its timeline captions `tl` left out).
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
      seagull: { l: 0, t: 30, h: 52 },
      lion: { l: 610, t: 114, h: 170 },
      elephant: { l: 722, t: 147, h: 150 },
      boy: { l: 862, t: 95, h: 210 },
      chameleon: { l: 977, t: 200, h: 120 },
      dog: { l: 1045, t: 201, h: 125 },
      tractor: { l: 1075, t: 213, h: 140 },
    },
  },
  ph: {
    W: 390,
    H: 383,
    waveH: 96,
    copy: { left: 24, top: 26, w: 280, fs: 29 },
    btns: { left: 24, top: 126 },
    book: { x: 210, y: 272 },
    el: {
      sun: { l: 300, t: 196, h: 40 },
      seagull: { l: 0, t: 32, h: 30 },
      lion: { l: 40, t: 231, h: 105 },
      boy: { l: 160, t: 194, h: 110 },
      tractor: { l: 250, t: 250, h: 80 },
    },
  },
};

// The prototype's play() schedule (ms from the start), unchanged.
const SCENE_TIME = {
  pc: {
    sun: 0,
    boy: 1000,
    glow: 1850,
    pops: [2000, 2700, 3400],
    words: [2350, 3050, 3750, 4950],
    tractor: 4100,
    dog: 4250,
    gull: 4300,
    btn: [5400, 5550],
    idle: 6200,
  },
  ph: {
    sun: 0,
    boy: 800,
    glow: 1550,
    pops: [1700],
    words: [1950, 2350, 2850, 3500],
    tractor: 2600,
    gull: 2800,
    btn: [3800, 3950],
    idle: 4600,
  },
};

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
  clock: null, // the seagull's loop: its currentTime is the scene time
  ready: false,
  waitTimer: 0,
};

/* ---- the wave's top line ---- */

// Cubic segments of the live <path> (so a new curve needs no edit here);
// each one runs left to right, so x(t) is monotonic within it.
const SCENE_CURVE = (() => {
  const path = sceneWave && sceneWave.querySelector("path");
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
})();

function sceneBezier(a, b, c, d, t) {
  const u = 1 - t;
  return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d;
}

// y of the wave's top line at viewBox x.
function sceneCurveY(x) {
  if (!SCENE_CURVE.length) return 0;
  const last = SCENE_CURVE[SCENE_CURVE.length - 1];
  const sx = Math.max(SCENE_CURVE[0][0][0], Math.min(last[3][0], x));
  const seg = SCENE_CURVE.find((s) => sx <= s[3][0]) || last;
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
    obstacles: [...sceneWords, ...sceneBtns].map(box),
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
  const M = SCENE_MODES[mode];
  const cast = Object.keys(M.el).filter((k) => k !== "seagull");
  const curve = (x) =>
    m.wave.top +
    (sceneCurveY(((x - m.wave.left) / m.wave.width) * m.wave.vw) / m.wave.vh) *
      m.wave.height;
  const protoWaveTop = M.H - M.waveH;
  const protoCurve = (x) =>
    protoWaveTop + (sceneCurveY((x / M.W) * m.wave.vw) / m.wave.vh) * M.waveH;
  const width = (k) => M.el[k].h * sceneAspect(k);

  // How deep each character's feet sat under its wave line in the prototype.
  const depth = {};
  cast.forEach((k) => {
    const f = SCENE_FEET[k];
    if (!f) return;
    const p = M.el[k];
    const proto = p.t + p.h - protoCurve(p.l + (width(k) * (f[0] + f[1])) / 2);
    depth[k] = Math.max(SCENE_DEPTH[0], Math.min(SCENE_DEPTH[1], proto));
  });

  // x of a prototype x in the hero, for a cast scale s: x0 maps to baseX(s).
  const compL = Math.min(...cast.map((k) => M.el[k].l));
  const compR = Math.max(...cast.map((k) => M.el[k].l + width(k)));
  let s0;
  let x0;
  let baseX;
  if (kind === "pc") {
    s0 = Math.min(1, m.W / M.W);
    x0 = M.copy.left;
    baseX = () => m.copy.left;
  } else if (kind === "tablet") {
    const left = m.stage.left;
    const room = m.W - SCENE_EDGE - left;
    s0 = Math.min(SCENE_TABLET_MAX, room / (compR - compL));
    x0 = compL;
    baseX = (s) => left + (room - (compR - compL) * s) / 2;
  } else {
    s0 = Math.min(SCENE_PHONE_MAX, m.W / M.W);
    x0 = 0;
    baseX = (s) => (m.W - M.W * s) / 2;
  }

  const place = (s, shift) => {
    const pos = {};
    cast.forEach((k) => {
      const p = M.el[k];
      const h = p.h * s;
      const w = width(k) * s;
      const x = baseX(s) + (p.l - x0) * s + shift;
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
      m.obstacles.forEach((o) => {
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
  const limit = m.W - (kind === "pc" ? SCENE_EDGE : 0);

  let s = s0;
  let shift = 0;
  let pos = place(s, 0);
  for (let tries = 0; tries < 30; tries += 1) {
    shift = 0;
    pos = place(s, 0);
    for (let i = 0; kind === "pc" && i < 6; i += 1) {
      const need = cover(pos);
      if (need <= 0.5) break;
      shift += need;
      pos = place(s, shift);
    }
    if (cover(pos) <= 0.5 && rightEdge(pos) <= limit) break;
    s *= 0.97;
  }

  const gull = M.el.seagull;
  const gh = gull.h * s;
  const gx0 = (mode === "pc" ? -140 : -70) * s; // play(): gx0
  pos.seagull = {
    x: gx0,
    y: m.title.top + (gull.t - M.copy.top) * (m.fs / M.copy.fs),
    w: gh * sceneAspect("seagull"),
    h: gh,
  };
  const boy = pos.boy;
  return {
    kind,
    mode,
    s,
    shift,
    pos,
    book: {
      x: boy.x + (M.book.x - M.el.boy.l) * s,
      y: boy.y + (M.book.y - M.el.boy.t) * s,
    },
    // play(): gx1, as a run from the start
    gullRun: m.W + (mode === "pc" ? 30 : 20) * s - gx0,
    // A wider hero than the prototype's: walk in from its right edge, not
    // from the middle of the sky.
    extra: Math.max(0, m.W - (baseX(s) + (M.W - x0) * s + shift)),
    origin: { x: m.grid.left, y: m.grid.top },
  };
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

// The prototype's play(), on the live geometry.
function sceneBuild(g) {
  const P = g.mode === "pc";
  const T = SCENE_TIME[g.mode];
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
          transform: `translate(${dx * 0.4}px,${dy * 0.4 - 90 * s}px) scale(1.04)`,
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

  A(
    els.sun,
    [
      { transform: `translateY(${(P ? 240 : 140) * s}px)` },
      { transform: "none" },
    ],
    { duration: P ? 1000 : 800, delay: T.sun },
  );
  A(
    els.boy,
    [
      { transform: `translateX(${(P ? 480 : 260) * s + g.extra}px)` },
      { transform: "none" },
    ],
    { duration: P ? 1000 : 800, delay: T.boy, easing: "ease-out" },
  );
  sceneAnimate(
    inner("boy"),
    [
      { transform: "translateY(0)" },
      { transform: `translateY(${-8 * s}px)` },
      { transform: "translateY(0)" },
    ],
    { duration: 250, delay: T.boy, iterations: P ? 4 : 3 },
  );
  A(
    sceneGlow,
    [
      { opacity: 0, transform: "scale(.5)" },
      { opacity: 0.95, transform: "scale(1.25)", offset: 0.4 },
      { opacity: 0, transform: "scale(1.7)" },
    ],
    { duration: 750, delay: T.glow, easing: "ease-out" },
  );
  (P ? ["lion", "elephant", "chameleon"] : ["lion"]).forEach((k, i) =>
    pop(k, T.pops[i]),
  );
  T.words.forEach((at, i) => word(i, at));
  A(
    els.tractor,
    [
      { transform: `translateX(${(P ? 420 : 150) * s + g.extra}px)` },
      { transform: "none" },
    ],
    { duration: 1200, delay: T.tractor, easing: "cubic-bezier(.2,.6,.35,1)" },
  );
  rattle("tractor", T.tractor, 6);
  if (P) {
    A(
      els.dog,
      [
        { transform: `translateX(${360 * s + g.extra}px)` },
        { transform: "none" },
      ],
      { duration: 1100, delay: T.dog, easing: "cubic-bezier(.2,.6,.35,1)" },
    );
    sceneAnimate(
      inner("dog"),
      [
        { transform: "translateY(0)" },
        { transform: `translateY(${-9 * s}px)` },
        { transform: "translateY(0)" },
      ],
      { duration: 220, delay: T.dog, iterations: 5 },
    );
  }
  // Seagull: left outside → right outside, a short rest, turn, back — for
  // ever (PC 20s, phone 14s a round trip). It starts outside on the left.
  scene.clock = sceneAnimate(
    els.seagull,
    [
      { transform: "translateX(0) scaleX(1)", offset: 0 },
      { transform: `translateX(${g.gullRun}px) scaleX(1)`, offset: 0.45 },
      { transform: `translateX(${g.gullRun}px) scaleX(-1)`, offset: 0.5 },
      { transform: "translateX(0) scaleX(-1)", offset: 0.95 },
      { transform: "translateX(0) scaleX(1)", offset: 1 },
    ],
    {
      duration: P ? 20000 : 14000,
      delay: T.gull,
      iterations: Infinity,
      easing: "linear",
      fill: "backwards",
    },
  );
  sceneAnimate(
    inner("seagull"),
    [
      { transform: "translateY(0) rotate(-2deg)" },
      { transform: `translateY(${(P ? -7 : -4) * s}px) rotate(2deg)` },
    ],
    {
      duration: 1300,
      delay: T.gull,
      iterations: Infinity,
      direction: "alternate",
      easing: "ease-in-out",
    },
  );
  // Wing beats: two quick folds, then a glide, about every 2.6s.
  sceneAnimate(
    els.seagull.querySelector("img"),
    [
      { transform: "scaleY(1) translateY(0)", offset: 0 },
      { transform: "scaleY(.7) translateY(2px)", offset: 0.06 },
      { transform: "scaleY(1.06) translateY(-1px)", offset: 0.12 },
      { transform: "scaleY(.74) translateY(2px)", offset: 0.18 },
      { transform: "scaleY(1) translateY(0)", offset: 0.25 },
      { transform: "scaleY(1) translateY(0)", offset: 1 },
    ],
    {
      duration: 2600,
      delay: T.gull + 600,
      iterations: Infinity,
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
  bob("sun", T.idle, 5200, 4);
  bob("boy", T.idle, 3400, 3);
  sway("lion", T.idle + 300, 3800, 1.2);
  if (P) {
    sway("elephant", T.idle + 600, 4200, 1);
    bob("chameleon", T.idle + 200, 3000, 3);
    sway("dog", T.idle + 900, 2600, 1.5);
  }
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

// Move every animation to scene time `at`. Ones already over are dropped:
// they would replay from the start if a paused one were play()ed (auto-rewind),
// and their end state is the element's own style anyway.
function sceneSeek(at) {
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

function sceneIdleTime(mode) {
  return SCENE_TIME[mode].idle;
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
  if (at === null) at = scene.intro ? 0 : sceneIdleTime(g.mode);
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
    if (scene.geo) sceneSeek(sceneIdleTime(scene.geo.mode));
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
    // pixels. (The phone placeholder in <picture> is a real 1x1 picture.)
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
  }),
  // Hold the whole scene at scene time `ms` (tests, screenshots).
  freeze: (ms) => {
    scene.frozen = true;
    scene.anims.forEach((a) => {
      a.pause();
      a.currentTime = ms;
    });
  },
};
