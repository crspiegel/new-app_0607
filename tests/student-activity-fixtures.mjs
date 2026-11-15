// Shared fixtures of the D91 views (tests/student-activity-view.spec.js and
// the local screenshot script): members, classes and D90 log rows on top of
// tests/lms-admin-stub.mjs's seed. "Today" = Thursday 2026-11-12 09:30 KST
// (this week = 11-09 Mon .. 11-15 Sun). Not a spec file itself.

export const NOW = new Date("2026-11-12T09:30:00+09:00");
export const U = (n) =>
  `11111111-1111-4111-8111-${String(n).padStart(12, "0")}`;
export const KID = {
  hajun: U(1),
  seoa: U(2),
  doyun: U(3),
  haeun: U(4),
  sua: U(5),
  off: U(6),
  bkid: U(7),
};
const member = (id, login, name, branch = "br-a", active = true) => ({
  member_id: id,
  login_id: login,
  role: 3,
  branch_id: branch,
  display_name: name,
  active,
  locked_until: null,
});
// Class A1 (teacher ta1): 김하준, 이서아, 임하은, 오수아 (+ the seed's 학생1 and
// 잠긴학생, + an inactive one); A2 (ta2): 박도윤; branch B: B학생.
export const MEMBERS = [
  member(KID.hajun, "hajun01", "김하준"),
  member(KID.seoa, "seoa02", "이서아"),
  member(KID.doyun, "doyun03", "박도윤"),
  member(KID.haeun, "haeun10", "임하은"),
  member(KID.sua, "sua12", "오수아"),
  member(KID.off, "off99", "퇴원생", "br-a", false),
  member(KID.bkid, "bkid01", "B학생", "br-b"),
];
export const CLASS_MEMBERS = [
  ["c-a1", KID.hajun],
  ["c-a1", KID.seoa],
  ["c-a2", KID.doyun],
  ["c-a1", KID.haeun],
  ["c-a1", KID.sua],
  ["c-a1", KID.off],
  ["c-b", KID.bkid],
].map(([class_id, member_id]) => ({ class_id, member_id }));
export const XSS = "<img src=x onerror=window.__xss=1><b>I Like School</b>";
export const at = (day, time) => `2026-11-${day}T${time}:00+09:00`;
export const V = {
  kind: "video",
  level: "level-1",
  month: "November",
  book: 1,
};
export const ACTIVITY = [
  // 김하준 — this week: 3 days, 6 videos (4 to the end), 16 min, 2 games
  { member_id: KID.hajun, kind: "login", started_at: at("12", "09:10") },
  {
    member_id: KID.hajun,
    ...V,
    slot: "w2-Thu",
    label: "Opening Song",
    video_kind: "vimeo",
    played_sec: 178,
    duration_sec: 185,
    started_at: at("12", "09:11"),
  },
  {
    member_id: KID.hajun,
    ...V,
    slot: "w2-Thu",
    label: "Story Time",
    video_kind: "vimeo",
    played_sec: 400,
    duration_sec: 430,
    started_at: at("12", "09:15"),
  },
  {
    member_id: KID.hajun,
    kind: "game",
    level: "level-1",
    month: "November",
    book: 1,
    slot: "game",
    label: "I Sit Game",
    visible_sec: 360,
    started_at: at("12", "09:23"),
  },
  { member_id: KID.hajun, kind: "visit", started_at: at("11", "19:02") },
  {
    member_id: KID.hajun,
    ...V,
    slot: "w2-Wed",
    label: "Phonics Chant",
    video_kind: "youtube",
    played_sec: 72,
    duration_sec: 160,
    started_at: at("11", "19:03"),
  },
  {
    member_id: KID.hajun,
    ...V,
    slot: "w2-Wed",
    label: "Phonics Chant",
    video_kind: "youtube",
    played_sec: 160,
    duration_sec: 160,
    started_at: at("11", "19:05"),
  },
  {
    member_id: KID.hajun,
    ...V,
    slot: "w2-Wed",
    label: "Story page",
    video_kind: "page",
    visible_sec: 300,
    started_at: at("11", "19:10"),
  },
  { member_id: KID.hajun, kind: "login", started_at: at("10", "18:30") },
  {
    member_id: KID.hajun,
    ...V,
    slot: "w2-Tue",
    label: "Good Morning Song",
    video_kind: "vimeo",
    played_sec: 200,
    duration_sec: 210,
    started_at: at("10", "18:31"),
  },
  {
    member_id: KID.hajun,
    kind: "game",
    level: "level-1",
    month: "November",
    book: 2,
    slot: "game2",
    label: XSS,
    visible_sec: 660,
    started_at: at("10", "18:36"),
  },
  // 김하준 — last week
  { member_id: KID.hajun, kind: "login", started_at: at("03", "08:00") },
  {
    member_id: KID.hajun,
    ...V,
    slot: "w1-Tue",
    label: "Hello Song",
    video_kind: "vimeo",
    played_sec: 60,
    duration_sec: 120,
    started_at: at("03", "08:01"),
  },
  // 이서아 — yesterday; 임하은 — last week only; 오수아 — never
  { member_id: KID.seoa, kind: "login", started_at: at("11", "08:40") },
  {
    member_id: KID.seoa,
    ...V,
    slot: "w2-Wed",
    label: "Opening Song",
    video_kind: "vimeo",
    played_sec: 100,
    duration_sec: 185,
    started_at: at("11", "08:41"),
  },
  { member_id: KID.haeun, kind: "login", started_at: at("03", "17:00") },
  // other teacher's / other branch's students
  { member_id: KID.doyun, kind: "login", started_at: at("12", "08:00") },
  { member_id: KID.bkid, kind: "login", started_at: at("12", "08:05") },
];
