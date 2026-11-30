# LMS SQL 1차 (Phase 3A) — 운영 반영 순서

운영 DB에는 **사용자가 Supabase SQL Editor에서 직접** 실행한다(워커는 운영 DB에 접속하지 않는다).
열기: Supabase 대시보드 → 프로젝트 → **SQL Editor** → **New query** → 파일 내용 전체 붙여넣기 → **Run**.
SQL Editor는 마지막 결과 표만 보여 준다. 여기 SQL 파일은 모두 결과가 표 한 개로 나오게 만들어 두었다.

> ⚠ **3A 시점 전용 — 3B·SQL 2 운영 반영 뒤 실행 금지:** `00-precheck.sql`·`verify-3a.sql`·`teacher-test-account.sql`·
> `fix-create-member-overload.sql` (대신 `verify-3b.sql`). 3B가 옛 회원 RPC를 지우고 기본 키를 `member_id`로 옮겼고, SQL 2(3.5)가
> `members.grade`·`verify_member_login`을 지워서, 이 넷은 3A 상태에서만 맞는다(기록용으로 남김 — 각 파일 머리에 같은 표시).
> SQL 2 운영 순서는 아래 "SQL 2 (Phase 3.5)" 절.

실제로 한 순서(2026-10-29~30, 운영 결과 = 마지막 열). 다른 프로젝트·재구축 때도 이 순서를 따른다.

| 순서 | 누가   | 무엇                                                                                                                                               | 기대 결과                                                                                                                                                                                                                                                                                                                                   | 운영 결과                                                                                                                                         |
| ---- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | 사용자 | `supabase/lms/00-precheck.sql` 실행 (읽기 전용)                                                                                                    | 표 14행. 3번 `extensions`, 4번 `true`, 5번 `1`, 8번 `1`, 11번 `0`, 14번 빈칸. 표 전체를 워커에게 붙여넣기                                                                                                                                                                                                                                   | 10/29 통과                                                                                                                                        |
| 2    | 사용자 | (워커가 "문제없음"이라고 하면) `supabase/migration.sql` **파일 전체** 실행                                                                         | `Success. No rows returned`. 재실행 안전(기존 부분은 이미 운영과 같고, 새로 추가되는 것은 LMS·교사 자료실 블록뿐). 실행 뒤 precheck 14번 = LMS 객체 목록                                                                                                                                                                                    | 10/29 통과                                                                                                                                        |
| 3    | 워커   | 헤더 탐침: `lms_probe_headers`를 anon 키로 curl 3회(기본 / 가짜 IP 헤더 / `x-lms-token`) + CORS 사전 요청 1회                                      | 어느 헤더가 위조 불가한 실제 IP인지 판정 → 필요하면 `lms_client_ip()` 패치 SQL 1개를 사용자에게 전달                                                                                                                                                                                                                                        | **패치 불필요**(PM 결정 D20): `CF-Connecting-IP`를 넣은 요청은 Cloudflare 엣지가 403 `error code: 1000`으로 막음 → `cf-connecting-ip`만 믿으면 됨 |
| 4    | 사용자 | 대시보드 **Logs → API Gateway** 에서 3번 시각의 요청과 `probe-…` 값 검색                                                                           | 탐침 요청이 보이는지, 요청 기록(Raw JSON)에 토큰 원문이 있는지 워커에게 알려 주기(토큰은 해시로 저장하므로 정보성 확인)                                                                                                                                                                                                                     | **토큰 원문 없음**(D26): 탐침 3건(POST 2·OPTIONS 1) 기록, 가짜 IP 요청 기록 없음, Raw JSON에서 토큰 헤더 이름·값 0건 → 대책 없음                  |
| 5    | 사용자 | `supabase/lms/verify-3a.sql` 실행                                                                                                                  | 116행. 맨 위 `SUMMARY` `115 / 115`·`pass = true`, 모든 행 `pass = true`, 마지막 `trace` 행 `branches=0 members=0 classes=0 attempts=0`. 표 전체를 워커에게 붙여넣기                                                                                                                                                                         | 1차 `114 / 115`: 114번 = `ERROR` `42725 function public.create_member(unknown, unknown, smallint, unknown) is not unique` → 7·8단계               |
| 6    | 사용자 | `supabase/lms/verify-teacher-resources.sql` 실행 (읽기 전용, 교사 자료실 블록 — verify-3a는 이 블록을 안 봄)                                       | 26행(2026-11-03 자료실 반영 뒤 — 게시판은 25번 내려받기 함수 권한만 본다, 게시판 전체는 `verify-resource-board.sql`). `SUMMARY` `24 / 24`·`true`, 24번 `info` = `backgrounds_admin_write, backgrounds_public_read, covers_admin_write, covers_public_read, resource_board_admin_all, teacher_resources_admin_all`(pass 빈칸), 나머지 `true` | 10/30 통과                                                                                                                                        |
| 7    | 사용자 | **5단계 114번 행이 위 42725일 때만** `supabase/lms/fix-create-member-overload.sql` 실행 — 저장소에 없던 5인자 `create_member` 오버로드 하나만 삭제 | 표 1행 `1 \| create_member(text, text, smallint, text) \| true`. 재실행 안전(같은 결과)                                                                                                                                                                                                                                                     | 10/30 통과(운영에만 있던 `create_member(text, text, smallint, text, jsonb)` 삭제)                                                                 |
| 8    | 사용자 | `supabase/lms/verify-3a.sql` 재실행                                                                                                                | 5단계 기대 결과 그대로. 114번 = `compat` `old admin tab: create_member / update_member (as an admin)` · `role=3 hq=true → grade1: role=2 pwchanged=true`                                                                                                                                                                                    | 10/30 통과: 116행, `115 / 115`, 4번 `total=1 role2=0 role3=1`, trace 0                                                                            |

## 지켜야 할 것

- 1번 결과의 11번(정규화 후 충돌하는 아이디)이 `0`이 아니거나 5~8번 회원 수가 예상과 다르면 **2번을 하지 말고** 멈춘다.
- 2번에서 오류가 나면 오류 문구를 그대로 워커에게 붙여넣는다(부분 실행돼도 다시 전체 실행하면 된다).
- 5·8단계 `verify-3a.sql`은 테스트용 지사·계정(`zz-v…`, `검증지사…`)을 만들었다가 **전부 되돌린다**. 마지막 `trace` 행이
  `branches=0 members=0 classes=0 attempts=0`이면 운영에 흔적이 없다는 뜻이다.
- `false`·`ERROR` 행이 있으면 고치지 말고 표 전체를 워커에게 붙여넣는다. 7단계는 그 원인이 확인된 경우에만 쓴다.
- 7단계는 `DROP` 하나뿐이다(CASCADE 없음 — 이 함수에 기대는 객체가 있으면 실패하고 아무것도 안 바뀐다). 저장소의
  `create_member(text, text, smallint, text)`, `members.profile` 열(운영에만 있음 — SQL 2에서 처리), 다른 함수는 건드리지 않는다.
  SQL Editor가 파괴적 작업 확인 창을 띄우면 진행한다.
- 결과 표에는 비밀번호·해시·토큰 원문이 나오지 않는다(토큰은 `token=43ch`처럼 길이만).
- 클라이언트(3.2 로그인 화면) 푸시는 **2번이 끝난 뒤에만** 한다. 순서가 바뀌면 로그인 요청이 404로 실패한다.

## 파일

- `00-precheck.sql` — 읽기 전용 현황(회원 수·아이디 규칙·충돌·pgcrypto·normalize).
- `../migration.sql` — 맨 끝 "LMS (Phase 3A)" 블록이 이번 추가분(지사·역할·반·세션·로그인 RPC·RLS).
- `verify-3a.sql` — anon 역할 + `x-lms-token` 헤더로 브라우저 호출을 흉내 내 로그인·세션·RLS·잠금·구 RPC 호환을
  확인하고 전부 되돌린다.
- `verify-teacher-resources.sql` — 읽기 전용(카탈로그 select 하나). 교사 자료실 버킷·테이블·RPC 실행 권한·Storage 정책.
- `verify-resource-board.sql` — (2026-11-03 자료실 게시판) 읽기 전용(카탈로그 select 하나). 버킷 `resource-board`(비공개·10MB·9형식),
  표 4개(RLS 켬·정책 0·직접 권한 없음, 뷰 없음)와 분류 번호 시퀀스, 함수 15개 실행 권한·SECURITY DEFINER·search_path, Storage 정책
  모양과 "이 버킷 이름을 쓰는 정책은 하나", 게시판 표를 읽는 다른 함수 없음, 표 규칙, 켜기/끄기 설정 2개. 기대 = 33행, `SUMMARY`
  `31 / 31`·`true`, 31번 `info` = 설정 값. 운영에서는 SQL Editor가 긴 한 문장을 못 돌릴 때가 있어(D31) 반영 안내문의 verify DO 블록이
  이 점검을 블록 안에서 그대로 실행한다(17번). D79·D80(2026-11-07, 첨부 50개 · 구글 시트·문서·슬라이드 kind `gsheet`·`gdoc`·
  `gslides`)은 규칙 이름이 같아 이 점검은 그대로다 — 그 반영의 verify DO가 이 점검을 12번으로 실행한다.
  D82(2026-11-08, 하루 내려받기 한도 30 → 1,000 — `teacher_resource_issue`·`board_attachment_issue`)도 두 점검
  (`verify-teacher-resources.sql`·이 파일)은 그대로다(한도 숫자는 보지 않음) — 그 반영의 verify DO가 둘을 9·10번으로 실행하고,
  한도는 시험 계정으로 31번째·1,000번째·그다음을 불러 확인한다.
- `verify-student-activity.sql` — (2026-11-13 학생 활동 기록 D90) 읽기 전용(카탈로그 select 하나). 표 `student_activity`(RLS 켬·정책 0·
  anon/authenticated 표·열·시퀀스 권한 없음, 뷰 없음), 회원 삭제 cascade, 색인 2개, `completed` 생성 열(90%), 값 규칙, 함수 4개 실행 권한
  (`student_activity_start`·`_save` = anon·authenticated / `_note`·`_room` = 내부)·SECURITY DEFINER·search_path, `lms_login`·`lms_session`이
  자기 예외 블록 안에서 기록, 이 표를 쓰는 다른 함수 없음, 하루 상한 앞 학생별 잠금(7306)·로그인 쪽 기다림 250ms. 기대 = 17행,
  `SUMMARY` `16 / 16`·`true`(D95부터 15번 값 규칙 = 영상 종류 4개, bunny 포함). 운영 반영(precheck·apply·verify DO
  3개, 로컬 안내문)의 verify가 이 점검을 1번으로 블록 안에서 그대로 실행한다. 로컬 검사 = `tests/student-activity-sql.spec.js`.
  D91(2026-11-14)부터 13번("이 표를 쓰는 다른 함수 없음")은 아래 보기 함수 4개도 허용한다(그 밖은 여전히 실패).
- `verify-student-activity-view.sql` — (2026-11-14 학생 활동 보기 화면 D91) 읽기 전용(카탈로그 select 하나). 읽기 함수 4개 —
  `student_activity_options`·`_list`·`_detail`(anon·authenticated 실행, 호출자 범위 안만 답) / `_scope`(내부) — 의 실행 권한·
  SECURITY DEFINER·search_path·STABLE(쓰기 불가), 세 함수가 `_scope`로 답함, 범위 = `lms_caller()`(최고관리자 전체 · 지사 자기 지사 ·
  선생님 자기 반, 사용 중 학생만), 남의 반이면 0줄, 기간 = 한국 시간 날짜, 시청 시간 = vimeo·youtube·bunny(D95) 재생 초만(출판사 페이지 제외),
  기록 표는 여전히 직접 권한·정책 없음. 기대 = 13행, `SUMMARY` `12 / 12`·`true`. 운영 반영(precheck·apply·verify DO 3개, 로컬
  안내문)의 verify가 D90 점검을 1번, 이 점검을 2번으로 블록 안에서 그대로 실행하고, 시험 지사 2·선생님 2·지사 계정 2·학생 5명으로
  계정별 범위(선생님 남의 반 0줄, 지사 남의 지사 0줄, 학생·로그인 없음 0줄)까지 본 뒤 전부 되돌린다(기대 "통과 12/12 실패 0").
  로컬 검사 = `tests/student-activity-view-sql.spec.js`.
- `fix-create-member-overload.sql` — 운영에만 있던 `create_member` 5인자 오버로드(`p_profile jsonb` 기본값) 삭제.
  기본값 있는 인자가 붙은 오버로드는 기존 4인자 호출을 모호하게 만든다(SQL `42725`, 관리자 '회원 저장' REST `PGRST203`).
- `00-precheck-3b.sql` — (3B) 읽기 전용 한 문장. 역할·지사별 회원 수, 테스트 계정 존재, 기본 키, members에 기대는 외래 키·뷰·
  트리거·정책·함수, 옛 RPC, `members.profile`(개수만). 값이 "멈춤"으로 시작하면 migration.sql을 실행하지 않는다.
- `verify-3b.sql` — (3B) 지사 2개·역할별 계정(같은 아이디 포함)으로 D45 권한 표의 허용·거부, 아이디 충돌·접미사, 잠금 해제, 삭제·세션
  삭제, 대량 생성·배정(전부 롤백), 기본 키·옛 RPC 삭제를 확인하고 전부 되돌린다(마지막 `trace` 행). **SQL 2(2026-11-28)부터 SQL 2 뒤
  스키마 기준**(회원을 grade 없이 넣고, grade·profile 열과 `verify_member_login`·`lms_probe_headers`가 없음을 확인) — SQL 2 블록을
  실행한 DB에서만 돌린다(3B 시점 사본은 git 기록).
- 로컬 검증: `npm.cmd run test:sql` (PGlite 임베디드 Postgres, 운영 접속 없음) — `tests/lms-sql.spec.js`(운영의 오버로드
  재현 → 42725 → 7단계 → 통과 포함, 3B 이후 3A 사본 `tests/fixtures/migration-3a.sql`로 실행), `tests/lms-3b-sql.spec.js`(3A 사본 →
  새 migration ×2 업그레이드 경로 + 빈 DB 새 설치 경로 → verify-3b), `tests/teacher-resources-sql.spec.js`,
  `tests/sql2-cleanup-sql.spec.js`(SQL 2 — 아래 절).

## SQL 2 (Phase 3.5, 2026-11-28, D94) — LMS 정리

`../migration.sql` 맨 끝 "SQL 2 (Phase 3.5)" 블록(DO 하나 = 한 트랜잭션). 확인을 먼저 하고, 하나라도 걸리면 오류로 멈추며 아무것도
바뀌지 않는다: 옛 레벨 키 행(→ `../levels/01-rename.sql` 먼저) · `members.profile`에 데이터가 있는 행(개수만 보여 줌, D28 — 주인
결정) · 지울 것에 기대는 객체(뷰·정책·트리거·인덱스·제약·같은 이름의 다른 함수·본문에서 이름을 쓰는 public 함수). 그다음 레벨 CHECK
2개(01-rename과 같은 이름·정의, 있으면 그대로, D37) · `verify_member_login`·`lms_probe_headers`·`members.grade`·`members.profile` 삭제 ·
시퀀스 3개 anon/authenticated 권한 빼기(D22) · `lms_member`·`lms_my_class_ids` PUBLIC 실행 빼기(D29, anon/authenticated는 그대로).
사이트가 부르는 함수 40개의 권한은 바뀌지 않는다.

운영 반영(SQL Editor, D31 DO 방식 — 안내문·DO 파일 3개는 워커 로컬 `docs/worker-briefs/2026-11-28-d94-*`):

| 순서 | 누가   | 무엇                                                                                                          | 기대 결과                                                                                                           |
| ---- | ------ | ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| 1    | 사용자 | precheck DO(읽기 전용, 결과 = 빨간 `PRECHECK-D94` 문구 14줄)                                                  | 맨 앞 "멈춤" 없음, "지금 상태: 반영 전", 줄마다 적힌 기대값(9번 profile 데이터 0, 10번 내려받기 시퀀스만 권한 있음) |
| 2    | 사용자 | apply DO = 이 블록 + 3A 블록의 `lms_members_compat`(grade 없는 본문)을 맨 앞에(운영 함수가 아직 grade를 읽음) | `Success. No rows returned`. 파괴적 작업 확인 창이 뜨면 실행. 오류면 아무것도 안 바뀜                               |
| 3    | 사용자 | verify DO(시험 지사·학생 1명으로 로그인·세션·잠금 기록·트리거를 확인하고 전부 되돌림)                         | 빨간 `VERIFY-D94 (전부 되돌림) 통과 14/14 실패 0`                                                                   |
| 4    | 워커   | (PM "푸시" 뒤) 옛 레벨 키 읽기를 뺀 사이트 코드 푸시                                                          | 순서는 SQL 먼저 → 푸시가 기본(지금 운영 코드도 SQL 2 뒤 그대로 동작, 새 코드도 SQL 전 동작 — 어느 쪽도 안전)        |

**운영 결과(2026-11-30):** precheck 15줄 기대값 일치(멈춤 없음, profile 데이터 0) → apply `Success. No rows returned` → verify
`통과 14/14 실패 0` → 사이트 코드 푸시.

로컬 검사: `tests/sql2-cleanup-sql.spec.js`(운영 사본 = 3A + profile 열 → `tests/fixtures/migration-e61d9f5.sql` → 01-rename → 새 파일 ×2 =
빈 DB → 새 파일 ×2, 남는 기능·기록 표 권한·멈춤 2가지), 운영 DO 3개는 워커 로컬 `2026-11-28-d94-sql-check.mjs`(PGlite 70항목). 보안 검토(M1) 반영: 지우는 문장은
EXECUTE 문자열(편집기에서 그 줄만 선택해 실행하면 문법 오류 — 확인 없이 지우지 않음), `lock_timeout` 5초(members가 바쁘면 바로 실패, 다시 실행).

## Bunny 영상 종류 (D95, 2026-11-30)

`../migration.sql` "Student activity" 블록: `student_activity_video_kind_check`(이름 그대로)에 `bunny` 추가 — 표 정의 + 바로 아래
`do $d95$`(정확히 새 정의가 아니면 갈아 끼움, 다시 실행해도 안전, 그동안만 `lock_timeout` 5초) — 와 함수 4개(`student_activity_start`·
`_save`·`_list`·`_detail`)에서 bunny를 vimeo·youtube와 같게(재생 초·길이·최대 위치, 시청 시간 합계). 서명·SECURITY DEFINER·search_path·
실행 권한은 그대로(create or replace는 권한을 남긴다).

운영 반영(SQL Editor, D31 DO 방식 — 안내문·DO 파일 3개는 워커 로컬 `docs/worker-briefs/2026-11-30-d95-*`):

| 순서 | 누가   | 무엇                                                                                      | 기대 결과                                                                                          |
| ---- | ------ | ----------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| 1    | 사용자 | precheck DO(읽기 전용, 결과 = 빨간 `PRECHECK-D95` 문구 8줄)                               | 맨 앞 "멈춤" 없음, "지금 상태: 반영 전", 2번 반영 전 정의, 3번 (none), 5번 넷 다 "반영 전", 6번 예 |
| 2    | 사용자 | apply DO = CHECK·함수 본문이 아는 모양인지 확인 → D95 부분 + 함수 4개(migration.sql 원문) | `Success. No rows returned`. 오류면 아무것도 안 바뀜                                               |
| 3    | 사용자 | verify DO(시험 지사·지사 계정·학생으로 bunny 기록·목록·상세를 확인하고 전부 되돌림)       | 빨간 `VERIFY-D95 (전부 되돌림) 통과 12/12 실패 0`                                                  |
| 4    | 워커   | (PM "푸시" 뒤) 사이트 코드 푸시                                                           | SQL 먼저 → 푸시(반대 순서도 안전 — 아래)                                                           |

**운영 결과(2026-11-30):** precheck 기대값 일치(멈춤 없음, 반영 전, 1~6 일치) → apply `Success. No rows returned` → verify
`통과 12/12 실패 0` → 사이트 코드 푸시.

순서가 바뀌어도: 지금 운영 코드는 'bunny'를 보내지 않고(SQL만 먼저 = 영향 없음), 새 코드가 SQL 전에 'bunny'를 보내면
`student_activity_start`가 NULL(오류 없음, 그 창만 기록 안 됨, 화면 그대로 — D90-9). 첫 Bunny 주소는 둘 다 끝난 뒤 넣는다.

로컬 검사: `tests/bunny-video-sql.spec.js`(운영 사본 `tests/fixtures/migration-9a56774.sql` → 새 파일 ×2 = 빈 DB → 새 파일 ×2, 행 유지,
저장소 운영 점검 2개가 옛 사본에서 그 줄만 실패 → 새 파일 뒤 통과, bunny 기록·90 %·시청 시간), 운영 DO 3개는 워커 로컬
`2026-11-30-d95-sql-check.mjs`(PGlite 39항목 — 반영 전 확인 4/12, 반영 2회 = 1회, 운영 사본 + 반영 = 새 설치, 멈춤 4가지).

## 교사 자료실 확인용 선생님 테스트 계정 (2026-10-29)

`teacher-test-account.sql` — 운영에 role 2(선생님)·지사 hq 계정 `tps-teacher-test`를 만든다(교사 자료실 (가) 확인 2:
실제 다운로드). **3A 운영 반영(위 2번) 뒤, 교사 자료실 B SQL(`migration.sql` 재실행) 뒤에** 실행한다.

- **아무도 비밀번호를 입력하지 않는다.** 서버가 12자 무작위 비밀번호를 만들어 결과 표의 `password` 칸에 **한 번만**
  보여 준다. SQL 문장에 비밀번호가 없으므로 SQL Editor 기록·오류 로그·쿼리 통계에 남지 않는다(보안 검토 반영).
  그 자리에서 확인에만 쓰고 파일·문서·채팅·커밋에 옮기지 않는다.
- **한 문장**이다(임시 표·DO 블록 없음). 운영 첫 실행(10/30)에서 임시 표 방식은 마지막 select가
  `42P01 relation "teacher_test_pw" does not exist`로 실패했다. **원인 미확정**(편집기 동작, 또는 일부만 선택한 채
  실행했을 가능성) — 한 문장은 어느 경우든 안전해서 한 문장으로 고침(로컬 PGlite로는 재현되지 않음).
- 기대 결과: 표 1줄 `tps-teacher-test | 2 | hq | true | 0 | (비밀번호)`(5번째 칸 `sessions_ended`). 지사 `hq`가 없으면
  0행이고 아무것도 쓰지 않는다. 다시 실행하면 새 비밀번호(이전 것은 무효)·재활성화·세션 종료(트리거
  `members_lms_compat`) — 이때 `sessions_ended`는 끝낸 세션 수다(한 문장은 실행 전 상태를 보므로 "남은 수"가 아님).
- 운영 결과(10/30, 한 문장 SQL): 1행 `tps-teacher-test | 2 | hq | true | 0`.
- ⚠ 아이디가 공개 저장소에 있다 → **확인이 끝나면 바로** 파일 맨 아래 한 줄
  (`delete from public.members where id = 'tps-teacher-test';`)만 따로 실행해 지운다.
- 대안: 관리자 화면 '회원' 탭에서 등급 2로 만들어도 role 2·hq가 된다.
