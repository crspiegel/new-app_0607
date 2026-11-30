// D95 (2026-11-30): a stand-in for the Bunny Stream embed page
// (player.mediadelivery.net/embed/<library>/<video>), served by page.route,
// so no spec ever reaches Bunny. It answers the player.js messages the way
// the player.js Receiver does (github.com/embedly/player.js 0.1.0
// src/receiver.js, the format Bunny's player speaks): it only reads
// messages from its parent's origin (document.referrer), sends "ready" once
// loaded (again when asked), sends an event only to the listeners that
// asked for it, and fires play / pause like a real video when told to. The
// spec drives it inside the frame: window.__bunny.emit(name, value) and
// window.__bunny.got (every method it received, in order). Checked against
// the real player (D95-2, 2026-11-30, the owner's test video): "ready" comes
// unasked (no listener id) with the lists below; timeupdate = {seconds,
// duration} about every 0.27 s; progress = {percent 0..100, seconds,
// duration}; getDuration answered 0 before the video loaded, so the site
// does not ask it. Not a spec file itself.

export const BUNNY_ROUTE = /^https:\/\/(player|iframe)\.mediadelivery\.net\//;
// made-up numbers (a public repo: no real library or video id here)
export const BUNNY_LIBRARY = "123456";
export const BUNNY_ID = "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
export const BUNNY_PLAY = `https://player.mediadelivery.net/play/${BUNNY_LIBRARY}/${BUNNY_ID}`;
export const BUNNY_EMBED = `https://player.mediadelivery.net/embed/${BUNNY_LIBRARY}/${BUNNY_ID}`;
export const BUNNY_ALLOW =
  "autoplay; fullscreen; picture-in-picture; encrypted-media";

const receiver = ({ ready }) => `
  (() => {
    const parent = document.referrer ? new URL(document.referrer).origin : "";
    const listeners = {};
    const b = (window.__bunny = { got: [], ids: {}, isReady: false });
    const send = (event, value, listener) => {
      const data = { context: "player.js", version: "0.0.11", event };
      if (value !== undefined && value !== null) data.value = value;
      if (listener !== undefined && listener !== null) data.listener = listener;
      window.parent.postMessage(JSON.stringify(data), parent || "*");
    };
    b.emit = (event, value) => {
      (listeners[event] || []).forEach((id) => send(event, value, id));
    };
    b.ready = () => {
      b.isReady = true;
      const value = { src: String(location), events: ["ready", "play", "pause",
        "ended", "timeupdate", "progress", "seeked", "error", "playbackratechange"],
        methods: ["play", "pause", "getPaused", "mute", "unmute", "getMuted",
        "setVolume", "getVolume", "getDuration", "setCurrentTime", "getCurrentTime",
        "setLoop", "getLoop", "removeEventListener", "addEventListener",
        "setPlaybackRate", "getPlaybackRate", "playbackRate"] };
      if (listeners.ready && listeners.ready.length) b.emit("ready", value);
      else send("ready", value);
    };
    window.addEventListener("message", (e) => {
      if (e.origin !== parent) return;
      let data;
      try { data = typeof e.data === "string" ? JSON.parse(e.data) : e.data; }
      catch { return; }
      if (!data || data.context !== "player.js" || !data.method) return;
      b.got.push(data.value === undefined ? { method: data.method }
                                         : { method: data.method, value: data.value });
      const id = data.listener === undefined ? null : data.listener;
      if (data.method === "addEventListener") {
        (listeners[data.value] = listeners[data.value] || []).push(id);
        b.ids[data.value] = id; // the spec forges messages with it
        if (data.value === "ready" && b.isReady) b.ready();
      } else if (data.method === "removeEventListener") {
        listeners[data.value] = (listeners[data.value] || []).filter((x) => x !== id);
      } else if (data.method === "play") {
        b.emit("play");
      } else if (data.method === "pause") {
        b.emit("pause");
      }
    });
    ${ready ? "b.ready();" : ""}
  })();`;

export const fakeBunnyHtml = ({ ready = true } = {}) =>
  `<!doctype html><html><head><meta charset="utf-8"></head>` +
  `<body style="margin:0;background:#123">` +
  `<p style="color:#fff">bunny stand-in</p>` +
  `<script>${receiver({ ready })}</script></body></html>`;

// Serve the stand-in for every Bunny embed address; returns the requested
// URLs (the specs check that nothing else is asked of Bunny).
export async function fakeBunny(page, options = {}) {
  const requests = [];
  await page.route(BUNNY_ROUTE, (route) => {
    requests.push(route.request().url());
    return route.fulfill({
      contentType: "text/html",
      body: fakeBunnyHtml(options),
    });
  });
  return requests;
}

// The stand-in frame (the first Bunny frame on the page).
export function bunnyFrame(page) {
  return page.frames().find((f) => BUNNY_ROUTE.test(f.url())) || null;
}

// What the stand-in received so far (methods only).
export async function bunnyGot(page) {
  const frame = bunnyFrame(page);
  return frame ? frame.evaluate(() => window.__bunny.got) : [];
}

export async function bunnyEmit(page, event, value) {
  const frame = bunnyFrame(page);
  await frame.evaluate(([e, v]) => window.__bunny.emit(e, v), [event, value]);
}
