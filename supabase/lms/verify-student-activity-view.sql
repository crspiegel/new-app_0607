-- ============================================================================
-- Student activity views — verify-student-activity-view.sql  (READ-ONLY, D91)
-- ----------------------------------------------------------------------------
-- Run AFTER the "Student activity views" block of supabase/migration.sql.
-- Supabase Dashboard → SQL Editor → New query → paste this whole file → Run.
-- One SELECT on the catalog: no table, row, setting or session change.
--
-- Checks the four read-only functions behind the admin '학생 활동' menu:
-- who may EXECUTE each (options / list / detail = anyone — they answer only
-- inside the caller's scope; scope = internal), SECURITY DEFINER +
-- search_path, STABLE (cannot write), that the three answer from
-- student_activity_scope() and the scope from lms_caller() +
-- lms_managed_class_ids() for active students only, that the periods are
-- KST days, that watched time leaves out the framed publisher page, and that
-- the log table itself is still closed to the browser.
-- Expected result: one table, every row pass = true (SUMMARY row first).
-- Locally: tests/student-activity-view-sql.spec.js runs it on a fresh
-- migration and on a drifted copy (each drift turns its own row false).
-- ============================================================================
with
fn (no, sig, roles) as (
  values
  (1, 'public.student_activity_options()',                                   array['anon', 'authenticated']),
  (2, 'public.student_activity_list(date, date, uuid, uuid)',               array['anon', 'authenticated']),
  (3, 'public.student_activity_detail(uuid, date, date, text, timestamp with time zone, bigint, integer)',
                                                                             array['anon', 'authenticated']),
  (4, 'public.student_activity_scope()',                                     array['anon', 'authenticated'])
),
fn_state as (
  select f.no, f.sig, p.prosrc as src,
         case when p.oid is null then 'MISSING' else
           (select string_agg(r || '=' || case when has_function_privilege(r, p.oid, 'EXECUTE')
                     then 'yes' else 'no' end, ' ' order by o)
              from unnest(f.roles) with ordinality u (r, o))
         end as exec,
         coalesce(p.prosecdef and 'search_path=public, extensions' = any (p.proconfig), false) as definer_ok,
         coalesce(p.provolatile = 's', false) as stable_ok
    from fn f
    left join pg_proc p on p.oid = to_regprocedure(f.sig)
),
rows_ (no, area, check_name, expected, actual) as (
  values
  (1,  'rpc', 'student_activity_options: anyone may call (answers only the caller''s scope)',
       'anon=yes authenticated=yes', (select exec from fn_state where no = 1)),
  (2,  'rpc', 'student_activity_list: anyone may call (answers only the caller''s scope)',
       'anon=yes authenticated=yes', (select exec from fn_state where no = 2)),
  (3,  'rpc', 'student_activity_detail: anyone may call (NULL outside the caller''s scope)',
       'anon=yes authenticated=yes', (select exec from fn_state where no = 3)),
  (4,  'rpc', 'student_activity_scope: internal',
       'anon=no authenticated=no', (select exec from fn_state where no = 4)),
  (5,  'rpc', 'all 4 SECURITY DEFINER with search_path = public, extensions', '4 / 4',
       (select count(*) filter (where definer_ok) || ' / ' || count(*) from fn_state)),
  (6,  'rpc', 'all 4 STABLE (read only — a write would fail)', '4 / 4',
       (select count(*) filter (where stable_ok) || ' / ' || count(*) from fn_state)),
  (7,  'rpc', 'options / list / detail answer from student_activity_scope()',
       'options list detail',
       concat_ws(' ',
         case when (select src from fn_state where no = 1) ~ 'public\.student_activity_scope\(\)' then 'options' end,
         case when (select src from fn_state where no = 2) ~ 'public\.student_activity_scope\(\)' then 'list' end,
         case when (select src from fn_state where no = 3) ~ 'public\.student_activity_scope\(\)' then 'detail' end)),
  (8,  'rpc', 'scope = lms_caller(): admin all · branch its branch · teacher its classes; active students',
       'caller admin branch teacher active-students',
       concat_ws(' ',
         case when (select src from fn_state where no = 4) ~ 'from public\.lms_caller\(\) c' then 'caller' end,
         case when (select src from fn_state where no = 4) ~ 'where c\.is_admin' then 'admin' end,
         case when (select src from fn_state where no = 4) ~ 'c\.role = 1 and m\.branch_id = c\.branch_id' then 'branch' end,
         case when (select src from fn_state where no = 4)
                   ~ 'c\.role = 2 and m\.branch_id = c\.branch_id.*public\.lms_managed_class_ids\(\)' then 'teacher' end,
         case when (select src from fn_state where no = 4) ~ 'm\.role = 3 and m\.active' then 'active-students' end)),
  (9,  'rpc', 'a class outside the caller''s scope → no rows (list)', 'checked',
       case when (select src from fn_state where no = 2)
                 ~ 'p_class_id is not null and not public\.lms_can_manage_class\(p_class_id\)' then 'checked' end),
  (10, 'rpc', 'periods are KST days (list, detail)', 'list detail',
       concat_ws(' ',
         case when (select src from fn_state where no = 2) ~ 'p_from::timestamp at time zone ''Asia/Seoul''' then 'list' end,
         case when (select src from fn_state where no = 3) ~ 'p_from::timestamp at time zone ''Asia/Seoul''' then 'detail' end)),
  -- (D95, 2026-11-30: + bunny — Bunny Stream plays in our player too)
  (11, 'rpc', 'watched time = vimeo / youtube / bunny played seconds only (no framed page)', 'list detail',
       concat_ws(' ',
         case when (select src from fn_state where no = 2)
                   ~ 'sum\(x\.played_sec\) filter \(\s+where x\.kind = ''video'' and x\.video_kind in \(''vimeo'', ''youtube'', ''bunny''\)\)' then 'list' end,
         case when (select src from fn_state where no = 3)
                   ~ 'sum\(x\.played_sec\) filter \(\s+where x\.kind = ''video'' and x\.video_kind in \(''vimeo'', ''youtube'', ''bunny''\)\)' then 'detail' end)),
  (12, 'table', 'the log itself: still no direct access for anon / authenticated, no policies',
       'anon=none authenticated=none policies=0',
       case when to_regclass('public.student_activity') is null then 'MISSING' else
         (select string_agg(r || '=' || case
                   when has_table_privilege(r, 'public.student_activity',
                          'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')
                   then 'some' else 'none' end, ' ' order by o)
            from unnest(array['anon', 'authenticated']) with ordinality u (r, o))
         || ' policies=' || (select count(*) from pg_policies p
                              where p.schemaname = 'public' and p.tablename = 'student_activity')
       end)
),
checked as (
  select no, area, check_name, expected, actual,
         case when expected is null then null
              else coalesce(actual = expected, false) end as pass
    from rows_
)
select 0 as no, 'SUMMARY' as area, 'cases passed' as "check", 'all' as expected,
       format('%s / %s', count(*) filter (where pass), count(pass)) as actual,
       bool_and(pass) as pass
  from checked
union all
select no, area, check_name, expected, actual, pass from checked
order by no;
