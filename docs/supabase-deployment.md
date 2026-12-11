# Supabase 배포 가이드

## 선행 조건

`supabase/migrations/`는 기존 ShoePlan 스키마에 적용하는 변경 이력입니다. 새 개발 프로젝트에는 기존 `public.users`, `public.user_profile`, `public.outsole_analysis` 스키마와 프로필 소유권 제약, `outsole-images` Storage 버킷을 먼저 준비합니다. 기준 스키마는 승인된 스키마 백업이나 개발용 복제본에서 가져오고, 운영 사용자 및 사진 데이터 없이 검증합니다.

적용 전에 대상 프로젝트와 배포할 커밋을 확인합니다. 인증 변경은 기존 클라이언트의 접근 방식과 `oauth_id` 중복 여부를, 여러 신발 관리 변경은 기존 신발과 누적 거리의 이관 여부를 점검합니다. [웹 세션 배포 세부 사항](web-session-rollout.md)

## 적용 순서

| 순서 | 파일 | 확인할 내용 |
| --- | --- | --- |
| 1 | [20261202000100_web_auth.sql](../supabase/migrations/20261202000100_web_auth.sql) | 웹 세션 및 OAuth 시도 테이블, RLS와 서버 접근 권한 |
| 2 | [20261210000100_add_running_mix.sql](../supabase/migrations/20261210000100_add_running_mix.sql) | `user_profile.running_mix` |
| 3 | [20261211000100_add_mileage_checkpoint.sql](../supabase/migrations/20261211000100_add_mileage_checkpoint.sql) | `user_profile.mileage_checkpoint` |
| 4 | [20261211000200_add_user_shoes.sql](../supabase/migrations/20261211000200_add_user_shoes.sql) | `user_shoes`, 기존 신발과 누적 거리 이관, 선택 신발 동기화 |

개발 환경에서 아직 미적용인 마이그레이션을 순서대로 검증합니다. 운영에서는 아래 조회로 적용 상태를 확인한 뒤 승인된 미적용 버전만 순서대로 반영합니다. 스키마 변경에 의존하는 Vercel 버전은 DB 준비를 확인한 뒤 배포합니다. 테스트 계정으로 소셜 로그인, 켤레 추가·전환·별칭 수정, 기존 누적 거리, 아웃솔 결과 접근을 점검합니다.

아웃솔 사진 비공개 전환에는 별도의 순서가 있습니다. 사진 경로와 서명 URL을 지원하는 Vercel 버전을 먼저 배포한 뒤, [수동 SQL](../supabase/rollout/outsole-photo-paths.sql)과 버킷 비공개 설정을 적용합니다. [비공개 전환 및 검증 절차](private-outsole-photo-rollout.md)

## 읽기 전용 점검

대상 프로젝트 SQL Editor에서 실행할 수 있습니다. 출력에는 스키마 메타데이터와 버킷 공개 여부만 포함됩니다.

```sql
select
  to_regclass('supabase_migrations.schema_migrations') as migration_history,
  to_regclass('public.web_sessions') as web_sessions,
  to_regclass('public.web_oauth_attempts') as web_oauth_attempts,
  to_regclass('public.user_shoes') as user_shoes,
  to_regprocedure('public.select_user_shoe(text,uuid)') as select_shoe,
  to_regprocedure(
    'public.add_user_shoe(text,uuid,jsonb,uuid,timestamp without time zone,integer,integer)'
  ) as add_shoe,
  (select count(*) from information_schema.columns
    where table_schema = 'public' and table_name = 'user_profile'
      and column_name in ('running_mix', 'mileage_checkpoint',
        'active_shoe_id', 'shoe_nickname', 'shoe_mileage_reference_at')) as profile_columns_found,
  (select count(*) from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relrowsecurity
      and c.relname in ('web_sessions', 'web_oauth_attempts', 'user_shoes')) as rls_tables_found,
  exists (select 1 from pg_trigger
    where tgrelid = to_regclass('public.user_profile')
      and tgname = 'sync_selected_user_shoe' and tgenabled <> 'D') as shoe_sync_enabled,
  (select public from storage.buckets where id = 'outsole-images') as outsole_bucket_public,
  exists (select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname = 'outsole_images_server_only'
      and permissive = 'RESTRICTIVE') as outsole_storage_policy;
```

마이그레이션과 사진 비공개 전환이 끝난 환경에서는 위 테이블과 함수가 조회됩니다. `profile_columns_found`는 5, `rls_tables_found`는 3, `shoe_sync_enabled`와 `outsole_storage_policy`는 `true`, `outsole_bucket_public`은 `false`가 예상값입니다.

등록 신발의 이관 누락과 기존 공개 URL은 식별자와 URL을 출력하지 않고 확인할 수 있습니다.

```sql
select
  (select count(*) from public.user_profile
    where nullif(btrim(shoe_model), '') is not null and active_shoe_id is null
  ) as profiles_missing_selected_shoe,
  (select count(*) from public.outsole_analysis
    where left_image_url ~* '^https?://' or right_image_url ~* '^https?://'
  ) as analyses_with_legacy_urls;
```

## 수동 적용 이력과 CLI 기록 대조

운영 DB에는 위 변경 사항을 SQL Editor로 적용한 이력이 있습니다. `migration_history`가 `null`이면 CLI 이력 테이블이 아직 없습니다. 테이블이 존재하는 환경에서는 `select version from supabase_migrations.schema_migrations order by version`으로 기록된 버전을 확인합니다.

1. 각 버전의 SQL과 운영 스키마를 대조합니다. 테이블과 컬럼 외에 권한, 제약, 트리거, 이관 결과까지 확인합니다.
2. 이후 별도 작업에서 원격 프로젝트를 재확인하고, 실제 적용이 확인된 버전의 이력만 Supabase CLI의 `migration repair --status applied`로 기록합니다. 이 명령은 원격 마이그레이션 이력을 변경합니다. [Supabase 마이그레이션 배포 문서](https://supabase.com/docs/guides/deployment/database-migrations)
3. 이력과 파일 목록이 일치하면 이후 스키마 변경은 새 마이그레이션으로 추가합니다. 사진 경로 전환 SQL은 수동 배포 이력으로 관리합니다.
