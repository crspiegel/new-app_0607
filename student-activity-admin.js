/* 학생 활동 (D91, 2026-11-14): the admin menu '학생 활동' — what the
   students of the caller's scope did on the site while signed in (the D90
   log). Classic script after lms-admin.js (one shared global scope): it
   reads sb, adminRole, adminViewsAllowed, adminAddress, setAdminView,
   levelInfo, monthNumber and registers adminViewOpeners.activity.

   #admin/activity = the list (A안: one row per student — period, branch /
   class, a summary of four, sort, "only those without a visit", search; a
   card list on a narrow box). #admin/activity/<member_id> = one student
   (the same page from 회원 관리 [활동]). Opening a student = a new history
   entry that remembers where it came from (history.state), so its back
   link and Back both return there; an address of a student outside the
   caller's scope (the server answers NULL) is rewritten to the list.

   The server decides the scope and does the counting (migration.sql
   "Student activity views"); this page only shows the answer. Every word
   that came from the log — above all `label`, which the student's own
   browser sent (D90 review M1) — goes in with textContent only; this file
   builds every element with createElement and never sets innerHTML. */

/* exported craActivity */

const SA_ZONE = "Asia/Seoul";
const SA_PAGE = 200; // detail rows per request (more = 더 불러오기)
const SA_DAYS = ["일", "월", "화", "수", "목", "금", "토"];
const SA_MAX_SPAN = 366; // the server's longest period (days between ends)
const SA_PERIOD_WORD = {
  week: "이번 주",
  last: "지난 주",
  month: "이번 달",
  custom: "기간 중",
};
const SA_KINDS = [
  ["", "전체"],
  ["video", "영상"],
  ["game", "게임"],
  ["login", "접속"],
];
const SA_TAG = { login: "접속", visit: "접속", video: "영상", game: "게임" };
const SA_MSG = {
  loading: "불러오는 중…",
  failed: "목록을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.",
  empty: "이 조건에 맞는 학생이 없어요.",
  noClass: "맡은 반이 없어요.",
  noRows: "이 기간에 기록이 없어요.",
  hidden: "그 학생의 활동은 볼 수 없어요.",
  span: "시작과 끝 날짜를 고르세요 (최대 1년).",
};

const saEl = (id) => document.getElementById(id);
const saStatus = saEl("saStatus");
const saListScreen = saEl("saList");
const saDetailScreen = saEl("saDetail");
const saPeriodBtns = document.querySelectorAll("[data-sa-period]");
const saRange = saEl("saRange");
const saBranchRow = saEl("saBranchRow");
const saBranch = saEl("saBranch");
const saClassRow = saEl("saClassRow");
const saClass = saEl("saClass");
const saSearch = saEl("saSearch");
const saCustom = saEl("saCustom");
const saFrom = saEl("saFrom");
const saTo = saEl("saTo");
const saCustomNote = saEl("saCustomNote");
const saIdleOnly = saEl("saIdleOnly");
const saSort = saEl("saSort");
const saListBody = saEl("saListBody");
const saBack = saEl("saBack");
const saBackText = saEl("saBackText");
const saName = saEl("saName");
const saSub = saEl("saSub");
const saDetailPeriod = saEl("saDetailPeriod");
const saDetailSummary = saEl("saDetailSummary");
const saKinds = saEl("saKinds");
const saDays = saEl("saDays");
const saMore = saEl("saMore");

const sa = {
  want: null, // the student the next opening should show (null = the list)
  period: "week", // week | last | month | custom
  custom: null, // { from, to } (YYYY-MM-DD, KST) for "custom"
  branch: "", // the top admin's branch
  klass: "", // "" = 전체 반 (branch / admin), else a class id
  options: null, // student_activity_options()
  rows: [], // the list's rows (student_activity_list)
  cache: { key: "", rows: null },
  account: 0, // +1 at every log out (the list cache is per account)
  listSeq: 0,
  optSeq: 0,
  detail: null, // { id, period, kind, rows, more, seq }
  detailSeq: 0,
};

/* ---- KST days ------------------------------------------------------------ */

const saPad = (n) => String(n).padStart(2, "0");
const saKstFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: SA_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

// A moment → its KST { day: "YYYY-MM-DD", time: "HH:MM" }.
function saKst(moment) {
  const parts = {};
  saKstFormat.formatToParts(moment).forEach((p) => {
    parts[p.type] = p.value;
  });
  return {
    day: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${parts.hour}:${parts.minute}`,
  };
}

const saToday = () => saKst(new Date()).day;
const saUtc = (day) => {
  const [y, m, d] = day.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
};
const saDayOf = (ms) => new Date(ms).toISOString().slice(0, 10);
const saAddDays = (day, n) => saDayOf(saUtc(day) + n * 86400000);
const saWeekday = (day) => new Date(saUtc(day)).getUTCDay();
const saSpan = (from, to) => Math.round((saUtc(to) - saUtc(from)) / 86400000);

// The days a period covers (Mon–Sun weeks, KST), both ends included.
function saPeriodRange(period, today = saToday()) {
  const monday = saAddDays(today, -((saWeekday(today) + 6) % 7));
  if (period === "week") return { from: monday, to: saAddDays(monday, 6) };
  if (period === "last") {
    return { from: saAddDays(monday, -7), to: saAddDays(monday, -1) };
  }
  if (period === "month") {
    const [y, m] = today.split("-").map(Number);
    return {
      from: `${y}-${saPad(m)}-01`,
      to: saDayOf(Date.UTC(y, m, 0)),
    };
  }
  return null; // "all" (the detail) / an unset custom period
}

// "11.10 (월)" — with the year when it is not this year's.
function saDayText(day, { weekday = true, today = saToday() } = {}) {
  const [y, m, d] = day.split("-");
  const date = y === today.slice(0, 4) ? `${m}.${d}` : `${y}.${m}.${d}`;
  return weekday ? `${date} (${SA_DAYS[saWeekday(day)]})` : date;
}

function saRangeText(period, range, weekday = period !== "month") {
  if (!range) return "";
  return `${saDayText(range.from, { weekday })} – ${saDayText(range.to, { weekday })}`;
}

// The last login / visit: "오늘 09:12", "어제 19:40", "11.11 (화)".
function saSeenText(iso, today = saToday()) {
  if (!iso) return "접속 기록 없음";
  const at = saKst(new Date(iso));
  if (at.day === today) return `오늘 ${at.time}`;
  if (at.day === saAddDays(today, -1)) return `어제 ${at.time}`;
  return saDayText(at.day, { today });
}

/* ---- numbers -------------------------------------------------------------- */

const saInt = (v) => Math.max(0, Math.floor(Number(v) || 0));

// Watched time (D91-4): "46분", "1시간 12분", 0 → "—".
function saDuration(sec) {
  const s = saInt(sec);
  if (!s) return "—";
  if (s < 60) return "1분 미만";
  const min = Math.floor(s / 60);
  const h = Math.floor(min / 60);
  if (!h) return `${min}분`;
  return min % 60 ? `${h}시간 ${min % 60}분` : `${h}시간`;
}

// A player position: "2:58", "1:02:05".
function saClock(sec) {
  const s = saInt(sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h}:${saPad(m)}:${saPad(s % 60)}` : `${m}:${saPad(s % 60)}`;
}

// Seconds a window was on screen: "창 39초", "창 6분".
function saWindowText(sec) {
  const s = saInt(sec);
  if (s < 60) return `창 ${s}초`;
  return `창 ${saDuration(s)}`;
}

/* ---- small DOM builders (text only) -------------------------------------- */

function saNode(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

function saIcon(paths, className = "sa-icon") {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("class", className);
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  paths.forEach((d) => {
    const path = document.createElementNS(ns, "path");
    path.setAttribute("d", d);
    svg.append(path);
  });
  return svg;
}

function saSetStatus(text) {
  if (saStatus) saStatus.textContent = text || "";
}

function saOption(value, text) {
  const option = document.createElement("option");
  option.value = value;
  option.textContent = text;
  return option;
}

// Fill a <select>; keep `value` when offered, else the first option.
function saFill(select, options, value) {
  if (!select) return "";
  select.replaceChildren(...options.map(([v, t]) => saOption(v, t)));
  const keep = options.some(([v]) => v === value) ? value : options[0]?.[0];
  select.value = keep ?? "";
  return select.value;
}

const saNameOf = (r) => r.display_name || r.login_id || "";

/* ---- where a row was (never the raw keys) -------------------------------- */

// "Level 1 · 3월 · Week 1 · Mon" from the row's level / month / slot (a
// toolbar slot of a two-book level adds "Book n"). Unknown values are left
// out — a stored key never shows as it is.
function saWhere(row) {
  const parts = [];
  const level = levelInfo(row.level);
  if (level) parts.push(level.label);
  const month = monthNumber(row.month);
  if (month) parts.push(`${month}월`);
  const week = /^w([1-4])-(Mon|Tue|Wed|Thu|Fri)$/.exec(row.slot || "");
  if (week) {
    parts.push(`Week ${week[1]}`, week[2]);
  } else if (
    level &&
    row.level !== "beginner" &&
    (row.book === 1 || row.book === 2)
  ) {
    parts.push(`Book ${row.book}`);
  }
  return parts.join(" · ");
}

function saTitleOf(row) {
  if (row.kind === "login") return "로그인";
  if (row.kind === "visit") return "접속 (로그인 유지)";
  if (row.label) return row.label;
  return row.kind === "game" ? "게임" : "영상";
}

/* ---- the list ------------------------------------------------------------- */

function saRange0() {
  if (sa.period === "custom") return sa.custom;
  return saPeriodRange(sa.period);
}

function saRenderPeriod() {
  saPeriodBtns.forEach((btn) => {
    btn.setAttribute(
      "aria-pressed",
      String(btn.dataset.saPeriod === sa.period),
    );
  });
  const range = saRange0();
  if (saRange) {
    saRange.textContent = range
      ? saRangeText(sa.period, range)
      : "날짜를 고르세요";
  }
  if (saCustom) saCustom.hidden = sa.period !== "custom";
}

// The branch / class pickers from student_activity_options().
function saRenderPickers() {
  const o = sa.options || { all_classes: false, branches: [], classes: [] };
  const isTop = adminRole() === "admin";
  if (saBranchRow) saBranchRow.hidden = !isTop;
  if (isTop) {
    sa.branch = saFill(
      saBranch,
      o.branches.map((b) => [b.id, `${b.name} (${b.students}명)`]),
      sa.branch,
    );
  }
  const branch = isTop
    ? o.branches.find((b) => b.id === sa.branch)
    : o.branches[0];
  const classes = o.classes.filter((k) => !isTop || k.branch_id === sa.branch);
  const choices = classes.map((k) => [
    k.id,
    `${k.name} (${k.active ? "" : "비활성 · "}${k.students}명)`,
  ]);
  if (o.all_classes) {
    choices.unshift(["", `전체 반 (${branch ? branch.students : 0}명)`]);
  }
  if (saClassRow) saClassRow.hidden = !choices.length;
  sa.klass = saFill(saClass, choices, sa.klass);
}

function saListKey(range) {
  return JSON.stringify([adminRole(), sa.account, range, sa.branch, sa.klass]);
}

async function saLoadList() {
  const seq = (sa.listSeq += 1);
  saRenderPeriod();
  const range = saRange0();
  const o = sa.options;
  if (!o || !sb) {
    // the pickers are still on their way (saShowList loads the list then)
    saListMessage(sb ? SA_MSG.loading : SA_MSG.failed);
    return;
  }
  if (adminRole() === "teacher" && !o.classes.length) {
    sa.rows = [];
    saRenderList(SA_MSG.noClass);
    return;
  }
  if (!range) {
    sa.rows = [];
    saRenderList(SA_MSG.span);
    return;
  }
  const key = saListKey(range);
  if (sa.cache.key === key && sa.cache.rows) {
    sa.rows = sa.cache.rows; // Back to the list: the last answer at once
    saRenderList();
  } else {
    sa.rows = [];
    saListMessage(SA_MSG.loading);
  }
  const { data, error } = await sb.rpc("student_activity_list", {
    p_from: range.from,
    p_to: range.to,
    p_branch_id: adminRole() === "admin" ? sa.branch || null : null,
    p_class_id: sa.klass || null,
  });
  if (seq !== sa.listSeq) return; // a newer choice is on its way
  if (error || !Array.isArray(data)) {
    sa.rows = [];
    sa.cache = { key: "", rows: null };
    saListMessage(SA_MSG.failed);
    return;
  }
  sa.rows = data;
  sa.cache = { key, rows: data };
  saRenderList();
}

function saListMessage(text) {
  saRenderSummary([]);
  if (saListBody) {
    saListBody.replaceChildren(saNode("p", "sa-empty", text));
  }
}

function saRenderSummary(rows) {
  const total = rows.length;
  const visited = rows.filter((r) => r.days > 0).length;
  const sum = (k) => rows.reduce((n, r) => n + saInt(r[k]), 0);
  const put = (id, value, unit) => {
    const box = saEl(id);
    if (!box) return;
    box.replaceChildren(document.createTextNode(String(value)));
    if (unit) box.append(" ", saNode("span", "sa-card-unit", unit));
  };
  put("saSumVisited", visited, `/ ${total}명`);
  put("saSumTime", saDuration(sum("watched_sec")));
  put("saSumDone", sum("completed"), `/ 연 영상 ${sum("videos")}개`);
  put("saSumIdle", `${total - visited}명`);
  const idleLabel = saEl("saSumIdleLabel");
  if (idleLabel) {
    idleLabel.textContent = `${SA_PERIOD_WORD[sa.period]} 접속 없음`;
  }
}

function saSorted(rows) {
  const name = (a, b) => saNameOf(a).localeCompare(saNameOf(b), "ko");
  const at = (r) => (r.last_seen_at ? Date.parse(r.last_seen_at) : -Infinity);
  const how = saSort ? saSort.value : "last";
  return rows.slice().sort((a, b) => {
    if (how === "time") {
      return saInt(b.watched_sec) - saInt(a.watched_sec) || name(a, b);
    }
    if (how === "name") return name(a, b);
    return at(b) - at(a) || name(a, b);
  });
}

function saFiltered() {
  const query = (saSearch ? saSearch.value : "").trim().toLowerCase();
  const idleOnly = Boolean(saIdleOnly && saIdleOnly.checked);
  return saSorted(
    sa.rows.filter(
      (r) =>
        (!idleOnly || !(r.days > 0)) &&
        (!query ||
          String(r.login_id || "")
            .toLowerCase()
            .includes(query) ||
          String(r.display_name || "")
            .toLowerCase()
            .includes(query)),
    ),
  );
}

const SA_COLS = [
  ["학생", "sa-col-name"],
  ["마지막 접속", "sa-col-seen"],
  ["접속일", "sa-col-num"],
  ["연 영상", "sa-col-num"],
  ["끝까지 봄", "sa-col-done"],
  ["시청 시간", "sa-col-time"],
  ["게임", "sa-col-num"],
  ["", "sa-col-more"],
];

function saStudentCell(r, idle) {
  const box = saNode("span", "sa-student");
  box.append(saNode("strong", "sa-student-name", saNameOf(r)));
  if (r.display_name) box.append(saNode("span", "sa-student-id", r.login_id));
  if (idle) box.append(saNode("span", "sa-idle-chip", "접속 없음"));
  return box;
}

function saDoneCell(r) {
  const box = saNode("span", "sa-done");
  if (!r.videos) {
    box.textContent = "—";
    return box;
  }
  const bar = saNode("span", "sa-bar");
  bar.setAttribute("aria-hidden", "true");
  const fill = saNode("span", "sa-bar-fill");
  fill.style.width = `${Math.round((saInt(r.completed) / saInt(r.videos)) * 100)}%`;
  bar.append(fill);
  box.append(bar, `${saInt(r.completed)}개`);
  return box;
}

function saDetailButton(r, className, content) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = className;
  button.dataset.memberId = r.member_id;
  button.setAttribute("aria-label", `${saNameOf(r)} 활동 자세히`);
  button.append(...content);
  button.addEventListener("click", () => saOpenFrom(r.member_id, "list"));
  return button;
}

function saRenderList(emptyText) {
  saRenderSummary(sa.rows);
  if (!saListBody) return;
  const rows = saFiltered();
  if (!rows.length) {
    saListBody.replaceChildren(
      saNode("p", "sa-empty", emptyText || SA_MSG.empty),
    );
    return;
  }
  const today = saToday();

  // PC: a table
  const table = saNode("table", "sa-table");
  const head = saNode("thead");
  const headRow = saNode("tr");
  SA_COLS.forEach(([text, className]) => {
    const th = saNode("th", className, text);
    th.scope = "col";
    if (!text) th.append(saNode("span", "sa-sr", "자세히"));
    headRow.append(th);
  });
  head.append(headRow);
  const body = saNode("tbody");

  // narrow box: cards
  const cards = saNode("ul", "sa-cards");
  cards.setAttribute("aria-label", "학생 목록");

  rows.forEach((r) => {
    const idle = !(r.days > 0);
    const seen = saSeenText(r.last_seen_at, today);
    const tr = saNode("tr", idle ? "sa-row is-idle" : "sa-row");
    tr.dataset.memberId = r.member_id;
    const cell = (className, ...content) => {
      const td = saNode("td", className);
      td.append(...content);
      return td;
    };
    tr.append(
      cell("sa-col-name", saStudentCell(r, idle)),
      cell("sa-col-seen", seen),
      cell("sa-col-num", r.days > 0 ? `${r.days}일` : "—"),
      cell("sa-col-num", r.videos > 0 ? `${r.videos}개` : "—"),
      cell("sa-col-done", saDoneCell(r)),
      cell("sa-col-time", saDuration(r.watched_sec)),
      cell("sa-col-num", r.games > 0 ? `${r.games}회` : "—"),
      cell(
        "sa-col-more",
        saDetailButton(
          r,
          "adm-btn adm-btn-secondary adm-btn-small sa-more-btn",
          ["자세히"],
        ),
      ),
    );
    body.append(tr);

    const li = saNode("li", idle ? "sa-card is-idle" : "sa-card");
    li.dataset.memberId = r.member_id;
    const line1 = saNode("span", "sa-card-line");
    line1.append(
      saNode("strong", "sa-card-name", saNameOf(r)),
      saNode(
        "span",
        "sa-card-seen",
        idle && r.last_seen_at ? `접속 없음 · 마지막 ${seen}` : seen,
      ),
    );
    const line2 = saNode("span", "sa-card-stats");
    const stat = (label, value) => {
      const s = saNode("span", "sa-card-stat", `${label} `);
      s.append(saNode("b", "", value));
      return s;
    };
    line2.append(
      stat("접속", r.days > 0 ? `${r.days}일` : "—"),
      stat(
        "끝까지 봄",
        r.videos > 0 ? `${saInt(r.completed)}/${saInt(r.videos)}` : "—",
      ),
      stat("시청", saDuration(r.watched_sec)),
    );
    li.append(saDetailButton(r, "sa-card-btn", [line1, line2]));
    cards.append(li);
  });
  table.append(head, body);
  saListBody.replaceChildren(table, cards);
}

async function saShowList() {
  sa.detailSeq += 1; // an answer still on its way for a student: dropped
  sa.detail = null;
  if (saDetailScreen) saDetailScreen.hidden = true;
  if (saListScreen) saListScreen.hidden = false;
  if (!sb) {
    saListMessage(SA_MSG.failed);
    return;
  }
  // the pickers come with every opening (a class or student may have moved)
  const seq = (sa.optSeq += 1);
  if (!sa.options) saListMessage(SA_MSG.loading);
  const { data, error } = await sb.rpc("student_activity_options");
  if (seq !== sa.optSeq) return;
  if (error || !data || typeof data !== "object") {
    sa.options = null;
    saListMessage(SA_MSG.failed);
    return;
  }
  sa.options = {
    all_classes: Boolean(data.all_classes),
    branches: Array.isArray(data.branches) ? data.branches : [],
    classes: Array.isArray(data.classes) ? data.classes : [],
  };
  saRenderPickers();
  await saLoadList();
}

/* ---- one student ---------------------------------------------------------- */

// The detail's period: the list's (a chosen range stays as 선택한 기간).
function saDetailRange(period) {
  if (period === "all") return null;
  if (period === "custom") return sa.custom;
  return saPeriodRange(period);
}

function saRenderDetailPeriods(selected) {
  const options = [
    ["week", `이번 주 (${saRangeText("", saPeriodRange("week"), false)})`],
    ["last", `지난 주 (${saRangeText("", saPeriodRange("last"), false)})`],
    ["month", `이번 달 (${saRangeText("", saPeriodRange("month"), false)})`],
  ];
  if (sa.period === "custom" && sa.custom) {
    options.push([
      "custom",
      `선택한 기간 (${saRangeText("", sa.custom, false)})`,
    ]);
  }
  options.push(["all", "전체"]);
  return saFill(saDetailPeriod, options, selected);
}

function saCard(label, value, unit) {
  const card = saNode("div", "sa-card4");
  card.append(saNode("div", "sa-card-label", label));
  const big = saNode("div", "sa-card-value", value);
  if (unit) big.append(" ", saNode("span", "sa-card-unit", unit));
  card.append(big);
  return card;
}

function saRenderDetailHead(answer) {
  const s = answer.student || {};
  if (saName) saName.textContent = saNameOf(s);
  const classes = Array.isArray(s.classes) ? s.classes : [];
  if (saSub) {
    saSub.textContent = [
      s.login_id,
      classes.length ? classes.join(", ") : "반 없음",
    ]
      .filter(Boolean)
      .join(" · ");
  }
  const m = answer.summary || {};
  saDetailSummary.replaceChildren(
    saCard("마지막 접속", saSeenText(m.last_seen_at)),
    saCard("접속일", m.days > 0 ? `${saInt(m.days)}일` : "—"),
    saCard(
      "끝까지 본 영상",
      saInt(m.completed),
      `/ 연 영상 ${saInt(m.videos)}개`,
    ),
    saCard("영상 시청 시간", saDuration(m.watched_sec)),
    saCard(
      "게임",
      `${saInt(m.games)}회`,
      m.game_sec > 0 ? `· ${saDuration(m.game_sec)}` : "",
    ),
  );
}

function saRenderKinds(kind) {
  saKinds.querySelectorAll("button").forEach((btn) => {
    btn.setAttribute("aria-pressed", String(btn.dataset.saKind === kind));
  });
}

// One row of the log: time · kind · title + where · amount · result.
function saLogRow(row) {
  const item = saNode("div", `sa-log-row is-${row.kind}`);
  item.dataset.id = String(row.id);
  const at = saKst(new Date(row.started_at));
  item.append(saNode("span", "sa-log-time", at.time));
  const tag = saNode("span", "sa-log-tag");
  const tagKind = row.kind === "visit" ? "login" : row.kind;
  tag.append(saNode("span", `sa-tag sa-tag-${tagKind}`, SA_TAG[row.kind]));
  item.append(tag);
  const title = saNode("span", "sa-log-title");
  title.append(saNode("span", "sa-log-label", saTitleOf(row)));
  const where = saWhere(row);
  if (where && (row.kind === "video" || row.kind === "game")) {
    title.append(saNode("span", "sa-log-where", where));
  }
  item.append(title);

  let amount = "";
  const result = saNode("span", "sa-log-result");
  if (row.kind === "video" && row.video_kind === "page") {
    amount = saWindowText(row.visible_sec);
    result.append(saNode("span", "sa-res-na", "측정 불가"));
  } else if (row.kind === "video") {
    const length = saInt(row.duration_sec);
    amount = `${saClock(row.played_sec)} / ${length ? saClock(length) : "—"}`;
    if (row.completed === true) {
      const done = saNode("span", "sa-res-done");
      done.append(saIcon(["M20 6 9 17l-5-5"], "sa-check-icon"), "끝까지 봄");
      result.append(done);
    } else if (row.completed === false && length) {
      const pct = Math.floor((saInt(row.played_sec) * 100) / length);
      result.append(saNode("span", "sa-res-part", `${pct}%만 봄`));
    }
  } else if (row.kind === "game") {
    amount = saWindowText(row.visible_sec);
  }
  item.append(saNode("span", "sa-log-amount", amount), result);
  return item;
}

function saRenderDays() {
  const d = sa.detail;
  const today = saToday();
  const groups = [];
  d.rows.forEach((row) => {
    const day = saKst(new Date(row.started_at)).day;
    let group = groups[groups.length - 1];
    if (!group || group.day !== day) {
      group = { day, rows: [] };
      groups.push(group);
    }
    group.rows.push(row);
  });
  if (!groups.length) {
    saDays.replaceChildren(saNode("p", "sa-empty", SA_MSG.noRows));
  } else {
    saDays.replaceChildren(
      ...groups.map((g) => {
        const box = saNode("section", "sa-day");
        let head = saDayText(g.day, { today });
        if (g.day === today) head += " 오늘";
        else if (g.day === saAddDays(today, -1)) head += " 어제";
        box.append(saNode("h4", "sa-day-head", head));
        g.rows.forEach((row) => box.append(saLogRow(row)));
        return box;
      }),
    );
  }
  saMore.hidden = !d.more;
}

// Ask the server for one page of the student's rows (more = append).
async function saFetchDetail(more = false) {
  const d = sa.detail;
  if (!d || !sb) return;
  const seq = (sa.detailSeq += 1);
  const range = saDetailRange(d.period);
  const last = more ? d.rows[d.rows.length - 1] : null;
  if (more) saMore.disabled = true;
  const { data, error } = await sb.rpc("student_activity_detail", {
    p_member_id: d.id,
    p_from: range ? range.from : null,
    p_to: range ? range.to : null,
    p_kind: d.kind || null,
    p_before_at: last ? last.started_at : null,
    p_before_id: last ? last.id : null,
    p_limit: SA_PAGE,
  });
  if (seq !== sa.detailSeq || sa.detail !== d) return;
  saMore.disabled = false;
  if (error) {
    saDays.replaceChildren(saNode("p", "sa-empty", SA_MSG.failed));
    saMore.hidden = true;
    return;
  }
  if (!data) {
    // outside the scope (or no such student): the list, the address rewritten
    if (window.location.hash === `#admin/activity/${d.id}`) {
      window.history.replaceState(null, "", adminAddress("#admin/activity"));
    }
    saShowList();
    saSetStatus(SA_MSG.hidden);
    return;
  }
  const rows = Array.isArray(data.rows) ? data.rows : [];
  d.rows = more ? d.rows.concat(rows) : rows;
  d.more = Boolean(data.more);
  if (!more) saRenderDetailHead(data);
  if (saDetailScreen) saDetailScreen.hidden = false;
  saRenderDays();
}

function saShowDetail(id) {
  sa.listSeq += 1; // list answers still on their way: dropped
  sa.optSeq += 1;
  if (saListScreen) saListScreen.hidden = true;
  const from = window.history.state && window.history.state.craActivityFrom;
  if (saBackText) {
    saBackText.textContent =
      from === "members" ? "회원 관리" : "학생 활동 목록";
  }
  // nothing of an earlier student while this one loads
  if (saName) saName.textContent = "";
  if (saSub) saSub.textContent = "";
  saDetailSummary.replaceChildren();
  saDays.replaceChildren(saNode("p", "sa-empty", SA_MSG.loading));
  saMore.hidden = true;
  const period = saRenderDetailPeriods(
    sa.period === "custom" && sa.custom ? "custom" : sa.period,
  );
  sa.detail = { id, period, kind: "", rows: [], more: false };
  saRenderKinds("");
  if (saDetailScreen) saDetailScreen.hidden = false;
  saFetchDetail();
}

/* ---- moving around -------------------------------------------------------- */

// A new history entry for a student's page that remembers where it came
// from ("list" | "members"); then that page.
function saOpenFrom(id, from) {
  if (!adminViewsAllowed().includes("activity")) return;
  window.history.pushState(
    { craActivityFrom: from },
    "",
    adminAddress(`#admin/activity/${id}`),
  );
  saSetStatus("");
  if (from === "members") {
    sa.want = id;
    setAdminView("activity"); // its opener shows sa.want
  } else {
    saShowDetail(id);
  }
}

// adminViewOpeners.activity: the student asked for, or the list.
function saOpen() {
  const id = sa.want;
  sa.want = null;
  saSetStatus("");
  if (id) saShowDetail(id);
  else saShowList();
}

if (saBack) {
  saBack.addEventListener("click", () => {
    const from = window.history.state && window.history.state.craActivityFrom;
    if (from === "list" || from === "members") {
      window.history.back(); // the entry below is that screen
      return;
    }
    // opened by its address: the list as a new entry
    window.history.pushState(null, "", adminAddress("#admin/activity"));
    saSetStatus("");
    saShowList();
  });
}

saPeriodBtns.forEach((btn) => {
  btn.addEventListener("click", () => {
    const period = btn.dataset.saPeriod;
    if (period === "custom") {
      sa.custom = sa.custom || saRange0() || saPeriodRange("week");
      if (saFrom) saFrom.value = sa.custom.from;
      if (saTo) saTo.value = sa.custom.to;
      if (saCustomNote) saCustomNote.textContent = "";
    }
    sa.period = period;
    saLoadList();
  });
});

function saCustomChanged() {
  const from = saFrom ? saFrom.value : "";
  const to = saTo ? saTo.value : "";
  const ok =
    /^\d{4}-\d{2}-\d{2}$/.test(from) &&
    /^\d{4}-\d{2}-\d{2}$/.test(to) &&
    saSpan(from, to) >= 0 &&
    saSpan(from, to) <= SA_MAX_SPAN;
  if (saCustomNote) saCustomNote.textContent = ok ? "" : SA_MSG.span;
  if (!ok) return;
  sa.custom = { from, to };
  saLoadList();
}
if (saFrom) saFrom.addEventListener("change", saCustomChanged);
if (saTo) saTo.addEventListener("change", saCustomChanged);

if (saBranch) {
  saBranch.addEventListener("change", () => {
    sa.branch = saBranch.value;
    sa.klass = "";
    saRenderPickers();
    saLoadList();
  });
}
if (saClass) {
  saClass.addEventListener("change", () => {
    sa.klass = saClass.value;
    saLoadList();
  });
}
[saSearch, saIdleOnly, saSort].forEach((el) => {
  if (!el) return;
  el.addEventListener(el === saSearch ? "input" : "change", () =>
    saRenderList(),
  );
});

if (saDetailPeriod) {
  saDetailPeriod.addEventListener("change", () => {
    if (!sa.detail) return;
    sa.detail = { ...sa.detail, period: saDetailPeriod.value, rows: [] };
    saDays.replaceChildren(saNode("p", "sa-empty", SA_MSG.loading));
    saMore.hidden = true;
    saFetchDetail();
  });
}

if (saKinds) {
  SA_KINDS.forEach(([kind, label]) => {
    const btn = saNode("button", "sa-kind", label);
    btn.type = "button";
    btn.dataset.saKind = kind;
    btn.setAttribute("aria-pressed", String(kind === ""));
    btn.addEventListener("click", () => {
      if (!sa.detail || sa.detail.kind === kind) return;
      sa.detail = { ...sa.detail, kind, rows: [] };
      saRenderKinds(kind);
      saDays.replaceChildren(saNode("p", "sa-empty", SA_MSG.loading));
      saMore.hidden = true;
      saFetchDetail();
    });
    saKinds.append(btn);
  });
}
if (saMore) saMore.addEventListener("click", () => saFetchDetail(true));

adminViewOpeners.activity = saOpen;

// This script comes last: on a load the admin address may already have been
// followed (app.js, after the sign-in check) while it was still on its way —
// the view is up without its opener having run. Show what the address says.
if (
  adminCurrentView === "activity" &&
  document.body.dataset.screen === "admin"
) {
  const route = adminRouteOf(window.location.hash);
  sa.want = route ? route.student : null;
  saOpen();
}

// Log out / [로그인 화면으로] (app.js): forget everything of this account —
// its students, numbers, pickers and any answer still on its way — so the
// next account in this tab never sees them, not even while its own load.
function saReset() {
  sa.account += 1;
  sa.listSeq += 1;
  sa.optSeq += 1;
  sa.detailSeq += 1;
  sa.want = null;
  sa.options = null;
  sa.rows = [];
  sa.cache = { key: "", rows: null };
  sa.detail = null;
  sa.branch = "";
  sa.klass = "";
  sa.period = "week";
  sa.custom = null;
  saSetStatus("");
  saRenderSummary([]);
  [saListBody, saDays, saDetailSummary, saBranch, saClass].forEach((el) => {
    if (el) el.replaceChildren();
  });
  if (saName) saName.textContent = "";
  if (saSub) saSub.textContent = "";
  if (saSearch) saSearch.value = "";
  if (saIdleOnly) saIdleOnly.checked = false;
  if (saSort) saSort.value = "last";
  if (saMore) saMore.hidden = true;
  if (saDetailScreen) saDetailScreen.hidden = true;
  if (saListScreen) saListScreen.hidden = false;
  saRenderPeriod();
}

// app.js adminFollowRoute: `want` before it opens the view (the opener shows
// that student), `open` when the view is already up (Back / Forward between
// the list and a student). lms-admin.js: `openFrom` for 회원 관리 [활동].
// app.js log out: `reset`.
window.craActivity = {
  reset: saReset,
  want(id) {
    sa.want = id || null;
  },
  open: saOpen,
  openFrom: saOpenFrom,
  // for the tests: the pure helpers
  periodRange: saPeriodRange,
  where: saWhere,
  seenText: saSeenText,
  duration: saDuration,
};
