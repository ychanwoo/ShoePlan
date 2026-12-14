# 한 계정에서 같은 모델 두 켤레를 구분하는 방법

## 배경

기존 웹과 모바일 API는 `user_profile` 한 행에서 러닝화와 주행 설정을 읽었다. 여러 켤레를 지원하면서 기존 신발의 누적 거리와 휴식 상태도 보존해야 했다.

## 문제

같은 모델을 한 켤레 더 사면 브랜드와 모델명이 같아도 누적 거리는 다르다. 한 탭에서 신발을 바꾼 직후 다른 탭에서 이전 신발의 설정을 저장하는 경우도 고려해야 했다.

## 원인 분석

프로필의 소유자 ID는 사용자 한 명을 식별한다. 한 사용자에게 여러 켤레를 연결하려면 각 신발의 고유 ID와 현재 보고 있는 신발을 가리키는 참조가 필요하다.

## 해결 방향

`user_shoes`에 켤레별 상태를 보관하고 프로필에는 선택한 신발의 정보도 유지한다. 기존 조회 API는 프로필을 계속 사용한다. 그림은 신발 관리에 필요한 열만 표시한다.

```mermaid
erDiagram
    USER_PROFILE ||--o{ USER_SHOES : owns
    USER_PROFILE {
        text oauth_id UK
        uuid active_shoe_id FK
        timestamp updated_at
    }
    USER_SHOES {
        uuid id PK
        text oauth_id FK
        text shoe_model
        text nickname
        jsonb running_mix
        int accumulated_distance
        jsonb mileage_checkpoint
        boolean is_running
    }
```

프로필의 `(oauth_id, active_shoe_id)`는 신발의 `(oauth_id, id)`를 참조한다. 신발이 없는 프로필은 선택 ID가 비어 있을 수 있다.

## 구현

1. **이관** 시 모델명이 있는 프로필마다 신발 행을 생성한다. 누적 거리, 체크포인트, 러닝 설정과 기존 시간 기준을 복사하고 생성된 ID를 프로필에 연결한다.
2. **추가** 시 2단계 설문에서 생성한 신발 ID를 재시도에도 사용한다. 같은 소유자가 같은 ID로 다시 요청하면 기존 ID를 반환한다.
3. **전환** 시 `select_user_shoe`가 프로필 행을 잠그고 소유자와 신발 ID를 함께 조회한다. 선택한 신발의 값으로 프로필을 갱신한다.
4. **편집** 시 선택 ID가 그대로인 경우에만 트리거가 변경 내용을 해당 켤레로 복사한다. Stats는 선택 ID와 프로필 버전을 대조해 충돌이 발생하면 `409`를 반환한다.

## 전후 비교

| 동작 | 단일 신발 구조 | 다중 신발 구조 |
| --- | --- | --- |
| 같은 모델 한 켤레 추가 | 프로필에 한 켤레만 표현 | 별도 ID로 등록하고 별칭으로 구분 |
| 다른 켤레 보기 | 신발 필드 수정 필요 | 선택한 신발의 기록을 불러옴 |
| 기존 클라이언트 조회 | 프로필에서 조회 | 같은 필드에서 현재 선택한 신발 조회 |

## 검증

- 운영 이관 전후 **기존 9켤레 모두** 브랜드, 모델, 누적 거리, 체크포인트, 러닝·휴식 상태가 일치했다.
- 모바일·데스크톱에서 같은 모델을 한 켤레 더 추가하고 두 별칭을 수정했다. 원래 신발로 돌아왔을 때 240 km와 휴식 상태가 유지됐다. [이관 검증 기록](https://github.com/ychanwoo/ShoePlan/pull/197)
- 이후 운영 읽기 전용 조회에서 등록 모델이 있으면서 선택 ID가 비어 있는 프로필은 0건이었다. 이 쿼리는 연결 누락을 확인한다. 필드 보존 여부는 이관 전후 값을 별도로 대조했다. [점검 SQL](../supabase-deployment.md#읽기-전용-점검)
- `node --test scripts/test/shoe-registration.test.mjs`로 오래된 선택 상태, 동시 저장 충돌, 소유자 확인, 별칭 수정 경로를 검사한다.

## 배운 점

두 위치에 값을 보관하는 구조에서는 갱신 방향을 명확히 해야 한다. 신발을 바꿀 때는 신발에서 프로필로 읽고, 설정을 수정할 때는 프로필에서 해당 신발로 쓴다. 새 필드를 추가할 때 두 경로를 함께 검토해야 한다.

## 코드와 변경 기록

[테이블·외래 키·트리거·함수](../../supabase/migrations/20261211000200_add_user_shoes.sql) · [신발 추가와 선택 API](../../src/app/api/user-shoes/route.ts) · [홈 전환](../../src/app/home/HomeClient.tsx) · [이슈 #196](https://github.com/ychanwoo/ShoePlan/issues/196) · [PR #197](https://github.com/ychanwoo/ShoePlan/pull/197)
