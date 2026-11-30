import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { SUPABASE_SHIM, lastRows } from "./sql-shim.mjs";

// SQL 2 (Phase 3.5, D94, 2026-11-28) — the LMS clean-up block of
// supabase/migration.sql, checked locally in PGlite, never against the live
// project. Two install paths, each run twice in a row:
//   ① upgrade — the live database today: 3A (old members, the hand-made
//     members.profile column, D28) → migration.sql at e61d9f5 (3B and every
//     block after it) → supabase/levels/01-rename.sql (live 2026-10-31) →
//     the current migration.sql;
//   ② fresh — an empty database → the current migration.sql.
// Both must end with the same catalog. Plus the two stops (profile data, an
// old level key): an error and nothing changed.

const read = (file) => readFileSync(path.resolve(file), "utf8");
const MIGRATION = read("supabase/migration.sql");
const LIVE = read("tests/fixtures/migration-e61d9f5.sql");
const MIGRATION_3A = read("tests/fixtures/migration-3a.sql");
const RENAME = read("supabase/levels/01-rename.sql");
const LMS_START_3A = MIGRATION_3A.indexOf(
  "-- ============================================================================\n-- LMS (Phase 3A",
);

const ADMIN_UID = "00000000-0000-4000-8000-0000000000ad";
const BRANCH_TOKEN = "zz-sql2-branch-token-000000000000000000000000";
const STUDENT_TOKEN = "zz-sql2-student-token-00000000000000000000000";

// Site files that call the database (and the Edge Function).
const SITE_FILES = [
  "app.js",
  "play.js",
  "board-view.js",
  "background-editor.js",
  "hero-banner.js",
  "teacher-resources.js",
  "resource-board.js",
  "resource-board-admin.js",
  "lms-admin.js",
  "lms-bulk.js",
  "student-activity-admin.js",
  "supabase/functions/teacher-resource-download/index.ts",
];
const SITE_TEXT = SITE_FILES.map(read).join("\n");

// Everything the migration defines, as text.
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
  union all
  select 'bucket ' || id || ' ' || public || ' ' || file_size_limit || ' '
         || array_to_string(allowed_mime_types, ',') from storage.buckets
  order by 1`;

const rows = async (db, sql) => (await db.query(sql)).rows;
const catalog = async (db) => (await rows(db, CATALOG)).map((r) => r.x);

// migration.sql twice in a row: the second run changes nothing.
async function migrateTwice(db) {
  await db.exec(MIGRATION);
  const first = await catalog(db);
  await db.exec(MIGRATION);
  expect(await catalog(db)).toEqual(first);
  return first;
}

// The live database today (see the top). profile = what members.profile
// holds: "empty" (only '{}' / NULL) or "data" (one row with a value).
async function liveDb({ profile = "empty", renamed = true } = {}) {
  const db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(SUPABASE_SHIM);
  await db.exec(MIGRATION_3A.slice(0, LMS_START_3A));
  await db.exec(`
    insert into auth.users (id, email) values ('${ADMIN_UID}', 'admin@example.test');
    insert into public.admins (user_id) values ('${ADMIN_UID}');
    insert into public.members (id, password_hash, grade) values
      ('Student01', extensions.crypt('pw-student', extensions.gen_salt('bf', 4)), 3),
      ('teach1', extensions.crypt('pw-teach1', extensions.gen_salt('bf', 4)), 1);`);
  await db.exec(MIGRATION_3A);
  await db.exec(
    "alter table public.members add column profile jsonb default '{}'::jsonb;",
  );
  await db.exec(
    "update public.members set profile = null where id = 'teach1';",
  );
  if (profile === "data") {
    await db.exec(
      `update public.members set profile = '{"note":"secret-x"}' where id = 'Student01';`,
    );
  }
  await db.exec(LIVE);
  await db.exec(`
    insert into public.content_pages (level, month, labels) values
      (${renamed ? "'level-1'" : "'Level 2'"}, 'March', '{"game":"g"}');
    insert into public.page_backgrounds (level, page, month, data) values
      ('beginner', 'page1', '', '{"full":"b"}');`);
  if (renamed) await db.exec(RENAME);
  return db;
}

const SNAPSHOT = `
  select 'content ' || to_jsonb(c)::text as x from public.content_pages c
  union all select 'bg ' || to_jsonb(b)::text from public.page_backgrounds b
  union all select 'member ' || m.id || ' ' || m.member_id || ' ' || m.role || ' ' || m.active
    from public.members m
  order by 1`;

// Who may EXECUTE each public function (PUBLIC = the "=X" ACL entry; a
// missing ACL means the built-in default, which includes PUBLIC).
const FN_RIGHTS = `
  select p.proname as name, p.oid::regprocedure::text as sig,
         (p.proacl is null or exists (
            select 1 from aclexplode(p.proacl) a
             where a.grantee = 0 and a.privilege_type = 'EXECUTE')) as public,
         has_function_privilege('anon', p.oid, 'EXECUTE') as anon,
         has_function_privilege('authenticated', p.oid, 'EXECUTE') as auth,
         has_function_privilege('service_role', p.oid, 'EXECUTE') as svc
    from pg_proc p where p.pronamespace = 'public'::regnamespace
   order by 2`;

// A function the site or the Edge Function calls: its name, quoted, in a file.
const calledBySite = (name) =>
  new RegExp(`["'\`]${name}["'\`]`).test(SITE_TEXT);

const LEVEL_CHECKS = `
  select conrelid::regclass::text as tbl, conname as name, pg_get_constraintdef(oid) as def
    from pg_constraint
   where conname in ('content_pages_level_key', 'page_backgrounds_level_key')
   order by 2`;

// The state SQL 2 leaves behind (both install paths).
async function expectCleanState(db) {
  const columns = await rows(
    db,
    `select a.attname from pg_attribute a
      where a.attrelid = 'public.members'::regclass and a.attnum > 0
        and not a.attisdropped and a.attname in ('grade', 'profile')`,
  );
  expect(columns).toEqual([]);
  const gone = await rows(
    db,
    `select p.oid::regprocedure::text as fn from pg_proc p
      where p.proname in ('verify_member_login', 'lms_probe_headers')`,
  );
  expect(gone).toEqual([]);
  // no function body mentions the dropped column or functions any more
  const bodies = await rows(
    db,
    `select p.oid::regprocedure::text as fn from pg_proc p
      where p.pronamespace = 'public'::regnamespace
        and p.prosrc ~* '\\mgrade\\M|verify_member_login|lms_probe_headers|\\mprofile\\M'`,
  );
  expect(bodies).toEqual([]);

  // D37: the two CHECKs, as 01-rename.sql makes them
  expect(await rows(db, LEVEL_CHECKS)).toEqual([
    {
      tbl: "content_pages",
      name: "content_pages_level_key",
      def: "CHECK ((level = ANY (ARRAY['beginner'::text, 'level-1'::text, 'level-2'::text, 'level-3'::text])))",
    },
    {
      tbl: "page_backgrounds",
      name: "page_backgrounds_level_key",
      def: "CHECK ((level = ANY (ARRAY['beginner'::text, 'level-1'::text, 'level-2'::text, 'level-3'::text])))",
    },
  ]);

  // D22: no sequence of the public schema is usable by anon / authenticated
  const seqs = await rows(
    db,
    `select c.relname,
            has_sequence_privilege('anon', c.oid, 'USAGE,SELECT,UPDATE') as anon,
            has_sequence_privilege('authenticated', c.oid, 'USAGE,SELECT,UPDATE') as auth,
            has_sequence_privilege('service_role', c.oid, 'USAGE') as svc
       from pg_class c
      where c.relnamespace = 'public'::regnamespace and c.relkind = 'S'
      order by 1`,
  );
  expect(seqs).toEqual([
    { relname: "board_categories_id_seq", anon: false, auth: false, svc: true },
    { relname: "student_activity_id_seq", anon: false, auth: false, svc: true },
    {
      relname: "teacher_resource_downloads_id_seq",
      anon: false,
      auth: false,
      svc: true,
    },
  ]);

  // D29: PUBLIC may execute only functions the site itself calls
  const rights = await rows(db, FN_RIGHTS);
  const withPublic = rights.filter((r) => r.public).map((r) => r.name);
  expect(withPublic).toEqual([
    "is_admin",
    "lms_login",
    "lms_logout",
    "lms_managed_class_ids",
    "lms_session",
    "teacher_resources_list",
  ]);
  for (const name of withPublic) expect(calledBySite(name), name).toBe(true);
  // the RLS helpers the site never calls: no PUBLIC, but the querying roles
  // keep EXECUTE (the policies need it)
  for (const name of ["lms_member", "lms_my_class_ids"]) {
    expect(rights.find((r) => r.name === name)).toMatchObject({
      public: false,
      anon: true,
      auth: true,
      svc: true,
    });
  }
}

test("sql2 cleanup: upgrade — live (e61d9f5 + 01-rename + profile) → migration ×2 = fresh install ×2", async ({}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "Node-only, run once");
  test.setTimeout(300000);
  const live = await liveDb();
  const fresh = new PGlite({ extensions: { pgcrypto } });
  try {
    const rightsBefore = await rows(live, FN_RIGHTS);
    const dataBefore = await rows(live, SNAPSHOT);
    const upgraded = await migrateTwice(live);
    await fresh.exec(SUPABASE_SHIM);
    const installed = await migrateTwice(fresh);
    expect(upgraded).toEqual(installed);

    await expectCleanState(live);
    await expectCleanState(fresh);
    expect(await rows(live, SNAPSHOT)).toEqual(dataBefore); // rows kept

    // every function the site calls answers to exactly the same roles
    const rightsAfter = await rows(live, FN_RIGHTS);
    const site = (list) => list.filter((r) => calledBySite(r.name));
    expect(site(rightsAfter)).toEqual(site(rightsBefore));
    expect(site(rightsAfter).length).toBeGreaterThan(35);
    // the site never called what was dropped
    expect(SITE_TEXT).not.toMatch(/verify_member_login|lms_probe_headers/);
    expect(SITE_TEXT).not.toMatch(/\.grade\b|["']grade["']/);
  } finally {
    await live.close();
    await fresh.close();
  }
});

test("sql2 cleanup: what stays still works — login, lock counters, session, the members trigger", async ({}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "Node-only, run once");
  test.setTimeout(240000);
  const db = await liveDb();
  try {
    await db.exec(MIGRATION);
    const asAnon = lastRows(
      await db.exec(`begin; set local role anon;
        select set_config('request.headers', '{}', true);
        select public.lms_login('student01', 'pw-student') ->> 'status' as ok,
               public.lms_login('TEACH1', 'pw-teach1') ->> 'role' as teacher_role,
               public.lms_login('student01', 'nope') ->> 'status' as wrong;
        commit;`),
    );
    expect(asAnon).toEqual([{ ok: "ok", teacher_role: "2", wrong: "invalid" }]);
    // the wrong password counted on the ID key and on the account's own key
    const keys = await rows(
      db,
      `select a.key like 'm:%' as account, a.fails from public.login_attempts a order by 1`,
    );
    expect(keys).toEqual([
      { account: false, fails: 1 },
      { account: true, fails: 1 },
    ]);

    // a session: lms_session answers for the token, logout ends it
    const session = lastRows(
      await db.exec(`begin;
        insert into public.lms_sessions (token_hash, member_id, expires_at)
          select public.lms_token_hash('${STUDENT_TOKEN}'), m.member_id, now() + interval '1 day'
            from public.members m where m.id = 'Student01';
        set local role anon;
        select set_config('request.headers', '{"x-lms-token":"${STUDENT_TOKEN}"}', true);
        select (public.lms_session() ->> 'role') as role;
        rollback;`),
    );
    expect(session).toEqual([{ role: "3" }]);

    // the members trigger (lms_members_compat, now without grade):
    // no branch → hq; no role → refused; a new password ends the sessions
    const trig = lastRows(
      await db.exec(`begin;
        insert into public.members (id, password_hash, role) values ('zz-t', 'x', 2);
        insert into public.lms_sessions (token_hash, member_id, expires_at)
          select 'h-zz-t', m.member_id, now() + interval '1 day' from public.members m where m.id = 'zz-t';
        update public.members set password_hash = 'y' where id = 'zz-t';
        select b.code, (select count(*)::int from public.lms_sessions where token_hash = 'h-zz-t') as sessions,
               m.password_changed_at is not null as changed
          from public.members m join public.branches b on b.id = m.branch_id where m.id = 'zz-t';
        rollback;`),
    );
    expect(trig).toEqual([{ code: "hq", sessions: 0, changed: true }]);
    await expect(
      db.exec(
        "insert into public.members (id, password_hash) values ('zz-norole', 'x')",
      ),
    ).rejects.toThrow(/role/);
  } finally {
    await db.close();
  }
});

test("sql2 cleanup: the log tables get rows only through the definer functions (D22)", async ({}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "Node-only, run once");
  test.setTimeout(240000);
  const db = await liveDb();
  try {
    await db.exec(MIGRATION);
    await db.exec(`
      insert into public.members (id, password_hash, role)
        values ('zz-branch', 'x', 1);
      insert into public.lms_sessions (token_hash, member_id, expires_at)
        select public.lms_token_hash('${BRANCH_TOKEN}'), m.member_id, now() + interval '1 day'
          from public.members m where m.id = 'zz-branch'
        union all
        select public.lms_token_hash('${STUDENT_TOKEN}'), m.member_id, now() + interval '1 day'
          from public.members m where m.id = 'Student01';
      insert into public.teacher_resources (level, slot, storage_path, file_name, file_size) values
        ('level-1', 'plan', 'level-1/plan/1730000000009.pdf', 'plan.pdf', 9000);`);

    // direct: anon and a signed-in admin can neither take a number nor insert
    const tries = [
      "select nextval('public.teacher_resource_downloads_id_seq')",
      "select nextval('public.student_activity_id_seq')",
      "select nextval('public.board_categories_id_seq')",
      "insert into public.teacher_resource_downloads (member_id, level, slot) select member_id, 'x', 'y' from public.members limit 1",
      "insert into public.student_activity (member_id, kind) select member_id, 'login' from public.members limit 1",
      "insert into public.board_categories (name, color, position) values ('zz', 'red', 99)",
    ];
    for (const role of ["anon", "authenticated"]) {
      for (const sql of tries) {
        await expect(
          db.exec(`begin; set local role ${role};
            select set_config('request.jwt.claims', '{"sub":"${ADMIN_UID}"}', true);
            ${sql}; rollback;`),
          `${role}: ${sql}`,
        ).rejects.toThrow(/permission denied/);
        await db.exec("rollback");
      }
    }

    // through the functions: the Edge Function (service role) for a branch
    // account, the student page (anon + token), the admin page (Auth JWT)
    const out = lastRows(
      await db.exec(`
        begin; set local role service_role;
        select set_config('request.headers', '{"x-lms-token":"${BRANCH_TOKEN}"}', true);
        select public.teacher_resource_issue('level-1', 'plan') ->> 'status' as issue;
        commit;
        begin; set local role anon;
        select set_config('request.headers', '{"x-lms-token":"${STUDENT_TOKEN}"}', true);
        select (public.student_activity_start('game', 'level-1', 'March', 1, 'game', 'G', null) is not null) as started;
        commit;
        begin; set local role authenticated;
        select set_config('request.jwt.claims', '{"sub":"${ADMIN_UID}"}', true);
        select public.board_category_save(null, 'zz 분류') ->> 'status' as category;
        commit;
        select (select count(*)::int from public.teacher_resource_downloads) as downloads,
               (select count(*)::int from public.student_activity where kind = 'game') as games,
               (select count(*)::int from public.board_categories where name = 'zz 분류') as categories;`),
    );
    expect(out).toEqual([{ downloads: 1, games: 1, categories: 1 }]);
  } finally {
    await db.close();
  }
});

// The SQL Editor runs only the selected text. A drop line of the block run on
// its own must never drop anything without the checks (security review M1):
// the drops are EXECUTE strings, so such a line is a syntax error.
test("sql2 cleanup: a drop line of the block, selected and run alone, changes nothing", async ({}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "Node-only, run once");
  test.setTimeout(240000);
  const start = MIGRATION.indexOf("do $sql2$\n");
  const end = MIGRATION.indexOf("\n$sql2$;", start);
  expect(start).toBeGreaterThan(0);
  const lines = MIGRATION.slice(start, end)
    .split("\n")
    .filter((line) => /\b(drop|alter|revoke)\b/i.test(line))
    .filter((line) => !/^\s*--/.test(line))
    .map((line) => line.replace(/--.*$/, "").trim());
  const drops = lines.filter((line) => /\bdrop\b/i.test(line));
  expect(drops.length).toBeGreaterThanOrEqual(4);
  const db = await liveDb();
  try {
    const before = await catalog(db);
    for (const line of drops) {
      await expect(db.exec(line), line).rejects.toThrow(/syntax error/);
    }
    expect(await catalog(db)).toEqual(before);
  } finally {
    await db.close();
  }
});

test("sql2 cleanup: members.profile with data → stops, nothing changed (D28)", async ({}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "Node-only, run once");
  test.setTimeout(240000);
  const db = await liveDb({ profile: "data" });
  try {
    const before = await catalog(db);
    const data = await rows(db, SNAPSHOT);
    let message = "";
    await db.exec(MIGRATION).catch((error) => {
      message = String(error.message);
    });
    expect(message).toMatch(/members\.profile/);
    expect(message).toMatch(/1/);
    expect(message).not.toMatch(/secret-x/);
    expect(await catalog(db)).toEqual(before);
    expect(await rows(db, SNAPSHOT)).toEqual(data);
  } finally {
    await db.close();
  }
});

test("sql2 cleanup: a row with an old level key → stops, nothing changed (D37)", async ({}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "Node-only, run once");
  test.setTimeout(240000);
  const db = await liveDb({ renamed: false });
  try {
    const before = await catalog(db);
    const data = await rows(db, SNAPSHOT);
    await expect(db.exec(MIGRATION)).rejects.toThrow(
      /content_pages "Level 2" \(1\)[\s\S]*01-rename\.sql/,
    );
    expect(await catalog(db)).toEqual(before);
    expect(await rows(db, SNAPSHOT)).toEqual(data);
  } finally {
    await db.close();
  }
});
