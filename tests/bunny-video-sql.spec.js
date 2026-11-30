import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { SUPABASE_SHIM, lastRows } from "./sql-shim.mjs";

// D95 (2026-11-30) — the video kind 'bunny' in the student activity log:
// the CHECK student_activity_video_kind_check (same name) and the record /
// view functions treat a Bunny row like a Vimeo / YouTube one (our player:
// played seconds, length, furthest point; watched to the end ≥ 90 %;
// counted in 영상 시청 시간). In PGlite only, never against the live project.
// Two install paths, each run twice in a row, must end with the same
// catalog: ① the live database today (migration.sql at 9a56774, D94 — with
// log rows) → the current migration.sql; ② an empty database → the same.

const read = (file) => readFileSync(path.resolve(file), "utf8");
const MIGRATION = read("supabase/migration.sql");
const LIVE = read("tests/fixtures/migration-9a56774.sql");
// the read-only checks kept in the repo for the live project (D90 / D91)
const VERIFY_LOG = read("supabase/lms/verify-student-activity.sql");
const VERIFY_VIEW = read("supabase/lms/verify-student-activity-view.sql");
const ADMIN_UID = "00000000-0000-4000-8000-0000000000ad";
const failing = async (db, sql) =>
  lastRows(await db.exec(sql))
    .filter((r) => r.pass === false)
    .map((r) => r.no);

const CATALOG = `
  select 'fn ' || p.oid::regprocedure::text || ' ' || md5(p.prosrc) || ' '
         || pg_get_function_result(p.oid) || ' '
         || coalesce(array_to_string(p.proacl, ','), '-') || ' '
         || coalesce(array_to_string(p.proconfig, ','), '-') || ' ' || p.prosecdef || ' '
         || p.provolatile::text as x
    from pg_proc p where p.pronamespace = 'public'::regnamespace
  union all
  select 'con ' || conrelid::regclass || ' ' || conname || ' ' || pg_get_constraintdef(oid) || ' ' || convalidated
    from pg_constraint where connamespace = 'public'::regnamespace
  union all
  select 'idx ' || pg_get_indexdef(x.indexrelid)
    from pg_index x join pg_class c on c.oid = x.indrelid
   where c.relnamespace = 'public'::regnamespace
  union all
  select 'trg ' || t.tgrelid::regclass || ' ' || t.tgname || ' ' || t.tgfoid::regproc::text
    from pg_trigger t join pg_class c on c.oid = t.tgrelid
   where c.relnamespace = 'public'::regnamespace and not t.tgisinternal
  union all
  select 'pol ' || schemaname || '.' || tablename || ' ' || policyname || ' ' || cmd || ' '
         || roles::text || ' ' || coalesce(qual, '') || ' ' || coalesce(with_check, '')
    from pg_policies where schemaname in ('public', 'storage')
  union all
  select 'col ' || a.attrelid::regclass || ' ' || a.attname || ' '
         || format_type(a.atttypid, a.atttypmod) || ' ' || a.attnotnull || ' '
         || coalesce(pg_get_expr(d.adbin, d.adrelid), '-')
    from pg_attribute a join pg_class c on c.oid = a.attrelid
    left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
   where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
     and a.attnum > 0 and not a.attisdropped
  union all
  select 'acl ' || c.relname || ' ' || c.relkind::text || ' ' || c.relrowsecurity || ' '
         || coalesce(array_to_string(c.relacl, ','), '-')
    from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'S', 'v', 'm')
  order by 1`;
const ROWS = `select to_jsonb(a) - 'updated_at' as r from public.student_activity a order by a.id`;
const VIDEO_KIND_CHECK = `
  select conname as name, pg_get_constraintdef(oid) as def from pg_constraint
   where conrelid = 'public.student_activity'::regclass and contype = 'c'
     and pg_get_constraintdef(oid) like '%video_kind%'`;

const rows = async (db, sql) => (await db.query(sql)).rows;
const catalog = async (db) => (await rows(db, CATALOG)).map((r) => r.x);

const lit = (v) => {
  if (v === null || v === undefined) return "null";
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  return `'${String(v).replace(/'/g, "''")}'`;
};
// One caller (PostgREST style), one transaction: rows of the last statement.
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
async function call(db, who, fn, args = {}) {
  const list = Object.entries(args)
    .map(([k, v]) => `${k} => ${lit(v)}`)
    .join(", ");
  return (await as(db, who, `select public.${fn}(${list}) as r`))[0].r;
}

// An admin and two students (role 3), signed in.
async function people(db) {
  await db.exec(`
    insert into auth.users (id, email) values ('${ADMIN_UID}', 'admin@example.test');
    insert into public.admins (user_id) values ('${ADMIN_UID}');
    insert into public.members (id, password_hash, role, display_name) values
      ('b-kid', extensions.crypt('pw-3', extensions.gen_salt('bf', 4)), 3, 'Kid'),
      ('b-kid2', extensions.crypt('pw-4', extensions.gen_salt('bf', 4)), 3, 'Kid2');`);
  const token = async (id, pw) =>
    (await call(db, {}, "lms_login", { p_login_id: id, p_password: pw })).token;
  return {
    kid: { token: await token("b-kid", "pw-3") },
    kid2: { token: await token("b-kid2", "pw-4") },
    admin: { role: "authenticated", uid: ADMIN_UID },
  };
}

async function db0(sql) {
  const db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(SUPABASE_SHIM);
  if (sql) await db.exec(sql);
  return db;
}

async function migrateTwice(db) {
  await db.exec(MIGRATION);
  const first = await catalog(db);
  await db.exec(MIGRATION);
  expect(await catalog(db)).toEqual(first);
  return first;
}

const VIDEO = {
  p_kind: "video",
  p_level: "level-2",
  p_month: "May",
  p_book: 1,
  p_slot: "w1-Mon",
  p_label: "Opening Song · Week 1 · Mon",
  p_video_kind: "bunny",
};

test("bunny sql (D95e): live copy (9a56774) → migration.sql ×2 = empty → migration.sql ×2; rows kept; the CHECK takes 'bunny' under its own name", async ({}, info) => {
  test.skip(info.project.name !== "desktop", "Node-only, run once");
  test.setTimeout(180000);
  const live = await db0(LIVE);
  const fresh = await db0();
  try {
    // the live CHECK today: three kinds
    expect(await rows(live, VIDEO_KIND_CHECK)).toEqual([
      {
        name: "student_activity_video_kind_check",
        def: "CHECK ((video_kind = ANY (ARRAY['vimeo'::text, 'youtube'::text, 'page'::text])))",
      },
    ]);
    const who = await people(live);
    for (const kind of ["vimeo", "youtube", "page"]) {
      await call(live, who.kid, "student_activity_start", {
        ...VIDEO,
        p_video_kind: kind,
      });
    }
    // a Bunny window before D95 on the live copy: no row, no error (D90-9)
    expect(
      await call(live, who.kid, "student_activity_start", VIDEO),
    ).toBeNull();
    const before = await rows(live, ROWS);
    expect(before.length).toBeGreaterThanOrEqual(5); // 2 logins + 3 videos
    // the repo's live checks see the missing 'bunny' (their row 0 = SUMMARY)
    expect(await failing(live, VERIFY_LOG)).toEqual([0, 15]);
    expect(await failing(live, VERIFY_VIEW)).toEqual([0, 11]);

    // the CHECK swap waits ≤ 5 s for the table, then puts lock_timeout back
    const at = MIGRATION.indexOf("do $d95$");
    const swap = MIGRATION.slice(at, MIGRATION.indexOf("$d95$;", at + 8) + 6);
    const out = await live.exec(
      `begin; ${swap} select current_setting('lock_timeout') as t; rollback;`,
    );
    expect(out.flatMap((r) => r.rows).find((r) => "t" in r).t).toBe("0");

    const upgraded = await migrateTwice(live);
    const installed = await migrateTwice(fresh);
    expect(upgraded).toEqual(installed);
    expect(await rows(live, ROWS)).toEqual(before);
    for (const db of [live, fresh]) {
      expect(await failing(db, VERIFY_LOG)).toEqual([]);
      expect(await failing(db, VERIFY_VIEW)).toEqual([]);
    }

    for (const db of [live, fresh]) {
      expect(await rows(db, VIDEO_KIND_CHECK)).toEqual([
        {
          name: "student_activity_video_kind_check",
          def: "CHECK ((video_kind = ANY (ARRAY['vimeo'::text, 'youtube'::text, 'page'::text, 'bunny'::text])))",
        },
      ]);
    }
    // the table itself: 'bunny' in, anything else still out
    const kid = (
      await rows(
        live,
        "select member_id from public.members where id = 'b-kid'",
      )
    )[0].member_id;
    await live.exec(`insert into public.student_activity (member_id, kind, video_kind)
                     values ('${kid}', 'video', 'bunny')`);
    await expect(
      live.exec(`insert into public.student_activity (member_id, kind, video_kind)
                 values ('${kid}', 'video', 'dailymotion')`),
    ).rejects.toThrow(/student_activity_video_kind_check/);
  } finally {
    await live.close();
    await fresh.close();
  }
});

test("bunny sql (D95d): a Bunny window is recorded like Vimeo — played seconds, length, furthest point, 90 % = to the end; counted in watched time", async ({}, info) => {
  test.skip(info.project.name !== "desktop", "Node-only, run once");
  test.setTimeout(180000);
  const db = await db0(MIGRATION);
  try {
    const who = await people(db);
    // still refused: an unknown kind, a Bunny kind on a game
    expect(
      await call(db, who.kid, "student_activity_start", {
        ...VIDEO,
        p_video_kind: "dailymotion",
      }),
    ).toBeNull();
    expect(
      await call(db, who.kid, "student_activity_start", {
        ...VIDEO,
        p_kind: "game",
        p_slot: "game",
      }),
    ).toBeNull();

    const id = Number(await call(db, who.kid, "student_activity_start", VIDEO));
    expect(id).toBeGreaterThan(0);
    const row = async () =>
      (
        await rows(
          db,
          `select video_kind, played_sec, duration_sec, max_pos_sec, completed, visible_sec
             from public.student_activity where id = ${id}`,
        )
      )[0];
    expect(await row()).toEqual({
      video_kind: "bunny",
      played_sec: 0,
      duration_sec: null,
      max_pos_sec: null,
      completed: null,
      visible_sec: null,
    });
    await db.exec(
      `update public.student_activity set started_at = now() - interval '200 seconds' where id = ${id}`,
    );
    const save = (caller, args) =>
      call(db, caller, "student_activity_save", { p_id: id, ...args });
    await save(who.kid, {
      p_played_sec: 89.6,
      p_duration_sec: 100.2,
      p_max_pos_sec: 99.9,
      p_visible_sec: 300,
    });
    expect(await row()).toEqual({
      video_kind: "bunny",
      played_sec: 89,
      duration_sec: 100,
      max_pos_sec: 99,
      completed: false,
      visible_sec: null, // a player row: seconds on screen are not used
    });
    await save(who.kid, { p_played_sec: 90 });
    expect((await row()).completed).toBe(true);
    // another student cannot touch it; the played cap (since start + 10) holds
    await save(who.kid2, { p_played_sec: 150 });
    expect((await row()).played_sec).toBe(90);
    await save(who.kid, { p_played_sec: 5000 });
    expect((await row()).played_sec).toBeLessThanOrEqual(212);

    // a Vimeo row and a framed page next to it, for the counts
    const vid = Number(
      await call(db, who.kid, "student_activity_start", {
        ...VIDEO,
        p_video_kind: "vimeo",
      }),
    );
    const pid = Number(
      await call(db, who.kid, "student_activity_start", {
        ...VIDEO,
        p_video_kind: "page",
      }),
    );
    await db.exec(`update public.student_activity set started_at = now() - interval '200 seconds'
                    where id in (${vid}, ${pid})`);
    await call(db, who.kid, "student_activity_save", {
      p_id: vid,
      p_played_sec: 30,
      p_duration_sec: 60,
    });
    await call(db, who.kid, "student_activity_save", {
      p_id: pid,
      p_visible_sec: 100,
    });
    const played = (await row()).played_sec; // the Bunny row's seconds
    const today = (
      await rows(
        db,
        "select (now() at time zone 'Asia/Seoul')::date::text as d",
      )
    )[0].d;
    const list = await as(
      db,
      who.admin,
      `select display_name, videos, completed, watched_sec
         from public.student_activity_list('${today}', '${today}')`,
    );
    expect(list.find((r) => r.display_name === "Kid")).toEqual({
      display_name: "Kid",
      videos: 3,
      completed: 1,
      watched_sec: played + 30, // Bunny + Vimeo; the framed page is not watching
    });
    const kid = (
      await rows(db, "select member_id from public.members where id = 'b-kid'")
    )[0].member_id;
    const detail = await call(db, who.admin, "student_activity_detail", {
      p_member_id: kid,
      p_kind: "video",
    });
    expect(detail.summary).toMatchObject({
      videos: 3,
      completed: 1,
      watched_sec: played + 30,
    });
    expect(detail.rows.find((r) => r.id === id)).toMatchObject({
      video_kind: "bunny",
      played_sec: played,
      duration_sec: 100,
      completed: true,
    });
  } finally {
    await db.close();
  }
});
