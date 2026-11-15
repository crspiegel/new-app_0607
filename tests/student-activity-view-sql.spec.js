import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { SUPABASE_SHIM, lastRows } from "./sql-shim.mjs";

// Student activity, step 2 — the views (D91, PM brief 2026-11-14): the
// "Student activity views" block of supabase/migration.sql in PGlite — never
// against the live project. Callers are simulated the way PostgREST runs
// them: a role, request.headers (x-lms-token) and request.jwt.claims. Who
// sees whom is the server's call (D91-2): a teacher → the active students of
// the classes it teaches, a branch account → of its branch, the top admin →
// all; anyone else and anything outside → an empty answer. Counting (D91-4)
// and the KST days of a period are checked on fixed rows.

const MIGRATION = readFileSync(path.resolve("supabase/migration.sql"), "utf8");
const VERIFY_VIEW = readFileSync(
  path.resolve("supabase/lms/verify-student-activity-view.sql"),
  "utf8",
);
const VERIFY_LOG = readFileSync(
  path.resolve("supabase/lms/verify-student-activity.sql"),
  "utf8",
);
const ADMIN_UID = "00000000-0000-4000-8000-0000000000ad";

const lit = (v) => {
  if (v === null || v === undefined) return "null";
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  return `'${String(v).replace(/'/g, "''")}'`;
};

// One caller, one transaction: rows of the last statement in `sql`.
async function as(db, { role = "anon", token = null, uid = null }, sql) {
  const headers = JSON.stringify(token ? { "x-lms-token": token } : {});
  const claims = uid ? JSON.stringify({ sub: uid, role: "authenticated" }) : "";
  try {
    const results = await db.exec(`begin; set local role ${role};
      select set_config('request.headers', '${headers}', true),
             set_config('request.jwt.claims', '${claims}', true);
      ${sql};
      commit;`);
    return results[results.length - 2].rows;
  } catch (error) {
    await db.exec("rollback");
    throw error;
  }
}
const argList = (args) =>
  Object.entries(args)
    .map(([k, v]) => `${k} => ${lit(v)}`)
    .join(", ");
// a jsonb function → its value
const call = async (db, who, fn, args = {}) =>
  (await as(db, who, `select public.${fn}(${argList(args)}) as r`))[0].r;
// the list → its rows
const list = (db, who, args) =>
  as(db, who, `select * from public.student_activity_list(${argList(args)})`);
const loginsOf = (rows) => rows.map((r) => r.login_id);

async function fresh() {
  const db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(SUPABASE_SHIM);
  await db.exec(MIGRATION);
  // Supabase sessions run in UTC (this PC's PGlite would use KST): the
  // periods must not lean on the session's time zone.
  await db.exec("set time zone 'UTC'");
  return db;
}

// Branch hq: branch account b1, teachers ta / tb, classes A (ta) and B (tb),
// students sa (A), sab (A + B), sb (B), sn (no class), soff (A, inactive).
// Branch two: branch account b2, teacher ty, class Y (ty), student sy (Y).
// Every caller has a session (token = 'tok-<id>…'), set up directly — a
// student's lms_login would add a login row of today.
const TOK = (id) => `tok-${id}`.padEnd(43, "0");
async function people(db) {
  await db.exec(`
    insert into auth.users (id, email) values ('${ADMIN_UID}', 'admin@example.test');
    insert into public.admins (user_id) values ('${ADMIN_UID}');
    insert into public.branches (code, name) values ('two', '둘째 지사');
    insert into public.members (id, password_hash, grade, role, display_name, branch_id, active)
    select v.id, 'x', v.role, v.role, v.name,
           (select b.id from public.branches b where b.code = v.code), v.active
      from (values
        ('b1', 1, '본사 지사', 'hq', true),
        ('ta', 2, '김선생', 'hq', true),
        ('tb', 2, '이선생', 'hq', true),
        ('sa', 3, '가나', 'hq', true),
        ('sab', 3, '다라', 'hq', true),
        ('sb', 3, '마바', 'hq', true),
        ('sn', 3, '사아', 'hq', true),
        ('soff', 3, '자차', 'hq', false),
        ('b2', 1, '둘째 지사 계정', 'two', true),
        ('ty', 2, '박선생', 'two', true),
        ('sy', 3, '카타', 'two', true)) v (id, role, name, code, active);
    insert into public.classes (branch_id, name, teacher_id)
    select (select b.id from public.branches b where b.code = v.code), v.name,
           (select m.member_id from public.members m where m.id = v.teacher)
      from (values ('hq', 'A반', 'ta'), ('hq', 'B반', 'tb'), ('two', 'Y반', 'ty'))
           v (code, name, teacher);
    insert into public.class_members (class_id, member_id)
    select k.id, m.member_id
      from (values ('A반', 'sa'), ('A반', 'sab'), ('B반', 'sab'), ('B반', 'sb'),
                   ('A반', 'soff'), ('Y반', 'sy')) v (cls, id)
      join public.classes k on k.name = v.cls
      join public.members m on m.id = v.id;
    insert into public.lms_sessions (token_hash, member_id, expires_at)
    select public.lms_token_hash(rpad('tok-' || m.id, 43, '0')), m.member_id,
           now() + interval '1 day'
      from public.members m where m.id in ('b1', 'ta', 'tb', 'sa', 'b2', 'ty');`);
}
const WHO = {
  admin: { role: "authenticated", uid: ADMIN_UID },
  b1: { token: TOK("b1") },
  ta: { token: TOK("ta") },
  tb: { token: TOK("tb") },
  b2: { token: TOK("b2") },
  ty: { token: TOK("ty") },
  student: { token: TOK("sa") },
  anon: {},
};
const idOf = async (db, login) =>
  (
    await db.query(`select member_id from public.members where id = $1`, [
      login,
    ])
  ).rows[0].member_id;
const classOf = async (db, name) =>
  (await db.query(`select id from public.classes where name = $1`, [name]))
    .rows[0].id;
const branchOf = async (db, code) =>
  (await db.query(`select id from public.branches where code = $1`, [code]))
    .rows[0].id;

// A row of the log with a fixed KST time.
async function logRow(db, login, at, cols = {}) {
  const names = ["member_id", "started_at", ...Object.keys(cols)];
  const values = [
    `(select member_id from public.members where id = ${lit(login)})`,
    `${lit(at)}::timestamptz`,
    ...Object.values(cols).map(lit),
  ];
  await db.exec(
    `insert into public.student_activity (${names.join(", ")}) values (${values.join(", ")})`,
  );
}
const WEEK = { p_from: "2026-11-09", p_to: "2026-11-15" }; // Mon .. Sun

// sa's week (Mon 11-09 .. Sun 11-15, KST) and around it.
async function weekOfSa(db) {
  const V = { kind: "video", level: "level-1", month: "November" };
  await logRow(db, "sa", "2026-11-08 23:59:59+09", {
    ...V,
    video_kind: "vimeo",
    played_sec: 1000,
    duration_sec: 1000,
  }); // Sunday before: out
  await logRow(db, "sa", "2026-11-09 00:00:00+09", { kind: "login" }); // Monday 00:00: in
  await logRow(db, "sa", "2026-11-11 19:02:00+09", { kind: "visit" });
  await logRow(db, "sa", "2026-11-11 19:03:00+09", {
    ...V,
    slot: "w2-Wed",
    label: "Opening Song",
    video_kind: "vimeo",
    played_sec: 178,
    duration_sec: 185,
  }); // completed (≥ 90 %)
  await logRow(db, "sa", "2026-11-11 19:05:00+09", {
    ...V,
    slot: "w2-Wed",
    label: "Phonics Chant",
    video_kind: "youtube",
    played_sec: 72,
    duration_sec: 160,
  }); // 45 %
  await logRow(db, "sa", "2026-11-12 09:11:00+09", {
    ...V,
    slot: "w2-Thu",
    label: "Story page",
    video_kind: "page",
    visible_sec: 300,
  }); // a framed page: no watched time, completed NULL
  await logRow(db, "sa", "2026-11-12 09:23:00+09", {
    kind: "game",
    level: "level-1",
    month: "November",
    slot: "game",
    label: "I Sit Game",
    visible_sec: 360,
  });
  await logRow(db, "sa", "2026-11-15 23:59:59+09", {
    kind: "game",
    level: "level-1",
    month: "November",
    slot: "game2",
    label: "<b>I Like School</b>",
    visible_sec: 660,
  }); // Sunday 23:59:59: in
  await logRow(db, "sa", "2026-11-16 00:00:00+09", { kind: "login" }); // next Monday: out (but the last login)
}

test("student activity view sql: migration ×2; both read-only checks pass; a drift turns its row false", async ({}, info) => {
  test.skip(info.project.name !== "desktop", "Node-only, run once");
  test.setTimeout(120000);
  const db = await fresh();
  try {
    await db.exec(MIGRATION); // re-run safe
    for (const [name, sql, min] of [
      ["view", VERIFY_VIEW, 12],
      ["log", VERIFY_LOG, 16],
    ]) {
      const result = lastRows(await db.exec(sql));
      const failed = result.filter((r) => r.pass === false);
      expect(failed, `${name}: ${JSON.stringify(failed, null, 1)}`).toEqual([]);
      expect(result[0]).toMatchObject({ area: "SUMMARY", pass: true });
      expect(result.length).toBeGreaterThanOrEqual(min + 1);
    }
    // drifts: the scope opened to anon, the list made volatile, the scope
    // without the active check, a policy on the log
    await db.exec(`grant execute on function public.student_activity_scope() to anon;
      alter function public.student_activity_list(date, date, uuid, uuid) volatile;
      create or replace function public.student_activity_scope()
        returns table (member_id uuid, branch_id uuid) language sql stable security definer
        set search_path = public, extensions as $$
          select m.member_id, m.branch_id from public.lms_caller() c
            join public.members m on m.role = 3
           where c.is_admin $$;
      create policy x on public.student_activity for select using (true);`);
    const drifted = lastRows(await db.exec(VERIFY_VIEW));
    const bad = drifted.filter((r) => r.pass === false).map((r) => r.no);
    expect(drifted[0].pass).toBe(false);
    expect(bad).toEqual(expect.arrayContaining([4, 6, 8, 12]));
  } finally {
    await db.close();
  }
});

test("student activity view sql: who sees whom — teacher its classes, branch its branch, admin all; active only; anything else empty", async ({}, info) => {
  test.skip(info.project.name !== "desktop", "Node-only, run once");
  test.setTimeout(120000);
  const db = await fresh();
  try {
    await people(db);
    const A = await classOf(db, "A반");
    const B = await classOf(db, "B반");
    const Y = await classOf(db, "Y반");
    const HQ = await branchOf(db, "hq");
    const TWO = await branchOf(db, "two");

    // teacher ta: class A only (soff inactive → out); B / Y / another branch → none
    expect(
      loginsOf(await list(db, WHO.ta, { ...WEEK, p_class_id: A })),
    ).toEqual(["sa", "sab"]);
    expect(loginsOf(await list(db, WHO.ta, WEEK))).toEqual(["sa", "sab"]);
    expect(await list(db, WHO.ta, { ...WEEK, p_class_id: B })).toEqual([]);
    expect(await list(db, WHO.ta, { ...WEEK, p_class_id: Y })).toEqual([]);
    expect(await list(db, WHO.ta, { ...WEEK, p_branch_id: TWO })).toEqual([]);
    // teacher tb: class B (sab is in A and B)
    expect(
      loginsOf(await list(db, WHO.tb, { ...WEEK, p_class_id: B })),
    ).toEqual(["sab", "sb"]);
    // branch b1: its branch, every class + no class; not the other branch's
    expect(loginsOf(await list(db, WHO.b1, WEEK))).toEqual([
      "sa",
      "sab",
      "sb",
      "sn",
    ]);
    expect(
      loginsOf(await list(db, WHO.b1, { ...WEEK, p_class_id: B })),
    ).toEqual(["sab", "sb"]);
    expect(await list(db, WHO.b1, { ...WEEK, p_class_id: Y })).toEqual([]);
    expect(await list(db, WHO.b1, { ...WEEK, p_branch_id: TWO })).toEqual([]);
    expect(loginsOf(await list(db, WHO.b2, WEEK))).toEqual(["sy"]);
    // the top admin: a branch, a class, or everyone (still active only)
    expect(
      loginsOf(await list(db, WHO.admin, { ...WEEK, p_branch_id: HQ })),
    ).toEqual(["sa", "sab", "sb", "sn"]);
    expect(
      loginsOf(await list(db, WHO.admin, { ...WEEK, p_branch_id: TWO })),
    ).toEqual(["sy"]);
    expect(
      loginsOf(await list(db, WHO.admin, { ...WEEK, p_class_id: Y })),
    ).toEqual(["sy"]);
    expect((await list(db, WHO.admin, WEEK)).length).toBe(5);
    // a student (even its own data) and a visitor: nothing
    for (const who of [WHO.student, WHO.anon]) {
      expect(await list(db, who, WEEK)).toEqual([]);
      expect(await list(db, who, { ...WEEK, p_class_id: A })).toEqual([]);
    }

    // detail: NULL outside the scope — the same as for a member that is not there
    const ids = Object.fromEntries(
      await Promise.all(
        ["sa", "sab", "sb", "sn", "soff", "sy", "ta"].map(async (x) => [
          x,
          await idOf(db, x),
        ]),
      ),
    );
    const detail = (who, id) =>
      call(db, who, "student_activity_detail", { p_member_id: id });
    const seen = async (who) => {
      const out = [];
      for (const x of Object.keys(ids)) {
        if ((await detail(who, ids[x])) !== null) out.push(x);
      }
      return out;
    };
    expect(await seen(WHO.ta)).toEqual(["sa", "sab"]);
    expect(await seen(WHO.tb)).toEqual(["sab", "sb"]);
    expect(await seen(WHO.b1)).toEqual(["sa", "sab", "sb", "sn"]);
    expect(await seen(WHO.b2)).toEqual(["sy"]);
    expect(await seen(WHO.admin)).toEqual(["sa", "sab", "sb", "sn", "sy"]);
    expect(await seen(WHO.student)).toEqual([]);
    expect(await seen(WHO.anon)).toEqual([]);
    expect(
      await detail(WHO.admin, "00000000-0000-4000-8000-000000000000"),
    ).toBeNull();
    // a teacher sees the names of its own classes only; a branch all of them
    expect((await detail(WHO.ta, ids.sab)).student).toEqual({
      member_id: ids.sab,
      login_id: "sab",
      display_name: "다라",
      classes: ["A반"],
    });
    expect((await detail(WHO.b1, ids.sab)).student.classes).toEqual([
      "A반",
      "B반",
    ]);

    // options: what each may pick
    const opt = (who) => call(db, who, "student_activity_options");
    const ta = await opt(WHO.ta);
    expect(ta.all_classes).toBe(false);
    expect(ta.branches).toEqual([]);
    expect(ta.classes.map((k) => [k.name, k.students])).toEqual([["A반", 2]]);
    const b1 = await opt(WHO.b1);
    expect(b1.all_classes).toBe(true);
    expect(b1.branches.map((b) => [b.name, b.students])).toEqual([
      ["TPS 본사", 4],
    ]);
    expect(b1.classes.map((k) => [k.name, k.students])).toEqual([
      ["A반", 2],
      ["B반", 2],
    ]);
    const admin = await opt(WHO.admin);
    expect(admin.all_classes).toBe(true);
    expect(admin.branches.map((b) => [b.name, b.students])).toEqual([
      ["TPS 본사", 4],
      ["둘째 지사", 1],
    ]);
    expect(admin.classes.map((k) => k.name)).toEqual(["A반", "B반", "Y반"]);
    expect(admin.classes[2]).toMatchObject({ branch_id: TWO, active: true });
    for (const who of [WHO.student, WHO.anon]) {
      expect(await opt(who)).toEqual({
        all_classes: false,
        branches: [],
        classes: [],
      });
    }
  } finally {
    await db.close();
  }
});

test("student activity view sql: counting (D91-4) and KST days — Monday 00:00 in, Sunday 23:59 before out, framed page not watched time", async ({}, info) => {
  test.skip(info.project.name !== "desktop", "Node-only, run once");
  test.setTimeout(120000);
  const db = await fresh();
  try {
    await people(db);
    await weekOfSa(db);
    const A = await classOf(db, "A반");
    const rows = await list(db, WHO.ta, { ...WEEK, p_class_id: A });
    const sa = rows.find((r) => r.login_id === "sa");
    expect({ ...sa, member_id: "x" }).toEqual({
      member_id: "x",
      login_id: "sa",
      display_name: "가나",
      last_seen_at: new Date("2026-11-15T15:00:00Z"), // next Monday 00:00 KST: of any time
      days: 4, // 11-09 · 11-11 · 11-12 · 11-15 (KST — in UTC 11-09 00:00 would be 11-08)
      videos: 3, // vimeo + youtube + page
      completed: 1, // 178 / 185
      watched_sec: 250, // 178 + 72 — the page's 300 s on screen left out
      games: 2,
      game_sec: 1020,
    });
    // nobody else did anything: zeros, no last login
    expect(rows.find((r) => r.login_id === "sab")).toMatchObject({
      last_seen_at: null,
      days: 0,
      videos: 0,
      completed: 0,
      watched_sec: 0,
      games: 0,
      game_sec: 0,
    });
    // a period of the week before: only the Sunday 23:59:59 video
    const before = await list(db, WHO.ta, {
      p_from: "2026-11-02",
      p_to: "2026-11-08",
      p_class_id: A,
    });
    expect(before.find((r) => r.login_id === "sa")).toMatchObject({
      days: 1,
      videos: 1,
      completed: 1,
      watched_sec: 1000,
    });
    // a period: the end before the start, or longer than 367 days → nothing
    expect(
      await list(db, WHO.ta, { p_from: "2026-11-15", p_to: "2026-11-09" }),
    ).toEqual([]);
    expect(
      await list(db, WHO.ta, { p_from: "2025-11-10", p_to: "2026-11-12" }),
    ).toEqual([]);
    expect(
      (await list(db, WHO.ta, { p_from: "2025-11-11", p_to: "2026-11-12" }))
        .length,
    ).toBe(2);

    // the detail: the same counts, the rows newest first, as stored
    const id = await idOf(db, "sa");
    const d = await call(db, WHO.ta, "student_activity_detail", {
      p_member_id: id,
      ...WEEK,
    });
    const instant = (v) => new Date(v).toISOString();
    expect({
      ...d.summary,
      last_seen_at: instant(d.summary.last_seen_at),
    }).toEqual({
      last_seen_at: "2026-11-15T15:00:00.000Z",
      days: 4,
      videos: 3,
      completed: 1,
      watched_sec: 250,
      games: 2,
      game_sec: 1020,
    });
    expect(d.more).toBe(false);
    expect(d.rows.map((r) => r.kind)).toEqual([
      "game",
      "game",
      "video",
      "video",
      "video",
      "visit",
      "login",
    ]);
    expect(d.rows[0]).toMatchObject({
      label: "<b>I Like School</b>", // as stored — the page shows it as text
      slot: "game2",
      level: "level-1",
      month: "November",
      visible_sec: 660,
    });
    expect(instant(d.rows[0].started_at)).toBe("2026-11-15T14:59:59.000Z");
    const page = d.rows.find((r) => r.video_kind === "page");
    expect(page).toMatchObject({ completed: null, visible_sec: 300 });
    expect(Object.keys(d.rows[0]).sort()).toEqual([
      "book",
      "completed",
      "duration_sec",
      "id",
      "kind",
      "label",
      "level",
      "max_pos_sec",
      "month",
      "played_sec",
      "slot",
      "started_at",
      "video_kind",
      "visible_sec",
    ]);
    // the kind buttons: 접속 = login + visit
    const kinds = async (p_kind) =>
      (
        await call(db, WHO.ta, "student_activity_detail", {
          p_member_id: id,
          ...WEEK,
          p_kind,
        })
      ).rows.map((r) => r.kind);
    expect(await kinds("login")).toEqual(["visit", "login"]);
    expect(await kinds("video")).toEqual(["video", "video", "video"]);
    expect(await kinds("game")).toEqual(["game", "game"]);
    expect(await kinds("")).toHaveLength(7);
    expect(await kinds("bogus")).toEqual([]);
    // all time (전체): every row
    const all = await call(db, WHO.ta, "student_activity_detail", {
      p_member_id: id,
    });
    expect(all.rows).toHaveLength(9);
    expect(all.summary).toMatchObject({
      days: 6,
      videos: 4,
      watched_sec: 1250,
    });

    // more: 3 at a time, by (started_at, id) of the last row
    const seen = [];
    let before3 = {};
    for (let round = 0; round < 4; round += 1) {
      const part = await call(db, WHO.ta, "student_activity_detail", {
        p_member_id: id,
        ...WEEK,
        p_limit: 3,
        ...before3,
      });
      seen.push(...part.rows.map((r) => r.id));
      if (!part.more) break;
      const last = part.rows[part.rows.length - 1];
      before3 = { p_before_at: last.started_at, p_before_id: last.id };
    }
    expect(seen).toEqual(d.rows.map((r) => r.id));
    // p_limit is kept within 1..200
    const one = await call(db, WHO.ta, "student_activity_detail", {
      p_member_id: id,
      ...WEEK,
      p_limit: 0,
    });
    expect(one.rows).toHaveLength(1);
    expect(one.more).toBe(true);
  } finally {
    await db.close();
  }
});
