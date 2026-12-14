# ShoePlan

러닝화를 번갈아 신을 때, 각 신발로 얼마나 달렸고 앞으로 얼마나 더 신을 수 있을까요? ShoePlan은 켤레별 러닝 습관으로 남은 주행거리를 추정하고, 양쪽 밑창 사진으로 마모 상태를 비교합니다.

[서비스 열기](https://shoeplan.vercel.app) · [프로젝트 소개서](https://docs.google.com/document/d/1GKImuZzJKUhg-X0jxELGsQJ0qP3JqG6CqPvXV84yc1Q/edit?tab=t.0) · [러닝화 관리](#러닝화-관리) · [아웃솔 분석](#아웃솔-분석) · [트러블슈팅](#주요-트러블슈팅) · [로컬 실행](#로컬-실행)

<p align="center">
  <a href="docs/demo/home.png"><img src="docs/demo/home.png" width="300" alt="홈에서 이지런용 Novablast의 남은 수명 65%, 남은 거리 454 km, 개인 예상 수명 700 km를 보여주는 화면" /></a>
</p>

홈의 **65%**는 남은 수명입니다. 이 예시에서는 예상 수명 700 km 중 246 km를 달려 454 km가 남았습니다.

## 러닝화 관리

이지런용과 인터벌용 두 켤레를 쓰는 러너가 **템포런용 Nike Zoom Fly**를 추가합니다. 로그인 없이 아래 데모에서 등록과 전환 과정을 볼 수 있습니다.

<p align="center">
  <a href="docs/demo/rotation.mp4"><img src="docs/demo/rotation-flow.png" width="340" alt="기존 러닝화 두 켤레 확인, 템포런용 등록, 세 켤레 선택 목록 열기, 각 신발의 남은 거리 확인" /></a>
</p>

[러닝화 관리 영상 보기 · MP4](docs/demo/rotation.mp4)

1. 홈의 **신발 추가**에서 브랜드와 모델을 선택하고 별칭과 사용 기간을 입력합니다.
2. 이 신발로 달리는 월간 거리와 러닝 유형을 설정합니다. 예시에서는 템포런 80%, 인터벌 20%로 나눴습니다.
3. 홈에서 신발 이름을 누르면 세 켤레가 함께 표시됩니다. 이지런용, 인터벌용, 템포런용을 차례로 선택하면 남은 거리도 454 km, 268 km, 564 km로 바뀝니다.

<details>
<summary>등록과 전환 화면 크게 보기</summary>

<a href="docs/demo/identity.png"><img src="docs/demo/identity.png" width="235" alt="1단계에서 Nike Zoom Fly의 별칭을 템포런용으로 입력" /></a>
<a href="docs/demo/mix.png"><img src="docs/demo/mix.png" width="235" alt="2단계에서 템포런 80%와 인터벌 20%로 거리 비중 설정" /></a>
<a href="docs/demo/picker.png"><img src="docs/demo/picker.png" width="235" alt="내 러닝화 선택창에 이지런용, 인터벌용, 템포런용 세 켤레 표시" /></a>

</details>

### 남은 거리 계산

- 신발 모델별 기준 거리에 체중과 러닝 유형별 비중을 반영해 개인 예상 수명을 계산합니다.
- 월간 거리와 사용 기간으로 초기 주행거리를 추정합니다. 이후 러닝 중에는 하루 단위로 거리가 누적되고 휴식 중에는 멈춥니다.
- Stats에서 월간 거리나 러닝 비중을 수정하면 기존 누적 거리를 유지합니다. 새 신발로 교체할 때는 확인을 거쳐 0 km부터 시작합니다.

[수명 계산 코드](src/utils/calculateShoeLife.ts) · [러닝 유형별 가중치](src/lib/shoeRegistration.ts)

## 아웃솔 분석

왼쪽과 오른쪽 밑창을 한 장씩 올리면 양쪽의 마모 유형과 모델 신뢰도를 비교할 수 있습니다. 아래 데모는 정상 분석에 이어 왼쪽 밑창이 잘린 경우를 보여줍니다.

<p align="center">
  <a href="docs/demo/outsole.mp4"><img src="docs/demo/outsole-flow.png" width="340" alt="밑창 두 장 분석 후 왼쪽만 재촬영 안내를 받고 오른쪽 사진을 유지한 채 왼쪽을 교체해 다시 분석" /></a>
</p>

[아웃솔 분석과 한쪽 재촬영 영상 보기 · MP4](docs/demo/outsole.mp4)

1. 밝은 곳에서 앞끝부터 뒤꿈치까지 보이도록 촬영한 사진을 좌우에 맞춰 올립니다.
2. 결과에서 양쪽의 판정과 신뢰도를 확인합니다. 최근 분석 결과는 계정에 저장됩니다.
3. 왼쪽만 잘렸다면 **왼쪽 사진만 다시 올립니다.** 오른쪽 사진과 직전 분석 결과는 유지되고, 다시 분석에 성공하면 최신 결과가 저장됩니다.

<details>
<summary>사진 등록, 분석 결과, 한쪽 재촬영 화면 크게 보기</summary>

<a href="docs/demo/outsole-upload.png"><img src="docs/demo/outsole-upload.png" width="235" alt="왼쪽과 오른쪽 밑창 사진을 한 장씩 올린 화면" /></a>
<a href="docs/demo/outsole-result.png"><img src="docs/demo/outsole-result.png" width="235" alt="양쪽 마모 없음 판정과 왼쪽 77%, 오른쪽 88%의 모델 신뢰도" /></a>
<a href="docs/demo/outsole-retake.png"><img src="docs/demo/outsole-retake.png" width="235" alt="오른쪽 사진이 유지되고 왼쪽에만 재촬영 안내가 표시된 화면" /></a>

</details>

두 데모는 로컬에서 데모 계정 데이터로 실행한 모바일 웹 화면입니다. 아웃솔 결과는 시연용 사진을 저장소의 ONNX 모델로 분석해 얻었습니다.

### 분석 결과 읽는 법

| 모델 분류 | 화면 표시 |
| --- | --- |
| `inside` | 과회내 |
| `outside` | 과회외 |
| `neutral` | 판별 불가 |
| `insufficient` | 마모 없음 |

**신뢰도**는 모델이 사진 속 마모 패턴에 매긴 점수입니다. 촬영 각도와 조명에 따라 달라질 수 있습니다. 판별 불가는 모델의 분류 중 하나이며, 재촬영 안내는 사진을 다시 받아야 할 때 표시됩니다.

원본에서 밑창을 잘라낸 정상 사진 38장으로 회귀 검사한 결과, 18장이 기존 라벨과 일치했고 12장은 재촬영 대상이었습니다. 특히 과회내는 10장 중 2장만 일치해 밑창 상태를 살펴볼 때 참고용으로 활용합니다.

끝부분을 잘라 만든 사진은 회귀 세트에서 26장 모두 걸러냈지만, 별도 검증 세트에서는 20장 중 5장이 통과했습니다. 두 세트는 평가 목적이 달라 결과를 따로 기록했습니다.

[클래스별 평가와 실험 기록](docs/outsole-analysis-evaluation.md#inward-wear-classification-on-complete-outsole-photos)

## 러닝화 추천

주로 달리는 노면과 이전 신발에서 만족하거나 아쉬웠던 점을 설문으로 받습니다. 카탈로그의 특성과 비교해 가장 잘 맞는 모델 한 켤레와 추천 이유, 함께 비교할 대안 두 켤레를 보여줍니다.

<p align="center">
  <a href="docs/demo/recommendation.png"><img src="docs/demo/recommendation.png" width="300" alt="쿠션이 부족했다는 응답에 맞춰 Nike Vomero와 대안 두 켤레를 추천한 결과" /></a>
</p>

[추천 점수 계산](src/utils/recommendAlgorithm.ts) · [러닝화 카탈로그](src/data/shoeDB.ts)

## 서비스 구조와 기술 스택

```mermaid
flowchart TB
    Runner["러너"] --> Web
    subgraph Vercel
        Web["Next.js 웹"] --> API["Next.js API"]
    end
    API <-->|OAuth| OAuth["Google · 카카오 · 네이버"]
    subgraph Supabase
        DB[("PostgreSQL")]
        Photos["비공개 Storage"]
    end
    API <-->|세션 · 기록| DB
    API <-->|저장 · 서명| Photos
    Web -->|사진 조회| Photos
    subgraph Render
        Model["FastAPI"] --> Runtime["ONNX Runtime · YOLO26s"]
    end
    API <-->|RGB · 예측값| Model
    PR["Pull Request"] -.-> CI["GitHub Actions"]
    CI -.-> Checks["테스트 · 린트 · 빌드"]
```

실선은 서비스 요청 경로, 점선은 PR 검사 흐름입니다. 서버에서 세션과 사진 소유자를 확인한 뒤 브라우저가 5분간 유효한 서명 URL로 사진을 읽습니다.

| 영역 | 구성과 역할 |
| --- | --- |
| 웹 | Vercel에서 Next.js 16, React 19, TypeScript, Tailwind CSS로 모바일 웹과 API를 제공합니다. |
| 인증과 저장 | Google·카카오·네이버 로그인 후 서버에서 세션과 소유권을 확인합니다. Supabase에 사용자별 프로필, 켤레별 주행 정보, 최신 분석 결과를 저장합니다. |
| 아웃솔 추론 | Next.js API가 Sharp로 양쪽 사진을 전처리합니다. Render의 FastAPI 서버가 YOLO26s 기반 ONNX 모델을 실행하고 웹 API가 두 크기의 예측을 비교해 판정합니다. |
| 사진과 공유 | Supabase 비공개 버킷에 사진을 보관하고 소유자에게 만료 시간이 있는 링크를 발급합니다. 카카오 공유에는 결과 요약과 서비스 링크를 담습니다. |
| 회귀 검사 | GitHub Actions에서 PR마다 JavaScript 테스트, Python 모델 서버 테스트, ESLint, 프로덕션 빌드를 실행합니다. |

## 주요 트러블슈팅

| 문제와 상세 기록 | 해결 방법 | 검증 결과 |
| --- | --- | --- |
| [두 장 분석 중 타임아웃](docs/troubleshooting/inference-timeout.md) | 모델 요청 4개를 하나로 묶고 CPU 스레드 제한 | 로컬 Docker에서 모델 로드 후 217.6초 → 22.7초 |
| [로그인 세션과 소유권](docs/troubleshooting/oauth-session-security.md) | OAuth 시도 일회성 처리와 서버 세션 검증 | 콜백 재사용, 만료, 로그아웃 후 접근 차단 확인 |
| [아웃솔 사진 비공개 전환](docs/troubleshooting/private-image-storage.md) | 기존 사진 경로 이관과 서명 URL 발급 | 운영 점검에서 공개 URL이 남은 분석 행 0건 |
| [설정 저장으로 누락되던 거리](docs/troubleshooting/mileage-calculation.md) | 프로필 수정 시각과 거리 계산 시점 분리 | 하루 중 두 번 저장해도 24시간 후 3 km 누적 확인 |
| [여러 켤레로 데이터 이관](docs/troubleshooting/multi-shoe-migration.md) | 켤레별 ID와 소유자 제약 도입 | 기존 9켤레의 거리·체크포인트·러닝 상태 보존 |
| [잘린 밑창을 정상으로 판정](docs/outsole-analysis-evaluation.md#clipped-ends-with-both-detection-boxes-in-frame) | 탐지 박스와 원본 경계 픽셀을 두 단계로 검증 | 회귀 세트 오통과 4/26 → 2/26 → 0/26, 별도 검증 5/20 유지 |
| [재학습 후보의 성능 저하](docs/outsole-analysis-evaluation.md#targeted-retraining-with-the-reviewed-wear-examples) | 같은 사진과 판정 기준으로 후보 비교 후 기존 모델 유지 | 정상 사진 정답 18/38 → 14/38, 재촬영 12/38 → 18/38 |

## 로컬 실행

Node.js 22와 개발용 Supabase 프로젝트를 준비합니다. 저장소 루트에서 의존성을 설치하고 환경 변수 예시를 복사합니다.

```sh
npm ci
cp .env.example .env.local
```

[개발 가이드](docs/development.md)에 따라 `.env.local`에 Supabase와 사용할 소셜 로그인 제공자의 설정을 입력합니다. 로컬에서는 저장소의 `models/best.onnx`로 아웃솔 분석을 실행할 수 있습니다.

```sh
npm run dev
```

[로컬 앱 열기](http://localhost:3000)

## 개발 및 배포 문서

- [프로젝트 구조, 환경 변수, 테스트 명령](docs/development.md)
- [Supabase 마이그레이션 순서와 읽기 전용 검증](docs/supabase-deployment.md)
- [OAuth 도메인 설정](docs/domain-migration.md) · [웹 세션 배포](docs/web-session-rollout.md)
- [아웃솔 사진 비공개 전환](docs/private-outsole-photo-rollout.md) · [추론 서버 인증과 배포 순서](docs/outsole-analysis-evaluation.md#deploy-inference-authentication)
